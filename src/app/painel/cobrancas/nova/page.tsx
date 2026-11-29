import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { exigirLeituraDoRecurso } from "@/lib/guardas";
import { Cartao, TituloDaTela } from "@/componentes/ui/cartao";
import { Vazio } from "@/componentes/ui/estados";
import { dataEHora, emReais, hojeNoEstudio, paraDataPura } from "@/lib/formato";
import { precoDoAtendimento } from "@/lib/preco-do-atendimento";
import { FormularioDeCobranca } from "./formulario";

export const metadata = { title: "Nova cobrança" };
export const dynamic = "force-dynamic";

export default async function PaginaNovaCobranca({
  searchParams,
}: {
  searchParams: Promise<{ agendamento?: string; cliente?: string }>;
}) {
  const { usuario } = await exigirLeituraDoRecurso("cobrar");
  const { agendamento: agendamentoId, cliente: clienteId } = await searchParams;

  // O horário é buscado com o estúdio da sessão junto: um id de outro estúdio
  // simplesmente não encontra nada.
  const agendamento = agendamentoId
    ? await prisma.agendamento.findFirst({
        where: { id: agendamentoId, usuarioId: usuario.id },
        select: {
          id: true,
          inicio: true,
          precoCentavos: true,
          cliente: { select: { id: true, nome: true } },
          servico: { select: { nome: true, precoCentavos: true } },
          // O sinal já pago faz parte do preço: a cobrança pede só o resto.
          cobrancas: {
            where: { tipo: "sinal", situacao: "paga" },
            select: { valorCentavos: true },
          },
        },
      })
    : null;

  if (agendamentoId && !agendamento) notFound();

  const clientes = agendamento
    ? []
    : await prisma.cliente.findMany({
        where: { usuarioId: usuario.id },
        orderBy: { nome: "asc" },
        select: { id: true, nome: true },
      });

  const escolhido = agendamento?.cliente.id ?? clienteId;
  if (clienteId && !agendamento) {
    const existe = await prisma.cliente.findFirst({
      where: { id: clienteId, usuarioId: usuario.id },
      select: { id: true },
    });
    if (!existe) notFound();
  }

  // O preço guardado no horário, que é o do dia em que ele foi marcado.
  const sinalPago = agendamento
    ? agendamento.cobrancas.reduce((soma, c) => soma + c.valorCentavos, 0)
    : 0;
  const valor = agendamento
    ? (Math.max(0, precoDoAtendimento(agendamento) - sinalPago) / 100).toFixed(2).replace(".", ",")
    : "";

  return (
    <div className="space-y-6">
      <TituloDaTela
        explicacao={
          agendamento
            ? `${agendamento.cliente.nome} · ${agendamento.servico.nome} · ${dataEHora(agendamento.inicio)}${sinalPago > 0 ? ` · Já pago de sinal: ${emReais(sinalPago)}` : ""}`
            : "Confira o valor e o prazo. A mensagem vem na tela seguinte."
        }
      >
        Cobrar
      </TituloDaTela>

      {!agendamento && clientes.length === 0 ? (
        <Vazio
          titulo="Você ainda não tem clientes"
          texto="Para cobrar, primeiro cadastre quem você atende."
          acao={{ rotulo: "Cadastrar um cliente", href: "/painel/clientes" }}
        />
      ) : (
        <Cartao>
          <FormularioDeCobranca
            clientes={clientes}
            clienteEscolhido={escolhido}
            agendamentoId={agendamento?.id}
            valorSugerido={valor}
            hoje={paraDataPura(hojeNoEstudio())}
          />
        </Cartao>
      )}
    </div>
  );
}
