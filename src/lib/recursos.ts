import {
  NOME_DA_FAMILIA,
  temPlanoAoMenos,
  type AssinaturaParaPlano,
  type FamiliaDoPlano,
} from "@/lib/assinatura";

/**
 * Quem pode usar o quê, num lugar só.
 *
 * Cada recurso diz o plano mais barato que o libera. Os planos se somam: o Pro
 * tem tudo do Normal, e o VIP tem tudo do Pro. Quem decide se a conta tem
 * acesso ao painel é guardas.ts; aqui só se decide até onde ela vai.
 *
 * Mudar um recurso de plano é mudar uma linha aqui. A página de vendas e a tela
 * de assinatura leem esta tabela pelo teste de itens-dos-planos.ts, que quebra
 * se o texto de um plano prometer algo que só um plano maior libera.
 */
export type Recurso =
  | "cobrar"
  | "lembretes"
  | "pixAutomatico"
  | "pixSemLimite"
  | "lembreteDeHorario"
  | "pilotoSemLimite"
  | "vencimentos"
  | "documentos"
  | "financas"
  | "relatorio"
  | "equipe"
  | "custos"
  | "assistente"
  | "sinal"
  | "pacotes"
  | "gravarAtendimento";

const PLANO_MINIMO: Record<Recurso, FamiliaDoPlano> = {
  /** Cobrar pelo WhatsApp com o Pix pronto é de todos: é o que traz dinheiro para o estúdio. */
  cobrar: "normal",
  /** Finanças (entradas, saídas, resumo do mês e imposto estimado): o Normal é agenda + finanças. */
  financas: "normal",
  /** Leitura de contrato e recibo pela IA: é o que o Pro vende. */
  documentos: "pro",
  /** Contas a pagar e prazos de contrato andam junto com a leitura dos papéis. */
  vencimentos: "pro",
  /** Custos operacionais usa classificação por IA e o ponto de equilíbrio. */
  custos: "pro",
  /** Relatório do mês, fechamento e link do contador. */
  relatorio: "pro",
  /** Sinal no Pix para marcar pelo link: o remédio contra falta, e motivo para subir do Normal. */
  sinal: "pro",
  /** Pacotes de sessões (10 escovas, 5 drenagens): dinheiro adiantado e cliente presa. */
  pacotes: "pro",
  /**
   * Gravar o atendimento: a conversa vira texto no navegador (de graça) e a IA
   * organiza o resumo na ficha. Cada resumo custa poucos centavos de IA, por
   * isso começa no Pro, com franquia mensal (ATENDIMENTOS_GRAVADOS_*).
   */
  gravarAtendimento: "pro",
  /**
   * Lembretes de cobrança: o Bossa diz todo dia quem cobrar, com a mensagem e o
   * Pix prontos. É a cobrança no piloto: no Pro, até CLIENTES_NO_PILOTO_DO_PRO
   * clientes por mês; no VIP, sem limite (ver lib/piloto-do-mes.ts). Ainda não
   * manda sozinho: quem aperta enviar no WhatsApp é a dona.
   */
  lembretes: "pro",
  /** A cobrança no piloto sem o limite mensal de clientes do Pro. */
  pilotoSemLimite: "vip",
  /**
   * Pix que se confirma sozinho (Mercado Pago da dona): a cobrança vira paga
   * quando a cliente paga, sem a dona conferir o extrato. No Pro, até
   * CLIENTES_NO_PIX_AUTOMATICO_DO_PRO clientes diferentes por mês; no VIP, sem limite.
   */
  pixAutomatico: "pro",
  /**
   * Lembrete do horário pelo WhatsApp, enviado sozinho na véspera e 2 horas
   * antes, com o link para a cliente confirmar. Cada mensagem custa alguns
   * centavos ao Bossa (Meta), por isso começa no Pro.
   */
  lembreteDeHorario: "pro",
  /** O Pix que se confirma sozinho sem o limite mensal de clientes do Pro. */
  pixSemLimite: "vip",
  /** Equipe é de quem já tem gente trabalhando junto, inclusive "quem atende" na agenda e no link. */
  equipe: "vip",
  /** O assistente lê o financeiro e tem custo por pergunta. */
  assistente: "vip",
};

/** Quantos clientes diferentes o Pro pode cobrar com Pix automático por mês. O VIP não tem limite. */
export const CLIENTES_NO_PIX_AUTOMATICO_DO_PRO = 30;

/** O limite do Pix automático: `null` é sem limite (VIP), 0 é sem acesso. */
export function limiteDoPixAutomatico(usuario: ComAssinatura, agora = new Date()): number | null {
  if (!podeUsar(usuario, "pixAutomatico", agora)) return 0;
  if (podeUsar(usuario, "pixSemLimite", agora)) return null;
  return CLIENTES_NO_PIX_AUTOMATICO_DO_PRO;
}

/**
 * Quantos clientes diferentes o Pro pode lembrar pela cobrança no piloto num
 * mês. O VIP não tem limite. Decidido pelo dono em 29/11/2026.
 */
export const CLIENTES_NO_PILOTO_DO_PRO = 30;

/**
 * O limite da cobrança no piloto: `null` é sem limite (VIP), 0 é sem acesso.
 */
export function limiteDoPiloto(usuario: ComAssinatura, agora = new Date()): number | null {
  if (!podeUsar(usuario, "lembretes", agora)) return 0;
  if (podeUsar(usuario, "pilotoSemLimite", agora)) return null;
  return CLIENTES_NO_PILOTO_DO_PRO;
}

