import type { PrismaClient } from "@/generated/prisma";
import { inicioDoMes } from "@/lib/formato";
import { limiteDoPiloto } from "@/lib/recursos";
import type { AssinaturaParaPlano } from "@/lib/assinatura";

/**
 * A cobrança no piloto do mês: quantos clientes já foram lembrados e se ainda
 * cabe mais um.
 *
 * O Pro lembra até CLIENTES_NO_PILOTO_DO_PRO clientes diferentes por mês; o VIP
 * não tem limite. Conta cliente, não mensagem: lembrar a mesma cliente de novo
 * (véspera, dia, atraso) não gasta outra vaga. Quem já entrou no mês continua
 * aparecendo até o mês virar, mesmo com o limite cheio.
 */
export type PilotoDoMes = {
  /** `null` é sem limite. */
  limite: number | null;
  usados: number;
  esgotado: boolean;
  podeLembrar: (clienteId: string) => boolean;
};

export async function pilotoDoMes(
  db: PrismaClient,
  usuario: { id: string; assinatura?: AssinaturaParaPlano | null },
  agora = new Date(),
): Promise<PilotoDoMes> {
  const limite = limiteDoPiloto(usuario, agora);
  if (limite === 0) {
    return { limite, usados: 0, esgotado: true, podeLembrar: () => false };
  }

  const lembrados = await db.cobranca.findMany({
    where: {
      usuarioId: usuario.id,
      lembretes: { some: { enviadoEm: { gte: inicioDoMes(agora) } } },
    },
    select: { clienteId: true },
    distinct: ["clienteId"],
  });
  const usados = new Set(lembrados.map((item) => item.clienteId));
  const esgotado = limite !== null && usados.size >= limite;

  return {
    limite,
    usados: usados.size,
    esgotado,
    podeLembrar: (clienteId) => !esgotado || usados.has(clienteId),
  };
}
