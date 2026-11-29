import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { TEM_BANCO, banco, limpar, montarEstudio } from "./banco";
import { mudarStatusDoHorario, apagarHorario } from "@/lib/agenda-operacoes";
import { receberCobranca } from "@/lib/cobranca-operacoes";
import { adicionarItemNaComanda, removerItemDaComanda } from "@/lib/comanda-operacoes";
import {
  criarPacote,
  pacotesComSaldo,
  tirarDoPacote,
  usarSessaoDoPacote,
  venderPacote,
} from "@/lib/pacote-operacoes";
import { liberarSinaisVencidos, valorDoSinal } from "@/lib/sinal";
import { agendarPeloLink } from "@/lib/agendamento-online/operacoes";
import { aniversariantes, clientesSumidos, lerLinkDeAvaliacao, resumoDasFaltas } from "@/lib/fidelizacao";
import { lerCamposDoPix } from "@/lib/pix";

/**
 * Falta, sinal no Pix, comanda e pacotes no banco de verdade. O que se confere
 * é o dinheiro: nada entra duas vezes, nada some, e o mês fechado não muda.
 */

const sp = (texto: string) => new Date(`${texto}:00-03:00`);
/** Segunda, 19/10/2026, 08:00 em São Paulo. */
const AGORA = new Date("2026-10-19T11:00:00.000Z");

type Estudio = Awaited<ReturnType<typeof montarEstudio>>;

async function horario(estudio: Estudio, inicio: string, extra: { status?: string } = {}) {
  const db = await banco();
  return db.agendamento.create({
    data: {
      usuarioId: estudio.usuario.id,
      clienteId: estudio.cliente.id,
      servicoId: estudio.servico.id,
      inicio: sp(inicio),
      precoCentavos: estudio.servico.precoCentavos,
      ...extra,
    },
  });
}

async function sinalPago(estudio: Estudio, agendamentoId: string, valorCentavos: number) {
  const db = await banco();
  return db.cobranca.create({
    data: {
      usuarioId: estudio.usuario.id,
      clienteId: estudio.cliente.id,
      agendamentoId,
      valorCentavos,
      vencimento: new Date("2026-10-19T00:00:00.000Z"),
      tipo: "sinal",
      situacao: "paga",
      pagaEm: new Date("2026-10-19T00:00:00.000Z"),
    },
  });
}

describe.skipIf(!TEM_BANCO)("falta e sinal retido", () => {
  beforeEach(async () => {
    await limpar();
  });
  afterAll(async () => {
    await limpar();
    await (await banco()).$disconnect();
  });

  it("faltou com sinal pago vira entrada; desfazer a falta tira a entrada", async () => {
    const db = await banco();
    const estudio = await montarEstudio("falta");
    const h = await horario(estudio, "2026-10-20T10:00");
    await sinalPago(estudio, h.id, 3600);

    const feito = await mudarStatusDoHorario(db, estudio.usuario.id, { id: h.id, status: "faltou", cancelarCobranca: false });
    expect("erro" in feito).toBe(false);
    const depois = await db.agendamento.findUniqueOrThrow({ where: { id: h.id } });
    expect(depois.status).toBe("faltou");
    const entrada = await db.lancamento.findUniqueOrThrow({ where: { id: depois.sinalRetidoLancamentoId! } });
    expect(entrada.valorCentavos).toBe(3600);
    expect(entrada.tipo).toBe("entrada");

    await mudarStatusDoHorario(db, estudio.usuario.id, { id: h.id, status: "agendado", cancelarCobranca: false });
    expect(await db.lancamento.count({ where: { usuarioId: estudio.usuario.id } })).toBe(0);
    const voltou = await db.agendamento.findUniqueOrThrow({ where: { id: h.id } });
    expect(voltou.sinalRetidoLancamentoId).toBeNull();
  });

  it("faltou sem sinal não cria dinheiro, e o sinal aberto é cancelado", async () => {
    const db = await banco();
    const estudio = await montarEstudio("semsinal");
    const h = await horario(estudio, "2026-10-20T10:00");
    const aberto = await db.cobranca.create({
      data: {
        usuarioId: estudio.usuario.id,
        clienteId: estudio.cliente.id,
        agendamentoId: h.id,
        valorCentavos: 3600,
        vencimento: new Date("2026-10-19T00:00:00.000Z"),
        tipo: "sinal",
      },
    });
    await mudarStatusDoHorario(db, estudio.usuario.id, { id: h.id, status: "faltou", cancelarCobranca: false });
    expect(await db.lancamento.count({ where: { usuarioId: estudio.usuario.id } })).toBe(0);
    expect((await db.cobranca.findUniqueOrThrow({ where: { id: aberto.id } })).situacao).toBe("cancelada");
  });

  it("mês fechado segura a falta com sinal pago", async () => {
    const db = await banco();
    const estudio = await montarEstudio("fechado");
    const h = await horario(estudio, "2026-09-20T10:00");
    await sinalPago(estudio, h.id, 3600);
    await db.fechamentoDoMes.create({ data: { usuarioId: estudio.usuario.id, competencia: "2026-09", resumo: {} } });
    const feito = await mudarStatusDoHorario(db, estudio.usuario.id, { id: h.id, status: "faltou", cancelarCobranca: false });
    expect("erro" in feito && feito.motivo).toBe("mes_fechado");
    expect((await db.agendamento.findUniqueOrThrow({ where: { id: h.id } })).status).toBe("agendado");
  });

  it("apagar o horário que faltou apaga o sinal retido junto", async () => {
    const db = await banco();
    const estudio = await montarEstudio("apaga");
    const h = await horario(estudio, "2026-10-20T10:00");
    await sinalPago(estudio, h.id, 3600);
    await mudarStatusDoHorario(db, estudio.usuario.id, { id: h.id, status: "faltou", cancelarCobranca: false });
    await apagarHorario(db, estudio.usuario.id, h.id);
    expect(await db.lancamento.count({ where: { usuarioId: estudio.usuario.id } })).toBe(0);
  });

  it("resumo das faltas soma o que não entrou", async () => {
    const db = await banco();
    const estudio = await montarEstudio("resumo");
    await horario(estudio, "2026-10-20T10:00", { status: "faltou" });
    await horario(estudio, "2026-10-21T10:00", { status: "concluido" });
    await horario(estudio, "2026-10-22T10:00", { status: "concluido" });
    const resumo = await resumoDasFaltas(db, estudio.usuario.id, sp("2026-10-01T00:00"), sp("2026-11-01T00:00"));
    expect(resumo).toEqual({ faltas: 1, perdidoCentavos: 12000, taxa: 33 });
  });
});

