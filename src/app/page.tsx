import type { Metadata } from "next";
import Link from "next/link";
import { CenaDoDia } from "@/componentes/cenas";
import { LinksDeContato } from "@/componentes/contato";
import { CabecalhoDoSite, RodapeDoSite } from "@/componentes/site";
import { Icone } from "@/componentes/ui/icones";
import { FAMILIAS, NOME_DA_FAMILIA, economiaDoAnual, planosDaFamilia, type FamiliaDoPlano } from "@/lib/assinatura";
import { canaisDeContato, canaisPorExtenso } from "@/lib/contato";
import { DIAS_PARA_DESISTIR } from "@/lib/leis";
import { emReais } from "@/lib/formato";
import { textosDoPlano } from "@/lib/itens-dos-planos";
import { etiquetaDoPlano, recursoLigado, type Recurso } from "@/lib/recursos";
import {
  DESCRICAO_CURTA,
  ENDERECO_DO_SITE,
  FRASE_DA_MARCA,
  NOME_DO_PRODUTO,
  SEGMENTOS,
} from "@/lib/site";

/**
 * A página de vendas.
 *
 * Quem chega tem poucos segundos para entender o que é isto. Por isso ela é
 * curta: uma promessa concreta, as frases reais do dia a dia ("Isso acontece
 * com você?") com o que o Bossa faz em cada uma, uma comparação honesta com o
 * caderno e com os apps grandes, as funções, como começar, o preço e as
 * dúvidas de sempre.
 *
 * Nenhuma frase aqui promete o que o produto não faz. As listas dos planos vêm
 * de itens-dos-planos.ts, a mesma fonte da tela de assinatura, e um teste
 * confere que elas batem com a liberação de verdade em recursos.ts.
 *
 * O que depende de recurso desligado (a IA sem a chave, por exemplo) e o
 * contato sem canal preenchido somem da página, que é montada no build com as
 * variáveis da publicação.
 */

export const metadata: Metadata = {
  // Só a página inicial aponta para "/": as outras dizem o próprio endereço.
  alternates: { canonical: "/" },
  robots: {
    index: true,
    follow: true,
    googleBot: { index: true, follow: true, "max-image-preview": "large" },
  },
};

/**
 * Pares de problema e solução. Curtos, com a palavra que a dona usaria.
 *
 * `recurso` liga a linha a lib/recursos.ts: a linha some quando o recurso está
 * desligado no servidor e ganha a etiqueta "Pro" ou "VIP" quando só esses
 * planos o liberam, para ninguém assinar o Normal esperando o que ele não tem.
 */
type Problema = { problema: string; solucao: string; recurso?: Recurso };

const PROBLEMAS: Problema[] = [
  {
    problema: "“Oi, tem horário sábado?” E você só vê a mensagem três horas depois.",
    solucao: "Ela marca sozinha pelo seu link, nos horários que você abriu.",
  },
  {
    problema: "Anotou no caderno e no WhatsApp, e marcou duas no mesmo horário.",
    solucao: "A agenda avisa na hora e não deixa o horário bater.",
  },
  {
    problema: "“Te passo o Pix depois.” E nunca passou.",
    solucao: "A cobrança sai pronta no WhatsApp, com o código Pix. O dinheiro cai direto na sua chave.",
    recurso: "cobrar",
  },
  {
    problema: "Você sabe que alguém está devendo, mas não lembra quem.",
    solucao: "Todo dia o Bossa mostra quem cobrar, antes e depois do vencimento, com a mensagem pronta.",
    recurso: "lembretes",
  },
  {
    problema: "A conta de luz venceu e você só lembrou depois.",
    solucao: "As contas a pagar aparecem no Início antes de vencer.",
    recurso: "vencimentos",
  },
  {
    problema: "Uma gaveta de recibo e contrato que ninguém abre.",
    solucao: "Mande a foto: o Bossa lê valores e datas, e você confere.",
    recurso: "documentos",
  },
  {
    problema: "Fim do mês e você não sabe se sobrou dinheiro.",
    solucao: "Entrou, saiu e sobrou numa tela só.",
    recurso: "financas",
  },
];

