import { webcrypto } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BASE_DEL_PERMISO_AL_SALIR, CLAVE_DEL_PERMISO_CERRADO, olvidarSesionesDeLaLlave } from "../ui/salir-de-la-llave";
import { BASE_DEL_PERMISO, cajonDelNavegador, guardaDelPermiso, type CajonDeLlaves } from "./permiso-aparato";
import { claveDelPermisoCerrado } from "./sin-resolver";

/** La llave del navegador para el permiso por horas (issue 850): nace sin poder leerse, se guarda, firma y se borra. */

const subtle = webcrypto.subtle as unknown as SubtleCrypto;
const CUENTA = "CADH6HCP45N4TT2KTW2WXAXAJU63BAK5OHWX6SXUDALWAZTKUQXG23IW";

function cajon(): CajonDeLlaves & { datos: Map<string, unknown> } {
  const datos = new Map<string, unknown>();
  return { datos, leer: async (k) => datos.get(k), guardar: async (k, v) => void datos.set(k, v), borrar: async (k) => void datos.delete(k) };
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("la llave del navegador", () => {
  it("nace sin poder leerse, y después de recargar la página firma con la misma", async () => {
    const c = cajon();
    const nueva = await guardaDelPermiso({ cajon: c, subtle }).crear("testnet", CUENTA);
    const guardada = c.datos.get(`testnet:${CUENTA}`) as { privada: CryptoKey };
    expect(guardada.privada.extractable).toBe(false);
    await expect(subtle.exportKey("pkcs8", guardada.privada)).rejects.toThrow();
    const leida = await guardaDelPermiso({ cajon: c, subtle }).leer("testnet", CUENTA);
    expect(leida?.publica).toEqual(nueva?.publica);
    const mensaje = new Uint8Array(32).fill(9);
    const firma = await leida?.firmar(mensaje);
    const publica = await subtle.importKey("raw", Uint8Array.from(leida?.publica ?? []), "Ed25519", true, ["verify"]);
    expect(await subtle.verify("Ed25519", publica, Uint8Array.from(firma ?? []), mensaje)).toBe(true);
  });

  it("cada cuenta y cada red tiene la suya, y borrar una no toca las otras", async () => {
    const c = cajon();
    const g = guardaDelPermiso({ cajon: c, subtle });
    await g.crear("testnet", CUENTA);
    await g.crear("mainnet", CUENTA);
    await g.borrar("testnet", CUENTA);
    expect(await g.leer("testnet", CUENTA)).toBeNull();
    expect(await g.leer("mainnet", CUENTA)).not.toBeNull();
  });

  it("una guardada que no firma con su mitad pública se borra y es como no tener", async () => {
    const c = cajon();
    const g = guardaDelPermiso({ cajon: c, subtle });
    await g.crear("testnet", CUENTA);
    const clave = `testnet:${CUENTA}`;
    c.datos.set(clave, { ...(c.datos.get(clave) as object), publica: new Uint8Array(32).fill(1) });
    expect(await g.leer("testnet", CUENTA)).toBeNull();
    expect(c.datos.has(clave)).toBe(false);
  });

  it("donde el navegador no puede, no hay llave y nada lanza", async () => {
    const sinAlgoritmo = { generateKey: async () => Promise.reject(new DOMException("no", "NotSupportedError")) } as unknown as SubtleCrypto;
    expect(await guardaDelPermiso({ cajon: cajon(), subtle: sinAlgoritmo }).crear("testnet", CUENTA)).toBeNull();
    // Sin IndexedDB (una ventana privada).
    const sinBase = guardaDelPermiso({ cajon: cajonDelNavegador(undefined), subtle });
    expect(await sinBase.leer("testnet", CUENTA)).toBeNull();
    expect(await sinBase.crear("testnet", CUENTA)).toBeNull();
    await sinBase.borrar("testnet", CUENTA);
    // El almacén dice que sí y no guarda nada: se nota antes de pedirle nada a la persona.
    expect(await guardaDelPermiso({ cajon: { ...cajon(), leer: async () => undefined }, subtle }).crear("testnet", CUENTA)).toBeNull();
  });
});

describe("al cerrar la sesión", () => {
  it("la llave queda dormida en las dos redes, sin borrarla, también con el permiso ya apagado. Sin la llave en el armado no se toca nada", () => {
    const guardado = new Map<string, string>();
    const borradas: string[] = [];
    vi.stubGlobal("indexedDB", { deleteDatabase: (n: string) => void borradas.push(n) });
    vi.stubGlobal("localStorage", { setItem: (k: string, v: string) => void guardado.set(k, v) });
    vi.stubEnv("VITE_PERMISO", "");
    vi.stubEnv("VITE_LLAVE", "");
    olvidarSesionesDeLaLlave(null);
    expect(guardado.size).toBe(0);
    vi.stubEnv("VITE_LLAVE", "1");
    const antes = Date.now();
    olvidarSesionesDeLaLlave(null);
    for (const red of ["testnet", "mainnet"] as const) {
      expect(CLAVE_DEL_PERMISO_CERRADO(red)).toBe(claveDelPermisoCerrado(red));
      expect(Number(guardado.get(claveDelPermisoCerrado(red)))).toBeGreaterThanOrEqual(antes);
    }
    expect(borradas).toEqual([]);
  });

  it("si no se pudo anotar que se cerró, la llave se borra", () => {
    vi.stubGlobal("localStorage", {
      setItem: () => {
        throw new Error("lleno");
      },
    });
    expect(BASE_DEL_PERMISO_AL_SALIR).toBe(BASE_DEL_PERMISO);
    const borradas: string[] = [];
    vi.stubGlobal("indexedDB", { deleteDatabase: (n: string) => void borradas.push(n) });
    vi.stubEnv("VITE_PERMISO", "");
    vi.stubEnv("VITE_LLAVE", "");
    olvidarSesionesDeLaLlave(null);
    expect(borradas).toEqual([]);
    for (const llave of ["1", "prueba"]) {
      vi.stubEnv("VITE_LLAVE", llave);
      olvidarSesionesDeLaLlave(null);
      expect(borradas.splice(0)).toEqual([BASE_DEL_PERMISO]);
    }
  });
});
