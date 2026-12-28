"use client";

import { enterProximoCampo } from "@/lib/enter-proximo-campo";

import Link from "@/components/link";
import { useActionState, useCallback, useEffect, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { CircleAlert, CircleCheck, ExternalLink, Pencil, Plus, TriangleAlert, Trash2, UserCheck } from "lucide-react";
import { Campo } from "@/components/form-acao";
import { cpfMascarado, diagnosticoCpf, formatarCpf } from "@/lib/cpf";
import { clientesPorNascimento, criarCliente, verificarCliente, type ClienteMesmaData, type ClienteSalvo, type DuplicadoEncontrado, type EstadoCadastro } from "../actions";
import { normalizarNome } from "@/lib/duplicados";
import { EditarRapido } from "./editar-rapido";

const CHAVE = "bora-ali:cadastrados-agora";

function formatarTelefone(v: string) {
  const d = v.replace(/\D/g, "").slice(0, 11);
  if (d.length <= 2) return d ? `(${d}` : "";
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

function avisoNascimento(v: string): string {
  if (!v) return "";
  const ano = Number(v.slice(0, 4));
  const agora = new Date().getFullYear();
  if (ano > agora) return "Data no futuro: confira o ano.";
  if (agora - ano > 105) return "Mais de 105 anos: confira o ano.";
  return "";
}

const dataBR = (iso: string | null) => (iso ? iso.split("-").reverse().join("/") : "");

function pendencias(c: ClienteSalvo) {
  const p: string[] = [];
  if (!c.cpf) p.push("sem CPF");
  if (!c.nascimento) p.push("sem nascimento");
  if (!c.telefone) p.push("sem WhatsApp");
  if (!c.viagens) p.push("sem viagens");
  return p;
}

// Lista "Cadastrados agora": guardada na aba do navegador (some ao fechar a aba).
const ouvintes = new Set<() => void>();
function lerBruto(): string {
  try {
    return sessionStorage.getItem(CHAVE) ?? "[]";
  } catch {
    return memoria;
  }
}
let memoria = "[]";
function gravarSalvos(lista: ClienteSalvo[]) {
  memoria = JSON.stringify(lista);
  try {
    sessionStorage.setItem(CHAVE, memoria);
  } catch {
    /* sem armazenamento: fica só na memória */
  }
  ouvintes.forEach((f) => f());
}
function assinar(f: () => void) {
  ouvintes.add(f);
  return () => ouvintes.delete(f);
}
let cacheBruto = "";
let cacheLista: ClienteSalvo[] = [];
function parse(bruto: string): ClienteSalvo[] {
  if (bruto === cacheBruto) return cacheLista;
  cacheBruto = bruto;
  try {
    const v = JSON.parse(bruto);
    cacheLista = Array.isArray(v) ? v : [];
  } catch {
    cacheLista = [];
  }
  return cacheLista;
}

export function FormNovoCliente() {
  const [estado, enviar, enviando] = useActionState<EstadoCadastro, FormData>(criarCliente, null);
  const formRef = useRef<HTMLFormElement>(null);
  const nomeRef = useRef<HTMLInputElement>(null);
  const nascRef = useRef<HTMLInputElement>(null);
  const ultimaBusca = useRef(0);
  const cpfRef = useRef<HTMLInputElement>(null);

  const [viagens, setViagens] = useState(1);
  const [cpf, setCpf] = useState("");
  const [cpfTocado, setCpfTocado] = useState(false);
  const [telefone, setTelefone] = useState("");
  const [nascimento, setNascimento] = useState("");
  const [mesmaData, setMesmaData] = useState<ClienteMesmaData[] | null>(null);
  const [buscandoData, setBuscandoData] = useState(false);
  const [nomeDigitado, setNomeDigitado] = useState("");
  const [parecidos, setParecidos] = useState<DuplicadoEncontrado[]>([]);
  const [confirmado, setConfirmado] = useState(false);
  const salvos = parse(useSyncExternalStore(assinar, lerBruto, () => "[]"));
  const [ultimaResposta, setUltimaResposta] = useState<number | undefined>(undefined);
  const [, verificar] = useTransition();

  const [editando, setEditando] = useState<number | null>(null);

  const diag = diagnosticoCpf(cpf);
  const cpfComErro = diag.estado === "invalido" || (cpfTocado && diag.estado === "incompleto");

  // Uma resposta nova do servidor: guarda o salvo, limpa o formulário e volta para o nome.
  // (Ajuste de estado durante a renderização, padrão recomendado pelo React para reagir a props/estado.)
  if (estado?.n !== ultimaResposta) {
    setUltimaResposta(estado?.n);
    if (estado?.ok && estado.cliente) {
      setCpf("");
      setCpfTocado(false);
      setTelefone("");
      setNascimento("");
      setMesmaData(null);
      setNomeDigitado("");
      setParecidos([]);
      setConfirmado(false);
      setViagens(1);
    } else if (estado?.duplicados?.length) {
      setParecidos(estado.duplicados);
    }
  }

  useEffect(() => {
    if (!estado) return;
    if (estado.ok) {
      if (estado.cliente) {
        const novo = estado.cliente;
        gravarSalvos([novo, ...parse(lerBruto()).filter((x) => x.id !== novo.id)].slice(0, 100));
      }
      // Mantém cidade e "aceita novidades" do cliente anterior; limpa o resto.
      const f = formRef.current;
      if (f) {
        const cidade = (f.elements.namedItem("cidade") as HTMLInputElement | null)?.value ?? "";
        const aceita = (f.elements.namedItem("aceita_novidades") as HTMLInputElement | null)?.checked ?? true;
        f.reset();
        const c = f.elements.namedItem("cidade") as HTMLInputElement | null;
        const a = f.elements.namedItem("aceita_novidades") as HTMLInputElement | null;
        if (c) c.value = cidade;
        if (a) a.checked = aceita;
      }
      cpfRef.current?.focus();
    } else if (estado.campo === "cpf") {
      cpfRef.current?.focus();
    }
  }, [estado]);

  /** Data completa: mostra na hora quem já está cadastrado com esse nascimento. */
  function mudarNascimento(v: string) {
    setNascimento(v);
    const ano = Number(v.slice(0, 4));
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || ano < 1900 || ano > new Date().getFullYear()) {
      setMesmaData(null);
      return;
    }
    const id = ++ultimaBusca.current;
    setBuscandoData(true);
    clientesPorNascimento(v)
      .then((r) => {
        if (id === ultimaBusca.current) setMesmaData(r);
      })
      .catch(() => {
        if (id === ultimaBusca.current) setMesmaData([]);
      })
      .finally(() => {
        if (id === ultimaBusca.current) setBuscandoData(false);
      });
  }

  // com o nome começando a ser digitado, a lista fica só com quem combina
  const partesNome = normalizarNome(nomeDigitado).split(" ").filter(Boolean);
  const mesmaDataFiltrada = (mesmaData ?? []).filter((c) => {
    if (!partesNome.length) return true;
    const n = normalizarNome(c.nome);
    return partesNome.every((p) => n.includes(p));
  });

  function conferirParecidos(cpfAgora: string = cpf) {
    const f = formRef.current;
    if (!f) return;
    const nome = (f.elements.namedItem("nome") as HTMLInputElement).value;
    verificar(async () => {
      const r = await verificarCliente({ nome, cpf: cpfAgora, nascimento, telefone });
      setParecidos(r);
      setConfirmado(false);
    });
  }

  function limparLista() {
    gravarSalvos([]);
  }

  const mesmoCpf = diag.estado === "ok" ? parecidos.filter((p) => p.motivo === "mesmo CPF") : [];

  const bloqueado = enviando || diag.estado === "invalido" || diag.estado === "incompleto";

  const fecharEdicao = useCallback(() => setEditando(null), []);
  // depois de salvar a ficha, atualiza as listas de quem já está cadastrado
  const fichaSalva = useCallback(() => {
    if (nascimento) mudarNascimento(nascimento);
    if (parecidos.length) conferirParecidos();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nascimento, parecidos.length, cpf, telefone]);

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <form ref={formRef} action={enviar} onKeyDown={enterProximoCampo} className="cartao space-y-5 p-6">
        <fieldset className="grid gap-4 sm:grid-cols-2">
          <legend className="mb-2 text-sm font-semibold text-slate-900">Dados do cliente</legend>
          <label className="block text-sm">
            <span className="mb-1 block font-medium text-slate-700">CPF</span>
            <input
              ref={cpfRef}
              name="cpf"
              autoFocus
              inputMode="numeric"
              autoComplete="off"
              maxLength={14}
              placeholder="000.000.000-00"
              value={cpf}
              onChange={(e) => {
                const novo = formatarCpf(e.target.value);
                setCpf(novo);
                if (diagnosticoCpf(novo).estado === "ok" && novo !== cpf) conferirParecidos(novo);
              }}
              onBlur={() => {
                setCpfTocado(true);
                if (diag.estado === "ok") conferirParecidos();
              }}
              aria-invalid={cpfComErro}
              aria-describedby="cpf-aviso"
              className={`campo ${cpfComErro ? "border-red-400 bg-red-50 focus:border-red-500" : diag.estado === "ok" ? "border-emerald-400" : ""}`}
            />
            <span id="cpf-aviso" className={`mt-1 flex items-start gap-1 text-xs ${cpfComErro ? "text-red-700" : diag.estado === "ok" ? "text-emerald-700" : "text-slate-400"}`}>
              {cpfComErro ? <CircleAlert className="mt-px size-3.5 shrink-0" aria-hidden /> : diag.estado === "ok" ? <CircleCheck className="mt-px size-3.5 shrink-0" aria-hidden /> : null}
              {diag.estado === "vazio"
                ? "Mostra na hora se já tem cadastro."
                : diag.estado === "incompleto" && !cpfTocado
                  ? diag.mensagem
                  : diag.mensagem}
            </span>
            {diag.estado === "invalido" ? (
              <button type="button" onClick={() => setCpf("")} className="mt-1 text-xs font-medium text-slate-500 underline hover:text-slate-700">
                Não tenho o CPF certo agora: salvar sem CPF
              </button>
            ) : null}
          </label>

          <label className="block text-sm">
            <span className="mb-1 block font-medium text-slate-700">Data de nascimento</span>
            <input
              ref={nascRef}
              name="nascimento"
              type="date"
              className="campo"
              value={nascimento}
              onChange={(e) => mudarNascimento(e.target.value)}
              onBlur={() => conferirParecidos()}
            />
            {avisoNascimento(nascimento) ? <span className="mt-1 block text-xs text-amber-700">{avisoNascimento(nascimento)}</span> : <span className="mt-1 block text-xs text-slate-400">Mostra na hora quem já está cadastrado.</span>}
          </label>

          {mesmoCpf.length ? (
            <div role="alert" className="rounded-xl border border-sky-200 bg-sky-50 p-3 text-sm sm:col-span-2">
              <p className="mb-2 font-semibold text-sky-900">Esse CPF já está cadastrado:</p>
              <ul className="space-y-2">
                {mesmoCpf.map((p) => (
                  <li key={p.id} onClick={() => setEditando(p.id)} title="Clique para editar a ficha" className="flex cursor-pointer flex-wrap items-center justify-between gap-2 rounded-lg bg-white px-3 py-2 ring-1 ring-sky-100 hover:ring-sky-300">
                    <div className="min-w-0">
                      <p className="truncate font-medium text-slate-900">{p.nome}</p>
                      <p className="text-xs text-slate-500">{p.nascimento ? `nasc. ${dataBR(p.nascimento)}` : "sem data de nascimento"}</p>
                    </div>
                    <div className="flex shrink-0 gap-2">
                      <button type="button" onClick={(e) => { e.stopPropagation(); setEditando(p.id); }} className="inline-flex items-center gap-1 rounded-lg bg-primaria px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90">
                        <Pencil className="size-3.5" aria-hidden /> Editar ficha
                      </button>
                      <Link href={`/clientes/${p.id}`} target="_blank" onClick={(e) => e.stopPropagation()} className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50">
                        Ver <ExternalLink className="size-3" aria-hidden />
                      </Link>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {nascimento && mesmaData !== null ? (
            <div className="sm:col-span-2" aria-live="polite">
              {buscandoData ? (
                <p className="text-xs text-slate-400">Procurando…</p>
              ) : mesmaDataFiltrada.length ? (
                <div className="rounded-xl border border-sky-200 bg-sky-50 p-3 text-sm">
                  <p className="mb-2 font-semibold text-sky-900">
                    {mesmaDataFiltrada.length === 1 ? "Já tem 1 cliente" : `Já tem ${mesmaDataFiltrada.length} clientes`} com nascimento em {dataBR(nascimento)}
                    {nomeDigitado.trim() && mesmaDataFiltrada.length < (mesmaData?.length ?? 0) ? " com esse nome" : ""}. É algum deles?
                  </p>
                  <ul className="space-y-2">
                    {mesmaDataFiltrada.map((c) => (
                      <li key={c.id} onClick={() => setEditando(c.id)} title="Clique para editar a ficha" className="flex cursor-pointer flex-wrap items-center justify-between gap-2 rounded-lg bg-white px-3 py-2 ring-1 ring-sky-100 hover:ring-sky-300">
                        <div className="min-w-0">
                          <p className="truncate font-medium text-slate-900">{c.nome}</p>
                          <p className="text-xs text-slate-500">
                            {[c.telefone, c.cidade, c.cpfFinal ? `CPF final ${c.cpfFinal}` : "sem CPF", `${c.viagens} viage${c.viagens === 1 ? "m" : "ns"}`].filter(Boolean).join(" · ")}
                          </p>
                        </div>
                        <div className="flex shrink-0 gap-2">
                          <button type="button" onClick={(e) => { e.stopPropagation(); setEditando(c.id); }} className="inline-flex items-center gap-1 rounded-lg bg-primaria px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90">
                            <Pencil className="size-3.5" aria-hidden /> Editar ficha
                          </button>
                          <Link href={`/clientes/${c.id}`} target="_blank" onClick={(e) => e.stopPropagation()} className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50">
                            Ver <ExternalLink className="size-3" aria-hidden />
                          </Link>
                        </div>
                      </li>
                    ))}
                  </ul>
                  <p className="mt-2 text-xs text-sky-800">Clique no cliente para editar a ficha aqui mesmo. Se não for nenhum, continue o cadastro abaixo.</p>
                </div>
              ) : (
                <p className="flex items-center gap-1.5 text-xs text-emerald-700">
                  <CircleCheck className="size-3.5" aria-hidden /> Ninguém cadastrado com essa data{nomeDigitado.trim() ? " e esse nome" : ""}. Pode cadastrar.
                </p>
              )}
            </div>
          ) : null}

          <div className="sm:col-span-2">
            <Campo rotulo="Nome completo *">
              <input ref={nomeRef} name="nome" required minLength={3} maxLength={150} className="campo" autoComplete="off" onChange={(e) => setNomeDigitado(e.target.value)} onBlur={() => conferirParecidos()} />
            </Campo>
          </div>

          <Campo rotulo="WhatsApp">
            <input name="telefone" type="tel" inputMode="tel" maxLength={16} className="campo" placeholder="(11) 90000-0000" value={telefone} onChange={(e) => setTelefone(formatarTelefone(e.target.value))} />
          </Campo>
          <Campo rotulo="E-mail"><input name="email" type="email" maxLength={150} className="campo" /></Campo>
          <Campo rotulo="Cidade"><input name="cidade" maxLength={100} className="campo" defaultValue="Salto" /></Campo>
          <label className="flex items-center gap-2 self-end pb-2.5 text-sm text-slate-700">
            <input type="checkbox" name="aceita_novidades" defaultChecked className="size-4 accent-[var(--cor-primaria)]" /> Aceita receber novidades
          </label>
          <div className="sm:col-span-2">
            <Campo rotulo="Observações"><textarea name="observacoes" rows={2} maxLength={2000} className="campo" placeholder="Ex.: prefere viagens de praia, sempre vai com a irmã" /></Campo>
          </div>
        </fieldset>

        <fieldset className="space-y-3">
          <legend className="mb-2 text-sm font-semibold text-slate-900">Viagens que já fez com a Bora Ali</legend>
          {Array.from({ length: viagens }, (_, i) => (
            <div key={i} className="grid gap-3 rounded-xl bg-slate-50 p-3 sm:grid-cols-[2fr_1fr_1fr]">
              <Campo rotulo={`Destino ${i + 1}`}><input name={`v_destino_${i}`} maxLength={150} className="campo" placeholder="Ex.: Copacabana" /></Campo>
              <Campo rotulo="Data da viagem"><input name={`v_data_${i}`} type="date" className="campo" /></Campo>
              <Campo rotulo="Valor pago (R$)"><input name={`v_valor_${i}`} inputMode="decimal" className="campo" placeholder="0,00" /></Campo>
            </div>
          ))}
          {viagens < 8 ? (
            <button type="button" onClick={() => setViagens((n) => n + 1)} className="botao-secundario">
              <Plus className="size-4" aria-hidden /> Outra viagem
            </button>
          ) : null}
        </fieldset>

        {parecidos.length ? (
          <div role="alert" className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
            <p className="flex items-center gap-1.5 font-semibold">
              <TriangleAlert className="size-4" aria-hidden /> Parece que esta pessoa já está cadastrada
            </p>
            <ul className="mt-2 space-y-1">
              {parecidos.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center gap-x-2">
                  <Link href={`/clientes/${p.id}`} target="_blank" className="inline-flex items-center gap-1 font-medium underline">
                    {p.nome} <ExternalLink className="size-3" aria-hidden />
                  </Link>
                  <span className="text-amber-800">
                    ({p.motivo}
                    {p.nascimento ? `, nasc. ${dataBR(p.nascimento)}` : ""}
                    {p.cpfFinal ? `, CPF final ${p.cpfFinal}` : ", sem CPF"})
                  </span>
                  <button type="button" onClick={(e) => { e.stopPropagation(); setEditando(p.id); }} className="inline-flex items-center gap-1 rounded-lg bg-amber-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-amber-700">
                    <Pencil className="size-3" aria-hidden /> Editar ficha
                  </button>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-amber-800">Se for a mesma pessoa, toque em &quot;Editar ficha&quot; e complete ali mesmo (CPF, viagens). Se for outra pessoa com o mesmo nome, marque abaixo.</p>
            <label className="mt-2 flex items-center gap-2 font-medium">
              <input type="checkbox" checked={confirmado} onChange={(e) => setConfirmado(e.target.checked)} className="size-4" /> É outra pessoa, pode salvar
            </label>
          </div>
        ) : null}
        <input type="hidden" name="confirmar_duplicado" value={confirmado ? "1" : ""} />

        <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 pt-4">
          <button type="submit" name="depois" value="outro" disabled={bloqueado || (parecidos.length > 0 && !confirmado)} className="botao-primario">
            <UserCheck className="size-4" aria-hidden />
            {enviando ? "Salvando…" : "Salvar e cadastrar o próximo"}
          </button>
          <button type="submit" name="depois" value="ficha" disabled={bloqueado || (parecidos.length > 0 && !confirmado)} className="botao-secundario">
            Salvar e abrir a ficha
          </button>
          {estado?.mensagem && !(estado.duplicados?.length && parecidos.length) ? (
            <p role={estado.ok ? "status" : "alert"} className={`flex items-center gap-1.5 text-sm ${estado.ok ? "text-emerald-700" : "text-red-700"}`}>
              {estado.ok ? <CircleCheck className="size-4" aria-hidden /> : <CircleAlert className="size-4" aria-hidden />}
              {estado.ok && estado.cliente ? `${estado.cliente.nome.split(" ")[0]} salvo(a). Pode digitar o próximo.` : estado.mensagem}
            </p>
          ) : null}
        </div>
        {diag.estado === "incompleto" ? <p className="-mt-2 text-xs text-slate-500">Termine o CPF ou apague o campo para poder salvar.</p> : null}
      </form>

      <aside className="cartao h-fit p-5 xl:sticky xl:top-6" aria-label="Cadastrados agora">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-900">
            Cadastrados agora <span className="ml-1 rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">{salvos.length}</span>
          </h2>
          {salvos.length ? (
            <button type="button" onClick={limparLista} className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-700" title="Só limpa esta lista; os clientes continuam salvos">
              <Trash2 className="size-3.5" aria-hidden /> Limpar lista
            </button>
          ) : null}
        </div>
        {salvos.length ? (
          <>
            <p className="mt-1 text-xs text-slate-500">
              {salvos.filter((c) => pendencias(c).length === 0).length} completos · {salvos.filter((c) => pendencias(c).length > 0).length} com algo faltando
            </p>
            <ul className="mt-3 max-h-[70vh] divide-y divide-slate-100 overflow-y-auto">
              {salvos.map((c) => {
                const falta = pendencias(c);
                return (
                  <li key={c.id} className="py-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-slate-900">{c.nome}</p>
                        <p className="text-xs text-slate-500">
                          {[c.cpf ? cpfMascarado(c.cpf) : null, c.telefone, c.nascimento ? `nasc. ${dataBR(c.nascimento)}` : null, c.viagens ? `${c.viagens} viage${c.viagens === 1 ? "m" : "ns"}` : null]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>
                        {falta.length ? (
                          <p className="mt-1 flex flex-wrap gap-1">
                            {falta.map((f) => (
                              <span key={f} className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800">{f}</span>
                            ))}
                          </p>
                        ) : null}
                      </div>
                      <Link href={`/clientes/${c.id}`} target="_blank" className="shrink-0 text-xs font-medium text-primaria hover:underline">
                        {falta.length ? "Completar" : "Ficha"}
                      </Link>
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
        ) : (
          <p className="mt-2 text-sm text-slate-500">Os clientes que você salvar aparecem aqui, para conferir sem sair da página.</p>
        )}
      </aside>
      {editando !== null ? <EditarRapido id={editando} aoFechar={fecharEdicao} aoSalvar={fichaSalva} /> : null}
    </div>
  );
}
