import { after } from "next/server";
import { CODIGO_OK, json, opcoes } from "@/lib/api/cors";
import { createAdminClient } from "@/lib/supabase/admin";
import { chaveConfere, chaveDaReserva, linhasDaReserva, receberComprovante } from "@/lib/reserva-servidor";
import { ehParte, MAX_COMPROVANTE, TIPOS_COMPROVANTE, tipoDoComprovante } from "@/lib/comprovante";
import { linkContratoSite } from "@/lib/contrato";
import { anotarNaPlanilha } from "@/lib/planilha";

export const dynamic = "force-dynamic";
export const OPTIONS = opcoes;

/** Comprovante do Pix enviado pelo cliente no site: confirma a vaga na hora (a agência confere no banco). */
export async function POST(req: Request) {
  const admin = createAdminClient();
  if (!admin) return json({ ok: false }, 503);
  const bruto = await req.text();
  if (bruto.length > 12_000_000) return json({ ok: false, motivo: "grande" }, 413);
  let x: Record<string, unknown>;
  try {
    x = JSON.parse(bruto);
  } catch {
    return json({ ok: false }, 400);
  }
  const codigo = String(x.codigo ?? "").toUpperCase();
  if (!CODIGO_OK.test(codigo)) return json({ ok: false, motivo: "link" });
  const linhas = await linhasDaReserva(admin, codigo);
  if (!linhas.length) return json({ ok: false, motivo: "reserva" });
  const k = await chaveDaReserva(admin, linhas);
  if (!chaveConfere(k, String(x.k ?? ""))) return json({ ok: false, motivo: "link" });

  const m = /^data:([a-z]*\/?[a-z0-9.+-]*);base64,([A-Za-z0-9+/=]+)$/.exec(String(x.arquivo ?? ""));
  if (!m) return json({ ok: false, motivo: "tipo" });
  const bin = atob(m[2]);
  if (bin.length > MAX_COMPROVANTE) return json({ ok: false, motivo: "grande" });
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  // JPG, JPEG, PNG ou PDF pelo conteúdo do arquivo (o celular às vezes manda o tipo errado)
  const tipo = tipoDoComprovante(m[1], bytes);
  if (!tipo) return json({ ok: false, motivo: "tipo" });

  const r = await receberComprovante(admin, codigo, bytes, tipo, TIPOS_COMPROVANTE[tipo], "cliente (site)", "site", ehParte(x.parte) ? x.parte : undefined);
  if (!r.ok) return json({ ok: false, motivo: r.motivo });
  after(() => anotarNaPlanilha(codigo, { comprovante_url: `https://crm.boraaliexcursoes.com.br/reservas/${codigo}` }));
  const c = linhas.find((l) => /^Contratante/.test(l.tipo ?? ""));
  const assinado = !!c?.dados._crm_contrato_em || /Assinado/.test(String(c?.dados.Contrato ?? ""));
  return json({ ok: true, status: r.status, parte: r.parte, contrato: assinado ? "" : linkContratoSite(codigo, k) });
}
