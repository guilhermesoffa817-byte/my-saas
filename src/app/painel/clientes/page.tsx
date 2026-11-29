import { prisma } from "@/lib/prisma";
import { exigirLeitura } from "@/lib/guardas";
import { Vazio } from "@/componentes/avisos";
import Link from "next/link";
import { BotaoConfirmar, BotaoEnviar } from "@/componentes/ui/botao";
import { mudarLembretesDoCliente } from "../cobrancas/acoes";
import { cpfBonito, dataCurta, paraDataLocal, telefoneBonito } from "@/lib/formato";
import { FormularioCliente } from "./formulario";
import { excluirCliente } from "./acoes";
import { AvisoDeMesFechado } from "@/componentes/aviso-mes-fechado";
import { faltasPorCliente } from "@/lib/fidelizacao";
import { pacotesComSaldo } from "@/lib/pacote-operacoes";
import { podeUsar } from "@/lib/recursos";

export const metadata = { title: "Clientes" };
export const dynamic = "force-dynamic";

export default async function PaginaClientes({
  searchParams,
}: {
  searchParams: Promise<{ busca?: string; aviso?: string }>;
}) {
  const { usuario } = await exigirLeitura();
  const { busca = "", aviso } = await searchParams;
  const termo = busca.trim();

  const clientes = await prisma.cliente.findMany({
    where: {
      usuarioId: usuario.id,
      ...(termo
        ? {
            OR: [
              { nome: { contains: termo, mode: "insensitive" } },
              { telefone: { contains: termo } },
              { email: { contains: termo, mode: "insensitive" } },
              { cpf: { contains: termo.replace(/\D/g, "") } },
            ],
          }
        : {}),
    },
    orderBy: { nome: "asc" },
    // Visita é atendimento que aconteceu: marcado ou cancelado não conta.
    include: { _count: { select: { agendamentos: { where: { status: "concluido" } } } } },
  });

  const ids = clientes.map((cliente) => cliente.id);
  const podeGravar = podeUsar(usuario, "gravarAtendimento");
  const [faltas, pacotes] = await Promise.all([
    faltasPorCliente(prisma, usuario.id, ids),
    podeUsar(usuario, "pacotes") ? pacotesComSaldo(prisma, usuario.id, { clienteIds: ids }) : Promise.resolve([]),
  ]);
  const pacotesAtivos = new Map<string, typeof pacotes>();
  for (const pacote of pacotes) {
    if (pacote.vencido || pacote.restantes === 0) continue;
    pacotesAtivos.set(pacote.clienteId, [...(pacotesAtivos.get(pacote.clienteId) ?? []), pacote]);
  }

  return (
    <div className="space-y-8">
      <section>
        <h1 className="font-display text-2xl font-semibold text-carvao sm:text-3xl">Seus clientes</h1>
        <p className="mt-2 text-carvao-suave">
          A ficha de cada uma fica guardada aqui: contato, aniversário e aquelas
          observações que fazem toda a diferença no atendimento.
        </p>
      </section>

      <AvisoDeMesFechado aviso={aviso} />

      <section className="cartao">
        <h2 className="font-display text-xl font-semibold text-carvao">Novo cliente</h2>
        <p className="mt-1 mb-5 text-sm text-carvao-suave">
          Só o nome e o WhatsApp já bastam para começar.
        </p>
        <FormularioCliente />
      </section>

      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 className="font-display text-xl font-semibold text-carvao">
            Lista de clientes{" "}
            <span className="text-base font-normal text-carvao-suave">
              ({clientes.length})
            </span>
          </h2>

          <form className="flex gap-2">
            <input
              name="busca"
              defaultValue={termo}
              className="campo py-2"
              placeholder="Procurar por nome ou telefone"
              aria-label="Procurar cliente"
            />
            <button type="submit" className="botao-suave">
              Procurar
            </button>
          </form>
        </div>

        {clientes.length === 0 ? (
          <Vazio
            titulo={termo ? "Não achei ninguém com esse nome" : "Sua lista ainda está vazia"}
            texto={
              termo
                ? "Tente procurar por outra parte do nome ou pelo telefone."
                : "Cadastre o primeiro cliente no formulário acima. Leva menos de um minuto."
            }
          />
        ) : (
          <ul className="grid gap-4 md:grid-cols-2">
            {clientes.map((cliente) => (
              <li key={cliente.id} className="cartao">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-display text-lg font-semibold text-carvao">
                      {cliente.nome}
                    </p>
                    <p className="text-sm text-carvao-suave">
                      {telefoneBonito(cliente.telefone)}
                      {cliente.email ? ` · ${cliente.email}` : ""}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1.5">
                    <span className="etiqueta border border-areia-escura bg-areia/50 text-carvao-suave">
                      {cliente._count.agendamentos}{" "}
                      {cliente._count.agendamentos === 1 ? "visita" : "visitas"}
                    </span>
                    {faltas.get(cliente.id) ? (
                      <span className="etiqueta border border-amber-300/60 bg-amber-50 text-amber-800 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300">
                        Faltou {faltas.get(cliente.id)}x
                      </span>
                    ) : null}
                  </div>
                </div>

                {pacotesAtivos.get(cliente.id) ? (
                  <p className="mt-2 text-sm text-carvao-suave">
                    {pacotesAtivos
                      .get(cliente.id)!
                      .map((pacote) => `${pacote.nome}: restam ${pacote.restantes}`)
                      .join(" · ")}
                  </p>
                ) : null}

                {cliente.cpf || cliente.endereco || cliente.nascimento ? (
                  <dl className="mt-3 space-y-1 text-sm text-carvao-suave">
                    {cliente.cpf ? (
                      <div className="flex gap-2">
                        <dt className="shrink-0 font-medium">CPF:</dt>
                        <dd>{cpfBonito(cliente.cpf)}</dd>
                      </div>
                    ) : null}
                    {cliente.endereco ? (
                      <div className="flex gap-2">
                        <dt className="shrink-0 font-medium">Endereço:</dt>
                        <dd>{cliente.endereco}</dd>
                      </div>
                    ) : null}
                    {cliente.nascimento ? (
                      <div className="flex gap-2">
                        <dt className="shrink-0 font-medium">Aniversário:</dt>
                        <dd>{dataCurta(cliente.nascimento)}</dd>
                      </div>
                    ) : null}
                  </dl>
                ) : null}

                {cliente.observacoes ? (
                  <p className="mt-3 rounded-2xl bg-areia/40 px-4 py-3 text-sm leading-relaxed text-carvao-suave">
                    {cliente.observacoes}
                  </p>
                ) : null}

                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <Link
                    href={`/painel/cobrancas/nova?cliente=${cliente.id}`}
                    className="botao-suave"
                  >
                    Cobrar
                  </Link>

                  {podeGravar ? (
                    <Link href={`/painel/atendimentos?cliente=${cliente.id}`} className="botao-suave">
                      Gravar atendimento
                    </Link>
                  ) : null}

                  {/*
                    Quem pede para não receber aviso sai da lista "Para lembrar
                    hoje". Continua sendo possível cobrar: o que muda é o Bossa
                    parar de sugerir.
                  */}
                  <form action={mudarLembretesDoCliente}>
                    <input type="hidden" name="id" value={cliente.id} />
                    <input
                      type="hidden"
                      name="semLembretes"
                      value={cliente.semLembretes ? "0" : "1"}
                    />
                    <BotaoEnviar variante="texto">
                      {cliente.semLembretes
                        ? "Voltar a enviar lembretes"
                        : "Não enviar lembretes"}
                    </BotaoEnviar>
                  </form>

                  <details className="w-full">
                    <summary className="botao-suave cursor-pointer list-none">
                      Editar ficha
                    </summary>
                    <div className="mt-4 rounded-2xl bg-creme p-4">
                      <FormularioCliente
                        cliente={{
                          id: cliente.id,
                          nome: cliente.nome,
                          telefone: cliente.telefone,
                          email: cliente.email,
                          cpf: cliente.cpf,
                          endereco: cliente.endereco,
                          nascimento: cliente.nascimento
                            ? paraDataLocal(cliente.nascimento)
                            : null,
                          observacoes: cliente.observacoes,
                        }}
                      />
                    </div>
                  </details>

                  <form action={excluirCliente}>
                    <input type="hidden" name="id" value={cliente.id} />
                    <BotaoConfirmar
                      pergunta={`Apagar ${cliente.nome} e todos os agendamentos desse cliente? Isso não tem volta.`}
                      className="text-rose-700 hover:border-rose-300 hover:text-rose-700"
                    >
                      Apagar
                    </BotaoConfirmar>
                  </form>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
