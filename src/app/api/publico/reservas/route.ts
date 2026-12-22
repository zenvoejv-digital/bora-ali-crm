import { getCloudflareContext } from "@opennextjs/cloudflare";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { montarLinhas, reservaSiteSchema } from "@/lib/reserva-site";
import { reservaParaPlanilha } from "@/lib/planilha";
import { contarOcupadas } from "@/lib/viagens";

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

  // o mesmo envio repetido (internet ruim, clique duplo) não cria outra reserva
  const { data: existente } = await admin.from("reservas").select("dados").eq("codigo", d.codigo).eq("ordem", 1).maybeSingle();
  if (existente) {
    const x = (existente.dados ?? {}) as Record<string, string>;
    return resposta({ ok: true, repetida: true, codigo: d.codigo, link: x["Link de pagamento"] || "", k: x._crm_k || "", prazo: x._crm_prazo || "" });
  }

  // viagem já lotada (o cliente estava com a página antiga aberta): não aceita, o site oferece lista de espera
  try {
    const [{ data: vg }, { data: oc }] = await Promise.all([
      admin.from("viagens").select("vagas, data_ida").eq("id", d.viagem.id).maybeSingle(),
      admin.from("reservas").select("viagem_id, status").eq("viagem_id", d.viagem.id),
    ]);
    const ja = contarOcupadas(oc ?? [])[d.viagem.id] ?? 0;
    if (vg?.vagas != null && vg.vagas > 0 && ja >= vg.vagas) return resposta({ ok: false, esgotado: true, erro: "viagem esgotada" });
    // faltando 10 dias ou menos: não existe sinal, a reserva é do valor total (o site já não mostra o sinal)
    const ida = vg?.data_ida ? Date.parse(`${vg.data_ida}T00:00:00-03:00`) : NaN;
    if (Number.isFinite(ida) && (ida - Date.now()) / 86_400_000 <= 10 && d.pagamento && !d.pagamento.quitar) {
      d.pagamento.quitar = true;
      d.pagamento.agora = d.pagamento.total ?? d.pagamento.agora;
    }
  } catch {
    /* sem resposta do banco: segue e a conferência abaixo marca se passar do limite */
  }

  const agora = new Date();
  const { linhas, prazo } = montarLinhas(d, agora);
  linhas.forEach((l) => (l.dados._crm_origem = d.origem === "loja" ? "loja" : "site"));
  Object.assign(linhas[0].dados, { _crm_planilha: "pendente", _crm_envio: bruto, _crm_prazo: prazo.toISOString() });

  const { error } = await admin.from("reservas").insert(linhas);
  if (error) {
    if (error.code === "23505") return resposta({ ok: true, repetida: true, codigo: d.codigo });
    return resposta({ ok: false, erro: "não foi possível salvar" }, 500);
  }

  // duas pessoas pegando a última vaga ao mesmo tempo: a reserva entra, mas fica marcada para o gestor ver
  try {
    const [{ data: v }, { data: ocup }] = await Promise.all([
      admin.from("viagens").select("vagas").eq("id", d.viagem.id).maybeSingle(),
      admin.from("reservas").select("viagem_id, status").eq("viagem_id", d.viagem.id),
    ]);
    const usadas = contarOcupadas(ocup ?? [])[d.viagem.id] ?? 0;
    if (v?.vagas != null && usadas > v.vagas) {
      const obs = `${linhas[0].dados["Observações"] ?? ""} [ATENÇÃO: passou do limite de vagas (${usadas} de ${v.vagas}). Confirme com o cliente.]`.trim();
      await admin
        .from("reservas")
        .update({ dados: { ...linhas[0].dados, "Observações": obs, _crm_alerta_vagas: `${usadas}/${v.vagas}` } })
        .eq("codigo", d.codigo)
        .eq("ordem", 1);
      linhas[0].dados["Observações"] = obs;
    }
  } catch {
    /* a reserva já foi gravada */
  }

  // repassa para a planilha; se ela não responder, o CRM tenta de novo a cada 5 minutos
  const p = await reservaParaPlanilha(json);
  if (p.ok) {
    const dados: Record<string, string | number | boolean> = { ...linhas[0].dados, _crm_planilha: "ok", _crm_k: p.k ?? "", "Link de pagamento": p.link ?? "" };
    delete dados._crm_envio;
    if (p.prazo) dados._crm_prazo = p.prazo;
    await admin.from("reservas").update({ dados }).eq("codigo", d.codigo).eq("ordem", 1);
  }

  return resposta({ ok: true, codigo: d.codigo, prazo: p.prazo || prazo.toISOString(), link: p.link || "", k: p.k || "", crm: true });
}
