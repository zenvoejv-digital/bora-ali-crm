import type { Metadata } from "next";
import Link from "@/components/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Copy, Trash2 } from "lucide-react";
import { CabecalhoPagina } from "@/components/cabecalho-pagina";
import { Campo, FormAcao } from "@/components/form-acao";
import { exigirModulo } from "@/lib/sessao";
import { formatarMoeda } from "@/lib/formato";
import { buscarViagemAgenda, ocupadasPorViagem } from "@/lib/viagens-servidor";
import { NOME_CATEGORIA_VIAGEM, paraSite } from "@/lib/viagens";
import { FormViagem } from "../form-viagem";
import { createClient } from "@/lib/supabase/server";
import { listaDeEmbarque } from "@/lib/embarque";
import type { LinhaReserva } from "@/lib/contrato";
import { passageirosRepetidos } from "@/lib/duplicados";
import { AvisoPassageirosRepetidos } from "@/components/aviso-passageiros-repetidos";
import { apagarViagem, duplicarViagem } from "../actions";

export const metadata: Metadata = { title: "Viagem" };

export default async function ViagemPage({ params, searchParams }: PageProps<"/pacotes/[id]">) {
  const perfil = await exigirModulo("pacotes");
  const gestao = perfil.papel !== "vendedor";
  const { id } = await params;
  const sp = await searchParams;
  const [v, ocupadas] = await Promise.all([buscarViagemAgenda(decodeURIComponent(id)), ocupadasPorViagem()]);
  if (!v) notFound();
  const s = paraSite(v);
  const ocup = ocupadas[v.id] ?? 0;
  const supabase = await createClient();
  const { data: linhas } = await supabase.from("reservas").select("codigo, ordem, status, tipo, nome, viagem_id, total_reserva, dados").eq("viagem_id", v.id);
  const repetidos = passageirosRepetidos(listaDeEmbarque((linhas ?? []) as LinhaReserva[]));

  return (
    <>
      <Link href="/pacotes" className="mb-3 inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-primaria">
        <ArrowLeft className="size-4" aria-hidden /> Agenda de viagens
      </Link>
      {sp.nova ? (
        <p role="status" className="mb-4 rounded-xl bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
          Viagem cadastrada{v.ativo ? " e já aparece no site (em até 1 minuto)" : ""}.
        </p>
      ) : null}
      <CabecalhoPagina
        titulo={`${v.destino} · ${s.data}`}
        descricao={`${s.dia} · ${NOME_CATEGORIA_VIAGEM[v.categoria]} · ${formatarMoeda(Number(v.valor))} · ${v.vagas != null ? `${ocup} de ${v.vagas} vagas ocupadas` : `${ocup} reservado(s)`}${v.ativo ? "" : " · fora do site"}`}
        acoes={
          <div className="flex flex-wrap gap-2">
            <Link href={`/reservas?viagem=${encodeURIComponent(v.id)}`} className="botao-secundario">Ver reservas ({ocup})</Link>
            <Link href={`/pacotes/${encodeURIComponent(v.id)}/embarque`} className="botao-secundario">Lista de embarque</Link>
            <Link href={`/pacotes/${encodeURIComponent(v.id)}/grupos`} className="botao-secundario">Grupos do WhatsApp</Link>
            <Link href={`/pacotes/${encodeURIComponent(v.id)}/pos-viagem`} className="botao-secundario">Pós-viagem</Link>
          </div>
        }
      />
      <AvisoPassageirosRepetidos grupos={repetidos} />
      {gestao ? (
        <div className="grid gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,1fr)]">
          <FormViagem viagem={v} />
          <aside className="space-y-4">
            <section className="cartao p-5">
              <h2 className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-slate-900"><Copy className="size-4" aria-hidden /> Duplicar para outra data</h2>
              <p className="mb-3 text-xs text-slate-500">Copia preço, fotos, descrição e regras. A volta acompanha a mesma duração.</p>
              <FormAcao acao={duplicarViagem} botao="Duplicar">
                <input type="hidden" name="id" value={v.id} />
                <Campo rotulo="Nova data da ida"><input name="data_ida" type="date" required className="campo" /></Campo>
              </FormAcao>
            </section>
            <section className="cartao p-5">
              <h2 className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-red-700"><Trash2 className="size-4" aria-hidden /> Apagar viagem</h2>
              <p className="mb-3 text-xs text-slate-500">Só dá para apagar viagem sem reserva. Com reserva, desmarque &quot;Mostrar no site&quot;.</p>
              <FormAcao acao={apagarViagem} botao="Apagar esta viagem">
                <input type="hidden" name="id" value={v.id} />
                <label className="flex items-center gap-2 text-xs text-slate-600">
                  <input type="checkbox" required className="size-4" /> Confirmo que quero apagar
                </label>
              </FormAcao>
            </section>
          </aside>
        </div>
      ) : (
        <div className="cartao max-w-3xl space-y-2 p-5 text-sm text-slate-700">
          {s.descricao ? <p className="whitespace-pre-line">{s.descricao}</p> : <p className="text-slate-400">Sem descrição.</p>}
        </div>
      )}
    </>
  );
}
