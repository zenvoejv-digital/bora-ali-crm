import "server-only";

import { after } from "next/server";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { createAdminClient } from "@/lib/supabase/admin";
import { chavesDaPlanilha, statusParaPlanilha } from "@/lib/planilha";
import { novoStatusDaLinha, type StatusReserva } from "@/lib/reserva-site";
import { inicioViagem, numeroBr, prazoQuitacao, type LinhaReserva } from "@/lib/contrato";
import { conferirValor, valoresDoTexto, parteAutomatica, type Parte } from "@/lib/comprovante";
import { paraSite, type ViagemAgenda } from "@/lib/viagens";

export type Admin = NonNullable<ReturnType<typeof createAdminClient>>;
export type LinhaComId = LinhaReserva & { id: number };
export const BUCKET = "documentos";

export function adminOuErro(): Admin {
  const a = createAdminClient();
  if (!a) throw new Error("Servidor sem configuração.");
  return a;
}

export async function linhasDaReserva(admin: Admin, codigo: string): Promise<LinhaComId[]> {
  const { data } = await admin.from("reservas").select("id, codigo, ordem, status, tipo, nome, viagem_id, total_reserva, dados").eq("codigo", codigo).order("ordem");
  return (data ?? []) as LinhaComId[];
}

export async function viagemDa(admin: Admin, id: string | null): Promise<{ viagem: ViagemAgenda | null; dia: string }> {
  if (!id) return { viagem: null, dia: "" };
  const { data } = await admin.from("viagens").select("*").eq("id", id).maybeSingle();
  const viagem = (data as ViagemAgenda) ?? null;
  return { viagem, dia: viagem ? paraSite(viagem).dia : "" };
}

/** Grava chaves em `dados` de uma linha (sem perder o que já está lá). */
export async function anotar(admin: Admin, id: number, novos: Record<string, unknown>, tirar: string[] = []) {
  const { data } = await admin.from("reservas").select("dados").eq("id", id).maybeSingle();
  const d: Record<string, unknown> = { ...((data?.dados ?? {}) as Record<string, unknown>), ...novos };
  for (const k of tirar) delete d[k];
  if (!Object.keys(d).some((k) => k.startsWith("_crm"))) d._crm_em = new Date().toISOString();
  await admin.from("reservas").update({ dados: d }).eq("id", id);
}

/** Chave da reserva (link do contrato e do comprovante). Vem da planilha; guardada em _crm_k. */
export async function chaveDaReserva(admin: Admin, linhas: LinhaComId[]): Promise<string> {
  const c = linhas.find((l) => /^Contratante/.test(l.tipo ?? "")) ?? linhas[0];
  if (!c) return "";
  const k = String(c.dados._crm_k ?? "");
  if (k) return k;
  const r = await chavesDaPlanilha([c.codigo]);
  const nova = r[c.codigo];
  if (nova) await anotar(admin, c.id, { _crm_k: nova });
  return nova ?? "";
}

export function chaveConfere(certa: string, recebida: string) {
  if (!certa || !recebida || certa.length !== recebida.length) return false;
  let d = 0;
  for (let i = 0; i < certa.length; i++) d |= certa.charCodeAt(i) ^ recebida.charCodeAt(i);
  return d === 0;
}

/**
 * Muda o status da reserva (todos os passageiros), com as mesmas regras da planilha, e leva para a
 * planilha em segundo plano. Sinal pago/Pago guardam quando foi pago e o prazo de quitação.
 */
