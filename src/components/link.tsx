import NextLink from "next/link";
import type { ComponentProps } from "react";

/**
 * Link do CRM, sem pré-carregamento. O Link do Next busca no servidor TODAS as páginas dos links que aparecem na tela;
 * numa lista com centenas de links isso derrubava o Worker da Cloudflare (erro 1102, limite de processamento).
 */
export default function Link(props: ComponentProps<typeof NextLink>) {
  return <NextLink prefetch={false} {...props} />;
}
