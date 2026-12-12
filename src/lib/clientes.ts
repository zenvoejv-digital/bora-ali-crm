import "server-only";

import { createClient } from "@/lib/supabase/server";
import { dataAproximada } from "@/lib/reservas";

/** Mesmas faixas do painel dos gestores na planilha. */
export const DIAS_ATIVO = 90;
export const DIAS_ATENCAO = 180;
export const DIAS_RISCO = 365;

export type Risco = "Novo" | "Ativo" | "Atenção" | "Em risco" | "Perdido" | "Sem viagens";

export function calcularRisco(dias: number | null, viagens: number): Risco {
  if (!viagens || dias === null) return "Sem viagens";
  if (dias <= DIAS_ATIVO) return viagens === 1 ? "Novo" : "Ativo";
  if (dias <= DIAS_ATENCAO) return "Atenção";
  if (dias <= DIAS_RISCO) return "Em risco";
  return "Perdido";
}

export const COR_RISCO: Record<Risco, string> = {
  Novo: "bg-sky-100 text-sky-800",
  Ativo: "bg-emerald-100 text-emerald-800",
  Atenção: "bg-amber-100 text-amber-800",
  "Em risco": "bg-orange-100 text-orange-800",
  Perdido: "bg-slate-200 text-slate-600",
  "Sem viagens": "bg-slate-100 text-slate-500",
};

export const NOME_ORIGEM_CLIENTE: Record<string, string> = {
  cadastro: "Cliente antigo",
  planilha: "Reserva no site",
  site: "Site",
};

export type ClienteBase = {
  id: number;
  nome: string;
  cpf: string | null;
  nascimento: string | null;
  telefone: string | null;
  email: string | null;
  cidade: string | null;
  endereco: string | null;
  aceita_novidades: boolean;
  origem: string;
  observacoes: string | null;
  criado_em: string;
};

export type ViagemAnterior = { id: number; cliente_id: number; destino: string; data_viagem: string | null; valor: number | null; observacoes: string | null };

export type ClienteResumo = ClienteBase & {
  viagens: number;
  ultimaViagem: string | null; // ISO
  ultimoDestino: string | null;
  diasSemViajar: number | null;
  /** a viagem mais recente ainda vai acontecer */
  viagemMarcada: boolean;
  gasto: number;
  destinos: string[];
  risco: Risco;
};

const SELECT_CLIENTE = "id, nome, cpf, nascimento, telefone, email, cidade, endereco, aceita_novidades, origem, observacoes, criado_em";

type ViagemDoCliente = { quando: string | null; destino: string; valor: number };

/** Viagens de cada cliente: reservas do site (sem as canceladas/vencidas) + viagens antigas cadastradas. */
async function viagensPorCliente(ids?: number[]) {
  const supabase = await createClient();
  let qr = supabase.from("reservas").select("cliente_id, codigo, status, destino, data_viagem, recebido_em, tipo, total_reserva").not("cliente_id", "is", null).limit(10000);
  let qa = supabase.from("viagens_anteriores").select("cliente_id, destino, data_viagem, valor").limit(10000);
  if (ids?.length) {
    qr = qr.in("cliente_id", ids);
    qa = qa.in("cliente_id", ids);
  }
  const [r, a] = await Promise.all([qr, qa]);
  if (r.error) throw new Error(`Erro ao carregar reservas: ${r.error.message}`);
  if (a.error) throw new Error(`Erro ao carregar viagens antigas: ${a.error.message}`);
  const m = new Map<number, Map<string, ViagemDoCliente>>();
  const add = (id: number, chave: string, v: ViagemDoCliente) => {
    const mm = m.get(id) ?? new Map<string, ViagemDoCliente>();
    if (!mm.has(chave)) mm.set(chave, v);
    m.set(id, mm);
  };
  for (const x of r.data ?? []) {
    if (["Cancelada", "Prazo vencido"].includes(x.status ?? "")) continue;
    const contratante = (x.tipo ?? "").startsWith("Contratante");
    // data da viagem (dd/MM) no ano certo a partir da data da reserva; sem data, usa a da reserva
    const ref = x.recebido_em ? new Date(x.recebido_em) : new Date();
    const t = dataAproximada(x.data_viagem, ref);
    const quando = t === Number.MAX_SAFE_INTEGER ? x.recebido_em : new Date(t + 12 * 3_600_000).toISOString();
    add(x.cliente_id as number, `r:${x.codigo}`, { quando, destino: x.destino ?? "—", valor: contratante ? Number(x.total_reserva ?? 0) : 0 });
  }
  for (const x of a.data ?? []) {
    add(x.cliente_id, `a:${x.destino}:${x.data_viagem}`, { quando: x.data_viagem ? `${x.data_viagem}T12:00:00Z` : null, destino: x.destino, valor: Number(x.valor ?? 0) });
  }
  return m;
}

