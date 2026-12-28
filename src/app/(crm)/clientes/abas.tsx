import Link from "@/components/link";
import clsx from "clsx";
import { Cake, Megaphone, Users } from "lucide-react";
import { hojeSP, MESES } from "@/lib/aniversario";

/** Abas do módulo Clientes. */
export function AbasClientes({ ativa }: { ativa: "todos" | "aniversariantes" | "campanhas" }) {
  const mes = hojeSP().mes;
  const abas = [
    { id: "todos", href: "/clientes", rotulo: "Todos os clientes", Icone: Users },
    { id: "aniversariantes", href: `/clientes?aniversario=${mes}`, rotulo: `Aniversariantes de ${MESES[mes - 1]}`, Icone: Cake },
    { id: "campanhas", href: "/clientes/campanhas", rotulo: "Campanhas por viagem", Icone: Megaphone },
  ] as const;
  return (
    <nav aria-label="Seções de clientes" className="mb-5 flex gap-1 overflow-x-auto border-b border-slate-200">
      {abas.map(({ id, href, rotulo, Icone }) => (
        <Link
          key={id}
          href={href}
          aria-current={ativa === id ? "page" : undefined}
          className={clsx(
            "-mb-px inline-flex shrink-0 items-center gap-2 border-b-2 px-3.5 py-2.5 text-sm font-semibold transition",
            ativa === id ? "border-primaria text-primaria" : "border-transparent text-slate-500 hover:text-slate-800",
          )}
        >
          <Icone className="size-4" aria-hidden /> {rotulo}
        </Link>
      ))}
    </nav>
  );
}
