import { prisma } from "@/lib/prisma";
import { conferirPixDaAssinatura, conferirPixDaCobranca } from "@/lib/pix-automatico/operacoes";

export const dynamic = "force-dynamic";

/**
 * O Mercado Pago avisa aqui quando um Pix muda (pago, vencido...).
 *
 * O aviso em si não é prova de nada: qualquer um poderia chamar este endereço.
 * Por isso a rota só usa o aviso para saber QUAL pagamento conferir, e
 * pergunta ao Mercado Pago, com o token do dono do Pix, se ele foi pago, de
 * qual cobrança é e de quanto. Só então dá baixa.
 *
 * Responde 200 sempre que entendeu o aviso, para o Mercado Pago não repetir.
 */
async function tratar(pedido: Request) {
  const url = new URL(pedido.url);
  let idDoPagamento = url.searchParams.get("data.id") ?? url.searchParams.get("id");
  let tipo = url.searchParams.get("type") ?? url.searchParams.get("topic");
  if (pedido.method === "POST") {
    const corpo = (await pedido.json().catch(() => null)) as { type?: string; action?: string; data?: { id?: string | number } } | null;
    if (corpo?.data?.id) idDoPagamento = String(corpo.data.id);
    if (corpo?.type) tipo = corpo.type;
  }
  if (tipo && tipo !== "payment") return Response.json({ ok: true });

  const cobranca = url.searchParams.get("cobranca");
  const assinatura = url.searchParams.get("assinatura");
  try {
    if (cobranca) {
      const resultado = await conferirPixDaCobranca(prisma, cobranca, idDoPagamento);
      return Response.json({ ok: true, resultado });
    }
    if (assinatura) {
      const resultado = await conferirPixDaAssinatura(prisma, assinatura, idDoPagamento);
      return Response.json({ ok: true, resultado });
    }
  } catch (erro) {
    console.error("Aviso do Mercado Pago não conferido", erro);
    // 500: o Mercado Pago tenta de novo mais tarde.
    return Response.json({ ok: false }, { status: 500 });
  }
  return Response.json({ ok: true });
}

export const POST = tratar;
export const GET = tratar;
