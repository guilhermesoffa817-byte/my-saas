import { describe, expect, it } from "vitest";
import {
  agruparPorCliente,
  diasDeRetorno,
  interpretarResumo,
  limparTranscricao,
  observacoesComCuidados,
} from "./atendimento-gravado";

describe("limparTranscricao", () => {
  it("tira CPF, telefone e e-mail ditos em voz alta, e deixa o resto", () => {
    const texto = limparTranscricao(
      "meu cpf é 123.456.789-09 e o zap (66) 99251-3501, email ana@gmail.com. Sou alérgica a henna, cor 7.1",
    );
    expect(texto).not.toMatch(/123\.456|99251|ana@/);
    expect(texto).toContain("[cpf]");
    expect(texto).toContain("[telefone]");
    expect(texto).toContain("[e-mail]");
    expect(texto).toContain("alérgica a henna, cor 7.1");
  });
});

describe("interpretarResumo", () => {
  it("aceita a resposta da IA, corta espaços e valida o retorno", () => {
    expect(
      interpretarResumo({
        resumo: " Design de sobrancelha com henna. ",
        procedimento: "Design com henna",
        produtos: "",
        preferencias: "Prefere mais fina",
        cuidados: "Alergia a dipirona",
        proximosPassos: "Não molhar por 24h",
        retornoEmDias: 21,
      }),
    ).toEqual({
      resumo: "Design de sobrancelha com henna.",
      procedimento: "Design com henna",
      produtos: "",
      preferencias: "Prefere mais fina",
      cuidados: "Alergia a dipirona",
      proximosPassos: "Não molhar por 24h",
      retornoEmDias: 21,
    });
  });

  it("sem resumo usa o primeiro campo preenchido; tudo vazio é null", () => {
    expect(interpretarResumo({ cuidados: "Gestante" })?.resumo).toBe("Gestante");
    expect(interpretarResumo({ resumo: "  " })).toBeNull();
    expect(interpretarResumo(null)).toBeNull();
    expect(interpretarResumo("texto")).toBeNull();
  });

  it("retorno fora de 1 a 365 ou quebrado vira null; texto do formulário vale", () => {
    expect(diasDeRetorno("30")).toBe(30);
    expect(diasDeRetorno(0)).toBeNull();
    expect(diasDeRetorno(400)).toBeNull();
    expect(diasDeRetorno(2.5)).toBeNull();
    expect(diasDeRetorno("")).toBeNull();
    expect(diasDeRetorno(null)).toBeNull();
  });
});

describe("observações da ficha", () => {
  it("junta a linha de cuidados sem repetir", () => {
    const linha = "Cuidados (29/11/2026): Alergia a látex";
    expect(observacoesComCuidados(null, linha)).toBe(linha);
    expect(observacoesComCuidados("Gosta de café", linha)).toBe(`Gosta de café\n${linha}`);
    expect(observacoesComCuidados(`Gosta de café\n${linha}`, linha)).toBe(`Gosta de café\n${linha}`);
  });
});

describe("agruparPorCliente", () => {
  it("separa por cliente na ordem em que aparecem", () => {
    const grupos = agruparPorCliente([
      { id: "1", clienteId: "a" },
      { id: "2", clienteId: "b" },
      { id: "3", clienteId: "a" },
    ]);
    expect(grupos).toEqual([
      { clienteId: "a", itens: [{ id: "1", clienteId: "a" }, { id: "3", clienteId: "a" }] },
      { clienteId: "b", itens: [{ id: "2", clienteId: "b" }] },
    ]);
  });
});
