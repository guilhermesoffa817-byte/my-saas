import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { TEM_BANCO, banco, limpar, montarEstudio } from "./banco";
import {
  conferirPixDaAssinatura,
  conferirPixDaCobranca,
  gerarPixDaAssinatura,
  gerarPixDaCobranca,
  guardarConexao,
  tokenDaDona,
} from "@/lib/pix-automatico/operacoes";

const AGORA = new Date("2026-10-05T15:00:00.000Z");
const VALIDA = new Date("2026-12-05T15:00:00.000Z");

/** Um Mercado Pago de mentira: guarda os Pix criados e responde as consultas. */
function mercadoPagoFalso() {
  const pagamentos = new Map<string, { status: string; ref: string; valor: number; token: string }>();
  let proximo = 1000;
  const chamadas: { url: string; metodo: string; token: string | null; corpo: unknown }[] = [];
  const buscar = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const endereco = String(url);
    const metodo = init?.method ?? "GET";
    const token = (init?.headers as Record<string, string>)?.Authorization?.replace("Bearer ", "") ?? null;
    const corpo = init?.body ? JSON.parse(String(init.body)) : null;
    chamadas.push({ url: endereco, metodo, token, corpo });
    if (endereco.endsWith("/v1/payments") && metodo === "POST") {
      const id = String(proximo++);
      pagamentos.set(id, { status: "pending", ref: corpo.external_reference, valor: corpo.transaction_amount, token: token! });
      return Response.json({
        id: Number(id),
        status: "pending",
        date_of_expiration: "2026-10-08T12:00:00.000-03:00",
        point_of_interaction: { transaction_data: { qr_code: `00020126PIX${id}` } },
      });
    }
    const achado = /\/v1\/payments\/(\d+)$/.exec(endereco);
    if (achado) {
      const pagamento = pagamentos.get(achado[1]);
      if (!pagamento || pagamento.token !== token) return new Response("{}", { status: 404 });
      return Response.json({
        id: Number(achado[1]),
        status: pagamento.status,
        external_reference: pagamento.ref,
        transaction_amount: pagamento.valor,
        date_approved: pagamento.status === "approved" ? "2026-10-05T23:30:00.000-03:00" : null,
      });
    }
    if (endereco.endsWith("/oauth/token")) {
      return Response.json({ access_token: "TOKEN-RENOVADO", refresh_token: "R2", expires_in: 15552000 });
    }
    return new Response("{}", { status: 404 });
  }) as unknown as typeof fetch;
  return { buscar, pagamentos, chamadas };
}

