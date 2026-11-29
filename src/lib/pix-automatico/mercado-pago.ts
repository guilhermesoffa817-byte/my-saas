/**
 * Conversa com o Mercado Pago, e só isso: nenhuma regra do Bossa mora aqui.
 *
 * Por que o Mercado Pago (e não o Asaas): sem mensalidade, 0,99% por Pix
 * recebido (numa escova de R$ 80, R$ 0,79; o Asaas cobra R$ 1,99 fixo) e muita
 * dona de salão já tem conta lá. O dinheiro cai na conta Mercado Pago DELA:
 * o Bossa nunca toca no dinheiro da cliente.
 *
 * Duas contas diferentes usam este arquivo:
 *  - a da dona do estúdio, ligada pelo botão "Conectar Mercado Pago"
 *    (OAuth, com MP_CLIENT_ID e MP_CLIENT_SECRET do aplicativo do Bossa),
 *    para cobrar as clientes dela;
 *  - a do próprio Bossa (MERCADOPAGO_ACCESS_TOKEN), para receber a assinatura.
 *
 * `buscar` é injetável para os testes não saírem para a internet.
 */

const API = "https://api.mercadopago.com";
const AUTORIZACAO = "https://auth.mercadopago.com/authorization";

export type Buscar = typeof fetch;

export class ErroDoMercadoPago extends Error {
  constructor(
    mensagem: string,
    readonly status?: number,
  ) {
    super(mensagem);
    this.name = "ErroDoMercadoPago";
  }
}

async function chamar<T>(
  buscar: Buscar,
  caminho: string,
  { token, metodo = "GET", corpo, idempotencia }: { token?: string; metodo?: string; corpo?: unknown; idempotencia?: string },
): Promise<T> {
  const cabecalhos: Record<string, string> = { Accept: "application/json" };
  if (token) cabecalhos.Authorization = `Bearer ${token}`;
  if (corpo !== undefined) cabecalhos["Content-Type"] = "application/json";
  if (idempotencia) cabecalhos["X-Idempotency-Key"] = idempotencia;

  let resposta: Response;
  try {
    resposta = await buscar(`${API}${caminho}`, {
      method: metodo,
      headers: cabecalhos,
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
      signal: AbortSignal.timeout(15_000),
      cache: "no-store",
    });
  } catch {
    throw new ErroDoMercadoPago("O Mercado Pago não respondeu. Tente de novo em instantes.");
  }
  const texto = await resposta.text();
  let dados: unknown = null;
  try {
    dados = texto ? JSON.parse(texto) : null;
  } catch {
    // Resposta sem JSON: fica null e cai no erro abaixo se o status não for ok.
  }
  if (!resposta.ok) {
    const recado =
      resposta.status === 401 || resposta.status === 403
        ? "O Mercado Pago recusou o acesso. Conecte a conta de novo."
        : "O Mercado Pago recusou o pedido.";
    throw new ErroDoMercadoPago(recado, resposta.status);
  }
  return dados as T;
}

/* --------------------------------------------------------------- OAuth */

export function oauthConfigurado() {
  return Boolean(process.env.MP_CLIENT_ID && process.env.MP_CLIENT_SECRET);
}

/** O endereço que leva a dona a autorizar o Bossa na conta Mercado Pago dela. */
export function linkDeAutorizacao({ estado, retorno }: { estado: string; retorno: string }) {
  const parametros = new URLSearchParams({
    client_id: process.env.MP_CLIENT_ID ?? "",
    response_type: "code",
    platform_id: "mp",
    state: estado,
    redirect_uri: retorno,
  });
  return `${AUTORIZACAO}?${parametros}`;
}

export type Credenciais = {
  token: string;
  renovacao: string | null;
  expiraEm: Date | null;
};

type RespostaDoToken = { access_token: string; refresh_token?: string; expires_in?: number };

function paraCredenciais(dados: RespostaDoToken, agora: Date): Credenciais {
  return {
    token: dados.access_token,
    renovacao: dados.refresh_token ?? null,
    expiraEm: dados.expires_in ? new Date(agora.getTime() + dados.expires_in * 1000) : null,
  };
}

export async function trocarCodigoPorToken(
  { codigo, retorno }: { codigo: string; retorno: string },
  buscar: Buscar = fetch,
  agora = new Date(),
) {
  const dados = await chamar<RespostaDoToken>(buscar, "/oauth/token", {
    metodo: "POST",
    corpo: {
      client_id: process.env.MP_CLIENT_ID,
      client_secret: process.env.MP_CLIENT_SECRET,
      grant_type: "authorization_code",
      code: codigo,
      redirect_uri: retorno,
    },
  });
  if (!dados?.access_token) throw new ErroDoMercadoPago("O Mercado Pago não devolveu o acesso.");
  return paraCredenciais(dados, agora);
}

