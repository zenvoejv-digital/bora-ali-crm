import type { Metadata } from "next";
import Link from "@/components/link";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { CabecalhoPagina } from "@/components/cabecalho-pagina";
import { exigirModulo } from "@/lib/sessao";
import { FormViagem } from "../form-viagem";

export const metadata: Metadata = { title: "Nova viagem" };

export default async function NovaViagemPage() {
  const perfil = await exigirModulo("pacotes");
  if (perfil.papel === "vendedor") redirect("/pacotes");
  return (
    <>
      <Link href="/pacotes" className="mb-3 inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-primaria">
        <ArrowLeft className="size-4" aria-hidden /> Agenda de viagens
      </Link>
      <CabecalhoPagina titulo="Nova viagem" descricao="Preencha o básico (destino, data e preço). O resto pode ficar para depois. Ao salvar, já aparece no site." />
      <div className="max-w-3xl">
        <FormViagem />
      </div>
    </>
  );
}
