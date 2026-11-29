"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { salvarPacote, venderUmPacote } from "./acoes";
import { BotaoEnviar } from "@/componentes/botoes";
import { Aviso } from "@/componentes/avisos";
import { emReais, paraCentavos } from "@/lib/formato";

type Opcao = { id: string; nome: string };

export function FormularioPacote({ servicos }: { servicos: Opcao[] }) {
  const [estado, acao] = useActionState(salvarPacote, null);
  const formulario = useRef<HTMLFormElement>(null);
  const [preco, setPreco] = useState("");
  const [sessoes, setSessoes] = useState("");

  useEffect(() => {
    if (estado?.recado) {
      formulario.current?.reset();
    }
  }, [estado]);

  const centavos = paraCentavos(preco);
  const quantas = Number(sessoes);
  const porSessao =
    centavos !== null && centavos > 0 && Number.isInteger(quantas) && quantas >= 2
      ? Math.round(centavos / quantas)
      : null;

  return (
    <form
      ref={formulario}
      action={acao}
      onReset={() => {
        setPreco("");
        setSessoes("");
      }}
      className="space-y-4"
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="rotulo" htmlFor="pacote-nome">Nome do pacote</label>
          <input id="pacote-nome" name="nome" required className="campo" placeholder="10 escovas" />
        </div>
        <div>
          <label className="rotulo" htmlFor="pacote-servico">Serviço</label>
          <select id="pacote-servico" name="servicoId" required className="campo" defaultValue="">
            <option value="" disabled>Escolha o serviço</option>
            {servicos.map((servico) => (
              <option key={servico.id} value={servico.id}>{servico.nome}</option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div>
          <label className="rotulo" htmlFor="pacote-sessoes">Sessões</label>
          <input
            id="pacote-sessoes"
            name="sessoes"
            type="number"
            min={2}
            max={100}
            required
            className="campo"
            placeholder="10"
            value={sessoes}
            onChange={(evento) => setSessoes(evento.target.value)}
          />
        </div>
        <div>
          <label className="rotulo" htmlFor="pacote-preco">Preço total (R$)</label>
          <input
            id="pacote-preco"
            name="preco"
            required
            inputMode="decimal"
            className="campo"
            placeholder="350,00"
            value={preco}
            onChange={(evento) => setPreco(evento.target.value)}
          />
        </div>
        <div>
          <label className="rotulo" htmlFor="pacote-validade">
            Validade em dias <span className="font-normal">(opcional)</span>
          </label>
          <input
            id="pacote-validade"
            name="validadeDias"
            type="number"
            min={1}
            max={730}
            className="campo"
            placeholder="180"
          />
        </div>
      </div>

      {porSessao !== null ? (
        <p className="text-sm font-semibold text-terracota">{emReais(porSessao)} por sessão</p>
      ) : null}

      {estado?.erro ? <Aviso tom="erro">{estado.erro}</Aviso> : null}
      {estado?.recado ? <Aviso tom="boa">{estado.recado}</Aviso> : null}

      <BotaoEnviar enviando="Salvando...">Criar pacote</BotaoEnviar>
    </form>
  );
}

export function FormularioVenda({ pacotes, clientes }: { pacotes: Opcao[]; clientes: Opcao[] }) {
  const [estado, acao] = useActionState(venderUmPacote, null);

  return (
    <form action={acao} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="rotulo" htmlFor="venda-cliente">Cliente</label>
          <select id="venda-cliente" name="clienteId" required className="campo" defaultValue="">
            <option value="" disabled>Escolha o cliente</option>
            {clientes.map((cliente) => (
              <option key={cliente.id} value={cliente.id}>{cliente.nome}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="rotulo" htmlFor="venda-pacote">Pacote</label>
          <select id="venda-pacote" name="pacoteId" required className="campo" defaultValue="">
            <option value="" disabled>Escolha o pacote</option>
            {pacotes.map((pacote) => (
              <option key={pacote.id} value={pacote.id}>{pacote.nome}</option>
            ))}
          </select>
        </div>
      </div>

      {estado?.erro ? <Aviso tom="erro">{estado.erro}</Aviso> : null}

      <BotaoEnviar enviando="Vendendo...">Vender e gerar a cobrança</BotaoEnviar>
    </form>
  );
}
