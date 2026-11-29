/**
 * Envio pela API oficial do WhatsApp (Cloud API da Meta), pelo número do Bossa.
 *
 * Mensagem que o Bossa começa precisa ser um "modelo" aprovado pela Meta, da
 * categoria utilidade. Cada uma custa alguns centavos ao Bossa (a Meta cobra
 * por mensagem). Os nomes podem ser trocados pelas variáveis abaixo, sem mexer
 * no código:
 *   WHATSAPP_MODELO_VESPERA     (padrão bossa_lembrete_vespera)
 *   WHATSAPP_MODELO_DUAS_HORAS  (padrão bossa_lembrete_duas_horas)
 * O da véspera tem um botão de link com o final variável: o código do horário.
 */
import type { MomentoDoLembrete } from "@/lib/lembrete-de-horario/regras";

const VERSAO = "v21.0";

export type Envio = { ok: true; id: string } | { ok: false; motivo: string };

export function whatsappLigado() {
  return Boolean(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_NUMERO_ID);
}

function nomeDoModelo(momento: MomentoDoLembrete) {
  return momento === "vespera"
    ? process.env.WHATSAPP_MODELO_VESPERA || "bossa_lembrete_vespera"
    : process.env.WHATSAPP_MODELO_DUAS_HORAS || "bossa_lembrete_duas_horas";
}

export async function enviarModelo(
  {
    para,
    momento,
    parametros,
    codigo,
  }: { para: string; momento: MomentoDoLembrete; parametros: string[]; codigo: string },
  buscar: typeof fetch = fetch,
): Promise<Envio> {
  const componentes: unknown[] = [
    { type: "body", parameters: parametros.map((text) => ({ type: "text", text: text.slice(0, 200) })) },
  ];
  if (momento === "vespera") {
    componentes.push({
      type: "button",
      sub_type: "url",
      index: "0",
      parameters: [{ type: "text", text: codigo }],
    });
  }

  try {
    const resposta = await buscar(
      `https://graph.facebook.com/${VERSAO}/${process.env.WHATSAPP_NUMERO_ID}/messages`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          to: para,
          type: "template",
          template: { name: nomeDoModelo(momento), language: { code: "pt_BR" }, components: componentes },
        }),
        signal: AbortSignal.timeout(15_000),
      },
    );
    const dados = (await resposta.json().catch(() => null)) as
      | { messages?: { id: string }[]; error?: { message?: string; code?: number } }
      | null;
    if (!resposta.ok || !dados?.messages?.[0]?.id) {
      return { ok: false, motivo: `${resposta.status} ${dados?.error?.code ?? ""} ${dados?.error?.message ?? ""}`.trim().slice(0, 300) };
    }
    return { ok: true, id: dados.messages[0].id };
  } catch {
    return { ok: false, motivo: "sem resposta da Meta" };
  }
}
