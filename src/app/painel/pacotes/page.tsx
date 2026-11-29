import { prisma } from "@/lib/prisma";
import { exigirLeituraDoRecurso } from "@/lib/guardas";
import { Cartao, Secao, TituloDaTela } from "@/componentes/ui/cartao";
import { Vazio } from "@/componentes/ui/estados";
import { Etiqueta } from "@/componentes/ui/etiqueta";
import { BotaoEnviar } from "@/componentes/ui/botao";
import { dataPuraCurta, emReais } from "@/lib/formato";
import { pacotesComSaldo } from "@/lib/pacote-operacoes";
import { FormularioPacote, FormularioVenda } from "./formulario";
import { alternarPacote } from "./acoes";

export const metadata = { title: "Pacotes" };
export const dynamic = "force-dynamic";

export default async function PaginaPacotes() {
  const { usuario } = await exigirLeituraDoRecurso("pacotes");

  const [servicos, pacotes, clientes, vendidos] = await Promise.all([
    prisma.servico.findMany({
      where: { usuarioId: usuario.id, ativo: true },
      orderBy: { nome: "asc" },
      select: { id: true, nome: true },
    }),
    prisma.pacoteDeServico.findMany({
      where: { usuarioId: usuario.id },
      orderBy: [{ ativo: "desc" }, { criadoEm: "desc" }],
      select: {
        id: true,
        nome: true,
        sessoes: true,
        precoCentavos: true,
        validadeDias: true,
        ativo: true,
        servico: { select: { nome: true } },
      },
    }),
    prisma.cliente.findMany({
      where: { usuarioId: usuario.id },
      orderBy: { nome: "asc" },
      select: { id: true, nome: true },
    }),
    pacotesComSaldo(prisma, usuario.id),
  ]);

  const nomeDoCliente = new Map(clientes.map((cliente) => [cliente.id, cliente.nome]));
  const aVenda = pacotes.filter((pacote) => pacote.ativo);

  return (
    <div className="space-y-8">
      <TituloDaTela explicacao="Venda várias sessões de uma vez, como 10 escovas. O dinheiro entra na hora e a cliente volta.">
        Pacotes
      </TituloDaTela>

      <Secao titulo="Novo pacote">
        <Cartao>
          {servicos.length === 0 ? (
            <Vazio
              titulo="Cadastre um serviço primeiro"
              texto="O pacote é de um serviço, como escova ou drenagem."
              acao={{ rotulo: "Cadastrar serviço", href: "/painel/servicos" }}
            />
          ) : (
            <FormularioPacote servicos={servicos} />
          )}
        </Cartao>
      </Secao>

      <Secao titulo="Vender para um cliente" explicacao="Depois de vender, você já cai na cobrança para mandar o Pix.">
        <Cartao>
          {aVenda.length === 0 || clientes.length === 0 ? (
            <p className="text-sm text-carvao-suave">
              {aVenda.length === 0
                ? "Crie um pacote acima para poder vender."
                : "Cadastre um cliente para poder vender."}
            </p>
          ) : (
            <FormularioVenda
              pacotes={aVenda.map((pacote) => ({ id: pacote.id, nome: `${pacote.nome} · ${emReais(pacote.precoCentavos)}` }))}
              clientes={clientes}
            />
          )}
        </Cartao>
      </Secao>

      <Secao titulo={`Seus pacotes (${pacotes.length})`}>
        {pacotes.length === 0 ? (
          <Vazio titulo="Nenhum pacote ainda" texto="Crie o primeiro no formulário acima." />
        ) : (
          <ul className="grid gap-4 md:grid-cols-2">
            {pacotes.map((pacote) => (
              <li key={pacote.id}>
                <Cartao className={pacote.ativo ? "" : "opacity-70"}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-display text-lg font-semibold text-carvao">{pacote.nome}</p>
                      <p className="text-sm text-carvao-suave">
                        {pacote.servico.nome} · {pacote.sessoes} sessões · {emReais(pacote.precoCentavos)}
                      </p>
                      <p className="text-sm text-carvao-suave">
                        {emReais(Math.round(pacote.precoCentavos / pacote.sessoes))} por sessão
                        {pacote.validadeDias ? ` · vale ${pacote.validadeDias} dias` : " · sem validade"}
                      </p>
                    </div>
                    <Etiqueta tom={pacote.ativo ? "boa" : "calma"}>{pacote.ativo ? "À venda" : "Guardado"}</Etiqueta>
                  </div>
                  <form action={alternarPacote} className="mt-4">
                    <input type="hidden" name="id" value={pacote.id} />
                    <BotaoEnviar variante="suave">{pacote.ativo ? "Guardar" : "Voltar a vender"}</BotaoEnviar>
                  </form>
                </Cartao>
              </li>
            ))}
          </ul>
        )}
      </Secao>

      <Secao titulo="Pacotes dos clientes" explicacao="Quanto cada cliente já usou do que comprou.">
        {vendidos.length === 0 ? (
          <Vazio titulo="Nenhum pacote vendido" texto="Quando você vender um, ele aparece aqui com o saldo de sessões." />
        ) : (
          <ul className="space-y-3">
            {vendidos.map((item) => (
              <li key={item.id}>
                <Cartao>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-semibold text-carvao">{nomeDoCliente.get(item.clienteId) ?? "Cliente"}</p>
                      <p className="mt-0.5 text-sm text-carvao-suave">
                        {item.nome} · {item.usadas} de {item.sessoes} usadas
                        {item.validoAte ? ` · vale até ${dataPuraCurta(item.validoAte)}` : ""}
                      </p>
                    </div>
                    <div className="flex flex-wrap justify-end gap-1.5">
                      {item.vencido ? <Etiqueta tom="erro">Vencido</Etiqueta> : null}
                      {!item.vencido && item.restantes === 0 ? <Etiqueta tom="calma">Acabou</Etiqueta> : null}
                      <Etiqueta tom={item.pago ? "boa" : "atencao"}>
                        {item.pago ? "Pago" : "Aguardando pagamento"}
                      </Etiqueta>
                    </div>
                  </div>
                </Cartao>
              </li>
            ))}
          </ul>
        )}
      </Secao>
    </div>
  );
}
