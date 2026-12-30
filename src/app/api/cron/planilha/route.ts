import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { cronAutorizado } from "@/lib/cron-auth";
import { chavesDaPlanilha, reservaParaPlanilha, statusParaPlanilha } from "@/lib/planilha";
import { anotar, mudarStatus } from "@/lib/reserva-servidor";
import { fmtDataSP, lerDataBr, quitarAte } from "@/lib/contrato";

/** A cada 5 minutos (pg_cron): aplica os prazos vencidos e reenvia para a planilha reservas e status que não chegaram lá. */
export async function POST(req: Request) {
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ erro: "sem configuração" }, { status: 503 });
  if (!(await cronAutorizado(req, admin)).ok) return NextResponse.json({ erro: "não autorizado" }, { status: 401 });

  const desde = new Date(Date.now() - 3 * 86400_000).toISOString();
  // Primeiro os prazos: são só do CRM e liberam vaga. A planilha pode demorar e derrubar o resto da rotina.
  // prazos automáticos (mesma regra da planilha): sinal não pago no prazo libera a vaga;
  // sinal pago sem quitar até o "Quitar até" também vira "Prazo vencido" (o gestor decide).
  const agora = new Date();
  let vencidas = 0;
  let canceladas = 0;
  const { data: abertas } = await admin.from("reservas").select("codigo, status, dados").eq("ordem", 1).in("status", ["Aguardando sinal", "Sinal pago"]).limit(500);
  for (const r of abertas ?? []) {
    const d = (r.dados ?? {}) as Record<string, unknown>;
    if (r.status === "Aguardando sinal") {
      const prazo = String(d._crm_prazo ?? "") ? new Date(String(d._crm_prazo)) : lerDataBr(d["Prazo do sinal"]);
      if (prazo && prazo < agora) {
        await mudarStatus(admin, r.codigo, "Prazo vencido", "automático", `Prazo do sinal passou em ${fmtDataSP(prazo)}: vaga liberada`);
        vencidas++;
      }
    } else {
      const lim = quitarAte(d);
      if (lim && lim < agora) {
        // não cancela sozinha: fica "Prazo vencido" para o gestor dar novo prazo, marcar pago ou excluir como perdida
        await mudarStatus(admin, r.codigo, "Prazo vencido", "automático", `Prazo para quitar passou em ${fmtDataSP(lim)}: o gestor decide (novo prazo, pago ou perdida)`);
        canceladas++;
      }
    }
  }

  // a planilha tem tempo contado: o que não couber fica para a próxima rodada (5 minutos)
  const limite = Date.now() + 25_000;
  let reservas = 0;
  let status = 0;

  const { data: pend } = await admin
    .from("reservas")
    .select("codigo, dados")
    .eq("ordem", 1)
    .eq("dados->>_crm_planilha", "pendente")
    .gte("recebido_em", desde)
    .limit(10);
  for (const r of pend ?? []) {
    if (Date.now() > limite) break;
    const dados = (r.dados ?? {}) as Record<string, string>;
    let envio: unknown;
    try {
      envio = JSON.parse(dados._crm_envio ?? "");
    } catch {
      continue;
    }
    const p = await reservaParaPlanilha(envio, 20_000);
    if (!p.ok) continue;
    const novo: Record<string, string> = { ...dados, _crm_planilha: "ok", _crm_k: p.k ?? "" };
    if (p.link) novo["Link de pagamento"] = p.link;
    delete novo._crm_envio;
    await admin.from("reservas").update({ dados: novo }).eq("codigo", r.codigo).eq("ordem", 1);
    reservas++;
  }

  const { data: st } = await admin.from("reservas").select("codigo, status, dados").eq("ordem", 1).not("dados->_crm_status_pendente", "is", null).limit(20);
  for (const r of st ?? []) {
    if (Date.now() > limite) break;
    const dados = (r.dados ?? {}) as Record<string, string>;
    const p = await statusParaPlanilha(r.codigo, dados._crm_status_pendente || r.status || "", 20_000);
    if (!p.ok) continue;
    await limparPendencia(admin, r.codigo);
    status++;
  }
  // chaves dos links (contrato/comprovante) das reservas que vieram da planilha
  const { data: semChave } = await admin.from("reservas").select("id, codigo").eq("ordem", 1).is("dados->_crm_k", null).limit(200);
  let chaves = 0;
  if (semChave?.length && Date.now() < limite) {
    const ks = await chavesDaPlanilha(semChave.map((x) => x.codigo));
    for (const x of semChave) if (ks[x.codigo]) {
      await anotar(admin, x.id, { _crm_k: ks[x.codigo] });
      chaves++;
    }
  }
  return NextResponse.json({ reservas, status, vencidas, canceladas, chaves });
}

async function limparPendencia(admin: NonNullable<ReturnType<typeof createAdminClient>>, codigo: string) {
  const { data } = await admin.from("reservas").select("id, dados").eq("codigo", codigo);
  for (const l of data ?? []) {
    const d = { ...((l.dados ?? {}) as Record<string, string>) };
    delete d._crm_status_pendente;
    d._crm_status_ok = new Date().toISOString();
    await admin.from("reservas").update({ dados: d }).eq("id", l.id);
  }
}
