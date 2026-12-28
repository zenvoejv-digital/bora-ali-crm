import type { Metadata } from "next";
import Link from "@/components/link";
import { notFound } from "next/navigation";
import { ArrowLeft, MessageCircle } from "lucide-react";
import { CabecalhoPagina } from "@/components/cabecalho-pagina";
import { exigirModulo } from "@/lib/sessao";
import { createClient } from "@/lib/supabase/server";
import { buscarViagemAgenda } from "@/lib/viagens-servidor";
import { paraSite, STATUS_SEM_VAGA } from "@/lib/viagens";
import { destinatario, linkWa } from "@/lib/mensagens-reserva";

export const metadata: Metadata = { title: "Mensagens pós-viagem" };

export default async function PosViagemPage({ params }: PageProps<"/pacotes/[id]/pos-viagem">) {
  await exigirModulo("reservas");
  const id = decodeURIComponent((await params).id);
  const v = await buscarViagemAgenda(id);
  if (!v) notFound();
  const supabase = await createClient();
  const { data } = await supabase.from("reservas").select("codigo, status, tipo, nome, cliente_id, dados").eq("viagem_id", id).eq("ordem", 1);
  // link de avaliação do Google: a agência ainda não tem (na planilha também estava vazio)
  const avaliacao = "";
  const lista = (data ?? []).filter((r) => /^Contratante/.test(r.tipo ?? "") && !STATUS_SEM_VAGA.includes(r.status ?? ""));
  const s = paraSite(v);

  return (
    <>
      <Link href={`/pacotes/${encodeURIComponent(id)}`} className="mb-3 inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-primaria">
        <ArrowLeft className="size-4" aria-hidden /> {v.destino}
      </Link>
      <CabecalhoPagina titulo={`Pós-viagem · ${v.destino} ${s.data}`} descricao="Agradeça cada cliente pelo WhatsApp e peça a avaliação. Um toque por cliente." />
      {lista.length ? (
        <ul className="cartao divide-y divide-slate-100">
          {lista.map((r) => {
            const d = (r.dados ?? {}) as Record<string, string>;
            const para = destinatario({ nome: r.nome, dados: d });
            const primeiro = para.nome.split(/\s+/)[0];
            const msg = `Oi, ${primeiro}! Aqui é da Bora Ali Excursões. Obrigado ${para.menor ? `por ${para.menor.split(/\s+/)[0]} viajar` : "por viajar"} com a gente para ${v.destino}! 🧡${avaliacao ? ` Se puder, deixa sua avaliação, ajuda muito: ${avaliacao}` : ""} Bora para a próxima?`;
            const tel = para.tel;
            return (
              <li key={r.codigo} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                <div>
                  <p className="text-sm font-medium text-slate-900">{d.Nome ?? r.nome}</p>
                  <p className="text-xs text-slate-500">{para.menor ? `responsável: ${para.nome} · ` : ""}{para.menor ? d["Responsável (telefone)"] : d.Telefone} · {r.codigo}</p>
                </div>
                {tel ? (
                  <a href={linkWa(tel, msg)} target="_blank" rel="noopener noreferrer" className="botao-secundario">
                    <MessageCircle className="size-4" aria-hidden /> Mandar agradecimento
                  </a>
                ) : <span className="text-xs text-slate-400">sem telefone</span>}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="cartao p-8 text-center text-sm text-slate-500">Nenhum cliente nesta viagem.</p>
      )}
    </>
  );
}
