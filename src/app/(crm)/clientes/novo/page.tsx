import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { CabecalhoPagina } from "@/components/cabecalho-pagina";
import { exigirModulo } from "@/lib/sessao";
import { FormNovoCliente } from "./form";

export const metadata: Metadata = { title: "Cadastrar cliente" };

export default async function NovoClientePage() {
  await exigirModulo("clientes");
  return (
    <>
      <Link href="/clientes" className="mb-3 inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-primaria">
        <ArrowLeft className="size-4" aria-hidden /> Clientes
      </Link>
      <CabecalhoPagina
        titulo="Cadastrar cliente antigo"
        descricao="Para quem já viajou com a Bora Ali antes do site. Informe as viagens que a pessoa fez: assim a planilha de inativos calcula há quanto tempo ela não viaja e sugere o próximo destino. Quando ela reservar pelo site, o CPF junta tudo na mesma ficha."
      />
      <div className="cartao max-w-3xl p-6">
        <FormNovoCliente />
      </div>
    </>
  );
}
