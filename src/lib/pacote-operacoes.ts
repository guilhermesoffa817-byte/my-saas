/**
 * Pacotes de sessões (plano Pro): "10 escovas por R$ 350".
 *
 * Vender um pacote cria, na mesma transação, o pacote do cliente e uma
 * cobrança solta do tipo "pacote". Paga, ela vira entrada nas Finanças como
 * qualquer cobrança solta: o dinheiro do pacote entra quando é pago, uma vez.
 *
 * Usar uma sessão liga o horário ao pacote e tira o preço do serviço desse
 * horário (fica só o que houver na comanda): o dinheiro já entrou na venda, e
 * contar de novo no atendimento seria faturar duas vezes.
 *
 * Saldo = sessões − horários ligados ao pacote que não foram cancelados.
 * Falta gasta a sessão (regra comum dos estúdios); cancelar devolve.
 */
import type { Prisma, PrismaClient } from "@/generated/prisma";
import { conferirMesesAbertos, mesDoInstante } from "@/lib/fechamento/trava";
import { hojeNoEstudio, somarDiasPuros } from "@/lib/formato";
import { totalDaComanda } from "@/lib/comanda-operacoes";

type Banco = PrismaClient;
type Transacao = Prisma.TransactionClient;

export type Resultado = { ok: true; id?: string } | { erro: string };

/** Status que gastam sessão do pacote. */
const GASTAM_SESSAO = ["agendado", "concluido", "faltou"];

export async function criarPacote(
  db: Banco,
  usuarioId: string,
  entrada: { nome: string; servicoId: string; sessoes: number; precoCentavos: number; validadeDias: number | null },
): Promise<Resultado> {
  const nome = entrada.nome.replace(/\s+/g, " ").trim().slice(0, 80);
  if (nome.length < 2) return { erro: "Dê um nome ao pacote, como \"10 escovas\"." };
  if (!Number.isInteger(entrada.sessoes) || entrada.sessoes < 2 || entrada.sessoes > 100) {
    return { erro: "Um pacote tem de 2 a 100 sessões." };
  }
  if (!Number.isInteger(entrada.precoCentavos) || entrada.precoCentavos <= 0 || entrada.precoCentavos > 100_000_000) {
    return { erro: "Informe o preço do pacote, como 350,00." };
  }
  if (
    entrada.validadeDias !== null &&
    (!Number.isInteger(entrada.validadeDias) || entrada.validadeDias < 1 || entrada.validadeDias > 730)
  ) {
    return { erro: "A validade vai de 1 a 730 dias, ou fica em branco para não vencer." };
  }
  const servico = await db.servico.findFirst({
    where: { id: entrada.servicoId, usuarioId },
    select: { id: true },
  });
  if (!servico) return { erro: "Escolha o serviço do pacote." };

  const criado = await db.pacoteDeServico.create({
    data: {
      usuarioId,
      nome,
      servicoId: servico.id,
      sessoes: entrada.sessoes,
      precoCentavos: entrada.precoCentavos,
      validadeDias: entrada.validadeDias,
    },
    select: { id: true },
  });
  return { ok: true, id: criado.id };
}

/** Tira o pacote da vitrine. Quem já comprou continua com o seu. */
export async function arquivarPacote(db: Banco, usuarioId: string, id: string, ativo: boolean) {
  await db.pacoteDeServico.updateMany({ where: { id, usuarioId }, data: { ativo } });
}

export async function venderPacote(
  db: Banco,
  usuarioId: string,
  entrada: { pacoteId: string; clienteId: string; agora?: Date },
): Promise<Resultado> {
  const hoje = hojeNoEstudio(entrada.agora ?? new Date());
  return db.$transaction(async (tx) => {
    const [pacote, cliente] = await Promise.all([
      tx.pacoteDeServico.findFirst({
        where: { id: entrada.pacoteId, usuarioId, ativo: true },
        select: { id: true, nome: true, servicoId: true, sessoes: true, precoCentavos: true, validadeDias: true },
      }),
      tx.cliente.findFirst({ where: { id: entrada.clienteId, usuarioId }, select: { id: true } }),
    ]);
    if (!pacote) return { erro: "Esse pacote não está mais à venda." };
    if (!cliente) return { erro: "Não encontramos esse cliente na sua lista." };

    const cobranca = await tx.cobranca.create({
      data: {
        usuarioId,
        clienteId: cliente.id,
        valorCentavos: pacote.precoCentavos,
        vencimento: hoje,
        tipo: "pacote",
        descricao: `Pacote ${pacote.nome}`,
      },
      select: { id: true },
    });
    const vendido = await tx.pacoteDoCliente.create({
      data: {
        usuarioId,
        clienteId: cliente.id,
        pacoteDeServicoId: pacote.id,
        servicoId: pacote.servicoId,
        nome: pacote.nome,
        sessoes: pacote.sessoes,
        precoCentavos: pacote.precoCentavos,
        compradoEm: hoje,
        validoAte: pacote.validadeDias ? somarDiasPuros(hoje, pacote.validadeDias) : null,
        cobrancaId: cobranca.id,
      },
      select: { id: true },
    });
    return { ok: true as const, id: cobranca.id, pacoteDoClienteId: vendido.id };
  });
}

export type PacoteComSaldo = {
  id: string;
  nome: string;
  servicoId: string;
  sessoes: number;
  usadas: number;
  restantes: number;
  validoAte: Date | null;
  vencido: boolean;
  pago: boolean;
};

