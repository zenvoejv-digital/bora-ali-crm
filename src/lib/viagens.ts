/** Agenda de viagens (puro: roda no servidor e no navegador). Mesmo formato que o site usava da planilha. */
import { normalizarEmbarques } from "@/lib/embarques";
import { ehDeColo } from "@/lib/preco-passageiro";

export const CATEGORIAS = ["fds", "praia", "parques", "natureza", "passeios"] as const;
export type Categoria = (typeof CATEGORIAS)[number];
export const NOME_CATEGORIA_VIAGEM: Record<Categoria, string> = {
  fds: "Fim de semana",
  praia: "Praia",
  parques: "Parques",
  natureza: "Natureza",
  passeios: "Passeios",
};

export const MESES_NOME = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
const MESES_ABREV = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const DIAS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];

export type FaixaCrianca = { de: number; ate: number; valor?: number; percentual?: number };

/** Linha da tabela public.viagens. */
export type ViagemAgenda = {
  id: string;
  data_ida: string;
  data_volta: string | null;
  data_texto: string | null;
  dia: string | null;
  destino: string;
  categoria: Categoria;
  valor: number;
  obs: string | null;
  selo: string | null;
  mes: string | null;
  cena: string | null;
  vagas: number | null;
  ativo: boolean;
  local: string | null;
  embarques: string[];
  criancas_isenta_ate: number | null;
  criancas_faixas: FaixaCrianca[];
  criancas_aviso: string | null;
  fotos: string[];
  descricao: string | null;
  inclusos: string | null;
  nao_inclusos: string | null;
  grupo_minimo: number | null;
  horario_saida: string | null;
  horario_retorno: string | null;
  curiosidades: string | null;
};

/** O que o site recebe (igual ao que a planilha mandava). */
export type ViagemSite = {
  id: string;
  data: string;
  dia: string;
  destino: string;
  categoria: string;
  valor: number;
  obs: string;
  selo: string;
  mes: string;
  cena: string;
  vagas: number | null;
  local: string;
  embarques: string[];
  fotos: string[];
  descricao: string;
  inclusos?: string;
  naoInclusos?: string;
  grupoMinimo?: number;
  horarioSaida?: string;
  horarioRetorno?: string;
  curiosidades?: string;
  /** datas completas (AAAA-MM-DD), para o site escrever ida e volta */
  dataIda?: string;
  dataVolta?: string;
  criancas?: { isentaAte: number | null; faixas: FaixaCrianca[]; aviso: string };
};

const pad = (n: number) => String(n).padStart(2, "0");
/** "2026-01-30" → Date ao meio-dia UTC (não muda de dia com fuso). */
const dataDe = (iso: string) => new Date(`${iso}T12:00:00Z`);

export function dataTextoAuto(ida: string, volta?: string | null): string {
  const a = dataDe(ida);
  const da = a.getUTCDate(), ma = a.getUTCMonth() + 1;
  if (!volta || volta === ida) return `${pad(da)}/${pad(ma)}`;
  const b = dataDe(volta);
  const db = b.getUTCDate(), mb = b.getUTCMonth() + 1;
  const dias = Math.round((b.getTime() - a.getTime()) / 86400000);
  if (ma === mb) return dias === 1 ? `${pad(da)} e ${pad(db)}/${pad(mb)}` : `${pad(da)} a ${pad(db)}/${pad(mb)}`;
  return dias === 1 ? `${pad(da)}/${pad(ma)} e ${pad(db)}/${pad(mb)}` : `${pad(da)}/${pad(ma)} a ${pad(db)}/${pad(mb)}`;
}

export function diaAuto(ida: string, volta?: string | null): string {
  const a = DIAS[dataDe(ida).getUTCDay()];
  if (!volta || volta === ida) return a;
  return `${a} a ${DIAS[dataDe(volta).getUTCDay()]}`;
}

export const mesAuto = (ida: string) => MESES_NOME[dataDe(ida).getUTCMonth()];

