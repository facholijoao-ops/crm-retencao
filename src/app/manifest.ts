import type { MetadataRoute } from "next";

// Instalável no celular (Android: "Instalar app"; iPhone: Compartilhar → "Adicionar à Tela de Início").
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "CRM Retenção",
    short_name: "CRM",
    description: "Recontato de clientes: nenhum cliente sem retorno.",
    lang: "pt-BR",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#f6f8f6",
    theme_color: "#2f7a4f",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [{ name: "Tarefas do dia", url: "/tarefas", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] }],
  };
}
