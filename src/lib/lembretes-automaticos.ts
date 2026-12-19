import "server-only";

import type { Admin } from "@/lib/reserva-servidor";
import { brl } from "@/lib/contrato";
import { DIAS_AVISO_QUITAR } from "@/lib/lembretes";
import { prazoDeQuitar } from "@/lib/reservas";

/** Lembrete que o CRM quer na agenda (puro: a chave identifica o caso). */
export type LembreteAuto = { chave: string; titulo: string; descricao: string; quando: string; cliente_id: number | null; criar: boolean };

type Linha = {
  codigo: string;
  nome: string | null;
  destino: string | null;
  data_viagem: string | null;
  total_reserva: number | null;
  status: string | null;
  cliente_id: number | null;
  dados: Record<string, unknown> | null;
};

const dataBr = (iso: string) => iso.slice(0, 10).split("-").reverse().join("/").slice(0, 5);
const nove = (diaISO: string) => new Date(`${diaISO.slice(0, 10)}T09:00:00-03:00`).toISOString();

/**
 * O que vai para a agenda (o mesmo que o sino avisa, e o que pede uma decisão):
 * - restante a receber que vence em até 5 dias: lembrete no dia do prazo;
 * - reserva que acabou de vencer o prazo: decidir (novo prazo, pago ou perdida);
 * - comprovante cujo valor não bateu: conferir e decidir.
 */
export function planejarLembretes(linhas: Linha[], agora = new Date()): LembreteAuto[] {
  const out: LembreteAuto[] = [];
  const agoraISO = agora.toISOString();
  for (const r of linhas) {
    const d = (r.dados ?? {}) as Record<string, string>;
    const nome = r.nome ?? "Cliente";
    const viagem = [r.destino, r.data_viagem].filter(Boolean).join(" ");
    const base = `Reserva ${r.codigo}${viagem ? ` · ${viagem}` : ""}. Abra em Reservas › ${r.codigo}.`;
    if (r.status === "Sinal pago") {
      const p = prazoDeQuitar(r.status, d, Number(r.total_reserva ?? 0), agora);
      if (p.restante > 0 && p.quitarAteData && p.diasParaQuitar !== null && p.diasParaQuitar <= DIAS_AVISO_QUITAR) {
        const quando = nove(p.quitarAteData);
        out.push({
          criar: true,
          chave: `quitar:${r.codigo}:${p.quitarAteData.slice(0, 10)}`,
          titulo: `Cobrar o restante: ${nome} · ${brl(p.restante)} até ${dataBr(p.quitarAteData)}`,
          descricao: `${base} Mande o lembrete pelo WhatsApp (botão na reserva). Se pagou, anexe o comprovante: a reserva vira Pago sozinha.`,
          quando: quando < agoraISO ? agoraISO : quando,
          cliente_id: r.cliente_id,
        });
      }
    }
    if (r.status === "Prazo vencido") {
      const em = String(d._crm_status_em ?? "");
      if (em) {
        out.push({
          // só cria o que venceu de agora em diante (até 3 dias atrás), para não encher a agenda com o que já era antigo
          criar: Date.parse(em) > agora.getTime() - 3 * 86400_000,
          chave: `vencida:${r.codigo}:${em.slice(0, 16)}`,
          titulo: `Decidir a reserva: ${nome} · prazo vencido`,
          descricao: `${base} Escolha: novo prazo, sinal pago, pago ou perdida (exclui a reserva).`,
          quando: agoraISO,
          cliente_id: r.cliente_id,
        });
      }
    }
    if (d._crm_decidir === "gestor" && r.status !== "Pago" && r.status !== "Cancelada") {
      const comps = Array.isArray(r.dados?._crm_comprovantes) ? (r.dados?._crm_comprovantes as { em?: string }[]) : [];
      const ultimo = comps.at(-1)?.em ?? "";
      out.push({
        criar: true,
        chave: `decidir:${r.codigo}:${ultimo.slice(0, 19)}`,
        titulo: `Conferir comprovante: ${nome} · o valor não bateu`,
        descricao: `${base} ${String(d._crm_decidir_texto ?? "")} Escolha: sinal pago, pago, novo prazo ou perdida.`.trim(),
        quando: agoraISO,
        cliente_id: r.cliente_id,
      });
    }
  }
  return out;
}

/** Cria na agenda os lembretes novos e conclui sozinho os que já se resolveram. */
export async function sincronizarLembretesAutomaticos(admin: Admin, agora = new Date()) {
  const { data: gestao } = await admin.from("crm_usuarios").select("user_id, papel").eq("ativo", true).in("papel", ["admin", "gestor"]);
  const responsavel = (gestao ?? []).sort((a, b) => (a.papel === b.papel ? 0 : a.papel === "admin" ? -1 : 1))[0]?.user_id as string | undefined;
  if (!responsavel) return { criados: 0, concluidos: 0 };
  const { data } = await admin
    .from("reservas")
    .select("codigo, nome, destino, data_viagem, total_reserva, status, cliente_id, dados")
    .eq("ordem", 1)
    .in("status", ["Sinal pago", "Prazo vencido", "Aguardando sinal"])
    .limit(1000);
  const plano = planejarLembretes((data ?? []) as Linha[], agora);
  const querem = new Set(plano.map((p) => p.chave));

  const { data: abertos } = await admin.from("agenda_itens").select("id, chave").is("concluido_em", null).not("chave", "is", null).limit(1000);
  const novos = plano.filter((p) => p.criar).map((p) => p.chave);
  const { data: todos } = novos.length ? await admin.from("agenda_itens").select("chave").in("chave", novos) : { data: [] };
  const existem = new Set((todos ?? []).map((x) => x.chave as string));

  let criados = 0;
  for (const { criar, ...p } of plano) {
    if (!criar || existem.has(p.chave)) continue;
    const { error } = await admin.from("agenda_itens").insert({ ...p, responsavel_id: responsavel });
    if (!error) criados++;
  }
  // resolvido (pagou, novo prazo, excluída): o lembrete sai da agenda como concluído
  const resolvidos = (abertos ?? []).filter((a) => /^(quitar|vencida|decidir):/.test(String(a.chave)) && !querem.has(String(a.chave))).map((a) => a.id as number);
  if (resolvidos.length) await admin.from("agenda_itens").update({ concluido_em: agora.toISOString() }).in("id", resolvidos);
  return { criados, concluidos: resolvidos.length };
}
