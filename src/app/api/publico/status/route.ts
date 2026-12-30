import { restanteAPagar } from "@/lib/pagamentos";
import { CODIGO_OK, json, opcoes } from "@/lib/api/cors";
import { createAdminClient } from "@/lib/supabase/admin";
import { lerDataBr, numeroBr, quitarAte } from "@/lib/contrato";
import { chaveConfere, chaveDaReserva, linhasDaReserva } from "@/lib/reserva-servidor";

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
  const base = { ok: true, codigo, status: c.status, prazo: d._crm_prazo || lerDataBr(d["Prazo do sinal"])?.toISOString() || "", link: d["Link de pagamento"] || "" };
  // com a chave do link da reserva: valores, prazo do restante e quais comprovantes já chegaram (para "Minhas reservas" e o link de pagar o restante)
  const kTxt = new URL(req.url).searchParams.get("k") ?? "";
  if (!kTxt) return json(base);
  const linhas = await linhasDaReserva(admin, codigo);
  if (!chaveConfere(await chaveDaReserva(admin, linhas), kTxt)) return json(base);
  const total = numeroBr(d["Total da reserva"]);
  const sinal = numeroBr(d["Sinal (50%)"]);
  const lista = (Array.isArray(d._crm_comprovantes) ? (d._crm_comprovantes as unknown as { parte?: string }[]) : []);
  const ativos = (data ?? []).filter((l) => l.status !== "Cancelada");
  return json({
    ...base,
    destino: d.Destino ?? "", data: d.Data ?? "", nome: String(d.Nome ?? "").trim().split(/\s+/)[0] ?? "",
    pax: ativos.length || 1, forma: [d.Pagamento, Number(String(d.Parcelas ?? "").replace(/\D/g, "")) > 1 ? `${String(d.Parcelas).replace(/\D/g, "")}x` : ""].filter(Boolean).join(" "),
    total, sinal, restante: restanteAPagar(d, total, sinal),
    quitar: /^Valor total/.test(String(d["Pagar agora"] ?? "")),
    quitarAte: quitarAte(d)?.toISOString() ?? "",
    comprovanteSinal: lista.some((x) => x.parte !== "restante"), comprovanteRestante: lista.some((x) => x.parte === "restante"),
  });
}