describe.skipIf(!TEM_BANCO)("sinal no Pix", () => {
  beforeEach(async () => {
    await limpar();
  });

  it("calcula o sinal em centavos inteiros e ignora valor pequeno", () => {
    expect(valorDoSinal(12000, 30)).toBe(3600);
    expect(valorDoSinal(9999, 50)).toBe(5000);
    expect(valorDoSinal(150, 30)).toBe(0);
    expect(valorDoSinal(12000, 0)).toBe(0);
  });

  it("receber o sinal não vira entrada nem troca o preço; o resto paga o atendimento", async () => {
    const db = await banco();
    const estudio = await montarEstudio("receber");
    const h = await horario(estudio, "2026-10-20T10:00");
    const sinal = await db.cobranca.create({
      data: {
        usuarioId: estudio.usuario.id,
        clienteId: estudio.cliente.id,
        agendamentoId: h.id,
        valorCentavos: 3600,
        vencimento: new Date("2026-10-19T00:00:00.000Z"),
        tipo: "sinal",
      },
    });
    expect(await receberCobranca(db, estudio.usuario.id, { id: sinal.id, forma: "pix", pagaEm: new Date("2026-10-19T00:00:00.000Z") })).toEqual({ resultado: "paga" });
    expect(await db.lancamento.count({ where: { usuarioId: estudio.usuario.id } })).toBe(0);
    expect((await db.agendamento.findUniqueOrThrow({ where: { id: h.id } })).precoCentavos).toBe(12000);

    const resto = await db.cobranca.create({
      data: {
        usuarioId: estudio.usuario.id,
        clienteId: estudio.cliente.id,
        agendamentoId: h.id,
        valorCentavos: 8400,
        vencimento: new Date("2026-10-20T00:00:00.000Z"),
      },
    });
    await receberCobranca(db, estudio.usuario.id, { id: resto.id, forma: "pix", pagaEm: new Date("2026-10-20T00:00:00.000Z") });
    // Sinal + resto = preço: o atendimento continua valendo R$ 120,00.
    expect((await db.agendamento.findUniqueOrThrow({ where: { id: h.id } })).precoCentavos).toBe(12000);
  });

  it("marcar pelo link no Pro cria o sinal com o Pix, e o prazo vencido libera o horário", async () => {
    const db = await banco();
    const estudio = await montarEstudio("link");
    await db.assinatura.create({
      data: { usuarioId: estudio.usuario.id, status: "ativa", plano: "pro_mensal", validaAte: new Date("2026-12-31T00:00:00.000Z") },
    });
    await db.agendaOnline.create({
      data: { usuarioId: estudio.usuario.id, link: "estudio-sinal", ativa: true, sinalPercentual: 30, sinalPrazoHoras: 3 },
    });
    await db.faixaDeAtendimento.create({
      data: { usuarioId: estudio.usuario.id, diaDaSemana: 2, inicioMin: 540, fimMin: 1080 },
    });
    await db.servico.update({ where: { id: estudio.servico.id }, data: { agendavelOnline: true } });

    const resposta = await agendarPeloLink(
      db,
      { link: "estudio-sinal", servicoId: estudio.servico.id, quem: "", dia: "2026-10-20", hora: "10:00", nome: "Juliana Prado", telefone: "(11) 98765-4321", isca: "" },
      { ipHash: "ip", embaralharTelefone: (t) => t, agora: AGORA },
    );
    if (!("ok" in resposta)) throw new Error(resposta.erro);
    expect(resposta.resumo.sinal?.valorCentavos).toBe(3600);
    expect(lerCamposDoPix(resposta.resumo.sinal!.codigoPix)["54"]).toBe("36.00");
    const sinal = await db.cobranca.findFirstOrThrow({ where: { usuarioId: estudio.usuario.id, tipo: "sinal" } });
    expect(sinal.situacao).toBe("aberta");

    // Antes do prazo nada muda; depois, o horário é cancelado e o sinal também.
    expect(await liberarSinaisVencidos(db, estudio.usuario.id, new Date(Date.now() + 60 * 60 * 1000))).toBe(0);
    expect(await liberarSinaisVencidos(db, estudio.usuario.id, new Date(Date.now() + 4 * 60 * 60 * 1000))).toBe(1);
    const h = await db.agendamento.findUniqueOrThrow({ where: { id: sinal.agendamentoId! } });
    expect(h.status).toBe("cancelado");
    expect((await db.cobranca.findUniqueOrThrow({ where: { id: sinal.id } })).situacao).toBe("cancelada");
  });

  it("no Normal, marcar pelo link não pede sinal", async () => {
    const db = await banco();
    const estudio = await montarEstudio("normal");
    await db.assinatura.create({
      data: { usuarioId: estudio.usuario.id, status: "ativa", plano: "mensal", validaAte: new Date("2026-12-31T00:00:00.000Z") },
    });
    await db.agendaOnline.create({
      data: { usuarioId: estudio.usuario.id, link: "estudio-normal", ativa: true, sinalPercentual: 30 },
    });
    await db.faixaDeAtendimento.create({ data: { usuarioId: estudio.usuario.id, diaDaSemana: 2, inicioMin: 540, fimMin: 1080 } });
    const resposta = await agendarPeloLink(
      db,
      { link: "estudio-normal", servicoId: estudio.servico.id, quem: "", dia: "2026-10-20", hora: "10:00", nome: "Juliana Prado", telefone: "(11) 98765-4321", isca: "" },
      { ipHash: "ip", embaralharTelefone: (t) => t, agora: AGORA },
    );
    if (!("ok" in resposta)) throw new Error(resposta.erro);
    expect(resposta.resumo.sinal).toBeNull();
    expect(await db.cobranca.count({ where: { usuarioId: estudio.usuario.id, tipo: "sinal" } })).toBe(0);
  });

  it("só para faltosos: quem nunca faltou não paga, quem faltou paga", async () => {
    const db = await banco();
    const estudio = await montarEstudio("faltosos");
    await db.assinatura.create({
      data: { usuarioId: estudio.usuario.id, status: "ativa", plano: "pro_mensal", validaAte: new Date("2026-12-31T00:00:00.000Z") },
    });
    await db.agendaOnline.create({
      data: { usuarioId: estudio.usuario.id, link: "estudio-faltosos", ativa: true, sinalPercentual: 50, sinalParaQuem: "faltosos" },
    });
    await db.faixaDeAtendimento.create({ data: { usuarioId: estudio.usuario.id, diaDaSemana: 2, inicioMin: 540, fimMin: 1080 } });
    const marcar = (hora: string, telefone: string) =>
      agendarPeloLink(
        db,
        { link: "estudio-faltosos", servicoId: estudio.servico.id, quem: "", dia: "2026-10-20", hora, nome: "Cliente", telefone, isca: "" },
        { ipHash: "ip", embaralharTelefone: (t) => t, agora: AGORA },
      );
    const nova = await marcar("10:00", "(11) 98765-4321");
    if (!("ok" in nova)) throw new Error(nova.erro);
    expect(nova.resumo.sinal).toBeNull();

    // A cliente do estúdio (66 99251-3501) já faltou uma vez.
    await horario(estudio, "2026-10-10T10:00", { status: "faltou" });
    const faltosa = await marcar("14:00", "(66) 99251-3501");
    if (!("ok" in faltosa)) throw new Error(faltosa.erro);
    expect(faltosa.resumo.sinal?.valorCentavos).toBe(6000);
  });
});

