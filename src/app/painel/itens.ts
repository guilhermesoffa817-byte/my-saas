import type { Recurso } from "@/lib/recursos";

/**
 * Os destinos do painel, num lugar só.
 *
 * A barra de baixo cabe cinco itens no celular. O que passar disso vai para a
 * tela "Mais", e é por isso que esta lista existe separada das telas: a barra e
 * o "Mais" leem a mesma fonte, então nenhum destino some sem querer.
 */

export type Destino = {
  href: string;
  rotulo: string;
  /** Uma linha explicando, mostrada só na tela "Mais". */
  explicacao: string;
  icone: string;
  /** O recurso de plano de que a aba depende (ver lib/recursos.ts). Sem ele, aparece sempre. */
  recurso?: Recurso;
  /** Quando true, só aparece para a administração do Bossa. */
  admin?: boolean;
};

/** Os quatro primeiros da barra de baixo. O quinto é sempre "Mais". */
export const PRINCIPAIS: Destino[] = [
  {
    href: "/painel",
    rotulo: "Início",
    explicacao: "O que precisa de você hoje.",
    icone: "casa",
  },
  {
    href: "/painel/agenda",
    rotulo: "Agenda",
    explicacao: "Os horários da semana.",
    icone: "calendario",
  },
  {
    href: "/painel/cobrancas",
    rotulo: "Cobranças",
    explicacao: "O que você tem a receber dos seus clientes.",
    icone: "dinheiro",
  },
  {
    href: "/painel/clientes",
    rotulo: "Clientes",
    explicacao: "A ficha de cada pessoa que você atende.",
    icone: "pessoas",
  },
];

/** O resto, que vive na tela "Mais". */
export const SECUNDARIOS: Destino[] = [
  {
    href: "/painel/atendimentos",
    rotulo: "Gravar atendimento",
    explicacao: "Grave a conversa e a IA anota na ficha. Procure as gravações de cada cliente.",
    icone: "microfone",
    recurso: "gravarAtendimento",
  },
  {
    href: "/painel/servicos",
    rotulo: "Serviços",
    explicacao: "O que você oferece, com preço e duração.",
    icone: "etiqueta",
  },
  {
    href: "/painel/pacotes",
    rotulo: "Pacotes",
    explicacao: "Venda várias sessões de uma vez, como 10 escovas.",
    icone: "pacote",
    recurso: "pacotes",
  },
  {
    href: "/painel/fidelidade",
    rotulo: "Fidelidade",
    explicacao: "Aniversários, clientes sumidos e quem mais falta.",
    icone: "coracao",
  },
  {
    href: "/painel/agendamento-online",
    rotulo: "Agendamento online",
    explicacao: "Seu link para o cliente marcar o horário sozinho.",
    icone: "link",
  },
  {
    href: "/painel/vencimentos",
    rotulo: "Vencimentos",
    explicacao: "Contas a pagar e prazos de contrato.",
    icone: "sino",
    recurso: "vencimentos",
  },
  {
    href: "/painel/documentos",
    rotulo: "Documentos",
    explicacao: "Envie um contrato ou uma conta e o Bossa lê para você.",
    icone: "papel",
    recurso: "documentos",
  },
  {
    href: "/painel/equipe",
    rotulo: "Equipe",
    explicacao: "Quem trabalha com você e o que você paga a cada um.",
    icone: "cracha",
    recurso: "equipe",
  },
  {
    href: "/painel/financas",
    rotulo: "Finanças",
    explicacao: "O que entra, o que sai e o imposto estimado.",
    icone: "grafico",
    recurso: "financas",
  },
  {
    href: "/painel/financas/relatorio",
    rotulo: "Relatório",
    explicacao: "O mês para o contador: planilha, PDF, fechamento e link de acesso.",
    icone: "prancheta",
    recurso: "relatorio",
  },
  {
    href: "/painel/financas/custos",
    rotulo: "Custos",
    explicacao: "Custos fixos e variáveis e quanto faturar para empatar.",
    icone: "balanca",
    recurso: "custos",
  },
  {
    href: "/painel/assistente",
    rotulo: "Assistente",
    explicacao: "Pergunte sobre o seu negócio e receba sugestões com os seus números.",
    icone: "conversa",
    recurso: "assistente",
  },
  {
    href: "/painel/assinatura",
    rotulo: "Assinatura",
    explicacao: "Seu plano e a forma de pagar.",
    icone: "cartao",
  },
  {
    href: "/painel/admin",
    rotulo: "Pagamentos",
    explicacao: "Conferir os Pix recebidos das assinaturas.",
    icone: "chave",
    admin: true,
  },
];

export function destinosVisiveis(
  lista: Destino[],
  { liberados, admin }: { liberados: readonly Recurso[]; admin: boolean },
) {
  return lista.filter((item) => {
    if (item.recurso && !liberados.includes(item.recurso)) return false;
    if (item.admin && !admin) return false;
    return true;
  });
}
