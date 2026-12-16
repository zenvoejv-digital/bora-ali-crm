import "server-only";

import { getPerfil } from "@/lib/sessao";
import { createAdminClient } from "@/lib/supabase/admin";
import { chaveConfere, chaveDaReserva, linhasDaReserva, type Admin, type LinhaComId } from "@/lib/reserva-servidor";

/** Documento da reserva: abre com a chave do link (cliente) ou com login da equipe. */
export async function acessoAoDocumento(req: Request): Promise<{ admin: Admin; codigo: string; linhas: LinhaComId[]; k: string; equipe: boolean } | Response> {
  const u = new URL(req.url).searchParams;
  const codigo = (u.get("c") ?? "").toUpperCase();
  const naoAchou = () => new Response("Documento não encontrado.", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  if (!/^BA-[A-Z0-9]{4,8}$/.test(codigo)) return naoAchou();
  const admin = createAdminClient();
  if (!admin) return new Response("Indisponível.", { status: 503 });
  const linhas = await linhasDaReserva(admin, codigo);
  if (!linhas.length) return naoAchou();
  const k = await chaveDaReserva(admin, linhas);
  const equipe = !!(await getPerfil());
  if (!equipe && !chaveConfere(k, u.get("k") ?? "")) return naoAchou();
  return { admin, codigo, linhas, k, equipe };
}

export const htmlResp = (html: string) =>
  new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex", "Referrer-Policy": "no-referrer" } });