export async function mudarStatus(admin: Admin, codigo: string, novo: StatusReserva, por: string, obs?: string): Promise<LinhaComId[]> {
  const linhas = await linhasDaReserva(admin, codigo);
  if (!linhas.length) return linhas;
  const agora = new Date();
  const pago = novo === "Sinal pago" || novo === "Pago";
  let quitar: string | null = null;
  if (pago) {
    const { viagem } = await viagemDa(admin, linhas[0].viagem_id);
    const lim = prazoQuitacao(agora, inicioViagem(viagem, String(linhas[0].dados.Data ?? "")));
    quitar = lim ? lim.toISOString() : null;
  }
  for (const l of linhas) {
    const st = novoStatusDaLinha(l.status, l.tipo, novo);
    const d: Record<string, unknown> = { ...l.dados, Status: st, _crm_status_pendente: novo, _crm_status_em: agora.toISOString(), _crm_status_por: por };
    if (/^Contratante/.test(l.tipo ?? "")) {
      if (pago && !d._crm_pago_em && !String(d["Sinal pago em"] ?? "")) d._crm_pago_em = agora.toISOString();
      if (novo === "Sinal pago" && !d._crm_quitar_ate && !String(d["Quitar até"] ?? "") && quitar) d._crm_quitar_ate = quitar;
      if (obs) d["Observações"] = `${String(d["Observações"] ?? "")} [${obs}]`.trim();
    }
    await admin.from("reservas").update({ status: st, dados: d }).eq("id", l.id);
  }
  after(async () => {
    const p = await statusParaPlanilha(codigo, novo, 25_000);
    if (!p.ok) return;
    for (const l of await linhasDaReserva(admin, codigo)) {
      if (l.dados._crm_status_pendente !== novo) continue;
      await anotar(admin, l.id, { _crm_status_ok: new Date().toISOString() }, ["_crm_status_pendente"]);
    }
  });
  return linhasDaReserva(admin, codigo);
}

// ---------- leitura do comprovante ----------

type Ai = { run: (modelo: string, entrada: object) => Promise<{ response?: string; description?: string }> };
function ai(): Ai | null {
  try {
    return ((getCloudflareContext().env as unknown as { AI?: Ai }).AI ?? null);
  } catch {
    return null;
  }
}
const MODELO_VISAO = "@cf/meta/llama-3.2-11b-vision-instruct";
const PERGUNTA =
  "Este é um comprovante de Pix brasileiro. Responda só com o valor transferido no formato R$ 0,00 e, na linha de baixo, o nome de quem pagou. Se não for um comprovante, responda NAO.";

/** Texto do comprovante: PDF pelo texto do arquivo; imagem pelo modelo de visão da Cloudflare. */
export async function textoDoComprovante(bytes: Uint8Array, tipo: string): Promise<string> {
  try {
    if (tipo === "application/pdf") {
      const { extractText, getDocumentProxy } = await import("unpdf");
      const pdf = await getDocumentProxy(bytes);
      const { text } = await extractText(pdf, { mergePages: true });
      return String(text ?? "");
    }
    const modelo = ai();
    if (!modelo || tipo === "image/heic") return "";
    const entrada = { messages: [{ role: "user", content: PERGUNTA }], image: Array.from(bytes), max_tokens: 60 };
    try {
      const r = await modelo.run(MODELO_VISAO, entrada);
      return String(r.response ?? r.description ?? "");
    } catch (e) {
      // o modelo pede um aceite de licença na primeira vez
      if (/agree/i.test(String(e))) {
        await modelo.run(MODELO_VISAO, { prompt: "agree" });
        const r = await modelo.run(MODELO_VISAO, entrada);
        return String(r.response ?? r.description ?? "");
      }
      throw e;
    }
  } catch {
    return "";
  }
}

export type ComprovanteGuardado = { caminho: string; tipo: string; em: string; por: string; leitura: string; valor: number | null; parte?: Parte };

/** Lê o comprovante e anota a conferência no contratante. */
export async function lerEAnotarComprovante(admin: Admin, codigo: string, caminho: string, bytes: Uint8Array, tipo: string) {
  const texto = await textoDoComprovante(bytes, tipo);
  const linhas = await linhasDaReserva(admin, codigo);
  const c = linhas.find((l) => /^Contratante/.test(l.tipo ?? ""));
  if (!c) return;
  const lista = (Array.isArray(c.dados._crm_comprovantes) ? c.dados._crm_comprovantes : []) as ComprovanteGuardado[];
  const parte = lista.find((x) => x.caminho === caminho)?.parte;
  const conf = conferirValor(valoresDoTexto(texto), numeroBr(c.dados["Sinal (50%)"]), numeroBr(c.dados["Total da reserva"]) || numeroBr(c.total_reserva), parte);
  const nova = lista.map((x) => (x.caminho === caminho ? { ...x, leitura: conf.texto, valor: conf.valor } : x));
  await anotar(admin, c.id, parte === "restante" ? { _crm_comprovantes: nova, _crm_restante_leitura: conf.texto } : { _crm_comprovantes: nova, _crm_comprovante_leitura: conf.texto });
}

