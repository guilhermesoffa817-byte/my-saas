import { prisma } from "@/lib/prisma";
import { exigirLeituraDoRecurso } from "@/lib/guardas";
import { limiteDeIa } from "@/lib/recursos";
import { cotaDeIa } from "@/lib/ia/franquia";
import { Cartao, Secao, TituloDaTela } from "@/componentes/ui/cartao";
import { Vazio } from "@/componentes/ui/estados";
import { Etiqueta } from "@/componentes/ui/etiqueta";
import { BotaoConfirmar } from "@/componentes/ui/botao";
import { dataEHora } from "@/lib/formato";
import { buscarAtendimentos } from "@/lib/atendimento-operacoes";
import { CAMPOS_DO_RESUMO, ROTULO_DO_CAMPO, agruparPorCliente } from "@/lib/atendimento-gravado";
import { Gravador } from "./gravador";
import { apagarAtendimento } from "./acoes";

export const metadata = { title: "Gravar atendimento" };
export const dynamic = "force-dynamic";

export default async function PaginaAtendimentos({
  searchParams,
}: {
  searchParams: Promise<{ busca?: string; cliente?: string; agendamento?: string }>;
}) {
  const { usuario, demonstracao } = await exigirLeituraDoRecurso("gravarAtendimento");
  const { busca = "", cliente: clienteDaUrl, agendamento } = await searchParams;
  const termo = busca.trim();

  const [clientes, atendimentos, cota] = await Promise.all([
    prisma.cliente.findMany({
      where: { usuarioId: usuario.id },
      orderBy: { nome: "asc" },
      select: { id: true, nome: true },
    }),
    buscarAtendimentos(prisma, usuario.id, { termo }),
    cotaDeIa(prisma, usuario.id, "atendimento", limiteDeIa(usuario, "atendimento")),
  ]);
  const clienteInicial = clientes.some((c: { id: string }) => c.id === clienteDaUrl) ? clienteDaUrl : undefined;
  const grupos = agruparPorCliente(atendimentos);

  return (
    <div className="space-y-8">
      <TituloDaTela explicacao="Grave a conversa com a cliente e a IA anota na ficha o procedimento, os produtos, as preferências, os cuidados e quando ela deve voltar. Depois é só procurar aqui.">
        Gravar atendimento
      </TituloDaTela>

      <Cartao>
        <h2 className="mb-4 font-display text-xl font-semibold text-carvao">Novo atendimento</h2>
        <Gravador
          clientes={clientes}
          clienteInicial={clienteInicial}
          agendamentoId={agendamento}
          restantes={demonstracao ? 0 : cota.restantes}
        />
        <p className="mt-5 text-xs leading-relaxed text-carvao-suave">
          O áudio não é guardado: o celular transforma a fala em texto na hora, e só o texto que você
          salvar fica na ficha. Para o resumo, o texto passa pela IA, sem o nome da cliente. Dados de
          saúde (alergias, remédios) são sensíveis pela LGPD: grave só com a autorização da cliente e
          apague quando ela pedir.
        </p>
      </Cartao>

      <Secao
        titulo="Gravações de cada cliente"
        explicacao="Procure pelo nome da cliente ou por qualquer coisa dita no atendimento, como “alergia”, “henna” ou “cor 7.1”."
      >
        <form className="flex gap-2">
          <input
            name="busca"
            defaultValue={termo}
            className="campo py-2"
            placeholder="Procurar cliente ou palavra"
            aria-label="Procurar nas gravações"
          />
          <button type="submit" className="botao-suave">
            Procurar
          </button>
        </form>

        {grupos.length === 0 ? (
          <Vazio
            titulo={termo ? "Nada encontrado" : "Nenhum atendimento gravado ainda"}
            texto={
              termo
                ? "Tente outra palavra ou só uma parte do nome."
                : "Quando você salvar o primeiro atendimento, ele aparece aqui, separado por cliente."
            }
          />
        ) : (
          <ul className="space-y-4">
            {grupos.map(({ clienteId, itens }) => (
              <li key={clienteId}>
                <Cartao>
                  <details open={grupos.length <= 3 || Boolean(termo)}>
                    <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2">
                      <span className="font-display text-lg font-semibold text-carvao">
                        {itens[0].cliente.nome}
                      </span>
                      <Etiqueta>
                        {itens.length} {itens.length === 1 ? "atendimento" : "atendimentos"}
                      </Etiqueta>
                    </summary>
                    <ol className="mt-4 space-y-4">
                      {itens.map((item) => (
                        <li key={item.id} className="rounded-2xl bg-areia/30 p-4">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-sm font-medium text-carvao">{dataEHora(item.criadoEm)}</p>
                            {item.cuidados ? <Etiqueta tom="atencao">Tem cuidados</Etiqueta> : null}
                          </div>
                          <dl className="mt-2 space-y-1.5 text-sm leading-relaxed text-carvao-suave">
                            {CAMPOS_DO_RESUMO.map((campo) =>
                              item[campo] ? (
                                <div key={campo}>
                                  <dt className="inline font-medium text-carvao">{ROTULO_DO_CAMPO[campo]}: </dt>
                                  <dd className="inline whitespace-pre-line">{item[campo]}</dd>
                                </div>
                              ) : null,
                            )}
                            {item.retornoEmDias ? (
                              <div>
                                <dt className="inline font-medium text-carvao">Voltar em: </dt>
                                <dd className="inline">{item.retornoEmDias} dias</dd>
                              </div>
                            ) : null}
                          </dl>
                          {item.transcricao ? (
                            <details className="mt-2">
                              <summary className="cursor-pointer text-sm text-terracota">Ver a conversa inteira</summary>
                              <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-carvao-suave">
                                {item.transcricao}
                              </p>
                            </details>
                          ) : null}
                          <form action={apagarAtendimento} className="mt-3">
                            <input type="hidden" name="id" value={item.id} />
                            <BotaoConfirmar
                              pergunta="Apagar esta gravação? Isso não tem volta."
                              className="text-rose-700 hover:border-rose-300 hover:text-rose-700"
                            >
                              Apagar
                            </BotaoConfirmar>
                          </form>
                        </li>
                      ))}
                    </ol>
                  </details>
                </Cartao>
              </li>
            ))}
          </ul>
        )}
      </Secao>
    </div>
  );
}
