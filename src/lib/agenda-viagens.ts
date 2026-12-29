import "server-only";

import { dataAproximada } from "@/lib/reservas";
import type { ViagemAgenda } from "@/lib/recomendacao";
import { agendaPublica } from "@/lib/viagens-servidor";
import { paraSite } from "@/lib/viagens";
import { formatoData } from "@/lib/intl";

/**
 * Agenda de viagens à venda: a mesma que o site mostra.
 * 1º a agenda do próprio CRM (tabela viagens); depois a planilha (?acao=agenda); por último o data.js do site.
 */
const PLANILHA_URL =
  process.env.AGENDA_PLANILHA_URL ??
  "https://script.google.com/macros/s/AKfycbxc8vTkj2fgipQoBu_R_DjonauV-8KmSXYLSwz6M9lfm1_3h4QNbC7-02L4H7DovIWM7A/exec";
const SITE_DATA_JS = process.env.AGENDA_SITE_DATA_URL ?? "https://boraaliexcursoes.com.br/assets/js/data.js";

type Bruta = { id?: unknown; data?: unknown; destino?: unknown; categoria?: unknown; valor?: unknown; local?: unknown };

function limpar(lista: Bruta[], agora: Date): ViagemAgenda[] {
  return lista
    .filter((v) => v && v.id && v.destino && v.data)
    .map((v) => ({
      id: String(v.id),
      data: String(v.data),
      destino: String(v.destino).trim(),
      categoria: String(v.categoria || "passeios"),
      valor: Number(v.valor) || 0,
      local: v.local ? String(v.local) : undefined,
    }))
    // só o que ainda não aconteceu (a data "30 e 31/01" usa o último dia citado no primeiro "dd/mm")
    .filter((v) => dataAproximada(v.data, agora) >= agora.getTime() - 86_400_000)
    .sort((a, b) => dataAproximada(a.data, agora) - dataAproximada(b.data, agora));
}

export async function carregarAgendaViagens(agora = new Date()): Promise<{ viagens: ViagemAgenda[]; fonte: "crm" | "planilha" | "site" | "nenhuma" }> {
  try {
    const hoje = formatoData("en-CA", { timeZone: "America/Sao_Paulo" }).format(agora);
    const r = await agendaPublica(hoje);
    if (r && r.viagens.length) {
      return {
        fonte: "crm",
        viagens: r.viagens.map((v) => {
          const s = paraSite(v);
          return { id: s.id, data: s.data, destino: s.destino, categoria: s.categoria, valor: s.valor, local: s.local || undefined };
        }),
      };
    }
  } catch {
    /* tenta a planilha */
  }
  try {
    const url = PLANILHA_URL + (PLANILHA_URL.includes("?") ? "&" : "?") + "acao=agenda";
    const r = await fetch(url, { next: { revalidate: 600 }, redirect: "follow" });
    if (r.ok) {
      const d = (await r.json()) as { ok?: boolean; viagens?: Bruta[] };
      if (d?.ok && Array.isArray(d.viagens) && d.viagens.length) return { viagens: limpar(d.viagens, agora), fonte: "planilha" };
    }
  } catch {
    /* tenta o site */
  }
  try {
    const r = await fetch(SITE_DATA_JS, { next: { revalidate: 600 } });
    if (r.ok) {
      const js = await r.text();
      const ini = js.indexOf("window.BORA_VIAGENS");
      const abre = js.indexOf("[", ini);
      const fecha = js.indexOf("\n];", abre);
      if (ini >= 0 && abre > 0 && fecha > abre) {
        const lista = JSON.parse(js.slice(abre, fecha + 2).replace(/,\s*\]$/, "]")) as Bruta[];
        return { viagens: limpar(lista, agora), fonte: "site" };
      }
    }
  } catch {
    /* sem agenda */
  }
  return { viagens: [], fonte: "nenhuma" };
}
