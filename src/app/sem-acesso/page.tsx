import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { sair } from "@/app/login/actions";
import { getPerfil } from "@/lib/sessao";

export const metadata: Metadata = { title: "Sem acesso" };

export default async function SemAcessoPage() {
  // Se a pessoa já tem perfil ativo, não precisa estar aqui.
  if (await getPerfil()) redirect("/");

  return (
    <main className="flex min-h-screen items-center justify-center px-6">
      <div className="cartao w-full max-w-md p-8 text-center">
        <div className="mx-auto mb-5 grid size-14 place-items-center rounded-2xl bg-amber-50 text-amber-600">
          <ShieldCheck className="size-7" aria-hidden />
        </div>
        <h1 className="text-xl font-bold text-slate-900">Conta sem acesso ao CRM</h1>
        <p className="mt-2 text-sm text-slate-500">
          Sua conta entrou, mas ainda não foi liberada no CRM ou está desativada. Peça a um administrador para
          cadastrar você em Usuários.
        </p>
        <form action={sair} className="mt-6">
          <button type="submit" className="botao-primario w-full">Sair e entrar com outra conta</button>
        </form>
      </div>
    </main>
  );
}
