import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /*
    A página do contador abre só com o código secreto no endereço. Nada dela
    pode ficar guardado em cache no caminho, aparecer no Google ou vazar o
    endereço (com o código) para outro site num clique.
  */
  async headers() {
    return [
      {
        // Vale para o site todo. Quando duas regras batem, a última ganha:
        // por isso esta vem antes da do contador, que é mais fechada.
        source: "/:caminho*",
        headers: [
          // Ninguém abre o Bossa escondido dentro de outro site para enganar o clique.
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Strict-Transport-Security", value: "max-age=31536000" },
          // O microfone fica liberado só para o próprio site (Gravar atendimento).
          { key: "Permissions-Policy", value: "camera=(), geolocation=(), microphone=(self)" },
        ],
      },
      {
        source: "/contador/:caminho*",
        headers: [
          { key: "Cache-Control", value: "private, no-store, max-age=0" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          { key: "Referrer-Policy", value: "no-referrer" },
        ],
      },
    ];
  },
};

export default nextConfig;
