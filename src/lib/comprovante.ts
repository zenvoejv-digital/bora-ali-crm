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

export type Conferencia = { valor: number | null; confere: "sinal" | "total" | null; texto: string };

export function conferirValor(valores: number[], sinal: number, total: number): Conferencia {
  const igual = (a: number, b: number) => b > 0 && Math.abs(a - b) < 0.011;
  for (const v of valores) {
    if (igual(v, total)) return { valor: v, confere: "total", texto: `✓ ${brl(v)} confere com o valor total da reserva.` };
    if (igual(v, sinal)) return { valor: v, confere: "sinal", texto: `✓ ${brl(v)} confere com o sinal.` };
  }
  if (!valores.length) return { valor: null, confere: null, texto: "Não consegui ler o valor: confira no Bradesco." };
  const v = valores[0];
  return { valor: v, confere: null, texto: `⚠ Valor lido ${brl(v)} não bate com o sinal (${brl(sinal)}) nem com o total (${brl(total)}). Confira no Bradesco.` };
}
