import { describe, expect, it } from "vitest";
import { esSesion, sesionDeCabecera } from "../../../../src/llave/contrato-portero";
import { SESION_MS, emitirSesion, leerSesion, vigente } from "./sesion";

/** La sesión propia del portero: `tk1.{carga}.{mac}`, sin estado, cortable por persona con `sesion_desde`. */

const SECRETO = "s".repeat(40);
const PERSONA = `v1:${"ab".repeat(32)}`;
const T = Date.UTC(2026, 11, 8, 12, 0, 0);
const fila = (extra: Partial<{ sesion_desde: number; bloqueada: number }> = {}) => ({ sesion_desde: 0, bloqueada: 0, ...extra });

describe("emitir y leer", () => {
  it("la sesión tiene la forma del contrato, vive 30 días y se lee con el mismo secreto", async () => {
    const s = await emitirSesion(PERSONA, T, SECRETO);
    expect(esSesion(s.sesion)).toBe(true);
    expect(sesionDeCabecera(`Bearer ${s.sesion}`)).toBe(s.sesion);
    expect(s.vence).toBe(T + SESION_MS);
    expect(SESION_MS).toBe(30 * 24 * 3_600_000);
    expect(await leerSesion(s.sesion, SECRETO)).toEqual({ ok: true, carga: { v: 1, p: PERSONA, i: T, e: T + SESION_MS } });
  });

  it("la carga no lleva nada de Google: solo la persona y las dos horas", async () => {
    const s = await emitirSesion(PERSONA, T, SECRETO);
    const carga = JSON.parse(Buffer.from(s.sesion.split(".")[1] ?? "", "base64url").toString("utf8")) as Record<string, unknown>;
    expect(Object.keys(carga).sort()).toEqual(["e", "i", "p", "v"]);
  });

  it("con otro secreto, otro mac o una carga cambiada: forma", async () => {
    const s = await emitirSesion(PERSONA, T, SECRETO);
    expect(await leerSesion(s.sesion, "otro".repeat(10))).toEqual({ ok: false, razon: "forma" });
    const [, carga, mac] = s.sesion.split(".") as [string, string, string];
    const otroMac = `${mac.slice(0, 10)}${mac[10] === "A" ? "B" : "A"}${mac.slice(11)}`;
    expect(await leerSesion(`tk1.${carga}.${otroMac}`, SECRETO)).toEqual({ ok: false, razon: "forma" });
    // Una carga que dice otra persona, con el mac de la primera.
    const ajena = Buffer.from(JSON.stringify({ v: 1, p: `v1:${"cd".repeat(32)}`, i: T, e: T + SESION_MS })).toString("base64url");
    expect(await leerSesion(`tk1.${ajena}.${mac}`, SECRETO)).toEqual({ ok: false, razon: "forma" });
  });

  it("una carga firmada pero con otra forma (campos de más, otra versión, horas al revés) tampoco pasa", async () => {
    const firmada = async (o: unknown) => {
      const carga = Buffer.from(JSON.stringify(o)).toString("base64url");
      const llave = await crypto.subtle.importKey("raw", new TextEncoder().encode(SECRETO), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
      const mac = Buffer.from(await crypto.subtle.sign("HMAC", llave, new TextEncoder().encode(`tk1.${carga}`))).toString("base64url");
      return `tk1.${carga}.${mac}`;
    };
    for (const o of [
      { v: 2, p: PERSONA, i: T, e: T + 1 },
      { v: 1, p: PERSONA, i: T, e: T + 1, correo: "x" },
      { v: 1, p: "google:123", i: T, e: T + 1 },
      { v: 1, p: PERSONA, i: T, e: T },
      { v: 1, p: PERSONA, i: "1", e: T + 1 },
    ]) {
      expect(await leerSesion(await firmada(o), SECRETO), JSON.stringify(o)).toEqual({ ok: false, razon: "forma" });
    }
    expect((await leerSesion(await firmada({ v: 1, p: PERSONA, i: T, e: T + 1 }), SECRETO)).ok).toBe(true);
  });

  it("lo que no empieza con tk1. ni se mira", async () => {
    expect(await leerSesion("eyJhbGciOiJSUzI1NiJ9.e30.c2ln", SECRETO)).toEqual({ ok: false, razon: "forma" });
    expect(await leerSesion("", SECRETO)).toEqual({ ok: false, razon: "forma" });
  });
});

describe("vigente", () => {
  const carga = { v: 1 as const, p: PERSONA, i: T, e: T + SESION_MS };
  it("vale hasta su vencimiento, y al vencer es vencida", () => {
    expect(vigente(carga, fila(), T + SESION_MS - 1)).toEqual({ ok: true });
    expect(vigente(carga, fila(), T + SESION_MS)).toEqual({ ok: false, razon: "vencida" });
  });

  it("cortada si la persona cortó sus sesiones después de emitirla, si está bloqueada o si no existe", () => {
    expect(vigente(carga, fila({ sesion_desde: T }), T + 1)).toEqual({ ok: true });
    expect(vigente(carga, fila({ sesion_desde: T + 1 }), T + 2)).toEqual({ ok: false, razon: "cortada" });
    expect(vigente(carga, fila({ bloqueada: 1 }), T + 1)).toEqual({ ok: false, razon: "cortada" });
    expect(vigente(carga, null, T + 1)).toEqual({ ok: false, razon: "cortada" });
  });
});
