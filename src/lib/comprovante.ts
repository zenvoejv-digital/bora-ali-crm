/** Comprovante do Pix: tipos aceitos e conferência do valor lido com o sinal/total (puro). */
import { brl } from "@/lib/contrato";

export const TIPOS_COMPROVANTE: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/heic": "heic",
  "application/pdf": "pdf",
};
export const MAX_COMPROVANTE = 8 * 1024 * 1024;

/**
 * Tipo do comprovante pelo conteúdo do arquivo (JPG/JPEG, PNG, WEBP, HEIC ou PDF), mesmo quando o
 * celular manda o tipo errado ou vazio ("image/jpg", "application/octet-stream"…). Devolve o tipo certo ou "".
 */
export function tipoDoComprovante(tipoDito: string, bytes: Uint8Array): string {
  const b = bytes;
  const tem = (i: number, ...v: number[]) => v.every((x, j) => b[i + j] === x);
  if (tem(0, 0x25, 0x50, 0x44, 0x46)) return "application/pdf"; // %PDF
  if (tem(0, 0xff, 0xd8, 0xff)) return "image/jpeg";
  if (tem(0, 0x89, 0x50, 0x4e, 0x47)) return "image/png";
  if (tem(0, 0x52, 0x49, 0x46, 0x46) && tem(8, 0x57, 0x45, 0x42, 0x50)) return "image/webp"; // RIFF....WEBP
  if (tem(4, 0x66, 0x74, 0x79, 0x70) && /^(heic|heix|mif1|msf1|hevc)$/.test(String.fromCharCode(...b.slice(8, 12)))) return "image/heic";
  const t = tipoDito.toLowerCase();
  if (t === "image/jpg" || t === "image/pjpeg") return "image/jpeg";
  return TIPOS_COMPROVANTE[t] ? t : "";
}

/** Todos os valores em reais do texto ("R$ 1.300,00", "R$250,00", "Valor: 250,00"). */
export function valoresDoTexto(texto: string): number[] {
  const out = new Set<number>();
  const t = String(texto || "").replace(/ /g, " ");
  const re = /(?:R\$|valor[^\d\n]{0,20})\s*(\d{1,3}(?:[.\s]\d{3})*,\d{2}|\d+,\d{2}|\d+\.\d{2})/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(t))) {
    const s = m[1].replace(/\s/g, "");
    const n = s.includes(",") ? Number(s.replace(/\./g, "").replace(",", ".")) : Number(s);
    if (Number.isFinite(n) && n > 0 && n < 100000) out.add(Math.round(n * 100) / 100);
  }
  return [...out];
}

/** De qual pagamento é o comprovante. */
export const PARTES = ["sinal", "restante", "total"] as const;
export type Parte = (typeof PARTES)[number];
export const NOME_PARTE: Record<Parte, string> = { sinal: "sinal", restante: "restante", total: "valor total" };
export const TITULO_PARTE: Record<Parte, string> = { sinal: "Sinal", restante: "Restante", total: "Valor total" };
export const ehParte = (v: unknown): v is Parte => (PARTES as readonly string[]).includes(String(v));

/** Parte que um comprovante novo paga, pela situação da reserva (quando ninguém disse qual é). */
export function parteAutomatica(status: string, quitaJa: boolean): Parte {
  if (status === "Sinal pago" || status === "Pago") return "restante";
  return quitaJa ? "total" : "sinal";
}

/** Valor esperado de cada parte (restante = total − sinal). */
export function valorDaParte(parte: Parte, sinal: number, total: number): number {
  return Math.round((parte === "sinal" ? sinal : parte === "restante" ? total - sinal : total) * 100) / 100;
}

export type Conferencia = { valor: number | null; confere: Parte | null; texto: string };

/** Juros do cartão de crédito: o valor pago pode passar do valor da parte em até 30%. */
export const JUROS_CARTAO_MAX = 0.3;
const igual = (a: number, b: number) => b > 0 && Math.abs(a - b) < 0.011;
const comJuros = (a: number, b: number, cartao: boolean) => cartao && b > 0 && a > b && a <= b * (1 + JUROS_CARTAO_MAX) + 0.01;
/** "Pagou no cartão" pelo campo Pagamento da reserva. */
export const pagouNoCartao = (pagamento: unknown) => /cart[aã]o/i.test(String(pagamento ?? ""));

