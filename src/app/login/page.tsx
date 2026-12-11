import type { Metadata } from "next";
import Image from "next/image";
import { Bus, MapPin, Plane } from "lucide-react";
import { LoginForm } from "./login-form";
import { EstiloMarca } from "@/components/estilo-marca";
import { getMarca } from "@/lib/sessao";
import { destinoSeguro } from "@/lib/rotas";

export const metadata: Metadata = { title: "Entrar" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const params = await searchParams;
  const nextBruto = typeof params.next === "string" ? params.next : undefined;
  const next = nextBruto ? destinoSeguro(nextBruto) : undefined;
  const marca = await getMarca();

  return (
    <div className="grid min-h-screen lg:grid-cols-[1.1fr_1fr]">
      <EstiloMarca marca={marca} />

      {/* Painel da marca */}
      <aside className="relative hidden overflow-hidden bg-primaria text-white lg:flex lg:flex-col lg:justify-between lg:p-12">
        <div
          aria-hidden
          className="absolute inset-0 opacity-90"
          style={{
            background:
              "radial-gradient(1200px 500px at 110% 110%, color-mix(in srgb, var(--cor-secundaria) 55%, transparent), transparent 60%), radial-gradient(700px 400px at -10% -10%, rgba(255,255,255,.14), transparent 60%)",
          }}
        />
        <svg aria-hidden className="absolute inset-0 h-full w-full opacity-25" viewBox="0 0 600 800" preserveAspectRatio="none">
          <path d="M-20 650 C 150 560, 220 700, 360 520 S 560 300, 640 160" fill="none" stroke="white" strokeWidth="2" strokeDasharray="6 10" />
        </svg>

        <div className="relative flex items-center gap-3">
          {marca.logoUrl ? (
            <Image src={marca.logoUrl} alt="" width={52} height={52} className="rounded-full bg-white p-0.5" />
          ) : null}
          <span className="text-lg font-semibold tracking-tight">{marca.nomeEmpresa}</span>
        </div>

        <div className="relative max-w-md space-y-5">
          <h1 className="text-4xl font-bold leading-tight tracking-tight">
            Cada viagem começa com um bom atendimento.
          </h1>
          <p className="text-white/80">
            Leads, orçamentos, reservas e clientes da agência num só lugar.
          </p>
          <ul className="flex flex-wrap gap-2 pt-2 text-sm">
            {[
              { i: Bus, t: "Excursões" },
              { i: Plane, t: "Pacotes" },
              { i: MapPin, t: "Salto/SP" },
            ].map(({ i: Icone, t }) => (
              <li key={t} className="inline-flex items-center gap-1.5 rounded-full bg-white/12 px-3 py-1.5 ring-1 ring-white/20 backdrop-blur">
                <Icone className="size-4 text-secundaria" aria-hidden /> {t}
              </li>
            ))}
          </ul>
        </div>

        <p className="relative text-xs text-white/60">© {new Date().getFullYear()} {marca.nomeEmpresa}</p>
      </aside>

      {/* Formulário */}
      <main className="flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-sm">
          <div className="mb-8 flex flex-col items-center text-center lg:items-start lg:text-left">
            {marca.logoUrl ? (
              <Image src={marca.logoUrl} alt={marca.nomeEmpresa} width={72} height={72} className="mb-5 rounded-full lg:hidden" priority />
            ) : null}
            <h2 className="text-2xl font-bold tracking-tight text-slate-900">Entrar no CRM</h2>
            <p className="mt-1.5 text-sm text-slate-500">Use o e-mail e a senha da sua conta da equipe.</p>
          </div>
          <LoginForm next={next} />
          <p className="mt-8 text-center text-xs text-slate-400">
            Acesso restrito à equipe da {marca.nomeEmpresa}.
          </p>
        </div>
      </main>
    </div>
  );
}
