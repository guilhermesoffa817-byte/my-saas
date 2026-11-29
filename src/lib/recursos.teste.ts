import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CLASSIFICACOES_POR_MES,
  CLIENTES_NO_PILOTO_DO_PRO,
  PERGUNTAS_POR_MES,
  RECURSOS,
  limiteDeIa,
  limiteDoPixAutomatico,
  CLIENTES_NO_PIX_AUTOMATICO_DO_PRO,
  limiteDoPiloto,
  podeUsar,
  recursosLiberados,
  recursosLigados,
} from "@/lib/recursos";

// Os testes de plano partem de um servidor com a IA e o espaço de arquivos
// ligados. O bloco "só vende o que está ligado" desliga de propósito.
beforeEach(() => {
  vi.stubEnv("ANTHROPIC_API_KEY", "chave-de-teste");
  vi.stubEnv("SUPABASE_URL", "https://exemplo.supabase.co");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "chave-de-servico");
  vi.stubEnv("MP_CLIENT_ID", "app-de-teste");
  vi.stubEnv("MP_CLIENT_SECRET", "segredo-de-teste");
  vi.stubEnv("WHATSAPP_TOKEN", "token-de-teste");
  vi.stubEnv("WHATSAPP_NUMERO_ID", "123");
});
afterEach(() => {
  vi.unstubAllEnvs();
});

const AGORA = new Date("2026-10-05T12:00:00.000Z");
const futuro = new Date("2026-11-05T12:00:00.000Z");
const passado = new Date("2026-09-05T12:00:00.000Z");

const comPlano = (plano: string, status = "ativa", validaAte = futuro) => ({
  assinatura: { plano, status, validaAte },
});

const DO_NORMAL = ["cobrar", "financas"] as const;
const DO_PRO = ["documentos", "vencimentos", "custos", "relatorio", "lembretes", "sinal", "pacotes", "pixAutomatico", "lembreteDeHorario", "gravarAtendimento"] as const;
const DO_VIP = ["pilotoSemLimite", "pixSemLimite", "equipe", "assistente"] as const;

describe("liberação por plano", () => {
  it("dá cobrança pelo WhatsApp e Finanças a todos os planos", () => {
    for (const recurso of DO_NORMAL) {
      for (const plano of ["mensal", "anual", "pro_mensal", "vip_mensal"]) {
        expect(podeUsar(comPlano(plano), recurso, AGORA)).toBe(true);
      }
      expect(podeUsar({ assinatura: null }, recurso, AGORA)).toBe(true);
    }
  });

  it("leitura de contrato e recibo, contas, custos, relatório e cobrança no piloto abrem do Pro para cima", () => {
    for (const recurso of DO_PRO) {
      expect(podeUsar(comPlano("mensal"), recurso, AGORA)).toBe(false);
      expect(podeUsar(comPlano("anual"), recurso, AGORA)).toBe(false);
      expect(podeUsar(comPlano("pro_mensal"), recurso, AGORA)).toBe(true);
      expect(podeUsar(comPlano("pro_anual"), recurso, AGORA)).toBe(true);
      expect(podeUsar(comPlano("vip_mensal"), recurso, AGORA)).toBe(true);
    }
  });

  it("cobrança no piloto sem limite, equipe e assistente são só do VIP", () => {
    for (const recurso of DO_VIP) {
      expect(podeUsar(comPlano("mensal"), recurso, AGORA)).toBe(false);
      expect(podeUsar(comPlano("pro_mensal"), recurso, AGORA)).toBe(false);
      expect(podeUsar(comPlano("pro_anual"), recurso, AGORA)).toBe(false);
      expect(podeUsar(comPlano("vip_mensal"), recurso, AGORA)).toBe(true);
      expect(podeUsar(comPlano("vip_anual"), recurso, AGORA)).toBe(true);
    }
  });

  it("cobre todos os recursos da tabela nos três grupos acima", () => {
    expect([...DO_NORMAL, ...DO_PRO, ...DO_VIP].sort()).toEqual([...RECURSOS].sort());
  });

  it("fecha os planos maiores quando a assinatura vence ou não está ativa", () => {
    expect(podeUsar(comPlano("vip_mensal", "ativa", passado), "lembretes", AGORA)).toBe(false);
    expect(podeUsar(comPlano("pro_mensal", "ativa", passado), "relatorio", AGORA)).toBe(false);
    expect(podeUsar(comPlano("vip_mensal", "teste"), "lembretes", AGORA)).toBe(false);
    expect(podeUsar(comPlano("vip_mensal", "demonstracao"), "lembretes", AGORA)).toBe(false);
    expect(podeUsar(comPlano("vip_mensal", "expirada"), "lembretes", AGORA)).toBe(false);
  });

  it("quem ainda está no teste antigo cobra e vê Finanças", () => {
    expect(podeUsar(comPlano("mensal", "teste"), "cobrar", AGORA)).toBe(true);
    expect(podeUsar(comPlano("mensal", "teste"), "financas", AGORA)).toBe(true);
  });

  it("lista os recursos liberados de cada plano", () => {
    expect(recursosLiberados(comPlano("mensal"), AGORA).sort()).toEqual([...DO_NORMAL].sort());
    expect(recursosLiberados(comPlano("pro_anual"), AGORA).sort()).toEqual([...DO_NORMAL, ...DO_PRO].sort());
    expect(recursosLiberados(comPlano("vip_anual"), AGORA)).toEqual(RECURSOS);
  });
});