export async function renovarToken(renovacao: string, buscar: Buscar = fetch, agora = new Date()) {
  const dados = await chamar<RespostaDoToken>(buscar, "/oauth/token", {
    metodo: "POST",
    corpo: {
      client_id: process.env.MP_CLIENT_ID,
      client_secret: process.env.MP_CLIENT_SECRET,
      grant_type: "refresh_token",
      refresh_token: renovacao,
    },
  });
  if (!dados?.access_token) throw new ErroDoMercadoPago("O Mercado Pago não renovou o acesso.");
  return paraCredenciais(dados, agora);
}

/** Nome da conta, para a tela dizer "Conectado como ...". */
export async function nomeDaConta(token: string, buscar: Buscar = fetch) {
  const dados = await chamar<{ nickname?: string; first_name?: string; email?: string }>(buscar, "/users/me", { token });
  return dados?.first_name || dados?.nickname || dados?.email || "sua conta";
}

/* ----------------------------------------------------------------- Pix */

export type PedidoDePixAutomatico = {
  valorCentavos: number;
  descricao: string;
  /** O id da cobrança (ou do pagamento da assinatura) no Bossa. Volta no aviso. */
  referencia: string;
  /** Para onde o Mercado Pago avisa que o Pix foi pago. */
  avisarEm: string;
  emailDoPagador: string;
  nomeDoPagador?: string;
  expiraEm: Date;
};

export type PixCriado = {
  id: string;
  copiaECola: string;
  expiraEm: Date;
};

type PagamentoNoMp = {
  id: number | string;
  status: string;
  external_reference?: string | null;
  transaction_amount?: number;
  date_approved?: string | null;
  date_of_expiration?: string | null;
  point_of_interaction?: { transaction_data?: { qr_code?: string } };
};

/** Data no formato que o Mercado Pago aceita: 2026-11-30T12:00:00.000-03:00. */
export function dataParaMp(data: Date) {
  const local = new Date(data.getTime() - 3 * 60 * 60 * 1000);
  return `${local.toISOString().slice(0, 23)}-03:00`;
}

export async function criarPix(token: string, pedido: PedidoDePixAutomatico, buscar: Buscar = fetch): Promise<PixCriado> {
  const [primeiro, ...resto] = (pedido.nomeDoPagador ?? "").trim().split(/\s+/);
  const dados = await chamar<PagamentoNoMp>(buscar, "/v1/payments", {
    token,
    metodo: "POST",
    // A mesma cobrança pedida duas vezes não cria dois Pix lá.
    idempotencia: `bossa-${pedido.referencia}-${pedido.valorCentavos}-${pedido.expiraEm.getTime()}`,
    corpo: {
      transaction_amount: pedido.valorCentavos / 100,
      description: pedido.descricao.slice(0, 200),
      payment_method_id: "pix",
      external_reference: pedido.referencia,
      notification_url: pedido.avisarEm,
      date_of_expiration: dataParaMp(pedido.expiraEm),
      payer: {
        email: pedido.emailDoPagador,
        ...(primeiro ? { first_name: primeiro, last_name: resto.join(" ") || primeiro } : {}),
      },
    },
  });
  const copiaECola = dados?.point_of_interaction?.transaction_data?.qr_code;
  if (!dados?.id || !copiaECola) throw new ErroDoMercadoPago("O Mercado Pago não devolveu o código Pix.");
  return {
    id: String(dados.id),
    copiaECola,
    expiraEm: dados.date_of_expiration ? new Date(dados.date_of_expiration) : pedido.expiraEm,
  };
}

export type PagamentoConsultado = {
  id: string;
  aprovado: boolean;
  status: string;
  referencia: string | null;
  valorCentavos: number | null;
  aprovadoEm: Date | null;
};

export async function consultarPagamento(token: string, id: string, buscar: Buscar = fetch): Promise<PagamentoConsultado> {
  if (!/^\d{1,30}$/.test(id)) throw new ErroDoMercadoPago("Pagamento inválido.");
  const dados = await chamar<PagamentoNoMp>(buscar, `/v1/payments/${id}`, { token });
  return {
    id: String(dados.id),
    aprovado: dados.status === "approved",
    status: dados.status,
    referencia: dados.external_reference ?? null,
    valorCentavos: typeof dados.transaction_amount === "number" ? Math.round(dados.transaction_amount * 100) : null,
    aprovadoEm: dados.date_approved ? new Date(dados.date_approved) : null,
  };
}
