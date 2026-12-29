"use client";

import Link from "@/components/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import clsx from "clsx";
import { Bell, BellRing, Bus, CalendarClock, Wallet, X } from "lucide-react";
import { quandoRelativo, textoQuitacao, type Lembrete, type ResumoLembretes } from "@/lib/lembretes";
import { publicarLembretes, useLembretes } from "@/components/lembretes-store";
import { ativarPush, desativarPush, iphoneSemApp, pushAtivoNesteAparelho, sincronizarPush, suportaPush } from "@/lib/push-cliente";
import { formatoNumero } from "@/lib/intl";

const INTERVALO = 5 * 60 * 1000; // confere a cada 5 minutos (cada conferida gasta processamento na Cloudflare)
const INTERVALO_MIN = 2 * 60 * 1000; // trocar de página ou voltar para a aba só confere de novo depois de 2 minutos
const CHAVE_AVISADOS = "bora-ali:lembretes-avisados";

function lerAvisados(): Record<string, number> {
  try {
    const v = JSON.parse(localStorage.getItem(CHAVE_AVISADOS) ?? "{}");
    return v && typeof v === "object" ? v : {};
  } catch {
    return {};
  }
}

function gravarAvisados(v: Record<string, number>) {
  try {
    // guarda só os dos últimos 7 dias
    const limite = Date.now() - 7 * 86400000;
    localStorage.setItem(CHAVE_AVISADOS, JSON.stringify(Object.fromEntries(Object.entries(v).filter(([, t]) => t > limite))));
  } catch {
    /* sem armazenamento */
  }
}

// Definido pelo componente: abre a agenda pelo roteador do Next quando clicam no aviso.
let irParaAgenda: () => void = () => {};

const suportaNotificacao = () => typeof window !== "undefined" && "Notification" in window;

function avisar(titulo: string, corpo: string, tag: string) {
  if (!suportaNotificacao() || Notification.permission !== "granted") return;
  try {
    const n = new Notification(titulo, { body: corpo, tag, icon: "/logo-bora-ali.jpg" });
    n.onclick = () => {
      window.focus();
      irParaAgenda();
      n.close();
    };
  } catch {
    // Alguns celulares só permitem notificação por service worker: o sino continua avisando dentro do CRM.
  }
}

/**
 * Avisa no navegador cada lembrete que venceu (uma vez por lembrete) e,
 * uma vez por dia, quantos estão vencidos no total.
 */
function notificarNovos(r: ResumoLembretes) {
  if (!suportaNotificacao() || Notification.permission !== "granted") return;
  // Com os avisos do servidor ligados neste aparelho, quem avisa é o servidor (evita aviso em dobro).
  if (pushAtivoNesteAparelho()) return;
  const avisados = lerAvisados();
  const agora = Date.now();
  const novos = r.vencidos.filter((l) => !avisados[`v${l.id}`]);
  const chaveDia = `dia-${r.geradoEm.slice(0, 10)}`;

  if (novos.length === 1) {
    const l = novos[0];
    avisar("⏰ Lembrete vencido", [l.titulo, l.cliente, !l.meu && l.responsavel ? `de ${l.responsavel}` : null].filter(Boolean).join(" · "), `lembrete-${l.id}`);
  } else if (novos.length > 1) {
    avisar(`⏰ ${novos.length} lembretes vencidos`, novos.slice(0, 3).map((l) => l.titulo).join(" · "), "lembretes-vencidos");
  } else if (r.vencidos.length && !avisados[chaveDia]) {
    avisar(`⏰ Você ainda tem ${r.vencidos.length} lembrete(s) vencido(s)`, "Abra a agenda para resolver ou marcar como feito.", "lembretes-vencidos");
  }
  const dia = r.geradoEm.slice(0, 10);
  const quitNovas = (r.quitacoes ?? []).filter((q) => !avisados[`q${q.codigo}-${dia}`]);
  if (quitNovas.length === 1) {
    const q = quitNovas[0];
    avisar(`💰 Restante a receber: ${textoQuitacao(q)}`, `${q.nome} · ${q.destino} · falta ${formatoNumero("pt-BR", { style: "currency", currency: "BRL" }).format(q.restante)}`, `quitar-${q.codigo}`);
  } else if (quitNovas.length > 1) {
    avisar(`💰 ${quitNovas.length} restantes vencem em até 5 dias`, quitNovas.slice(0, 3).map((q) => `${q.nome.split(" ")[0]} (${q.dias <= 0 ? "hoje/vencido" : q.dias + "d"})`).join(" · "), "quitar-varios");
  }
  quitNovas.forEach((q) => (avisados[`q${q.codigo}-${dia}`] = agora));
  const lotNovas = (r.lotadas ?? []).filter((v) => !avisados[`l${v.id}-${v.vagas}`]);
  lotNovas.forEach((v) => avisar(`🚌 Viagem lotada: ${v.destino}`, `${v.data} · ${v.ocupadas} de ${v.vagas} vagas. O site só aceita lista de espera.`, `lotada-${v.id}`));
  lotNovas.forEach((v) => (avisados[`l${v.id}-${v.vagas}`] = agora));
  novos.forEach((l) => (avisados[`v${l.id}`] = agora));
  if (r.vencidos.length) avisados[chaveDia] = agora;
  gravarAvisados(avisados);
}

