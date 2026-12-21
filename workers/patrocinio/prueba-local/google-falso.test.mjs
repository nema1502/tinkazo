import { generateKeyPairSync } from "node:crypto";
import { describe, expect, it } from "vitest";
import { crearMemoriaDeLlaves, frescura, verificarIdentidadDeGoogle } from "../src/llave/identidad-google";
import { AUDIENCIA_DE_PRUEBA, armarToken, jwksDe, llaveAjena, llaveDeLaCorrida, motivoDelToken } from "./google-falso.mjs";

const jwkB64 = () => Buffer.from(JSON.stringify(generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey.export({ format: "jwk" }))).toString("base64url");
const llave = await llaveDeLaCorrida(jwkB64());
const ajena = await llaveAjena(llave.kid);
const AHORA = 1_800_000_000;

/** El verificador de verdad del portero, con las llaves que publica `jwks` en lugar de las de Google. */
function verificar(token, jwks = jwksDe(llave), clienteId = AUDIENCIA_DE_PRUEBA) {
  const pedir = async () => ({ ok: true, status: 200, headers: new Headers({ "cache-control": "max-age=300" }), json: async () => jwks });
  return verificarIdentidadDeGoogle(token, { clienteId, pedir, memoria: crearMemoriaDeLlaves(), ahora: () => AHORA * 1000 });
}
const armar = (pedido = {}) => armarToken(pedido, { llave, ajena, audiencia: AUDIENCIA_DE_PRUEBA, ahoraS: AHORA });

describe("por qué no se armó un token", () => {
  it("es una palabra de la lista, sin repetir el error ni lo que vino en el pedido", async () => {
    const motivo = async (pedido) => armarToken(pedido, { llave: null, audiencia: AUDIENCIA_DE_PRUEBA }).then(() => "armó", motivoDelToken);
    expect(await motivo([])).toBe("pedido");
    expect(await motivo({ "<b>raro</b>": 1 })).toBe("campo");
    expect(await motivo({ reclamos: { "otro-reclamo": 1 } })).toBe("reclamo");
    expect(await motivo({ reclamos: [] })).toBe("reclamos");
    expect(await motivo({ quitar: ["nada"] })).toBe("quitar");
    expect(await motivo({ cabecera: { x: 1 } })).toBe("cabecera");
    expect(await motivo({ firma: "otra" })).toBe("firma");
    expect(await motivo({ firma: "ajena" })).toBe("sin-llave-ajena");
    const conRastro = new Error("algo se rompió");
    conRastro.stack = "Error: algo se rompió\n    at secreto (/una/ruta.mjs:1:1)";
    expect(motivoDelToken(conRastro)).toBe("otro");
    expect(motivoDelToken("campos")).toBe("otro");
    expect(motivoDelToken(undefined)).toBe("otro");
  });
});

describe("los tokens de Google de mentira", () => {
  it("un token bueno pasa el verificador de verdad del portero, con su persona, su correo, su hora y su nonce", async () => {
    const t = await armar({ reclamos: { sub: "sub-uno", email: "Ana@example.com", nonce: "n".repeat(43) } });
    const v = await verificar(t);
    expect(v).toEqual({ ok: true, usuario: "google:sub-uno", correo: "Ana@example.com", azp: "igual", iat: AHORA, nonce: "n".repeat(43) });
    expect(frescura(v.iat, AHORA * 1000)).toBeNull();
  });

  it.each([
    ["firmado con una llave que no está publicada", { firma: "ajena" }, "firma"],
    ["con alg none", { cabecera: { alg: "none" } }, "firma"],
    ["con otro kid", { cabecera: { kid: "otro" } }, "firma"],
    ["de otro emisor", { reclamos: { iss: "https://otro.example" } }, "emisor"],
    ["de otra audiencia", { reclamos: { aud: "otra.invalid" } }, "audiencia"],
    ["vencido", { reclamos: { exp: AHORA - 1 } }, "vencido"],
    ["sin correo verificado", { reclamos: { email_verified: false } }, "correo-sin-verificar"],
    ["sin sub", { quitar: ["sub"] }, "mal-formado"],
  ])("el verificador rechaza uno %s", async (_, pedido, motivo) => {
    expect(await verificar(await armar(pedido))).toEqual({ ok: false, motivo });
  });

  it("uno viejo o sin hora pasa la firma y lo frena la frescura", async () => {
    const viejo = await verificar(await armar({ reclamos: { iat: AHORA - 301 } }));
    expect(viejo.ok && frescura(viejo.iat, AHORA * 1000)).toBe("viejo");
    const sinHora = await verificar(await armar({ quitar: ["iat"] }));
    expect(sinHora.ok && frescura(sinHora.iat, AHORA * 1000)).toBe("viejo");
  });

  it("ninguno pasa contra otras llaves publicadas: el portero desplegado, con las de Google, los rechaza a todos", async () => {
    const otras = await llaveDeLaCorrida(jwkB64());
    expect(await verificar(await armar(), jwksDe(otras))).toEqual({ ok: false, motivo: "firma" });
  });

  it("el kid sale de la llave: el mismo para la misma llave, otro para otra", async () => {
    const b = jwkB64();
    expect((await llaveDeLaCorrida(b)).kid).toBe((await llaveDeLaCorrida(b)).kid);
    expect((await llaveDeLaCorrida(jwkB64())).kid).not.toBe(llave.kid);
    expect(jwksDe(llave).keys[0]).toEqual({ kty: "RSA", n: expect.any(String), e: "AQAB", alg: "RS256", use: "sig", kid: llave.kid });
    expect(JSON.stringify(jwksDe(llave))).not.toMatch(/"d"|"p"|"q"|"dp"|"dq"|"qi"/);
  });

  it("solo acepta pedidos de la lista cerrada", async () => {
    await expect(armar({ otro: 1 })).rejects.toThrow(/campo/);
    await expect(armar({ reclamos: { admin: true } })).rejects.toThrow(/reclamo/);
    await expect(armar({ quitar: ["kid"] })).rejects.toThrow(/quitar/);
    await expect(armar({ cabecera: { jku: "https://otro.example" } })).rejects.toThrow(/cabecera/);
    await expect(armar({ firma: "otra" })).rejects.toThrow(/firma/);
    await expect(armarToken({ firma: "ajena" }, { llave, audiencia: AUDIENCIA_DE_PRUEBA })).rejects.toThrow(/llave-ajena/);
  });

  it("no lee una llave que no es RSA privada", async () => {
    const publica = Buffer.from(JSON.stringify({ kty: "RSA", n: "AQAB", e: "AQAB" })).toString("base64url");
    await expect(llaveDeLaCorrida(publica)).rejects.toThrow(/privada/);
    await expect(llaveDeLaCorrida(undefined)).rejects.toThrow();
  });
});
