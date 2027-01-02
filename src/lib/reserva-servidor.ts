import "server-only";
import { lerLinhasVaga, usaVaga } from "@/lib/viagens";

import { after } from "next/server";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { createAdminClient } from "@/lib/supabase/admin";
import { chavesDaPlanilha, prazoParaPlanilha, statusParaPlanilha } from "@/lib/planilha";
import { novoStatusDaLinha, type StatusReserva } from "@/lib/reserva-site";
import { brl, inicioViagem, lerDataBr, numeroBr, prazoQuitacao, quitarAte, viagemEmCima, type LinhaReserva } from "@/lib/contrato";
import { conferirValor, valoresDoTexto, pagouNoCartao, partePeloValor, sinalJaPago, situacaoSemComprovante, dadosSemComprovante, NOME_PARTE, type Parte } from "@/lib/comprovante";
import { paraSite, type ViagemAgenda } from "@/lib/viagens";
import { formatoData } from "@/lib/intl";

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
      if (pago && !d._crm_pago_em && (!String(d["Sinal pago em"] ?? "") || d._crm_pagamento_desfeito)) d._crm_pago_em = agora.toISOString();
      if (pago) delete d._crm_pagamento_desfeito;
      if (novo === "Sinal pago" && !d._crm_quitar_ate && !String(d["Quitar até"] ?? "") && quitar) d._crm_quitar_ate = quitar;
      if (obs) d["Observações"] = `${String(d["Observações"] ?? "")} [${obs}]`.trim();
      // decidido (pago, novo prazo, cancelada): sai o aviso "você decide"
      if (por !== "automático") {
        delete d._crm_decidir;
        delete d._crm_decidir_texto;
      }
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
      // cópia: o leitor de PDF "transfere" o buffer e deixaria o arquivo original vazio
      const pdf = await getDocumentProxy(new Uint8Array(bytes));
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
  const conf = conferirValor(valoresDoTexto(texto), numeroBr(c.dados["Sinal (50%)"]), numeroBr(c.dados["Total da reserva"]) || numeroBr(c.total_reserva), parte, pagouNoCartao(c.dados.Pagamento));
  const nova = lista.map((x) => (x.caminho === caminho ? { ...x, leitura: conf.texto, valor: conf.valor } : x));
  await anotar(admin, c.id, parte === "restante" ? { _crm_comprovantes: nova, _crm_restante_leitura: conf.texto } : { _crm_comprovantes: nova, _crm_comprovante_leitura: conf.texto });
}

/**
 * A reserva ainda cabe na viagem? Sem limite de vagas, cabe. Conta todos os passageiros dela, menos criança de colo
 * (vale também para reserva vencida ou cancelada que vai voltar), mais os `extras` que vão entrar.
 */
export async function cabeNaViagem(admin: Admin, viagemId: string | null, codigo: string, extras = 0): Promise<boolean> {
  if (!viagemId) return true;
  const { data: v } = await admin.from("viagens").select("vagas").eq("id", viagemId).maybeSingle();
  if (!v?.vagas || v.vagas <= 0) return true;
  const ls = await lerLinhasVaga(
    (campos) => admin.from("reservas").select(campos).eq("viagem_id", viagemId),
    (campos) => admin.from("viagens").select(campos).eq("id", viagemId),
  );
  const daReserva = ls.filter((l) => l.codigo === codigo);
  // voltando a reserva inteira, as linhas canceladas voltam junto; incluindo alguém, só quem está ativo conta
  const precisa = daReserva.filter((l) => usaVaga(extras ? l : { ...l, status: "" })).length + extras;
  return ls.filter((l) => l.codigo !== codigo && usaVaga(l)).length + precisa <= v.vagas;
}

/** Fim do dia (horário de Brasília) de uma data AAAA-MM-DD. */
function fimDoDia(dataISO: string): string {
  return new Date(`${dataISO}T23:59:00-03:00`).toISOString();
}

