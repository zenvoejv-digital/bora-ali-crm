/** Lembretes da agenda (inclui os retornos de atendimento): o que venceu e o que é hoje. Puro. */
import { formatoData } from "@/lib/intl";

export type Lembrete = {
  id: number;
  titulo: string;
  quando: string;
  atendimentoId: number | null;
  cliente: string | null;
  responsavel: string | null;
  meu: boolean;
};

/** Reserva com sinal pago perto do prazo de quitar (avisa a gestão a partir de 5 dias). */
export type Quitacao = { codigo: string; nome: string; destino: string; data: string; restante: number; dias: number; quitarAte: string | null };
export const DIAS_AVISO_QUITAR = 5;

/** Viagem futura que ficou sem vagas (avisa a gestão). */
export type Lotada = { id: string; destino: string; data: string; vagas: number; ocupadas: number };

export function textoQuitacao(q: Pick<Quitacao, "dias">): string {
  if (q.dias < 0) return `prazo vencido há ${-q.dias} dia${q.dias === -1 ? "" : "s"}`;
  if (q.dias === 0) return "vence hoje";
  return `falta${q.dias === 1 ? "" : "m"} ${q.dias} dia${q.dias === 1 ? "" : "s"} para quitar`;
}

export type ResumoLembretes = {
  vencidos: Lembrete[];
  hoje: Lembrete[];
  /** Restantes a receber que vencem em até 5 dias (só para admin/gestor). */
  quitacoes?: Quitacao[];
  /** Viagens futuras sem vagas (só para admin/gestor). */
  lotadas?: Lotada[];
  /** Quantos vencidos/de hoje vieram de um atendimento (retorno marcado). */
  retornos: number;
  geradoEm: string;
};

const FUSO = "America/Sao_Paulo";
export const diaNoFuso = (d: Date) => formatoData("en-CA", { timeZone: FUSO }).format(d);

/**
 * Vencido: o dia já passou, ou é hoje e o horário já passou.
 * Hoje: é hoje e o horário ainda não chegou.
 */
export function classificar(itens: Lembrete[], agora: Date): ResumoLembretes {
  const hoje = diaNoFuso(agora);
  const vencidos: Lembrete[] = [];
  const deHoje: Lembrete[] = [];
  for (const i of itens) {
    const quando = new Date(i.quando);
    const dia = diaNoFuso(quando);
    if (dia < hoje || (dia === hoje && quando.getTime() <= agora.getTime())) vencidos.push(i);
    else if (dia === hoje) deHoje.push(i);
  }
  const porData = (a: Lembrete, b: Lembrete) => a.quando.localeCompare(b.quando);
  vencidos.sort(porData);
  deHoje.sort(porData);
  return {
    vencidos,
    hoje: deHoje,
    retornos: [...vencidos, ...deHoje].filter((i) => i.atendimentoId).length,
    geradoEm: agora.toISOString(),
  };
}

/** "há 3 dias", "há 2 h", "às 14:00". */
export function quandoRelativo(iso: string, agora: Date): string {
  const d = new Date(iso);
  const hora = formatoData("pt-BR", { timeZone: FUSO, hour: "2-digit", minute: "2-digit" }).format(d);
  const diaD = diaNoFuso(d);
  const diaA = diaNoFuso(agora);
  if (diaD === diaA) {
    if (d.getTime() > agora.getTime()) return `hoje às ${hora}`;
    const min = Math.round((agora.getTime() - d.getTime()) / 60000);
    return min < 60 ? `venceu há ${Math.max(min, 1)} min` : `venceu hoje às ${hora}`;
  }
  const dias = Math.round((Date.parse(diaA) - Date.parse(diaD)) / 86400000);
  if (dias === 1) return "venceu ontem";
  return dias > 0 ? `venceu há ${dias} dias` : diaD.split("-").reverse().join("/");
}
