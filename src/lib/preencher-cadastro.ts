/** Preenchimento do formulário quando o CPF digitado já tem cadastro. Puro. */

export type Preenchidos = Record<string, string>;

/**
 * Junta o cadastro encontrado com o que está no formulário:
 * - o que o gestor digitou nunca é trocado;
 * - o que tinha sido preenchido sozinho por outro CPF sai (não mistura duas pessoas).
 * `auto` guarda o que veio do cadastro, para saber a diferença.
 */
export function aplicarCadastro<T extends object>(form: T, auto: Preenchidos, cadastro: Preenchidos | null): { form: T; auto: Preenchidos } {
  const novo = { ...form } as Record<string, unknown>;
  for (const [campo, valor] of Object.entries(auto)) if (novo[campo] === valor) novo[campo] = "";
  const agora: Preenchidos = {};
  for (const [campo, valor] of Object.entries(cadastro ?? {})) {
    if (!valor || String(novo[campo] ?? "").trim()) continue;
    novo[campo] = valor;
    agora[campo] = valor;
  }
  return { form: novo as T, auto: agora };
}

/** "10/05/1985" → "1985-05-10" (campo de data); vazio se não for uma data. */
export function nascimentoIso(br: string | null | undefined): string {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(br ?? "").trim());
  return m ? `${m[3]}-${m[2]}-${m[1]}` : "";
}
