import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { exigirLeitura } from "@/lib/guardas";
import { podeUsar, linkDoPlanoQueLibera } from "@/lib/recursos";
import { agoraDoPedido } from "@/lib/agora";
import { ENDERECO_DO_SITE } from "@/lib/site";
import { Cartao, Secao, TituloDaTela } from "@/componentes/ui/cartao";
import { Vazio } from "@/componentes/ui/estados";
import { Etiqueta } from "@/componentes/ui/etiqueta";
import { emReais, inicioDoMes, inicioDoProximoMes, telefoneBonito } from "@/lib/formato";
import {
  aniversariantes,
  clientesQueMaisFaltam,
  clientesSumidos,
  mensagemDeAniversario,
  mensagemDeSaudade,
  resumoDasFaltas,
} from "@/lib/fidelizacao";
import { linkDoWhatsApp, telefoneParaWhatsApp } from "@/lib/telefone";
import { FormularioAvaliacao } from "./formulario";

export const metadata = { title: "Fidelidade" };
export const dynamic = "force-dynamic";

const dois = (n: number) => String(n).padStart(2, "0");

function quando(emDias: number, dia: number, mes: number) {
  if (emDias === 0) return "hoje";
  if (emDias === 1) return "amanhã";
  return `dia ${dois(dia)}/${dois(mes)}`;
}

/** O botão do WhatsApp, ou nada quando o telefone não serve. */
function BotaoWhatsApp({ telefone, mensagem, rotulo }: { telefone: string; mensagem: string; rotulo: string }) {
  const numero = telefoneParaWhatsApp(telefone);
  if (!numero.certo) return null;
  return (
    <a
      href={linkDoWhatsApp(numero.paraWhatsApp, mensagem)}
      target="_blank"
      rel="noopener noreferrer"
      className="botao-suave shrink-0"
    >
      {rotulo}
    </a>
  );
}

