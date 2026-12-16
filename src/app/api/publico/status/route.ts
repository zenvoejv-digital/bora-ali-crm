import { CODIGO_OK, json, opcoes } from "@/lib/api/cors";
import { createAdminClient } from "@/lib/supabase/admin";
import { lerDataBr } from "@/lib/contrato";

export const dynamic = "force-dynamic";
export const OPTIONS = opcoes;

/** "Minhas reservas" do site: situação do pagamento (sem dados pessoais). */
export async function GET(req: Request) {
  const codigo = (new URL(req.url).searchParams.get("codigo") ?? "").toUpperCase();
  if (!CODIGO_OK.test(codigo)) return json({ ok: false });
  const admin = createAdminClient();
  if (!admin) return json({ ok: false }, 503);
  const { data } = await admin.from("reservas").select("status, tipo, dados").eq("codigo", codigo).order("ordem");
  const c = (data ?? []).find((l) => /^Contratante/.test(l.tipo ?? ""));
  if (!c) return json({ ok: false });
  const d = (c.dados ?? {}) as Record<string, string>;
  return json({ ok: true, codigo, status: c.status, prazo: d._crm_prazo || lerDataBr(d["Prazo do sinal"])?.toISOString() || "", link: d["Link de pagamento"] || "" });
}
