"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { exigirUsuario } from "@/lib/guardas";
import { planoPorCodigo } from "@/lib/assinatura";
import { avisarPix } from "@/lib/assinatura-operacoes";
import { emReais } from "@/lib/formato";
import { redirect } from "next/navigation";
import { ehContaDeExemplo } from "@/lib/demonstracao/conta";
import { conferirPixDaAssinatura, gerarPixDaAssinatura } from "@/lib/pix-automatico/operacoes";

export type Resposta = { erro?: string; recado?: string } | null;

export async function avisarPagamento(
  _anterior: Resposta,
  dados: FormData,
): Promise<Resposta> {
  const usuario = await exigirUsuario();

  const observacao = (() => {
    const valor = dados.get("observacao");
    return typeof valor === "string" && valor.trim() ? valor.trim().slice(0, 300) : null;
  })();

  /*
    Só existe um aviso esperando por conta. Avisar de novo, de outra aba ou com
    outro plano, atualiza esse aviso (plano, valor e recado) em vez de criar
    outro: o admin vê sempre o que a pessoa escolheu por último.
  */
  const aviso = await avisarPix(prisma, {
    usuarioId: usuario.id,
    plano: dados.get("plano"),
    observacao,
  });
  const plano = planoPorCodigo(aviso.plano);

  revalidatePath("/painel/assinatura");
  revalidatePath("/painel");
  revalidatePath("/painel/admin");

  if (aviso.tipo === "trocado") {
    return {
      recado: `Atualizamos o seu aviso para ${plano.nome} (${emReais(plano.valorCentavos)}). Vamos conferir o Pix com esse valor.`,
    };
  }
  if (aviso.tipo === "mesmo") {
    return {
      recado: `Seu aviso do ${plano.nome} já está conosco e estamos conferindo.${observacao ? " Guardamos o seu recado." : ""} Assim que o pagamento cair, liberamos o acesso.`,
    };
  }
  return {
    recado: `Obrigado por avisar! Vamos conferir o Pix de ${emReais(plano.valorCentavos)} (${plano.nome}) e liberar o seu acesso.`,
  };
}

/** Gera o Pix do Mercado Pago do Bossa para o plano escolhido: pagou, liberou. */
export async function pagarComPixNaHora(dados: FormData) {
  const usuario = await exigirUsuario();
  if (ehContaDeExemplo(usuario)) redirect("/painel/assinatura");
  const resultado = await gerarPixDaAssinatura(prisma, usuario, dados.get("plano"));
  revalidatePath("/painel/assinatura");
  if ("erro" in resultado) redirect(`/painel/assinatura?pixErro=${encodeURIComponent(resultado.erro)}`);
  redirect("/painel/assinatura#pix-na-hora");
}

/** "Já paguei": confere no Mercado Pago agora, sem esperar o aviso. */
export async function conferirPixNaHora() {
  const usuario = await exigirUsuario();
  const pendente = await prisma.pagamento.findFirst({
    where: { usuarioId: usuario.id, status: "aguardando", mpPagamentoId: { not: null } },
    select: { id: true },
  });
  const resultado = pendente ? await conferirPixDaAssinatura(prisma, pendente.id, null) : "ignorado";
  revalidatePath("/painel/assinatura");
  revalidatePath("/painel");
  redirect(resultado === "confirmado" ? "/painel/assinatura?liberado=1" : "/painel/assinatura?aindaNao=1#pix-na-hora");
}