describe.skipIf(!TEM_BANCO)("Pix que se confirma sozinho", () => {
  let estudio: Awaited<ReturnType<typeof montarEstudio>>;

  beforeEach(async () => {
    vi.stubEnv("SESSAO_SEGREDO", "segredo-de-teste-com-mais-de-trinta-e-dois-caracteres");
    vi.stubEnv("MP_CLIENT_ID", "app");
    vi.stubEnv("MP_CLIENT_SECRET", "segredo");
    await limpar();
    estudio = await montarEstudio("pix");
    const db = await banco();
    await db.assinatura.create({
      data: { usuarioId: estudio.usuario.id, status: "ativa", plano: "pro_mensal", validaAte: VALIDA },
    });
  });

  afterAll(async () => {
    vi.unstubAllEnvs();
    await limpar();
    await (await banco()).$disconnect();
  });

  async function dona() {
    const db = await banco();
    return db.usuario.findUniqueOrThrow({ where: { id: estudio.usuario.id }, include: { assinatura: true } });
  }

  it("sem Mercado Pago conectado, explica o que fazer", async () => {
    const db = await banco();
    const mp = mercadoPagoFalso();
    const resultado = await gerarPixDaCobranca(db, await dona(), estudio.cobranca.id, mp.buscar, AGORA);
    expect(resultado).toEqual({ erro: expect.stringMatching(/Conecte/) });
  });

  it("guarda o token cifrado, gera o Pix e dá baixa só quando o Mercado Pago confirma", async () => {
    const db = await banco();
    const mp = mercadoPagoFalso();
    await guardarConexao(db, estudio.usuario.id, { token: "TOKEN-DA-DONA", renovacao: "R1", expiraEm: VALIDA }, "Ana", AGORA);
    const guardado = await db.usuario.findUniqueOrThrow({ where: { id: estudio.usuario.id } });
    expect(guardado.mpTokenCifrado).not.toContain("TOKEN-DA-DONA");

    const pix = await gerarPixDaCobranca(db, await dona(), estudio.cobranca.id, mp.buscar, AGORA);
    expect(pix).toMatchObject({ copiaECola: "00020126PIX1000", novo: true });
    expect(mp.chamadas[0].token).toBe("TOKEN-DA-DONA");
    expect(mp.chamadas[0].corpo).toMatchObject({ transaction_amount: 120, external_reference: estudio.cobranca.id });

    // Pedir de novo reaproveita o mesmo código.
    const deNovo = await gerarPixDaCobranca(db, await dona(), estudio.cobranca.id, mp.buscar, AGORA);
    expect(deNovo).toMatchObject({ copiaECola: "00020126PIX1000", novo: false });

    // Aviso chegou, mas ainda não pago: nada muda.
    expect(await conferirPixDaCobranca(db, estudio.cobranca.id, "1000", mp.buscar, AGORA)).toBe("aguardando");

    mp.pagamentos.get("1000")!.status = "approved";
    expect(await conferirPixDaCobranca(db, estudio.cobranca.id, "1000", mp.buscar, AGORA)).toBe("paga");
    expect(await conferirPixDaCobranca(db, estudio.cobranca.id, "1000", mp.buscar, AGORA)).toBe("ja_paga");

    const cobranca = await db.cobranca.findUniqueOrThrow({ where: { id: estudio.cobranca.id } });
    expect(cobranca.situacao).toBe("paga");
    expect(cobranca.formaDePagamento).toBe("pix");
    // Pago às 23h30 de São Paulo no dia 5: o dia é 5, não 6.
    expect(cobranca.pagaEm?.toISOString().slice(0, 10)).toBe("2026-10-05");
  });

  it("não dá baixa com pagamento de outra cobrança nem com valor menor", async () => {
    const db = await banco();
    const mp = mercadoPagoFalso();
    await guardarConexao(db, estudio.usuario.id, { token: "T", renovacao: null, expiraEm: null }, "Ana", AGORA);
    mp.pagamentos.set("555", { status: "approved", ref: "outra-cobranca", valor: 120, token: "T" });
    expect(await conferirPixDaCobranca(db, estudio.cobranca.id, "555", mp.buscar, AGORA)).toBe("ignorado");
    mp.pagamentos.set("556", { status: "approved", ref: estudio.cobranca.id, valor: 1, token: "T" });
    expect(await conferirPixDaCobranca(db, estudio.cobranca.id, "556", mp.buscar, AGORA)).toBe("ignorado");
    const cobranca = await db.cobranca.findUniqueOrThrow({ where: { id: estudio.cobranca.id } });
    expect(cobranca.situacao).toBe("aberta");
  });

  it("o Normal não gera Pix automático", async () => {
    const db = await banco();
    const mp = mercadoPagoFalso();
    await db.assinatura.update({ where: { usuarioId: estudio.usuario.id }, data: { plano: "mensal" } });
    await guardarConexao(db, estudio.usuario.id, { token: "T", renovacao: null, expiraEm: null }, "Ana", AGORA);
    const resultado = await gerarPixDaCobranca(db, await dona(), estudio.cobranca.id, mp.buscar, AGORA);
    expect(resultado).toEqual({ erro: expect.stringMatching(/Pro/) });
  });

  it("renova o acesso da dona quando está perto de vencer", async () => {
    const db = await banco();
    const mp = mercadoPagoFalso();
    await guardarConexao(
      db,
      estudio.usuario.id,
      { token: "VELHO", renovacao: "R1", expiraEm: new Date(AGORA.getTime() + 2 * 24 * 60 * 60 * 1000) },
      "Ana",
      AGORA,
    );
    expect(await tokenDaDona(db, estudio.usuario.id, mp.buscar, AGORA)).toBe("TOKEN-RENOVADO");
    expect(await tokenDaDona(db, estudio.usuario.id, mp.buscar, AGORA)).toBe("TOKEN-RENOVADO");
  });

  it("assinatura: Pix do Bossa confirma o plano sozinho", async () => {
    const db = await banco();
    const mp = mercadoPagoFalso();
    vi.stubEnv("MERCADOPAGO_ACCESS_TOKEN", "TOKEN-DO-BOSSA");
    const pix = await gerarPixDaAssinatura(db, estudio.usuario, "vip_mensal", mp.buscar, AGORA);
    expect(pix).toMatchObject({ novo: true });
    if ("erro" in pix) throw new Error(pix.erro);
    expect(mp.chamadas[0].token).toBe("TOKEN-DO-BOSSA");

    const mpId = [...mp.pagamentos.keys()][0];
    expect(await conferirPixDaAssinatura(db, pix.pagamentoId!, mpId, mp.buscar, AGORA)).toBe("aguardando");
    mp.pagamentos.get(mpId)!.status = "approved";
    expect(await conferirPixDaAssinatura(db, pix.pagamentoId!, mpId, mp.buscar, AGORA)).toBe("confirmado");
    expect(await conferirPixDaAssinatura(db, pix.pagamentoId!, mpId, mp.buscar, AGORA)).toBe("ignorado");

    const assinatura = await db.assinatura.findUniqueOrThrow({ where: { usuarioId: estudio.usuario.id } });
    expect(assinatura.plano).toBe("vip_mensal");
  });
});
