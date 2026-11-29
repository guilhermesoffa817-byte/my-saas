"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { exigirEscrita } from "@/lib/guardas";
import { lerLinkDeAvaliacao } from "@/lib/fidelizacao";

export type Resposta = { erro?: string; recado?: string } | null;

export async function salvarLinkDeAvaliacao(_anterior: Resposta, dados: FormData): Promise<Resposta> {
  const { usuario } = await exigirEscrita();
  const bruto = dados.get("link");
  const lido = lerLinkDeAvaliacao(typeof bruto === "string" ? bruto : "");
  if ("erro" in lido) return { erro: lido.erro };

  await prisma.usuario.update({ where: { id: usuario.id }, data: { linkAvaliacaoGoogle: lido.link } });
  revalidatePath("/painel/fidelidade");
  revalidatePath("/painel/agenda");
  return { recado: lido.link ? "Link salvo. Agora a agenda mostra \"Pedir avaliação\"." : "Link removido." };
}
