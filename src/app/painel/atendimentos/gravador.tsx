"use client";

import { useActionState, useEffect, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { BotaoEnviar } from "@/componentes/ui/botao";
import { Aviso } from "@/componentes/ui/etiqueta";
import { CAMPOS_DO_RESUMO, ROTULO_DO_CAMPO, type ResumoDoAtendimento } from "@/lib/atendimento-gravado";
import { organizarComIa, salvarAtendimento, type RespostaDoSalvar } from "./acoes";

/*
  A transcrição usa o reconhecimento de voz do próprio navegador (Chrome no
  Android e no computador, Safari no iPhone). O áudio nunca passa pelo Bossa
  e nada de áudio fica guardado: só o texto que a dona confere e salva.
*/

type Reconhecimento = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  onresult: ((evento: EventoDeFala) => void) | null;
  onerror: ((evento: { error: string }) => void) | null;
  onend: (() => void) | null;
};
type EventoDeFala = {
  resultIndex: number;
  results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
};
type ConstrutorDeReconhecimento = new () => Reconhecimento;

function construtorDoNavegador(): ConstrutorDeReconhecimento | null {
  if (typeof window === "undefined") return null;
  const janela = window as unknown as {
    SpeechRecognition?: ConstrutorDeReconhecimento;
    webkitSpeechRecognition?: ConstrutorDeReconhecimento;
  };
  return janela.SpeechRecognition ?? janela.webkitSpeechRecognition ?? null;
}

function nadaParaOuvir() {
  return () => {};
}

const RESUMO_VAZIO: ResumoDoAtendimento = {
  resumo: "",
  procedimento: "",
  produtos: "",
  preferencias: "",
  cuidados: "",
  proximosPassos: "",
  retornoEmDias: null,
};

