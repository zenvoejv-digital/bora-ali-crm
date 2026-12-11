import "server-only";

import { createClient } from "@supabase/supabase-js";
import { publicEnv } from "@/lib/env";

/**
 * Cliente com a chave SECRETA: passa por cima da RLS.
 * Use só em rotas de servidor que já validaram quem chama (ex.: API pública
 * de orçamento, depois do Turnstile). Nunca importe em componente de cliente.
 */
export function createAdminClient() {
  const chave = process.env.SUPABASE_SECRET_KEY;
  if (!chave) return null;
  return createClient(publicEnv.NEXT_PUBLIC_SUPABASE_URL, chave, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
