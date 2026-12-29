import { NextResponse } from "next/server";
import { agendaPublica } from "@/lib/viagens-servidor";
import { paraSite } from "@/lib/viagens";
import { formatoData } from "@/lib/intl";

export const dynamic = "force-dynamic";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Max-Age": "86400",
};

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}

/** Agenda e vagas ocupadas para o site (sem nenhum dado pessoal). Mesmo formato que a planilha entregava. */
export async function GET() {
  const hoje = formatoData("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
  const r = await agendaPublica(hoje);
  if (!r) return NextResponse.json({ ok: false }, { status: 503, headers: CORS });
  return NextResponse.json(
    { ok: true, fonte: "crm", viagens: r.viagens.map(paraSite), ocupadas: r.ocupadas, colo: r.colo },
    // 60 s no cache da Cloudflare/navegador: aguenta picos de visitas e mudanças aparecem em até 1 minuto
    { headers: { ...CORS, "Cache-Control": "public, max-age=30, s-maxage=60" } },
  );
}