function textoJuros(v: number, esperado: number, parte: Parte): string {
  return `✓ ${brl(v)} = ${NOME_PARTE[parte]} (${brl(esperado)}) + juros do cartão (${brl(Math.round((v - esperado) * 100) / 100)}).`;
}

/** Confere o valor lido com o valor da parte que o comprovante paga (e avisa se for de outra parte).
 * No cartão de crédito, aceita o valor com juros (até 30% a mais). */
export function conferirValor(valores: number[], sinal: number, total: number, parte?: Parte, cartao = false): Conferencia {
  if (!valores.length) return { valor: null, confere: null, texto: "Não consegui ler o valor: confira no Bradesco." };
  if (parte) {
    const esperado = valorDaParte(parte, sinal, total);
    for (const v of valores) if (igual(v, esperado)) return { valor: v, confere: parte, texto: `✓ ${brl(v)} confere com o ${NOME_PARTE[parte]}.` };
    for (const outra of PARTES) {
      if (outra === parte) continue;
      const alvo = valorDaParte(outra, sinal, total);
      for (const v of valores) if (igual(v, alvo)) return { valor: v, confere: outra, texto: `⚠ ${brl(v)} é o valor do ${NOME_PARTE[outra]}, mas o comprovante foi enviado como ${NOME_PARTE[parte]} (${brl(esperado)}). Confira no Bradesco.` };
    }
    for (const v of valores) if (comJuros(v, esperado, cartao)) return { valor: v, confere: parte, texto: textoJuros(v, esperado, parte) };
    return { valor: valores[0], confere: null, texto: `⚠ Valor lido ${brl(valores[0])} não bate com o ${NOME_PARTE[parte]} (${brl(esperado)}). Confira no Bradesco.` };
  }
  for (const v of valores) {
    if (igual(v, total)) return { valor: v, confere: "total", texto: `✓ ${brl(v)} confere com o valor total da reserva.` };
    if (igual(v, sinal)) return { valor: v, confere: "sinal", texto: `✓ ${brl(v)} confere com o sinal.` };
    if (igual(v, total - sinal)) return { valor: v, confere: "restante", texto: `✓ ${brl(v)} confere com o restante.` };
  }
  for (const v of valores) {
    if (comJuros(v, total, cartao)) return { valor: v, confere: "total", texto: textoJuros(v, total, "total") };
    if (comJuros(v, sinal, cartao)) return { valor: v, confere: "sinal", texto: textoJuros(v, sinal, "sinal") };
  }
  const v = valores[0];
  return { valor: v, confere: null, texto: `⚠ Valor lido ${brl(v)} não bate com o sinal (${brl(sinal)}), o restante (${brl(total - sinal)}) nem o total (${brl(total)}). Confira no Bradesco.` };
}

/**
 * Pelo valor lido, de qual pagamento é o comprovante: total, sinal (se o sinal ainda não foi pago)
 * ou restante (se o sinal já foi pago). Sem bater com nada, null: o gestor decide.
 */
export function partePeloValor(valores: number[], sinal: number, total: number, sinalPago: boolean, cartao = false): Parte | null {
  const parte: Parte = sinalPago ? "restante" : "sinal";
  const alvo = valorDaParte(parte, sinal, total);
  if (valores.some((v) => igual(v, total))) return "total";
  if (valores.some((v) => igual(v, alvo))) return parte;
  // cartão com juros: o valor maior vem do total; o sinal com juros fica abaixo do total
  if (valores.some((v) => comJuros(v, total, cartao))) return "total";
  if (valores.some((v) => comJuros(v, alvo, cartao) && !(v >= total))) return parte;
  return null;
}

/**
 * Texto da leitura do último comprovante para a lista: com o valor lido, refaz a conferência
 * pelo valor (sinal, restante ou total), de acordo com a situação atual da reserva.
 */