describe("franquia de IA", () => {
  it("dá a franquia ao plano que libera o recurso e zero para os outros", () => {
    expect(limiteDeIa(comPlano("pro_mensal"), "classificacao", AGORA)).toBe(CLASSIFICACOES_POR_MES);
    expect(limiteDeIa(comPlano("pro_mensal"), "leitura", AGORA)).toBeGreaterThan(0);
    expect(limiteDeIa(comPlano("pro_mensal"), "assistente", AGORA)).toBe(0);
    expect(limiteDeIa(comPlano("vip_mensal"), "classificacao", AGORA)).toBe(
      CLASSIFICACOES_POR_MES,
    );
    expect(limiteDeIa(comPlano("vip_anual"), "assistente", AGORA)).toBe(
      PERGUNTAS_POR_MES,
    );
    expect(limiteDeIa(comPlano("mensal"), "classificacao", AGORA)).toBe(0);
    expect(limiteDeIa(comPlano("vip_mensal", "ativa", passado), "assistente", AGORA)).toBe(0);
  });
});

describe("recurso desligado no servidor não é liberado para ninguém", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  const vipEmDia = {
    assinatura: { status: "ativa", plano: "vip_mensal", validaAte: new Date(Date.now() + 86_400_000) },
  };

  it("sem a chave da IA, nem quem assina o VIP vê o assistente ou os documentos", () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    expect(podeUsar(vipEmDia, "assistente")).toBe(false);
    expect(podeUsar(vipEmDia, "documentos")).toBe(false);
    expect(podeUsar(vipEmDia, "custos")).toBe(true);
    expect(recursosLigados()).not.toContain("assistente");
  });

  it("com a chave da IA, o VIP volta a ver o assistente", () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "chave-de-teste");
    expect(podeUsar(vipEmDia, "assistente")).toBe(true);
  });
});

describe("Pix que se confirma sozinho e lembrete do horário", () => {
  it("Normal não tem, Pro tem 30 clientes por mês e VIP não tem limite", () => {
    expect(limiteDoPixAutomatico(comPlano("mensal"), AGORA)).toBe(0);
    expect(limiteDoPixAutomatico(comPlano("pro_mensal"), AGORA)).toBe(CLIENTES_NO_PIX_AUTOMATICO_DO_PRO);
    expect(CLIENTES_NO_PIX_AUTOMATICO_DO_PRO).toBe(30);
    expect(limiteDoPixAutomatico(comPlano("vip_anual"), AGORA)).toBeNull();
  });

  it("ficam desligados enquanto as chaves do Mercado Pago e do WhatsApp não existem", () => {
    vi.stubEnv("MP_CLIENT_SECRET", "");
    vi.stubEnv("WHATSAPP_TOKEN", "");
    expect(podeUsar(comPlano("vip_mensal"), "pixAutomatico", AGORA)).toBe(false);
    expect(podeUsar(comPlano("vip_mensal"), "lembreteDeHorario", AGORA)).toBe(false);
  });
});

describe("limite da cobrança no piloto", () => {
  it("Normal não tem, Pro tem 30 clientes por mês e VIP não tem limite", () => {
    expect(limiteDoPiloto(comPlano("mensal"), AGORA)).toBe(0);
    expect(limiteDoPiloto(comPlano("pro_mensal"), AGORA)).toBe(CLIENTES_NO_PILOTO_DO_PRO);
    expect(limiteDoPiloto(comPlano("pro_anual"), AGORA)).toBe(30);
    expect(limiteDoPiloto(comPlano("vip_mensal"), AGORA)).toBeNull();
    expect(limiteDoPiloto(comPlano("vip_anual"), AGORA)).toBeNull();
  });
});

describe("franquia do atendimento gravado", () => {
  it("Pro tem 30 resumos, VIP 150 e Normal nenhum", async () => {
    const { limiteDeIa, ATENDIMENTOS_GRAVADOS_DO_PRO, ATENDIMENTOS_GRAVADOS_DO_VIP } = await import("./recursos");
    const agora = new Date("2026-11-29T12:00:00Z");
    const com = (plano: string) => ({
      assinatura: { plano, status: "ativa", validaAte: new Date("2026-12-29T12:00:00Z") },
    });
    expect(limiteDeIa(com("mensal"), "atendimento", agora)).toBe(0);
    expect(limiteDeIa(com("pro_mensal"), "atendimento", agora)).toBe(ATENDIMENTOS_GRAVADOS_DO_PRO);
    expect(limiteDeIa(com("vip_mensal"), "atendimento", agora)).toBe(ATENDIMENTOS_GRAVADOS_DO_VIP);
  });
});