export default async function PaginaFidelidade() {
  const { usuario } = await exigirLeitura();
  const agora = agoraDoPedido();

  const [agenda, faltasDoMes, faltosos, proximos, sumidos] = await Promise.all([
    prisma.agendaOnline.findUnique({
      where: { usuarioId: usuario.id },
      select: { link: true, ativa: true },
    }),
    resumoDasFaltas(prisma, usuario.id, inicioDoMes(agora), inicioDoProximoMes(agora)),
    clientesQueMaisFaltam(prisma, usuario.id, 10),
    aniversariantes(prisma, usuario.id, agora, 30),
    clientesSumidos(prisma, usuario.id, agora),
  ]);

  const estudio = {
    nomeNegocio: usuario.nomeNegocio,
    linkDaAgenda: agenda?.ativa ? `${ENDERECO_DO_SITE}/agendar/${agenda.link}` : null,
  };
  const temSinal = podeUsar(usuario, "sinal");
  const sumidosVisiveis = sumidos.slice(0, 30);

  return (
    <div className="space-y-8">
      <TituloDaTela explicacao="Quem faltou, quem faz aniversário e quem sumiu. O Bossa deixa a mensagem pronta; quem envia é você.">
        Fidelidade
      </TituloDaTela>

      <Secao titulo="Faltas do mês">
        <Cartao>
          {faltasDoMes.faltas === 0 ? (
            <p className="text-carvao-suave">Nenhuma falta neste mês. Que bom!</p>
          ) : (
            <p className="font-semibold text-carvao">
              {faltasDoMes.faltas} {faltasDoMes.faltas === 1 ? "falta" : "faltas"} ·{" "}
              {emReais(faltasDoMes.perdidoCentavos)} que não entraram · {faltasDoMes.taxa}% dos horários
            </p>
          )}
          {!temSinal ? (
            <p className="mt-3 text-sm text-carvao-suave">
              No Pro, você pode pedir sinal no Pix de quem marca pelo link.{" "}
              <Link href={linkDoPlanoQueLibera("sinal")} className="font-semibold text-terracota underline">
                Conhecer o Pro
              </Link>
            </p>
          ) : null}
        </Cartao>
      </Secao>

      <Secao titulo="Quem mais falta" explicacao="Somando todas as vezes.">
        {faltosos.length === 0 ? (
          <Vazio titulo="Ninguém faltou ainda" texto="Quando você marcar uma falta na agenda, ela aparece aqui." />
        ) : (
          <ul className="space-y-2.5">
            {faltosos.map((cliente) => (
              <li key={cliente.id}>
                <Cartao>
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-carvao">{cliente.nome}</p>
                      <p className="text-sm text-carvao-suave">{telefoneBonito(cliente.telefone)}</p>
                    </div>
                    <Etiqueta tom="atencao">
                      Faltou {cliente.faltas}x
                    </Etiqueta>
                  </div>
                </Cartao>
              </li>
            ))}
          </ul>
        )}
      </Secao>

      <Secao titulo="Aniversariantes" explicacao="Nos próximos 30 dias.">
        {proximos.length === 0 ? (
          <Vazio
            titulo="Nenhum aniversário por perto"
            texto="Guarde a data de nascimento na ficha do cliente e ela aparece aqui."
            acao={{ rotulo: "Ver clientes", href: "/painel/clientes" }}
          />
        ) : (
          <ul className="space-y-2.5">
            {proximos.map((cliente) => (
              <li key={cliente.id}>
                <Cartao destaque={cliente.emDias === 0}>
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-carvao">{cliente.nome}</p>
                      <p className="text-sm text-carvao-suave">{quando(cliente.emDias, cliente.dia, cliente.mes)}</p>
                    </div>
                    <BotaoWhatsApp
                      telefone={cliente.telefone}
                      mensagem={mensagemDeAniversario(cliente.nome, estudio)}
                      rotulo="Mandar parabéns"
                    />
                  </div>
                </Cartao>
              </li>
            ))}
          </ul>
        )}
      </Secao>

      <Secao titulo="Clientes sumidos" explicacao="Vieram antes, mas faz 60 dias ou mais, e não têm nada marcado.">
        {sumidosVisiveis.length === 0 ? (
          <Vazio titulo="Ninguém sumido" texto="Seus clientes estão voltando em dia." />
        ) : (
          <ul className="space-y-2.5">
            {sumidosVisiveis.map((cliente) => (
              <li key={cliente.id}>
                <Cartao>
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-carvao">{cliente.nome}</p>
                      <p className="text-sm text-carvao-suave">Última visita há {cliente.diasSemVir} dias</p>
                    </div>
                    <BotaoWhatsApp
                      telefone={cliente.telefone}
                      mensagem={mensagemDeSaudade(cliente.nome, estudio)}
                      rotulo="Chamar de volta"
                    />
                  </div>
                </Cartao>
              </li>
            ))}
          </ul>
        )}
        {sumidos.length > sumidosVisiveis.length ? (
          <p className="text-sm text-carvao-suave">
            E mais {sumidos.length - sumidosVisiveis.length} clientes. Mostrando os que sumiram há menos tempo.
          </p>
        ) : null}
      </Secao>

      <Secao
        titulo="Avaliação no Google"
        explicacao="Cliente satisfeita é a melhor propaganda. Guarde o link e peça a avaliação com um toque."
      >
        <Cartao>
          <ol className="mb-5 list-decimal space-y-1.5 pl-5 text-sm leading-relaxed text-carvao-suave">
            <li>Abra o Perfil da Empresa no Google (procure o nome do seu estúdio no Google).</li>
            <li>Toque em &quot;Pedir avaliações&quot;.</li>
            <li>Copie o link e cole aqui embaixo.</li>
          </ol>
          <FormularioAvaliacao link={usuario.linkAvaliacaoGoogle ?? null} />
          <p className="mt-4 text-sm text-carvao-suave">
            Depois de concluir um atendimento, a agenda mostra o botão &quot;Pedir avaliação&quot;, com a
            mensagem pronta para o WhatsApp.
          </p>
        </Cartao>
      </Secao>
    </div>
  );
}
