import { acessoAoDocumento, htmlResp } from "@/lib/documento-acesso";
import { viagemDa } from "@/lib/reserva-servidor";
import { autorizacoesDaReserva, paginaAutorizacoes } from "@/lib/autorizacao";

export const dynamic = "force-dynamic";

/** Autorização de viagem do menor para imprimir e assinar (o = ordem do passageiro; sem o, todas as exigidas). */
export async function GET(req: Request) {
  const a = await acessoAoDocumento(req);
  if (a instanceof Response) return a;
  const { dia } = await viagemDa(a.admin, a.linhas[0].viagem_id);
  const todas = autorizacoesDaReserva(a.linhas, dia);
  const o = new URL(req.url).searchParams.get("o");
  const escolhidas = o != null ? todas.filter((x) => x.ordem === Number(o)) : todas.filter((x) => x.exigir);
  const docs = escolhidas.map((x) => x.html).filter((h): h is string => !!h);
  if (!docs.length) {
    const falta = escolhidas.flatMap((x) => x.pendente);
    return new Response(falta.length ? `A autorização ainda não pode ser gerada. Falta: ${falta.join(", ")}.` : "Nenhuma autorização para esta reserva.", {
      status: 404,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }
  return htmlResp(paginaAutorizacoes(a.codigo, docs));
}
