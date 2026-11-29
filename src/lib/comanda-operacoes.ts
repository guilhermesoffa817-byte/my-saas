/**
 * Comanda: o que entrou no atendimento além do serviço (um produto vendido,
 * um serviço extra).
 *
 * Cada item soma no preço do atendimento (Agendamento.precoCentavos) na mesma
 * transação. Assim Finanças, relatório, comissão e a cobrança do horário
 * enxergam o total sem mudar uma linha: todos já leem precoDoAtendimento().
 *
 * Com cobrança do atendimento aberta ou paga, a comanda fica parada: mudar o
 * total por trás deixaria a cobrança com um valor e o atendimento com outro.
 * Atendimento concluído num mês fechado também não muda.
 */
import type { PrismaClient } from "@/generated/prisma";
import { conferirMesesAbertos, mesDoInstante } from "@/lib/fechamento/trava";
import { VALOR_MAXIMO_EM_CENTAVOS } from "@/lib/formato";

type Banco = PrismaClient;

export type ResultadoDaComanda = { ok: true } | { erro: string };

export const LIMITE_DE_ITENS = 30;

async function conferirAtendimento(
  tx: Parameters<Parameters<Banco["$transaction"]>[0]>[0],
  usuarioId: string,
  agendamentoId: string,
) {
  const atendimento = await tx.agendamento.findFirst({
    where: { id: agendamentoId, usuarioId },
    select: {
      id: true,
      status: true,
      inicio: true,
      precoCentavos: true,
      servico: { select: { precoCentavos: true } },
      cobrancas: {
        where: { situacao: { not: "cancelada" }, tipo: { not: "sinal" } },
        select: { id: true },
      },
      _count: { select: { itensDaComanda: true } },
    },
  });
  if (!atendimento) return { erro: "Não encontramos esse horário na sua agenda." } as const;
  if (atendimento.status === "cancelado" || atendimento.status === "faltou") {
    return { erro: "Esse horário não aconteceu. A comanda só vale para atendimento agendado ou concluído." } as const;
  }
  if (atendimento.cobrancas.length > 0) {
    return {
      erro: "Esse horário já tem cobrança. Para mudar a comanda, cancele a cobrança antes e cobre de novo com o total.",
    } as const;
  }
  if (atendimento.status === "concluido") {
    const fechado = await conferirMesesAbertos(tx, usuarioId, [mesDoInstante(atendimento.inicio)]);
    if (fechado) return { erro: fechado.erro } as const;
  }
  return { atendimento } as const;
}

export async function adicionarItemNaComanda(
  db: Banco,
  usuarioId: string,
  entrada: { agendamentoId: string; descricao: string; quantidade: number; valorUnitarioCentavos: number },
): Promise<ResultadoDaComanda> {
  const descricao = entrada.descricao.replace(/\s+/g, " ").trim().slice(0, 80);
  if (descricao.length < 2) return { erro: "Escreva o que foi vendido, como \"Shampoo\" ou \"Hidratação extra\"." };
  if (!Number.isInteger(entrada.quantidade) || entrada.quantidade < 1 || entrada.quantidade > 99) {
    return { erro: "A quantidade vai de 1 a 99." };
  }
  if (!Number.isInteger(entrada.valorUnitarioCentavos) || entrada.valorUnitarioCentavos <= 0) {
    return { erro: "Informe um valor maior que zero, como 35,00." };
  }
  const total = entrada.quantidade * entrada.valorUnitarioCentavos;
  if (total > 10_000_000) return { erro: "Esse valor está alto demais para um item de comanda." };

  return db.$transaction(async (tx) => {
    const conferido = await conferirAtendimento(tx, usuarioId, entrada.agendamentoId);
    if ("erro" in conferido) return { erro: conferido.erro! };
    const { atendimento } = conferido;
    if (atendimento._count.itensDaComanda >= LIMITE_DE_ITENS) {
      return { erro: `A comanda aceita até ${LIMITE_DE_ITENS} itens.` };
    }
    const atual = atendimento.precoCentavos ?? atendimento.servico.precoCentavos;
    if (atual + total > VALOR_MAXIMO_EM_CENTAVOS) return { erro: "Esse valor está alto demais." };

    await tx.itemDaComanda.create({
      data: {
        usuarioId,
        agendamentoId: atendimento.id,
        descricao,
        quantidade: entrada.quantidade,
        valorUnitarioCentavos: entrada.valorUnitarioCentavos,
      },
    });
    await tx.agendamento.updateMany({
      where: { id: atendimento.id, usuarioId },
      data: { precoCentavos: atual + total },
    });
    return { ok: true as const };
  });
}

export async function removerItemDaComanda(
  db: Banco,
  usuarioId: string,
  itemId: string,
): Promise<ResultadoDaComanda> {
  return db.$transaction(async (tx) => {
    const item = await tx.itemDaComanda.findFirst({
      where: { id: itemId, usuarioId },
      select: { id: true, agendamentoId: true, quantidade: true, valorUnitarioCentavos: true },
    });
    if (!item) return { erro: "Esse item já saiu da comanda." };
    const conferido = await conferirAtendimento(tx, usuarioId, item.agendamentoId);
    if ("erro" in conferido) return { erro: conferido.erro! };
    const { atendimento } = conferido;
    const atual = atendimento.precoCentavos ?? atendimento.servico.precoCentavos;

    await tx.itemDaComanda.deleteMany({ where: { id: item.id, usuarioId } });
    await tx.agendamento.updateMany({
      where: { id: atendimento.id, usuarioId },
      data: { precoCentavos: Math.max(0, atual - item.quantidade * item.valorUnitarioCentavos) },
    });
    return { ok: true as const };
  });
}

/** Soma dos itens da comanda, em centavos. */
export function totalDaComanda(itens: { quantidade: number; valorUnitarioCentavos: number }[]) {
  return itens.reduce((soma, item) => soma + item.quantidade * item.valorUnitarioCentavos, 0);
}
