import { describe, expect, it } from "vitest";
import { apiFalsa, emJson, erroDaApi, mensagem } from "@/testes/anthropic-falsa";
import { resumirAtendimento } from "./resumir-atendimento";

const CONVERSA =
  "Oi Marina, hoje vamos fazer o design com henna. Você tem alguma alergia? Tenho alergia a dipirona e estou grávida de 3 meses. Prefiro a sobrancelha mais fina. Meu telefone é 66 99251-3501. Volta em 21 dias.";

const RESPOSTA = {
  resumo: "Design de sobrancelha com henna.",
  procedimento: "Design com henna",
  produtos: "",
  preferencias: "Mais fina",
  cuidados: "Alergia a dipirona; gestante (3 meses)",
  proximosPassos: "",
  retornoEmDias: 21,
};

describe("resumirAtendimento", () => {
  it("manda só a conversa limpa, com o esquema, e devolve o resumo", async () => {
    const { cliente, pedidos } = apiFalsa(() => emJson(mensagem(JSON.stringify(RESPOSTA))));
    const resultado = await resumirAtendimento(CONVERSA, { cliente, modelo: "claude-sonnet-5-5" });

    expect(resultado).toMatchObject({ ok: true, resumo: RESPOSTA });
    expect(pedidos).toHaveLength(1);
    const corpo = pedidos[0].corpo as {
      messages: { content: string }[];
      output_config: { format: { type: string } };
    };
    expect(corpo.output_config.format.type).toBe("json_schema");
    expect(corpo.messages[0].content).toContain("alergia a dipirona");
    expect(corpo.messages[0].content).not.toContain("99251");
  });

  it("conversa curta nem chama a IA", async () => {
    const { cliente, pedidos } = apiFalsa(() => emJson(mensagem("{}")));
    const resultado = await resumirAtendimento("teste teste", { cliente });
    expect(resultado).toMatchObject({ ok: false, erro: { codigo: "curto" } });
    expect(pedidos).toHaveLength(0);
  });

  it("recusa e resposta sem resumo voltam como erro, com o uso cobrado", async () => {
    const recusa = apiFalsa(() => emJson(mensagem(null, "refusal")));
    expect(await resumirAtendimento(CONVERSA, { cliente: recusa.cliente })).toMatchObject({
      ok: false,
      erro: { codigo: "recusa" },
      uso: { input_tokens: 100 },
    });

    const vazia = apiFalsa(() => emJson(mensagem(JSON.stringify({ resumo: "" }))));
    expect(await resumirAtendimento(CONVERSA, { cliente: vazia.cliente })).toMatchObject({
      ok: false,
      erro: { codigo: "saida" },
    });
  });

  it("erro da API vira mensagem em português", async () => {
    const { cliente } = apiFalsa(() => erroDaApi(529, "overloaded_error"));
    expect(await resumirAtendimento(CONVERSA, { cliente })).toMatchObject({
      ok: false,
      erro: { codigo: "sobrecarga", repetivel: true },
    });
  });
});
