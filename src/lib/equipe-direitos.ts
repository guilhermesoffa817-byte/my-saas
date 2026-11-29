/**
 * Equipe: estimativas de custo, direitos e desempenho.
 *
 * TUDO AQUI É ESTIMATIVA. O Bossa não faz folha de pagamento: o salário
 * líquido, os encargos de verdade, as férias e o 13º oficiais continuam com o
 * contador. As contas abaixo servem para a dona enxergar quanto a equipe custa
 * e o que está chegando, e a tela sempre diz isso.
 *
 * Só vale para quem é CLT. Parceira, MEI, PJ e autônoma não têm férias, 13º nem
 * FGTS, e mostrar esses números para elas criaria prova de vínculo de emprego.
 *
 * Arquivo sem banco e sem servidor. Datas são "AAAA-MM-DD"; dinheiro em
 * centavos inteiros.
 */
import { emReais } from "@/lib/formato";
import { diasNoPeriodo, limitesDoMes, somarMeses, somarMesesACompetencia } from "@/lib/equipe";

// ---------------------------------------------------------------------------
// Números de lei (conferidos em novembro de 2026, planalto.gov.br)
// ---------------------------------------------------------------------------

/** FGTS: 8% da remuneração (Lei 8.036/1990, art. 15). Em pontos-base. */
export const FGTS_PB = 800;

/**
 * INSS da empresa fora do Simples Nacional, aproximado: 20% patronal (Lei
 * 8.212/1991, art. 22, I), cerca de 2% de RAT e 5,8% de terceiros. O valor certo
 * depende do CNAE e do FAP: é o contador quem sabe. No Simples (Anexos I a III,
 * onde estão os salões) essa parte já vai dentro do DAS.
 */
export const INSS_EMPRESA_FORA_DO_SIMPLES_PB = 2780;

/** Férias: dias de direito pelo número de faltas sem justificativa (CLT, art. 130). */
export function diasDeFeriasPorFaltas(faltas: number) {
  if (faltas <= 5) return 30;
  if (faltas <= 14) return 24;
  if (faltas <= 23) return 18;
  if (faltas <= 32) return 12;
  return 0;
}

/** Até quantas faltas a pessoa ainda tem 30 dias de férias. */
export const FALTAS_SEM_PERDER_FERIAS = 5;

function aplicarPb(centavos: number, pb: number) {
  return Math.round((centavos * pb) / 10_000);
}

// ---------------------------------------------------------------------------
// 1. Custo real de uma pessoa CLT
// ---------------------------------------------------------------------------

export type CustoDoClt = {
  salarioCentavos: number;
  /** Reserva mensal das férias: 1/12 do salário mais o terço constitucional. */
  feriasCentavos: number;
  /** Reserva mensal do 13º: 1/12 do salário. */
  decimoTerceiroCentavos: number;
  /** 8% sobre salário, férias e 13º. */
  fgtsCentavos: number;
  /** Salário + reservas + FGTS: o custo no Simples Nacional. */
  totalNoSimplesCentavos: number;
  /** INSS da empresa, só fora do Simples. */
  inssForaDoSimplesCentavos: number;
  totalForaDoSimplesCentavos: number;
};

export function custoDoClt(salarioCentavos: number): CustoDoClt {
  const salario = Math.max(0, Math.round(salarioCentavos));
  const ferias = Math.round((salario * 4) / 36); // salário/12 × 4/3
  const decimoTerceiro = Math.round(salario / 12);
  const remuneracao = salario + ferias + decimoTerceiro;
  const fgts = aplicarPb(remuneracao, FGTS_PB);
  const totalNoSimples = remuneracao + fgts;
  const inss = aplicarPb(remuneracao, INSS_EMPRESA_FORA_DO_SIMPLES_PB);
  return {
    salarioCentavos: salario,
    feriasCentavos: ferias,
    decimoTerceiroCentavos: decimoTerceiro,
    fgtsCentavos: fgts,
    totalNoSimplesCentavos: totalNoSimples,
    inssForaDoSimplesCentavos: inss,
    totalForaDoSimplesCentavos: totalNoSimples + inss,
  };
}

// ---------------------------------------------------------------------------
// 3. Faltas
// ---------------------------------------------------------------------------

export type Periodo = { inicio: string; fim: string };
export type AusenciaParaConta = Periodo & { tipo: string };

