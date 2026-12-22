import type { KeyboardEvent } from "react";

const CAMPOS = "input, select, textarea, button[type='submit']";

function visivel(el: HTMLElement) {
  return el.getClientRects().length > 0;
}

function pulavel(el: HTMLElement) {
  if (el.tabIndex < 0) return true;
  if ((el as HTMLInputElement).disabled) return true;
  if (el instanceof HTMLInputElement) {
    if (["hidden", "button", "reset", "file"].includes(el.type)) return true;
    if (el.readOnly) return true;
  }
  return !visivel(el);
}

/**
 * Núcleo: Enter num campo leva ao próximo campo do formulário em vez de enviar.
 * No último campo, o foco vai para o botão de salvar (outro Enter salva). Ctrl/Cmd+Enter envia direto.
 * Em caixas de texto grandes, Enter continua quebrando linha. Busca (role="search") e formulários com
 * data-enter-envia continuam enviando com Enter. Devolve true quando tratou o Enter.
 */
export function tratarEnter(ev: globalThis.KeyboardEvent, alvo: HTMLElement | null, form: HTMLFormElement | null): boolean {
  if (ev.key !== "Enter" || ev.isComposing || ev.shiftKey || ev.altKey || ev.defaultPrevented) return false;
  if (!form || !alvo) return false;
  if (form.getAttribute("role") === "search" || form.hasAttribute("data-enter-envia")) return false;
  if (ev.ctrlKey || ev.metaKey) {
    ev.preventDefault();
    form.requestSubmit();
    return true;
  }
  if (alvo instanceof HTMLTextAreaElement || alvo instanceof HTMLButtonElement || alvo instanceof HTMLAnchorElement) return false;
  if (alvo instanceof HTMLInputElement && ["submit", "button", "reset", "file"].includes(alvo.type)) return false;
  if (!(alvo instanceof HTMLInputElement || alvo instanceof HTMLSelectElement)) return false;
  const campos = Array.from(form.querySelectorAll<HTMLElement>(CAMPOS)).filter((el) => el === alvo || !pulavel(el));
  // formulário de um campo só (ex.: busca rápida, data do novo prazo): Enter envia, como sempre
  if (campos.filter((el) => !(el instanceof HTMLButtonElement)).length <= 1) return false;
  ev.preventDefault();
  const proximo = campos[campos.indexOf(alvo) + 1];
  if (!proximo) {
    form.requestSubmit();
    return true;
  }
  proximo.focus();
  if (proximo instanceof HTMLInputElement && ["text", "search", "email", "tel", "url", "number"].includes(proximo.type)) proximo.select();
  return true;
}

/** Para usar direto num formulário (onKeyDown). */
export function enterProximoCampo(e: KeyboardEvent<HTMLFormElement>) {
  tratarEnter(e.nativeEvent, e.target as HTMLElement, e.currentTarget);
}

/** Para a página toda: qualquer formulário do CRM ganha o Enter que passa de campo. */
export function enterProximoCampoGlobal(ev: globalThis.KeyboardEvent) {
  const alvo = ev.target as HTMLElement | null;
  tratarEnter(ev, alvo, alvo?.closest?.("form") ?? null);
}
