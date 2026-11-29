import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { agoraDoPedido } from "@/lib/agora";
import { horarioPeloCodigo } from "@/lib/lembrete-de-horario/operacoes";
import { quandoPorExtenso } from "@/lib/lembrete-de-horario/regras";
import { primeiroNome } from "@/lib/formato";
import { linkDoWhatsApp, telefoneParaWhatsApp } from "@/lib/telefone";
import { BotaoEnviar } from "@/componentes/ui/botao";
import { confirmar, pedirRemarcar } from "./acoes";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Confirmar horário",
  // Página de cada cliente: nunca vai para o Google.
  robots: { index: false, follow: false },
};

/**
 * A página do link que vai no lembrete do WhatsApp. A cliente vê o horário e
 * toca em "Confirmo" ou "Preciso remarcar". Não pede login: o código longo do
 * link é a chave, e a página só mostra o primeiro nome, o serviço e a hora.
 */
export default async function PaginaDeConfirmacao({
  params,
  searchParams,
}: {
  params: Promise<{ codigo: string }>;
  searchParams: Promise<{ feito?: string }>;
}) {
  const { codigo } = await params;
  const { feito } = await searchParams;
  const horario = await horarioPeloCodigo(prisma, codigo);
  if (!horario) notFound();

  const passou = horario.inicio.getTime() <= agoraDoPedido().getTime();
  const cancelado = horario.status === "cancelado";
  const telefone = telefoneParaWhatsApp(horario.usuario.telefone);
  const falarComEstudio = telefone.certo
    ? linkDoWhatsApp(
        telefone.paraWhatsApp,
        `Oi! Aqui é ${primeiroNome(horario.cliente.nome)}. Preciso remarcar meu horário de ${horario.servico.nome} (${quandoPorExtenso(horario.inicio)}).`,
      )
    : null;

  return (
    <main className="mx-auto flex min-h-screen max-w-lg flex-col justify-center px-4 py-12">
      <p className="text-sm font-semibold text-terracota">{horario.usuario.nomeNegocio}</p>
      <h1 className="mt-2 font-display text-3xl font-semibold text-balance text-carvao">
        Oi, {primeiroNome(horario.cliente.nome)}!
      </h1>
      <div className="cartao mt-6 space-y-1">
        <p className="text-carvao-suave">Seu horário</p>
        <p className="text-lg font-semibold text-carvao">{horario.servico.nome}</p>
        <p className="text-carvao">{quandoPorExtenso(horario.inicio)}</p>
      </div>

      <div className="mt-6 space-y-3">
        {cancelado ? (
          <p className="leading-relaxed text-carvao-suave">
            Esse horário foi cancelado. Se quiser marcar de novo, fale com o estúdio.
          </p>
        ) : passou ? (
          <p className="leading-relaxed text-carvao-suave">Esse horário já passou. Obrigada pela visita!</p>
        ) : feito === "remarcar" || horario.remarcarPedidoEm ? (
          <>
            <p className="leading-relaxed text-carvao">
              Avisamos o estúdio que você precisa remarcar. Para combinar o novo horário mais rápido,
              mande uma mensagem:
            </p>
            {falarComEstudio ? (
              <a href={falarComEstudio} className="botao w-full text-center">
                Falar com o estúdio no WhatsApp
              </a>
            ) : null}
            <form action={confirmar}>
              <input type="hidden" name="codigo" value={codigo} />
              <BotaoEnviar variante="suave" className="w-full">
                Mudei de ideia, vou no horário
              </BotaoEnviar>
            </form>
          </>
        ) : feito === "confirmou" || horario.confirmadoEm ? (
          <>
            <p className="text-lg font-semibold text-carvao">Horário confirmado. Te esperamos!</p>
            <form action={pedirRemarcar}>
              <input type="hidden" name="codigo" value={codigo} />
              <BotaoEnviar variante="suave" className="w-full">
                Preciso remarcar
              </BotaoEnviar>
            </form>
          </>
        ) : (
          <>
            <form action={confirmar}>
              <input type="hidden" name="codigo" value={codigo} />
              <BotaoEnviar className="w-full" enviando="Confirmando...">
                Confirmo, vou no horário
              </BotaoEnviar>
            </form>
            <form action={pedirRemarcar}>
              <input type="hidden" name="codigo" value={codigo} />
              <BotaoEnviar variante="suave" className="w-full">
                Preciso remarcar
              </BotaoEnviar>
            </form>
          </>
        )}
      </div>
    </main>
  );
}
