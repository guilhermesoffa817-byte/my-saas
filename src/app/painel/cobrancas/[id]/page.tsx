import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { agoraDoPedido } from "@/lib/agora";
import { exigirLeituraDoRecurso } from "@/lib/guardas";
import { podeUsar } from "@/lib/recursos";
import { pilotoDoMes } from "@/lib/piloto-do-mes";
import { Cartao, Secao, TituloDaTela } from "@/componentes/ui/cartao";
import { Aviso, Etiqueta, ROTULO_DA_COBRANCA, TOM_DA_COBRANCA } from "@/componentes/ui/etiqueta";
import { BotaoConfirmar, BotaoCopiar } from "@/componentes/ui/botao";
import {
  dataEHora,
  dataPuraCurta,
  emReais,
  hojeNoEstudio,
  paraDataLocal,
  paraDataPura,
  telefoneBonito,
} from "@/lib/formato";
import {
  identificadorDoPix,
  lembreteDeHoje,
  montarMensagem,
  prazoPorExtenso,
  situacaoDaCobranca,
  tomDoPrazo,
  type CodigoDoMomento,
  type PreferenciaDeLembrete,
  type Tom,
} from "@/lib/cobranca";
import { montarPix } from "@/lib/pix";
import { linkDoWhatsApp, telefoneParaWhatsApp } from "@/lib/telefone";
import { qrCodeSvg } from "@/lib/qrcode";
import { Mensagem } from "./mensagem";
import { FormularioDePagamento } from "./pagamento";
import { cancelarCobranca } from "../acoes";
import { DESTINO_DA_DEMONSTRACAO } from "@/lib/demonstracao/conta";
import { conferirPixDaCobranca, pixAutomaticoDoMes } from "@/lib/pix-automatico/operacoes";
import { BotaoEnviar } from "@/componentes/ui/botao";
import { gerarPixAutomatico } from "../pix-automatico";

export const metadata = { title: "Cobrança" };
export const dynamic = "force-dynamic";

