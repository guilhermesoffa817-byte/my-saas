import { prisma } from "@/lib/prisma";
import { Cartao, Indicador, Secao } from "@/componentes/ui/cartao";
import { Vazio } from "@/componentes/ui/estados";
import { Etiqueta } from "@/componentes/ui/etiqueta";
import { competenciaPorExtenso, dataPuraCurta, deDataPura, emReais, paraDataPura } from "@/lib/formato";
import { formatarPercentual, estaAtivo } from "@/lib/equipe";
import {
  FALTAS_SEM_PERDER_FERIAS,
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
  type AusenciaParaConta,
  type PeriodoDeFerias,
  type SituacaoDasFerias,
} from "@/lib/equipe-direitos";
import {
  basesDoMes,
  equipeDoMes,
  instantesDoMes,
  pagamentosDoMes,
  type ColaboradorDaTela,
} from "@/lib/equipe-operacoes";
import { precoDoAtendimento } from "@/lib/preco-do-atendimento";
import { SeletorDeMes } from "./seletor-de-mes";

const AVISO_DE_ESTIMATIVA =
  "Estimativa para você se planejar, não é cálculo de folha. Valores oficiais de salário líquido, encargos, férias e 13º vêm do seu contador.";

const SITUACAO_DAS_FERIAS: Record<
  SituacaoDasFerias,
  { texto: string; tom: "boa" | "atencao" | "erro" | "calma" | "espera" }
> = {
  em_aquisicao: { texto: "Ganhando o direito", tom: "espera" },
  a_tirar: { texto: "Pode tirar", tom: "boa" },
  vencendo: { texto: "Vence logo", tom: "atencao" },
  vencida: { texto: "Vencida", tom: "erro" },
  quitada: { texto: "Tiradas", tom: "calma" },
};

function data(dia: string) {
  return dataPuraCurta(deDataPura(dia)!);
}

