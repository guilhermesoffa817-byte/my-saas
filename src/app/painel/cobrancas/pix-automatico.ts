"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { exigirEscrita, exigirEscritaDoRecurso } from "@/lib/guardas";
import { desconectar, gerarPixDaCobranca } from "@/lib/pix-automatico/operacoes";

/** Gera (ou reaproveita) o Pix que se confirma sozinho da cobrança. */
export async function gerarPixAutomatico(dados: FormData) {
  const { usuario } = await exigirEscritaDoRecurso("pixAutomatico");
  const id = String(dados.get("id") ?? "");
  const resultado = await gerarPixDaCobranca(prisma, usuario, id);
  revalidatePath(`/painel/cobrancas/${id}`);
  if ("erro" in resultado) {
    redirect(`/painel/cobrancas/${encodeURIComponent(id)}?pix=${encodeURIComponent(resultado.erro)}`);
  }
  redirect(`/painel/cobrancas/${encodeURIComponent(id)}`);
}

export async function desconectarMercadoPago() {
  const { usuario } = await exigirEscrita();
  await desconectar(prisma, usuario.id);
  revalidatePath("/painel/cobrancas/ajustes");
  redirect("/painel/cobrancas/ajustes?mp=desconectado");
}

/** Liga ou desliga o lembrete automático do horário no WhatsApp. */
export async function mudarLembreteDeHorario(dados: FormData) {
  const { usuario } = await exigirEscrita();
  const ligar = dados.get("ligar") === "sim";
  await prisma.usuario.update({ where: { id: usuario.id }, data: { lembreteDeHorario: ligar } });
  revalidatePath("/painel/cobrancas/ajustes");
}
