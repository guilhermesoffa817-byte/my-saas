"use server";

import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { confirmarPeloCodigo, pedirRemarcarPeloCodigo } from "@/lib/lembrete-de-horario/operacoes";

function codigoDe(dados: FormData) {
  const codigo = String(dados.get("codigo") ?? "");
  return /^[A-Za-z0-9_-]{10,40}$/.test(codigo) ? codigo : null;
}

export async function confirmar(dados: FormData) {
  const codigo = codigoDe(dados);
  if (!codigo) redirect("/");
  await confirmarPeloCodigo(prisma, codigo);
  redirect(`/confirmar/${codigo}?feito=confirmou`);
}

export async function pedirRemarcar(dados: FormData) {
  const codigo = codigoDe(dados);
  if (!codigo) redirect("/");
  await pedirRemarcarPeloCodigo(prisma, codigo);
  redirect(`/confirmar/${codigo}?feito=remarcar`);
}
