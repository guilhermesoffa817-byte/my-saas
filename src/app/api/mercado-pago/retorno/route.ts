import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { exigirEscritaNaApi } from "@/lib/guardas";
import { conferirAssinatura } from "@/lib/cofre";
import { nomeDaConta, trocarCodigoPorToken } from "@/lib/pix-automatico/mercado-pago";
import { guardarConexao } from "@/lib/pix-automatico/operacoes";
import { ENDERECO_DO_SITE } from "@/lib/site";

export const dynamic = "force-dynamic";

const AJUSTES = "/painel/cobrancas/ajustes";
const VALIDADE_DO_PEDIDO_MS = 30 * 60 * 1000;

/** O Mercado Pago devolve a dona para cá depois que ela autoriza (ou não). */
export async function GET(pedido: Request) {
  const porta = await exigirEscritaNaApi("pixAutomatico");
  if (porta.resposta) {
    // Navegação, não chamada da tela: leva a pessoa para onde a porta mandaria.
    const { destino } = (await porta.resposta.json()) as { destino?: string };
    redirect(destino ?? "/painel");
  }
  const { usuario } = porta;
  const url = new URL(pedido.url);
  const codigo = url.searchParams.get("code");
  const estado = url.searchParams.get("state") ?? "";

  const [id, quando, assinatura] = estado.split(".");
  const carga = `${id}.${quando}`;
  const valido =
    id === usuario.id &&
    Number.isFinite(Number(quando)) &&
    Date.now() - Number(quando) < VALIDADE_DO_PEDIDO_MS &&
    conferirAssinatura(`mp:${carga}`, assinatura);
  if (!codigo || !valido) redirect(`${AJUSTES}?mp=erro`);

  let deuCerto = false;
  try {
    const credenciais = await trocarCodigoPorToken({ codigo, retorno: `${ENDERECO_DO_SITE}/api/mercado-pago/retorno` });
    const nome = await nomeDaConta(credenciais.token).catch(() => null);
    await guardarConexao(prisma, usuario.id, credenciais, nome);
    deuCerto = true;
  } catch (erro) {
    console.error("Não conectou o Mercado Pago", erro);
  }
  redirect(`${AJUSTES}?mp=${deuCerto ? "conectado" : "erro"}`);
}
