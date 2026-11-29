/**
 * O lembrete do horário no banco: a rotina que manda, e o que a cliente faz
 * no link (confirmar ou pedir para remarcar).
 */
import { randomBytes } from "node:crypto";
import type { PrismaClient } from "@/generated/prisma";
import { podeUsar } from "@/lib/recursos";
import { telefoneParaWhatsApp } from "@/lib/telefone";
import { ehContaDeExemplo } from "@/lib/demonstracao/conta";
import { JANELAS, lembreteDevido, parametrosDoModelo, type MomentoDoLembrete } from "@/lib/lembrete-de-horario/regras";
import { enviarModelo, whatsappLigado, type Envio } from "@/lib/lembrete-de-horario/whatsapp";

type Banco = PrismaClient;

/** Código do link público: 16 caracteres, difícil de adivinhar. */
export function novoCodigo() {
  return randomBytes(12).toString("base64url");
}

/** O código do horário, criado na primeira vez que alguém precisa dele. */
export async function codigoDoHorario(db: Banco, usuarioId: string, agendamentoId: string) {
  const atual = await db.agendamento.findFirst({
    where: { id: agendamentoId, usuarioId },
    select: { codigoConfirmacao: true },
  });
  if (!atual) return null;
  if (atual.codigoConfirmacao) return atual.codigoConfirmacao;
  const codigo = novoCodigo();
  // Só grava se ainda estiver vazio: duas chamadas juntas ficam com o mesmo código.
  await db.agendamento.updateMany({
    where: { id: agendamentoId, usuarioId, codigoConfirmacao: null },
    data: { codigoConfirmacao: codigo },
  });
  const final = await db.agendamento.findFirst({
    where: { id: agendamentoId, usuarioId },
    select: { codigoConfirmacao: true },
  });
  return final?.codigoConfirmacao ?? null;
}

export type RelatorioDaRotina = { enviados: number; falhas: number; pulados: number };

type Enviar = (pedido: Parameters<typeof enviarModelo>[0]) => Promise<Envio>;

/**
 * Manda os lembretes que vencem agora. Roda a cada 15 minutos pela função
 * agendada da Netlify. Cada lembrete é "reservado" no banco antes de sair
 * (o par horário e momento é único), então rotina em dobro não manda em dobro.
 */
export async function mandarLembretesDevidos(
  db: Banco,
  agora = new Date(),
  enviar: Enviar = (pedido) => enviarModelo(pedido),
): Promise<RelatorioDaRotina> {
  const relatorio: RelatorioDaRotina = { enviados: 0, falhas: 0, pulados: 0 };
  if (!whatsappLigado()) return relatorio;

  const horarios = await db.agendamento.findMany({
    where: {
      status: "agendado",
      remarcarPedidoEm: null,
      inicio: {
        gt: new Date(agora.getTime() + JANELAS.duas_horas.desde),
        lte: new Date(agora.getTime() + JANELAS.vespera.ate),
      },
      usuario: { lembreteDeHorario: true },
      cliente: { semLembretes: false },
    },
    select: {
      id: true,
      usuarioId: true,
      inicio: true,
      status: true,
      confirmadoEm: true,
      remarcarPedidoEm: true,
      codigoConfirmacao: true,
      lembretes: { select: { momento: true } },
      cliente: { select: { nome: true, telefone: true } },
      servico: { select: { nome: true } },
      usuario: {
        select: { id: true, papel: true, nomeNegocio: true, assinatura: { select: { status: true, plano: true, validaAte: true } } },
      },
    },
    orderBy: { inicio: "asc" },
    take: 500,
  });

  for (const horario of horarios) {
    const momento = lembreteDevido(
      { ...horario, jaEnviados: horario.lembretes.map((item) => item.momento) },
      agora,
    );
    if (!momento) continue;
    if (ehContaDeExemplo(horario.usuario) || !podeUsar(horario.usuario, "lembreteDeHorario", agora)) {
      relatorio.pulados++;
      continue;
    }
    const telefone = telefoneParaWhatsApp(horario.cliente.telefone);
    if (!telefone.certo) {
      relatorio.pulados++;
      continue;
    }

    const reservado = await reservar(db, horario.usuarioId, horario.id, momento);
    if (!reservado) continue;

    const codigo = horario.codigoConfirmacao ?? (await codigoDoHorario(db, horario.usuarioId, horario.id));
    if (!codigo) continue;

    const envio = await enviar({
      para: telefone.paraWhatsApp,
      momento,
      codigo,
      parametros: parametrosDoModelo({
        cliente: horario.cliente.nome,
        negocio: horario.usuario.nomeNegocio,
        servico: horario.servico.nome,
        inicio: horario.inicio,
        codigo,
      }),
    });
    await db.lembreteDeAgendamento.update({
      where: { id: reservado },
      data: envio.ok ? { situacao: "enviado", detalhe: envio.id } : { situacao: "falhou", detalhe: envio.motivo },
    });
    if (envio.ok) relatorio.enviados++;
    else relatorio.falhas++;
  }
  return relatorio;
}

async function reservar(db: Banco, usuarioId: string, agendamentoId: string, momento: MomentoDoLembrete) {
  try {
    const criado = await db.lembreteDeAgendamento.create({
      data: { usuarioId, agendamentoId, momento },
      select: { id: true },
    });
    return criado.id;
  } catch (erro) {
    if ((erro as { code?: string }).code === "P2002") return null;
    throw erro;
  }
}

/* ------------------------------------------------- o link da cliente */

export async function horarioPeloCodigo(db: Banco, codigo: string) {
  if (!/^[A-Za-z0-9_-]{10,40}$/.test(codigo)) return null;
  return db.agendamento.findUnique({
    where: { codigoConfirmacao: codigo },
    select: {
      id: true,
      inicio: true,
      status: true,
      confirmadoEm: true,
      remarcarPedidoEm: true,
      cliente: { select: { nome: true } },
      servico: { select: { nome: true } },
      usuario: { select: { nomeNegocio: true, telefone: true } },
    },
  });
}

/** A cliente confirmou. Só vale para horário marcado e que ainda não passou. */
export async function confirmarPeloCodigo(db: Banco, codigo: string, agora = new Date()) {
  const { count } = await db.agendamento.updateMany({
    where: { codigoConfirmacao: codigo, status: "agendado", inicio: { gt: agora } },
    data: { confirmadoEm: agora, remarcarPedidoEm: null },
  });
  return count === 1;
}

/** A cliente pediu para remarcar. O horário continua na agenda até a dona decidir. */
export async function pedirRemarcarPeloCodigo(db: Banco, codigo: string, agora = new Date()) {
  const { count } = await db.agendamento.updateMany({
    where: { codigoConfirmacao: codigo, status: "agendado", inicio: { gt: agora } },
    data: { remarcarPedidoEm: agora, confirmadoEm: null },
  });
  return count === 1;
}
