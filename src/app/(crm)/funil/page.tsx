import type { Metadata } from "next";
import { CabecalhoPagina } from "@/components/cabecalho-pagina";
import { exigirModulo } from "@/lib/sessao";
import { listarEtapas, listarNegociacoes, NOME_ORIGEM } from "@/lib/funil";
import { corSegura } from "@/lib/marca";
import { Kanban, type CartaoKanban, type EtapaKanban } from "./kanban";

export const metadata: Metadata = { title: "Funil de vendas" };

export default async function FunilPage() {
  await exigirModulo("funil");
  const [etapas, negociacoes] = await Promise.all([listarEtapas(), listarNegociacoes()]);

  const colunas: EtapaKanban[] = etapas.map((e) => ({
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
    clienteNome: n.cliente?.nome ?? "Cliente",
    telefone: n.cliente?.telefone ?? null,
    responsavel: n.responsavel?.nome ?? null,
  }));

  return (
    <>
      <CabecalhoPagina
        titulo="Funil de vendas"
        descricao="Arraste os cartões entre as etapas. Reservas do site e clientes antigos entram sozinhos; a mudança de status na planilha também move o cartão."
      />
      {/* key: recria o quadro quando os dados do servidor mudam */}
      <Kanban key={cartoes.map((c) => `${c.id}:${c.etapaId}`).join(",")} etapas={colunas} cartoes={cartoes} />
    </>
  );
}
