/**
 * O Pix que se confirma sozinho, do jeito que a tela faz e o teste confere.
 *
 * Cobrança da dona: o Pix nasce na conta Mercado Pago DELA. Quando a cliente
 * paga, o Mercado Pago avisa /api/pix/mercado-pago, que pergunta de volta ao
 * Mercado Pago (nunca acredita no aviso sozinho) e dá baixa pela mesma
 * receberCobranca() da tela, com a mesma proteção contra baixa em dobro.
 *
 * Assinatura do Bossa: o mesmo caminho, com a conta do Bossa
 * (MERCADOPAGO_ACCESS_TOKEN), e quem dá baixa é confirmarPix() do admin.
 */
import type { PrismaClient } from "@/generated/prisma";
import { cifrar, decifrar } from "@/lib/cofre";
import { hojeNoEstudio, inicioDoMes } from "@/lib/formato";
import { receberCobranca } from "@/lib/cobranca-operacoes";
import { avisarPix, confirmarPix } from "@/lib/assinatura-operacoes";
import { limiteDoPixAutomatico } from "@/lib/recursos";
import type { AssinaturaParaPlano } from "@/lib/assinatura";
import { ENDERECO_DO_SITE } from "@/lib/site";
import {
  consultarPagamento,
  criarPix,
  ErroDoMercadoPago,
  renovarToken,
  type Buscar,
} from "@/lib/pix-automatico/mercado-pago";

type Banco = PrismaClient;

/** Quanto tempo o Pix gerado vale. Depois disso, a tela gera outro. */
export const HORAS_DE_VALIDADE_DO_PIX = 72;
const MINUTOS_DE_FOLGA = 30;
/** Renova o acesso da dona quando faltar menos que isso para vencer. */
const DIAS_PARA_RENOVAR = 15;

function enderecoDoAviso(tipo: "cobranca" | "assinatura", id: string) {
  return `${ENDERECO_DO_SITE}/api/pix/mercado-pago?${tipo}=${encodeURIComponent(id)}`;
}

