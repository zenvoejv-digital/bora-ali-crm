import type { MetadataRoute } from "next";

/** Permite instalar o CRM como app no celular (necessário para avisos no iPhone). */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "CRM Bora Ali",
    short_name: "Bora Ali CRM",
    description: "CRM da Bora Ali Excursões",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#0A4D8C",
    lang: "pt-BR",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
