/**
 * Pix copia e cola (BR Code estático) com valor, igual ao do site (assets/js/main.js pixCopiaECola).
 * Recebedor: Bora Ali Excursões (CNPJ, cai direto no Bradesco). Puro.
 */
import { formatoNumero } from "@/lib/intl";
export const PIX = { chave: "31895417000193", nome: "BORA ALI EXCURSOES", cidade: "SALTO" };

const semAcento = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9 ]/g, "").toUpperCase();
const campo = (id: string, v: string) => `${id}${String(v.length).padStart(2, "0")}${v}`;

export function chavePixTexto(): string {
  const c = PIX.chave;
  if (/^\d{14}$/.test(c)) return `CNPJ ${c.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5")}`;
  return c;
}

/** `txid`: código da reserva (com "R" no fim para o restante, como no site). */
export function pixCopiaECola(valor: number, txid: string): string {
  const payload =
    campo("00", "01") +
    campo("26", campo("00", "br.gov.bcb.pix") + campo("01", PIX.chave)) +
    campo("52", "0000") + campo("53", "986") + campo("54", valor.toFixed(2)) + campo("58", "BR") +
    campo("59", semAcento(PIX.nome).slice(0, 25)) +
    campo("60", semAcento(PIX.cidade).slice(0, 15)) +
    campo("62", campo("05", (txid || "***").replace(/[^A-Za-z0-9]/g, "").slice(0, 25))) + "6304";
  let crc = 0xffff;
  for (let i = 0; i < payload.length; i++) {
    crc ^= payload.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return payload + crc.toString(16).toUpperCase().padStart(4, "0");
}

/** Bloco para a mensagem de WhatsApp: valor, código copia e cola e a chave. */
export function blocoPix(valor: number, txid: string): string {
  if (!(valor > 0)) return "";
  return `\n\n*Pix copia e cola (${formatoNumero("pt-BR", { style: "currency", currency: "BRL" }).format(valor)}):*\n${pixCopiaECola(Math.round(valor * 100) / 100, txid)}\n\n_No app do banco: Pix › Pix copia e cola. Ou use a chave ${chavePixTexto()}._`;
}
