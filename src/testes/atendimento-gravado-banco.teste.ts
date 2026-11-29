import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { TEM_BANCO, banco, limpar, montarEstudio } from "./banco";
import { apagarAtendimentoGravado, buscarAtendimentos, gravarAtendimento } from "@/lib/atendimento-operacoes";
import { resumirComFranquia } from "@/lib/ia/resumir-atendimento";
import { apiFalsa, emJson, erroDaApi, mensagem } from "./anthropic-falsa";
import type { ResumoDoAtendimento } from "@/lib/atendimento-gravado";

const RESUMO: ResumoDoAtendimento = {
  resumo: "Design de sobrancelha com henna.",
  procedimento: "Design com henna",
  produtos: "Henna castanho médio",
  preferencias: "Mais fina",
  cuidados: "Alergia a dipirona",
  proximosPassos: "",
  retornoEmDias: 21,
};

describe.skipIf(!TEM_BANCO)("atendimento gravado no banco", () => {
  let estudio: Awaited<ReturnType<typeof montarEstudio>>;

  beforeEach(async () => {
    await limpar();
    estudio = await montarEstudio("gravacao");
  });

  afterAll(async () => {
    await limpar();
    const db = await banco();
    await db.$disconnect();
  });

  function novo(extra: Partial<Parameters<typeof gravarAtendimento>[2]> = {}) {
    return {
      clienteId: estudio.cliente.id,
      consentimentoEm: new Date(),
      transcricao: "Tenho alergia a dipirona, quero a sobrancelha mais fina.",
      resumo: RESUMO,
      feitoPelaIa: true,
      copiarCuidados: true,
      ...extra,
    };
  }

  it("grava, copia os cuidados para a ficha uma vez e liga ao horário do estúdio", async () => {
    const db = await banco();
    const primeiro = await gravarAtendimento(db, estudio.usuario.id, novo({ agendamentoId: estudio.agendamento.id }));
    expect(primeiro.ok).toBe(true);
    if (!primeiro.ok) return;
    expect(primeiro.atendimento.agendamentoId).toBe(estudio.agendamento.id);
    expect(primeiro.atendimento.proximosPassos).toBeNull();

    await gravarAtendimento(db, estudio.usuario.id, novo());
    const cliente = await db.cliente.findUniqueOrThrow({ where: { id: estudio.cliente.id } });
    expect(cliente.observacoes?.match(/Alergia a dipirona/g)).toHaveLength(1);
  });

  it("um estúdio não grava na cliente, no horário nem apaga a gravação de outro", async () => {
    const db = await banco();
    const outro = await montarEstudio("vizinho");

    expect(await gravarAtendimento(db, outro.usuario.id, novo())).toMatchObject({ ok: false });

    const comHorarioAlheio = await gravarAtendimento(
      db,
      estudio.usuario.id,
      novo({ agendamentoId: outro.agendamento.id }),
    );
    expect(comHorarioAlheio.ok && comHorarioAlheio.atendimento.agendamentoId).toBeNull();

    const meu = await gravarAtendimento(db, estudio.usuario.id, novo());
    if (!meu.ok) throw new Error("devia gravar");
    expect(await apagarAtendimentoGravado(db, outro.usuario.id, meu.atendimento.id)).toBe(false);
    expect(await buscarAtendimentos(db, outro.usuario.id)).toHaveLength(0);
    expect(await apagarAtendimentoGravado(db, estudio.usuario.id, meu.atendimento.id)).toBe(true);
  });

  it("busca pelo nome da cliente ou por palavra dita, e some quando a cliente é apagada", async () => {
    const db = await banco();
    await gravarAtendimento(db, estudio.usuario.id, novo());

    expect(await buscarAtendimentos(db, estudio.usuario.id, { termo: "DIPIRONA" })).toHaveLength(1);
    expect(await buscarAtendimentos(db, estudio.usuario.id, { termo: "cliente de grav" })).toHaveLength(1);
    expect(await buscarAtendimentos(db, estudio.usuario.id, { termo: "tatuagem" })).toHaveLength(0);

    await db.cobranca.deleteMany({ where: { clienteId: estudio.cliente.id } });
    await db.cliente.delete({ where: { id: estudio.cliente.id } });
    expect(await db.atendimentoGravado.count()).toBe(0);
  });

  it("franquia: conta o resumo feito, devolve o que a API recusou sem cobrar e para no limite", async () => {
    const db = await banco();
    const conversa = "Hoje fizemos o design com henna, ela tem alergia a dipirona e volta em 21 dias.";
    const base = { usuarioId: estudio.usuario.id, limite: 1, transcricao: conversa };

    const caiu = apiFalsa(() => erroDaApi(529, "overloaded_error"));
    expect(await resumirComFranquia(db, { ...base, cliente: caiu.cliente })).toMatchObject({ ok: false });
    expect(await db.usoDeIa.count()).toBe(0);

    const certo = apiFalsa(() => emJson(mensagem(JSON.stringify(RESUMO))));
    expect(await resumirComFranquia(db, { ...base, cliente: certo.cliente })).toMatchObject({ ok: true });
    const uso = await db.usoDeIa.findFirstOrThrow();
    expect(uso).toMatchObject({ recurso: "atendimento", unidades: 1, tokensEntrada: 100 });

    expect(await resumirComFranquia(db, { ...base, cliente: certo.cliente })).toMatchObject({
      ok: false,
      acabouAFranquia: true,
    });
    expect(certo.pedidos).toHaveLength(1);
  });
});
