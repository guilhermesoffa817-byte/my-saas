import { describe, expect, it, vi } from "vitest";
import { assinarTexto, cifrar, conferirAssinatura, decifrar } from "@/lib/cofre";

describe("cofre", () => {
  it("cifra e decifra, e cada cifragem sai diferente", () => {
    vi.stubEnv("SESSAO_SEGREDO", "um-segredo-bem-comprido-de-teste");
    const a = cifrar("APP_USR-123");
    const b = cifrar("APP_USR-123");
    expect(a).not.toBe(b);
    expect(a).not.toContain("APP_USR");
    expect(decifrar(a)).toBe("APP_USR-123");
  });

  it("devolve null para lixo ou chave trocada", () => {
    vi.stubEnv("SESSAO_SEGREDO", "um-segredo-bem-comprido-de-teste");
    const guardado = cifrar("segredo");
    expect(decifrar("lixo")).toBeNull();
    expect(decifrar(null)).toBeNull();
    vi.stubEnv("SESSAO_SEGREDO", "outro-segredo-bem-comprido-de-teste");
    expect(decifrar(guardado)).toBeNull();
  });

  it("confere assinatura", () => {
    vi.stubEnv("SESSAO_SEGREDO", "um-segredo-bem-comprido-de-teste");
    const assinatura = assinarTexto("rotina");
    expect(conferirAssinatura("rotina", assinatura)).toBe(true);
    expect(conferirAssinatura("rotina", "x")).toBe(false);
    expect(conferirAssinatura("outra", assinatura)).toBe(false);
  });
});
