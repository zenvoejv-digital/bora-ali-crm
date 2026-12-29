import type { Metadata, Viewport } from "next";
import "@fontsource-variable/plus-jakarta-sans";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "CRM Bora Ali", template: "%s · CRM Bora Ali" },
  description: "CRM da Bora Ali Excursões",
  robots: { index: false, follow: false },
  // arquivo fixo em /public: a Cloudflare entrega direto, sem gastar processamento do servidor
  manifest: "/manifest.webmanifest",
  icons: { icon: "/favicon.ico", apple: "/apple-touch-icon.png" },
  appleWebApp: { capable: true, title: "Bora Ali CRM", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  themeColor: "#0A4D8C",
  // O CRM só tem tema claro: impede o modo escuro automático do celular de pintar partes de preto.
  colorScheme: "only light",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="pt-BR" className="h-full antialiased">
      <body className="min-h-full font-sans">{children}</body>
    </html>
  );
}
