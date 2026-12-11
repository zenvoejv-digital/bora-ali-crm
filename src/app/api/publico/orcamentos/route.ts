import { getCloudflareContext } from "@opennextjs/cloudflare";
import { CORS_HEADERS } from "@/lib/api/orcamento";
import { processarOrcamento } from "@/lib/api/processar-orcamento";
import { validarTurnstile } from "@/lib/api/turnstile";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

type LimitadorCloudflare = { limit: (opts: { key: string }) => Promise<{ success: boolean }> };

function limitadorDoAmbiente(): ((ip: string) => Promise<boolean>) | undefined {
  try {
    const env = getCloudflareContext().env as unknown as { LIMITE_ORCAMENTO?: LimitadorCloudflare };
    const lim = env.LIMITE_ORCAMENTO;
    if (!lim) return undefined;
    return async (ip) => {
      try {
        return (await lim.limit({ key: `orcamento:${ip}` })).success;
      } catch {
        return true; // falha no limitador não derruba o formulário
      }
    };
  } catch {
    return undefined; // fora da Cloudflare (next dev)
  }
}

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

export async function POST(req: Request) {
  const admin = createAdminClient();

  return processarOrcamento(req, {
    chaveApi: process.env.CRM_SITE_API_KEY || undefined,
    segredoTurnstile: process.env.TURNSTILE_SECRET_KEY || undefined,
    limitar: limitadorDoAmbiente(),
    validarTurnstile: (token, segredo, ip) => validarTurnstile(token, segredo, ip),
    registrar: admin
      ? async (dados) => {
          const { error } = await admin.rpc("registrar_lead_site", { p: dados });
          if (error) throw new Error(error.message);
        }
      : undefined,
  });
}
