/**
 * Fidelização: quem sumiu, quem faz aniversário, quem faltou, e as mensagens
 * prontas para mandar no WhatsApp. Nada é enviado sozinho: o Bossa monta o
 * link do WhatsApp com o texto e quem aperta enviar é a dona.
 */
import type { PrismaClient } from "@/generated/prisma";
import { FUSO, primeiroNome } from "@/lib/formato";

type Banco = PrismaClient;

export const DIAS_PARA_SUMIDO = 60;

export type ClienteSumido = {
  id: string;
  nome: string;
  telefone: string;
  ultimaVisita: Date;
  diasSemVir: number;
};

/**
 * Quem veio ao menos uma vez (atendimento concluído), não vem há DIAS_PARA_SUMIDO
 * dias ou mais e não tem nada marcado daqui para frente.
 */
export async function clientesSumidos(
  db: Banco,
  usuarioId: string,
  agora = new Date(),
  dias = DIAS_PARA_SUMIDO,
): Promise<ClienteSumido[]> {
  const limite = new Date(agora.getTime() - dias * 24 * 60 * 60 * 1000);
  const ultimas = await db.agendamento.groupBy({
    by: ["clienteId"],
    where: { usuarioId, status: "concluido" },
    _max: { inicio: true },
  });
  const candidatos = ultimas.filter((linha) => linha._max.inicio && linha._max.inicio < limite);
  if (candidatos.length === 0) return [];

  const [comHorarioFuturo, clientes] = await Promise.all([
    db.agendamento.findMany({
      where: {
        usuarioId,
        clienteId: { in: candidatos.map((linha) => linha.clienteId) },
        status: "agendado",
        inicio: { gte: agora },
      },
      select: { clienteId: true },
      distinct: ["clienteId"],
    }),
    db.cliente.findMany({
      where: { usuarioId, id: { in: candidatos.map((linha) => linha.clienteId) } },
      select: { id: true, nome: true, telefone: true },
    }),
  ]);
  const voltam = new Set(comHorarioFuturo.map((linha) => linha.clienteId));
  const porId = new Map(clientes.map((cliente) => [cliente.id, cliente]));

  return candidatos
    .filter((linha) => !voltam.has(linha.clienteId) && porId.has(linha.clienteId))
    .map((linha) => {
      const cliente = porId.get(linha.clienteId)!;
      const ultimaVisita = linha._max.inicio!;
      return {
        ...cliente,
        ultimaVisita,
        diasSemVir: Math.floor((agora.getTime() - ultimaVisita.getTime()) / (24 * 60 * 60 * 1000)),
      };
    })
    .sort((a, b) => a.diasSemVir - b.diasSemVir);
}

/** Mês e dia de hoje no fuso do estúdio. */
function mesEDia(data: Date) {
  const partes = new Intl.DateTimeFormat("en-CA", { timeZone: FUSO, month: "2-digit", day: "2-digit" })
    .formatToParts(data)
    .reduce<Record<string, string>>((mapa, parte) => ({ ...mapa, [parte.type]: parte.value }), {});
  return { mes: Number(partes.month), dia: Number(partes.day) };
}

export type Aniversariante = {
  id: string;
  nome: string;
  telefone: string;
  dia: number;
  mes: number;
  /** 0 = hoje, 1 = amanhã... */
  emDias: number;
};

/**
 * Quem faz aniversário nos próximos `dias` dias, a contar de hoje. A data de
 * nascimento é guardada como dia puro (meia-noite UTC): lê-se em UTC.
 */
export async function aniversariantes(
  db: Banco,
  usuarioId: string,
  agora = new Date(),
  dias = 30,
): Promise<Aniversariante[]> {
  const clientes = await db.cliente.findMany({
    where: { usuarioId, nascimento: { not: null } },
    select: { id: true, nome: true, telefone: true, nascimento: true },
  });
  const hoje = mesEDia(agora);
  const anoAtual = Number(new Intl.DateTimeFormat("en-CA", { timeZone: FUSO, year: "numeric" }).format(agora));
  const baseHoje = Date.UTC(anoAtual, hoje.mes - 1, hoje.dia);

  const lista: Aniversariante[] = [];
  for (const cliente of clientes) {
    const nascimento = cliente.nascimento!;
    const mes = nascimento.getUTCMonth() + 1;
    const dia = nascimento.getUTCDate();
    let proximo = Date.UTC(anoAtual, mes - 1, dia);
    if (proximo < baseHoje) proximo = Date.UTC(anoAtual + 1, mes - 1, dia);
    const emDias = Math.round((proximo - baseHoje) / (24 * 60 * 60 * 1000));
    if (emDias <= dias) lista.push({ id: cliente.id, nome: cliente.nome, telefone: cliente.telefone, dia, mes, emDias });
  }
  return lista.sort((a, b) => a.emDias - b.emDias);
}

export type Faltoso = { id: string; nome: string; telefone: string; faltas: number };

