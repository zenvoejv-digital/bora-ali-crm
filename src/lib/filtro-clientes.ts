import { aniversario } from "@/lib/aniversario";

type ClienteFiltravel = {
  nome: string;
  nascimento: string | null;
  aceita_novidades: boolean;
  viagensLista: { destino: string; quando: string | null }[];
};

export type FiltroClientes = {
  /** parte do nome do destino, sem diferenciar acento e maiúscula */
  destino?: string;
  /** ano da viagem */
  ano?: number;
  /** "realizadas" = só viagens que já aconteceram (padrão) · "todas" = inclui as marcadas */
  viagens?: "realizadas" | "todas";
  /** 1 a 12 */
  mesAniversario?: number;
  /** só quem aceita receber novidades */
  novidades?: boolean;
};

export const normalizar = (t: string) =>
  t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

function anoDe(iso: string | null): number | null {
  if (!iso) return null;
  const a = Number(iso.slice(0, 4));
  return Number.isFinite(a) ? a : null;
}

/** Viagens do cliente que batem com destino/ano/período do filtro. */
export function viagensQueBatem<T extends ClienteFiltravel>(c: T, f: FiltroClientes, agora = new Date()) {
  const alvo = f.destino ? normalizar(f.destino) : "";
  const limite = agora.toISOString();
  return c.viagensLista.filter((v) => {
    if (f.viagens !== "todas" && (!v.quando || v.quando > limite)) return false;
    if (alvo && !normalizar(v.destino).includes(alvo)) return false;
    if (f.ano && anoDe(v.quando) !== f.ano) return false;
    return true;
  });
}

export function filtrarClientes<T extends ClienteFiltravel>(lista: T[], f: FiltroClientes, agora = new Date()): T[] {
  const porViagem = !!(f.destino || f.ano);
  const saida = lista.filter((c) => {
    if (f.novidades && !c.aceita_novidades) return false;
    if (f.mesAniversario) {
      const a = aniversario(c.nascimento, agora);
      if (!a || a.mes !== f.mesAniversario) return false;
    }
    if (porViagem && viagensQueBatem(c, f, agora).length === 0) return false;
    return true;
  });
  if (f.mesAniversario) {
    // aniversariantes em ordem do dia do mês
    return saida.sort((a, b) => (aniversario(a.nascimento, agora)?.dia ?? 0) - (aniversario(b.nascimento, agora)?.dia ?? 0));
  }
  return saida;
}

/** Opções dos filtros: destinos e anos de todas as viagens (só as realizadas, se pedido). */
export function opcoesDeViagem<T extends ClienteFiltravel>(lista: T[], viagens: FiltroClientes["viagens"], agora = new Date()) {
  const destinos = new Map<string, string>();
  const anos = new Set<number>();
  for (const c of lista) {
    for (const v of viagensQueBatem(c, { viagens }, agora)) {
      const k = normalizar(v.destino);
      if (k && k !== "—" && !destinos.has(k)) destinos.set(k, v.destino.trim());
      const a = anoDe(v.quando);
      if (a) anos.add(a);
    }
  }
  return {
    destinos: [...destinos.values()].sort((a, b) => a.localeCompare(b, "pt-BR")),
    anos: [...anos].sort((a, b) => b - a),
  };
}
