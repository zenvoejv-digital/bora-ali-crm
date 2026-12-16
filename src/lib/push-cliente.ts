/** Inscrição do aparelho para receber avisos com o CRM fechado (roda no navegador). */

export const CHAVE_PUSH_ATIVO = "bora-ali:push-ativo";

export function suportaPush(): boolean {
  return typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

/** iPhone/iPad no Safari sem ter instalado o app: lá o aviso só funciona pelo ícone na tela de início. */
export function iphoneSemApp(): boolean {
  if (typeof window === "undefined") return false;
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const instalado = window.matchMedia?.("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
  return ios && !instalado;
}

function chaveParaBytes(b64: string): Uint8Array<ArrayBuffer> {
  const t = b64.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((b64.length + 3) % 4);
  const bin = atob(t);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function nomeDoAparelho(): string {
  const ua = navigator.userAgent;
  const so = /iPhone|iPad/.test(ua) ? "iPhone/iPad" : /Android/.test(ua) ? "Android" : /Mac/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows" : "Outro";
  const nav = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "Navegador";
  return `${so} · ${nav}`;
}

function marcar(ativo: boolean) {
  try {
    if (ativo) localStorage.setItem(CHAVE_PUSH_ATIVO, "1");
    else localStorage.removeItem(CHAVE_PUSH_ATIVO);
  } catch {
    /* sem armazenamento */
  }
}

export function pushAtivoNesteAparelho(): boolean {
  try {
    return localStorage.getItem(CHAVE_PUSH_ATIVO) === "1";
  } catch {
    return false;
  }
}

async function enviarInscricao(sub: PushSubscription) {
  const j = sub.toJSON();
  const res = await fetch("/api/push", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ endpoint: j.endpoint, keys: j.keys, aparelho: nomeDoAparelho() }),
  });
  if (!res.ok) throw new Error("Não consegui salvar este aparelho.");
}

/** Pede permissão (se precisar) e inscreve o aparelho. Retorna a permissão final. */
export async function ativarPush(): Promise<NotificationPermission> {
  if (!suportaPush()) return "denied";
  const permissao = Notification.permission === "default" ? await Notification.requestPermission() : Notification.permission;
  if (permissao !== "granted") return permissao;
  const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
  await navigator.serviceWorker.ready;
  const { chave } = (await (await fetch("/api/push", { cache: "no-store" })).json()) as { chave: string | null };
  if (!chave) throw new Error("Avisos ainda não configurados no servidor.");
  let sub = await reg.pushManager.getSubscription();
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chaveParaBytes(chave) });
  await enviarInscricao(sub);
  marcar(true);
  return permissao;
}

/** Ao abrir o CRM: se já tinha permissão, garante que o aparelho continua inscrito. */
export async function sincronizarPush(): Promise<boolean> {
  if (!suportaPush() || Notification.permission !== "granted") return false;
  try {
    const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
    const sub = await reg.pushManager.getSubscription();
    if (!sub) {
      marcar(false);
      return false;
    }
    await enviarInscricao(sub);
    marcar(true);
    return true;
  } catch {
    return false;
  }
}

export async function desativarPush(): Promise<void> {
  if (!suportaPush()) return;
  const reg = await navigator.serviceWorker.getRegistration("/");
  const sub = await reg?.pushManager.getSubscription();
  if (sub) {
    await fetch("/api/push", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint: sub.endpoint }) }).catch(() => {});
    await sub.unsubscribe().catch(() => {});
  }
  marcar(false);
}
