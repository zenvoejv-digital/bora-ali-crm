import "server-only";

import type { createAdminClient } from "@/lib/supabase/admin";

/** Compara sem vazar pelo tempo de resposta. */
export function iguais(a: string, b: string) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

/** Chamadas agendadas pelo Supabase (pg_cron) trazem o token do Vault. */
export async function cronAutorizado(req: Request, admin: NonNullable<ReturnType<typeof createAdminClient>>) {
  const { data } = await admin.rpc("push_config");
  const config = (data ?? {}) as Record<string, string>;
  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  return { ok: !!config.push_cron_token && !!token && iguais(token, config.push_cron_token), config };
}
