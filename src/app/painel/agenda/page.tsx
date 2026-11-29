import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { exigirLeitura } from "@/lib/guardas";
import { liberarSinaisVencidos } from "@/lib/sinal";
import { faltasPorCliente, mensagemDeAvaliacao, mensagemDeFalta } from "@/lib/fidelizacao";
import { pacotesComSaldo } from "@/lib/pacote-operacoes";
import { linkDoWhatsApp, telefoneParaWhatsApp } from "@/lib/telefone";
import { ENDERECO_DO_SITE } from "@/lib/site";
import { podeUsar } from "@/lib/recursos";
import { equipeQueAtende } from "@/lib/equipe-operacoes";
import { Aviso, Etiqueta, Vazio } from "@/componentes/avisos";
import { BotaoConfirmar, BotaoEnviar } from "@/componentes/botoes";
import {
  dataPorExtenso,
  deDataLocal,
  diaDaSemana,
  inicioDaSemana,
  emReais,
  hora,
  paraDataLocal,
  paraHorarioLocal,
  somarDias,
  telefoneBonito,
} from "@/lib/formato";
import { AvisoDeMesFechado } from "@/componentes/aviso-mes-fechado";
import { HORARIO_JA_OCUPADO } from "@/lib/agenda-operacoes";
import { precoDoAtendimento } from "@/lib/preco-do-atendimento";
import { ComandaDoHorario, TirarDoPacote, UsarPacote } from "./comanda";
import { FormularioAgendamento, RemarcarHorario, type OpcaoServico } from "./formulario";
import { DockDaSemana, type DiaDaSemana } from "./semana";
import { excluirAgendamento, mudarStatus } from "./acoes";

export const metadata = { title: "Agenda" };
export const dynamic = "force-dynamic";

