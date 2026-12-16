import { after } from "next/server";
import { CODIGO_OK, json, opcoes } from "@/lib/api/cors";
import { createAdminClient } from "@/lib/supabase/admin";
import { anotar, chaveConfere, chaveDaReserva, guardarArquivo, linhasDaReserva, viagemDa } from "@/lib/reserva-servidor";
import { contratoAssinadoHtml, contratoHtml, dadosContrato, fmtDataHoraSP, nomeConfere, sha256Hex } from "@/lib/contrato";
import { anotarNaPlanilha } from "@/lib/planilha";

export const dynamic = "force-dynamic";
export const OPTIONS = opcoes;

const pagou = (s: string) => s === "Sinal pago" || s === "Pago";

async function carregar(codigo: string, k: string) {
  const admin = createAdminClient();
  if (!admin) return { erro: json({ ok: false }, 503) };
  if (!CODIGO_OK.test(codigo) || !k) return { erro: json({ ok: false, motivo: "link" }) };
  const linhas = await linhasDaReserva(admin, codigo);
  if (!linhas.length) return { erro: json({ ok: false, motivo: "reserva" }) };
  if (!chaveConfere(await chaveDaReserva(admin, linhas), k)) return { erro: json({ ok: false, motivo: "link" }) };
  const { viagem, dia } = await viagemDa(admin, linhas[0].viagem_id);
  const d = dadosContrato(linhas, viagem, dia);
  if (!d) return { erro: json({ ok: false, motivo: "reserva" }) };
  return { admin, linhas, d };
}

/** Contrato preenchido para o cliente ler (o mesmo formato que a planilha devolvia). */
export async function GET(req: Request) {
  const u = new URL(req.url).searchParams;
  const r = await carregar((u.get("codigo") ?? "").toUpperCase(), u.get("k") ?? "");
  if ("erro" in r) return r.erro;
  const { d } = r;
  if (!pagou(d.status)) return json({ ok: false, motivo: "pagamento" });
  return json({ ok: true, codigo: d.codigo, nome: d.nome, html: contratoHtml(d), atendente: d.atendente, assinado: d.assinadoEm ? fmtDataHoraSP(new Date(d.assinadoEm)) : "" });
}

/** Assinatura eletrônica: confere nome, aceite e o desenho; guarda o documento assinado no CRM. */
export async function POST(req: Request) {
  const bruto = await req.text();
  if (bruto.length > 500_000) return json({ ok: false, motivo: "assinatura" }, 413);
  let x: Record<string, unknown>;
  try {
    x = JSON.parse(bruto);
  } catch {
    return json({ ok: false }, 400);
  }
  const codigo = String(x.codigo ?? "").toUpperCase();
  const r = await carregar(codigo, String(x.k ?? ""));
  if ("erro" in r) return r.erro;
  const { admin, linhas, d } = r;
  if (!pagou(d.status)) return json({ ok: false, motivo: "pagamento" });
  if (d.assinadoEm) return json({ ok: true, ja: true, assinado: fmtDataHoraSP(new Date(d.assinadoEm)) });
  if (x.aceite !== true) return json({ ok: false, motivo: "aceite" });
  const nome = String(x.nome ?? "").replace(/\s+/g, " ").trim().slice(0, 120);
  if (!nomeConfere(nome, d.nome)) return json({ ok: false, motivo: "nome" });
  const png = String(x.assinatura ?? "");
  if (!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(png) || png.length > 400_000) return json({ ok: false, motivo: "assinatura" });

  const agora = new Date();
  const corpo = contratoHtml(d);
  const hash = await sha256Hex(corpo);
  const doc = contratoAssinadoHtml(d, corpo, { png, nomeDigitado: nome, quando: agora, ua: String(x.ua ?? ""), hash });
  const caminho = `contratos/${codigo}.html`;
  await guardarArquivo(admin, caminho, new TextEncoder().encode(doc), "text/html");
  const c = linhas.find((l) => /^Contratante/.test(l.tipo ?? ""))!;
  await anotar(admin, c.id, { _crm_contrato_em: agora.toISOString(), _crm_contrato_hash: hash, _crm_contrato_arquivo: caminho, _crm_contrato_nome: nome });
  after(() => anotarNaPlanilha(codigo, { contrato_em: agora.toISOString(), contrato_url: `https://crm.boraaliexcursoes.com.br/reservas/${codigo}` }));
  return json({ ok: true, assinado: fmtDataHoraSP(agora), html: corpo, hash });
}
