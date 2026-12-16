import { NextResponse } from "next/server";
import { getPerfil } from "@/lib/sessao";
import { carregarLembretes } from "@/lib/lembretes-servidor";

/** Usado pelo sino de notificações para atualizar sozinho a cada poucos minutos. */
export async function GET() {
  const perfil = await getPerfil();
  if (!perfil) return NextResponse.json({ erro: "não autenticado" }, { status: 401 });
  const resumo = await carregarLembretes(perfil.userId);
  return NextResponse.json(resumo, { headers: { "Cache-Control": "no-store" } });
}