/**
 * As funções, agrupadas do jeito que a dona pensa no trabalho, não como o menu.
 * `recurso` liga o cartão ao plano que o libera (ver lib/recursos.ts), para a etiqueta.
 */
const funcoes = () => ([
  {
    icone: "calendario",
    titulo: "Agenda e link de agendamento",
    texto: "A semana numa tela e um link para o cliente marcar nos horários que você abrir.",
    recurso: null,
  },
  {
    icone: "dinheiro",
    titulo: "Cobranças e finanças",
    texto: "Cobrança com mensagem e Pix prontos para o WhatsApp, e o que entrou e saiu no mês.",
    recurso: "financas",
  },
  {
    icone: "papel",
    titulo: recursoLigado("documentos") ? "Contas e documentos lidos por IA" : "Contas a pagar",
    texto: recursoLigado("documentos")
      ? "Contas a pagar no lugar certo, e a foto do contrato vira datas e valores para conferir."
      : "Contas e prazos de contrato no lugar certo, avisados no Início antes de vencer.",
    recurso: "vencimentos",
  },
  {
    icone: "grafico",
    titulo: "Custos e relatório para o contador",
    texto: "Custos fixos e variáveis, quanto faturar para empatar e o mês fechado para o contador.",
    recurso: "relatorio",
  },
  {
    icone: "sino",
    titulo: "Cobrança no piloto",
    texto: "Todo dia, a lista de quem cobrar (antes, no dia e depois do vencimento), com mensagem e Pix prontos.",
    recurso: "lembretes",
  },
  {
    icone: "cracha",
    titulo: "Equipe",
    texto: "Quem trabalha com você, quem atende cada horário e pagamentos que já entram como despesa.",
    recurso: "equipe",
  },
  {
    icone: "conversa",
    titulo: "Pergunte do seu jeito",
    precisa: "assistente" as const,
    texto: "Pergunte “em que dia a agenda fica mais vazia?” e receba a resposta com os seus números.",
    recurso: "assistente",
  },
] satisfies { icone: string; titulo: string; texto: string; recurso: Recurso | null; precisa?: Recurso }[]).filter((funcao) => !funcao.precisa || recursoLigado(funcao.precisa));

const PASSOS = [
  {
    titulo: "Veja o sistema por dentro",
    texto: "Sem cadastro: abra um estúdio de exemplo, com todas as funções funcionando. Gostou? Crie a sua conta em um minuto.",
  },
  {
    titulo: "Escolha o plano e pague por Pix",
    texto: "Normal, Pro ou VIP, mensal ou anual. O painel passa a ser seu assim que o Pix é confirmado.",
  },
  {
    titulo: "Cadastre os serviços e mande o link",
    texto: "Preço e duração de cada serviço, e o seu link no WhatsApp e no Instagram.",
  },
];

/** A comparação geral, sem citar marcas. Cada linha: o assunto, o caderno, os apps grandes e o Bossa. */
const COMPARACAO: [string, string, string, string][] = [
  ["O dinheiro da cobrança", "Você cobra de cabeça", "Muitos cobram taxa por pagamento", "Cai direto na sua chave Pix, sem taxa nossa"],
  ["Ver antes de pagar", "Não tem", "Teste com cadastro e cartão", "Abre o sistema inteiro sem cadastro"],
  ["Fidelidade", "Não tem", "Muitos têm plano anual obrigatório", "Nenhuma. Sai quando quiser"],
  ["Instalar", "Não tem", "Aplicativo para baixar", "Abre no navegador do celular"],
  ["Feito para", "Não tem", "Qualquer tipo de empresa", "Quem atende com hora marcada, no Brasil"],
];

