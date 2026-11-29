/**
 * Quando mandar o lembrete do horário, e o que ele diz. Tudo puro: sem banco
 * e sem relógio escondido, para o teste conferir cada caso.
 *
 * Dois lembretes por horário:
 *  - "vespera": até 26 horas antes, pedindo para a cliente confirmar;
 *  - "duas_horas": de 2h15 a 30 minutos antes, só lembrando.
 * A rotina roda a cada 15 minutos, então cada janela é pega uma vez.
 * Nada sai de madrugada: só das 8h às 21h em São Paulo.
 */
import { FUSO, hora, primeiroNome } from "@/lib/formato";
import { ENDERECO_DO_SITE } from "@/lib/site";

export type MomentoDoLembrete = "vespera" | "duas_horas";

const MINUTO = 60 * 1000;
const HORA = 60 * MINUTO;

export const JANELAS: Record<MomentoDoLembrete, { ate: number; desde: number }> = {
  vespera: { ate: 26 * HORA, desde: 3 * HORA },
  duas_horas: { ate: 2 * HORA + 15 * MINUTO, desde: 30 * MINUTO },
};

export const HORA_DE_COMECAR = 8;
export const HORA_DE_PARAR = 21;

/** A hora cheia em São Paulo, de 0 a 23. */
export function horaEmSaoPaulo(agora: Date) {
  const texto = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", timeZone: FUSO }).format(agora);
  return Number(texto);
}

export type HorarioParaLembrar = {
  inicio: Date;
  status: string;
  confirmadoEm: Date | null;
  remarcarPedidoEm: Date | null;
  jaEnviados: string[];
};

/** O lembrete que cabe agora para este horário, ou null. */
export function lembreteDevido(horario: HorarioParaLembrar, agora: Date): MomentoDoLembrete | null {
  if (horario.status !== "agendado") return null;
  if (horario.remarcarPedidoEm) return null;
  const hora = horaEmSaoPaulo(agora);
  if (hora < HORA_DE_COMECAR || hora >= HORA_DE_PARAR) return null;

  const falta = horario.inicio.getTime() - agora.getTime();
  const dentro = (momento: MomentoDoLembrete) => falta <= JANELAS[momento].ate && falta > JANELAS[momento].desde;

  if (dentro("duas_horas") && !horario.jaEnviados.includes("duas_horas")) return "duas_horas";
  if (
    dentro("vespera") &&
    !horario.confirmadoEm &&
    !horario.jaEnviados.includes("vespera") &&
    !horario.jaEnviados.includes("duas_horas")
  ) {
    return "vespera";
  }
  return null;
}

export function linkDeConfirmacao(codigo: string) {
  return `${ENDERECO_DO_SITE}/confirmar/${codigo}`;
}

export type DadosDaMensagem = {
  cliente: string;
  negocio: string;
  servico: string;
  inicio: Date;
  codigo: string;
};

/** "segunda-feira, 30 de novembro, às 14:00", no fuso de São Paulo. */
export function quandoPorExtenso(inicio: Date) {
  const dia = new Intl.DateTimeFormat("pt-BR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: FUSO,
  }).format(inicio);
  return `${dia}, às ${hora(inicio)}`;
}

/**
 * Os parâmetros do modelo de mensagem aprovado na Meta, na ordem {{1}}..{{4}}.
 * O texto dos modelos está em docs/lembrete-e-pix-automatico.md.
 */
export function parametrosDoModelo(dados: DadosDaMensagem) {
  return [primeiroNome(dados.cliente), dados.negocio, dados.servico, quandoPorExtenso(dados.inicio)];
}

/**
 * A mesma mensagem, para a dona mandar pelo próprio WhatsApp quando o envio
 * sozinho não está ligado (plano Normal ou sem as chaves da Meta).
 */
export function mensagemManual(dados: DadosDaMensagem) {
  return [
    `Oi, ${primeiroNome(dados.cliente)}! Aqui é do ${dados.negocio}.`,
    `Passando para lembrar do seu horário de ${dados.servico}: ${quandoPorExtenso(dados.inicio)}.`,
    `Confirma pra mim por aqui? ${linkDeConfirmacao(dados.codigo)}`,
  ].join("\n");
}
