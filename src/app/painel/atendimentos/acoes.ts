"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { exigirContaPropria, exigirEscritaDoRecurso } from "@/lib/guardas";
import { limiteDeIa } from "@/lib/recursos";
import { resumirComFranquia } from "@/lib/ia/resumir-atendimento";
import { apagarAtendimentoGravado, gravarAtendimento } from "@/lib/atendimento-operacoes";
import {
  CAMPOS_DO_RESUMO,
  LIMITE_DA_TRANSCRICAO,
  interpretarResumo,
  type ResumoDoAtendimento,
} from "@/lib/atendimento-gravado";

function texto(dados: FormData, campo: string) {
  const valor = dados.get(campo);
  return typeof valor === "string" ? valor.trim() : "";
}

export type RespostaDoResumo = { resumo: ResumoDoAtendimento } | { erro: string };

/** Manda a conversa (já em texto) para a IA organizar. Não salva nada: a dona confere antes. */
export async function organizarComIa(transcricao: string, consentiu: boolean): Promise<RespostaDoResumo> {
  const { usuario } = await exigirEscritaDoRecurso("gravarAtendimento");
  if (!consentiu) return { erro: "Marque que a cliente autorizou a gravação antes de continuar." };
  if (typeof transcricao !== "string" || !transcricao.trim()) {
    return { erro: "Ainda não há conversa para organizar." };
  }
  const resultado = await resumirComFranquia(prisma, {
    usuarioId: usuario.id,
    limite: limiteDeIa(usuario, "atendimento"),
    transcricao: transcricao.slice(0, LIMITE_DA_TRANSCRICAO),
  });
  return resultado.ok ? { resumo: resultado.resumo } : { erro: resultado.mensagem };
}

export type RespostaDoSalvar = { erro?: string; recado?: string } | null;

export async function salvarAtendimento(_anterior: RespostaDoSalvar, dados: FormData): Promise<RespostaDoSalvar> {
  const { usuario } = await exigirEscritaDoRecurso("gravarAtendimento");

  if (texto(dados, "consentimento") !== "1") {
    return { erro: "Sem a autorização da cliente, o atendimento não pode ser guardado." };
  }
  const clienteId = texto(dados, "clienteId");
  if (!clienteId) return { erro: "Escolha a cliente atendida." };

  const resumo = interpretarResumo({
    ...Object.fromEntries(CAMPOS_DO_RESUMO.map((c) => [c, texto(dados, c)])),
    retornoEmDias: texto(dados, "retornoEmDias"),
  });
  if (!resumo) return { erro: "Escreva pelo menos o resumo do atendimento." };

  const resultado = await gravarAtendimento(prisma, usuario.id, {
    clienteId,
    agendamentoId: texto(dados, "agendamentoId") || null,
    consentimentoEm: new Date(),
    transcricao: texto(dados, "transcricao").slice(0, LIMITE_DA_TRANSCRICAO),
    resumo,
    feitoPelaIa: texto(dados, "feitoPelaIa") === "1",
    copiarCuidados: texto(dados, "copiarCuidados") === "1",
  });
  if (!resultado.ok) return { erro: resultado.erro };

  revalidatePath("/painel/atendimentos");
  revalidatePath("/painel/clientes");
  return { recado: `Pronto! O atendimento de ${resultado.cliente.nome} está guardado.` };
}

/**
 * Apagar é direito da cliente (LGPD, art. 18): vale mesmo com o plano vencido
 * ou sem o recurso, por isso não passa pela porta do plano.
 */
export async function apagarAtendimento(dados: FormData) {
  const { usuario } = await exigirContaPropria();
  const id = texto(dados, "id");
  if (id) await apagarAtendimentoGravado(prisma, usuario.id, id);
  revalidatePath("/painel/atendimentos");
}
