import type { MetadataRoute } from "next";

/** Deixa o painel ser instalado no celular como um aplicativo. Sem service worker. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Bossa",
    short_name: "Bossa",
    description: "Sua agenda online que cuida do seu dia e do seu dinheiro.",
    lang: "pt-BR",
    start_url: "/painel",
    scope: "/",
    display: "standalone",
    // Os mesmos tokens de src/app/globals.css: --color-creme e --color-terracota.
    background_color: "#f7f3ec",
    theme_color: "#2350a8",
    icons: [
      { src: "/icone-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icone-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icone-maskavel-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
