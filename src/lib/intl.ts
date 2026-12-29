/**
 * Formatadores de data e número guardados para reaproveitar. Criar um Intl.DateTimeFormat com fuso é das coisas
 * mais caras que uma página faz; nas listas isso se repetia centenas de vezes e estourava o limite de
 * processamento da Cloudflare (erro 1102). Use sempre daqui, nunca `new Intl...` dentro de função.
 */
const datas = new Map<string, Intl.DateTimeFormat>();
const numeros = new Map<string, Intl.NumberFormat>();

export function formatoData(idioma: string, opcoes: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const chave = idioma + JSON.stringify(opcoes);
  let f = datas.get(chave);
  if (!f) datas.set(chave, (f = new Intl.DateTimeFormat(idioma, opcoes)));
  return f;
}

export function formatoNumero(idioma: string, opcoes: Intl.NumberFormatOptions = {}): Intl.NumberFormat {
  const chave = idioma + JSON.stringify(opcoes);
  let f = numeros.get(chave);
  if (!f) numeros.set(chave, (f = new Intl.NumberFormat(idioma, opcoes)));
  return f;
}
