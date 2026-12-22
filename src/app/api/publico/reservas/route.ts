import { getCloudflareContext } from "@opennextjs/cloudflare";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { reservaSiteSchema } from "@/lib/reserva-site";
import { registrarReserva } from "@/lib/registrar-reserva";

export const dynamic = "force-dynamic";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Max-Age": "86400",
};
const resposta = (corpo: object, status = 200) => NextResponse.json(corpo, { status, headers: CORS });

type Limitador = { limit: (o: { key: string }) => Promise<{ success: boolean }> };
async function dentroDoLimite(ip: string): Promise<boolean> {
  try {
    const lim = (getCloudflareContext().env as unknown as { LIMITE_ORCAMENTO?: Limitador }).LIMITE_ORCAMENTO;
    if (!lim) return true;
    return (await lim.limit({ key: `reserva:${ip}` })).success;
  } catch {
    return true;
  }
}

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}

/**
 * Reserva feita no site. O CRM guarda (é o sistema oficial) e repassa para a planilha, que ainda
 * gera o link de pagamento, a chave do contrato e as autorizações de menor (até a etapa 3).
 * Resposta no mesmo formato que a planilha dava ao site.
 */
export async function POST(req: Request) {
  const admin = createAdminClient();
  if (!admin) return resposta({ ok: false, erro: "indisponível" }, 503);

  const bruto = await req.text();
  if (bruto.length > 200_000) return resposta({ ok: false, erro: "grande demais" }, 413);
  let json: unknown;
  try {
    json = JSON.parse(bruto);
  } catch {
    return resposta({ ok: false, erro: "formato inválido" }, 400);
  }
  const r = reservaSiteSchema.safeParse(json);
  if (!r.success) return resposta({ ok: false, erro: "dados inválidos", campo: r.error.issues[0]?.path.join(".") }, 400);
  const d = r.data;

  const ip = req.headers.get("cf-connecting-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "desconhecido";
  if (!(await dentroDoLimite(ip))) return resposta({ ok: false, erro: "muitas tentativas, aguarde 1 minuto" }, 429);

  const res = await registrarReserva(admin, d, bruto, json);
  if (!res.ok) return resposta({ ok: false, erro: res.erro, ...(res.esgotado ? { esgotado: true } : {}) }, res.status);
  return resposta(res);

}
