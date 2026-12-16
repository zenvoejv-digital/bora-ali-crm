import { NextResponse } from "next/server";
import { z } from "zod";
import { getPerfil } from "@/lib/sessao";
import { createClient } from "@/lib/supabase/server";

const inscricao = z.object({
  endpoint: z.string().url().max(1000).startsWith("https://"),
  keys: z.object({ p256dh: z.string().min(20).max(200), auth: z.string().min(8).max(100) }),
  aparelho: z.string().max(200).optional(),
});

/** Chave pública para o navegador inscrever o aparelho. */
export async function GET() {
  const perfil = await getPerfil();
  if (!perfil) return NextResponse.json({ erro: "não autenticado" }, { status: 401 });
  const supabase = await createClient();
  const { data } = await supabase.rpc("push_chave_publica");
  return NextResponse.json({ chave: data ?? null });
}

/** Guarda o aparelho de quem está logado (RLS: só o próprio). */
export async function POST(request: Request) {
  const perfil = await getPerfil();
  if (!perfil) return NextResponse.json({ erro: "não autenticado" }, { status: 401 });
  const r = inscricao.safeParse(await request.json().catch(() => null));
  if (!r.success) return NextResponse.json({ erro: "inscrição inválida" }, { status: 400 });
  const supabase = await createClient();
  // Se o aparelho já era de outra pessoa (outro login no mesmo celular), troca o dono.
  await supabase.from("push_inscricoes").delete().eq("endpoint", r.data.endpoint);
  const { error } = await supabase.from("push_inscricoes").insert({
    user_id: perfil.userId,
    endpoint: r.data.endpoint,
    p256dh: r.data.keys.p256dh,
    auth: r.data.keys.auth,
    aparelho: r.data.aparelho ?? null,
  });
  if (error && error.code !== "23505") return NextResponse.json({ erro: "não foi possível salvar" }, { status: 500 });
  return NextResponse.json({ ok: true });
}

export async function DELETE(request: Request) {
  const perfil = await getPerfil();
  if (!perfil) return NextResponse.json({ erro: "não autenticado" }, { status: 401 });
  const body = (await request.json().catch(() => null)) as { endpoint?: string } | null;
  if (!body?.endpoint) return NextResponse.json({ erro: "faltou o aparelho" }, { status: 400 });
  const supabase = await createClient();
  await supabase.from("push_inscricoes").delete().eq("endpoint", body.endpoint);
  return NextResponse.json({ ok: true });
}