/** Quantos dias de um tipo caem dentro do intervalo, cortando o que passa das pontas. */
export function diasDoTipoNoIntervalo(
  ausencias: AusenciaParaConta[],
  tipo: string,
  de: string,
  ate: string,
) {
  let dias = 0;
  for (const ausencia of ausencias) {
    if (ausencia.tipo !== tipo) continue;
    const inicio = ausencia.inicio > de ? ausencia.inicio : de;
    const fim = ausencia.fim < ate ? ausencia.fim : ate;
    if (inicio <= fim) dias += diasNoPeriodo(inicio, fim);
  }
  return dias;
}

export function faltasNoMes(ausencias: AusenciaParaConta[], mes: string) {
  const { de, ate } = limitesDoMes(mes);
  return diasDoTipoNoIntervalo(ausencias, "falta", de, ate);
}

export function faltasNoAno(ausencias: AusenciaParaConta[], ano: number) {
  return diasDoTipoNoIntervalo(ausencias, "falta", `${ano}-01-01`, `${ano}-12-31`);
}

// ---------------------------------------------------------------------------
// 2. Férias
// ---------------------------------------------------------------------------

function diaAnterior(dia: string) {
  const [a, m, d] = dia.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, d - 1)).toISOString().slice(0, 10);
}

export type SituacaoDasFerias = "em_aquisicao" | "a_tirar" | "vencendo" | "vencida" | "quitada";

export type PeriodoDeFerias = {
  /** Os 12 meses em que a pessoa ganha o direito. */
  aquisitivoDe: string;
  aquisitivoAte: string;
  /** Último dia para a empresa dar as férias (fim do período concessivo). */
  limite: string;
  faltas: number;
  diasDeDireito: number;
  diasTirados: number;
  diasRestantes: number;
  situacao: SituacaoDasFerias;
};

/** Dias antes do limite em que o Bossa começa a avisar. */
export const AVISO_DE_FERIAS_DIAS = 60;

/**
 * Os períodos de férias de uma pessoa CLT, do mais novo para o mais antigo.
 *
 * Férias registradas contam no período mais antigo que ainda tem saldo, que é
 * como o contador costuma abater. Fora isso, é a regra simples: 12 meses para
 * ganhar, 12 meses para dar, e as faltas do período reduzem os dias.
 */
export function periodosDeFerias({
  inicio,
  fim,
  hoje,
  ausencias,
}: {
  inicio: string;
  fim: string | null;
  hoje: string;
  ausencias: AusenciaParaConta[];
}): PeriodoDeFerias[] {
  const ultimoDia = fim && fim < hoje ? fim : hoje;
  const periodos: Omit<PeriodoDeFerias, "diasTirados" | "diasRestantes" | "situacao">[] = [];
  for (let i = 0; i < 60; i++) {
    const de = somarMeses(inicio, 12 * i);
    if (de > ultimoDia) break;
    const ate = diaAnterior(somarMeses(inicio, 12 * (i + 1)));
    const limite = diaAnterior(somarMeses(inicio, 12 * (i + 2)));
    const faltas = diasDoTipoNoIntervalo(ausencias, "falta", de, ate);
    periodos.push({
      aquisitivoDe: de,
      aquisitivoAte: ate,
      limite,
      faltas,
      diasDeDireito: diasDeFeriasPorFaltas(faltas),
    });
  }

  // Abate as férias tiradas, do período mais antigo para o mais novo.
  let feriasTiradas = diasDoTipoNoIntervalo(ausencias, "ferias", inicio, "9999-12-31");
  const resultado: PeriodoDeFerias[] = periodos.map((periodo) => {
    const completo = periodo.aquisitivoAte < hoje;
    const usados = completo ? Math.min(feriasTiradas, periodo.diasDeDireito) : 0;
    if (completo) feriasTiradas -= usados;
    const restantes = periodo.diasDeDireito - usados;
    let situacao: SituacaoDasFerias;
    if (!completo) situacao = "em_aquisicao";
    else if (restantes <= 0) situacao = "quitada";
    else if (periodo.limite < hoje) situacao = "vencida";
    else if (periodo.limite <= somarDias(hoje, AVISO_DE_FERIAS_DIAS)) situacao = "vencendo";
    else situacao = "a_tirar";
    return { ...periodo, diasTirados: usados, diasRestantes: Math.max(0, restantes), situacao };
  });
  return resultado.reverse();
}

export function somarDias(dia: string, dias: number) {
  const [a, m, d] = dia.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, d + dias)).toISOString().slice(0, 10);
}