export default async function PaginaAgenda({
  searchParams,
}: {
  searchParams: Promise<{ dia?: string; aviso?: string }>;
}) {
  const { usuario, demonstracao } = await exigirLeitura();
  const { dia, aviso } = await searchParams;

  const agora = new Date();
  const diaEscolhido = (dia ? deDataLocal(dia) : null) ?? deDataLocal(paraDataLocal(agora))!;
  const diaSeguinte = somarDias(diaEscolhido, 1);
  const chaveDoDia = paraDataLocal(diaEscolhido);
  const segunda = inicioDaSemana(diaEscolhido);
  const fimDaSemana = somarDias(segunda, 7);

  // "Quem atende" só aparece no VIP e quando há alguém na equipe nesse dia.
  const comEquipe = podeUsar(usuario, "equipe");

  // Sinal que não chegou no prazo libera o horário antes de ler a agenda.
  if (!demonstracao) await liberarSinaisVencidos(prisma, usuario.id, agora);
  const comPacotes = podeUsar(usuario, "pacotes");

  const [clientes, servicos, daSemana, equipe, agendaOnline] = await Promise.all([
    prisma.cliente.findMany({
      where: { usuarioId: usuario.id },
      orderBy: { nome: "asc" },
      select: { id: true, nome: true },
    }),
    prisma.servico.findMany({
      where: { usuarioId: usuario.id, ativo: true },
      orderBy: { nome: "asc" },
      select: { id: true, nome: true, precoCentavos: true, duracaoMin: true },
    }),
    prisma.agendamento.findMany({
      where: {
        usuarioId: usuario.id,
        inicio: { gte: segunda, lt: fimDaSemana },
      },
      select: {
        id: true,
        inicio: true,
        status: true,
        observacoes: true,
        servicoId: true,
        clienteId: true,
        precoCentavos: true,
        pacoteDoClienteId: true,
        colaboradorId: true,
        confirmadoEm: true,
        remarcarPedidoEm: true,
        lembretes: { select: { momento: true, situacao: true } },
        cliente: { select: { nome: true, telefone: true } },
        servico: { select: { nome: true, precoCentavos: true, duracaoMin: true } },
        /* Para saber se o horário já foi cobrado e se a cobrança está de pé. */
        cobrancas: { select: { id: true, situacao: true, valorCentavos: true, tipo: true } },
        itensDaComanda: {
          select: { id: true, descricao: true, quantidade: true, valorUnitarioCentavos: true },
          orderBy: { criadoEm: "asc" },
        },
        pacoteDoCliente: { select: { nome: true } },
        colaborador: { select: { id: true, nome: true } },
      },
      orderBy: { inicio: "asc" },
    }),
    comEquipe ? equipeQueAtende(prisma, usuario.id, chaveDoDia) : Promise.resolve([]),
    prisma.agendaOnline.findUnique({
      where: { usuarioId: usuario.id },
      select: { ativa: true, link: true },
    }),
  ]);

  const clientesDoDia = [...new Set(daSemana.map((item) => item.clienteId))];
  const [faltas, pacotes] = await Promise.all([
    faltasPorCliente(prisma, usuario.id, clientesDoDia),
    comPacotes
      ? pacotesComSaldo(prisma, usuario.id, { clienteIds: clientesDoDia }, agora)
      : Promise.resolve([]),
  ]);
  const linkDaAgenda =
    agendaOnline?.ativa ? `${ENDERECO_DO_SITE}/agendar/${agendaOnline.link}` : null;

  const agendamentosDoDia = daSemana.filter(
    (item) => item.inicio >= diaEscolhido && item.inicio < diaSeguinte,
  );

  const dias: DiaDaSemana[] = Array.from({ length: 7 }, (_, posicao) => {
    const data = somarDias(segunda, posicao);
    const chave = paraDataLocal(data);
    return {
      data,
      chave,
      atendimentos: daSemana.filter(
        (item) =>
          paraDataLocal(item.inicio) === chave &&
          item.status !== "cancelado" &&
          item.status !== "faltou",
      ).length,
    };
  });

  const podeAgendar = clientes.length > 0 && servicos.length > 0;
  const sugestao = paraHorarioLocal(
    new Date(diaEscolhido.getTime() + 9 * 60 * 60 * 1000),
  );
  // Cancelado fica na lista (riscado), mas não conta como atendimento nem como previsto.
  const deVerdade = agendamentosDoDia.filter(
    (item) => item.status !== "cancelado" && item.status !== "faltou",
  );
  const cancelados = agendamentosDoDia.filter((item) => item.status === "cancelado").length;
  const faltaram = agendamentosDoDia.filter((item) => item.status === "faltou").length;
  const previsto = deVerdade.reduce((soma, item) => soma + precoDoAtendimento(item), 0);
  const resumoDoDia = [
    deVerdade.length === 0
      ? "Nenhum atendimento nesse dia"
      : `${deVerdade.length} ${deVerdade.length === 1 ? "atendimento" : "atendimentos"} · ${emReais(previsto)} previstos`,
    cancelados === 0 ? null : cancelados === 1 ? "1 cancelado" : `${cancelados} cancelados`,
    faltaram === 0 ? null : faltaram === 1 ? "1 falta" : `${faltaram} faltas`,
  ]
    .filter(Boolean)
    .join(" · ");

  const opcoesDeServico: OpcaoServico[] = servicos.map((servico) => ({
    id: servico.id,
    nome: servico.nome,
    preco: emReais(servico.precoCentavos),
    duracaoMin: servico.duracaoMin,
  }));

  return (
    <div className="space-y-8">
      <section>
        <h1 className="font-display text-2xl font-semibold text-carvao sm:text-3xl">Sua agenda</h1>
        <p className="mt-2 text-carvao-suave">
          Escolha o dia, marque os horários e vá marcando como concluído conforme
          os clientes forem saindo.
        </p>
      </section>

      <AvisoDeMesFechado aviso={aviso} mes={chaveDoDia.slice(0, 7)} />
      {aviso === "horario-ocupado" ? <Aviso tom="erro">{HORARIO_JA_OCUPADO}</Aviso> : null}
      {aviso === "remarcado" ? <Aviso tom="boa">Horário remarcado. Ele já está neste dia.</Aviso> : null}

      <section className="cartao">
        <h2 className="font-display text-xl font-semibold text-carvao">Marcar um horário</h2>

        {podeAgendar ? (
          <div className="mt-5">
            <FormularioAgendamento
              /* Outro dia, outra sugestão de horário: o formulário recomeça. */
              key={chaveDoDia}
              inicioSugerido={sugestao}
              clientes={clientes}
              equipe={equipe}
              servicos={opcoesDeServico}
            />
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            <Aviso tom="atencao">
              Antes de marcar o primeiro horário, precisamos de{" "}
              {clientes.length === 0 ? "pelo menos um cliente" : null}
              {clientes.length === 0 && servicos.length === 0 ? " e " : null}
              {servicos.length === 0 ? "pelo menos um serviço ativo" : null} no cadastro.
            </Aviso>
            <div className="flex flex-wrap gap-2">
              {clientes.length === 0 ? (
                <Link href="/painel/clientes" className="botao-suave">
                  Cadastrar cliente
                </Link>
              ) : null}
              {servicos.length === 0 ? (
                <Link href="/painel/servicos" className="botao-suave">
                  Cadastrar serviço
                </Link>
              ) : null}
            </div>
          </div>
        )}
      </section>

      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-display text-xl font-semibold text-carvao">
              {diaDaSemana(diaEscolhido).replace(/^./, (l) => l.toUpperCase())},{" "}
              {dataPorExtenso(diaEscolhido)}
            </h2>
            <p className="text-sm text-carvao-suave">{resumoDoDia}.</p>
          </div>

          <form className="flex gap-2">
            <input
              type="date"
              name="dia"
              defaultValue={chaveDoDia}
              className="campo py-2"
              aria-label="Escolher outro dia"
            />
            <button type="submit" className="botao-suave">
              Ver
            </button>
          </form>
        </div>

        <DockDaSemana
          dias={dias}
          selecionado={chaveDoDia}
          hoje={paraDataLocal(agora)}
        />

        {agendamentosDoDia.length === 0 ? (
          <Vazio
            titulo="Dia livre por aqui"
            texto="Aproveite para organizar o estúdio, ou marque um horário no formulário acima."
          />
        ) : (
          <ul className="space-y-3">
            {agendamentosDoDia.map((item) => {
              const fim = new Date(
                item.inicio.getTime() + item.servico.duracaoMin * 60 * 1000,
              );
              // Sinal tem o seu próprio aviso; "Cobrar" é só do atendimento.
              const doAtendimento = item.cobrancas.filter((c) => c.tipo !== "sinal");
              const cobrancaAberta = doAtendimento.find((c) => c.situacao === "aberta");
              const cobrancaPaga = doAtendimento.find((c) => c.situacao === "paga");
              const sinalAberto = item.cobrancas.find((c) => c.tipo === "sinal" && c.situacao === "aberta");
              const sinalPago = item.cobrancas.find((c) => c.tipo === "sinal" && c.situacao === "paga");
              const vezesQueFaltou = faltas.get(item.clienteId) ?? 0;
              const pacoteDisponivel =
                comPacotes && !item.pacoteDoClienteId
                  ? pacotes.find(
                      (p) =>
                        p.clienteId === item.clienteId &&
                        p.servicoId === item.servicoId &&
                        p.restantes > 0 &&
                        !p.vencido,
                    )
                  : undefined;
              const zap = telefoneParaWhatsApp(item.cliente.telefone);
              const linkDaFalta =
                item.status === "faltou" && zap.certo
                  ? linkDoWhatsApp(
                      zap.paraWhatsApp,
                      mensagemDeFalta(item.cliente.nome, {
                        nomeNegocio: usuario.nomeNegocio,
                        linkDaAgenda,
                      }),
                    )
                  : null;
              const linkDaAvaliacao =
                item.status === "concluido" && usuario.linkAvaliacaoGoogle && zap.certo
                  ? linkDoWhatsApp(
                      zap.paraWhatsApp,
                      mensagemDeAvaliacao(item.cliente.nome, {
                        nomeNegocio: usuario.nomeNegocio,
                        linkAvaliacao: usuario.linkAvaliacaoGoogle,
                      }),
                    )
                  : null;
              const comComanda = item.status === "agendado" || item.status === "concluido";

              return (
                <li
                  key={item.id}
                  className={`cartao flex flex-wrap items-start justify-between gap-4 ${
                    item.status === "cancelado" || item.status === "faltou" ? "opacity-60" : ""
                  }`}
                >
                  <div className="flex gap-5">
                    <div className="text-center">
                      <p className="font-display text-xl font-semibold text-terracota">
                        {hora(item.inicio)}
                      </p>
                      <p className="text-xs text-carvao-suave">até {hora(fim)}</p>
                    </div>
                    <div>
                      <p className="font-display text-lg font-semibold text-carvao">
                        {item.cliente.nome}
                        {vezesQueFaltou > 0 ? (
                          <span className="ml-2 align-middle font-sans text-xs font-semibold text-rose-700">
                            faltou {vezesQueFaltou}x
                          </span>
                        ) : null}
                      </p>
                      <p className="text-sm text-carvao-suave">
                        {item.servico.nome} · {emReais(precoDoAtendimento(item))} ·{" "}
                        {telefoneBonito(item.cliente.telefone)}
                      </p>
                      {item.colaborador ? (
                        <p className="text-sm text-carvao-suave">
                          Com {item.colaborador.nome}
                        </p>
                      ) : null}
                      {item.observacoes ? (
                        <p className="mt-2 rounded-2xl bg-areia/40 px-3 py-2 text-sm text-carvao-suave">
                          {item.observacoes}
                        </p>
                      ) : null}
                    </div>
                  </div>

                  <div className="flex flex-col items-end gap-3">
                    <Etiqueta
                      tom={
                        item.status === "concluido"
                          ? "boa"
                          : item.status === "cancelado"
                            ? "erro"
                            : item.status === "faltou"
                              ? "atencao"
                              : "calma"
                      }
                    >
                      {item.status === "concluido"
                        ? "Concluído"
                        : item.status === "cancelado"
                          ? "Cancelado"
                          : item.status === "faltou"
                            ? "Faltou"
                            : "Agendado"}
                    </Etiqueta>

                    {item.status === "agendado" && item.remarcarPedidoEm ? (
                      <Etiqueta tom="atencao">Pediu para remarcar</Etiqueta>
                    ) : item.status === "agendado" && item.confirmadoEm ? (
                      <Etiqueta tom="boa">Cliente confirmou</Etiqueta>
                    ) : item.status === "agendado" && item.lembretes.some((l) => l.situacao === "enviado") ? (
                      <span className="text-xs text-carvao-suave">Lembrete enviado no WhatsApp</span>
                    ) : null}
                    {sinalAberto ? (
                      <Link href={`/painel/cobrancas/${sinalAberto.id}`}>
                        <Etiqueta tom="espera">
                          Aguardando sinal {emReais(sinalAberto.valorCentavos)}
                        </Etiqueta>
                      </Link>
                    ) : sinalPago ? (
                      <Etiqueta tom="boa">Sinal pago {emReais(sinalPago.valorCentavos)}</Etiqueta>
                    ) : null}
                    {item.pacoteDoCliente ? (
                      <Etiqueta tom="calma">Pacote {item.pacoteDoCliente.nome}</Etiqueta>
                    ) : null}

                    <div className="flex flex-wrap items-start justify-end gap-2">
                      {/*
                        Lembrete feito à mão, com o link para a cliente confirmar.
                        Some quando ela já respondeu ou o horário passou.
                      */}
                      {item.status === "agendado" &&
                      item.inicio.getTime() > agora.getTime() &&
                      !item.confirmadoEm &&
                      !item.remarcarPedidoEm ? (
                        // <a>, e não <Link>: a rota abre o WhatsApp.
                        <a href={`/painel/agenda/lembrar/${item.id}`} className="botao-suave">
                          Lembrar no WhatsApp
                        </a>
                      ) : null}

                      {/* Concluir só o que está agendado: cancelado volta para agendado antes. */}
                      {item.status === "agendado" ? (
                        <form action={mudarStatus}>
                          <input type="hidden" name="id" value={item.id} />
                          <input type="hidden" name="status" value="concluido" />
                          <BotaoEnviar variante="suave">Concluir</BotaoEnviar>
                        </form>
                      ) : null}

                      {/*
                        "Cobrar" fica enquanto não houver cobrança paga para o
                        horário. Com uma cobrança em aberto, o botão leva até
                        ela em vez de criar outra.
                      */}
                      {item.status === "agendado" ? (
                        <form action={mudarStatus}>
                          <input type="hidden" name="id" value={item.id} />
                          <input type="hidden" name="status" value="faltou" />
                          <BotaoEnviar variante="suave">Faltou</BotaoEnviar>
                        </form>
                      ) : null}

                      {item.status !== "cancelado" && item.status !== "faltou" && !cobrancaPaga ? (
                        <Link
                          href={
                            cobrancaAberta
                              ? `/painel/cobrancas/${cobrancaAberta.id}`
                              : `/painel/cobrancas/nova?agendamento=${item.id}`
                          }
                          className="botao-suave"
                        >
                          {cobrancaAberta ? "Ver cobrança" : "Cobrar"}
                        </Link>
                      ) : null}

                      {cobrancaPaga ? (
                        <Link
                          href={`/painel/cobrancas/${cobrancaPaga.id}`}
                          className="botao-texto"
                        >
                          Cobrança paga
                        </Link>
                      ) : null}

                      {item.status === "agendado" && !cobrancaAberta ? (
                        <form action={mudarStatus}>
                          <input type="hidden" name="id" value={item.id} />
                          <input type="hidden" name="status" value="cancelado" />
                          <BotaoEnviar variante="suave">Cancelar</BotaoEnviar>
                        </form>
                      ) : null}

                      {/*
                        Cancelar um horário que tem cobrança em aberto é uma
                        decisão de dinheiro, não só de agenda. Em vez de
                        escolher por quem usa, o Bossa pergunta.
                      */}
                      {item.status === "agendado" && cobrancaAberta ? (
                        <details className="w-full">
                          <summary className="botao-suave w-full cursor-pointer list-none">
                            Cancelar
                          </summary>
                          <div className="mt-2 space-y-2 rounded-xl border border-areia-escura bg-areia/40 p-3">
                            <p className="text-xs leading-relaxed text-carvao-suave">
                              Esse horário tem uma cobrança em aberto de{" "}
                              {emReais(cobrancaAberta.valorCentavos)}. O que fazer com ela?
                            </p>
                            <form action={mudarStatus}>
                              <input type="hidden" name="id" value={item.id} />
                              <input type="hidden" name="status" value="cancelado" />
                              <input type="hidden" name="cobranca" value="cancelar" />
                              <BotaoEnviar variante="suave" className="w-full">
                                Cancelar o horário e a cobrança
                              </BotaoEnviar>
                            </form>
                            <form action={mudarStatus}>
                              <input type="hidden" name="id" value={item.id} />
                              <input type="hidden" name="status" value="cancelado" />
                              <input type="hidden" name="cobranca" value="manter" />
                              <BotaoEnviar variante="suave" className="w-full">
                                Cancelar só o horário, continuo cobrando
                              </BotaoEnviar>
                            </form>
                          </div>
                        </details>
                      ) : null}

                      {item.status === "agendado" ? (
                        <RemarcarHorario
                          /* Remarcou: a chave muda e a janela volta fechada. */
                          key={`${item.inicio.getTime()}-${item.servicoId}-${item.colaboradorId ?? ""}`}
                          id={item.id}
                          nomeCliente={item.cliente.nome}
                          inicio={paraHorarioLocal(item.inicio)}
                          servicoId={item.servicoId}
                          colaboradorId={item.colaboradorId}
                          servicos={
                            opcoesDeServico.some((opcao) => opcao.id === item.servicoId)
                              ? opcoesDeServico
                              : [
                                  // Serviço guardado depois de marcado: continua na lista deste horário.
                                  {
                                    id: item.servicoId,
                                    nome: item.servico.nome,
                                    preco: emReais(precoDoAtendimento(item)),
                                    duracaoMin: item.servico.duracaoMin,
                                  },
                                  ...opcoesDeServico,
                                ]
                          }
                          equipe={
                            !comEquipe
                              ? []
                              : item.colaborador && !equipe.some((pessoa) => pessoa.id === item.colaborador!.id)
                                ? [...equipe, item.colaborador]
                                : equipe
                          }
                          servicoTravado={item.cobrancas.some((c) => c.situacao !== "cancelada")}
                        />
                      ) : null}

                      {linkDaFalta ? (
                        <a
                          href={linkDaFalta}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="botao-suave"
                        >
                          Mandar mensagem
                        </a>
                      ) : null}

                      {linkDaAvaliacao ? (
                        <a
                          href={linkDaAvaliacao}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="botao-suave"
                        >
                          Pedir avaliação
                        </a>
                      ) : null}

                      {pacoteDisponivel ? (
                        <UsarPacote
                          agendamentoId={item.id}
                          pacoteId={pacoteDisponivel.id}
                          restantes={pacoteDisponivel.restantes}
                        />
                      ) : null}

                      {item.pacoteDoClienteId ? <TirarDoPacote agendamentoId={item.id} /> : null}

                      {comComanda ? (
                        <ComandaDoHorario
                          agendamentoId={item.id}
                          itens={item.itensDaComanda.map((linha) => ({
                            id: linha.id,
                            descricao: linha.descricao,
                            quantidade: linha.quantidade,
                            valor: emReais(linha.valorUnitarioCentavos),
                          }))}
                        />
                      ) : null}

                      {item.status !== "agendado" ? (
                        <form action={mudarStatus}>
                          <input type="hidden" name="id" value={item.id} />
                          <input type="hidden" name="status" value="agendado" />
                          <BotaoEnviar variante="suave">Voltar para agendado</BotaoEnviar>
                        </form>
                      ) : null}

                      <form action={excluirAgendamento}>
                        <input type="hidden" name="id" value={item.id} />
                        <BotaoConfirmar
                          pergunta={`Apagar o horário de ${item.cliente.nome}?`}
                          className="text-rose-700 hover:border-rose-300 hover:text-rose-700"
                        >
                          Apagar
                        </BotaoConfirmar>
                      </form>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