type Pergunta = {
  pergunta: string;
  /** Só aparece quando este recurso está ligado no servidor. */
  precisa?: "assistente" | "documentos";
  /** Uma função quando o texto depende do que está ligado no servidor. */
  resposta: string | (() => string);
  /** Termina com o contato, quando há canal preenchido no servidor. */
  contato?: boolean;
  link?: { href: string; rotulo: string };
};

const PERGUNTAS: Pergunta[] = [
  {
    pergunta: "O Bossa substitui o meu contador?",
    resposta:
      "Não. O Bossa organiza os números e prepara o relatório do mês para o contador. O imposto que aparece é só uma estimativa, feita com o percentual que você informa. O imposto devido, as guias e a folha de pagamento continuam com o seu contador.",
  },
  {
    pergunta: "Preciso instalar alguma coisa?",
    resposta: "Não. O Bossa abre no navegador do celular ou do computador, com o seu e-mail e a sua senha.",
  },
  {
    pergunta: "Ele manda mensagem sozinho para os meus clientes?",
    resposta:
      "Não. Ele abre o WhatsApp com a mensagem e o código Pix prontos. Você confere e aperta enviar. O dinheiro vai direto para a sua chave Pix.",
  },
  {
    pergunta: "Posso ver o sistema antes de pagar?",
    resposta:
      "Pode, e sem se cadastrar. Toque em “Conhecer o sistema” e você entra num estúdio de exemplo, com agenda, cobranças, finanças e equipe preenchidos, e navega por tudo. Gostou? Crie a sua conta, escolha um plano e pague por Pix.",
  },
  {
    pergunta: "E se eu me arrepender depois de pagar?",
    resposta: `Você tem ${DIAS_PARA_DESISTIR} dias, contados do pagamento, para desistir e receber o seu dinheiro de volta. É o direito de arrependimento do Código de Defesa do Consumidor (art. 49).`,
    contato: true,
    link: { href: "/termos", rotulo: "Ver os Termos de uso" },
  },
  {
    pergunta: "A inteligência artificial vê os meus clientes?",
    precisa: "assistente",
    // A leitura de documentos precisa também do armazenamento: com só a chave
    // da IA, a resposta não pode citar uma função que não está ligada.
    resposta: () =>
      [
        "No assistente e na classificação de custos, a IA recebe totais e descrições sem dados pessoais, nunca nome, telefone ou CPF dos seus clientes.",
        recursoLigado("documentos") ? "Na leitura de documentos, ela lê o arquivo que você enviar." : null,
        "A leitura e a classificação vêm a partir do Pro, o assistente no VIP, e a IA só entra quando você usa.",
      ]
        .filter(Boolean)
        .join(" "),
    link: { href: "/privacidade", rotulo: "Ver a Política de privacidade" },
  },
  {
    pergunta: "Posso cancelar quando quiser?",
    resposta:
      "Pode. Não tem fidelidade nem multa. Se você não renovar, o acesso pausa e os seus dados ficam guardados para quando voltar.",
  },
  {
    pergunta: "Serve para o meu negócio?",
    resposta: `Serve para quem atende com hora marcada: ${SEGMENTOS.join(", ")} e outros serviços parecidos.`,
  },
];

/**
 * Os dados estruturados que o Google lê para entender que isto é um programa
 * por assinatura, de que ramo e por quanto. É o que permite o resultado da
 * busca aparecer com o preço em vez de só o endereço. Os valores saem dos
 * planos de verdade, para nunca desencontrarem do que a página mostra.
 */