/** Os pacotes de um cliente (ou de todos, sem clienteId), com o saldo de cada um. */
export async function pacotesComSaldo(
  db: Banco | Transacao,
  usuarioId: string,
  filtro: { clienteId?: string; clienteIds?: string[] } = {},
  agora = new Date(),
) {
  const hoje = hojeNoEstudio(agora);
  const pacotes = await db.pacoteDoCliente.findMany({
    where: {
      usuarioId,
      ...(filtro.clienteId ? { clienteId: filtro.clienteId } : {}),
      ...(filtro.clienteIds ? { clienteId: { in: filtro.clienteIds } } : {}),
    },
    orderBy: { compradoEm: "desc" },
    select: {
      id: true,
      clienteId: true,
      nome: true,
      servicoId: true,
      sessoes: true,
      validoAte: true,
      cobranca: { select: { situacao: true } },
      _count: { select: { agendamentos: { where: { status: { in: GASTAM_SESSAO } } } } },
    },
  });
  return pacotes.map((pacote) => {
    const usadas = pacote._count.agendamentos;
    return {
      id: pacote.id,
      clienteId: pacote.clienteId,
      nome: pacote.nome,
      servicoId: pacote.servicoId,
      sessoes: pacote.sessoes,
      usadas,
      restantes: Math.max(0, pacote.sessoes - usadas),
      validoAte: pacote.validoAte,
      vencido: pacote.validoAte !== null && pacote.validoAte < hoje,
      // Sem cobrança (apagada) conta como acertado por fora.
      pago: !pacote.cobranca || pacote.cobranca.situacao === "paga",
    };
  });
}

/** Liga um horário agendado a uma sessão do pacote do mesmo cliente e serviço. */
export async function usarSessaoDoPacote(
  db: Banco,
  usuarioId: string,
  entrada: { agendamentoId: string; pacoteDoClienteId: string; agora?: Date },
): Promise<Resultado> {
  return db.$transaction(async (tx) => {
    const atendimento = await tx.agendamento.findFirst({
      where: { id: entrada.agendamentoId, usuarioId },
      select: {
        id: true,
        status: true,
        inicio: true,
        clienteId: true,
        servicoId: true,
        pacoteDoClienteId: true,
        itensDaComanda: { select: { quantidade: true, valorUnitarioCentavos: true } },
        cobrancas: { where: { situacao: { not: "cancelada" } }, select: { id: true } },
      },
    });
    if (!atendimento) return { erro: "Não encontramos esse horário na sua agenda." };
    if (atendimento.pacoteDoClienteId) return { erro: "Esse horário já usa uma sessão de pacote." };
    if (atendimento.status !== "agendado" && atendimento.status !== "concluido") {
      return { erro: "Só horário agendado ou concluído usa sessão de pacote." };
    }
    if (atendimento.cobrancas.length > 0) {
      return { erro: "Esse horário já tem cobrança. Cancele a cobrança antes de usar o pacote." };
    }
    if (atendimento.status === "concluido") {
      const fechado = await conferirMesesAbertos(tx, usuarioId, [mesDoInstante(atendimento.inicio)]);
      if (fechado) return { erro: fechado.erro };
    }

    // A trava na linha do pacote segura dois toques ao mesmo tempo na última sessão.
    await tx.$queryRaw`SELECT id FROM "PacoteDoCliente" WHERE id = ${entrada.pacoteDoClienteId} FOR UPDATE`;
    const [pacote] = await pacotesComSaldo(tx, usuarioId, { clienteId: atendimento.clienteId }, entrada.agora).then(
      (lista) => lista.filter((item) => item.id === entrada.pacoteDoClienteId),
    );
    if (!pacote) return { erro: "Esse pacote não é deste cliente." };
    if (pacote.servicoId !== atendimento.servicoId) return { erro: "Esse pacote é de outro serviço." };
    if (pacote.vencido) return { erro: "Esse pacote já venceu." };
    if (pacote.restantes <= 0) return { erro: "Esse pacote não tem mais sessões." };

    await tx.agendamento.updateMany({
      where: { id: atendimento.id, usuarioId },
      data: { pacoteDoClienteId: pacote.id, precoCentavos: totalDaComanda(atendimento.itensDaComanda) },
    });
    return { ok: true as const };
  });
}

/** Desliga o horário do pacote: a sessão volta e o preço do serviço volta ao horário. */
export async function tirarDoPacote(db: Banco, usuarioId: string, agendamentoId: string): Promise<Resultado> {
  return db.$transaction(async (tx) => {
    const atendimento = await tx.agendamento.findFirst({
      where: { id: agendamentoId, usuarioId },
      select: {
        id: true,
        status: true,
        inicio: true,
        pacoteDoClienteId: true,
        servico: { select: { precoCentavos: true } },
        itensDaComanda: { select: { quantidade: true, valorUnitarioCentavos: true } },
        cobrancas: { where: { situacao: { not: "cancelada" } }, select: { id: true } },
      },
    });
    if (!atendimento || !atendimento.pacoteDoClienteId) return { erro: "Esse horário não usa pacote." };
    if (atendimento.cobrancas.length > 0) {
      return { erro: "Esse horário já tem cobrança. Cancele a cobrança antes de tirar do pacote." };
    }
    if (atendimento.status === "concluido") {
      const fechado = await conferirMesesAbertos(tx, usuarioId, [mesDoInstante(atendimento.inicio)]);
      if (fechado) return { erro: fechado.erro };
    }
    await tx.agendamento.updateMany({
      where: { id: atendimento.id, usuarioId },
      data: {
        pacoteDoClienteId: null,
        precoCentavos: atendimento.servico.precoCentavos + totalDaComanda(atendimento.itensDaComanda),
      },
    });
    return { ok: true as const };
  });
}
