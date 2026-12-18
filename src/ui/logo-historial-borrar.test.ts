import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { aBase64, validarLogo, type Logo } from "../logo";
import { network } from "../stellar/config";

/**
 * Borrar el historial de Mis sorteos barre en el acto el logo que se había borrado de Tus logos y quedaba oculto solo porque
 * uno de esos sorteos lo usaba. No espera a la próxima vez que se abra la página, como dicen los Términos.
 */

const u32 = (n: number): number[] => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const png = (n: number): Logo => ({
  t: "image/png",
  b: aBase64(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...u32(13), 0x49, 0x48, 0x44, 0x52, ...u32(10 + n), ...u32(20), 8, 2, 0, 0, 0, 0, 0, 0, 0, ...new Array(40 + n).fill(7)])),
});
const leido = (n: number) => validarLogo(png(n)) as NonNullable<ReturnType<typeof validarLogo>>;
const WHO = "GBZQHWXF4I4ERXBLLHLQOENNXIJMHDGIYMFDYZVNX5KZM4OXTY4BDSQY";

function almacen(): Storage {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, String(v)),
    removeItem: (k: string) => void m.delete(k),
    clear: () => m.clear(),
    key: (i: number) => [...m.keys()][i] ?? null,
    get length() {
      return m.size;
    },
  };
}

beforeEach(() => {
  vi.resetModules();
  vi.stubGlobal("localStorage", almacen());
});
afterEach(() => vi.unstubAllGlobals());

describe("borrar el historial", () => {
  it("olvida el logo oculto que solo ese historial usaba, y no el de otra cuenta", async () => {
    const G = await import("../logo-guardado");
    const a = G.guardarLogo(leido(1));
    const b = G.guardarLogo(leido(2));
    G.guardarLogo(leido(3));
    const fila = { organizer: WHO, listHash: "aa", count: 10, numWinners: 1, round: 100, sealedAt: 1, prize: "" };
    localStorage.setItem(
      `tinkazo.history.${network.name}`,
      JSON.stringify([{ ...fila, logo: a.huella }, { ...fila, organizer: "G" + "B".repeat(55), logo: b.huella }]),
    );
    G.olvidarArchivo(a.huella);
    G.olvidarArchivo(b.huella);
    expect(G.huellasGuardadas().filter((g) => g.oculto)).toHaveLength(2);
    const { forget } = await import("./history");
    forget(WHO);
    expect(G.logoPorHuella(a.huella)).toBeNull();
    expect(G.logoPorHuella(b.huella)).not.toBeNull();
  });
});