export function leituraAtual(item: { leitura?: string; valor?: number | null; parte?: string } | undefined, status: string, sinal: number, total: number, cartao = false): string {
  if (!item) return "";
  if (item.valor == null || !(total > 0)) return String(item.leitura ?? "");
  // a parte já foi decidida quando o comprovante chegou (sinal e restante podem ter o mesmo valor)
  if (item.parte && ehParte(item.parte)) return conferirValor([item.valor], sinal, total, item.parte, cartao).texto;
  const sinalPago = status === "Sinal pago" || status === "Pago";
  const parte = partePeloValor([item.valor], sinal, total, sinalPago, cartao) ?? partePeloValor([item.valor], sinal, total, !sinalPago, cartao);
  return parte ? conferirValor([item.valor], sinal, total, parte, cartao).texto : conferirValor([item.valor], sinal, total, undefined, cartao).texto;
}

/**
 * Pagamento dividido (ex.: uma parte no Pix e o resto no cartão): nenhum comprovante bate sozinho, mas juntos dão o total.
 * Aceita até 5 centavos de diferença (arredondamento). "" quando a soma não fecha.
 */
export function conferirSoma(itens: { valor?: number | null }[], total: number): string {
  if (itens.length < 2 || !(total > 0) || itens.some((x) => !(Number(x.valor) > 0))) return "";
  const soma = Math.round(itens.reduce((s, x) => s + Number(x.valor), 0) * 100) / 100;
  return Math.abs(soma - total) < 0.051 ? `✓ Os ${itens.length} comprovantes somam ${brl(soma)} e fecham o valor total (${brl(total)}).` : "";
}

/**
 * O sinal desta reserva já foi pago? "Aguardando sinal" quer dizer que não, mesmo que tenha sobrado uma data antiga;
 * pagamento desfeito (comprovante errado apagado) só volta a valer com um pagamento novo.
 */
export function sinalJaPago(status: string | null, d: Record<string, unknown>): boolean {
  if (status === "Sinal pago" || status === "Pago") return true;
  if (status === "Aguardando sinal") return false;
  return !!d._crm_pago_em || (!!String(d["Sinal pago em"] ?? "") && !d._crm_pagamento_desfeito);
}

type Item = { caminho: string; parte?: string; leitura: string };
/** Situação de antes do comprovante, se era só ele que sustentava a atual ("" = apagar não mexe no pagamento). */
export function situacaoSemComprovante(lista: Item[], caminho: string, status: string): "" | "Aguardando sinal" | "Sinal pago" {
  const x = lista.find((i) => i.caminho === caminho);
  const resto = lista.filter((i) => i !== x);
  const tem = (...p: Parte[]) => resto.some((i) => p.includes(i.parte as Parte));
  if (!x || !ehParte(x.parte) || tem("total")) return "";
  if (x.parte === "restante") return status === "Pago" && !tem("restante") ? "Sinal pago" : "";
  if (x.parte === "sinal") return status === "Sinal pago" && !tem("sinal") ? "Aguardando sinal" : "";
  if (status !== "Pago" || (tem("sinal") && tem("restante"))) return "";
  return tem("sinal") ? "Sinal pago" : "Aguardando sinal";
}

/** O que muda nos dados do contratante ao tirar um comprovante: conferência, leitura e o aviso "você decide". */
export function dadosSemComprovante<T extends Item>(d: Record<string, unknown>, lista: T[], caminho: string): { novos: Record<string, unknown>; tirar: string[] } {
  const x = lista.find((i) => i.caminho === caminho);
  const resto = lista.filter((i) => i !== x);
  const novos: Record<string, unknown> = { _crm_comprovantes: resto };
  const tirar: string[] = [];
  const outros = (restante: boolean) => resto.filter((i) => (i.parte === "restante") === restante);
  if (x?.parte === "restante") {
    if (outros(true).length) novos._crm_restante_leitura = outros(true).at(-1)!.leitura;
    else tirar.push("_crm_restante_conferido", "_crm_restante_conferido_por", "_crm_restante_conferido_em", "_crm_restante_em", "_crm_restante_leitura");
  } else if (outros(false).length) novos._crm_comprovante_leitura = outros(false).at(-1)!.leitura;
  else tirar.push("_crm_pix_conferido", "_crm_pix_conferido_por", "_crm_pix_conferido_em", "_crm_comprovante_leitura");
  if (d._crm_decidir === "gestor") {
    const pendente = resto.filter((i) => !ehParte(i.parte)).at(-1);
    if (pendente) novos._crm_decidir_texto = `Comprovante a decidir: ${pendente.leitura}`;
    else tirar.push("_crm_decidir", "_crm_decidir_texto");
  }
  return { novos, tirar };
}
