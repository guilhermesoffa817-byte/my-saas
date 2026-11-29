import { createHash, createHmac } from "node:crypto";

/**
 * A cada 15 minutos: manda os lembretes de horário pelo WhatsApp e confere
 * os Pix automáticos que ainda estão em aberto (src/app/api/rotinas/lembretes).
 *
 * A assinatura do pedido usa a mesma chave de src/lib/cofre.ts, derivada do
 * segredo que o site já tem (COFRE_SEGREDO ou SESSAO_SEGREDO). Nada novo para
 * configurar. Sem as chaves do WhatsApp e sem Pix pendente, a rota só responde.
 */
function assinatura() {
  const base = process.env.COFRE_SEGREDO || process.env.SESSAO_SEGREDO || "";
  const chave = createHash("sha256").update(`bossa-cofre:${base}`).digest();
  return createHmac("sha256", chave).update("rotina-de-lembretes").digest("base64url");
}

export default async function rotinaDeLembretes() {
  const site = process.env.URL ?? "https://agendaonlinecontabilidade.netlify.app";
  try {
    const resposta = await fetch(`${site}/api/rotinas/lembretes`, {
      method: "POST",
      headers: { "x-rotina": assinatura() },
      signal: AbortSignal.timeout(28_000),
    });
    const texto = await resposta.text();
    if (!resposta.ok) console.error("Rotina de lembretes falhou", resposta.status, texto.slice(0, 300));
    return new Response(texto, { status: resposta.status });
  } catch {
    console.error("Rotina de lembretes sem resposta. Confira se o banco do Supabase está ativo.");
    return new Response("sem resposta", { status: 503 });
  }
}

export const config = { schedule: "*/15 * * * *" };
