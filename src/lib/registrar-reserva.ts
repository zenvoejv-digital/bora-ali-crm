import "server-only";

import type { createAdminClient } from "@/lib/supabase/admin";
import { aplicarRegra10Dias, montarLinhas, type ReservaSite } from "@/lib/reserva-site";
import { reservaParaPlanilha } from "@/lib/planilha";
import { contarOcupadas, lerLinhasVaga } from "@/lib/viagens";
import { inicioViagem, viagemEmCima } from "@/lib/contrato";

type Admin = NonNullable<ReturnType<typeof createAdminClient>>;
export type ResultadoReserva =
  | { ok: true; codigo: string; prazo?: string; link?: string; k?: string; repetida?: boolean; crm?: boolean }
  | { ok: false; erro: string; esgotado?: boolean; status: number };

/**
 * Grava uma reserva (do site ou feita na loja pela equipe): confere vagas, aplica a regra dos 10 dias,
 * grava uma linha por passageiro e repassa para a planilha. As vagas da viagem contam todas igual.
 */
export async function registrarReserva(admin: Admin, d: ReservaSite, bruto: string, original: unknown): Promise<ResultadoReserva> {
  // o mesmo envio repetido (internet ruim, clique duplo) não cria outra reserva
  const { data: existente } = await admin.from("reservas").select("dados").eq("codigo", d.codigo).eq("ordem", 1).maybeSingle();
  if (existente) {
    const x = (existente.dados ?? {}) as Record<string, string>;
    return { ok: true, repetida: true, codigo: d.codigo, link: x["Link de pagamento"] || "", k: x._crm_k || "", prazo: x._crm_prazo || "" };
  }

  // preço cheio da viagem na hora da reserva: explica depois o desconto de aniversariante, mesmo se o preço mudar
  let valorViagem = d.viagem.valor || 0;
  let dataIda: string | null = null;
  // viagem já lotada (o cliente estava com a página antiga aberta): não aceita, o site oferece lista de espera
  try {
    const [{ data: vg }, oc] = await Promise.all([
      admin.from("viagens").select("vagas, data_ida, valor").eq("id", d.viagem.id).maybeSingle(),
      lerLinhasVaga((campos) => admin.from("reservas").select(campos).eq("viagem_id", d.viagem.id), (campos) => admin.from("viagens").select(campos).eq("id", d.viagem.id)),
    ]);
    dataIda = vg?.data_ida ?? null;
    if (Number(vg?.valor) > 0) valorViagem = Number(vg?.valor);
    const ja = contarOcupadas(oc)[d.viagem.id] ?? 0;
    if (vg?.vagas != null && vg.vagas > 0 && ja >= vg.vagas) return { ok: false, esgotado: true, erro: "viagem esgotada", status: 200 };
  } catch {
    /* sem resposta do banco: segue e a conferência abaixo marca se passar do limite */
  }

  const agora = new Date();
  // faltando 10 dias ou menos: valor total e, no site, somente Pix (a planilha recebe igual)
  if (viagemEmCima(inicioViagem(dataIda ? { data_ida: dataIda } : null, d.viagem.data, agora), agora)) {
    d = aplicarRegra10Dias(d);
    original = { ...(original as Record<string, unknown>), pagamento: d.pagamento, observacoes: d.observacoes ?? "" };
    bruto = JSON.stringify(original);
  }
  const { linhas, prazo } = montarLinhas(d, agora);
  linhas.forEach((l) => (l.dados._crm_origem = d.origem === "loja" ? "loja" : "site"));
  if (valorViagem > 0) linhas.forEach((l) => (l.dados._crm_valor_viagem = valorViagem));
  Object.assign(linhas[0].dados, { _crm_planilha: "pendente", _crm_envio: bruto, _crm_prazo: prazo.toISOString() });

  const { error } = await admin.from("reservas").insert(linhas);
  if (error) {
    if (error.code === "23505") return { ok: true, repetida: true, codigo: d.codigo };
    return { ok: false, erro: "não foi possível salvar", status: 500 };
  }

  // duas pessoas pegando a última vaga ao mesmo tempo: a reserva entra, mas fica marcada para o gestor ver
  try {
    const [{ data: v }, ocup] = await Promise.all([
      admin.from("viagens").select("vagas").eq("id", d.viagem.id).maybeSingle(),
      lerLinhasVaga((campos) => admin.from("reservas").select(campos).eq("viagem_id", d.viagem.id), (campos) => admin.from("viagens").select(campos).eq("id", d.viagem.id)),
    ]);
    const usadas = contarOcupadas(ocup)[d.viagem.id] ?? 0;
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
  const p = await reservaParaPlanilha(original);
  if (p.ok) {
    const dados: Record<string, string | number | boolean> = { ...linhas[0].dados, _crm_planilha: "ok", _crm_k: p.k ?? "", "Link de pagamento": p.link ?? "" };
    delete dados._crm_envio;
    if (p.prazo) dados._crm_prazo = p.prazo;
    await admin.from("reservas").update({ dados }).eq("codigo", d.codigo).eq("ordem", 1);
  }

  return { ok: true, codigo: d.codigo, prazo: p.prazo || prazo.toISOString(), link: p.link || "", k: p.k || "", crm: true };
}
