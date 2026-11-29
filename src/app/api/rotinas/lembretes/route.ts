import { prisma } from "@/lib/prisma";
import { conferirAssinatura } from "@/lib/cofre";
import { mandarLembretesDevidos } from "@/lib/lembrete-de-horario/operacoes";
import { conferirPixPendentes } from "@/lib/pix-automatico/operacoes";

export const dynamic = "force-dynamic";
export const maxDuration = 25;

/**
 * Chamada a cada 15 minutos pela função agendada da Netlify
 * (netlify/functions/rotina-de-lembretes.mts), que prova quem é com uma
 * assinatura feita com o segredo do próprio servidor.
 *
 * Manda os lembretes de horário que vencem agora e confere os Pix que
 * podem ter sido pagos sem o aviso do Mercado Pago chegar.
 */
export async function POST(pedido: Request) {
  if (!conferirAssinatura("rotina-de-lembretes", pedido.headers.get("x-rotina"))) {
    return Response.json({ ok: false }, { status: 401 });
  }
  const lembretes = await mandarLembretesDevidos(prisma);
  const pix = await conferirPixPendentes(prisma);
  return Response.json({ ok: true, lembretes, pix }, { headers: { "Cache-Control": "no-store" } });
}
