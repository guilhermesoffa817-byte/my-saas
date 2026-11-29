import Link from "next/link";
import { exigirLeituraDoRecurso } from "@/lib/guardas";
import { CLIENTES_NO_PIX_AUTOMATICO_DO_PRO, podeUsar, recursoLigado } from "@/lib/recursos";
import { BotaoConfirmar, BotaoEnviar } from "@/componentes/ui/botao";
import { desconectarMercadoPago, mudarLembreteDeHorario } from "../pix-automatico";
import { Cartao, TituloDaTela } from "@/componentes/ui/cartao";
import { Aviso } from "@/componentes/ui/etiqueta";
import { chavePorExtenso, lerChavePix } from "@/lib/pix";
import { FormularioDeAjustes } from "./formulario";

export const metadata = { title: "Ajustes das cobranças" };
export const dynamic = "force-dynamic";

const RECADO_DO_MP: Record<string, { tom: "boa" | "erro" | "calma"; texto: string }> = {
  conectado: { tom: "boa", texto: "Mercado Pago conectado. Agora as cobranças podem ter Pix que se confirma sozinho." },
  erro: { tom: "erro", texto: "Não deu para conectar o Mercado Pago. Tente de novo; se continuar, fale com a gente." },
  desconectado: { tom: "calma", texto: "Mercado Pago desconectado. Os Pix já gerados continuam valendo até vencer." },
};

