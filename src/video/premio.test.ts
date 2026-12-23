import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { pincelDePrueba } from "./pincel-de-prueba";
import { MEDIDAS_DEL_VIDEO, type Pincel, type SorteoDelVideo } from "./tipos";

/** El premio en el video: la imagen que llega tarde reemplaza a su silueta, y al agrandarla y girarla no se le ven los dientes. */

/** Los lienzos que tienen un premio adentro: es lo único que se rellena con un camino o se copia de una imagen. */
let conPremio: Set<unknown>, conImagen: Set<unknown>, llega: () => void;
beforeEach(() => {
  conPremio = new Set();
  conImagen = new Set();
  llega = () => undefined;
  vi.resetModules();
  vi.stubGlobal("Image", class { src = ""; decode = (): Promise<void> => new Promise((r) => { llega = r; }); });
  vi.stubGlobal("document", { createElement: () => {
    const { c } = pincelDePrueba(), lienzo = { width: 0, height: 0, getContext: () => c };
    Object.assign(c, { fill: () => void conPremio.add(lienzo), drawImage: () => { conPremio.add(lienzo); conImagen.add(lienzo); } });
    return lienzo;
  } });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("el premio en el video", () => {
  it("la silueta no queda guardada: apenas llega la imagen sale ella, y esa sí se guarda", async () => {
    vi.useFakeTimers();
    const { cargarPremios, cuandoLlegue } = await import("../premios-vivos/lienzo"), { premioSuelto } = await import("./lienzo");
    const espera = cargarPremios(["bici"]);
    await vi.advanceTimersByTimeAsync(3_000);
    await espera;
    const silueta = premioSuelto("bici", 120);
    expect(conPremio.has(silueta)).toBe(true);
    expect(conImagen.has(silueta)).toBe(false);
    // Mientras no llega no se la dibuja de nuevo en cada cuadro.
    expect(premioSuelto("bici", 120)).toBe(silueta);
    const vino = cuandoLlegue("bici");
    llega();
    await vino;
    const entero = premioSuelto("bici", 120);
    expect(conImagen.has(entero)).toBe(true);
    expect(premioSuelto("bici", 120)).toBe(entero);
  });

  it("al estirarlo va suave, y las personas siguen con sus cuadritos netos", async () => {
    const { carasDe } = await import("./caras"), { escenaDeQuienGano } = await import("./escena-gana"), { CAEN_EN, escenaDelPremio } = await import("./escena-premio");
    const s: SorteoDelVideo = { idioma: "es", participantes: ["Ana Paz", "Beto Lima", "Nora Cruz"], ganaron: [{ persona: 0, premio: "Bici" }], juego: "race", ronda: { round: 7, signature: "", randomness: "00" }, oficial: false, evento: "", enlace: "https://example.org/c/1" };
    const m = MEDIDAS_DEL_VIDEO.vertical, caras = carasDe(s.participantes), copias: (readonly [esPremio: boolean, suave: unknown])[] = [];
    const { c } = pincelDePrueba();
    Object.assign(c, { imageSmoothingEnabled: false, drawImage: (img: unknown) => void copias.push([conPremio.has(img), (c as Pincel).imageSmoothingEnabled]) });
    void escenaDeQuienGano(s, m, caras, ["bici"], null).dibujar(c, 1);
    void escenaDelPremio(s, m, caras, ["bici"]).dibujar(c, (CAEN_EN[0] ?? 0) + 0.1);
    expect(copias.filter(([premio]) => premio)).toEqual([[true, true], [true, true]]);
    expect(copias.filter(([premio]) => !premio).length).toBeGreaterThan(1);
    expect(copias.filter(([premio, suave]) => !premio && suave)).toEqual([]);
  });
});
