"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Cake, CircleCheck, Copy, Download, MessageCircle, Share2, X } from "lucide-react";
import { mensagemAniversario, PERCENTUAL_PRESENTE, primeiroNomeBonito } from "@/lib/aniversario";
import { linkWhatsApp } from "@/lib/whatsapp";
import { registrarEnvioWhatsApp } from "@/app/(crm)/clientes/actions";

type Props = {
  clienteId: number;
  nome: string;
  telefone: string | null;
  corPrimaria: string;
  corSecundaria: string;
  logoUrl: string | null;
  empresa: string;
  /** botão compacto (lista) ou normal (ficha) */
  compacto?: boolean;
};

const L = 1080;
const A = 1350;

/** Números "aleatórios" estáveis por nome: o mesmo cliente sempre ganha o mesmo confete. */
function sorteador(semente: string) {
  let h = 2166136261;
  for (const ch of semente) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

function quebrarLinhas(ctx: CanvasRenderingContext2D, texto: string, largura: number): string[] {
  const linhas: string[] = [];
  for (const par of texto.split("\n")) {
    let atual = "";
    for (const p of par.split(/\s+/).filter(Boolean)) {
      const t = atual ? `${atual} ${p}` : p;
      if (ctx.measureText(t).width > largura && atual) {
        linhas.push(atual);
        atual = p;
      } else atual = t;
    }
    linhas.push(atual);
  }
  return linhas;
}

async function desenhar(
  canvas: HTMLCanvasElement,
  o: { nome: string; frase: string; presente: boolean; corPrimaria: string; corSecundaria: string; logoUrl: string | null; empresa: string },
) {
  const fonte = '"Plus Jakarta Sans Variable", system-ui, sans-serif';
  try {
    await Promise.all([document.fonts.load(`800 100px ${fonte}`), document.fonts.load(`500 40px ${fonte}`)]);
  } catch {
    /* segue com a fonte do sistema */
  }
  const ctx = canvas.getContext("2d")!;
  canvas.width = L;
  canvas.height = A;
  const rnd = sorteador(o.nome);

  // fundo: azul da marca escurecendo, com um "sol" laranja embaixo
  const g = ctx.createLinearGradient(0, 0, 0, A);
  g.addColorStop(0, o.corPrimaria);
  g.addColorStop(1, "#06284D");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, L, A);
  const sol = ctx.createRadialGradient(L / 2, A + 120, 60, L / 2, A + 120, 760);
  sol.addColorStop(0, o.corSecundaria);
  sol.addColorStop(1, "rgba(0,0,0,0)");
  ctx.globalAlpha = 0.55;
  ctx.fillStyle = sol;
  ctx.fillRect(0, 0, L, A);
  ctx.globalAlpha = 1;

  // rota pontilhada de viagem
  ctx.save();
  ctx.setLineDash([4, 18]);
  ctx.lineCap = "round";
  ctx.lineWidth = 6;
  ctx.strokeStyle = "rgba(255,255,255,0.28)";
  ctx.beginPath();
  ctx.moveTo(-40, 1080);
  ctx.bezierCurveTo(260, 900, 380, 1240, 640, 1080);
  ctx.bezierCurveTo(860, 940, 960, 980, 1140, 820);
  ctx.stroke();
  ctx.restore();

  // confete nas cores da marca
  const cores = [o.corSecundaria, "#FFFFFF", "#FFD27A", "#7CC3FF"];
  // confete só nas bordas: longe do logo, dos textos e da assinatura
  for (let i = 0, feitos = 0; i < 400 && feitos < 70; i++) {
    const x = rnd() * L;
    const y = rnd() < 0.6 ? rnd() * 250 : 1150 + rnd() * 200;
    const noLogo = y < 250 && x > 400 && x < 680;
    const naAssinatura = y > 1225 && y < 1300 && x > 180 && x < 900;
    if (noLogo || naAssinatura) continue;
    feitos++;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rnd() * Math.PI);
    ctx.globalAlpha = 0.5 + rnd() * 0.5;
    ctx.fillStyle = cores[Math.floor(rnd() * cores.length)];
    if (rnd() < 0.5) ctx.fillRect(-9, -4, 18, 8);
    else {
      ctx.beginPath();
      ctx.arc(0, 0, 5 + rnd() * 5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // balões
  const balao = (x: number, y: number, r: number, cor: string) => {
    ctx.strokeStyle = "rgba(255,255,255,0.55)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x, y + r * 1.2);
    ctx.bezierCurveTo(x - 20, y + r * 1.8, x + 20, y + r * 2.3, x, y + r * 3);
    ctx.stroke();
    ctx.fillStyle = cor;
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * 1.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.35)";
    ctx.beginPath();
    ctx.ellipse(x - r * 0.35, y - r * 0.45, r * 0.18, r * 0.3, -0.5, 0, Math.PI * 2);
    ctx.fill();
  };
  balao(130, 300, 62, o.corSecundaria);
  balao(220, 230, 48, "#FFD27A");
  balao(930, 280, 66, "#FFFFFF");
  balao(850, 200, 46, o.corSecundaria);

  // logo (só arquivos do próprio CRM, para a imagem poder ser copiada)
  let y = 150;
  if (o.logoUrl && o.logoUrl.startsWith("/")) {
    try {
      const img = new Image();
      img.src = o.logoUrl;
      await img.decode();
      ctx.save();
      ctx.beginPath();
      ctx.arc(L / 2, y, 86, 0, Math.PI * 2);
      ctx.fillStyle = "#FFFFFF";
      ctx.fill();
      ctx.clip();
      ctx.drawImage(img, L / 2 - 80, y - 80, 160, 160);
      ctx.restore();
    } catch {
      /* sem logo */
    }
  }
  y = 300;
  ctx.textAlign = "center";
  ctx.fillStyle = "rgba(255,255,255,0.85)";
  ctx.font = `600 34px ${fonte}`;
  ctx.fillText(o.empresa.toUpperCase(), L / 2, y);

  // título
  ctx.fillStyle = "#FFFFFF";
  ctx.font = `700 76px ${fonte}`;
  ctx.fillText("Feliz aniversário,", L / 2, 480);
  let tam = 150;
  const nome = `${o.nome || "você"}!`;
  do {
    ctx.font = `800 ${tam}px ${fonte}`;
    tam -= 6;
  } while (ctx.measureText(nome).width > 900 && tam > 60);
  ctx.fillStyle = o.corSecundaria;
  ctx.fillText(nome, L / 2, 640);

  // frase
  ctx.fillStyle = "#FFFFFF";
  ctx.font = `500 42px ${fonte}`;
  const linhas = quebrarLinhas(ctx, o.frase, 860).slice(0, 5);
  let ly = 750;
  for (const l of linhas) {
    ctx.fillText(l, L / 2, ly);
    ly += 58;
  }

  // presente
  if (o.presente) {
    const bx = 120, bw = L - 240, by = Math.max(ly + 30, 1000), bh = 150;
    ctx.fillStyle = "rgba(6,40,77,0.82)";
    ctx.strokeStyle = "rgba(255,255,255,0.5)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(bx, by, bw, bh, 32);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#FFFFFF";
    ctx.font = `800 44px ${fonte}`;
    ctx.fillText(`🎁 Presente: ${PERCENTUAL_PRESENTE}% de desconto`, L / 2, by + 64);
    ctx.font = `500 32px ${fonte}`;
    ctx.fillStyle = "rgba(255,255,255,0.9)";
    ctx.fillText("em passeios no mês do seu aniversário", L / 2, by + 112);
  }

  // assinatura
  ctx.fillStyle = "rgba(255,255,255,0.9)";
  ctx.font = `600 34px ${fonte}`;
  ctx.fillText(`Com carinho, equipe ${o.empresa}`, L / 2, A - 70);
}

const FRASE_PADRAO = "Que o seu novo ano seja cheio de alegria, saúde e viagens inesquecíveis. Obrigado por viajar com a gente!";

export function CartaoAniversario(p: Props) {
  const [aberto, setAberto] = useState(false);
  const [frase, setFrase] = useState(FRASE_PADRAO);
  const [presente, setPresente] = useState(true);
  const [aviso, setAviso] = useState<string | null>(null);
  const [registrado, setRegistrado] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const nome = primeiroNomeBonito(p.nome);
  const texto = mensagemAniversario(p.nome, { presente, empresa: p.empresa });
  const wa = linkWhatsApp(p.telefone, texto);

  useEffect(() => {
    if (!aberto || !canvasRef.current) return;
    const t = setTimeout(() => {
      void desenhar(canvasRef.current!, { nome, frase, presente, corPrimaria: p.corPrimaria, corSecundaria: p.corSecundaria, logoUrl: p.logoUrl, empresa: p.empresa });
    }, 120);
    return () => clearTimeout(t);
  }, [aberto, nome, frase, presente, p.corPrimaria, p.corSecundaria, p.logoUrl, p.empresa]);

  useEffect(() => {
    if (!aberto) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setAberto(false);
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [aberto]);

  const blob = useCallback(
    () => new Promise<Blob>((ok, falha) => canvasRef.current?.toBlob((b) => (b ? ok(b) : falha(new Error("imagem"))), "image/png")),
    [],
  );
  const nomeArquivo = `aniversario-${nome.toLowerCase() || "cliente"}.png`;

  const registrar = useCallback(async () => {
    if (registrado) return;
    const r = await registrarEnvioWhatsApp({ clienteId: p.clienteId, tipo: "aniversario" });
    if (r.ok) setRegistrado(true);
  }, [registrado, p.clienteId]);

  function baixar(b: Blob) {
    const url = URL.createObjectURL(b);
    const a = document.createElement("a");
    a.href = url;
    a.download = nomeArquivo;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  async function enviar() {
    setAviso(null);
    try {
      const b = await blob();
      const arquivo = new File([b], nomeArquivo, { type: "image/png" });
      const celular = window.matchMedia("(pointer: coarse)").matches;
      // celular: compartilha imagem + texto direto (escolha o WhatsApp e o contato)
      if (celular && navigator.canShare?.({ files: [arquivo] })) {
        await navigator.share({ files: [arquivo], text: texto });
        await registrar();
        return;
      }
      // computador: copia a imagem e abre a conversa já com o texto; é só colar (Ctrl+V)
      try {
        await navigator.clipboard.write([new ClipboardItem({ "image/png": b })]);
        setAviso("Imagem copiada. No WhatsApp, cole com Ctrl+V (ou Cmd+V) e envie junto com o texto.");
      } catch {
        baixar(b);
        setAviso("Imagem baixada. No WhatsApp, anexe o arquivo e envie junto com o texto.");
      }
      if (wa) window.open(wa, "_blank", "noopener");
      await registrar();
    } catch (e) {
      if ((e as Error)?.name !== "AbortError") setAviso("Não foi possível preparar o envio. Use Baixar imagem.");
    }
  }

  async function copiarTexto() {
    try {
      await navigator.clipboard.writeText(texto);
      setAviso("Mensagem copiada.");
    } catch {
      setAviso("Não foi possível copiar.");
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setAberto(true)}
        className={
          p.compacto
            ? "inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-800 transition hover:bg-amber-100"
            : "botao-secundario"
        }
        aria-label={`Cartão de aniversário para ${p.nome}`}
      >
        <Cake className={p.compacto ? "size-3.5" : "size-4"} aria-hidden /> {p.compacto ? "Cartão" : "Cartão de aniversário"}
      </button>

      {aberto ? (
        <div className="fixed inset-0 z-[60] flex items-end justify-center bg-slate-900/50 p-0 backdrop-blur-sm sm:items-center sm:p-6" onClick={() => setAberto(false)}>
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="cartao-titulo"
            className="max-h-[95vh] w-full max-w-3xl overflow-y-auto rounded-t-2xl bg-white shadow-xl sm:rounded-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <h2 id="cartao-titulo" className="font-semibold text-slate-900">Cartão de aniversário · {p.nome}</h2>
              <button type="button" onClick={() => setAberto(false)} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100" aria-label="Fechar">
                <X className="size-5" />
              </button>
            </div>

            <div className="grid gap-5 p-5 md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
              <canvas ref={canvasRef} className="w-full rounded-xl shadow-md" style={{ aspectRatio: `${L} / ${A}` }} aria-label={`Cartão: Feliz aniversário, ${nome}!`} role="img" />

              <div className="flex flex-col gap-4">
                <label className="block">
                  <span className="mb-1 block text-sm font-medium text-slate-700">Frase do cartão</span>
                  <textarea value={frase} onChange={(e) => setFrase(e.target.value.slice(0, 220))} rows={4} className="campo resize-y" />
                </label>
                <label className="flex items-start gap-2.5 text-sm text-slate-700">
                  <input type="checkbox" checked={presente} onChange={(e) => setPresente(e.target.checked)} className="mt-0.5 size-4 accent-[var(--cor-primaria)]" />
                  <span>Incluir o presente: {PERCENTUAL_PRESENTE}% de desconto em passeios no mês do aniversário (é o desconto automático do site)</span>
                </label>
                <div>
                  <span className="mb-1 block text-sm font-medium text-slate-700">Texto que vai junto no WhatsApp</span>
                  <p className="whitespace-pre-line rounded-xl bg-slate-50 p-3 text-sm text-slate-700 ring-1 ring-slate-200">{texto}</p>
                </div>

                {aviso ? (
                  <p role="status" className="rounded-xl bg-sky-50 px-3 py-2 text-sm text-sky-800">{aviso}</p>
                ) : null}
                {registrado ? (
                  <p className="inline-flex items-center gap-1.5 text-sm font-medium text-emerald-700">
                    <CircleCheck className="size-4" aria-hidden /> Envio anotado no histórico do cliente.
                  </p>
                ) : null}

                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={enviar} disabled={!wa} className="botao-primario bg-emerald-600" title={wa ? undefined : "Cliente sem telefone válido"}>
                    <Share2 className="size-4" aria-hidden /> Enviar no WhatsApp
                  </button>
                  <button type="button" onClick={async () => baixar(await blob())} className="botao-secundario">
                    <Download className="size-4" aria-hidden /> Baixar imagem
                  </button>
                  <button type="button" onClick={copiarTexto} className="botao-secundario">
                    <Copy className="size-4" aria-hidden /> Copiar texto
                  </button>
                  {wa ? (
                    <a href={wa} target="_blank" rel="noopener noreferrer" onClick={() => void registrar()} className="botao-secundario">
                      <MessageCircle className="size-4" aria-hidden /> Só o texto
                    </a>
                  ) : null}
                </div>
                {!wa ? <p className="text-xs text-red-600">Este cliente não tem um telefone válido para WhatsApp.</p> : null}
                <p className="text-xs text-slate-400">
                  No celular, &quot;Enviar no WhatsApp&quot; abre o compartilhamento com a imagem e o texto. No computador, a imagem é copiada e a conversa abre com o texto pronto.
                </p>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