export function slugTexto(t: string): string {
  return t
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** Mesmo estilo dos ids da planilha: "ilhabela-jan-02". */
export function idSugerido(destino: string, ida: string): string {
  const d = dataDe(ida);
  return `${slugTexto(destino).slice(0, 60) || "viagem"}-${MESES_ABREV[d.getUTCMonth()]}-${pad(d.getUTCDate())}`;
}

export const viagemPassou = (v: Pick<ViagemAgenda, "data_ida" | "data_volta">, hoje: string) => (v.data_volta ?? v.data_ida) < hoje;

export function paraSite(v: ViagemAgenda): ViagemSite {
  const o: ViagemSite = {
    id: v.id,
    data: v.data_texto?.trim() || dataTextoAuto(v.data_ida, v.data_volta),
    dia: v.dia?.trim() || diaAuto(v.data_ida, v.data_volta),
    destino: v.destino,
    categoria: v.categoria,
    valor: Number(v.valor) || 0,
    obs: v.obs ?? "",
    selo: v.selo ?? "",
    mes: v.mes?.trim() || mesAuto(v.data_ida),
    cena: v.cena ?? "",
    vagas: v.vagas,
    local: v.local ?? "",
    embarques: normalizarEmbarques(v.embarques ?? []),
    fotos: (v.fotos ?? []).filter((u) => /^https:\/\//i.test(u)).slice(0, 5),
    descricao: v.descricao ?? "",
  };
  if (v.inclusos) o.inclusos = v.inclusos;
  if (v.nao_inclusos) o.naoInclusos = v.nao_inclusos;
  if (v.grupo_minimo) o.grupoMinimo = v.grupo_minimo;
  if (v.horario_saida) o.horarioSaida = v.horario_saida;
  if (v.horario_retorno) o.horarioRetorno = v.horario_retorno;
  if (v.curiosidades) o.curiosidades = v.curiosidades;
  o.dataIda = v.data_ida;
  if (v.data_volta && v.data_volta !== v.data_ida) o.dataVolta = v.data_volta;
  const faixas = Array.isArray(v.criancas_faixas) ? v.criancas_faixas : [];
  // o aviso de criança saiu do CRM (18/12): o site mostra só a idade que não paga e os preços por idade
  if (v.criancas_isenta_ate != null || faixas.length) {
    o.criancas = { isentaAte: v.criancas_isenta_ate, faixas, aviso: "" };
  }
  return o;
}

// ---------- valores de criança: texto ↔ faixas (mesma leitura da planilha) ----------

const numeroBr = (t: string) => Number(t.replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", "."));

/** "5 a 7 anos: 199,99" · "8 a 11 = 50%" · "a partir de 12: 300" (uma por linha ou separadas por ;). */
export function lerFaixas(texto: string, valorAdulto?: number): FaixaCrianca[] {
  const out: FaixaCrianca[] = [];
  const txt = String(texto || "").toLowerCase().replace(/r\$\s*/g, "");
  const re = /(a\s*partir\s*(?:de|dos?)?\s*)?(?:de\s+)?(\d{1,2})\s*(?:(?:a|até|ate|à|-)\s*(\d{1,2}))?\s*(?:anos?)?\s*(?:[=:]\s*|\s+)(\d{1,3}(?:[.,]\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)(?!\d)\s*(%)?/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(txt))) {
    let de = Number(m[2]);
    let ate = m[3] != null ? Number(m[3]) : m[1] ? 17 : de;
    if (ate < de) [de, ate] = [ate, de];
    if (de > 17) continue;
    if (m[5]) {
      out.push({ de, ate, percentual: Math.min(100, numeroBr(m[4])) });
      continue;
    }
    const valor = numeroBr(m[4]);
    if (valorAdulto && valor >= valorAdulto) continue;
    out.push({ de, ate, valor });
  }
  return out;
}

export function escreverFaixas(faixas: FaixaCrianca[]): string {
  return (faixas ?? [])
    .map((f) => {
      const idade = f.de === f.ate ? `${f.de} anos` : `${f.de} a ${f.ate} anos`;
      return f.percentual != null ? `${idade}: ${f.percentual}%` : `${idade}: ${(f.valor ?? 0).toFixed(2).replace(".", ",")}`;
    })
    .join("\n");
}

// ---------- importação da planilha ----------

/**
 * A planilha guarda só "dia/mês" (ex.: "30 e 31/01"). O ano sai do mês do grupo e de hoje:
 * mês já passado neste ano = ano que vem.
 */
export function datasDaPlanilha(texto: string, mesNome: string, hoje: string): { ida: string; volta: string | null } | null {
  const t = String(texto || "").trim();
  const [anoHoje, mesHoje] = hoje.split("-").map(Number);
  const anoPara = (mes: number) => (mes < mesHoje - 1 ? anoHoje + 1 : anoHoje);
  // "30/12 a 02/01", "30 e 31/01", "31/01 e 01/02", "02/01"
  const dois = /^(\d{1,2})(?:\/(\d{1,2}))?\s*(?:e|a|à|até|-)\s*(\d{1,2})\/(\d{1,2})/i.exec(t);
  if (dois) {
    const mb = Number(dois[4]);
    const ma = dois[2] ? Number(dois[2]) : mb;
    let anoA = anoPara(ma);
    const anoB = ma > mb ? anoA + 1 : anoA;
    if (ma > mb && anoPara(mb) > anoA) anoA = anoPara(mb) - 1;
    return { ida: `${anoA}-${pad(ma)}-${pad(Number(dois[1]))}`, volta: `${anoB}-${pad(mb)}-${pad(Number(dois[3]))}` };
  }
  const um = /^(\d{1,2})\/(\d{1,2})/.exec(t);
  if (um) {
    const m = Number(um[2]);
    return { ida: `${anoPara(m)}-${pad(m)}-${pad(Number(um[1]))}`, volta: null };
  }
  const idx = MESES_NOME.findIndex((n) => slugTexto(n) === slugTexto(mesNome));
  if (idx >= 0) return { ida: `${anoPara(idx + 1)}-${pad(idx + 1)}-01`, volta: null };
  return null;
}

export function deViagemDaPlanilha(v: ViagemSite & { criancas?: { isentaAte: number | null; faixas: FaixaCrianca[]; aviso: string } }, hoje: string): Omit<ViagemAgenda, "ativo"> | null {
  const datas = datasDaPlanilha(v.data, v.mes, hoje);
  if (!datas || !v.id || !v.destino) return null;
  // Mantém o código exatamente como na planilha: as reservas ligam pela mesma escrita.
  const id = String(v.id).trim().slice(0, 80);
  if (!id || id.includes("/")) return null;
  const textoAuto = dataTextoAuto(datas.ida, datas.volta);
  const diaAutomatico = diaAuto(datas.ida, datas.volta);
  const categoria = (CATEGORIAS as readonly string[]).includes(v.categoria) ? (v.categoria as Categoria) : "passeios";
  return {
    id,
    data_ida: datas.ida,
    data_volta: datas.volta,
    data_texto: v.data && v.data !== textoAuto ? v.data : null,
    dia: v.dia && v.dia !== diaAutomatico ? v.dia : null,
    destino: v.destino,
    categoria,
    valor: Number(v.valor) || 0,
    obs: v.obs || null,
    selo: v.selo || null,
    mes: v.mes && slugTexto(v.mes) !== slugTexto(mesAuto(datas.ida)) ? v.mes : null,
    cena: v.cena || null,
    vagas: v.vagas == null ? null : Number(v.vagas),
    local: v.local || null,
    embarques: Array.isArray(v.embarques) ? v.embarques.map(String).filter(Boolean) : [],
    criancas_isenta_ate: v.criancas?.isentaAte ?? null,
    criancas_faixas: v.criancas?.faixas ?? [],
    criancas_aviso: v.criancas?.aviso || null,
    fotos: Array.isArray(v.fotos) ? v.fotos.filter((u) => /^https:\/\//i.test(u)).slice(0, 5) : [],
    descricao: v.descricao || null,
    inclusos: v.inclusos || null,
    nao_inclusos: null,
    grupo_minimo: null,
    horario_saida: null,
    horario_retorno: null,
    curiosidades: null,
  };
}

/** Lugares ocupados por viagem (cancelada e prazo vencido não ocupam). */
export const STATUS_SEM_VAGA = ["Cancelada", "Prazo vencido"];
/** Campos que dizem se a linha usa vaga (criança de colo não usa, a não ser que tenha assento). */
export const CAMPOS_VAGA = "viagem_id, status, nascimento, valor_passageiro, colo:dados->_crm_colo, assento:dados->>_crm_assento" as const;
/** Campos da viagem que dizem até que idade a criança vai no colo. */
export const CAMPOS_COLO = "id, data_ida, valor, criancas_isenta_ate, criancas_faixas" as const;
export type ViagemColo = Pick<ViagemAgenda, "id" | "data_ida" | "valor" | "criancas_isenta_ate" | "criancas_faixas">;
export type LinhaVaga = { status: string | null; colo?: unknown; assento?: unknown };
export function usaVaga(l: LinhaVaga): boolean {
  if (STATUS_SEM_VAGA.includes(l.status ?? "")) return false;
  const assento = String(l.assento ?? "");
  return l.colo !== true || (!!assento && assento !== "COLO");
}
export function contarOcupadas(linhas: (LinhaVaga & { viagem_id: string | null })[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const l of linhas) {
    if (!l.viagem_id || !usaVaga(l)) continue;
    out[l.viagem_id] = (out[l.viagem_id] ?? 0) + 1;
  }
  return out;
}

type RespostaVaga = PromiseLike<{ data: unknown; error: unknown }>;
export const regraColo = (v: ViagemColo) => ({ valor: Number(v.valor), data: "", dataIda: v.data_ida, criancas: { isentaAte: v.criancas_isenta_ate, faixas: v.criancas_faixas ?? [] } });
type LinhaLida = LinhaVaga & { viagem_id: string | null; codigo: string };
/**
 * Lê as linhas para contar vagas, já marcando a criança de colo (a incluída pelo gestor e a que veio do site: idade isenta e R$ 0).
 * Se alguma leitura falhar, conta todo mundo: nunca vende lugar a mais.
 */
export async function lerLinhasVaga(ler: (campos: string) => RespostaVaga, lerViagens: (campos: string) => RespostaVaga): Promise<LinhaLida[]> {
  const [r, v] = await Promise.all([ler(`codigo, ${CAMPOS_VAGA}`), lerViagens(CAMPOS_COLO)]);
  if (r.error) return ((await ler("codigo, viagem_id, status")).data ?? []) as LinhaLida[];
  const viagens = new Map(((v.data ?? []) as ViagemColo[]).map((x) => [x.id, x]));
  return ((r.data ?? []) as (LinhaLida & { nascimento?: string | null; valor_passageiro?: number | string | null })[]).map((l) => {
    const vg = viagens.get(l.viagem_id ?? "");
    const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(l.nascimento ?? "");
    if (l.colo === true || !vg || !m || l.valor_passageiro == null) return l;
    return { ...l, colo: ehDeColo(regraColo(vg), `${m[3]}-${m[2]}-${m[1]}`, Number(l.valor_passageiro)) };
  });
}
/** Crianças de colo por viagem que ficaram fora da conta (a planilha conta todo mundo: o site desconta estas). */
export function contarColo(linhas: (LinhaVaga & { viagem_id: string | null })[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const l of linhas) if (l.viagem_id && !STATUS_SEM_VAGA.includes(l.status ?? "") && !usaVaga(l)) out[l.viagem_id] = (out[l.viagem_id] ?? 0) + 1;
  return out;
}