function relogio(segundos: number) {
  const m = Math.floor(segundos / 60);
  const s = segundos % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function Gravador({
  clientes,
  clienteInicial,
  agendamentoId,
  restantes,
}: {
  clientes: { id: string; nome: string }[];
  clienteInicial?: string;
  agendamentoId?: string;
  /** Resumos com IA que ainda cabem no mês. */
  restantes: number;
}) {
  const [clienteId, setClienteId] = useState(clienteInicial ?? "");
  const [consentiu, setConsentiu] = useState(false);
  // null no servidor (ainda não se sabe o navegador); true ou false no aparelho.
  const suportado = useSyncExternalStore(
    nadaParaOuvir,
    () => construtorDoNavegador() !== null,
    () => null,
  );
  const [gravando, setGravando] = useState(false);
  const [segundos, setSegundos] = useState(0);
  const [transcricao, setTranscricao] = useState("");
  const [parcial, setParcial] = useState("");
  const [erroDoMicrofone, setErroDoMicrofone] = useState<string | null>(null);
  const [resumo, setResumo] = useState<ResumoDoAtendimento | null>(null);
  const [feitoPelaIa, setFeitoPelaIa] = useState(false);
  const [erroDaIa, setErroDaIa] = useState<string | null>(null);
  const [organizando, iniciarOrganizacao] = useTransition();
  const [chave, setChave] = useState(0);
  // Salvou: limpa tudo para o próximo atendimento.
  const [estado, salvar] = useActionState(async (anterior: RespostaDoSalvar, dados: FormData) => {
    const resposta = await salvarAtendimento(anterior, dados);
    if (resposta?.recado) {
      setTranscricao("");
      setParcial("");
      setResumo(null);
      setFeitoPelaIa(false);
      setErroDaIa(null);
      setConsentiu(false);
      setSegundos(0);
      setChave((c) => c + 1);
    }
    return resposta;
  }, null);

  const reconhecimento = useRef<Reconhecimento | null>(null);
  const querGravar = useRef(false);

  useEffect(() => {
    return () => {
      querGravar.current = false;
      reconhecimento.current?.stop();
    };
  }, []);

  useEffect(() => {
    if (!gravando) return;
    const intervalo = setInterval(() => setSegundos((s) => s + 1), 1000);
    return () => clearInterval(intervalo);
  }, [gravando]);

  function comecar() {
    const Construtor = construtorDoNavegador();
    if (!Construtor) return;
    setErroDoMicrofone(null);
    const rec = new Construtor();
    rec.lang = "pt-BR";
    rec.continuous = true;
    rec.interimResults = true;
    rec.onresult = (evento) => {
      let provisorio = "";
      let definitivo = "";
      for (let i = evento.resultIndex; i < evento.results.length; i++) {
        const resultado = evento.results[i];
        if (resultado.isFinal) definitivo += resultado[0].transcript;
        else provisorio += resultado[0].transcript;
      }
      if (definitivo.trim()) {
        setTranscricao((atual) => (atual ? `${atual.trimEnd()} ${definitivo.trim()}` : definitivo.trim()));
      }
      setParcial(provisorio);
    };
    rec.onerror = (evento) => {
      if (evento.error === "not-allowed" || evento.error === "service-not-allowed") {
        querGravar.current = false;
        setErroDoMicrofone(
          "O navegador não deixou usar o microfone. Toque no cadeado ao lado do endereço do site e permita o microfone.",
        );
      } else if (evento.error === "network") {
        setErroDoMicrofone("Sem internet, o celular não consegue transformar a fala em texto. Confira a conexão.");
      }
    };
    // O navegador para sozinho depois de um silêncio: enquanto a dona não
    // apertar "Parar", volta a ouvir.
    rec.onend = () => {
      setParcial("");
      if (querGravar.current) {
        try {
          rec.start();
          return;
        } catch {
          // Se não der para voltar, encerra.
        }
      }
      querGravar.current = false;
      setGravando(false);
    };
    reconhecimento.current = rec;
    querGravar.current = true;
    try {
      rec.start();
      setGravando(true);
    } catch {
      querGravar.current = false;
      setErroDoMicrofone("Não consegui ligar o microfone. Tente de novo.");
    }
  }

  function parar() {
    querGravar.current = false;
    reconhecimento.current?.stop();
    setGravando(false);
  }

  function organizar() {
    setErroDaIa(null);
    if (gravando) parar();
    iniciarOrganizacao(async () => {
      const resposta = await organizarComIa(transcricao, consentiu);
      if ("erro" in resposta) {
        setErroDaIa(resposta.erro);
        return;
      }
      setResumo(resposta.resumo);
      setFeitoPelaIa(true);
      setChave((c) => c + 1);
    });
  }

  const podeComecar = Boolean(clienteId) && consentiu;
  const temConversa = transcricao.trim().length > 0;

  return (
    <div className="space-y-6">
      {estado?.recado ? <Aviso tom="boa">{estado.recado}</Aviso> : null}

      {/* 1. Quem e a autorização */}
      <div className="space-y-4">
        <div>
          <label className="rotulo" htmlFor="gravacao-cliente">
            Cliente atendida
          </label>
          <select
            id="gravacao-cliente"
            className="campo"
            value={clienteId}
            onChange={(e) => setClienteId(e.target.value)}
            disabled={gravando}
          >
            <option value="">Escolha a cliente</option>
            {clientes.map((cliente) => (
              <option key={cliente.id} value={cliente.id}>
                {cliente.nome}
              </option>
            ))}
          </select>
          {clientes.length === 0 ? (
            <p className="mt-1 text-sm text-carvao-suave">Cadastre a cliente em Clientes primeiro.</p>
          ) : null}
        </div>

        <div className="rounded-2xl bg-areia/40 p-4 text-sm leading-relaxed text-carvao-suave">
          <p className="font-medium text-carvao">Antes de gravar, peça a autorização. Pode ler assim:</p>
          <p className="mt-1 italic">
            “Posso gravar a nossa conversa para anotar na sua ficha o que fizemos, os produtos e qualquer
            cuidado com a sua saúde? Fica só aqui no salão, e você pode pedir para apagar quando quiser.”
          </p>
          <label className="mt-3 flex items-start gap-2 text-carvao">
            <input
              type="checkbox"
              className="mt-1"
              checked={consentiu}
              onChange={(e) => setConsentiu(e.target.checked)}
              disabled={gravando}
            />
            <span>A cliente autorizou gravar e guardar esta conversa.</span>
          </label>
        </div>
      </div>

      {/* 2. Gravar */}
      <div className="space-y-3">
        {suportado === false ? (
          <Aviso tom="atencao">
            Este navegador não transforma fala em texto. Abra o Bossa no Chrome (Android ou computador) ou no
            Safari (iPhone). Enquanto isso, você pode escrever ou colar as anotações abaixo.
          </Aviso>
        ) : null}
        {erroDoMicrofone ? <Aviso tom="erro">{erroDoMicrofone}</Aviso> : null}

        <div className="flex flex-wrap items-center gap-3">
          {gravando ? (
            <button type="button" className="botao-perigo" onClick={parar}>
              Parar de gravar
            </button>
          ) : (
            <button type="button" className="botao" onClick={comecar} disabled={!podeComecar || !suportado}>
              {temConversa ? "Continuar gravando" : "Começar a gravar"}
            </button>
          )}
          {gravando ? (
            <span className="flex items-center gap-2 text-sm font-medium text-rose-700" aria-live="polite">
              <span className="inline-block size-2.5 animate-pulse rounded-full bg-rose-600" />
              Gravando {relogio(segundos)}
            </span>
          ) : !podeComecar ? (
            <span className="text-sm text-carvao-suave">Escolha a cliente e marque a autorização para gravar.</span>
          ) : null}
        </div>

        <div>
          <label className="rotulo" htmlFor="gravacao-texto">
            O que foi conversado
          </label>
          <textarea
            id="gravacao-texto"
            className="campo min-h-40"
            value={transcricao + (parcial ? ` ${parcial}` : "")}
            onChange={(e) => {
              setParcial("");
              setTranscricao(e.target.value);
            }}
            readOnly={gravando}
            placeholder="A conversa aparece aqui enquanto você grava. Dá para corrigir ou escrever à mão."
          />
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            className="botao"
            onClick={organizar}
            disabled={!temConversa || !consentiu || !clienteId || organizando || restantes <= 0}
          >
            {organizando ? "A IA está organizando..." : "Organizar com a IA"}
          </button>
          {!resumo ? (
            <button
              type="button"
              className="botao-texto"
              onClick={() => {
                setResumo(RESUMO_VAZIO);
                setFeitoPelaIa(false);
              }}
            >
              Prefiro escrever o resumo
            </button>
          ) : null}
          <span className="text-sm text-carvao-suave">
            {restantes > 0
              ? `${restantes} ${restantes === 1 ? "resumo" : "resumos"} com IA restantes este mês`
              : "Os resumos com IA deste mês acabaram"}
          </span>
        </div>
        {erroDaIa ? <Aviso tom="erro">{erroDaIa}</Aviso> : null}
      </div>

      {/* 3. Conferir e salvar */}
      {resumo ? (
        <form key={chave} action={salvar} className="space-y-4 rounded-2xl border border-areia-escura p-4">
          <p className="text-sm text-carvao-suave">
            {feitoPelaIa
              ? "Confira o que a IA anotou e corrija o que precisar antes de salvar."
              : "Escreva o que importa guardar na ficha."}
          </p>
          <input type="hidden" name="clienteId" value={clienteId} />
          <input type="hidden" name="consentimento" value={consentiu ? "1" : ""} />
          <input type="hidden" name="transcricao" value={transcricao} />
          <input type="hidden" name="feitoPelaIa" value={feitoPelaIa ? "1" : ""} />
          {agendamentoId ? <input type="hidden" name="agendamentoId" value={agendamentoId} /> : null}

          {CAMPOS_DO_RESUMO.map((campo) => (
            <div key={campo}>
              <label className="rotulo" htmlFor={`resumo-${campo}`}>
                {ROTULO_DO_CAMPO[campo]}
              </label>
              <textarea
                id={`resumo-${campo}`}
                name={campo}
                className="campo min-h-16"
                defaultValue={resumo[campo]}
                required={campo === "resumo"}
              />
            </div>
          ))}
          <div>
            <label className="rotulo" htmlFor="resumo-retorno">
              Voltar em quantos dias (opcional)
            </label>
            <input
              id="resumo-retorno"
              name="retornoEmDias"
              type="number"
              min={1}
              max={365}
              inputMode="numeric"
              className="campo max-w-40"
              defaultValue={resumo.retornoEmDias ?? ""}
            />
          </div>
          <label className="flex items-start gap-2 text-sm text-carvao">
            <input type="checkbox" name="copiarCuidados" value="1" defaultChecked className="mt-1" />
            <span>Se houver cuidados (alergia, remédio, gestação), copiar também para as observações da ficha.</span>
          </label>

          {estado?.erro ? <Aviso tom="erro">{estado.erro}</Aviso> : null}
          <BotaoEnviar enviando="Salvando...">Salvar na ficha</BotaoEnviar>
        </form>
      ) : null}
    </div>
  );
}
