"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { exigirEscritaDoRecurso } from "@/lib/guardas";
import { paraCentavos } from "@/lib/formato";
import { arquivarPacote, criarPacote, venderPacote } from "@/lib/pacote-operacoes";

export type Resposta = { erro?: string; recado?: string } | null;

function texto(dados: FormData, campo: string) {
  const valor = dados.get(campo);
  return typeof valor === "string" ? valor.trim() : "";
}

export async function salvarPacote(_anterior: Resposta, dados: FormData): Promise<Resposta> {
  const { usuario } = await exigirEscritaDoRecurso("pacotes");

  const preco = paraCentavos(texto(dados, "preco"));
  if (preco === null) return { erro: "Escreva o preço usando números, como 350 ou 350,00." };
  const validadeTexto = texto(dados, "validadeDias");
  const validade = validadeTexto ? Number(validadeTexto) : null;
  if (validade !== null && !Number.isFinite(validade)) {
    return { erro: "A validade precisa ser um número de dias, ou ficar em branco." };
  }

  const resultado = await criarPacote(prisma, usuario.id, {
    nome: texto(dados, "nome"),
    servicoId: texto(dados, "servicoId"),
    sessoes: Number(texto(dados, "sessoes")),
    precoCentavos: preco,
    validadeDias: validade === null ? null : Math.round(validade),
  });
  if ("erro" in resultado) return { erro: resultado.erro };

  revalidatePath("/painel/pacotes");
  return { recado: "Pacote criado. Já dá para vender para um cliente." };
}

export async function alternarPacote(dados: FormData) {
  const { usuario } = await exigirEscritaDoRecurso("pacotes");
  const id = texto(dados, "id");
  const pacote = await prisma.pacoteDeServico.findFirst({
    where: { id, usuarioId: usuario.id },
    select: { ativo: true },
  });
  if (!pacote) return;
  await arquivarPacote(prisma, usuario.id, id, !pacote.ativo);
  revalidatePath("/painel/pacotes");
}

/** Vende o pacote e leva direto à cobrança, onde ela manda o Pix. */
export async function venderUmPacote(_anterior: Resposta, dados: FormData): Promise<Resposta> {
  const { usuario } = await exigirEscritaDoRecurso("pacotes");
  const resultado = await venderPacote(prisma, usuario.id, {
    pacoteId: texto(dados, "pacoteId"),
    clienteId: texto(dados, "clienteId"),
  });
  if ("erro" in resultado || !resultado.id) {
    return { erro: "erro" in resultado ? resultado.erro : "Não consegui vender o pacote. Tente de novo." };
  }
  revalidatePath("/painel/pacotes");
  revalidatePath("/painel/cobrancas");
  redirect(`/painel/cobrancas/${resultado.id}`);
}