function resumir(c: ClienteBase, vs: Map<string, ViagemDoCliente> | undefined, agora: number): ClienteResumo {
  const lista = [...(vs?.values() ?? [])];
  let ultima: ViagemDoCliente | null = null;
  for (const v of lista) if (v.quando && (!ultima?.quando || v.quando > ultima.quando)) ultima = v;
  const dias = ultima?.quando ? Math.max(0, Math.floor((agora - new Date(ultima.quando).getTime()) / 86_400_000)) : null;
  return {
    ...c,
    viagens: lista.length,
    ultimaViagem: ultima?.quando ?? null,
    ultimoDestino: ultima?.destino ?? null,
    diasSemViajar: dias,
    viagemMarcada: !!ultima?.quando && new Date(ultima.quando).getTime() > agora,
    gasto: lista.reduce((s, v) => s + v.valor, 0),
    destinos: [...new Set(lista.map((v) => v.destino))],
    risco: calcularRisco(dias, lista.length),
  };
}

export async function listarClientes(busca?: string): Promise<ClienteResumo[]> {
  const supabase = await createClient();
  let q = supabase.from("clientes").select(SELECT_CLIENTE).order("nome").limit(5000);
  const termo = (busca ?? "").trim();
  if (termo) {
    const digitos = termo.replace(/\D/g, "");
    const seguro = termo.replace(/[%,()]/g, " ");
    const filtros = [`nome.ilike.%${seguro}%`, `cidade.ilike.%${seguro}%`, `email.ilike.%${seguro}%`];
    if (digitos.length >= 3) filtros.push(`cpf.ilike.%${digitos}%`, `telefone.ilike.%${digitos}%`);
    q = q.or(filtros.join(","));
  }
  const { data, error } = await q;
  if (error) throw new Error(`Erro ao carregar clientes: ${error.message}`);
  const clientes = (data ?? []) as ClienteBase[];
  const vs = await viagensPorCliente(termo ? clientes.map((c) => c.id) : undefined);
  const agora = Date.now();
  return clientes.map((c) => resumir(c, vs.get(c.id), agora));
}

export async function buscarCliente(id: number) {
  const supabase = await createClient();
  const { data, error } = await supabase.from("clientes").select(SELECT_CLIENTE).eq("id", id).maybeSingle();
  if (error) throw new Error(`Erro ao carregar cliente: ${error.message}`);
  if (!data) return null;
  const [vs, antigas] = await Promise.all([
    viagensPorCliente([id]),
    supabase.from("viagens_anteriores").select("id, cliente_id, destino, data_viagem, valor, observacoes").eq("cliente_id", id).order("data_viagem", { ascending: false }),
  ]);
  return {
    cliente: resumir(data as ClienteBase, vs.get(id), Date.now()),
    viagensAntigas: ((antigas.data ?? []) as ViagemAnterior[]).map((v) => ({ ...v, valor: v.valor === null ? null : Number(v.valor) })),
  };
}

export function formatarCpf(cpf: string | null | undefined): string {
  const d = (cpf ?? "").replace(/\D/g, "");
  return d.length === 11 ? `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}` : cpf ?? "";
}
