/** Decide quem recebe qual aviso de lembrete vencido (puro, testável). */
import { formatoData, formatoNumero } from "@/lib/intl";

export type ItemVencido = { id: number; titulo: string; quando: string; responsavelId: string; cliente: string | null; responsavel: string | null };
export type Pessoa = { userId: string; papel: "admin" | "gestor" | "vendedor" };
export type Aviso = { userId: string; chave: string; titulo: string; texto: string; url: string; tag: string };

/** Hora e dia em São Paulo. */
export function agoraSP(agora: Date) {
  const dia = formatoData("en-CA", { timeZone: "America/Sao_Paulo" }).format(agora);
  const hora = Number(formatoData("en-GB", { timeZone: "America/Sao_Paulo", hour: "2-digit", hourCycle: "h23" }).format(agora));
  return { dia, hora };
}

/**
 * - Cada lembrete que vence avisa uma vez quem é o responsável e os gestores/admins.
 * - A partir das 8h, um resumo por dia para quem ainda tem lembretes vencidos de antes.
 */
export function montarAvisos(
  itens: ItemVencido[],
  pessoas: Pessoa[],
  comAparelho: Set<string>,
  jaEnviados: Set<string>, // "userId|chave"
  agora: Date,
): Aviso[] {
  const { dia, hora } = agoraSP(agora);
  const gestores = pessoas.filter((p) => p.papel !== "vendedor").map((p) => p.userId);
  const avisos: Aviso[] = [];
  const vencidosPorPessoa = new Map<string, ItemVencido[]>();

  for (const i of itens) {
    const destinos = new Set([i.responsavelId, ...gestores]);
    for (const u of destinos) {
      if (!comAparelho.has(u)) continue;
      const lista = vencidosPorPessoa.get(u) ?? [];
      lista.push(i);
      vencidosPorPessoa.set(u, lista);
      const chave = `v:${i.id}`;
      if (jaEnviados.has(`${u}|${chave}`)) continue;
      const deOutro = u !== i.responsavelId && i.responsavel ? ` · de ${i.responsavel}` : "";
      avisos.push({
        userId: u,
        chave,
        titulo: "⏰ Lembrete vencido",
        texto: `${i.titulo}${i.cliente && !i.titulo.includes(i.cliente) ? ` · ${i.cliente}` : ""}${deOutro}`,
        url: "/agenda",
        tag: `lembrete-${i.id}`,
      });
    }
  }

  if (hora >= 8) {
    for (const [u, lista] of vencidosPorPessoa) {
      const chave = `d:${dia}`;
      if (jaEnviados.has(`${u}|${chave}`)) continue;
      // Só lembretes que já tinham sido avisados (os novos já vão no aviso individual).
      const antigos = lista.filter((i) => jaEnviados.has(`${u}|v:${i.id}`));
      if (!antigos.length) continue;
      avisos.push({
        userId: u,
        chave,
        titulo: `⏰ ${antigos.length} lembrete${antigos.length > 1 ? "s" : ""} ainda vencido${antigos.length > 1 ? "s" : ""}`,
        texto: antigos.slice(0, 3).map((i) => i.titulo).join(" · ") + (antigos.length > 3 ? "…" : ""),
        url: "/agenda",
        tag: "lembretes-vencidos",
      });
    }
  }
  return avisos;
}

/** Restantes que vencem em até 5 dias: um aviso por reserva por dia (a partir das 8h) para admin/gestor. */
export function montarAvisosQuitacao(
  quitacoes: { codigo: string; nome: string; destino: string; restante: number; dias: number }[],
  pessoas: Pessoa[],
  comAparelho: Set<string>,
  jaEnviados: Set<string>,
  agora: Date,
): Aviso[] {
  const { dia, hora } = agoraSP(agora);
  if (hora < 8) return [];
  const brl = (v: number) => formatoNumero("pt-BR", { style: "currency", currency: "BRL" }).format(v);
  const out: Aviso[] = [];
  for (const u of pessoas.filter((p) => p.papel !== "vendedor").map((p) => p.userId)) {
    if (!comAparelho.has(u)) continue;
    for (const q of quitacoes) {
      const chave = `q:${q.codigo}:${dia}`;
      if (jaEnviados.has(`${u}|${chave}`)) continue;
      const quando = q.dias < 0 ? `prazo vencido há ${-q.dias} dia(s)` : q.dias === 0 ? "vence hoje" : `faltam ${q.dias} dia${q.dias === 1 ? "" : "s"}`;
      out.push({
        userId: u,
        chave,
        titulo: `💰 Restante a receber: ${quando}`,
        texto: `${q.nome} · ${q.destino} · falta ${brl(q.restante)}`,
        url: `/reservas/${q.codigo}`,
        tag: `quitar-${q.codigo}`,
      });
    }
  }
  return out;
}

/** Viagem que lotou: um aviso por viagem para admin/gestor (a qualquer hora). */
export function montarAvisosLotadas(
  lotadas: { id: string; destino: string; data: string; vagas: number; ocupadas: number }[],
  pessoas: Pessoa[],
  comAparelho: Set<string>,
  jaEnviados: Set<string>,
): Aviso[] {
  const out: Aviso[] = [];
  for (const u of pessoas.filter((p) => p.papel !== "vendedor").map((p) => p.userId)) {
    if (!comAparelho.has(u)) continue;
    for (const v of lotadas) {
      const chave = `lotada:${v.id}:${v.vagas}`;
      if (jaEnviados.has(`${u}|${chave}`)) continue;
      out.push({
        userId: u,
        chave,
        titulo: `🚌 Viagem lotada: ${v.destino}`,
        texto: `${v.data} · ${v.ocupadas} de ${v.vagas} vagas ocupadas. O site já não aceita novas reservas (só lista de espera).`,
        url: `/pacotes/${encodeURIComponent(v.id)}`,
        tag: `lotada-${v.id}`,
      });
    }
  }
  return out;
}
