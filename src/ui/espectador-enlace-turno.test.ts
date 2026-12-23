// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { armarQrDeEspectador, figuraDelQrHtml, ponerQrEnLaEspera, type DatosEspectador } from "./espectador-enlace";

/**
 * El QR del sorteo se prepara mientras se espera a la noche (`espera.ts`): con el turno en falso el lugar es de ella, y este no
 * se dibuja ni se anota como visto.
 */
const h = vi.hoisted(() => ({ pintados: [] as string[], anotados: 0, sinRed: false }));
vi.mock("../enlace-corto", async (orig) => ({
  ...(await orig<typeof import("../enlace-corto")>()),
  acortarEspectador: async () => (h.sinRed ? null : { corto: "https://tinkazo.app/c/Sorteo01#clave", id: "Sorteo01", clave: "clave" }),
}));
vi.mock("./espectadores-de-la-sala", async (orig) => ({ ...(await orig<typeof import("./espectadores-de-la-sala")>()), delSello: () => null, anotarQrMostrado: () => void h.anotados++ }));
vi.mock("./qr", () => ({ pintarQr: async (_img: unknown, texto: string) => (h.pintados.push(texto), true) }));

const DATOS: DatosEspectador = { r: 1_000_000, g: "race", p: "normal", w: 1, n: ["Ana", "Beto", "Nora"], net: "testnet", k: "CDNWNY26VWXM7ISXJD2OFWDUAPIOAJTR5TMAXFFHWWUHZWGCEWDKYV3A", i: "42", h: 1 };

describe("el QR del sorteo espera su turno", () => {
  it.each([true, false])("con el turno en %s", async (va) => {
    h.pintados = [];
    h.anotados = 0;
    document.body.innerHTML = figuraDelQrHtml();
    let dar: (v: boolean) => void = () => undefined;
    const turno = new Promise<boolean>((r) => (dar = r));
    const armado = armarQrDeEspectador(document.body, DATOS, {}, turno);
    await new Promise((r) => setTimeout(r, 20));
    expect(h.pintados).toEqual([]);
    dar(va);
    expect(await armado).toBe(va ? "https://tinkazo.app/c/Sorteo01#clave" : null);
    expect(h.pintados).toHaveLength(va ? 1 : 0);
    expect(h.anotados).toBe(va ? 1 : 0);
  });
});

describe("el de la noche se atrasa con la espera abierta", () => {
  it("sigue a la vista hasta tener el del sorteo, y si no sale queda", async () => {
    const NOCHE = "https://tinkazo.app/c/Noche001#clave";
    document.body.innerHTML = figuraDelQrHtml();
    const figura = document.querySelector<HTMLElement>(".espera-qr")!, loQueSeVe = () => [figura.dataset.enlace, figura.dataset.estado, figura.querySelector("img")!.hidden];
    expect(await ponerQrEnLaEspera(document.body, NOCHE)).toBe(true);
    h.sinRed = true;
    const sinSalir = armarQrDeEspectador(document.body, DATOS, {}, null, true);
    expect(loQueSeVe()).toEqual([NOCHE, "listo", false]);
    expect(await sinSalir).toBeNull();
    expect(loQueSeVe()).toEqual([NOCHE, "listo", false]);
    // Volvió la señal: el de la noche sigue siendo el suyo, y el del sorteo se puede volver a pedir.
    h.sinRed = false;
    expect(await ponerQrEnLaEspera(document.body, NOCHE)).toBe(true);
    expect(await armarQrDeEspectador(document.body, DATOS, {}, null, true)).toBe("https://tinkazo.app/c/Sorteo01#clave");
    expect(loQueSeVe()).toEqual(["https://tinkazo.app/c/Sorteo01#clave", "listo", false]);
  });
});
