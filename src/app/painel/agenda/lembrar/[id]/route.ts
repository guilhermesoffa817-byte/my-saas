import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { exigirEscrita } from "@/lib/guardas";
import { codigoDoHorario } from "@/lib/lembrete-de-horario/operacoes";
import { mensagemManual } from "@/lib/lembrete-de-horario/regras";
import { linkDoWhatsApp, telefoneParaWhatsApp } from "@/lib/telefone";
import { paraDataLocal } from "@/lib/formato";

export const dynamic = "force-dynamic";

/**
 * "Lembrar no WhatsApp" da agenda: abre a conversa da cliente com o lembrete
 * pronto e o link para ela confirmar. Funciona em todos os planos e não custa
 * nada: quem aperta enviar é a dona, pelo WhatsApp dela.
 */
export async function GET(_pedido: Request, { params }: { params: Promise<{ id: string }> }) {
  const { usuario } = await exigirEscrita();
  const { id } = await params;
  const horario = await prisma.agendamento.findFirst({
    where: { id, usuarioId: usuario.id },
    select: { id: true, inicio: true, cliente: { select: { nome: true, telefone: true } }, servico: { select: { nome: true } } },
  });
  if (!horario) redirect("/painel/agenda");
  const telefone = telefoneParaWhatsApp(horario.cliente.telefone);
  const codigo = await codigoDoHorario(prisma, usuario.id, horario.id);
  if (!telefone.certo || !codigo) redirect(`/painel/agenda?dia=${paraDataLocal(horario.inicio)}`);
  redirect(
    linkDoWhatsApp(
      telefone.paraWhatsApp,
      mensagemManual({
        cliente: horario.cliente.nome,
        negocio: usuario.nomeNegocio,
        servico: horario.servico.nome,
        inicio: horario.inicio,
        codigo,
      }),
    ),
  );
}
