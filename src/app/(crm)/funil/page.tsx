import type { Metadata } from "next";
import { CabecalhoPagina } from "@/components/cabecalho-pagina";
import { exigirModulo } from "@/lib/sessao";
import { etapasEmUso, listarEtapas, listarNegociacoes, NOME_ORIGEM } from "@/lib/funil";
import { codigosSemReserva } from "@/lib/refazer-reserva";
import { createAdminClient } from "@/lib/supabase/admin";
import { corSegura } from "@/lib/marca";
import { Kanban, type CartaoKanban, type EtapaKanban } from "./kanban";

export const metadata: Metadata = { title: "Funil de vendas" };

export default async function FunilPage() {
  await exigirModulo("funil");
  const [etapas, negociacoes] = await Promise.all([listarEtapas(), listarNegociacoes()]);

  const admin = createAdminClient();
  const semReserva = admin ? await codigosSemReserva(admin, negociacoes.flatMap((n) => (n.reserva_codigo ? [{ codigo: n.reserva_codigo, clienteId: n.cliente?.id ?? null }] : []))) : new Set<string>();

  const colunas: EtapaKanban[] = etapasEmUso(etapas, negociacoes.map((n) => n.etapa_id)).map((e) => ({
    id: e.id,
    nome: e.nome,
    tipo: e.tipo,
    cor: corSegura(e.cor, "#64748B"),
  }));

  const cartoes: CartaoKanban[] = negociacoes.map((n) => ({
    id: n.id,
    titulo: n.titulo,
    etapaId: n.etapa_id,
    origem: n.origem,
    origemNome: NOME_ORIGEM[n.origem] ?? n.origem,
    destino: n.destino,
    numPessoas: n.num_pessoas,
    valor: n.valor_estimado,
    criadoEm: n.criado_em,
    clienteId: n.cliente?.id ?? null,
    clienteNome: n.cliente?.nome ?? "Cliente",
    telefone: n.cliente?.telefone ?? null,
    responsavel: n.responsavel?.nome ?? null,
    semReserva: !!n.reserva_codigo && semReserva.has(n.reserva_codigo),
  }));

  return (
    <>
      <CabecalhoPagina
        titulo="Funil de vendas"
        descricao="Use as setas do cartão para avançar ou voltar de etapa, ou arraste para a coluna. Reservas do site e clientes antigos entram sozinhos."
      />
      {/* key: recria o quadro quando os dados do servidor mudam */}
      <Kanban key={cartoes.map((c) => `${c.id}:${c.etapaId}${c.semReserva ? "x" : ""}`).join(",")} etapas={colunas} cartoes={cartoes} />
    </>
  );
}
