"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Search, X } from "lucide-react";
import { normalizarNome } from "@/lib/duplicados";
import { cpfValido } from "@/lib/cpf";
import { idDoClientePorCpf } from "@/app/(crm)/clientes/actions";

export type OpcaoCliente = {
  id: number;
  nome: string;
  /** Só os 2 últimos dígitos, para diferenciar homônimos sem expor o CPF. */
  cpfFinal?: string | null;
  telefone?: string | null;
  cidade?: string | null;
};

const digitos = (v: string | null | undefined) => (v ?? "").replace(/\D/g, "");

export function filtrarOpcoes(
  opcoes: OpcaoCliente[],
  busca: string,
  limite = 8,
): OpcaoCliente[] {
  const q = normalizarNome(busca);
  const qd = digitos(busca);
  if (!q && qd.length < 3) return [];
  const partes = q.split(" ").filter(Boolean);
  const saida: { o: OpcaoCliente; nota: number }[] = [];
  for (const o of opcoes) {
    const nome = normalizarNome(o.nome);
    let nota = -1;
    if (partes.length && partes.every((p) => nome.includes(p)))
      nota = nome.startsWith(partes[0]) ? 0 : 1;
    else if (qd.length >= 3 && digitos(o.telefone).includes(qd)) nota = 2;
    if (nota >= 0) saida.push({ o, nota });
  }
  return saida
    .sort((a, b) => a.nota - b.nota || a.o.nome.localeCompare(b.o.nome))
    .slice(0, limite)
    .map((x) => x.o);
}

/**
 * Campo de cliente com busca: digite o CPF completo, parte do nome (sem precisar de acento) ou do telefone.
 * Envia o id escolhido num campo escondido com o `name` informado.
 */
export function BuscaCliente({
  opcoes,
  name = "cliente_id",
  required,
  placeholder = "Digite o CPF, nome ou telefone…",
  aoEscolher,
  excluir,
}: {
  opcoes: OpcaoCliente[];
  name?: string;
  required?: boolean;
  placeholder?: string;
  aoEscolher?: (c: OpcaoCliente | null) => void;
  excluir?: number;
}) {
  const id = useId();
  const entrada = useRef<HTMLInputElement>(null);
  const [busca, setBusca] = useState("");
  const [escolhido, setEscolhido] = useState<OpcaoCliente | null>(null);
  const [ativo, setAtivo] = useState(0);
  const [aberto, setAberto] = useState(false);

  // Quando o formulário é limpo depois de salvar, volta a pedir o cliente.
  const caixa = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const form = caixa.current?.closest("form");
    if (!form) return;
    const limpar = () => {
      setEscolhido(null);
      setBusca("");
    };
    form.addEventListener("reset", limpar);
    return () => form.removeEventListener("reset", limpar);
  }, []);

  const resultados = useMemo(
    () =>
      filtrarOpcoes(
        excluir ? opcoes.filter((o) => o.id !== excluir) : opcoes,
        busca,
      ),
    [opcoes, busca, excluir],
  );

  // CPF completo: identifica o cliente na hora e já deixa escolhido
  const ultima = useRef("");
  const [avisoCpf, setAvisoCpf] = useState("");
  async function mudarBusca(texto: string) {
    setBusca(texto);
    setAtivo(0);
    setAberto(true);
    ultima.current = texto;
    setAvisoCpf("");
    if (!/^[\d.\-\s]+$/.test(texto) || !cpfValido(texto)) return;
    setAvisoCpf("Procurando o CPF…");
    const id = await idDoClientePorCpf(texto).catch(() => undefined);
    if (ultima.current !== texto) return;
    if (id === undefined) return setAvisoCpf("Sem conexão. Tente de novo.");
    const c = id === null ? undefined : opcoes.find((o) => o.id === id);
    if (c && c.id !== excluir) escolher(c);
    else setAvisoCpf(c ? "Esse CPF é deste mesmo cliente." : "Nenhum cliente com esse CPF.");
  }

  function escolher(c: OpcaoCliente | null) {
    ultima.current = "";
    setAvisoCpf("");
    setEscolhido(c);
    setBusca("");
    setAberto(false);
    aoEscolher?.(c);
    if (!c) queueMicrotask(() => entrada.current?.focus());
  }

  const detalhe = (c: OpcaoCliente) =>
    [c.cidade, c.telefone, c.cpfFinal ? `CPF final ${c.cpfFinal}` : null]
      .filter(Boolean)
      .join(" · ");

  return (
    <div ref={caixa}>
      {escolhido ? renderEscolhido(escolhido) : renderBusca()}
    </div>
  );

  function renderEscolhido(escolhido: OpcaoCliente) {
    return (
      <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
        <input type="hidden" name={name} value={escolhido.id} />
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-slate-900">
            {escolhido.nome}
          </p>
          {detalhe(escolhido) ? (
            <p className="truncate text-xs text-slate-500">
              {detalhe(escolhido)}
            </p>
          ) : null}
        </div>
        <button
          type="button"
          onClick={() => escolher(null)}
          className="rounded-lg p-1.5 text-slate-400 hover:bg-white hover:text-slate-700"
          aria-label="Trocar cliente"
        >
          <X className="size-4" aria-hidden />
        </button>
      </div>
    );
  }

  function renderBusca() {
    return (
      <div className="relative">
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400"
            aria-hidden
          />
          <input
            ref={entrada}
            type="search"
            role="combobox"
            aria-expanded={aberto && resultados.length > 0}
            aria-controls={`${id}-lista`}
            aria-autocomplete="list"
            autoComplete="off"
            value={busca}
            placeholder={placeholder}
            // Um campo vazio com required impede enviar sem escolher; o valor real vai no campo escondido.
            required={required}
            onChange={(e) => mudarBusca(e.target.value)}
            onFocus={() => setAberto(true)}
            onBlur={() => setTimeout(() => setAberto(false), 150)}
            onKeyDown={(e) => {
              if (!resultados.length) return;
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setAtivo((a) => Math.min(a + 1, resultados.length - 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setAtivo((a) => Math.max(a - 1, 0));
              } else if (e.key === "Enter") {
                e.preventDefault();
                escolher(resultados[ativo] ?? null);
              }
            }}
            className="campo pl-9"
          />
        </div>
        {aberto && busca ? (
          <ul
            id={`${id}-lista`}
            role="listbox"
            className="absolute z-30 mt-1 max-h-72 w-full overflow-y-auto rounded-xl border border-slate-200 bg-white p-1 shadow-lg"
          >
            {resultados.length ? (
              resultados.map((c, i) => (
                <li key={c.id} role="option" aria-selected={i === ativo}>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => escolher(c)}
                    onMouseEnter={() => setAtivo(i)}
                    className={`block w-full rounded-lg px-3 py-2 text-left ${i === ativo ? "bg-primaria/10" : ""}`}
                  >
                    <span className="block text-sm font-medium text-slate-900">
                      {c.nome}
                    </span>
                    {detalhe(c) ? (
                      <span className="block text-xs text-slate-500">
                        {detalhe(c)}
                      </span>
                    ) : null}
                  </button>
                </li>
              ))
            ) : (
              <li className="px-3 py-2 text-sm text-slate-500">
                {avisoCpf || "Nenhum cliente encontrado."}
              </li>
            )}
          </ul>
        ) : null}
      </div>
    );
  }
}
