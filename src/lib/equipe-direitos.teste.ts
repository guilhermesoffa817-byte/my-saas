import { describe, expect, it } from "vitest";
import {
  avosDoDecimoTerceiro,
  calendarioDeObrigacoes,
  custoDoClt,
  decimoTerceiro,
  desempenhoDaEquipe,
  diasDeFeriasPorFaltas,
  faltasNoAno,
  faltasNoMes,
  gastosPorMes,
  periodosDeFerias,
  pesoNoFaturamentoPb,
} from "@/lib/equipe-direitos";

describe("custo real de quem é CLT", () => {
  it("soma salário, reservas de férias e 13º e o FGTS", () => {
    const custo = custoDoClt(180_000); // R$ 1.800
    expect(custo.feriasCentavos).toBe(20_000); // 1.800/12 × 4/3
    expect(custo.decimoTerceiroCentavos).toBe(15_000);
    expect(custo.fgtsCentavos).toBe(17_200); // 8% de 2.150
    expect(custo.totalNoSimplesCentavos).toBe(232_200);
    expect(custo.inssForaDoSimplesCentavos).toBe(59_770); // 27,8% de 2.150
    expect(custo.totalForaDoSimplesCentavos).toBe(291_970);
  });

  it("salário zero não custa nada", () => {
    expect(custoDoClt(0).totalForaDoSimplesCentavos).toBe(0);
  });
});

describe("faltas", () => {
  const ausencias = [
    { tipo: "falta", inicio: "2026-03-30", fim: "2026-04-02" },
    { tipo: "atestado", inicio: "2026-04-10", fim: "2026-04-12" },
    { tipo: "falta", inicio: "2026-12-31", fim: "2027-01-01" },
  ];

  it("conta só os dias de falta dentro do mês", () => {
    expect(faltasNoMes(ausencias, "2026-04")).toBe(2);
    expect(faltasNoMes(ausencias, "2026-03")).toBe(2);
  });

  it("conta as faltas do ano, cortando a virada", () => {
    expect(faltasNoAno(ausencias, 2026)).toBe(5);
    expect(faltasNoAno(ausencias, 2027)).toBe(1);
  });

  it("segue a tabela do art. 130 da CLT", () => {
    expect(diasDeFeriasPorFaltas(5)).toBe(30);
    expect(diasDeFeriasPorFaltas(6)).toBe(24);
    expect(diasDeFeriasPorFaltas(14)).toBe(24);
    expect(diasDeFeriasPorFaltas(15)).toBe(18);
    expect(diasDeFeriasPorFaltas(24)).toBe(12);
    expect(diasDeFeriasPorFaltas(33)).toBe(0);
  });
});

describe("férias", () => {
  it("quem entrou há menos de um ano ainda está ganhando o direito", () => {
    const [atual] = periodosDeFerias({ inicio: "2026-03-01", fim: null, hoje: "2026-11-29", ausencias: [] });
    expect(atual.situacao).toBe("em_aquisicao");
    expect(atual.aquisitivoAte).toBe("2027-02-28");
  });

  it("avisa quando as férias estão perto do limite", () => {
    const periodos = periodosDeFerias({ inicio: "2025-01-15", fim: null, hoje: "2026-11-29", ausencias: [] });
    expect(periodos).toHaveLength(2);
    const antigo = periodos[1];
    expect(antigo.limite).toBe("2027-01-14");
    expect(antigo.situacao).toBe("vencendo");
    expect(antigo.diasRestantes).toBe(30);
  });

  it("abate as férias tiradas e reduz pelas faltas", () => {
    const periodos = periodosDeFerias({
      inicio: "2024-01-01",
      fim: null,
      hoje: "2026-11-29",
      ausencias: [
        { tipo: "falta", inicio: "2024-02-01", fim: "2024-02-07" }, // 7 faltas → 24 dias
        { tipo: "ferias", inicio: "2025-06-01", fim: "2025-06-24" },
      ],
    });
    const [, segundo, primeiro] = periodos;
    expect(primeiro.diasDeDireito).toBe(24);
    expect(primeiro.situacao).toBe("quitada");
    expect(segundo.situacao).toBe("vencendo");
    expect(segundo.diasRestantes).toBe(30);
  });

  it("marca como vencida quando passou do limite", () => {
    const periodos = periodosDeFerias({ inicio: "2023-01-01", fim: null, hoje: "2026-11-29", ausencias: [] });
    expect(periodos.at(-1)!.situacao).toBe("vencida");
  });
});