export async function AbaResumo({
  usuarioId,
  equipe,
  hoje,
  mes,
}: {
  usuarioId: string;
  equipe: ColaboradorDaTela[];
  hoje: string;
  mes: string;
}) {
  const ano = Number(mes.slice(0, 4));
  const { de, ate } = instantesDoMes(mes);
  const clts = equipe.filter((pessoa) => !pessoa.removido && pessoa.vinculo === "clt");

  const [bases, pagamentos, pagamentosDoAno, atendimentos, entradasManuais, ausenciasClt] =
    await Promise.all([
      basesDoMes(prisma, usuarioId, mes),
      pagamentosDoMes(prisma, usuarioId, mes),
      prisma.pagamentoDeColaborador.findMany({
        where: { usuarioId, competencia: { startsWith: `${ano}-` } },
        select: { competencia: true, valorCentavos: true },
      }),
      prisma.agendamento.findMany({
        where: { usuarioId, status: "concluido", inicio: { gte: de, lt: ate } },
        select: { precoCentavos: true, servico: { select: { precoCentavos: true } } },
      }),
      prisma.lancamento.aggregate({
        where: { usuarioId, tipo: "entrada", data: { gte: de, lt: ate } },
        _sum: { valorCentavos: true },
      }),
      clts.length > 0
        ? prisma.ausenciaDoColaborador.findMany({
            where: { usuarioId, colaboradorId: { in: clts.map((p) => p.id) }, tipo: { in: ["falta", "ferias"] } },
            select: { colaboradorId: true, tipo: true, inicio: true, fim: true },
          })
        : Promise.resolve([]),
    ]);

  if (equipe.filter((pessoa) => !pessoa.removido).length === 0) {
    return (
      <Vazio
        titulo="Ninguém na equipe ainda"
        texto="Cadastre quem trabalha com você para ver custos, direitos e desempenho aqui."
        acao={{ rotulo: "Cadastrar alguém", href: "/painel/equipe" }}
      />
    );
  }

  // ---- 5. Gastos com a equipe ----
  const faturamento =
    atendimentos.reduce((soma, item) => soma + precoDoAtendimento(item), 0) +
    (entradasManuais._sum.valorCentavos ?? 0);
  const gastoDoMes = pagamentos.reduce((soma, p) => soma + p.valorCentavos, 0);
  const meses = gastosPorMes(ano, pagamentosDoAno);
  const gastoDoAno = meses.reduce((soma, m) => soma + m.centavos, 0);
  const peso = pesoNoFaturamentoPb(gastoDoMes, faturamento);
  const maiorMes = Math.max(...meses.map((m) => m.centavos), 1);

  // ---- 4. Desempenho ----
  const doMes = equipeDoMes(equipe, mes);
  const desempenho = desempenhoDaEquipe(doMes, bases, pagamentos);
  const maiorFaturado = Math.max(...desempenho.map((p) => p.faturadoCentavos), 1);

  // ---- 1, 2 e 3. CLT: custo, férias, 13º e faltas ----
  const ausenciasPorPessoa = new Map<string, AusenciaParaConta[]>();
  for (const ausencia of ausenciasClt) {
    const lista = ausenciasPorPessoa.get(ausencia.colaboradorId) ?? [];
    lista.push({ tipo: ausencia.tipo, inicio: paraDataPura(ausencia.inicio), fim: paraDataPura(ausencia.fim) });
    ausenciasPorPessoa.set(ausencia.colaboradorId, lista);
  }
  const cltsDoResumo = clts
    .filter((pessoa) => pessoa.fim === null || pessoa.fim >= hoje)
    .map((pessoa) => {
      const ausencias = ausenciasPorPessoa.get(pessoa.id) ?? [];
      const ferias = periodosDeFerias({ inicio: pessoa.inicio, fim: pessoa.fim, hoje, ausencias });
      const emAquisicao = ferias.find((p) => p.situacao === "em_aquisicao");
      return {
        pessoa,
        custo: custoDoClt(pessoa.salarioCentavos),
        decimo: decimoTerceiro(pessoa.salarioCentavos, pessoa.inicio, pessoa.fim, ano),
        ferias,
        faltasMes: faltasNoMes(ausencias, mes),
        faltasAno: faltasNoAno(ausencias, ano),
        faltasNoPeriodo: emAquisicao?.faltas ?? 0,
      };
    });
  const custoTotalClt = cltsDoResumo.reduce((soma, item) => soma + item.custo.totalNoSimplesCentavos, 0);
  const calendario = calendarioDeObrigacoes(
    hoje,
    cltsDoResumo.map(({ pessoa, ferias }) => ({
      nome: pessoa.nome,
      salarioCentavos: pessoa.salarioCentavos,
      inicio: pessoa.inicio,
      fim: pessoa.fim,
      ferias,
    })),
  );
  const ativasHoje = equipe.filter((p) => !p.removido && estaAtivo(p, hoje)).length;

  return (
    <div className="space-y-7">
      <SeletorDeMes aba="resumo" mes={mes} hoje={hoje} />

      {/* 5. Gastos com a equipe */}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
        <Indicador rotulo="Pago à equipe" valor={emReais(gastoDoMes)} detalhe={competenciaPorExtenso(mes)} tom="destaque" />
        <Indicador
          rotulo="Peso no faturamento"
          valor={peso === null ? "—" : formatarPercentual(peso)}
          detalhe={`de ${emReais(faturamento)} que entraram`}
          tom={peso !== null && peso > 5000 ? "atencao" : "neutro"}
          atraso={60}
        />
        <Indicador rotulo={`Pago em ${ano}`} valor={emReais(gastoDoAno)} detalhe="soma do ano" atraso={120} />
        <Indicador
          rotulo="Equipe ativa"
          valor={String(ativasHoje)}
          detalhe={`${cltsDoResumo.length} com carteira`}
          atraso={180}
        />
      </section>

      <Secao titulo={`Gastos com a equipe em ${ano}`} explicacao="O total pago a cada mês, pelo mês de referência do trabalho.">
        <Cartao>
          <div className="flex h-36 items-end gap-1.5" role="img" aria-label={`Gastos com a equipe mês a mês em ${ano}`}>
            {meses.map((item) => (
              <div key={item.mes} className="flex flex-1 flex-col items-center gap-1">
                <div
                  className={`w-full rounded-t-md ${item.mes === mes ? "bg-terracota" : "bg-areia-escura"}`}
                  style={{ height: `${Math.max(2, Math.round((item.centavos / maiorMes) * 112))}px` }}
                  title={`${item.rotulo}: ${emReais(item.centavos)}`}
                />
                <span className="text-[10px] text-carvao-suave uppercase">{item.rotulo}</span>
              </div>
            ))}
          </div>
        </Cartao>
      </Secao>

      {/* 4. Desempenho por profissional */}
      <Secao
        titulo="Desempenho do mês"
        explicacao="Atendimentos concluídos em que a pessoa aparece em “Quem atende”, na agenda. Ordenado por quem mais faturou."
      >
        {desempenho.length === 0 ? (
          <Vazio titulo="Ninguém da equipe trabalhou neste mês" texto="Escolha outro mês no seletor acima." />
        ) : (
          <ol className="space-y-3">
            {desempenho.map((pessoa, posicao) => (
              <li key={pessoa.id}>
                <Cartao>
                  <div className="flex items-start justify-between gap-3">
                    <p className="min-w-0 font-semibold text-carvao">
                      <span className="mr-2 text-carvao-suave tabular-nums">{posicao + 1}º</span>
                      {pessoa.nome}
                    </p>
                    <p className="shrink-0 font-display text-lg font-semibold tabular-nums text-carvao">
                      {emReais(pessoa.faturadoCentavos)}
                    </p>
                  </div>
                  <div className="mt-2 h-2 rounded-full bg-areia/70">
                    <div
                      className="h-2 rounded-full bg-terracota"
                      style={{ width: `${Math.round((pessoa.faturadoCentavos / maiorFaturado) * 100)}%` }}
                    />
                  </div>
                  <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-4">
                    <div>
                      <dt className="text-carvao-suave">Atendimentos</dt>
                      <dd className="tabular-nums text-carvao">{pessoa.atendimentos}</dd>
                    </div>
                    <div>
                      <dt className="text-carvao-suave">Ticket médio</dt>
                      <dd className="tabular-nums text-carvao">
                        {pessoa.atendimentos > 0 ? emReais(pessoa.ticketMedioCentavos) : "—"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-carvao-suave">Pago a ela</dt>
                      <dd className="tabular-nums text-carvao">{emReais(pessoa.pagoCentavos)}</dd>
                    </div>
                    <div>
                      <dt className="text-carvao-suave">Do que faturou</dt>
                      <dd className="tabular-nums text-carvao">
                        {pessoa.pesoDoPagamentoPb === null ? "—" : formatarPercentual(pessoa.pesoDoPagamentoPb)}
                      </dd>
                    </div>
                  </dl>
                </Cartao>
              </li>
            ))}
          </ol>
        )}
      </Secao>

      {cltsDoResumo.length === 0 ? (
        <Cartao>
          <p className="text-sm leading-relaxed text-carvao-suave">
            Custo real, férias, 13º e faltas aparecem aqui para quem tem carteira assinada (CLT).
            Parceiras, MEI, PJ e autônomas não têm esses direitos, e o Bossa não mostra essas contas
            para elas, para não criar prova de vínculo de emprego.
          </p>
        </Cartao>
      ) : (
        <>
          {/* 2. Calendário de direitos */}
          <Secao titulo="Próximas datas" explicacao="O que vence nos próximos 60 dias para a equipe com carteira assinada.">
            {calendario.length === 0 ? (
              <Vazio titulo="Nada vencendo" texto="Nenhuma data de FGTS, 13º ou férias nos próximos 60 dias." />
            ) : (
              <ul className="space-y-2">
                {calendario.map((item) => (
                  <li key={`${item.dia}-${item.titulo}`}>
                    <Cartao>
                      <div className="flex items-start gap-4">
                        <div className="w-14 shrink-0 text-center">
                          <p className="font-display text-lg font-semibold tabular-nums text-carvao">
                            {data(item.dia).slice(0, 5)}
                          </p>
                        </div>
                        <div className="min-w-0">
                          <p className="font-semibold text-carvao">
                            {item.titulo}{" "}
                            {item.nivel === "atencao" ? <Etiqueta tom="atencao">Atenção</Etiqueta> : null}
                          </p>
                          <p className="mt-0.5 text-sm leading-relaxed text-carvao-suave">{item.texto}</p>
                        </div>
                      </div>
                    </Cartao>
                  </li>
                ))}
              </ul>
            )}
          </Secao>

          {/* 1 e 3. Custo real, férias, 13º e faltas de cada CLT */}
          <Secao
            titulo="Quanto cada pessoa CLT custa de verdade"
            explicacao={`Por mês, no Simples Nacional, com a reserva de férias e 13º. Total: ${emReais(custoTotalClt)} por mês. ${AVISO_DE_ESTIMATIVA}`}
          >
            <ul className="space-y-3">
              {cltsDoResumo.map(({ pessoa, custo, decimo, ferias, faltasMes, faltasAno, faltasNoPeriodo }) => (
                <li key={pessoa.id}>
                  <Cartao>
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-semibold text-carvao">{pessoa.nome}</p>
                        <p className="mt-0.5 text-sm text-carvao-suave">
                          Salário {emReais(custo.salarioCentavos)} · desde {data(pessoa.inicio)}
                        </p>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="text-xs font-semibold tracking-widest text-carvao-suave uppercase">Custo real</p>
                        <p className="font-display text-lg font-semibold tabular-nums text-terracota">
                          {emReais(custo.totalNoSimplesCentavos)}
                        </p>
                      </div>
                    </div>

                    {custo.salarioCentavos === 0 ? (
                      <p className="mt-2 text-sm text-carvao-suave">
                        Informe o salário no cadastro da pessoa para ver o custo.
                      </p>
                    ) : (
                      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
                        <dt className="text-carvao-suave">Salário</dt>
                        <dd className="text-right tabular-nums text-carvao">{emReais(custo.salarioCentavos)}</dd>
                        <dt className="text-carvao-suave">Reserva de férias + 1/3</dt>
                        <dd className="text-right tabular-nums text-carvao">{emReais(custo.feriasCentavos)}</dd>
                        <dt className="text-carvao-suave">Reserva do 13º</dt>
                        <dd className="text-right tabular-nums text-carvao">{emReais(custo.decimoTerceiroCentavos)}</dd>
                        <dt className="text-carvao-suave">FGTS (8%)</dt>
                        <dd className="text-right tabular-nums text-carvao">{emReais(custo.fgtsCentavos)}</dd>
                        <dt className="text-carvao-suave">Fora do Simples, some o INSS da empresa</dt>
                        <dd className="text-right tabular-nums text-carvao-suave">
                          + {emReais(custo.inssForaDoSimplesCentavos)}
                        </dd>
                      </dl>
                    )}

                    <div className="mt-4 grid gap-3 sm:grid-cols-2">
                      <div className="rounded-xl bg-areia/50 px-3 py-2 text-sm">
                        <p className="font-semibold text-carvao">13º de {ano}</p>
                        <p className="mt-0.5 text-carvao-suave">
                          {decimo.avos}/12 · cerca de {emReais(decimo.totalCentavos)}: metade até {data(decimo.primeiraAte)}, o resto até {data(decimo.segundaAte)}.
                        </p>
                      </div>
                      <div className="rounded-xl bg-areia/50 px-3 py-2 text-sm">
                        <p className="font-semibold text-carvao">Faltas</p>
                        <p className="mt-0.5 text-carvao-suave">
                          {faltasMes} no mês · {faltasAno} no ano · {faltasNoPeriodo} no período de férias atual
                          {faltasNoPeriodo > FALTAS_SEM_PERDER_FERIAS
                            ? `: as férias deste período caem para ${diasDeFeriasPorFaltas(faltasNoPeriodo)} dias (CLT, art. 130).`
                            : "."}
                        </p>
                      </div>
                    </div>

                    <FeriasDaPessoa ferias={ferias} />
                  </Cartao>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-xs leading-relaxed text-carvao-suave">
              Só faltas sem justificativa contam para reduzir férias. Atestado, folga e licença não entram.
              Registre faltas e férias na aba Ausências.
            </p>
          </Secao>
        </>
      )}
    </div>
  );
}

function FeriasDaPessoa({ ferias }: { ferias: PeriodoDeFerias[] }) {
  const visiveis = ferias.filter((p) => p.situacao !== "quitada").slice(0, 3);
  if (visiveis.length === 0) return null;
  return (
    <div className="mt-3">
      <p className="text-sm font-semibold text-carvao">Férias</p>
      <ul className="mt-1 space-y-1 text-sm">
        {visiveis.map((periodo) => {
          const situacao = SITUACAO_DAS_FERIAS[periodo.situacao];
          return (
            <li key={periodo.aquisitivoDe} className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-carvao-suave">
                {periodo.situacao === "em_aquisicao"
                  ? `Completa o direito em ${data(periodo.aquisitivoAte)}`
                  : `${periodo.diasRestantes} dias para tirar até ${data(periodo.limite)}`}
              </span>
              <Etiqueta tom={situacao.tom}>{situacao.texto}</Etiqueta>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
