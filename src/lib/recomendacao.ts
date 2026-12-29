/**
 * Viagem recomendada e mensagens de reativação.
 * Mesma regra do painel dos gestores na planilha (recomendar_ / mensagemRecomendacao_ no Apps Script):
 * categoria que o cliente mais faz → primeira viagem da agenda nessa categoria a um destino que ele ainda não fez.
 */
import { normalizar } from "@/lib/filtro-clientes";
import type { Risco } from "@/lib/clientes-risco";
import { formatoNumero } from "@/lib/intl";

export type ViagemAgenda = {
  id: string;
  data: string; // "02/01", "30 e 31/01"
  destino: string;
  categoria: string; // fds | praia | parques | natureza | passeios
  valor: number;
  local?: string;
};

export const NOME_CATEGORIA: Record<string, string> = {
  fds: "Fins de semana",
  praia: "Praias",
  parques: "Parques",
  natureza: "Natureza",
  passeios: "Passeios",
};

const ORDEM_PADRAO = ["praia", "parques", "natureza", "passeios", "fds"];

/** Categorias que o cliente mais faz, pelo nome do destino das viagens dele, da mais frequente para a menos. */
export function categoriasPreferidas(destinosFeitos: string[], agenda: ViagemAgenda[]): string[] {
  const catDoDestino = new Map<string, string>();
  for (const v of agenda) catDoDestino.set(normalizar(v.destino), v.categoria);
  const conta = new Map<string, number>();
  for (const d of destinosFeitos) {
    const n = normalizar(d);
    // "Boracéia" bate com "Boracéia / Bertioga" e vice-versa
    let cat = catDoDestino.get(n);
    if (!cat) for (const [k, c] of catDoDestino) if (k && n && (k.includes(n) || n.includes(k))) { cat = c; break; }
    if (cat) conta.set(cat, (conta.get(cat) ?? 0) + 1);
  }
  return [...conta.entries()].sort((a, b) => b[1] - a[1]).map(([c]) => c);
}

function jaFez(destino: string, feitos: string[]) {
  const n = normalizar(destino);
  return feitos.some((f) => {
    const k = normalizar(f);
    return k === n || (k.length > 3 && (k.includes(n) || n.includes(k)));
  });
}

export function recomendar(agenda: ViagemAgenda[], destinosFeitos: string[]): ViagemAgenda | null {
  if (!agenda.length) return null;
  const ordem = categoriasPreferidas(destinosFeitos, agenda);
  for (const c of ORDEM_PADRAO) if (!ordem.includes(c)) ordem.push(c);
  for (const cat of ordem) {
    const v = agenda.find((x) => x.categoria === cat && !jaFez(x.destino, destinosFeitos));
    if (v) return v;
  }
  return agenda[0];
}

/** Faixas de tempo desde a última viagem, para agrupar a campanha. */
export type Faixa = "recentes" | "atencao" | "risco" | "perdidos" | "sem-viagens";
export const FAIXAS: { id: Faixa; nome: string; descricao: string }[] = [
  { id: "recentes", nome: "Viajaram há até 90 dias", descricao: "Novos e ativos" },
  { id: "atencao", nome: "91 a 180 dias", descricao: "Atenção" },
  { id: "risco", nome: "181 a 365 dias", descricao: "Em risco: ainda lembram da Bora Ali" },
  { id: "perdidos", nome: "Mais de 1 ano", descricao: "Perdidos: reconquistar" },
  { id: "sem-viagens", nome: "Nunca viajaram", descricao: "Cadastro sem viagem" },
];

export function faixaDoRisco(r: Risco): Faixa {
  if (r === "Novo" || r === "Ativo") return "recentes";
  if (r === "Atenção") return "atencao";
  if (r === "Em risco") return "risco";
  if (r === "Perdido") return "perdidos";
  return "sem-viagens";
}

const brl = (v: number) => formatoNumero("pt-BR", { style: "currency", currency: "BRL" }).format(v);

/** Modelo padrão com variáveis entre chaves; a equipe pode editar o texto antes de enviar. */
export function modeloPadrao(faixa: Faixa): string {
  const abre = faixa === "recentes" || faixa === "sem-viagens" ? "Oi, {nome}! Tudo bem? 🧡" : "Oi, {nome}! Que saudade de você nas nossas viagens! 🧡";
  const ponte = faixa === "sem-viagens" ? " Separamos uma viagem que é a sua cara:" : " Como você curtiu {ultimo_destino}, separamos uma que é a sua cara:";
  return `${abre}${ponte} *{destino}* em {data}, por {valor} por pessoa. Quer que eu reserve sua vaga? — Bora Ali Excursões`;
}

export const VARIAVEIS = ["{nome}", "{ultimo_destino}", "{destino}", "{data}", "{valor}"] as const;

export function aplicarModelo(
  modelo: string,
  v: { nome: string; ultimoDestino: string | null; viagem: ViagemAgenda },
): string {
  const primeiro = (v.nome ?? "").trim().split(/\s+/)[0] ?? "";
  const nome = primeiro ? primeiro.charAt(0).toUpperCase() + primeiro.slice(1).toLowerCase() : "";
  return modelo
    .replaceAll("{nome}", nome)
    // sem último destino, a frase do modelo padrão vira uma ponte neutra
    .replace(
      /Como você curtiu \{ultimo_destino\}, separamos uma que é a sua cara:/g,
      v.ultimoDestino ? `Como você curtiu ${v.ultimoDestino}, separamos uma que é a sua cara:` : "Separamos uma viagem que é a sua cara:",
    )
    .replaceAll("{ultimo_destino}", v.ultimoDestino ?? "a última viagem")
    .replaceAll("{destino}", v.viagem.destino)
    .replaceAll("{data}", v.viagem.data)
    .replaceAll("{valor}", brl(v.viagem.valor))
    .replace(/ {2,}/g, " ");
}
