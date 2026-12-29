import type { Metadata } from "next";
import Link from "@/components/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { CabecalhoPagina } from "@/components/cabecalho-pagina";
import { exigirModulo } from "@/lib/sessao";
import { createClient } from "@/lib/supabase/server";
import { buscarViagemAgenda } from "@/lib/viagens-servidor";
import { dataTextoAuto } from "@/lib/viagens";
import { listaDeEmbarque } from "@/lib/embarque";
import type { LinhaReserva } from "@/lib/contrato";
import { GruposWhatsApp } from "./grupos";

export const metadata: Metadata = { title: "Grupos do WhatsApp" };

export default async function GruposPage({ params }: PageProps<"/pacotes/[id]/grupos">) {
  await exigirModulo("reservas");
  const id = decodeURIComponent((await params).id);
  const supabase = await createClient();
  const [v, { data, error }] = await Promise.all([
    buscarViagemAgenda(id),
    supabase.from("reservas").select("codigo, ordem, status, tipo, nome, viagem_id, total_reserva, dados").eq("viagem_id", id),
  ]);
  if (!v) notFound();
  if (error) throw new Error(`Erro ao carregar os passageiros: ${error.message}`);
  return (
    <>
      <Link href={`/pacotes/${encodeURIComponent(id)}`} className="mb-3 inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-primaria">
        <ArrowLeft className="size-4" aria-hidden /> {v.destino}
      </Link>
      <CabecalhoPagina
        titulo="Grupos do WhatsApp"
        descricao={`${v.destino} · ${v.data_texto?.trim() || dataTextoAuto(v.data_ida, v.data_volta)}`}
        acoes={<Link href={`/pacotes/${encodeURIComponent(id)}/embarque`} className="botao-secundario">Lista de embarque</Link>}
      />
      <GruposWhatsApp
        viagemId={id}
        destino={v.destino}
        dataIda={v.data_ida}
        passageiros={listaDeEmbarque((data ?? []) as LinhaReserva[]).map((p) => ({
          codigo: p.codigo, contratante: p.contratante, nome: p.nome, telefone: p.telefone, embarque: p.embarque, embarqueGrupo: p.embarqueGrupo, status: p.status,
        }))}
      />
    </>
  );
}
