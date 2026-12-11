/** Confere o token do Cloudflare Turnstile no servidor. */
export async function validarTurnstile(
  token: string | null | undefined,
  segredo: string,
  ip?: string | null,
  fetcher: typeof fetch = fetch,
): Promise<boolean> {
  if (!token || typeof token !== "string" || token.length > 2048) return false;
  const corpo = new FormData();
  corpo.append("secret", segredo);
  corpo.append("response", token);
  if (ip) corpo.append("remoteip", ip);
  try {
    const r = await fetcher("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body: corpo });
    if (!r.ok) return false;
    const dados = (await r.json()) as { success?: boolean };
    return dados.success === true;
  } catch {
    return false;
  }
}
