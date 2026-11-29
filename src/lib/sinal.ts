/**
 * Sinal no Pix para marcar pelo link (plano Pro).
 *
 * O sinal é uma cobrança do tipo "sinal" ligada ao horário. Ele faz parte do
 * preço: pago, não vira entrada (o atendimento concluído já entra inteiro) e
 * a cobrança do resto desconta o que veio de sinal. Se o cliente faltar, a
 * falta cria a entrada do sinal retido (lib/agenda-operacoes.ts).
 *
 * Sem tarefa agendada: quem não pagou no prazo tem o horário cancelado na
 * próxima vez que alguém abre a agenda ou a página pública (liberarSinaisVencidos).
 */
import type { Prisma, PrismaClient } from "@/generated/prisma";

type Banco = PrismaClient | Prisma.TransactionClient;

export const PERCENTUAIS_DE_SINAL = [0, 20, 30, 50, 100] as const;
export const PRAZOS_DO_SINAL = [1, 3, 12, 24, 0] as const;
export type ParaQuemDoSinal = "todos" | "faltosos";

export const ROTULO_DO_PRAZO: Record<number, string> = {
  1: "1 hora",
  3: "3 horas",
  12: "12 horas",
  24: "24 horas",
  0: "Não cancelar sozinho",
};

/** Menor sinal que vale a pena pedir: abaixo de R$ 1,00 o Pix nem compensa. */
export const SINAL_MINIMO_CENTAVOS = 100;

/** O valor do sinal em centavos inteiros. Zero quando não há sinal a pedir. */
export function valorDoSinal(precoCentavos: number, percentual: number) {
  if (!Number.isInteger(precoCentavos) || precoCentavos <= 0) return 0;
  if (!Number.isInteger(percentual) || percentual <= 0) return 0;
  const valor = Math.round((precoCentavos * Math.min(percentual, 100)) / 100);
  return valor < SINAL_MINIMO_CENTAVOS ? 0 : valor;
}

/** Se este cliente precisa pagar sinal, pela regra escolhida pela dona. */
export function pedeSinal(paraQuem: string, faltasDoCliente: number) {
  return paraQuem === "faltosos" ? faltasDoCliente > 0 : true;
}

/**
 * Cancela os horários marcados pelo link cujo sinal não chegou no prazo, e
 * cancela a cobrança do sinal junto. Devolve quantos foram liberados.
 * Prazo zero: a dona escolheu nunca cancelar sozinho.
 */
export async function liberarSinaisVencidos(db: Banco, usuarioId: string, agora = new Date()) {
  const config = await db.agendaOnline.findUnique({
    where: { usuarioId },
    select: { sinalPrazoHoras: true },
  });
  if (!config || config.sinalPrazoHoras <= 0) return 0;
  const limite = new Date(agora.getTime() - config.sinalPrazoHoras * 60 * 60 * 1000);

  const vencidos = await db.cobranca.findMany({
    where: {
      usuarioId,
      tipo: "sinal",
      situacao: "aberta",
      criadoEm: { lt: limite },
      agendamento: { status: "agendado" },
    },
    select: { id: true, agendamentoId: true },
  });
  if (vencidos.length === 0) return 0;

  const horarios = vencidos.map((item) => item.agendamentoId).filter((id): id is string => Boolean(id));
  await db.cobranca.updateMany({
    where: { id: { in: vencidos.map((item) => item.id) }, usuarioId, situacao: "aberta" },
    data: { situacao: "cancelada" },
  });
  const cancelados = await db.agendamento.updateMany({
    where: { id: { in: horarios }, usuarioId, status: "agendado" },
    data: { status: "cancelado" },
  });
  return cancelados.count;
}
