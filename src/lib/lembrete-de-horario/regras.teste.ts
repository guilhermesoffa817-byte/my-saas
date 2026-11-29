import { describe, expect, it } from "vitest";
import { horaEmSaoPaulo, lembreteDevido, mensagemManual } from "@/lib/lembrete-de-horario/regras";

// 14h em São Paulo = 17h UTC.
const inicio = new Date("2026-10-10T17:00:00.000Z");
const base = { inicio, status: "agendado", confirmadoEm: null, remarcarPedidoEm: null, jaEnviados: [] as string[] };
const sp = (texto: string) => new Date(`${texto}-03:00`);

describe("quando sai o lembrete do horário", () => {
  it("lê a hora de São Paulo", () => {
    expect(horaEmSaoPaulo(sp("2026-10-09T21:30:00"))).toBe(21);
  });

  it("véspera: no dia anterior, em horário comercial", () => {
    expect(lembreteDevido(base, sp("2026-10-09T13:00:00"))).toBe("vespera");
    // 27 horas antes ainda é cedo.
    expect(lembreteDevido(base, sp("2026-10-09T11:00:00"))).toBeNull();
    // Na manhã do dia (4h antes) ainda cabe a véspera, que não saiu.
    expect(lembreteDevido(base, sp("2026-10-10T10:00:00"))).toBe("vespera");
  });

  it("nunca de madrugada nem à noite", () => {
    const cedo = { ...base, inicio: sp("2026-10-10T09:00:00") };
    expect(lembreteDevido(cedo, sp("2026-10-09T22:00:00"))).toBeNull();
    expect(lembreteDevido(cedo, sp("2026-10-10T07:00:00"))).toBeNull();
    // Às 8h, 1 hora antes, sai o lembrete curto.
    expect(lembreteDevido(cedo, sp("2026-10-10T08:00:00"))).toBe("duas_horas");
  });

  it("duas horas antes, mesmo já confirmado; véspera não sai se já confirmou", () => {
    expect(lembreteDevido(base, sp("2026-10-10T12:00:00"))).toBe("duas_horas");
    expect(lembreteDevido({ ...base, confirmadoEm: new Date() }, sp("2026-10-09T13:00:00"))).toBeNull();
    expect(lembreteDevido({ ...base, confirmadoEm: new Date() }, sp("2026-10-10T12:00:00"))).toBe("duas_horas");
  });

  it("não repete, não lembra horário cancelado, concluído ou com pedido de remarcar", () => {
    expect(lembreteDevido({ ...base, jaEnviados: ["vespera"] }, sp("2026-10-09T13:00:00"))).toBeNull();
    expect(lembreteDevido({ ...base, jaEnviados: ["duas_horas"] }, sp("2026-10-10T12:30:00"))).toBeNull();
    expect(lembreteDevido({ ...base, status: "cancelado" }, sp("2026-10-10T12:00:00"))).toBeNull();
    expect(lembreteDevido({ ...base, remarcarPedidoEm: new Date() }, sp("2026-10-10T12:00:00"))).toBeNull();
    // Menos de 30 minutos antes já não adianta.
    expect(lembreteDevido(base, sp("2026-10-10T13:40:00"))).toBeNull();
  });

  it("a mensagem manual traz o link de confirmar", () => {
    const texto = mensagemManual({ cliente: "Ana Souza", negocio: "Studio Bela", servico: "Escova", inicio, codigo: "abc123abc123" });
    expect(texto).toContain("Oi, Ana!");
    expect(texto).toContain("Studio Bela");
    expect(texto).toContain("sábado, 10 de outubro, às 14:00");
    expect(texto).toMatch(/\/confirmar\/abc123abc123$/);
  });
});
