/**
 * Regras puras do atendimento gravado (sem banco e sem IA), para a tela, a
 * ação e os testes usarem as mesmas.
 */

/** Os campos de texto do resumo, na ordem da tela. */
export const CAMPOS_DO_RESUMO = [
  "resumo",
  "procedimento",
  "produtos",
  "preferencias",
  "cuidados",
  "proximosPassos",
] as const;

export type CampoDoResumo = (typeof CAMPOS_DO_RESUMO)[number];

export type ResumoDoAtendimento = Record<CampoDoResumo, string> & { retornoEmDias: number | null };

export const ROTULO_DO_CAMPO: Record<CampoDoResumo, string> = {
  resumo: "Resumo",
  procedimento: "Procedimento",
  produtos: "Produtos e técnica",
  preferencias: "Preferências",
  cuidados: "Cuidados (alergias, remédios, gestação)",
  proximosPassos: "Próximos passos",
};

/** Uma conversa de 1 hora dá perto de 60 mil caracteres. Acima disso, corta. */
export const LIMITE_DA_TRANSCRICAO = 80_000;
/** Menos que isso não é conversa: é um "teste, teste". */
export const MINIMO_DA_TRANSCRICAO = 40;
/** Tamanho máximo de cada campo do resumo. */
export const LIMITE_DO_CAMPO = 2_000;
/** Retorno sugerido: até um ano. */
export const MAXIMO_DE_DIAS_DE_RETORNO = 365;

const SEM_DIGITO_ANTES = String.raw`(?<![\d.,/-])`;
const SEM_DIGITO_DEPOIS = String.raw`(?![\d]|[.,/-]\d)`;

/**
 * Tira da conversa o que identifica a cliente e não serve para a ficha: CPF,
 * e-mail e telefone ditos em voz alta. O resto passa: a IA precisa do que foi
 * conversado para resumir.
 */
export function limparTranscricao(texto: string) {
  return texto
    .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, "[e-mail]")
    .replace(new RegExp(`${SEM_DIGITO_ANTES}\\d{3}\\.?\\d{3}\\.?\\d{3}-?\\d{2}${SEM_DIGITO_DEPOIS}`, "g"), "[cpf]")
    .replace(
      new RegExp(
        `${SEM_DIGITO_ANTES}(?:\\+?55[\\s-]?)?(?:\\(\\d{2}\\)|\\d{2})[\\s-]?(?:9[\\s-]?)?\\d{4}[\\s-]?\\d{4}${SEM_DIGITO_DEPOIS}`,
        "g",
      ),
      "[telefone]",
    )
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, LIMITE_DA_TRANSCRICAO);
}

function campo(valor: unknown) {
  return typeof valor === "string" ? valor.trim().slice(0, LIMITE_DO_CAMPO) : "";
}

/** Dias de retorno válidos (inteiro de 1 a 365) ou null. Aceita "45" vindo de formulário. */
export function diasDeRetorno(valor: unknown): number | null {
  const numero = typeof valor === "string" && valor.trim() ? Number(valor) : valor;
  if (typeof numero !== "number" || !Number.isInteger(numero)) return null;
  if (numero < 1 || numero > MAXIMO_DE_DIAS_DE_RETORNO) return null;
  return numero;
}

/**
 * Leva a resposta da IA (ou o formulário) para o formato da ficha. Devolve
 * null quando não há resumo nenhum: sem ele, não há o que salvar.
 */
export function interpretarResumo(bruto: unknown): ResumoDoAtendimento | null {
  if (typeof bruto !== "object" || bruto === null) return null;
  const objeto = bruto as Record<string, unknown>;
  const resumo = Object.fromEntries(CAMPOS_DO_RESUMO.map((c) => [c, campo(objeto[c])])) as Record<
    CampoDoResumo,
    string
  >;
  if (!resumo.resumo) {
    // Sem a frase de resumo, usa o primeiro campo preenchido.
    const primeiro = CAMPOS_DO_RESUMO.find((c) => resumo[c]);
    if (!primeiro) return null;
    resumo.resumo = resumo[primeiro];
  }
  return { ...resumo, retornoEmDias: diasDeRetorno(objeto.retornoEmDias) };
}

/** A linha que vai para as observações da ficha quando há cuidados de saúde. */
export function linhaDeCuidados(cuidados: string, data: string) {
  return `Cuidados (${data}): ${cuidados.trim()}`;
}

/** Junta os cuidados às observações sem repetir a mesma linha. */
export function observacoesComCuidados(observacoes: string | null, linha: string) {
  const atual = (observacoes ?? "").trim();
  if (atual.includes(linha)) return atual;
  return atual ? `${atual}\n${linha}` : linha;
}

/** Agrupa os atendimentos por cliente, mantendo a ordem (do mais recente para o mais antigo). */
export function agruparPorCliente<T extends { clienteId: string }>(lista: T[]) {
  const grupos = new Map<string, T[]>();
  for (const item of lista) grupos.set(item.clienteId, [...(grupos.get(item.clienteId) ?? []), item]);
  return [...grupos.entries()].map(([clienteId, itens]) => ({ clienteId, itens }));
}
