// @vitest-environment node
import { createECDH, createPublicKey, createVerify, randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
// eslint-disable-next-line @typescript-eslint/no-require-imports
const ece = require("http_ece");
import { b64url, cabecalhoVapid, criptografar, deB64url } from "@/lib/web-push";

describe("web push", () => {
  it("o aparelho consegue abrir o aviso (conferido com a biblioteca http_ece)", async () => {
    const ua = createECDH("prime256v1");
    ua.generateKeys();
    const auth = randomBytes(16);
    const inscricao = { endpoint: "https://fcm.googleapis.com/fcm/send/x", p256dh: b64url(ua.getPublicKey()), auth: b64url(auth) };
    const corpo = await criptografar(JSON.stringify({ titulo: "Lembrete vencido", texto: "Retornar para Ana" }), inscricao);
    const aberto = ece.decrypt(Buffer.from(corpo), { version: "aes128gcm", privateKey: ua, authSecret: auth });
    expect(JSON.parse(aberto.toString("utf8"))).toEqual({ titulo: "Lembrete vencido", texto: "Retornar para Ana" });
  });

  it("assinatura VAPID confere com a chave pública", async () => {
    const vapid = createECDH("prime256v1");
    vapid.generateKeys();
    const chaves = { publica: b64url(vapid.getPublicKey()), privada: b64url(vapid.getPrivateKey()), contato: "mailto:teste@example.com" };
    const cab = await cabecalhoVapid("https://web.push.apple.com/abc", chaves, Date.UTC(2026, 11, 16));
    const m = /^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/.exec(cab)!;
    expect(m[4]).toBe(chaves.publica);
    expect(JSON.parse(Buffer.from(deB64url(m[2])).toString())).toMatchObject({ aud: "https://web.push.apple.com", sub: "mailto:teste@example.com" });
    const pub = deB64url(chaves.publica);
    const chave = createPublicKey({ key: { kty: "EC", crv: "P-256", x: b64url(pub.slice(1, 33)), y: b64url(pub.slice(33)) }, format: "jwk" });
    const ok = createVerify("SHA256").update(`${m[1]}.${m[2]}`).verify({ key: chave, dsaEncoding: "ieee-p1363" }, Buffer.from(deB64url(m[3])));
    expect(ok).toBe(true);
  });
});