export async function guardarArquivo(admin: Admin, caminho: string, bytes: Uint8Array, tipo: string) {
  const { error } = await admin.storage.from(BUCKET).upload(caminho, bytes, { contentType: tipo, upsert: true });
  if (error) throw new Error(error.message);
}

export async function lerArquivo(admin: Admin, caminho: string): Promise<{ bytes: ArrayBuffer; tipo: string } | null> {
  const { data, error } = await admin.storage.from(BUCKET).download(caminho);
  if (error || !data) return null;
  return { bytes: await data.arrayBuffer(), tipo: data.type || "application/octet-stream" };
}

/** Comprovante novo (do site ou do gestor), separado por parte (sinal, restante ou valor total):
 * guarda, confirma o pagamento daquela parte e lê o valor comparando com o valor dela. */
export async function receberComprovante(admin: Admin, codigo: string, bytes: Uint8Array, tipo: string, ext: string, por: string, origem: "site" | "crm", parteDita?: Parte) {
  const linhas = await linhasDaReserva(admin, codigo);
  const c = linhas.find((l) => /^Contratante/.test(l.tipo ?? ""));
  if (!c) return { ok: false as const, motivo: "reserva" };
  if (c.status === "Cancelada" && origem === "site") return { ok: false as const, motivo: "cancelada" };
  const agora = new Date();
  let status = c.status ?? "";
  const quitaJa = /^Valor total/.test(String(c.dados["Pagar agora"] ?? ""));
  const esperandoSinal = status === "Aguardando sinal" || status === "Prazo vencido";
  // restante só existe depois do sinal; antes disso o comprovante é do sinal (ou do total, se escolheu quitar já)
  let parte: Parte = parteDita ?? parteAutomatica(status, quitaJa);
  if (esperandoSinal && parte === "restante") parte = quitaJa ? "total" : "sinal";
  const caminho = `comprovantes/${codigo}/${parte}-${agora.toISOString().replace(/[:.]/g, "-")}.${ext}`;
  await guardarArquivo(admin, caminho, bytes, tipo);
  const lista = (Array.isArray(c.dados._crm_comprovantes) ? c.dados._crm_comprovantes : []) as ComprovanteGuardado[];
  const item: ComprovanteGuardado = { caminho, tipo, em: agora.toISOString(), por, leitura: "Lendo o valor…", valor: null, parte };
  // cada parte tem a sua conferência no banco: o restante novo não desfaz o "sinal conferido"
  await anotar(admin, c.id, parte === "restante" ? { _crm_comprovantes: [...lista, item], _crm_restante_conferido: false, _crm_restante_em: agora.toISOString() } : { _crm_comprovantes: [...lista, item], _crm_pix_conferido: false });

  const quando = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }).format(agora);
  const onde = origem === "site" ? "enviado no site" : "anexado no CRM";
  if (esperandoSinal) {
    const novo: StatusReserva = parte === "sinal" ? "Sinal pago" : "Pago";
    await mudarStatus(admin, codigo, novo, por, `${novo === "Pago" ? "Pagamento total" : "Sinal"} marcado pelo comprovante ${onde} em ${quando}: conferir no Bradesco`);
    status = novo;
  } else if (status === "Sinal pago" && parte !== "sinal") {
    await mudarStatus(admin, codigo, "Pago", por, `Restante marcado como pago pelo comprovante ${onde} em ${quando}: conferir no Bradesco`);
    status = "Pago";
  }
  after(() => lerEAnotarComprovante(admin, codigo, caminho, bytes, tipo));
  return { ok: true as const, status, caminho, parte };
}