export default async function PaginaDaCobranca({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ pix?: string }>;
}) {
  const { usuario, demonstracao } = await exigirLeituraDoRecurso("cobrar");
  const { id } = await params;
  const { pix: erroDoPix } = await searchParams;

  // O estúdio da sessão entra na busca. Cobrança de outro estúdio não é
  // "proibida": ela simplesmente não existe para quem perguntou.
  const cobranca = await prisma.cobranca.findFirst({
    where: { id, usuarioId: usuario.id },
    select: {
      id: true,
      valorCentavos: true,
      vencimento: true,
      situacao: true,
      formaDePagamento: true,
      pagaEm: true,
      agendamentoId: true,
      mpPagamentoId: true,
      pixCopiaECola: true,
      pixExpiraEm: true,
      tipo: true,
      descricao: true,
      cliente: { select: { id: true, nome: true, telefone: true, semLembretes: true } },
      agendamento: {
        select: { inicio: true, status: true, servico: { select: { nome: true } } },
      },
      lembretes: { select: { momento: true, enviadoEm: true } },
    },
  });

  if (!cobranca) notFound();

  /*
    Pix que se confirma sozinho: se a cliente pagou e o aviso do Mercado Pago
    ainda não chegou (ou se perdeu), abrir a cobrança já confere e dá baixa.
  */
  if (!demonstracao && cobranca.situacao === "aberta" && cobranca.mpPagamentoId) {
    const conferido = await conferirPixDaCobranca(prisma, cobranca.id, null);
    if (conferido === "paga") redirect(`/painel/cobrancas/${cobranca.id}`);
  }

  const hoje = hojeNoEstudio();
  const situacao = situacaoDaCobranca(cobranca, hoje);
  const aberta = situacao === "aberta" || situacao === "atrasada";

  /* O código Pix, quando o estúdio já cadastrou a chave. */
  const pix =
    usuario.pixChave && usuario.pixCidade
      ? montarPix({
          chave: usuario.pixChave,
          nome: usuario.nomeNegocio,
          cidade: usuario.pixCidade,
          valorCentavos: cobranca.valorCentavos,
          identificador: identificadorDoPix(cobranca.vencimento),
        })
      : null;

  /* O Pix do Mercado Pago, quando existe e ainda vale, toma o lugar do Pix da chave. */
  const pixAutomaticoValendo =
    cobranca.pixCopiaECola && cobranca.pixExpiraEm && cobranca.pixExpiraEm.getTime() > agoraDoPedido().getTime()
      ? cobranca.pixCopiaECola
      : null;
  const temPixAutomatico = podeUsar(usuario, "pixAutomatico");
  const mercadoPagoConectado = Boolean(usuario.mpTokenCifrado);
  const pixDoMes = temPixAutomatico && !pixAutomaticoValendo ? await pixAutomaticoDoMes(prisma, usuario) : null;

  const codigoPix = pixAutomaticoValendo ?? (pix?.certo ? pix.codigo : null);
  const qr = codigoPix ? await qrCodeSvg(codigoPix) : null;

  /* Os três textos, prontos, para a tela só trocar entre eles. */
  const comuns = {
    nomeDoCliente: cobranca.cliente.nome,
    nomeDoEstudio: usuario.nomeNegocio,
    valorCentavos: cobranca.valorCentavos,
    vencimento: cobranca.vencimento,
    hoje,
    codigoPix,
  };
  const textos: Record<Tom, string> = {
    gentil: montarMensagem({ ...comuns, tom: "gentil" }),
    direto: montarMensagem({ ...comuns, tom: "direto" }),
    firme: montarMensagem({ ...comuns, tom: "firme" }),
  };

  const preferencias: PreferenciaDeLembrete = {
    antes: usuario.lembreteAntes,
    no_dia: usuario.lembreteNoDia,
    tres_dias: usuario.lembreteTresDias,
    sete_dias: usuario.lembreteSeteDias,
  };
  const escolha = lembreteDeHoje({
    vencimento: cobranca.vencimento,
    hoje,
    preferencias,
    situacao: cobranca.situacao,
    jaEnviados: cobranca.lembretes.map((item) => item.momento as CodigoDoMomento),
  });

  const piloto = await pilotoDoMes(prisma, usuario);
  const temLembretes = podeUsar(usuario, "lembretes");
  const cabeNoPiloto = piloto.podeLembrar(cobranca.cliente.id);
  const tomSugerido: Tom = escolha?.momento.tomSugerido ?? tomDoPrazo(cobranca.vencimento, hoje);

  const telefone = telefoneParaWhatsApp(cobranca.cliente.telefone);
  const linkBase = telefone.certo ? linkDoWhatsApp(telefone.paraWhatsApp, "") : null;

  return (
    <div className="space-y-6">
      <TituloDaTela
        explicacao={`${cobranca.cliente.nome} · ${telefoneBonito(cobranca.cliente.telefone)}`}
      >
        {emReais(cobranca.valorCentavos)}
      </TituloDaTela>

      <div className="flex flex-wrap items-center gap-3">
        <Etiqueta tom={TOM_DA_COBRANCA[situacao]}>{ROTULO_DA_COBRANCA[situacao]}</Etiqueta>
        <span className="text-sm text-carvao-suave">
          {situacao === "paga"
            ? `Paga em ${cobranca.pagaEm ? dataPuraCurta(cobranca.pagaEm) : "data não registrada"}`
            : `${prazoPorExtenso(cobranca.vencimento, hoje)} · ${dataPuraCurta(cobranca.vencimento)}`}
        </span>
      </div>

      {cobranca.agendamento ? (
        <p className="text-sm text-carvao-suave">
          {cobranca.tipo === "sinal" ? "Sinal do" : "Do"} atendimento de {cobranca.agendamento.servico.nome}, em{" "}
          {dataEHora(cobranca.agendamento.inicio)}.
        </p>
      ) : cobranca.descricao ? (
        <p className="text-sm text-carvao-suave">{cobranca.descricao}.</p>
      ) : null}

      {!telefone.certo && aberta ? <Aviso tom="atencao">{telefone.motivo}</Aviso> : null}

      {usuario.pixChave && pix && !pix.certo ? (
        <Aviso tom="atencao">
          {pix.motivo} Enquanto isso, a mensagem sai sem o código Pix.
        </Aviso>
      ) : null}

      {!usuario.pixChave ? (
        <Aviso tom="calma">
          Você ainda não cadastrou sua chave Pix, então a mensagem sai sem o
          código de pagamento.{" "}
          <Link href="/painel/cobrancas/ajustes" className="font-semibold underline">
            Cadastrar agora
          </Link>
        </Aviso>
      ) : null}

      {erroDoPix ? <Aviso tom="erro">{erroDoPix}</Aviso> : null}

      {aberta && pixAutomaticoValendo ? (
        <Aviso tom="boa">
          Este Pix se confirma sozinho: quando {cobranca.cliente.nome.split(" ")[0]} pagar, a cobrança
          vira paga aqui, sem você conferir o extrato. O dinheiro cai na sua conta do Mercado Pago.
        </Aviso>
      ) : aberta && temPixAutomatico && mercadoPagoConectado && !demonstracao ? (
        <Cartao>
          <form action={gerarPixAutomatico} className="space-y-3">
            <input type="hidden" name="id" value={cobranca.id} />
            <p className="text-sm leading-relaxed text-carvao-suave">
              Gere um Pix que se confirma sozinho: a mensagem e o QR Code passam a usar esse código e,
              quando a cliente pagar, a cobrança vira paga aqui.
              {pixDoMes?.limite ? ` Este mês: ${pixDoMes.usados} de ${pixDoMes.limite} clientes.` : ""}
            </p>
            <BotaoEnviar enviando="Gerando o Pix...">Gerar Pix que se confirma sozinho</BotaoEnviar>
          </form>
        </Cartao>
      ) : aberta && temPixAutomatico && !mercadoPagoConectado ? (
        <Aviso tom="calma">
          Quer que o Pix se confirme sozinho?{" "}
          <Link href="/painel/cobrancas/ajustes#mercado-pago" className="font-semibold underline">
            Conecte o seu Mercado Pago
          </Link>{" "}
          uma vez e pronto.
        </Aviso>
      ) : null}

      {aberta ? (
        <Secao titulo="Mandar a mensagem">
          <Cartao>
            <Mensagem
              textos={textos}
              tomSugerido={tomSugerido}
              linkBase={linkBase}
              cobrancaId={cobranca.id}
              demonstracao={demonstracao}
              podeLembrar={temLembretes && cabeNoPiloto && !cobranca.cliente.semLembretes && escolha !== null}
              avisoDoLembrete={
                cobranca.cliente.semLembretes
                  ? "Esse cliente pediu para não receber lembrete, então o Bossa não vai sugerir outro aviso."
                  : !temLembretes
                    ? "Guardar o histórico de lembretes vem a partir do plano Pro. A mensagem você manda do mesmo jeito."
                    : !cabeNoPiloto
                      ? `Você já lembrou ${piloto.limite} clientes este mês, o limite do Pro. A mensagem você manda do mesmo jeito; o VIP não tem limite.`
                    : "Nenhum lembrete pendente para hoje. O envio não precisa ser registrado."
              }
            />
          </Cartao>
        </Secao>
      ) : null}

      {codigoPix && aberta ? (
        <Secao
          titulo="Pix para pagar na hora"
          explicacao="Para quem vai pagar aí no balcão: é só apontar a câmera."
        >
          <Cartao>
            <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-start">
              <div
                className="w-40 shrink-0 rounded-xl bg-white p-2"
                /* O SVG vem do gerador de QR Code do próprio projeto, não da rede. */
                dangerouslySetInnerHTML={{ __html: qr ?? "" }}
              />
              <div className="min-w-0 flex-1 space-y-3">
                <p className="text-sm text-carvao-suave">
                  Em nome de {usuario.nomeNegocio} · {emReais(cobranca.valorCentavos)}
                </p>
                <p className="font-mono text-xs leading-relaxed break-all text-carvao-suave select-all">
                  {codigoPix}
                </p>
                {/* Na demonstração, copiar o Pix de exemplo leva aos planos. */}
                {demonstracao ? (
                  <Link href={DESTINO_DA_DEMONSTRACAO} className="botao-suave">
                    Copiar código Pix
                  </Link>
                ) : (
                  <BotaoCopiar texto={codigoPix} rotulo="Copiar código Pix" />
                )}
              </div>
            </div>
          </Cartao>
        </Secao>
      ) : null}

      {aberta ? (
        <Secao
          titulo="Recebeu?"
          explicacao={
            cobranca.tipo === "sinal"
              ? "O sinal faz parte do preço do atendimento: ele não entra sozinho nas Finanças. Entra junto com o atendimento concluído, e a cobrança do resto já desconta o sinal. Se o cliente faltar, o sinal vira entrada."
              : cobranca.agendamentoId
              ? "O valor recebido passa a ser o valor desse atendimento nas Finanças, e entra no faturamento pelo atendimento concluído na agenda, para não ser contado duas vezes."
              : "Ao marcar como paga, o valor entra como entrada nas suas finanças."
          }
        >
          <Cartao>
            <FormularioDePagamento
              cobrancaId={cobranca.id}
              hoje={paraDataPura(hoje)}
            />
          </Cartao>

          {cobranca.agendamento && cobranca.agendamento.status !== "concluido" && cobranca.tipo !== "sinal" ? (
            <Aviso tom="atencao">
              O atendimento ainda não está marcado como concluído na agenda, então
              ele não entrou no faturamento do mês. Marque como concluído quando
              atender.
            </Aviso>
          ) : null}
        </Secao>
      ) : null}

      {/*
        Paga, mas o horário segue só marcado: o dinheiro já entrou, e o
        faturamento só conta atendimento concluído. Sem este aviso, o Pix pago
        não aparecia em lugar nenhum das Finanças.
      */}
      {situacao === "paga" &&
      cobranca.tipo !== "sinal" &&
      cobranca.agendamento &&
      cobranca.agendamento.status === "agendado" ? (
        <Aviso tom="atencao">
          O pagamento está registrado, mas o atendimento ainda não foi concluído na agenda. Ele
          entra nas Finanças, com o valor recebido, quando você marcar como concluído.{" "}
          <Link
            href={`/painel/agenda?dia=${paraDataLocal(cobranca.agendamento.inicio)}`}
            className="font-semibold underline"
          >
            Abrir o dia na agenda
          </Link>
        </Aviso>
      ) : null}

      {cobranca.lembretes.length > 0 ? (
        <Secao titulo="Lembretes enviados">
          <ul className="space-y-2 text-sm text-carvao-suave">
            {cobranca.lembretes.map((lembrete) => (
              <li key={lembrete.momento}>
                {dataEHora(lembrete.enviadoEm)}
              </li>
            ))}
          </ul>
        </Secao>
      ) : null}

      <div className="flex flex-wrap gap-3 border-t border-areia-escura/60 pt-5">
        <Link href="/painel/cobrancas" className="botao-suave">
          Voltar para as cobranças
        </Link>
        {aberta ? (
          <form action={cancelarCobranca}>
            <input type="hidden" name="id" value={cobranca.id} />
            <BotaoConfirmar
              pergunta={`Cancelar a cobrança de ${emReais(cobranca.valorCentavos)} de ${cobranca.cliente.nome}?`}
              className="text-rose-700 hover:border-rose-300 hover:text-rose-700"
            >
              Cancelar cobrança
            </BotaoConfirmar>
          </form>
        ) : null}
      </div>
    </div>
  );
}
