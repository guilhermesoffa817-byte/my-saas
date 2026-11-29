import "server-only";

import type { PrismaClient } from "@/generated/prisma";
import { dataCurta } from "@/lib/formato";
import {
  linhaDeCuidados,
  observacoesComCuidados,
  type ResumoDoAtendimento,
} from "@/lib/atendimento-gravado";

/**
 * Gravar, buscar e apagar atendimentos gravados. Tudo filtrado pelo estúdio:
 * um id de cliente ou de horário de outra conta não passa.
 */

type Banco = PrismaClient;

export type NovoAtendimento = {
  clienteId: string;
  agendamentoId?: string | null;
  consentimentoEm: Date;
  transcricao: string;
  resumo: ResumoDoAtendimento;
  feitoPelaIa: boolean;
  /** Copia os cuidados (alergias etc.) para as observações da ficha. */
  copiarCuidados: boolean;
};

export async function gravarAtendimento(db: Banco, usuarioId: string, dados: NovoAtendimento) {
  const cliente = await db.cliente.findFirst({ where: { id: dados.clienteId, usuarioId } });
  if (!cliente) return { ok: false as const, erro: "Não encontramos essa cliente na sua lista." };

  let agendamentoId: string | null = null;
  if (dados.agendamentoId) {
    const horario = await db.agendamento.findFirst({
      where: { id: dados.agendamentoId, usuarioId, clienteId: cliente.id },
      select: { id: true },
    });
    agendamentoId = horario?.id ?? null;
  }

  const { retornoEmDias, ...textos } = dados.resumo;
  const vazioViraNulo = (texto: string) => texto.trim() || null;

  const gravado = await db.$transaction(async (tx) => {
    const novo = await tx.atendimentoGravado.create({
      data: {
        usuarioId,
        clienteId: cliente.id,
        agendamentoId,
        consentimentoEm: dados.consentimentoEm,
        transcricao: dados.transcricao,
        resumo: textos.resumo.trim(),
        procedimento: vazioViraNulo(textos.procedimento),
        produtos: vazioViraNulo(textos.produtos),
        preferencias: vazioViraNulo(textos.preferencias),
        cuidados: vazioViraNulo(textos.cuidados),
        proximosPassos: vazioViraNulo(textos.proximosPassos),
        retornoEmDias,
        feitoPelaIa: dados.feitoPelaIa,
      },
    });
    if (dados.copiarCuidados && textos.cuidados.trim()) {
      const linha = linhaDeCuidados(textos.cuidados, dataCurta(novo.criadoEm));
      await tx.cliente.update({
        where: { id: cliente.id },
        data: { observacoes: observacoesComCuidados(cliente.observacoes, linha) },
      });
    }
    return novo;
  });
  return { ok: true as const, atendimento: gravado, cliente };
}

export async function apagarAtendimentoGravado(db: Banco, usuarioId: string, id: string) {
  const apagou = await db.atendimentoGravado.deleteMany({ where: { id, usuarioId } });
  return apagou.count > 0;
}

/**
 * Busca pelo nome da cliente ou por qualquer palavra do que foi dito e do
 * resumo ("henna", "alergia", "Marina"). Sem termo, os mais recentes.
 */
export async function buscarAtendimentos(
  db: Banco,
  usuarioId: string,
  { termo = "", clienteId, limite = 200 }: { termo?: string; clienteId?: string; limite?: number } = {},
) {
  const busca = termo.trim();
  const contem = { contains: busca, mode: "insensitive" as const };
  return db.atendimentoGravado.findMany({
    where: {
      usuarioId,
      ...(clienteId ? { clienteId } : {}),
      ...(busca
        ? {
            OR: [
              { cliente: { nome: contem } },
              { resumo: contem },
              { transcricao: contem },
              { procedimento: contem },
              { produtos: contem },
              { preferencias: contem },
              { cuidados: contem },
              { proximosPassos: contem },
            ],
          }
        : {}),
    },
    orderBy: { criadoEm: "desc" },
    take: limite,
    include: { cliente: { select: { id: true, nome: true } } },
  });
}