/** Quantas leituras de documento o Pro e o VIP dão por mês. */
export const LEITURAS_POR_MES = 30;

/**
 * Franquia mensal de inteligência artificial, por recurso.
 *
 * [EXEMPLO] Os números abaixo são um ponto de partida, não um
 * cálculo de custo: ajuste depois de ver o uso real na tabela UsoDeIa, que
 * guarda os tokens de cada chamada. Classificação conta 1 por despesa enviada à
 * IA (as regras automáticas não contam); o assistente conta 1 por pergunta.
 */
export const CLASSIFICACOES_POR_MES = 300; // [EXEMPLO]
export const PERGUNTAS_POR_MES = 60; // [EXEMPLO]

/**
 * Resumos de atendimento gravado por mês. Cada um gasta perto de US$ 0,02 de
 * IA numa conversa de 15 minutos. Decisão padrão de 29/11/2026: 30 no Pro e
 * 150 no VIP (o dono pode mudar aqui).
 */
export const ATENDIMENTOS_GRAVADOS_DO_PRO = 30;
export const ATENDIMENTOS_GRAVADOS_DO_VIP = 150;

export type RecursoDeIa = "classificacao" | "assistente" | "leitura" | "atendimento";

type ComAssinatura = { assinatura?: AssinaturaParaPlano | null };

export function limiteDeIa(usuario: ComAssinatura, recurso: RecursoDeIa, agora = new Date()) {
  if (recurso === "atendimento") {
    if (!temPlanoAoMenos(usuario.assinatura, PLANO_MINIMO.gravarAtendimento, agora)) return 0;
    return temPlanoAoMenos(usuario.assinatura, "vip", agora)
      ? ATENDIMENTOS_GRAVADOS_DO_VIP
      : ATENDIMENTOS_GRAVADOS_DO_PRO;
  }
  const dono: Recurso =
    recurso === "classificacao" ? "custos" : recurso === "assistente" ? "assistente" : "documentos";
  if (!temPlanoAoMenos(usuario.assinatura, PLANO_MINIMO[dono], agora)) return 0;
  if (recurso === "classificacao") return CLASSIFICACOES_POR_MES;
  if (recurso === "assistente") return PERGUNTAS_POR_MES;
  return LEITURAS_POR_MES;
}

/** Todos os recursos, na ordem da tabela. Serve para conferir listas que dependem dela. */
export const RECURSOS = Object.keys(PLANO_MINIMO) as Recurso[];

/** O plano mais barato que libera o recurso. A tela de planos e o teste dela leem daqui. */
export function planoMinimo(recurso: Recurso): FamiliaDoPlano {
  return PLANO_MINIMO[recurso];
}

/** Se o recurso precisa de um plano acima do Normal. */
export function precisaDePlanoMaior(recurso: Recurso) {
  return PLANO_MINIMO[recurso] !== "normal";
}

/** "Pro" ou "VIP": a etiqueta que aparece ao lado do recurso. Null quando o Normal já libera. */
export function etiquetaDoPlano(recurso: Recurso) {
  return precisaDePlanoMaior(recurso) ? NOME_DA_FAMILIA[PLANO_MINIMO[recurso]] : null;
}

/** O endereço da tela de planos já abrindo no plano que libera o recurso. */
export function linkDoPlanoQueLibera(recurso: Recurso) {
  return `/painel/assinatura?plano=${PLANO_MINIMO[recurso]}`;
}

/**
 * Se o recurso está ligado neste servidor.
 *
 * A leitura de documentos e o assistente dependem de serviços pagos por uso (a
 * IA da Anthropic) e de chaves que só existem no ambiente da hospedagem. Sem
 * elas, o recurso some do menu, da página de vendas e da tela de planos, para o
 * Bossa nunca vender o que não está funcionando. Quando a chave entra, ele
 * aparece sozinho no próximo deploy (a página de vendas é montada no build).
 */
export function recursoLigado(recurso: Recurso) {
  const temIa = Boolean(process.env.ANTHROPIC_API_KEY);
  if (recurso === "assistente" || recurso === "gravarAtendimento") return temIa;
  if (recurso === "pixAutomatico" || recurso === "pixSemLimite") {
    // Cada dona conecta a própria conta; sem o aplicativo do Bossa no
    // Mercado Pago (MP_CLIENT_ID e MP_CLIENT_SECRET), não há como conectar.
    return Boolean(process.env.MP_CLIENT_ID && process.env.MP_CLIENT_SECRET);
  }
  if (recurso === "lembreteDeHorario") {
    // O número do WhatsApp do Bossa na Meta (Cloud API).
    return Boolean(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_NUMERO_ID);
  }
  if (recurso === "documentos") {
    return temIa && Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
  }
  return true;
}

/** Os recursos ligados neste servidor, para a demonstração mostrar só o que existe de verdade. */
export function recursosLigados(): Recurso[] {
  return RECURSOS.filter(recursoLigado);
}

export function podeUsar(usuario: ComAssinatura, recurso: Recurso, agora = new Date()) {
  if (!recursoLigado(recurso)) return false;
  if (PLANO_MINIMO[recurso] === "normal") return true;
  return temPlanoAoMenos(usuario.assinatura, PLANO_MINIMO[recurso], agora);
}

/** Os recursos que a conta pode usar agora. A navegação mostra só as abas destes. */
export function recursosLiberados(usuario: ComAssinatura, agora = new Date()): Recurso[] {
  return RECURSOS.filter((recurso) => podeUsar(usuario, recurso, agora));
}