/** Novo prazo para a reserva com prazo vencido (ou a vencer): antes do sinal, prazo do sinal; com sinal pago, prazo para quitar. */
export async function novoPrazo(admin: Admin, codigo: string, dataISO: string, por: string): Promise<{ ok: boolean; mensagem: string }> {
  const linhas = await linhasDaReserva(admin, codigo);
  const c = linhas.find((l) => /^Contratante/.test(l.tipo ?? ""));
  if (!c) return { ok: false, mensagem: "Reserva não encontrada." };
  if (c.status === "Pago") return { ok: false, mensagem: "A reserva está paga: não tem prazo para mudar." };
  if ((c.status === "Prazo vencido" || c.status === "Cancelada") && !(await cabeNaViagem(admin, c.viagem_id, codigo)))
    return { ok: false, mensagem: "A viagem está lotada: não dá para voltar com essa reserva sem liberar vaga." };
  const quando = fimDoDia(dataISO);
  if (Date.parse(quando) < Date.now()) return { ok: false, mensagem: "Escolha uma data de hoje em diante." };
  const sinalPago = sinalJaPago(c.status, c.dados);
  const dataBr = dataISO.split("-").reverse().join("/");
  if (sinalPago) {
    await anotar(admin, c.id, { _crm_quitar_ate: quando, _crm_prazo_por: por }, ["_crm_decidir", "_crm_decidir_texto"]);
    if (c.status !== "Sinal pago") await mudarStatus(admin, codigo, "Sinal pago", por, `Novo prazo para quitar: ${dataBr}`);
    after(() => prazoParaPlanilha(codigo, { quitar: quando }));
    return { ok: true, mensagem: `Prazo para quitar: ${dataBr}. Reserva em andamento (sinal pago).` };
  }
  await anotar(admin, c.id, { _crm_prazo: quando, _crm_prazo_por: por }, ["_crm_decidir", "_crm_decidir_texto"]);
  if (c.status !== "Aguardando sinal") await mudarStatus(admin, codigo, "Aguardando sinal", por, `Novo prazo para o sinal: ${dataBr}`);
  after(() => prazoParaPlanilha(codigo, { sinal: quando }));
  return { ok: true, mensagem: `Prazo do sinal: ${dataBr}. Reserva em andamento (aguardando sinal).` };
}

/** Reserva perdida: sai do CRM (arquivos incluídos). A planilha guarda a linha como "Cancelada" e não traz de volta. */
export async function excluirReservaPerdida(admin: Admin, codigo: string, por: string): Promise<{ ok: boolean; mensagem: string }> {
  const linhas = await linhasDaReserva(admin, codigo);
  const c = linhas.find((l) => /^Contratante/.test(l.tipo ?? "")) ?? linhas[0];
  if (!c) return { ok: false, mensagem: "Reserva não encontrada." };
  if (c.status === "Pago" || c.status === "Sinal pago") return { ok: false, mensagem: "Reserva com pagamento confirmado não é excluída como perdida." };
  const resumo = { nome: c.nome, viagem: c.viagem_id, destino: c.dados.Destino ?? null, data: c.dados.Data ?? null, total: c.total_reserva, status: c.status, passageiros: linhas.map((l) => l.nome) };
  const { error: e1 } = await admin.from("reservas_excluidas").upsert({ codigo, por, motivo: "perdida", resumo });
  if (e1) return { ok: false, mensagem: "Não foi possível excluir agora." };
  // cópia de segurança: a planilha marca como Cancelada (a linha fica lá, o banco não traz de volta)
  await statusParaPlanilha(codigo, "Cancelada", 20_000).catch(() => null);
  const arquivos: string[] = [];
  for (const l of linhas) {
    const comps = Array.isArray(l.dados._crm_comprovantes) ? (l.dados._crm_comprovantes as { caminho?: string }[]) : [];
    for (const x of comps) if (x.caminho) arquivos.push(x.caminho);
    if (typeof l.dados._crm_contrato_arquivo === "string") arquivos.push(l.dados._crm_contrato_arquivo);
  }
  if (arquivos.length) await admin.storage.from(BUCKET).remove(arquivos);
  const { error } = await admin.from("reservas").delete().eq("codigo", codigo);
  if (error) return { ok: false, mensagem: "Não foi possível excluir agora." };
  return { ok: true, mensagem: `Reserva ${codigo} excluída. A vaga voltou para o site.` };
}

