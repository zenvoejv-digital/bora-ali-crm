"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { destinoSeguro } from "@/lib/rotas";
import { loginSchema, type EstadoLogin } from "@/lib/validacao/login";

export async function entrar(_anterior: EstadoLogin, formData: FormData): Promise<EstadoLogin> {
  const resultado = loginSchema.safeParse({
    email: formData.get("email"),
    senha: formData.get("senha"),
    next: formData.get("next") ?? undefined,
  });

  const emailDigitado = String(formData.get("email") ?? "").slice(0, 254);

  if (!resultado.success) {
    const campos: EstadoLogin["campos"] = {};
    for (const issue of resultado.error.issues) {
      const k = issue.path[0];
      if ((k === "email" || k === "senha") && !campos[k]) campos[k] = issue.message;
    }
    return { campos, email: emailDigitado };
  }

  const { email, senha, next } = resultado.data;
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password: senha });

  if (error) {
    const muitas = error.status === 429 || /rate limit/i.test(error.message);
    return {
      erro: muitas
        ? "Muitas tentativas. Aguarde alguns minutos e tente de novo."
        : "E-mail ou senha incorretos.",
      email,
    };
  }

  redirect(destinoSeguro(next));
}

export async function sair() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
