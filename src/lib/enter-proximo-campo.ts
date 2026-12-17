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
 * Enter num campo leva ao próximo campo do formulário em vez de enviar.
 * No último campo, o foco vai para o botão de salvar (outro Enter salva).
 * Ctrl/Cmd+Enter envia direto. Em caixas de texto grandes, Enter continua quebrando linha.
 */
export function enterProximoCampo(e: KeyboardEvent<HTMLFormElement>) {
  if (e.key !== "Enter" || e.nativeEvent.isComposing || e.shiftKey || e.altKey) return;
  const alvo = e.target as HTMLElement;
  const form = e.currentTarget;

  if (e.ctrlKey || e.metaKey) {
    e.preventDefault();
    form.requestSubmit();
    return;
  }

  if (alvo instanceof HTMLTextAreaElement || alvo instanceof HTMLButtonElement || alvo instanceof HTMLAnchorElement) return;
  if (alvo instanceof HTMLInputElement && ["submit", "button", "reset"].includes(alvo.type)) return;
  if (!(alvo instanceof HTMLInputElement || alvo instanceof HTMLSelectElement)) return;

  e.preventDefault();
  const campos = Array.from(form.querySelectorAll<HTMLElement>(CAMPOS)).filter((el) => el === alvo || !pulavel(el));
  const proximo = campos[campos.indexOf(alvo) + 1];
  if (!proximo) {
    form.requestSubmit();
    return;
  }
  proximo.focus();
  if (proximo instanceof HTMLInputElement && ["text", "search", "email", "tel", "url", "number"].includes(proximo.type)) {
    proximo.select();
  }
}
