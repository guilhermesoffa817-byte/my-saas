/** Link de confirmação que não existe (digitado errado ou horário apagado). */
export default function ConfirmacaoNaoEncontrada() {
  return (
    <main className="mx-auto flex min-h-screen max-w-lg flex-col justify-center px-4 py-12">
      <h1 className="font-display text-2xl font-semibold text-carvao">Não encontramos esse horário</h1>
      <p className="mt-2 leading-relaxed text-carvao-suave">
        O horário pode ter sido apagado pelo estúdio. Fale com ele para confirmar.
      </p>
    </main>
  );
}