export async function guardarArquivo(admin: Admin, caminho: string, bytes: Uint8Array, tipo: string) {
  if (!bytes.byteLength) throw new Error("arquivo vazio");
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
  // reserva perdida (prazo vencido ou cancelada) volta com o comprovante certo, sem refazer o cadastro
  const agora = new Date();
  let status = c.status ?? "";
  const sinalPago = sinalJaPago(status, c.dados);

  // 1º lê o valor: é ele que diz se foi o sinal, o restante ou a viagem toda
  const texto = await Promise.race([textoDoComprovante(bytes, tipo), new Promise<string>((ok) => setTimeout(() => ok(""), 25_000))]).catch(() => "");
  const valores = valoresDoTexto(texto);
  const sinal = numeroBr(c.dados["Sinal (50%)"]);
  const total = numeroBr(c.dados["Total da reserva"]) || numeroBr(c.total_reserva);
  const cartao = pagouNoCartao(c.dados.Pagamento);
  const achou = partePeloValor(valores, sinal, total, sinalPago, cartao);
  // valor não bateu (ou não deu para ler): vale a parte que o gestor escolheu no CRM; senão, o gestor decide
  const escolhida = !achou && origem === "crm" && parteDita ? parteDita : null;
  // viagem a 10 dias ou menos: metade do valor não confirma sozinha, o gestor decide (quem reservou com sinal antes disso segue igual)
  const aVista = /^Valor total/.test(String(c.dados["Pagar agora"] ?? ""));
  const soMetade = origem === "site" && aVista && achou === "sinal" && viagemEmCima(inicioViagem(null, String(c.dados.Data ?? ""), agora), agora);
  const parte: Parte | undefined = soMetade ? undefined : achou ?? escolhida ?? undefined;
  const lido = conferirValor(valores, sinal, total, parte, cartao);
  const conf = soMetade ? { ...lido, confere: null, texto: `⚠ Pagou só ${brl(lido.valor ?? sinal)} de ${brl(total)}: faltam 10 dias ou menos e a reserva é à vista. Cobre a diferença.` } : lido;

  const caminho = `comprovantes/${codigo}/${parte ?? "pagamento"}-${agora.toISOString().replace(/[:.]/g, "-")}.${ext}`;
  await guardarArquivo(admin, caminho, bytes, tipo);
  const lista = (Array.isArray(c.dados._crm_comprovantes) ? c.dados._crm_comprovantes : []) as ComprovanteGuardado[];
  const item: ComprovanteGuardado = { caminho, tipo, em: agora.toISOString(), por, leitura: conf.texto, valor: conf.valor, parte };
  const quando = formatoData("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }).format(agora);
  const onde = origem === "site" ? "enviado no site" : "anexado no CRM";

  if (!parte) {
    // em andamento: o gestor vê o valor lido e escolhe (sinal pago, pago, novo prazo ou perdida)
    await anotar(admin, c.id, {
      _crm_comprovantes: [...lista, item],
      _crm_comprovante_leitura: conf.texto,
      _crm_decidir: "gestor",
      _crm_decidir_texto: `Comprovante ${onde} em ${quando}: ${conf.texto}`,
    });
    return { ok: true as const, status, caminho, parte: undefined, leitura: conf.texto };
  }

  // cada parte tem a sua conferência no banco: o restante novo não desfaz o "sinal conferido"
  await anotar(
    admin,
    c.id,
    parte === "restante"
      ? { _crm_comprovantes: [...lista, item], _crm_restante_conferido: false, _crm_restante_em: agora.toISOString(), _crm_restante_leitura: conf.texto }
      : { _crm_comprovantes: [...lista, item], _crm_pix_conferido: false, _crm_comprovante_leitura: conf.texto },
    ["_crm_decidir", "_crm_decidir_texto"],
  );
  const valorTxt = conf.valor != null ? ` de ${conf.valor.toFixed(2).replace(".", ",")}` : "";
  const novo: StatusReserva | null = parte === "sinal" ? (sinalPago ? null : "Sinal pago") : status === "Pago" ? null : "Pago";
  const voltando = status === "Prazo vencido" || status === "Cancelada";
  if (novo && novo !== status && voltando && !(await cabeNaViagem(admin, c.viagem_id, codigo))) {
    // a vaga foi ocupada por outra pessoa enquanto estava vencida: o gestor decide (vaga extra, lista de espera, devolver)
    await anotar(admin, c.id, {
      _crm_decidir: "gestor",
      _crm_decidir_texto: `Comprovante ${onde} em ${quando}: ${conf.texto} Mas a viagem está lotada: a reserva não voltou sozinha.`,
    });
    return { ok: true as const, status, caminho, parte: undefined, leitura: `${conf.texto} A viagem está lotada: a reserva não voltou sozinha.` };
  }
  if (novo && novo !== status) {
    await mudarStatus(admin, codigo, novo, por, `${NOME_PARTE[parte][0].toUpperCase()}${NOME_PARTE[parte].slice(1)} pago: comprovante${valorTxt} ${onde} em ${quando}${achou ? " (valor lido)" : ""}${status === "Prazo vencido" ? ", depois do prazo" : status === "Cancelada" ? ", reserva estava cancelada e voltou" : ""}: conferir no Bradesco`);
    status = novo;
  }
  return { ok: true as const, status, caminho, parte, leitura: conf.texto };
}

const amanhaSP = () => formatoData("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(Date.now() + 86_400_000));

/**
 * Comprovante colocado errado: sai da reserva e o arquivo é apagado (fica anotado quem apagou). Com "voltar",
 * a situação volta à de antes dele, com prazo até amanhã se o antigo já passou, para a vaga não cair na hora.
 */
export async function apagarComprovante(admin: Admin, codigo: string, caminho: string, voltar: boolean, por: string): Promise<{ ok: boolean; mensagem: string }> {
  const linhas = await linhasDaReserva(admin, codigo);
  const c = linhas.find((l) => /^Contratante/.test(l.tipo ?? ""));
  const lista = (Array.isArray(c?.dados._crm_comprovantes) ? c?.dados._crm_comprovantes : []) as ComprovanteGuardado[];
  const x = lista.find((i) => i.caminho === caminho);
  if (!c || !x) return { ok: false, mensagem: "Comprovante não encontrado. Atualize a página." };
  const destino = voltar ? situacaoSemComprovante(lista, caminho, c.status ?? "") : "";
  if (voltar && !destino) return { ok: false, mensagem: "A situação da reserva mudou. Atualize a página e confira." };

  const { novos, tirar } = dadosSemComprovante(c.dados, lista, caminho);
  const antigos = Array.isArray(c.dados._crm_comprovantes_apagados) ? c.dados._crm_comprovantes_apagados.slice(-19) : [];
  const registro = { em: new Date().toISOString(), por, anexado_em: x.em, anexado_por: x.por, parte: x.parte ?? "", valor: x.valor, situacao: c.status ?? "", voltou_para: destino };
  const dados: Record<string, unknown> = { ...c.dados, ...novos, _crm_comprovantes_apagados: [...antigos, registro] };
  for (const k of tirar) delete dados[k];
  const { error } = await admin.from("reservas").update({ dados }).eq("id", c.id);
  if (error) return { ok: false, mensagem: "Não foi possível apagar agora. Tente de novo." };
  await admin.storage.from(BUCKET).remove([caminho]);

  if (!destino) return { ok: true, mensagem: `Comprovante apagado. A situação continua: ${c.status ?? "—"}.` };
  await mudarStatus(admin, codigo, destino, por, `Comprovante do ${x.parte ? NOME_PARTE[x.parte] : "pagamento"} apagado (colocado errado)`);
  let prazo = "";
  if (destino === "Aguardando sinal") {
    await anotar(admin, c.id, { _crm_pagamento_desfeito: new Date().toISOString() }, ["_crm_pago_em", "_crm_quitar_ate"]);
    const p = String(c.dados._crm_prazo ?? "") ? new Date(String(c.dados._crm_prazo)) : lerDataBr(c.dados["Prazo do sinal"]);
    if (!p || p.getTime() < Date.now()) prazo = (await novoPrazo(admin, codigo, amanhaSP(), por)).mensagem;
  } else {
    const p = quitarAte(c.dados);
    if (p && p.getTime() < Date.now()) prazo = (await novoPrazo(admin, codigo, amanhaSP(), por)).mensagem;
  }
  return { ok: true, mensagem: `Comprovante apagado. Situação: ${destino}.${prazo ? ` ${prazo}` : ""}` };
}
