"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import clsx from "clsx";
import { LogOut, Menu, X } from "lucide-react";
import { ICONES_MODULOS } from "@/components/icones-modulos";
import { NOME_PAPEL, type Modulo, type Papel } from "@/lib/permissoes";
import type { Marca } from "@/lib/marca";
import { sair } from "@/app/login/actions";

type Props = {
  modulos: Modulo[];
  marca: Marca;
  usuario: { nome: string; email: string; papel: Papel };
};

export function itemAtivo(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

function iniciais(nome: string) {
  return nome
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("");
}

export function Sidebar({ modulos, marca, usuario }: Props) {
  const pathname = usePathname();
  // O menu do celular fica aberto só na página em que foi aberto:
  // trocar de página fecha sozinho, sem efeito colateral.
  const [abertoEm, setAbertoEm] = useState<string | null>(null);
  const aberto = abertoEm === pathname;
  const setAberto = (v: boolean) => setAbertoEm(v ? pathname : null);

  const grupos = ["Comercial", "Operação", "Gestão"] as const;

  const conteudo = (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-3 px-5 py-5">
        {marca.logoUrl ? (
          <Image src={marca.logoUrl} alt="" width={40} height={40} className="rounded-full ring-1 ring-slate-200" />
        ) : (
          <div className="grid size-10 place-items-center rounded-full bg-primaria font-bold text-white">
            {iniciais(marca.nomeEmpresa)}
          </div>
        )}
        <div className="min-w-0">
          <p className="truncate text-sm font-bold text-slate-900">{marca.nomeEmpresa}</p>
          <p className="text-xs font-medium text-secundaria">CRM</p>
        </div>
      </div>

      <nav className="flex-1 space-y-6 overflow-y-auto px-3 pb-4" aria-label="Menu principal">
        {grupos.map((g) => {
          const itens = modulos.filter((m) => m.grupo === g);
          if (itens.length === 0) return null;
          return (
            <div key={g}>
              <p className="px-3 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">{g}</p>
              <ul className="space-y-0.5">
                {itens.map((m) => {
                  const Icone = ICONES_MODULOS[m.id];
                  const ativo = itemAtivo(pathname, m.href);
                  return (
                    <li key={m.id}>
                      <Link
                        href={m.href}
                        aria-current={ativo ? "page" : undefined}
                        className={clsx(
                          "group flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition",
                          ativo
                            ? "bg-primaria text-white shadow-sm"
                            : "text-slate-600 hover:bg-slate-100 hover:text-slate-900",
                        )}
                      >
                        <Icone
                          className={clsx("size-[18px] shrink-0", ativo ? "text-white" : "text-slate-400 group-hover:text-primaria")}
                          aria-hidden
                        />
                        {m.titulo}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </nav>

      <div className="border-t border-slate-200 p-3">
        <div className="flex items-center gap-3 rounded-xl px-2 py-2">
          <div className="grid size-9 shrink-0 place-items-center rounded-full bg-secundaria/15 text-sm font-bold text-secundaria">
            {iniciais(usuario.nome)}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-slate-800">{usuario.nome}</p>
            <p className="truncate text-xs text-slate-500">{NOME_PAPEL[usuario.papel]}</p>
          </div>
          <form action={sair}>
            <button
              type="submit"
              className="rounded-lg p-2 text-slate-400 transition hover:bg-red-50 hover:text-red-600"
              aria-label="Sair"
              title="Sair"
            >
              <LogOut className="size-4" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Barra superior no celular */}
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-slate-200 bg-white/90 px-4 py-3 backdrop-blur lg:hidden">
        <button
          type="button"
          onClick={() => setAberto(true)}
          className="rounded-lg p-2 text-slate-600 hover:bg-slate-100"
          aria-label="Abrir menu"
          aria-expanded={aberto}
          aria-controls="menu-lateral"
        >
          <Menu className="size-5" />
        </button>
        <span className="text-sm font-bold text-slate-900">{marca.nomeEmpresa}</span>
        <span className="size-9" />
      </header>

      {/* Fundo escuro do menu no celular */}
      <div
        className={clsx(
          "fixed inset-0 z-40 bg-slate-900/40 backdrop-blur-sm transition-opacity lg:hidden",
          aberto ? "opacity-100" : "pointer-events-none opacity-0",
        )}
        onClick={() => setAberto(false)}
        aria-hidden
      />

      <aside
        id="menu-lateral"
        className={clsx(
          "fixed inset-y-0 left-0 z-50 w-72 border-r border-slate-200 bg-white transition-transform lg:translate-x-0",
          aberto ? "translate-x-0" : "-translate-x-full",
        )}
      >
        <button
          type="button"
          onClick={() => setAberto(false)}
          className="absolute right-3 top-5 rounded-lg p-2 text-slate-400 hover:bg-slate-100 lg:hidden"
          aria-label="Fechar menu"
        >
          <X className="size-5" />
        </button>
        {conteudo}
      </aside>
    </>
  );
}
