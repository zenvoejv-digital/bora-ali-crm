import "server-only";

import { createClient } from "@/lib/supabase/server";
import { bateBusca, trechoDeCodigo } from "@/lib/busca";
import { dataAproximada } from "@/lib/reservas";

export { DIAS_ATIVO, DIAS_ATENCAO, DIAS_RISCO, calcularRisco, COR_RISCO, type Risco } from "@/lib/clientes-risco";
import { calcularRisco, type Risco } from "@/lib/clientes-risco";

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
  /** cada viagem (reserva do site ou viagem antiga cadastrada), da mais recente para a mais antiga */
  viagensLista: { destino: string; quando: string | null }[];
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
    viagensLista: lista
      .map((v) => ({ destino: v.destino, quando: v.quando }))
      .sort((a, b) => (b.quando ?? "").localeCompare(a.quando ?? "")),
    risco: calcularRisco(dias, lista.length),
  };
}

/** Busca por nome, CPF, telefone, cidade, e-mail ou código da reserva (de qualquer passageiro dela). */
export async function listarClientes(busca?: string): Promise<ClienteResumo[]> {
  const supabase = await createClient();
  const termo = (busca ?? "").trim();
  const codigo = trechoDeCodigo(termo);
  const [{ data, error }, daReserva] = await Promise.all([
    supabase.from("clientes").select(SELECT_CLIENTE).order("nome").limit(5000),
    codigo ? supabase.from("reservas").select("cliente_id").ilike("codigo", `BA-${codigo}%`).limit(500) : null,
  ]);
  if (error) throw new Error(`Erro ao carregar clientes: ${error.message}`);
  let clientes = (data ?? []) as ClienteBase[];
  if (termo) {
    const ids = new Set((daReserva?.data ?? []).map((r) => r.cliente_id as number | null));
    clientes = clientes.filter((c) => ids.has(c.id) || bateBusca(termo, { nomes: [c.nome], cpfs: [c.cpf], telefones: [c.telefone], outros: [c.cidade, c.email] }));
  }
  const vs = !clientes.length ? new Map<number, Map<string, ViagemDoCliente>>() : await viagensPorCliente(termo && clientes.length <= 100 ? clientes.map((c) => c.id) : undefined);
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
