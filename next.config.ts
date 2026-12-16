import type { NextConfig } from "next";
import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Sem otimização de imagens no servidor (evita depender do binding IMAGES da Cloudflare).
  // comprovante anexado pelo gestor (foto ou PDF de até 8 MB)
  experimental: { serverActions: { bodySizeLimit: "10mb" } },
  images: { unoptimized: true },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
      {
        // O service worker sempre busca a versão nova.
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
        ],
      },
    ];
  },
};

export default nextConfig;

// Permite usar bindings da Cloudflare (getCloudflareContext) no `next dev`.
// Só no `next dev` (no build, a ligação remota com a Workers AI pediria login na Cloudflare).
if (process.argv.includes("dev")) initOpenNextCloudflareForDev();
