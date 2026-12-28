import type { Metadata } from "next";
import Link from "@/components/link";
import { ArrowLeft, TriangleAlert } from "lucide-react";
import { CabecalhoPagina } from "@/components/cabecalho-pagina";
import { exigirModulo } from "@/lib/sessao";
import { createClient } from "@/lib/supabase/server";
import { cpfValido } from "@/lib/cpf";
import { gruposDuplicados, type ClienteParaComparar } from "@/lib/duplicados";
import { FormNovoCliente } from "./form";
import { BotaoJuntar } from "./juntar";

export const metadata: Metadata = { title: "Cadastrar clientes" };

const dataBR = (iso: string | null) => (iso ? iso.split("-").reverse().join("/") : "");

async function paraRevisar() {
  const supabase = await createClient();
  const { data } = await supabase.from("clientes").select("id, nome, cpf, nascimento, telefone, origem").order("nome").limit(5000);
  const clientes = (data ?? []) as (ClienteParaComparar & { origem: string })[];
  return {
    repetidos: gruposDuplicados(clientes),
    cpfComErro: clientes.filter((c) => c.cpf && !cpfValido(c.cpf)),
    semCpf: clientes.filter((c) => !c.cpf && c.origem === "cadastro"),
  };
}

export default async function NovoClientePage() {
  const perfil = await exigirModulo("clientes");
  const podeJuntar = perfil.papel === "admin" || perfil.papel === "gestor";
  const { repetidos, cpfComErro, semCpf } = await paraRevisar();
  const temRevisao = repetidos.length + cpfComErro.length + semCpf.length > 0;

  return (
    <>
      <Link href="/clientes" className="mb-3 inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-primaria">
        <ArrowLeft className="size-4" aria-hidden /> Clientes
      </Link>
      <CabecalhoPagina
        titulo="Cadastrar clientes antigos"
        descricao="Para quem já viajou com a Bora Ali. Salve e já digite o próximo: a lista ao lado mostra quem entrou agora e o que ficou faltando. O CPF é conferido enquanto você digita e o sistema avisa se a pessoa já estiver cadastrada."
      />

      {temRevisao ? (
        <details className="cartao mb-6 p-4 text-sm">
          <summary className="flex cursor-pointer items-center gap-2 font-semibold text-amber-800">
            <TriangleAlert className="size-4" aria-hidden />
            Cadastros para revisar:{" "}
            {[
              repetidos.length ? `${repetidos.length} possível(is) repetido(s)` : null,
              cpfComErro.length ? `${cpfComErro.length} CPF com erro` : null,
              semCpf.length ? `${semCpf.length} sem CPF` : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </summary>
          <div className="mt-3 grid gap-4 md:grid-cols-3">
            {repetidos.length ? (
              <div>
                <p className="mb-1 font-medium text-slate-800">Parecem a mesma pessoa</p>
                <p className="mb-2 text-xs text-slate-500">
                  Juntar mantém o cadastro mais antigo, passa para ele o que só o outro tinha (CPF, viagens, reservas, atendimentos) e apaga o repetido.
                </p>
                {podeJuntar && repetidos.length > 1 ? (
                  <p className="mb-2"><BotaoJuntar grupos={repetidos.map((g) => g.map((c) => c.id))} rotulo={`Juntar todos (${repetidos.length})`} /></p>
                ) : null}
                <ul className="space-y-2">
                  {repetidos.map((g) => (
                    <li key={g[0].id} className="rounded-lg bg-amber-50 p-2">
                      {g.map((c) => (
                        <Link key={c.id} href={`/clientes/${c.id}`} className="block hover:underline">
                          {c.nome} <span className="text-xs text-slate-500">#{c.id}{c.nascimento ? ` · ${dataBR(c.nascimento)}` : ""}{c.cpf ? " · com CPF" : " · sem CPF"}</span>
                        </Link>
                      ))}
                      {podeJuntar ? <div className="mt-1"><BotaoJuntar grupos={[g.map((c) => c.id)]} rotulo="Juntar" /></div> : null}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            {cpfComErro.length ? (
              <div>
                <p className="mb-1 font-medium text-slate-800">CPF que não confere</p>
                <ul className="space-y-1">
                  {cpfComErro.map((c) => (
                    <li key={c.id}><Link href={`/clientes/${c.id}`} className="text-red-700 hover:underline">{c.nome}</Link></li>
                  ))}
                </ul>
              </div>
            ) : null}
            {semCpf.length ? (
              <div>
                <p className="mb-1 font-medium text-slate-800">Cadastrados sem CPF</p>
                <p className="mb-2 text-xs text-slate-500">Sem CPF, a reserva pelo site não junta com a ficha.</p>
                <ul className="space-y-1">
                  {semCpf.map((c) => (
                    <li key={c.id}><Link href={`/clientes/${c.id}`} className="hover:underline">{c.nome}</Link></li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        </details>
      ) : null}

      <FormNovoCliente />
    </>
  );
}
