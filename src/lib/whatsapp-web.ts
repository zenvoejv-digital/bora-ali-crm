/**
 * No computador, os links wa.me abrem uma página intermediária do WhatsApp em vez da conversa.
 * Aqui trocamos o endereço, na hora do clique, pelo WhatsApp Web (web.whatsapp.com/send),
 * sempre na mesma aba "whatsapp-web". No celular nada muda: o wa.me abre o aplicativo.
 */
export function ehCelular(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || "";
  return /Android|iPhone|iPad|iPod|Mobile|Windows Phone/i.test(ua) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(ua));
}

/** "https://wa.me/5511999999999?text=..." → "https://web.whatsapp.com/send?phone=5511999999999&text=..." */
export function paraWhatsAppWeb(href: string): string | null {
  try {
    const u = new URL(href);
    if (!/^(wa\.me|api\.whatsapp\.com)$/.test(u.hostname)) return null;
    const fone = u.hostname === "wa.me" ? u.pathname.replace(/\D/g, "") : (u.searchParams.get("phone") ?? "").replace(/\D/g, "");
    const texto = u.searchParams.get("text") ?? "";
    return `https://web.whatsapp.com/send?${fone ? `phone=${fone}&` : ""}text=${encodeURIComponent(texto)}`;
  } catch {
    return null;
  }
}

/** Ouvinte de clique (depois dos onClick do React, que ainda podem ajustar o link). */
export function abrirNoWhatsAppWeb(ev: MouseEvent) {
  if (ev.defaultPrevented || ev.button !== 0 || ehCelular()) return;
  const a = (ev.target as HTMLElement | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
  if (!a) return;
  const web = paraWhatsAppWeb(a.href);
  if (!web) return;
  ev.preventDefault();
  window.open(web, "whatsapp-web");
}
