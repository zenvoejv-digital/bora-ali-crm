/**
 * Envio de Web Push só com WebCrypto (funciona no Cloudflare Workers, sem Node).
 * - VAPID (RFC 8292): JWT ES256 assinado com a chave privada do CRM.
 * - Criptografia do conteúdo aes128gcm (RFC 8188 + RFC 8291).
 */

export type InscricaoPush = { endpoint: string; p256dh: string; auth: string };
export type ChavesVapid = { publica: string; privada: string; contato: string };

const enc = new TextEncoder();

export function b64url(bytes: ArrayBuffer | Uint8Array): string {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = "";
  for (const x of b) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function deB64url(s: string): Uint8Array<ArrayBuffer> {
  const t = s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4);
  const bin = atob(t);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function juntar(...partes: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const total = partes.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(new ArrayBuffer(total));
  let i = 0;
  for (const p of partes) {
    out.set(p, i);
    i += p.length;
  }
  return out;
}

async function hmac(chave: Uint8Array<ArrayBuffer>, dados: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  const k = await crypto.subtle.importKey("raw", chave, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", k, dados));
}

/** HKDF de um bloco só (saída ≤ 32 bytes), como nas RFCs. */
async function hkdf(sal: Uint8Array<ArrayBuffer>, ikm: Uint8Array<ArrayBuffer>, info: Uint8Array<ArrayBuffer>, tamanho: number) {
  const prk = await hmac(sal, ikm);
  const okm = await hmac(prk, juntar(info, new Uint8Array([1])));
  return okm.slice(0, tamanho);
}

/** Chave privada VAPID (32 bytes, base64url) + pública (65 bytes) → CryptoKey ES256. */
async function chavePrivadaVapid(publica: string, privada: string) {
  const pub = deB64url(publica);
  const jwk: JsonWebKey = {
    kty: "EC",
    crv: "P-256",
    d: privada,
    x: b64url(pub.slice(1, 33)),
    y: b64url(pub.slice(33, 65)),
    ext: true,
  };
  return crypto.subtle.importKey("jwk", jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
}

export async function cabecalhoVapid(endpoint: string, chaves: ChavesVapid, agora = Date.now()): Promise<string> {
  const aud = new URL(endpoint).origin;
  const cab = b64url(enc.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const corpo = b64url(enc.encode(JSON.stringify({ aud, exp: Math.floor(agora / 1000) + 12 * 3600, sub: chaves.contato })));
  const k = await chavePrivadaVapid(chaves.publica, chaves.privada);
  const assinatura = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, k, enc.encode(`${cab}.${corpo}`));
  return `vapid t=${cab}.${corpo}.${b64url(assinatura)}, k=${chaves.publica}`;
}

/** Criptografa o texto para a inscrição (aes128gcm, um registro só). */
export async function criptografar(texto: string, inscricao: InscricaoPush, opcoes?: { sal?: Uint8Array<ArrayBuffer>; par?: CryptoKeyPair }) {
  const uaPublica = deB64url(inscricao.p256dh);
  const authSecret = deB64url(inscricao.auth);
  const par = opcoes?.par ?? ((await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"])) as CryptoKeyPair);
  const asPublica = new Uint8Array(await crypto.subtle.exportKey("raw", par.publicKey));
  const uaChave = await crypto.subtle.importKey("raw", uaPublica, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const segredo = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: uaChave }, par.privateKey, 256));

  const ikm = await hkdf(authSecret, segredo, juntar(enc.encode("WebPush: info\0"), uaPublica, asPublica), 32);
  const sal = opcoes?.sal ?? crypto.getRandomValues(new Uint8Array(new ArrayBuffer(16)));
  const cek = await hkdf(sal, ikm, enc.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(sal, ikm, enc.encode("Content-Encoding: nonce\0"), 12);

  const claro = juntar(enc.encode(texto), new Uint8Array([2])); // 0x02 = último registro
  const k = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const cifrado = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, k, claro));

  const rs = new Uint8Array([0, 0, 16, 0]); // tamanho do registro: 4096
  return juntar(sal, rs, new Uint8Array([asPublica.length]), asPublica, cifrado);
}

export type ResultadoPush = { ok: boolean; status: number; expirada: boolean };

/** Envia um aviso. `expirada` = a inscrição não vale mais (apagar do banco). */
export async function enviarPush(inscricao: InscricaoPush, conteudo: object, chaves: ChavesVapid, ttl = 24 * 3600): Promise<ResultadoPush> {
  const corpo = await criptografar(JSON.stringify(conteudo), inscricao);
  const res = await fetch(inscricao.endpoint, {
    method: "POST",
    headers: {
      Authorization: await cabecalhoVapid(inscricao.endpoint, chaves),
      "Content-Encoding": "aes128gcm",
      "Content-Type": "application/octet-stream",
      TTL: String(ttl),
      Urgency: "high",
    },
    body: corpo,
  });
  return { ok: res.ok, status: res.status, expirada: res.status === 404 || res.status === 410 };
}
