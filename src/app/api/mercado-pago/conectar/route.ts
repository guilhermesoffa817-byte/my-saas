import { redirect } from "next/navigation";
import { exigirEscritaNaApi } from "@/lib/guardas";
import { assinarTexto } from "@/lib/cofre";
import { linkDeAutorizacao } from "@/lib/pix-automatico/mercado-pago";
import { ENDERECO_DO_SITE } from "@/lib/site";

export const dynamic = "force-dynamic";

const RETORNO_DO_MERCADO_PAGO = `${ENDERECO_DO_SITE}/api/mercado-pago/retorno`;

/** Leva a dona para autorizar o Bossa na conta Mercado Pago dela. */
export async function GET() {
  const porta = await exigirEscritaNaApi("pixAutomatico");
  if (porta.resposta) {
    // Navegação, não chamada da tela: leva a pessoa para onde a porta mandaria.
    const { destino } = (await porta.resposta.json()) as { destino?: string };
    redirect(destino ?? "/painel");
  }
  const { usuario } = porta;
  // O "state" diz quem pediu e quando, assinado: ninguém liga a conta de outra pessoa.
  const carga = `${usuario.id}.${Date.now()}`;
  const estado = `${carga}.${assinarTexto(`mp:${carga}`)}`;
  redirect(linkDeAutorizacao({ estado, retorno: RETORNO_DO_MERCADO_PAGO }));
}
