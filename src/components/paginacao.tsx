import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "@/components/link";
import { formatarNumero } from "@/lib/formato";

/** Página pedida em ?pag=, sempre dentro do que existe. Mostrar tudo de uma vez pesa no servidor (erro 1102). */
export function paginar<T>(itens: T[], pedido: unknown, porPagina: number) {
  const paginas = Math.max(1, Math.ceil(itens.length / porPagina));
  const n = typeof pedido === "string" && /^\d{1,5}$/.test(pedido) ? Number(pedido) : 1;
  const pagina = Math.min(Math.max(1, n), paginas);
  const inicio = (pagina - 1) * porPagina;
  return { itens: itens.slice(inicio, inicio + porPagina), pagina, paginas, inicio, total: itens.length };
}

type Props = { pagina: number; paginas: number; inicio: number; mostrados: number; total: number; href: (pagina: number) => string };

export function Paginacao({ pagina, paginas, inicio, mostrados, total, href }: Props) {
  if (paginas <= 1) return null;
  const classe = "botao-secundario px-3 py-2";
  return (
    <nav aria-label="Páginas" className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm text-slate-500">
      <span>Mostrando {formatarNumero(inicio + 1)} a {formatarNumero(inicio + mostrados)} de {formatarNumero(total)}</span>
      <span className="flex items-center gap-2">
        {pagina > 1 ? <Link href={href(pagina - 1)} className={classe}><ChevronLeft className="size-4" aria-hidden /> Anterior</Link> : null}
        <span>Página {pagina} de {paginas}</span>
        {pagina < paginas ? <Link href={href(pagina + 1)} className={classe}>Próxima <ChevronRight className="size-4" aria-hidden /></Link> : null}
      </span>
    </nav>
  );
}