// ---------------------------------------------------------------------------
// 2. 13º salário
// ---------------------------------------------------------------------------

/**
 * Avos do 13º no ano: cada mês com 15 dias ou mais de trabalho conta 1/12
 * (Lei 4.090/1962, art. 1º, § 2º). Faltas não entram nesta estimativa.
 */
export function avosDoDecimoTerceiro(inicio: string, fim: string | null, ano: number) {
  let avos = 0;
  for (let mes = 1; mes <= 12; mes++) {
    const { de, ate } = limitesDoMes(`${ano}-${String(mes).padStart(2, "0")}`);
    const comeco = inicio > de ? inicio : de;
    const termino = fim && fim < ate ? fim : ate;
    if (comeco <= termino && diasNoPeriodo(comeco, termino) >= 15) avos++;
  }
  return avos;
}

export type DecimoTerceiro = {
  avos: number;
  totalCentavos: number;
  /** 1ª parcela, até 30 de novembro: metade, sem descontos. */
  primeiraCentavos: number;
  primeiraAte: string;
  /** 2ª parcela, até 20 de dezembro. Os descontos de INSS e IR saem dela. */
  segundaCentavos: number;
  segundaAte: string;
};

export function decimoTerceiro(
  salarioCentavos: number,
  inicio: string,
  fim: string | null,
  ano: number,
): DecimoTerceiro {
  const avos = avosDoDecimoTerceiro(inicio, fim, ano);
  const total = Math.round((salarioCentavos * avos) / 12);
  const primeira = Math.round(total / 2);
  return {
    avos,
    totalCentavos: total,
    primeiraCentavos: primeira,
    primeiraAte: `${ano}-11-30`,
    segundaCentavos: total - primeira,
    segundaAte: `${ano}-12-20`,
  };
}

// ---------------------------------------------------------------------------
// 2. Calendário de obrigações
// ---------------------------------------------------------------------------

export type DataImportante = {
  dia: string;
  titulo: string;
  texto: string;
  nivel: "atencao" | "info";
};

export type PessoaParaCalendario = {
  nome: string;
  salarioCentavos: number;
  inicio: string;
  fim: string | null;
  ferias: PeriodoDeFerias[];
};

const NOMES_DOS_MESES = [
  "janeiro", "fevereiro", "março", "abril", "maio", "junho",
  "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
];

function nomeDoMes(competencia: string) {
  return NOMES_DOS_MESES[Number(competencia.slice(5, 7)) - 1];
}

/**
 * O que vence nos próximos dias para quem tem CLT: FGTS e INSS (dia 20 do mês
 * seguinte, pelo FGTS Digital e pela DCTFWeb), as duas parcelas do 13º e as
 * férias perto de vencer. Em ordem de data.
 */
export function calendarioDeObrigacoes(
  hoje: string,
  pessoas: PessoaParaCalendario[],
  janelaDias = AVISO_DE_FERIAS_DIAS,
): DataImportante[] {
  const ativas = pessoas.filter((pessoa) => pessoa.fim === null || pessoa.fim >= hoje);
  if (ativas.length === 0) return [];
  const ate = somarDias(hoje, janelaDias);
  const datas: DataImportante[] = [];

  // FGTS e INSS do mês anterior, todo dia 20.
  const mesDeHoje = hoje.slice(0, 7);
  for (let i = 0; i < 3; i++) {
    const mes = somarMesesACompetencia(mesDeHoje, i);
    const dia = `${mes}-20`;
    if (dia < hoje || dia > ate) continue;
    const referencia = somarMesesACompetencia(mes, -1);
    datas.push({
      dia,
      titulo: "FGTS e INSS do mês",
      texto: `Guia de ${nomeDoMes(referencia)} de quem é CLT. O contador gera; confira se chegou.`,
      nivel: "info",
    });
  }

  // 13º: as duas parcelas do ano corrente (e do próximo, se a janela pegar).
  const anoDeHoje = Number(hoje.slice(0, 4));
  for (const ano of [anoDeHoje, anoDeHoje + 1]) {
    const parcelas = ativas.map((pessoa) =>
      decimoTerceiro(pessoa.salarioCentavos, pessoa.inicio, pessoa.fim, ano),
    );
    const total = {
      primeira: parcelas.reduce((soma, p) => soma + p.primeiraCentavos, 0),
      segunda: parcelas.reduce((soma, p) => soma + p.segundaCentavos, 0),
    };
    const primeira = `${ano}-11-30`;
    const segunda = `${ano}-12-20`;
    if (primeira >= hoje && primeira <= ate && total.primeira > 0) {
      datas.push({
        dia: primeira,
        titulo: "1ª parcela do 13º",
        texto: `Cerca de ${emReais(total.primeira)} para a equipe CLT (metade do 13º, sem descontos).`,
        nivel: "atencao",
      });
    }
    if (segunda >= hoje && segunda <= ate && total.segunda > 0) {
      datas.push({
        dia: segunda,
        titulo: "2ª parcela do 13º",
        texto: `Cerca de ${emReais(total.segunda)} brutos. O INSS e o IR da pessoa saem desta parcela.`,
        nivel: "atencao",
      });
    }
  }

  // Férias perto de vencer ou já vencidas.
  for (const pessoa of ativas) {
    for (const periodo of pessoa.ferias) {
      if (periodo.situacao === "vencida") {
        datas.push({
          dia: periodo.limite,
          titulo: `Férias vencidas de ${pessoa.nome}`,
          texto: `${periodo.diasRestantes} dias sem tirar. Férias vencidas são pagas em dobro (CLT, art. 137). Fale com o contador.`,
          nivel: "atencao",
        });
      } else if (periodo.situacao === "vencendo") {
        datas.push({
          dia: periodo.limite,
          titulo: `Férias de ${pessoa.nome} vencem`,
          texto: `Faltam ${periodo.diasRestantes} dias para dar até esta data. Depois, são pagas em dobro.`,
          nivel: "atencao",
        });
      }
    }
  }

  return datas.sort((a, b) => a.dia.localeCompare(b.dia));
}