describe.skipIf(!TEM_BANCO)("comanda e pacotes", () => {
  beforeEach(async () => {
    await limpar();
  });

  it("a comanda soma e tira do preço do atendimento", async () => {
    const db = await banco();
    const estudio = await montarEstudio("comanda");
    const h = await horario(estudio, "2026-10-20T10:00");
    expect(await adicionarItemNaComanda(db, estudio.usuario.id, { agendamentoId: h.id, descricao: "Shampoo", quantidade: 2, valorUnitarioCentavos: 2500 })).toEqual({ ok: true });
    expect((await db.agendamento.findUniqueOrThrow({ where: { id: h.id } })).precoCentavos).toBe(17000);
    const item = await db.itemDaComanda.findFirstOrThrow({ where: { agendamentoId: h.id } });
    expect(await removerItemDaComanda(db, estudio.usuario.id, item.id)).toEqual({ ok: true });
    expect((await db.agendamento.findUniqueOrThrow({ where: { id: h.id } })).precoCentavos).toBe(12000);
  });

  it("a comanda fica parada com cobrança aberta, e não aceita outro estúdio", async () => {
    const db = await banco();
    const estudio = await montarEstudio("travada");
    const outro = await montarEstudio("outro");
    // montarEstudio já cria um horário com cobrança aberta.
    const comCobranca = await adicionarItemNaComanda(db, estudio.usuario.id, { agendamentoId: estudio.agendamento.id, descricao: "Shampoo", quantidade: 1, valorUnitarioCentavos: 2500 });
    expect("erro" in comCobranca).toBe(true);
    const h = await horario(estudio, "2026-10-20T10:00");
    const deFora = await adicionarItemNaComanda(db, outro.usuario.id, { agendamentoId: h.id, descricao: "Shampoo", quantidade: 1, valorUnitarioCentavos: 2500 });
    expect("erro" in deFora).toBe(true);
  });

  it("vender pacote cria a cobrança; pagar vira entrada uma vez; usar sessão zera o preço do horário", async () => {
    const db = await banco();
    const estudio = await montarEstudio("pacote");
    const criado = await criarPacote(db, estudio.usuario.id, { nome: "3 escovas", servicoId: estudio.servico.id, sessoes: 3, precoCentavos: 30000, validadeDias: 90 });
    if (!("ok" in criado)) throw new Error(criado.erro);
    const venda = await venderPacote(db, estudio.usuario.id, { pacoteId: criado.id!, clienteId: estudio.cliente.id, agora: AGORA });
    if (!("ok" in venda)) throw new Error(venda.erro);
    const cobranca = await db.cobranca.findUniqueOrThrow({ where: { id: venda.id! } });
    expect(cobranca.tipo).toBe("pacote");
    expect(cobranca.valorCentavos).toBe(30000);
    await receberCobranca(db, estudio.usuario.id, { id: cobranca.id, forma: "pix", pagaEm: new Date("2026-10-19T00:00:00.000Z") });
    const entradas = await db.lancamento.findMany({ where: { usuarioId: estudio.usuario.id } });
    expect(entradas).toHaveLength(1);
    expect(entradas[0].valorCentavos).toBe(30000);
    expect(entradas[0].descricao).toContain("Pacote 3 escovas");

    const [pacote] = await pacotesComSaldo(db, estudio.usuario.id, { clienteId: estudio.cliente.id }, AGORA);
    expect(pacote).toMatchObject({ sessoes: 3, usadas: 0, restantes: 3, pago: true, vencido: false });

    const h1 = await horario(estudio, "2026-10-20T10:00");
    await adicionarItemNaComanda(db, estudio.usuario.id, { agendamentoId: h1.id, descricao: "Máscara", quantidade: 1, valorUnitarioCentavos: 4000 });
    expect(await usarSessaoDoPacote(db, estudio.usuario.id, { agendamentoId: h1.id, pacoteDoClienteId: pacote.id, agora: AGORA })).toEqual({ ok: true });
    // Fica só a comanda: o serviço já foi pago no pacote.
    expect((await db.agendamento.findUniqueOrThrow({ where: { id: h1.id } })).precoCentavos).toBe(4000);
    expect((await pacotesComSaldo(db, estudio.usuario.id, { clienteId: estudio.cliente.id }, AGORA))[0].restantes).toBe(2);

    expect(await tirarDoPacote(db, estudio.usuario.id, h1.id)).toEqual({ ok: true });
    expect((await db.agendamento.findUniqueOrThrow({ where: { id: h1.id } })).precoCentavos).toBe(16000);
    expect((await pacotesComSaldo(db, estudio.usuario.id, { clienteId: estudio.cliente.id }, AGORA))[0].restantes).toBe(3);
  });

  it("não usa sessão além do saldo, nem pacote vencido", async () => {
    const db = await banco();
    const estudio = await montarEstudio("saldo");
    const criado = await criarPacote(db, estudio.usuario.id, { nome: "2 escovas", servicoId: estudio.servico.id, sessoes: 2, precoCentavos: 20000, validadeDias: 10 });
    if (!("ok" in criado)) throw new Error(criado.erro);
    await venderPacote(db, estudio.usuario.id, { pacoteId: criado.id!, clienteId: estudio.cliente.id, agora: AGORA });
    const [pacote] = await pacotesComSaldo(db, estudio.usuario.id, { clienteId: estudio.cliente.id }, AGORA);
    for (const dia of ["2026-10-20", "2026-10-21"]) {
      const h = await horario(estudio, `${dia}T10:00`);
      expect(await usarSessaoDoPacote(db, estudio.usuario.id, { agendamentoId: h.id, pacoteDoClienteId: pacote.id, agora: AGORA })).toEqual({ ok: true });
    }
    const terceiro = await horario(estudio, "2026-10-22T10:00");
    expect(await usarSessaoDoPacote(db, estudio.usuario.id, { agendamentoId: terceiro.id, pacoteDoClienteId: pacote.id, agora: AGORA })).toEqual({ erro: "Esse pacote não tem mais sessões." });
    const depois = new Date("2026-11-30T12:00:00.000Z");
    await db.agendamento.updateMany({ where: { pacoteDoClienteId: pacote.id }, data: { status: "cancelado" } });
    expect(await usarSessaoDoPacote(db, estudio.usuario.id, { agendamentoId: terceiro.id, pacoteDoClienteId: pacote.id, agora: depois })).toEqual({ erro: "Esse pacote já venceu." });
  });
});

