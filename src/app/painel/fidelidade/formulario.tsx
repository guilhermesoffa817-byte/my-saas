"use client";

import { useActionState } from "react";
import { salvarLinkDeAvaliacao } from "./acoes";
import { BotaoEnviar } from "@/componentes/botoes";
import { Aviso } from "@/componentes/avisos";

export function FormularioAvaliacao({ link }: { link: string | null }) {
  const [estado, acao] = useActionState(salvarLinkDeAvaliacao, null);

  return (
    <form action={acao} className="space-y-4">
      <div>
        <label className="rotulo" htmlFor="link-avaliacao">Link para pedir avaliação</label>
        <input
          id="link-avaliacao"
          name="link"
          type="url"
          inputMode="url"
          defaultValue={link ?? ""}
          className="campo"
          placeholder="https://g.page/r/..."
        />
      </div>
      {estado?.erro ? <Aviso tom="erro">{estado.erro}</Aviso> : null}
      {estado?.recado ? <Aviso tom="boa">{estado.recado}</Aviso> : null}
      <BotaoEnviar enviando="Salvando...">Salvar link</BotaoEnviar>
    </form>
  );
}
