import type { Metadata } from "next";
import Link from "@/components/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { exigirModulo } from "@/lib/sessao";
import { createClient } from "@/lib/supabase/server";
import { buscarViagemAgenda } from "@/lib/viagens-servidor";
import { paraSite } from "@/lib/viagens";
import { listaDeEmbarque, ocupaBanco } from "@/lib/embarque";
import type { LinhaReserva } from "@/lib/contrato";
import { createAdminClient } from "@/lib/supabase/admin";
import { lerLugares } from "@/lib/onibus";
import { ListaPassageiros } from "./lista";
import { passageirosRepetidos } from "@/lib/duplicados";
import { AvisoPassageirosRepetidos } from "@/components/aviso-passageiros-repetidos";

export const metadata: Metadata = { title: "Lista de embarque" };

const AUT = { nao_precisa: "menor", entregue: "menor · autorização ok", a_entregar: "MENOR · CONFERIR AUTORIZAÇÃO", pendente: "MENOR · AUTORIZAÇÃO INCOMPLETA" };

export default async function EmbarquePage({ params }: PageProps<"/pacotes/[id]/embarque">) {
  const perfil = await exigirModulo("reservas");
  const id = decodeURIComponent((await params).id);
  const v = await buscarViagemAgenda(id);
  if (!v) notFound();
  const supabase = await createClient();
  const admin = createAdminClient();
  const [{ data }, onibus] = await Promise.all([
    supabase.from("reservas").select("codigo, ordem, status, tipo, nome, viagem_id, total_reserva, dados").eq("viagem_id", id).order("codigo").order("ordem"),
    admin ? admin.from("viagem_onibus").select("quantidade, lugares").eq("viagem_id", id).maybeSingle() : null,
  ]);
  const s = paraSite(v);
  const pax = listaDeEmbarque((data ?? []) as LinhaReserva[], s);
  const repetidos = passageirosRepetidos(pax);
  // criança de colo aparece na lista, mas não entra na contagem
  const contam = pax.filter(ocupaBanco);
  const deColo = pax.length - contam.length;
  const porPonto = Object.entries(contam.reduce<Record<string, number>>((acc, p) => ((acc[p.embarque || "—"] = (acc[p.embarque || "—"] ?? 0) + 1), acc), {}));
  const menores = pax.filter((p) => p.menor);
  const aConferir = menores.filter((p) => p.autorizacao === "a_entregar" || p.autorizacao === "pendente").length;

  return (
    <div className="print:text-[10pt]">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 print:hidden">
        <Link href={`/pacotes/${encodeURIComponent(id)}`} className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-primaria">
          <ArrowLeft className="size-4" aria-hidden /> {v.destino}
        </Link>
        <Link href={`/pacotes/${encodeURIComponent(id)}/grupos`} className="botao-secundario">Grupo do WhatsApp</Link>
      </div>
      <style>{"@media print{@page{size:A4 portrait;margin:8mm}}"}</style>
      <div className="print:hidden"><AvisoPassageirosRepetidos grupos={repetidos} /></div>
      <h1 className="text-xl font-bold text-slate-900">Bora Ali Excursões — Lista de passageiros</h1>
      <p className="mt-1 text-sm text-slate-700">
        Destino: <b>{v.destino}</b> · Data: <b>{s.data}</b> ({s.dia}) · Total: <b>{contam.length} passageiro{contam.length === 1 ? "" : "s"}</b>{deColo ? <> + <b>{deColo} de colo</b> (não conta)</> : null}
        {menores.length ? ` · Menores: ${menores.length}${aConferir ? ` (${aConferir} para conferir autorização)` : ""}` : ""}
      </p>
      <div className="mt-4">
        <ListaPassageiros
          key={pax.map((p) => `${p.codigo}-${p.ordem}`).join()}
          gestao={perfil.papel !== "vendedor"}
          viagem={{ valor: s.valor, data: s.data, dataIda: s.dataIda, criancas: s.criancas }}
          viagemId={id}
          destino={v.destino}
          onibusInicial={onibus?.data?.quantidade === 2 ? 2 : 1}
          lugaresIniciais={lerLugares(onibus?.data?.lugares)}
          bancos={v.vagas && v.vagas > 0 ? v.vagas : null}
          linhas={pax.map((p) => ({
            codigo: p.codigo, ordem: p.ordem, contratante: p.contratante, nomeContratante: p.nomeContratante, embarqueGrupo: p.embarqueGrupo,
            nome: p.nome, rg: p.rg, cpf: p.cpf, nascimento: p.nascimento, telefone: p.telefone, embarque: p.embarque,
            assento: p.assento, colo: p.colo, monitor: p.monitor, adicionado: p.adicionado, status: p.status, menor: p.autorizacao ? AUT[p.autorizacao] : "",
          }))}
        />
      </div>
      {porPonto.length ? (
        <p className="mt-3 text-sm text-slate-700">Por ponto de embarque: {porPonto.map(([k, n]) => `${k}: ${n}`).join(" · ")}</p>
      ) : (
        <p className="mt-6 text-sm text-slate-500">Nenhum passageiro confirmado nesta viagem.</p>
      )}
    </div>
  );
}