describe("13º", () => {
  it("conta 1/12 por mês com 15 dias ou mais", () => {
    expect(avosDoDecimoTerceiro("2026-03-17", null, 2026)).toBe(10); // março tem 15 dias
    expect(avosDoDecimoTerceiro("2026-03-18", null, 2026)).toBe(9);
    expect(avosDoDecimoTerceiro("2020-01-01", "2026-06-10", 2026)).toBe(5);
  });

  it("divide em duas parcelas que somam o total", () => {
    const valor = decimoTerceiro(150_001, "2025-01-01", null, 2026);
    expect(valor.totalCentavos).toBe(150_001);
    expect(valor.primeiraCentavos + valor.segundaCentavos).toBe(150_001);
    expect(valor.primeiraAte).toBe("2026-11-30");
  });
});

describe("calendário", () => {
  it("lista FGTS, 13º e férias vencendo, em ordem", () => {
    const pessoa = {
      nome: "Ana",
      salarioCentavos: 200_000,
      inicio: "2025-01-15",
      fim: null,
      ferias: periodosDeFerias({ inicio: "2025-01-15", fim: null, hoje: "2026-11-29", ausencias: [] }),
    };
    const datas = calendarioDeObrigacoes("2026-11-29", [pessoa]);
    expect(datas.map((d) => d.titulo)).toEqual([
      "1ª parcela do 13º",
      "FGTS e INSS do mês",
      "2ª parcela do 13º",
      "Férias de Ana vencem",
      "FGTS e INSS do mês",
    ]);
  });

  it("sem ninguém CLT ativo, não há nada", () => {
    expect(calendarioDeObrigacoes("2026-11-29", [])).toEqual([]);
  });
});

describe("desempenho e gastos", () => {
  it("ordena pelo faturamento e calcula ticket e peso do pagamento", () => {
    const lista = desempenhoDaEquipe(
      [
        { id: "a", nome: "Ana" },
        { id: "b", nome: "Bia" },
      ],
      { a: { baseCentavos: 100_000, atendimentos: 4 }, b: { baseCentavos: 300_000, atendimentos: 10 } },
      [
        { colaboradorId: "b", valorCentavos: 120_000 },
        { colaboradorId: "a", valorCentavos: 50_000 },
      ],
    );
    expect(lista.map((p) => p.nome)).toEqual(["Bia", "Ana"]);
    expect(lista[0].ticketMedioCentavos).toBe(30_000);
    expect(lista[0].pesoDoPagamentoPb).toBe(4000);
  });

  it("sem faturamento o peso fica vazio", () => {
    expect(pesoNoFaturamentoPb(100, 0)).toBeNull();
    expect(pesoNoFaturamentoPb(2500, 10_000)).toBe(2500);
  });

  it("agrupa os pagamentos pelos 12 meses do ano", () => {
    const meses = gastosPorMes(2026, [
      { competencia: "2026-02", valorCentavos: 100 },
      { competencia: "2026-02", valorCentavos: 50 },
      { competencia: "2025-12", valorCentavos: 999 },
    ]);
    expect(meses).toHaveLength(12);
    expect(meses[1].centavos).toBe(150);
    expect(meses.reduce((s, m) => s + m.centavos, 0)).toBe(150);
  });
});
