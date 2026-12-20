import { describe, expect, it } from "vitest";
import { guardarSesionPropia, sesionPropia, tomarLaSesionDeCrear, type SesionPropia } from "./sesion-propia";

/**
 * La sesión que devuelve crear la llave con el Google de crear (#656): queda como la propia de quien está adentro, solo si es la misma
 * persona. Así, después de confirmar con Google en la pantalla de la llave, la sesión guardada es la nueva.
 */

function almacen(): { datos: Map<string, string>; getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void } {
  const datos = new Map<string, string>();
  return { datos, getItem: (k) => datos.get(k) ?? null, setItem: (k, v) => void datos.set(k, String(v)), removeItem: (k) => void datos.delete(k) };
}

const SUJETO = "a".repeat(64);
const DIA = 86_400_000;
const SESION: SesionPropia = {
  sesion: "tk1.Y2FyZ2E.bWFj",
  vence: 30 * DIA + 1_000,
  sujeto: SUJETO,
  google: 1_000,
  acepto: 1_000,
  nombre: "Ana Flores",
  foto: "https://lh3.googleusercontent.com/a/foto",
  correo: "ana@example.org",
};
const NUEVA = { sesion: "tk1.bnVldmE.b3Rybw", vence: 31 * DIA, sujeto: SUJETO, google: 5 * DIA };

describe("la sesión que devuelve crear queda como la propia", () => {
  it("de la misma persona: la nueva sesión, su vencimiento y la hora de su Google, con el resto como estaba", () => {
    const a = almacen();
    guardarSesionPropia("mainnet", SESION, a);
    expect(tomarLaSesionDeCrear("mainnet", NUEVA, 5 * DIA, a)).toBe(true);
    expect(sesionPropia("mainnet", 5 * DIA, a)).toEqual({ ...SESION, sesion: NUEVA.sesion, vence: NUEVA.vence, google: NUEVA.google });
  });

  it("de otra persona no reemplaza nada", () => {
    const a = almacen();
    guardarSesionPropia("mainnet", SESION, a);
    expect(tomarLaSesionDeCrear("mainnet", { ...NUEVA, sujeto: "b".repeat(64) }, 5 * DIA, a)).toBe(false);
    expect(sesionPropia("mainnet", 2_000, a)).toEqual(SESION);
  });

  it("sin una sesión propia guardada en esa red, no crea ninguna", () => {
    const a = almacen();
    guardarSesionPropia("mainnet", SESION, a);
    expect(tomarLaSesionDeCrear("testnet", NUEVA, 5 * DIA, a)).toBe(false);
    expect(sesionPropia("testnet", 2_000, a)).toBeNull();
  });

  it("lo que no tiene la forma de una sesión, o vence antes que la guardada, no se toma", () => {
    const a = almacen();
    guardarSesionPropia("mainnet", SESION, a);
    expect(tomarLaSesionDeCrear("mainnet", { ...NUEVA, sesion: "pollar-xyz" }, 5 * DIA, a)).toBe(false);
    expect(tomarLaSesionDeCrear("mainnet", { ...NUEVA, vence: SESION.vence - 1 }, 5 * DIA, a)).toBe(false);
    expect(sesionPropia("mainnet", 2_000, a)).toEqual(SESION);
  });

  it("la hora del último Google nunca vuelve atrás", () => {
    const a = almacen();
    guardarSesionPropia("mainnet", { ...SESION, google: 9 * DIA }, a);
    expect(tomarLaSesionDeCrear("mainnet", NUEVA, 5 * DIA, a)).toBe(true);
    expect(sesionPropia("mainnet", 9 * DIA, a)?.google).toBe(9 * DIA);
  });

  it("con la guardada ya vencida no revive nada", () => {
    const a = almacen();
    guardarSesionPropia("mainnet", SESION, a);
    expect(tomarLaSesionDeCrear("mainnet", NUEVA, SESION.vence, a)).toBe(false);
  });

  it("sin almacén no lanza", () => {
    expect(tomarLaSesionDeCrear("mainnet", NUEVA, 5 * DIA, null)).toBe(false);
  });
});
