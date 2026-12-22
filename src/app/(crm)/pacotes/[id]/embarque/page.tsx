import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { exigirModulo } from "@/lib/sessao";
import { createClient } from "@/lib/supabase/server";
import { buscarViagemAgenda } from "@/lib/viagens-servidor";
import { paraSite } from "@/lib/viagens";
import { listaDeEmbarque } from "@/lib/embarque";
import type { LinhaReserva } from "@/lib/contrato";
import { BotaoImprimir } from "./imprimir";
import { passageirosRepetidos } from "@/lib/duplicados";
import { AvisoPassageirosRepetidos } from "@/components/aviso-passageiros-repetidos";

export const metadata: Metadata = { title: "Lista de embarque" };

const AUT = { nao_precisa: "Menor · sem autorização", entregue: "Menor · autorização entregue", a_entregar: "MENOR · CONFERIR AUTORIZAÇÃO", pendente: "MENOR · AUTORIZAÇÃO COM DADOS FALTANDO" };

export default async function EmbarquePage({ params }: PageProps<"/pacotes/[id]/embarque">) {
  await exigirModulo("reservas");
  const id = decodeURIComponent((await params).id);
  const v = await buscarViagemAgenda(id);
  if (!v) notFound();
  const supabase = await createClient();
  const { data } = await supabase.from("reservas").select("codigo, ordem, status, tipo, nome, viagem_id, total_reserva, dados").eq("viagem_id", id).order("codigo").order("ordem");
  const pax = listaDeEmbarque((data ?? []) as LinhaReserva[]);
  const s = paraSite(v);
  const repetidos = passageirosRepetidos(pax);
  const porPonto = Object.entries(pax.reduce<Record<string, number>>((acc, p) => ((acc[p.embarque || "—"] = (acc[p.embarque || "—"] ?? 0) + 1), acc), {}));
  // um bloco por ponto de embarque (do contratante); dentro, as reservas juntas
  const grupos: { ponto: string; pax: typeof pax; reservas: number }[] = [];
  for (const p of pax) {
    const ponto = p.embarqueGrupo || "Sem ponto de embarque";
    let g = grupos.find((x) => x.ponto === ponto);
    if (!g) grupos.push((g = { ponto, pax: [], reservas: 0 }));
    g.pax.push(p);
    if (p.contratante) g.reservas++;
  }
  let n = 0;
  const menores = pax.filter((p) => p.menor);
  const aConferir = menores.filter((p) => p.autorizacao === "a_entregar" || p.autorizacao === "pendente").length;

  return (
    <div className="print:text-[10pt]">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 print:hidden">
        <Link href={`/pacotes/${encodeURIComponent(id)}`} className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-primaria">
          <ArrowLeft className="size-4" aria-hidden /> {v.destino}
        </Link>
        <BotaoImprimir />
      </div>
      <AvisoPassageirosRepetidos grupos={repetidos} />
      <h1 className="text-xl font-bold text-slate-900">Bora Ali Excursões — Lista de passageiros</h1>
      <p className="mt-1 text-sm text-slate-700">
        Destino: <b>{v.destino}</b> · Data: <b>{s.data}</b> ({s.dia}) · Total: <b>{pax.length} passageiros</b>
        {menores.length ? ` · Menores: ${menores.length}${aConferir ? ` (${aConferir} para conferir autorização)` : ""}` : ""}
      </p>
      <p className="mt-1 text-xs text-slate-500 print:text-[8pt]">Organizado por ponto de embarque. Cada reserva aparece junta: o <b>contratante</b> (responsável pela reserva, em negrito) e logo abaixo os acompanhantes dele.</p>
      <div className="mt-4 overflow-x-auto">
        <table className="w-full border-collapse text-left text-xs">
          <thead>
            <tr className="bg-primaria text-white">
              {["Nº", "Nome completo", "CPF", "Nascimento", "Idade", "RG", "Telefone", "Emergência", "Reserva", "Menor"].map((h) => (
                <th key={h} className="border border-slate-300 px-2 py-1.5 font-semibold">{h}</th>
              ))}
            </tr>
          </thead>
          {grupos.map((g) => (
            <tbody key={g.ponto}>
              <tr className="bg-slate-800 text-white print:bg-slate-200 print:text-black">
                <td colSpan={10} className="border border-slate-300 px-2 py-1.5 text-[13px] font-bold">
                  🚌 {g.ponto} <span className="font-normal">· {g.pax.length} passageiro{g.pax.length === 1 ? "" : "s"} · {g.reservas} reserva{g.reservas === 1 ? "" : "s"}</span>
                </td>
              </tr>
              {g.pax.map((p) => {
                n++;
                const cor = p.menor ? (p.autorizacao === "entregue" || p.autorizacao === "nao_precisa" ? "bg-emerald-50" : "bg-amber-50") : p.contratante ? "bg-sky-50/70" : "";
                return (
                  <tr key={`${p.codigo}-${p.ordem}`} className={`${cor} ${p.contratante ? "border-t-2 border-t-slate-500" : ""}`}>
                    <td className="border border-slate-300 px-2 py-1 text-center">{n}</td>
                    <td className="border border-slate-300 px-2 py-1">
                      {p.contratante ? (
                        <>
                          <b>{p.nome}</b>
                          <span className="ml-1 rounded bg-primaria px-1 py-px text-[9px] font-bold uppercase text-white print:border print:border-black print:bg-transparent print:text-black">Contratante</span>
                          {p.tamanhoGrupo > 1 ? <span className="ml-1 text-[10px] text-slate-500">+ {p.tamanhoGrupo - 1} acompanhante{p.tamanhoGrupo > 2 ? "s" : ""}</span> : null}
                        </>
                      ) : (
                        <span className="pl-4">↳ {p.nome} <span className="text-[10px] text-slate-500">acompanhante</span>{p.embarque && p.embarque !== p.embarqueGrupo ? <span className="ml-1 text-[10px] font-semibold text-orange-700">embarca em {p.embarque}</span> : null}</span>
                      )}
                    </td>
                    <td className="border border-slate-300 px-2 py-1">{p.cpf}</td>
                    <td className="border border-slate-300 px-2 py-1">{p.nascimento}</td>
                    <td className="border border-slate-300 px-2 py-1">{p.idade ?? ""}</td>
                    <td className="border border-slate-300 px-2 py-1">{p.rg}</td>
                    <td className="border border-slate-300 px-2 py-1">{p.contratante ? p.telefone : ""}</td>
                    <td className="border border-slate-300 px-2 py-1">{p.contratante ? p.emergencia : ""}</td>
                    <td className="border border-slate-300 px-2 py-1">{p.contratante ? `${p.codigo} · ${p.status}` : ""}</td>
                    <td className="border border-slate-300 px-2 py-1">{p.autorizacao ? AUT[p.autorizacao] : ""}</td>
                  </tr>
                );
              })}
            </tbody>
          ))}
        </table>
      </div>
      {porPonto.length ? (
        <p className="mt-3 text-sm text-slate-700">Por ponto de embarque: {porPonto.map(([k, n]) => `${k}: ${n}`).join(" · ")}</p>
      ) : (
        <p className="mt-6 text-sm text-slate-500">Nenhum passageiro confirmado nesta viagem.</p>
      )}
    </div>
  );
}