describe.skipIf(!TEM_BANCO)("fidelização", () => {
  beforeEach(async () => {
    await limpar();
  });

  it("sumido é quem veio há 60+ dias e não tem nada marcado", async () => {
    const db = await banco();
    const estudio = await montarEstudio("sumido");
    await horario(estudio, "2026-07-01T10:00", { status: "concluido" });
    expect((await clientesSumidos(db, estudio.usuario.id, AGORA)).map((c) => c.id)).toEqual([estudio.cliente.id]);
    await horario(estudio, "2026-10-25T10:00");
    expect(await clientesSumidos(db, estudio.usuario.id, AGORA)).toEqual([]);
  });

  it("aniversariantes dos próximos dias, virando o ano", async () => {
    const db = await banco();
    const estudio = await montarEstudio("niver");
    await db.cliente.update({ where: { id: estudio.cliente.id }, data: { nascimento: new Date("1990-10-21T00:00:00.000Z") } });
    const lista = await aniversariantes(db, estudio.usuario.id, AGORA, 7);
    expect(lista).toMatchObject([{ id: estudio.cliente.id, emDias: 2, dia: 21, mes: 10 }]);
    const fimDoAno = new Date("2026-12-30T12:00:00.000Z");
    await db.cliente.update({ where: { id: estudio.cliente.id }, data: { nascimento: new Date("1990-01-02T00:00:00.000Z") } });
    expect((await aniversariantes(db, estudio.usuario.id, fimDoAno, 7))[0].emDias).toBe(3);
  });

  it("link de avaliação só do Google", () => {
    expect(lerLinkDeAvaliacao("https://g.page/r/abc/review")).toEqual({ link: "https://g.page/r/abc/review" });
    expect("erro" in lerLinkDeAvaliacao("https://golpe.com/review")).toBe(true);
    expect("erro" in lerLinkDeAvaliacao("http://g.page/r/abc")).toBe(true);
    expect(lerLinkDeAvaliacao("")).toEqual({ link: null });
  });
});
