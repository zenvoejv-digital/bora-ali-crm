/** Rotas que não exigem login. */
export const ROTAS_PUBLICAS = ["/login", "/api/publico", "/api/cron", "/documento", "/sw.js", "/manifest.webmanifest"] as const;

export function isRotaPublica(pathname: string): boolean {
  return ROTAS_PUBLICAS.some((r) => pathname === r || pathname.startsWith(`${r}/`));
}

/**
 * Valida o parâmetro ?next= para evitar redirecionamento aberto:
 * só aceita caminhos internos ("/algo"), nunca "//site.com" ou URLs absolutas.
 */
export function destinoSeguro(next: string | null | undefined, padrao = "/"): string {
  if (!next || typeof next !== "string") return padrao;
  if (!next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return padrao;
  if (/[\r\n]/.test(next)) return padrao;
  if (next === "/login" || next.startsWith("/login?")) return padrao;
  return next;
}