const dadosParaOGoogle = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: NOME_DO_PRODUTO,
  applicationCategory: "BusinessApplication",
  applicationSubCategory: "Sistema de agendamento",
  operatingSystem: "Web",
  url: ENDERECO_DO_SITE,
  description: DESCRICAO_CURTA,
  slogan: FRASE_DA_MARCA,
  inLanguage: "pt-BR",
  audience: {
    "@type": "BusinessAudience",
    audienceType: SEGMENTOS.join(", "),
  },
  offers: FAMILIAS.map((familia) => planosDaFamilia(familia)[0]).map((plano) => ({
    "@type": "Offer",
    name: plano.nome,
    price: (plano.valorCentavos / 100).toFixed(2),
    priceCurrency: "BRL",
    availability: "https://schema.org/InStock",
    url: `${ENDERECO_DO_SITE}/criar-conta`,
  })),
};

/** As mesmas perguntas da tela, no formato que o Google entende. */
function perguntasParaOGoogle() {
  const contato = canaisPorExtenso();
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: perguntasLigadas().map((item) => ({
      "@type": "Question",
      name: item.pergunta,
      acceptedAnswer: {
        "@type": "Answer",
        text: item.contato && contato ? `${item.resposta} Para pedir, fale com a gente ${contato}.` : item.resposta,
      },
    })),
  };
}

const RESUMO_DO_PLANO: Record<FamiliaDoPlano, string> = {
  normal: "Para organizar a agenda, cobrar e ver o dinheiro do mês.",
  pro: "Para quem também cuida de contratos, recibos, contas e quer a lista de quem cobrar todo dia.",
  vip: "Para quem cobra muita gente e trabalha com equipe: a lista de quem cobrar não tem limite.",
};

/** Os preços e a economia do anual saem de lib/assinatura.ts; os itens, de itens-dos-planos.ts. */
const planosDaVitrine = () =>
  FAMILIAS.map((familia) => {
    const [mensal, anual] = planosDaFamilia(familia);
    return {
      familia,
      nome: NOME_DA_FAMILIA[familia],
      resumo: RESUMO_DO_PLANO[familia],
      mensal: mensal.valorCentavos,
      anual: anual.valorCentavos,
      economia: economiaDoAnual(familia),
      itens: textosDoPlano(familia),
      destaque: familia === "pro",
    };
  });

function TituloDaSecao({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <h2
      id={id}
      className="font-display text-2xl leading-tight font-semibold text-balance text-carvao sm:text-3xl"
    >
      {children}
    </h2>
  );
}

/** A marca de "a partir do plano Pro/VIP", igual nos problemas e nas funções. */
function EtiquetaDoPlano({ recurso }: { recurso: Recurso | null | undefined }) {
  const nome = recurso ? etiquetaDoPlano(recurso) : null;
  if (!nome) return null;
  return (
    <span className="ml-2 inline-block rounded-full border border-areia-escura px-2 py-px align-middle text-[11px] font-semibold text-carvao-suave">
      {nome}
    </span>
  );
}

/** As perguntas frequentes, sem as que falam de recurso desligado neste servidor. */
function perguntasLigadas() {
  return PERGUNTAS.filter((item) => !item.precisa || recursoLigado(item.precisa)).map((item) => ({
    ...item,
    resposta: typeof item.resposta === "function" ? item.resposta() : item.resposta,
  }));
}

