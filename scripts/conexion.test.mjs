// @vitest-environment node
import { afterEach, expect, it, vi } from "vitest";
import { firmarVale, GET } from "../api/conexion.mjs";

/** El vale de la conexión: lo que firma el sitio es lo que lee el servicio de cuentas. */
const SECRETO = "s".repeat(32);
const pedir = (cabeceras = {}) => GET(new Request("https://tinkazo.app/api/conexion", { headers: cabeceras }));
afterEach(() => void vi.unstubAllEnvs());

/** Lo mismo que hace el servicio con el vale, con la criptografía del navegador. */
async function leer(vale, secreto) {
  const [, vence, ip, mac] = /^(\d{13})_([\d.]{7,15})_([0-9a-f]{64})$/.exec(vale) ?? [], texto = new TextEncoder();
  if (!mac) return null;
  const llave = await crypto.subtle.importKey("raw", texto.encode(secreto), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  const bien = await crypto.subtle.verify("HMAC", llave, Uint8Array.from(mac.match(/../g), (x) => parseInt(x, 16)), texto.encode(`tinkazo/identidad/vale/v1:${vence}:${ip}`));
  return bien ? { vence: Number(vence), ip } : null;
}

it("firma la dirección con que llega la persona, por cinco minutos", async () => {
  vi.stubEnv("IDENTIDAD_VALE_SECRETO", SECRETO);
  const antes = Date.now(), r = pedir({ "x-forwarded-for": "190.129.1.2" }), { vale } = await r.json();
  expect(r.status).toBe(200);
  const leido = await leer(vale, SECRETO);
  expect(leido?.ip).toBe("190.129.1.2");
  expect(leido.vence - antes).toBeGreaterThanOrEqual(5 * 60_000);
  expect(leido.vence - antes).toBeLessThan(5 * 60_000 + 10_000);
  expect(await leer(vale, "o".repeat(32))).toBeNull();
});

it("no se guarda en ningún lado ni la lee otro sitio", () => {
  vi.stubEnv("IDENTIDAD_VALE_SECRETO", SECRETO);
  const r = pedir({ "x-forwarded-for": "190.129.1.2", origin: "https://example.org" });
  expect(r.headers.get("Cache-Control")).toBe("no-store");
  expect([...r.headers.keys()].filter((k) => k.startsWith("access-control"))).toEqual([]);
});

it("con una dirección que no es IPv4 no hay vale", async () => {
  vi.stubEnv("IDENTIDAD_VALE_SECRETO", SECRETO);
  for (const ip of ["2800:cd0::1", "", "190.129.1.2, 10.0.0.1", "999.1.1.1"]) expect(await pedir({ "x-forwarded-for": ip }).json()).toEqual({ vale: null });
  expect(firmarVale("::ffff:190.129.1.2", 1, SECRETO)).toBeNull();
});

it("sin el secreto, o con uno corto, no existe", () => {
  for (const x of ["", "  ", "corto"]) {
    vi.stubEnv("IDENTIDAD_VALE_SECRETO", x);
    expect(pedir({ "x-forwarded-for": "190.129.1.2" }).status).toBe(404);
  }
});