/** E-mail que o Mercado Pago exige do pagador. Sem e-mail na ficha, um endereço técnico. */
function emailDoPagador(email: string | null | undefined, referencia: string) {
  if (email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return email;
  const dominio = new URL(ENDERECO_DO_SITE).hostname;
  return `pagamento-${referencia}@${dominio}`;
}

/* ------------------------------------------------------- conta da dona */

export async function guardarConexao(
  db: Banco,
  usuarioId: string,
  credenciais: { token: string; renovacao: string | null; expiraEm: Date | null },
  nomeDaConta: string | null,
  agora = new Date(),
) {
  await db.usuario.update({
    where: { id: usuarioId },
    data: {
      mpTokenCifrado: cifrar(credenciais.token),
      mpRenovacaoCifrada: credenciais.renovacao ? cifrar(credenciais.renovacao) : null,
      mpTokenExpiraEm: credenciais.expiraEm,
      ...(nomeDaConta !== null ? { mpContaNome: nomeDaConta.slice(0, 120) } : {}),
      mpConectadoEm: agora,
    },
  });
}

export async function desconectar(db: Banco, usuarioId: string) {
  await db.usuario.update({
    where: { id: usuarioId },
    data: {
      mpTokenCifrado: null,
      mpRenovacaoCifrada: null,
      mpTokenExpiraEm: null,
      mpContaNome: null,
      mpConectadoEm: null,
    },
  });
}

/** O token da dona, renovado se estiver perto de vencer. Null: não está conectada. */
export async function tokenDaDona(db: Banco, usuarioId: string, buscar: Buscar = fetch, agora = new Date()) {
  const usuario = await db.usuario.findUnique({
    where: { id: usuarioId },
    select: { mpTokenCifrado: true, mpRenovacaoCifrada: true, mpTokenExpiraEm: true },
  });
  const token = decifrar(usuario?.mpTokenCifrado);
  if (!usuario || !token) return null;

  const pertoDeVencer =
    usuario.mpTokenExpiraEm &&
    usuario.mpTokenExpiraEm.getTime() - agora.getTime() < DIAS_PARA_RENOVAR * 24 * 60 * 60 * 1000;
  const renovacao = decifrar(usuario.mpRenovacaoCifrada);
  if (pertoDeVencer && renovacao) {
    try {
      const novas = await renovarToken(renovacao, buscar, agora);
      await guardarConexao(db, usuarioId, novas, null, agora);
      return novas.token;
    } catch {
      // Se não renovou, tenta com o que tem: ainda pode valer.
    }
  }
  if (usuario.mpTokenExpiraEm && usuario.mpTokenExpiraEm.getTime() <= agora.getTime()) return null;
  return token;
}

/* ------------------------------------------------------ limite do mês */

export async function pixAutomaticoDoMes(
  db: Banco,
  usuario: { id: string; assinatura?: AssinaturaParaPlano | null },
  agora = new Date(),
) {
  const limite = limiteDoPixAutomatico(usuario, agora);
  const gerados = await db.cobranca.findMany({
    where: { usuarioId: usuario.id, pixGeradoEm: { gte: inicioDoMes(agora) } },
    select: { clienteId: true },
    distinct: ["clienteId"],
  });
  const usados = new Set(gerados.map((item) => item.clienteId));
  const esgotado = limite !== null && usados.size >= limite;
  return {
    limite,
    usados: usados.size,
    esgotado,
    cabe: (clienteId: string) => limite !== 0 && (!esgotado || usados.has(clienteId)),
  };
}

/* --------------------------------------------- Pix da cobrança da dona */

export type ResultadoDoPix =
  | { erro: string }
  | { copiaECola: string; expiraEm: Date; novo: boolean };

export async function gerarPixDaCobranca(
  db: Banco,
  usuario: { id: string; nomeNegocio: string; assinatura?: AssinaturaParaPlano | null },
  cobrancaId: string,
  buscar: Buscar = fetch,
  agora = new Date(),
): Promise<ResultadoDoPix> {
  const cobranca = await db.cobranca.findFirst({
    where: { id: cobrancaId, usuarioId: usuario.id },
    select: {
      id: true,
      situacao: true,
      valorCentavos: true,
      clienteId: true,
      pixCopiaECola: true,
      pixExpiraEm: true,
      cliente: { select: { nome: true, email: true } },
    },
  });
  if (!cobranca) return { erro: "Não encontramos essa cobrança." };
  if (cobranca.situacao !== "aberta") return { erro: "Essa cobrança não está mais em aberto." };

  // O Pix que ainda vale é reaproveitado: a cliente pode já ter recebido esse código.
  if (
    cobranca.pixCopiaECola &&
    cobranca.pixExpiraEm &&
    cobranca.pixExpiraEm.getTime() - agora.getTime() > MINUTOS_DE_FOLGA * 60 * 1000
  ) {
    return { copiaECola: cobranca.pixCopiaECola, expiraEm: cobranca.pixExpiraEm, novo: false };
  }

  const mes = await pixAutomaticoDoMes(db, usuario, agora);
  if (mes.limite === 0) return { erro: "O Pix que se confirma sozinho vem a partir do plano Pro." };
  if (!mes.cabe(cobranca.clienteId)) {
    return {
      erro: `Você já usou o Pix que se confirma sozinho com ${mes.limite} clientes este mês, o limite do Pro. No VIP não tem limite.`,
    };
  }

  const token = await tokenDaDona(db, usuario.id, buscar, agora);
  if (!token) return { erro: "Conecte a sua conta do Mercado Pago em Cobranças > Ajustes." };

  try {
    const pix = await criarPix(
      token,
      {
        valorCentavos: cobranca.valorCentavos,
        descricao: `${usuario.nomeNegocio}: cobrança de ${cobranca.cliente.nome}`,
        referencia: cobranca.id,
        avisarEm: enderecoDoAviso("cobranca", cobranca.id),
        emailDoPagador: emailDoPagador(cobranca.cliente.email, cobranca.id),
        nomeDoPagador: cobranca.cliente.nome,
        expiraEm: new Date(agora.getTime() + HORAS_DE_VALIDADE_DO_PIX * 60 * 60 * 1000),
      },
      buscar,
    );
    await db.cobranca.updateMany({
      where: { id: cobranca.id, usuarioId: usuario.id },
      data: {
        mpPagamentoId: pix.id,
        pixCopiaECola: pix.copiaECola,
        pixExpiraEm: pix.expiraEm,
        pixGeradoEm: agora,
      },
    });
    return { copiaECola: pix.copiaECola, expiraEm: pix.expiraEm, novo: true };
  } catch (erro) {
    return { erro: erro instanceof ErroDoMercadoPago ? erro.message : "Não deu para gerar o Pix agora." };
  }
}

/**
 * Confere no Mercado Pago e dá baixa. Chamado pelo aviso do Mercado Pago e
 * pela tela da cobrança (para quando o aviso se perde). Devolve o que fez.
 */
export async function conferirPixDaCobranca(
  db: Banco,
  cobrancaId: string,
  pagamentoMpId: string | null,
  buscar: Buscar = fetch,
  agora = new Date(),
): Promise<"paga" | "ja_paga" | "aguardando" | "ignorado"> {
  const cobranca = await db.cobranca.findUnique({
    where: { id: cobrancaId },
    select: { id: true, usuarioId: true, situacao: true, valorCentavos: true, mpPagamentoId: true },
  });
  if (!cobranca) return "ignorado";
  if (cobranca.situacao === "paga") return "ja_paga";
  if (cobranca.situacao !== "aberta") return "ignorado";
  const id = pagamentoMpId ?? cobranca.mpPagamentoId;
  if (!id) return "ignorado";

  const token = await tokenDaDona(db, cobranca.usuarioId, buscar, agora);
  if (!token) return "ignorado";

  let pagamento;
  try {
    pagamento = await consultarPagamento(token, id, buscar);
  } catch {
    return "aguardando";
  }
  // O pagamento tem que ser desta cobrança e do valor dela, ou mais.
  if (pagamento.referencia !== cobranca.id) return "ignorado";
  if (!pagamento.aprovado) return "aguardando";
  if (pagamento.valorCentavos === null || pagamento.valorCentavos < cobranca.valorCentavos) return "ignorado";

  const resultado = await receberCobranca(db, cobranca.usuarioId, {
    id: cobranca.id,
    forma: "pix",
    pagaEm: hojeNoEstudio(pagamento.aprovadoEm ?? agora),
  });
  if ("erro" in resultado) return "aguardando";
  return resultado.resultado;
}

/* ------------------------------------------------- assinatura do Bossa */

export function pixDaAssinaturaLigado() {
  return Boolean(process.env.MERCADOPAGO_ACCESS_TOKEN);
}

export async function gerarPixDaAssinatura(
  db: Banco,
  usuario: { id: string; email: string; nome: string },
  plano: unknown,
  buscar: Buscar = fetch,
  agora = new Date(),
): Promise<ResultadoDoPix & { pagamentoId?: string }> {
  const token = process.env.MERCADOPAGO_ACCESS_TOKEN;
  if (!token) return { erro: "O Pix automático da assinatura ainda não está ligado." };

  const aviso = await avisarPix(db, { usuarioId: usuario.id, plano, observacao: null, agora });
  const pagamento = await db.pagamento.findFirst({
    where: { usuarioId: usuario.id, status: "aguardando" },
    select: { id: true, valorCentavos: true, plano: true, mpPagamentoId: true, pixCopiaECola: true, pixExpiraEm: true },
  });
  if (!pagamento) return { erro: "Não deu para preparar o pagamento. Tente de novo." };

  // O código só é reaproveitado se o plano não mudou (outro plano, outro valor).
  if (
    aviso.tipo === "mesmo" &&
    pagamento.pixCopiaECola &&
    pagamento.pixExpiraEm &&
    pagamento.pixExpiraEm.getTime() - agora.getTime() > MINUTOS_DE_FOLGA * 60 * 1000
  ) {
    return { copiaECola: pagamento.pixCopiaECola, expiraEm: pagamento.pixExpiraEm, novo: false, pagamentoId: pagamento.id };
  }

  try {
    const pix = await criarPix(
      token,
      {
        valorCentavos: pagamento.valorCentavos,
        descricao: `Assinatura Bossa (${pagamento.plano})`,
        referencia: pagamento.id,
        avisarEm: enderecoDoAviso("assinatura", pagamento.id),
        emailDoPagador: emailDoPagador(usuario.email, pagamento.id),
        nomeDoPagador: usuario.nome,
        expiraEm: new Date(agora.getTime() + HORAS_DE_VALIDADE_DO_PIX * 60 * 60 * 1000),
      },
      buscar,
    );
    await db.pagamento.updateMany({
      where: { id: pagamento.id, status: "aguardando" },
      data: { mpPagamentoId: pix.id, pixCopiaECola: pix.copiaECola, pixExpiraEm: pix.expiraEm },
    });
    return { copiaECola: pix.copiaECola, expiraEm: pix.expiraEm, novo: true, pagamentoId: pagamento.id };
  } catch (erro) {
    return { erro: erro instanceof ErroDoMercadoPago ? erro.message : "Não deu para gerar o Pix agora." };
  }
}

export async function conferirPixDaAssinatura(
  db: Banco,
  pagamentoId: string,
  pagamentoMpId: string | null,
  buscar: Buscar = fetch,
  agora = new Date(),
): Promise<"confirmado" | "aguardando" | "ignorado"> {
  const token = process.env.MERCADOPAGO_ACCESS_TOKEN;
  if (!token) return "ignorado";
  const pagamento = await db.pagamento.findUnique({
    where: { id: pagamentoId },
    select: { id: true, status: true, plano: true, valorCentavos: true, mpPagamentoId: true },
  });
  if (!pagamento || pagamento.status !== "aguardando") return "ignorado";
  const id = pagamentoMpId ?? pagamento.mpPagamentoId;
  if (!id) return "ignorado";

  let consultado;
  try {
    consultado = await consultarPagamento(token, id, buscar);
  } catch {
    return "aguardando";
  }
  if (consultado.referencia !== pagamento.id) return "ignorado";
  if (!consultado.aprovado) return "aguardando";
  if (consultado.valorCentavos === null || consultado.valorCentavos < pagamento.valorCentavos) return "ignorado";

  // Confirma só se o plano e o valor ainda são os do Pix pago.
  const resultado = await confirmarPix(db, pagamento.id, agora, {
    plano: pagamento.plano,
    valorCentavos: pagamento.valorCentavos,
  });
  return resultado ? "confirmado" : "ignorado";
}

/**
 * Rede de segurança: confere os Pix gerados que ainda estão em aberto, caso
 * o aviso do Mercado Pago tenha se perdido. Roda junto com a rotina dos
 * lembretes, no máximo 40 por vez.
 */
export async function conferirPixPendentes(db: Banco, buscar: Buscar = fetch, agora = new Date()) {
  const abertas = await db.cobranca.findMany({
    where: {
      situacao: "aberta",
      mpPagamentoId: { not: null },
      pixExpiraEm: { gt: new Date(agora.getTime() - 24 * 60 * 60 * 1000) },
    },
    select: { id: true },
    orderBy: { pixGeradoEm: "desc" },
    take: 40,
  });
  let pagas = 0;
  for (const { id } of abertas) {
    if ((await conferirPixDaCobranca(db, id, null, buscar, agora)) === "paga") pagas++;
  }
  return { conferidas: abertas.length, pagas };
}