export default function PaginaInicial() {
  const temContato = canaisDeContato().length > 0;

  return (
    <div className="min-h-screen">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(dadosParaOGoogle) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(perguntasParaOGoogle()) }}
      />

      <CabecalhoDoSite />

      <main>
        {/* 1. A promessa */}
        <section className="mx-auto grid max-w-5xl items-center gap-12 px-4 pt-8 pb-20 sm:px-5 md:grid-cols-[1.15fr_1fr] md:pt-16 md:pb-28">
          <div className="animar-entrada">
            <p className="text-sm font-semibold text-terracota">
              Para quem atende com hora marcada: salão, barbearia, unhas, estética e tatuagem
            </p>
            <h1 className="mt-3 font-display text-[2.15rem] leading-[1.1] font-semibold text-balance text-carvao sm:text-5xl">
              Pare de marcar horário no WhatsApp com a mão ocupada na cliente.
            </h1>
            <p className="mt-5 max-w-lg text-lg leading-relaxed text-carvao-suave">
              A cliente marca sozinha pelo seu link, a agenda não deixa dois horários baterem e a
              cobrança sai pronta com o Pix. Você para de responder “tem horário amanhã?” às 23h e
              para de esquecer quem ficou devendo.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
              {/* <a>, e não <Link>: a rota grava o cookie da visita e não pode ser pré-carregada. */}
              <a href="/demonstracao" className="botao px-8 py-3.5 text-base">
                Conhecer o sistema
              </a>
              <Link href="/criar-conta" className="botao-suave px-6 py-3 text-base">
                Criar minha conta
              </Link>
            </div>
            <p className="mt-3 text-sm text-carvao-suave">
              Sem cadastro: veja tudo funcionando antes de assinar. {DIAS_PARA_DESISTIR} dias para desistir, com o
              seu dinheiro de volta.
            </p>
          </div>

          <div className="animar-entrada" style={{ animationDelay: "120ms" }}>
            <CenaDoDia />
          </div>
        </section>

        {/* 2. Isso acontece com você? */}
        <section
          aria-labelledby="isso-acontece"
          className="border-y border-areia-escura/60 bg-superficie/70"
        >
          <div className="mx-auto max-w-5xl px-4 py-16 sm:px-5 md:py-24">
            <TituloDaSecao id="isso-acontece">Isso acontece com você?</TituloDaSecao>
            <ul className="mt-10 divide-y divide-areia-escura/70 border-y border-areia-escura/70">
              {PROBLEMAS.filter((item) => !item.recurso || recursoLigado(item.recurso)).map((item) => (
                <li
                  key={item.problema}
                  className="grid gap-1 py-5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] sm:gap-8"
                >
                  <p className="font-semibold text-carvao">
                    {item.problema}
                    <EtiquetaDoPlano recurso={item.recurso} />
                  </p>
                  <p className="leading-relaxed text-carvao-suave">{item.solucao}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* 3. Por que o Bossa */}
        <section aria-labelledby="por-que" className="mx-auto max-w-5xl px-4 py-16 sm:px-5 md:py-24">
          <TituloDaSecao id="por-que">Por que o Bossa, e não outro</TituloDaSecao>
          <p className="mt-3 max-w-xl text-carvao-suave">
            A gente fez o Bossa pensando em quem atende sozinha ou com pouca gente, cobra no Pix e
            conversa no WhatsApp.
          </p>
          <div className="mt-8 overflow-x-auto">
            <table className="w-full min-w-[40rem] border-collapse text-left text-sm">
              <caption className="sr-only">Bossa comparado ao caderno com WhatsApp e aos apps grandes de agenda</caption>
              <thead>
                <tr className="border-b border-areia-escura">
                  <td className="py-3 pr-4" />
                  <th scope="col" className="px-4 py-3 font-semibold text-carvao-suave">
                    Caderno e WhatsApp
                  </th>
                  <th scope="col" className="px-4 py-3 font-semibold text-carvao-suave">
                    Apps grandes de agenda
                  </th>
                  <th scope="col" className="px-4 py-3 font-semibold text-terracota">
                    Bossa
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-areia-escura/70">
                {COMPARACAO.map(([assunto, caderno, apps, bossa]) => (
                  <tr key={assunto} className="align-top">
                    <th scope="row" className="py-4 pr-4 font-semibold text-carvao">
                      {assunto}
                    </th>
                    <td className="px-4 py-4 text-carvao-suave">{caderno}</td>
                    <td className="px-4 py-4 text-carvao-suave">{apps}</td>
                    <td className="bg-superficie px-4 py-4 font-semibold text-carvao">{bossa}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-4 text-sm leading-relaxed text-carvao-suave">
            Comparação geral, sem citar marcas. Cada app tem as suas regras: confira antes de assinar.
          </p>
        </section>

        {/* 4. As funções */}
        <section aria-labelledby="funcoes" className="mx-auto max-w-5xl px-4 py-16 sm:px-5 md:py-24">
          <TituloDaSecao id="funcoes">Uma coisa puxa a outra</TituloDaSecao>
          <p className="mt-3 max-w-xl text-carvao-suave">
            Tudo conversa entre si: o horário concluído entra nas finanças, o pagamento da
            equipe vira despesa, a conta paga sai do caixa.
          </p>
          <ul className="mt-10 grid gap-x-10 gap-y-9 sm:grid-cols-2 lg:grid-cols-3">
            {funcoes().map((funcao) => (
              <li key={funcao.titulo} className="flex gap-4">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-areia text-terracota">
                  <Icone nome={funcao.icone} className="h-5 w-5" />
                </span>
                <div>
                  <h3 className="font-display font-semibold text-carvao">
                    {funcao.titulo}
                    <EtiquetaDoPlano recurso={funcao.recurso} />
                  </h3>
                  <p className="mt-1 text-sm leading-relaxed text-carvao-suave">{funcao.texto}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>

        {/* 5. Como começa */}
        <section
          aria-labelledby="como-comeca"
          className="border-y border-areia-escura/60 bg-superficie/70"
        >
          <div className="mx-auto max-w-5xl px-4 py-16 sm:px-5 md:py-24">
            <TituloDaSecao id="como-comeca">Como começa</TituloDaSecao>
            <ol className="mt-10 grid gap-8 md:grid-cols-3">
              {PASSOS.map((passo, posicao) => (
                <li key={passo.titulo} className="flex gap-4 md:block">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-terracota font-display text-sm font-bold text-acento-texto">
                    {posicao + 1}
                  </span>
                  <div className="md:mt-4">
                    <h3 className="font-display font-semibold text-carvao">{passo.titulo}</h3>
                    <p className="mt-1 text-sm leading-relaxed text-carvao-suave">{passo.texto}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* 6. Planos */}
        <section
          id="planos"
          aria-labelledby="titulo-planos"
          className="mx-auto max-w-5xl scroll-mt-8 px-4 py-16 sm:px-5 md:py-24"
        >
          <TituloDaSecao id="titulo-planos">Três planos, sem fidelidade</TituloDaSecao>
          <p className="mt-3 max-w-xl text-carvao-suave">
            Pagamento por Pix. No anual você paga uma vez e economiza no ano.
          </p>

          <div className="mt-10 grid gap-5 md:grid-cols-3">
            {planosDaVitrine().map((plano) => (
              <div
                key={plano.nome}
                className={`cartao flex flex-col ${
                  plano.destaque ? "border-terracota ring-1 ring-terracota/25" : ""
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display text-xl font-semibold text-carvao">{plano.nome}</h3>
                  {plano.destaque ? (
                    <span className="etiqueta bg-terracota text-acento-texto">Recomendado</span>
                  ) : plano.familia === "vip" ? (
                    <span className="etiqueta bg-terracota text-acento-texto">Tudo liberado</span>
                  ) : null}
                </div>
                <p className="mt-1 text-sm text-carvao-suave">{plano.resumo}</p>

                <p className="mt-5 flex items-end gap-2">
                  <span className="font-display text-4xl font-semibold text-carvao tabular-nums">
                    {emReais(plano.mensal)}
                  </span>
                  <span className="pb-1.5 text-sm text-carvao-suave">por mês</span>
                </p>
                <p className="mt-1 text-sm text-carvao-suave">
                  Ou {emReais(plano.anual)} por ano
                  {plano.economia > 0 ? (
                    <>
                      {" "}
                      <strong className="font-semibold text-terracota">
                        (economize {emReais(plano.economia)})
                      </strong>
                    </>
                  ) : null}
                  .
                </p>

                <ul className="mt-6 flex-1 space-y-2.5 text-sm text-carvao">
                  {plano.itens.map((item) => (
                    <li key={item} className="flex gap-2.5">
                      <svg
                        viewBox="0 0 24 24"
                        className="mt-0.5 h-4 w-4 shrink-0 text-terracota"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth={2.2}
                        aria-hidden
                      >
                        <path d="m5 12.5 4.5 4.5L19 7.5" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                      <span className="leading-snug">{item}</span>
                    </li>
                  ))}
                </ul>

                <a
                  href={`/criar-conta?plano=${plano.familia}`}
                  className={`mt-7 w-full ${plano.destaque ? "botao" : "botao-suave"}`}
                >
                  Assinar o {plano.nome}
                </a>
                <a
                  href="/demonstracao"
                  className="mt-3 text-center text-sm font-semibold text-terracota hover:underline"
                >
                  Conhecer o sistema antes
                </a>
              </div>
            ))}
          </div>

          <p className="mt-6 text-sm leading-relaxed text-carvao-suave">
            Veja tudo funcionando antes de assinar. Depois de pagar, você tem {DIAS_PARA_DESISTIR}{" "}
            dias para desistir e receber o seu dinheiro de volta (direito de arrependimento do
            Código de Defesa do Consumidor). Sem fidelidade e sem multa para sair.
          </p>
        </section>

        {/* 7. Dúvidas */}
        <section
          aria-labelledby="duvidas"
          className="border-t border-areia-escura/60 bg-superficie/70"
        >
          <div className="mx-auto max-w-3xl px-4 py-16 sm:px-5 md:py-24">
            <TituloDaSecao id="duvidas">O que mais perguntam pra gente</TituloDaSecao>
            <div className="mt-8 divide-y divide-areia-escura/70 border-y border-areia-escura/70">
              {perguntasLigadas().map((item) => (
                <details key={item.pergunta} className="group py-1">
                  <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-4 py-3 font-semibold text-carvao marker:hidden [&::-webkit-details-marker]:hidden">
                    {item.pergunta}
                    <span
                      aria-hidden
                      className="text-xl leading-none font-normal text-terracota transition group-open:rotate-45 motion-reduce:transition-none"
                    >
                      +
                    </span>
                  </summary>
                  <p className="pb-4 leading-relaxed text-carvao-suave">
                    {item.resposta}
                    {item.contato && temContato ? (
                      <>
                        {" "}
                        Para pedir, fale com a gente: <LinksDeContato className="[&_a]:whitespace-nowrap" />.
                      </>
                    ) : null}
                    {item.link ? (
                      <>
                        {" "}
                        <Link
                          href={item.link.href}
                          className="font-semibold text-terracota underline-offset-4 hover:underline"
                        >
                          {item.link.rotulo}
                        </Link>
                      </>
                    ) : null}
                  </p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* 8. Chamada final */}
        <section className="mx-auto max-w-5xl px-4 py-16 sm:px-5 md:py-20">
          <div className="rounded-xl2 bg-inverso px-6 py-12 text-center sm:px-8 sm:py-14">
            <h2 className="font-display text-3xl font-semibold text-balance text-inverso-texto">
              Abra o estúdio de exemplo e mexa à vontade.
            </h2>
            <p className="mx-auto mt-3 max-w-md text-inverso-texto/80">
              Não precisa de cadastro. Se servir pra você, assina por Pix. Se mudar de ideia em{" "}
              {DIAS_PARA_DESISTIR} dias, devolvemos o seu dinheiro.
            </p>
            <a
              href="/demonstracao"
              className="mt-7 inline-flex min-h-11 items-center rounded-xl bg-inverso-texto px-8 py-3.5 text-base font-semibold text-inverso transition hover:bg-inverso-texto/90 motion-reduce:transition-none"
            >
              Conhecer o sistema
            </a>
          </div>
        </section>
      </main>

      <RodapeDoSite />
    </div>
  );
}