// ---------------------------------------------------------------------------
// 4. Desempenho e 5. Gastos com a equipe
// ---------------------------------------------------------------------------

export type DesempenhoDaPessoa = {
  id: string;
  nome: string;
  atendimentos: number;
  faturadoCentavos: number;
  ticketMedioCentavos: number;
  pagoCentavos: number;
  /** Quanto do que ela faturou voltou para ela, em pontos-base. Null sem faturamento. */
  pesoDoPagamentoPb: number | null;
};

export function desempenhoDaEquipe(
  pessoas: { id: string; nome: string }[],
  bases: Record<string, { baseCentavos: number; atendimentos: number }>,
  pagamentos: { colaboradorId: string; valorCentavos: number }[],
): DesempenhoDaPessoa[] {
  const pago = new Map<string, number>();
  for (const pagamento of pagamentos) {
    pago.set(pagamento.colaboradorId, (pago.get(pagamento.colaboradorId) ?? 0) + pagamento.valorCentavos);
  }
  return pessoas
    .map((pessoa) => {
      const base = bases[pessoa.id] ?? { baseCentavos: 0, atendimentos: 0 };
      const pagoCentavos = pago.get(pessoa.id) ?? 0;
      return {
        id: pessoa.id,
        nome: pessoa.nome,
        atendimentos: base.atendimentos,
        faturadoCentavos: base.baseCentavos,
        ticketMedioCentavos: base.atendimentos > 0 ? Math.round(base.baseCentavos / base.atendimentos) : 0,
        pagoCentavos,
        pesoDoPagamentoPb:
          base.baseCentavos > 0 ? Math.round((pagoCentavos * 10_000) / base.baseCentavos) : null,
      };
    })
    .sort((a, b) => b.faturadoCentavos - a.faturadoCentavos || a.nome.localeCompare(b.nome, "pt-BR"));
}

/** Gasto com a equipe sobre o faturamento, em pontos-base. Null sem faturamento. */
export function pesoNoFaturamentoPb(gastoCentavos: number, faturamentoCentavos: number) {
  if (faturamentoCentavos <= 0) return null;
  return Math.round((gastoCentavos * 10_000) / faturamentoCentavos);
}

/** Os 12 meses do ano com o total pago em cada um, a partir dos pagamentos por competência. */
export function gastosPorMes(ano: number, pagamentos: { competencia: string; valorCentavos: number }[]) {
  const meses = Array.from({ length: 12 }, (_, i) => ({
    mes: `${ano}-${String(i + 1).padStart(2, "0")}`,
    rotulo: NOMES_DOS_MESES[i].slice(0, 3),
    centavos: 0,
  }));
  for (const pagamento of pagamentos) {
    const alvo = meses.find((item) => item.mes === pagamento.competencia);
    if (alvo) alvo.centavos += pagamento.valorCentavos;
  }
  return meses;
}
