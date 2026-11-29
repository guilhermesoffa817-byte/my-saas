"use client";

import { useActionState } from "react";
import { BotaoEnviar } from "@/componentes/ui/botao";
import { Aviso } from "@/componentes/ui/etiqueta";
import { adicionarItem, removerItem, tirarDoPacote, usarPacote } from "./acoes";

export type ItemDaComandaTela = {
  id: string;
  descricao: string;
  quantidade: number;
  valor: string;
};

/**
 * A comanda do horário: o que entrou além do serviço. Fica parada quando o
 * horário já tem cobrança (o servidor explica).
 */
export function ComandaDoHorario({
  agendamentoId,
  itens,
}: {
  agendamentoId: string;
  itens: ItemDaComandaTela[];
}) {
  const [estadoDoAdd, adicionar] = useActionState(adicionarItem, null);
  const [estadoDoRemover, remover] = useActionState(removerItem, null);
  const erro = estadoDoAdd?.erro ?? estadoDoRemover?.erro;

  return (
    <details className="w-full">
      <summary className="botao-suave w-full cursor-pointer list-none">
        Comanda{itens.length > 0 ? ` (${itens.length})` : ""}
      </summary>
      <div className="mt-2 space-y-3 rounded-xl border border-areia-escura bg-areia/40 p-3">
        {itens.length === 0 ? (
          <p className="text-xs text-carvao-suave">Nada na comanda ainda.</p>
        ) : (
          <ul className="space-y-1.5">
            {itens.map((item) => (
              <li key={item.id} className="flex items-center justify-between gap-2 text-sm text-carvao">
                <span className="min-w-0">
                  {item.quantidade}x {item.descricao} · {item.valor}
                </span>
                <form action={remover}>
                  <input type="hidden" name="item" value={item.id} />
                  <BotaoEnviar variante="texto" enviando="...">
                    Tirar
                  </BotaoEnviar>
                </form>
              </li>
            ))}
          </ul>
        )}

        <form action={adicionar} className="space-y-2">
          <input type="hidden" name="id" value={agendamentoId} />
          <input
            name="descricao"
            required
            maxLength={80}
            placeholder="O que foi vendido"
            aria-label="Descrição do item"
            className="campo py-2"
          />
          <div className="flex gap-2">
            <input
              name="quantidade"
              type="number"
              min={1}
              max={99}
              defaultValue={1}
              aria-label="Quantidade"
              className="campo w-20 py-2"
            />
            <input
              name="valor"
              required
              inputMode="decimal"
              placeholder="Valor, ex.: 35,00"
              aria-label="Valor de cada item"
              className="campo min-w-0 flex-1 py-2"
            />
          </div>
          <BotaoEnviar variante="suave" enviando="Adicionando..." className="w-full">
            Adicionar à comanda
          </BotaoEnviar>
        </form>

        {erro ? <Aviso tom="erro">{erro}</Aviso> : null}
      </div>
    </details>
  );
}

/** Usar uma sessão do pacote do cliente neste horário. */
export function UsarPacote({
  agendamentoId,
  pacoteId,
  restantes,
}: {
  agendamentoId: string;
  pacoteId: string;
  restantes: number;
}) {
  const [estado, acao] = useActionState(usarPacote, null);
  return (
    <form action={acao} className="space-y-1">
      <input type="hidden" name="id" value={agendamentoId} />
      <input type="hidden" name="pacote" value={pacoteId} />
      <BotaoEnviar variante="suave" enviando="Usando...">
        Usar pacote ({restantes} {restantes === 1 ? "restante" : "restantes"})
      </BotaoEnviar>
      {estado?.erro ? <Aviso tom="erro">{estado.erro}</Aviso> : null}
    </form>
  );
}

export function TirarDoPacote({ agendamentoId }: { agendamentoId: string }) {
  const [estado, acao] = useActionState(tirarDoPacote, null);
  return (
    <form action={acao} className="space-y-1">
      <input type="hidden" name="id" value={agendamentoId} />
      <BotaoEnviar variante="suave" enviando="Tirando...">
        Tirar do pacote
      </BotaoEnviar>
      {estado?.erro ? <Aviso tom="erro">{estado.erro}</Aviso> : null}
    </form>
  );
}