export default async function PaginaAjustesDeCobranca({
  searchParams,
}: {
  searchParams: Promise<{ mp?: string }>;
}) {
  const { usuario, demonstracao } = await exigirLeituraDoRecurso("cobrar");
  const { mp } = await searchParams;
  const recado = mp ? RECADO_DO_MP[mp] : undefined;
  const pixLigado = recursoLigado("pixAutomatico");
  const temPixAutomatico = podeUsar(usuario, "pixAutomatico");
  const semLimite = podeUsar(usuario, "pixSemLimite");
  const lembreteLigado = recursoLigado("lembreteDeHorario");
  const temLembreteDeHorario = podeUsar(usuario, "lembreteDeHorario");
  const temLembretes = podeUsar(usuario, "lembretes");
  // Como a chave guardada é lida hoje: é ela que vai em todo código Pix.
  const leitura = usuario.pixChave ? lerChavePix(usuario.pixChave) : null;

  return (
    <div className="space-y-6">
      <TituloDaTela explicacao="Sua chave Pix e quando o Bossa deve te lembrar.">
        Ajustes das cobranças
      </TituloDaTela>

      {!temLembretes ? (
        <Aviso tom="calma">
          Escolher os momentos do lembrete faz parte do plano VIP. A chave Pix
          você cadastra do mesmo jeito.{" "}
          <Link href="/painel/assinatura?plano=vip" className="font-semibold underline">
            Conhecer o VIP
          </Link>
        </Aviso>
      ) : null}

      {leitura?.certo ? (
        <p className="text-sm text-carvao-suave">
          Os códigos Pix saem para: <strong className="text-carvao">{chavePorExtenso(leitura)}</strong>
        </p>
      ) : leitura ? (
        <Aviso tom="atencao">
          {leitura.motivo === "ambigua"
            ? "A chave cadastrada pode ser um CPF ou um celular. Escolha o tipo abaixo e salve: até lá, as mensagens saem sem o código Pix."
            : `${leitura.mensagem} Até corrigir, as mensagens saem sem o código Pix.`}
        </Aviso>
      ) : null}

      <Cartao>
        <FormularioDeAjustes
          pixChave={usuario.pixChave ?? ""}
          pixCidade={usuario.pixCidade ?? ""}
          temLembretes={temLembretes}
          lembretes={{
            antes: usuario.lembreteAntes,
            no_dia: usuario.lembreteNoDia,
            tres_dias: usuario.lembreteTresDias,
            sete_dias: usuario.lembreteSeteDias,
          }}
        />
      </Cartao>

      {recado ? <Aviso tom={recado.tom}>{recado.texto}</Aviso> : null}

      {pixLigado ? (
        <section id="mercado-pago" className="space-y-3">
          <h2 className="font-display text-xl font-semibold text-carvao">Pix que se confirma sozinho</h2>
          <Cartao>
            {!temPixAutomatico ? (
              <p className="text-sm leading-relaxed text-carvao-suave">
                Com o Mercado Pago conectado, a cliente paga o Pix e a cobrança vira paga aqui sozinha,
                sem você conferir o extrato. Vem a partir do plano Pro.{" "}
                <Link href="/painel/assinatura?plano=pro" className="font-semibold underline">
                  Conhecer o Pro
                </Link>
              </p>
            ) : usuario.mpTokenCifrado ? (
              <div className="space-y-3">
                <p className="text-sm leading-relaxed text-carvao">
                  Conectado ao Mercado Pago{usuario.mpContaNome ? ` de ${usuario.mpContaNome}` : ""}. O
                  dinheiro cai direto na sua conta de lá; o Mercado Pago cobra a tarifa dele por Pix
                  recebido (hoje, 0,99%). O Bossa não fica com nada.
                </p>
                <p className="text-sm text-carvao-suave">
                  {semLimite
                    ? "No seu plano não tem limite de clientes."
                    : `No Pro, até ${CLIENTES_NO_PIX_AUTOMATICO_DO_PRO} clientes diferentes por mês. No VIP não tem limite.`}
                </p>
                {!demonstracao ? (
                  <form action={desconectarMercadoPago}>
                    <BotaoConfirmar pergunta="Desconectar o Mercado Pago? As cobranças novas voltam a usar só a sua chave Pix.">
                      Desconectar
                    </BotaoConfirmar>
                  </form>
                ) : null}
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-sm leading-relaxed text-carvao-suave">
                  Conecte a sua conta do Mercado Pago uma vez. Depois, em cada cobrança, o Bossa gera um
                  Pix que, quando a cliente paga, já dá baixa sozinho. O dinheiro cai na sua conta do
                  Mercado Pago, que cobra a tarifa dele por Pix recebido (hoje, 0,99%).
                </p>
                {demonstracao ? null : (
                  // <a>, e não <Link>: a rota leva para o site do Mercado Pago.
                  <a href="/api/mercado-pago/conectar" className="botao">
                    Conectar Mercado Pago
                  </a>
                )}
              </div>
            )}
          </Cartao>
        </section>
      ) : null}

      {lembreteLigado ? (
        <section id="lembrete-de-horario" className="space-y-3">
          <h2 className="font-display text-xl font-semibold text-carvao">Lembrete do horário no WhatsApp</h2>
          <Cartao>
            {!temLembreteDeHorario ? (
              <p className="text-sm leading-relaxed text-carvao-suave">
                O Bossa manda sozinho, no WhatsApp da cliente, o lembrete na véspera e 2 horas antes, com
                um botão para ela confirmar. Vem a partir do plano Pro.{" "}
                <Link href="/painel/assinatura?plano=pro" className="font-semibold underline">
                  Conhecer o Pro
                </Link>
              </p>
            ) : (
              <form action={mudarLembreteDeHorario} className="space-y-3">
                <p className="text-sm leading-relaxed text-carvao">
                  {usuario.lembreteDeHorario
                    ? "Ligado: a cliente recebe o lembrete na véspera e 2 horas antes, e você vê na agenda quem confirmou."
                    : "Desligado: nenhuma cliente recebe lembrete do horário."}
                </p>
                <input type="hidden" name="ligar" value={usuario.lembreteDeHorario ? "nao" : "sim"} />
                {!demonstracao ? (
                  <BotaoEnviar variante="suave">
                    {usuario.lembreteDeHorario ? "Desligar o lembrete" : "Ligar o lembrete"}
                  </BotaoEnviar>
                ) : null}
              </form>
            )}
          </Cartao>
        </section>
      ) : null}

      <Link href="/painel/cobrancas" className="botao-suave">
        Voltar para as cobranças
      </Link>
    </div>
  );
}
