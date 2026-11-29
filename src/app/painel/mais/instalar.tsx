"use client";

import { useEffect, useState } from "react";
import { Cartao } from "@/componentes/ui/cartao";

type EventoDeInstalacao = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

/**
 * "Instalar no celular", discreto. No Android e no Chrome, o navegador avisa
 * que dá para instalar e o botão chama a janela dele. No iPhone (Safari) não
 * existe esse aviso: mostramos o caminho com palavras. Já instalado, some.
 */
export function InstalarNoCelular() {
  const [evento, setEvento] = useState<EventoDeInstalacao | null>(null);
  const [noIphone, setNoIphone] = useState(false);

  useEffect(() => {
    const instalado =
      window.matchMedia("(display-mode: standalone)").matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (instalado) return;

    const agente = navigator.userAgent;
    const ios = /iphone|ipad|ipod/i.test(agente) && !/crios|fxios/i.test(agente);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- só dá para saber no navegador
    setNoIphone(ios);

    const aoOferecer = (e: Event) => {
      e.preventDefault();
      setEvento(e as EventoDeInstalacao);
    };
    const aoInstalar = () => setEvento(null);
    window.addEventListener("beforeinstallprompt", aoOferecer);
    window.addEventListener("appinstalled", aoInstalar);
    return () => {
      window.removeEventListener("beforeinstallprompt", aoOferecer);
      window.removeEventListener("appinstalled", aoInstalar);
    };
  }, []);

  if (!evento && !noIphone) return null;

  return (
    <Cartao>
      <p className="font-display font-semibold text-carvao">Instalar no celular</p>
      {evento ? (
        <>
          <p className="mt-1 text-sm leading-relaxed text-carvao-suave">
            Abra o Bossa direto da tela inicial, como um aplicativo.
          </p>
          <button
            type="button"
            className="botao-suave mt-3"
            onClick={async () => {
              await evento.prompt();
              setEvento(null);
            }}
          >
            Instalar o Bossa
          </button>
        </>
      ) : (
        <p className="mt-1 text-sm leading-relaxed text-carvao-suave">
          Toque em Compartilhar → Adicionar à Tela de Início.
        </p>
      )}
    </Cartao>
  );
}
