import Link from "next/link";
import { competenciaPorExtenso } from "@/lib/formato";
import { somarMesesACompetencia } from "@/lib/equipe";

/** Mês anterior, mês atual e mês seguinte, para as abas que olham um mês. */
export function SeletorDeMes({ aba, mes, hoje }: { aba: string; mes: string; hoje: string }) {
  const anterior = somarMesesACompetencia(mes, -1);
  const seguinte = somarMesesACompetencia(mes, 1);
  const atual = hoje.slice(0, 7);

  return (
    <div className="flex items-center justify-between gap-2">
      <Link
        href={`/painel/equipe?aba=${aba}&mes=${anterior}`}
        className="botao-suave px-4"
        aria-label={`Ver ${competenciaPorExtenso(anterior)}`}
      >
        ‹
      </Link>
      <div className="text-center">
        <p className="font-display text-lg font-semibold text-carvao">
          {competenciaPorExtenso(mes)}
        </p>
        {mes !== atual ? (
          <Link
            href={`/painel/equipe?aba=${aba}&mes=${atual}`}
            className="text-xs font-semibold text-terracota hover:underline"
          >
            Voltar para o mês atual
          </Link>
        ) : null}
      </div>
      <Link
        href={`/painel/equipe?aba=${aba}&mes=${seguinte}`}
        className="botao-suave px-4"
        aria-label={`Ver ${competenciaPorExtenso(seguinte)}`}
      >
        ›
      </Link>
    </div>
  );
}