function Linha({ l, vencido, agora }: { l: Lembrete; vencido: boolean; agora: Date }) {
  return (
    <li>
      <Link href="/agenda" className="block rounded-lg px-2 py-2 hover:bg-slate-50">
        <p className="text-sm font-medium text-slate-900">{l.titulo}</p>
        <p className="text-xs text-slate-500">
          <span className={vencido ? "font-semibold text-red-700" : "text-primaria"}>{quandoRelativo(l.quando, agora)}</span>
          {l.cliente ? ` · ${l.cliente}` : ""}
          {!l.meu && l.responsavel ? ` · ${l.responsavel}` : ""}
          {l.atendimentoId ? " · retorno de atendimento" : ""}
        </p>
      </Link>
    </li>
  );
}

export function SinoLembretes({ inicial }: { inicial: ResumoLembretes }) {
  const resumo = useLembretes(inicial) ?? inicial;
  const [aberto, setAberto] = useState(false);
  const [permissao, setPermissao] = useState<NotificationPermission | "indisponivel">("default");
  const [pushAtivo, setPushAtivo] = useState(false);
  const [iphone, setIphone] = useState(false);
  const [ativando, setAtivando] = useState(false);
  const [erroPush, setErroPush] = useState("");
  const caixa = useRef<HTMLDivElement>(null);

  const ultima = useRef(0);
  const atualizar = useCallback(async () => {
    if (Date.now() - ultima.current < INTERVALO_MIN || document.visibilityState === "hidden") return;
    ultima.current = Date.now();
    try {
      const res = await fetch("/api/lembretes", { cache: "no-store" });
      if (!res.ok || !res.headers.get("content-type")?.includes("json")) return;
      const r = (await res.json()) as ResumoLembretes;
      publicarLembretes(r);
      notificarNovos(r);
    } catch {
      /* sem internet: tenta de novo no próximo ciclo */
    }
  }, []);

  useEffect(() => {
    ultima.current = Date.now(); // a página acabou de trazer os lembretes do servidor
    publicarLembretes(inicial);
  }, [inicial]);

  const router = useRouter();
  useEffect(() => {
    irParaAgenda = () => router.push("/agenda");
  }, [router]);

  // Trocou de página (ex.: marcou um lembrete como feito e voltou): confere de novo.
  const pathname = usePathname();
  useEffect(() => {
    atualizar();
  }, [pathname, atualizar]);

  useEffect(() => {
    const p = suportaNotificacao() ? Notification.permission : "indisponivel";
    // Lê a permissão do navegador depois de montar (não existe no servidor).
    queueMicrotask(() => {
      setPermissao(p);
      setIphone(iphoneSemApp());
      setPushAtivo(pushAtivoNesteAparelho());
    });
    sincronizarPush().then(setPushAtivo);
    notificarNovos(inicial);
    const t = window.setInterval(atualizar, INTERVALO);
    const aoVoltar = () => document.visibilityState === "visible" && atualizar();
    document.addEventListener("visibilitychange", aoVoltar);
    return () => {
      window.clearInterval(t);
      document.removeEventListener("visibilitychange", aoVoltar);
    };
  }, [atualizar, inicial]);

  useEffect(() => {
    if (!aberto) return;
    const fechar = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !caixa.current?.contains(e.target as Node)) setAberto(false);
    };
    document.addEventListener("mousedown", fechar);
    document.addEventListener("keydown", fechar);
    return () => {
      document.removeEventListener("mousedown", fechar);
      document.removeEventListener("keydown", fechar);
    };
  }, [aberto]);

  async function ativar() {
    setErroPush("");
    setAtivando(true);
    try {
      if (suportaPush()) {
        const p = await ativarPush();
        setPermissao(p);
        setPushAtivo(p === "granted");
      } else if (suportaNotificacao()) {
        const p = await Notification.requestPermission();
        setPermissao(p);
        if (p === "granted") notificarNovos(resumo);
      }
    } catch (e) {
      setErroPush(e instanceof Error ? e.message : "Não consegui ativar os avisos.");
    } finally {
      setAtivando(false);
    }
  }

  async function desativar() {
    await desativarPush();
    setPushAtivo(false);
  }

  const vencidos = resumo.vencidos.length;
  const hoje = resumo.hoje.length;
  const quitacoes = resumo.quitacoes ?? [];
  const lotadas = resumo.lotadas ?? [];
  const urgentes = quitacoes.filter((q) => q.dias <= 1).length;
  const total = vencidos + hoje + quitacoes.length + lotadas.length;
  const agora = new Date(resumo.geradoEm);

  return (
    <div ref={caixa} className="fixed right-3 top-2.5 z-40 lg:z-[60] lg:left-[228px] lg:right-auto lg:top-5">
      <button
        type="button"
        onClick={() => setAberto((v) => !v)}
        aria-expanded={aberto}
        aria-label={total ? `${vencidos} lembretes vencidos, ${hoje} para hoje, ${quitacoes.length} restantes perto do prazo e ${lotadas.length} viagens lotadas` : "Lembretes"}
        className={clsx(
          "relative grid size-10 place-items-center rounded-full bg-white shadow-sm ring-1 transition hover:bg-slate-50",
          vencidos || urgentes ? "text-red-600 ring-red-200" : "text-slate-600 ring-slate-200",
        )}
      >
        {vencidos || urgentes ? <BellRing className="size-5 animate-[pulse_2s_ease-in-out_infinite]" aria-hidden /> : <Bell className="size-5" aria-hidden />}
        {total ? (
          <span className={clsx("absolute -right-1 -top-1 min-w-5 rounded-full px-1.5 text-center text-[11px] font-bold leading-5 text-white", vencidos || urgentes ? "bg-red-600" : "bg-primaria")}>
            {total > 99 ? "99+" : total}
          </span>
        ) : null}
      </button>

      {aberto ? (
        <div className="absolute right-0 mt-2 w-[min(92vw,380px)] lg:left-0 lg:right-auto rounded-2xl border border-slate-200 bg-white p-3 shadow-xl">
          <div className="mb-1 flex items-center justify-between px-2">
            <p className="text-sm font-semibold text-slate-900">Lembretes</p>
            <button type="button" onClick={() => setAberto(false)} className="rounded p-1 text-slate-400 hover:bg-slate-100" aria-label="Fechar">
              <X className="size-4" aria-hidden />
            </button>
          </div>

          {iphone ? (
            <p className="mb-2 rounded-xl bg-primaria/10 px-3 py-2 text-xs text-primaria">
              📱 No iPhone, para receber avisos com o CRM fechado: toque em <strong>Compartilhar</strong> › <strong>Adicionar à Tela de Início</strong>, abra o CRM pelo ícone e ative os avisos aqui.
            </p>
          ) : permissao === "denied" ? (
            <p className="mb-2 rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-500">Os avisos estão bloqueados neste navegador. Libere nas configurações do site (cadeado ao lado do endereço).</p>
          ) : pushAtivo && permissao === "granted" ? (
            <p className="mb-2 flex items-center justify-between gap-2 rounded-xl bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
              <span>✅ Avisos ligados neste aparelho, mesmo com o CRM fechado.</span>
              <button type="button" onClick={desativar} className="shrink-0 underline">Desligar</button>
            </p>
          ) : permissao !== "indisponivel" ? (
            <button type="button" disabled={ativando} onClick={ativar} className="mb-2 w-full rounded-xl bg-primaria/10 px-3 py-2 text-left text-xs font-medium text-primaria hover:bg-primaria/15 disabled:opacity-60">
              {ativando ? "Ativando…" : "🔔 Ativar avisos neste aparelho: o celular/computador avisa quando um lembrete vencer e quando faltarem 5 dias para um cliente quitar a viagem e quando uma viagem lotar, mesmo com o CRM fechado."}
            </button>
          ) : null}
          {erroPush ? <p className="mb-2 px-2 text-xs text-red-700">{erroPush}</p> : null}

          <div className="max-h-[60vh] overflow-y-auto">
            {vencidos ? (
              <>
                <p className="px-2 pt-1 text-[11px] font-semibold uppercase tracking-wide text-red-700">Vencidos ({vencidos})</p>
                <ul>{resumo.vencidos.map((l) => <Linha key={l.id} l={l} vencido agora={agora} />)}</ul>
              </>
            ) : null}
            {hoje ? (
              <>
                <p className="px-2 pt-2 text-[11px] font-semibold uppercase tracking-wide text-primaria">Ainda hoje ({hoje})</p>
                <ul>{resumo.hoje.map((l) => <Linha key={l.id} l={l} vencido={false} agora={agora} />)}</ul>
              </>
            ) : null}
            {quitacoes.length ? (
              <>
                <p className="flex items-center gap-1 px-2 pt-2 text-[11px] font-semibold uppercase tracking-wide text-amber-700"><Wallet className="size-3.5" aria-hidden /> Restante a receber · até 5 dias ({quitacoes.length})</p>
                <ul>
                  {quitacoes.map((q) => (
                    <li key={q.codigo}>
                      <Link href={`/reservas/${q.codigo}`} onClick={() => setAberto(false)} className="block rounded-lg px-2 py-2 hover:bg-slate-50">
                        <p className="text-sm font-medium text-slate-900">{q.nome} <span className="font-normal text-slate-500">· {q.destino} {q.data}</span></p>
                        <p className="text-xs text-slate-500">
                          <span className={q.dias <= 1 ? "font-semibold text-red-700" : q.dias <= 3 ? "font-semibold text-red-600" : "font-semibold text-amber-700"}>{textoQuitacao(q)}</span>
                          {" · falta "}{formatoNumero("pt-BR", { style: "currency", currency: "BRL" }).format(q.restante)}
                        </p>
                      </Link>
                    </li>
                  ))}
                </ul>
              </>
            ) : null}
            {lotadas.length ? (
              <>
                <p className="flex items-center gap-1 px-2 pt-2 text-[11px] font-semibold uppercase tracking-wide text-slate-700"><Bus className="size-3.5" aria-hidden /> Viagens lotadas ({lotadas.length})</p>
                <ul>
                  {lotadas.map((v) => (
                    <li key={v.id}>
                      <Link href={`/pacotes/${encodeURIComponent(v.id)}`} onClick={() => setAberto(false)} className="block rounded-lg px-2 py-2 hover:bg-slate-50">
                        <p className="text-sm font-medium text-slate-900">{v.destino} <span className="font-normal text-slate-500">· {v.data}</span></p>
                        <p className="text-xs text-slate-500"><span className="font-semibold text-red-700">{v.ocupadas} de {v.vagas} vagas</span> · site só com lista de espera</p>
                      </Link>
                    </li>
                  ))}
                </ul>
              </>
            ) : null}
            {!total ? <p className="px-2 py-4 text-center text-sm text-slate-500">Nada vencido nem para hoje. 🎉</p> : null}
          </div>

          <Link href="/agenda" onClick={() => setAberto(false)} className="mt-2 flex items-center justify-center gap-1.5 rounded-xl bg-slate-50 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100">
            <CalendarClock className="size-4" aria-hidden /> Abrir agenda
          </Link>
        </div>
      ) : null}
    </div>
  );
}