/** Clientes com mais faltas, de todos os tempos. */
export async function clientesQueMaisFaltam(db: Banco, usuarioId: string, limite = 20): Promise<Faltoso[]> {
  const faltas = await db.agendamento.groupBy({
    by: ["clienteId"],
    where: { usuarioId, status: "faltou" },
    _count: { _all: true },
    orderBy: { _count: { clienteId: "desc" } },
    take: limite,
  });
  if (faltas.length === 0) return [];
  const clientes = await db.cliente.findMany({
    where: { usuarioId, id: { in: faltas.map((linha) => linha.clienteId) } },
    select: { id: true, nome: true, telefone: true },
  });
  const porId = new Map(clientes.map((cliente) => [cliente.id, cliente]));
  return faltas
    .filter((linha) => porId.has(linha.clienteId))
    .map((linha) => ({ ...porId.get(linha.clienteId)!, faltas: linha._count._all }));
}

/** Faltas de um conjunto de clientes, para mostrar ao lado do nome. */
export async function faltasPorCliente(db: Banco, usuarioId: string, clienteIds?: string[]) {
  const linhas = await db.agendamento.groupBy({
    by: ["clienteId"],
    where: { usuarioId, status: "faltou", ...(clienteIds ? { clienteId: { in: clienteIds } } : {}) },
    _count: { _all: true },
  });
  return new Map(linhas.map((linha) => [linha.clienteId, linha._count._all]));
}

/** Faltas do período e quanto elas valiam pelo preço guardado no horário. */
export async function resumoDasFaltas(db: Banco, usuarioId: string, de: Date, ate: Date) {
  const faltas = await db.agendamento.findMany({
    where: { usuarioId, status: "faltou", inicio: { gte: de, lt: ate } },
    select: { precoCentavos: true, servico: { select: { precoCentavos: true } } },
  });
  const atendidos = await db.agendamento.count({
    where: { usuarioId, status: "concluido", inicio: { gte: de, lt: ate } },
  });
  const perdido = faltas.reduce(
    (soma, item) => soma + (item.precoCentavos ?? item.servico.precoCentavos),
    0,
  );
  const total = faltas.length + atendidos;
  return {
    faltas: faltas.length,
    perdidoCentavos: perdido,
    /** Percentual inteiro das faltas sobre (faltas + concluídos). */
    taxa: total === 0 ? 0 : Math.round((faltas.length / total) * 100),
  };
}

// ---------------------------------------------------------------------------
// Mensagens prontas
// ---------------------------------------------------------------------------

type Estudio = { nomeNegocio: string; linkDaAgenda?: string | null };

export function mensagemDeSaudade(nome: string, estudio: Estudio) {
  const convite = estudio.linkDaAgenda
    ? ` Se quiser, é só escolher um horário por aqui: ${estudio.linkDaAgenda}`
    : " Quer que eu veja um horário para você?";
  return `Oi, ${primeiroNome(nome)}! Tudo bem? Aqui é do ${estudio.nomeNegocio}. Faz um tempinho que você não aparece e a gente sentiu sua falta.${convite}`;
}

export function mensagemDeAniversario(nome: string, estudio: Estudio) {
  const convite = estudio.linkDaAgenda
    ? ` Que tal comemorar se cuidando? Marque seu horário: ${estudio.linkDaAgenda}`
    : " Que tal comemorar se cuidando? Me chama que eu vejo um horário para você.";
  return `Feliz aniversário, ${primeiroNome(nome)}! 🎉 Todo mundo aqui do ${estudio.nomeNegocio} deseja um ano lindo para você.${convite}`;
}

export function mensagemDeAvaliacao(nome: string, estudio: Estudio & { linkAvaliacao: string }) {
  return `Oi, ${primeiroNome(nome)}! Obrigada por vir ao ${estudio.nomeNegocio} hoje. Se você gostou, pode deixar uma avaliação rapidinha no Google? Ajuda muito a gente: ${estudio.linkAvaliacao}`;
}

export function mensagemDeFalta(nome: string, estudio: Estudio) {
  const convite = estudio.linkDaAgenda
    ? ` Se quiser remarcar, é só escolher outro horário aqui: ${estudio.linkDaAgenda}`
    : " Quer remarcar? Me fala o melhor dia para você.";
  return `Oi, ${primeiroNome(nome)}! Sentimos sua falta hoje no ${estudio.nomeNegocio}. Aconteceu alguma coisa?${convite}`;
}

/** Aceita só endereço https do Google (g.page, maps, search, goo.gl). */
export function lerLinkDeAvaliacao(texto: string): { link: string | null } | { erro: string } {
  const limpo = texto.trim();
  if (!limpo) return { link: null };
  let url: URL;
  try {
    url = new URL(limpo);
  } catch {
    return { erro: "Cole o link inteiro, começando com https://" };
  }
  const host = url.hostname.toLowerCase();
  const doGoogle =
    host === "g.page" ||
    host === "goo.gl" ||
    host === "maps.app.goo.gl" ||
    host.endsWith(".google.com") ||
    host === "google.com" ||
    host.endsWith(".google.com.br") ||
    host === "google.com.br";
  if (url.protocol !== "https:" || !doGoogle) {
    return { erro: "Esse link não é do Google. Pegue o link \"Pedir avaliações\" no seu Perfil da Empresa no Google." };
  }
  return { link: url.toString().slice(0, 500) };
}
