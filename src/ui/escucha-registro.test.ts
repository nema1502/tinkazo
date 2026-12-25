// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { entregarRegistro, fechaDe, guardarRegistro, leerRegistro, MOTIVOS, quedaApagado, registroEnTexto, votosDeRitmo, type VotoDeRitmo } from "./escucha-registro";
import { TEXTOS_ESCUCHA } from "./escucha-textos";

/** El registro de escucha de los ritmos: qué guarda, cuándo uno queda apagado y el archivo que se manda. */
const cuando = new Date(2027, 0, 5, 9, 7).toISOString();
const VOTOS: VotoDeRitmo[] = [{ ritmo: "caporal", va: true, cuando }, { ritmo: "caporal", va: true, cuando }, { ritmo: "caporal", va: false, motivo: "rapido", cuando }, { ritmo: "saya", va: true, cuando }];

afterEach(() => localStorage.clear());

describe("los votos", () => {
  it("se guardan en este navegador y vuelven igual", () => {
    expect(leerRegistro(localStorage)).toEqual([]);
    expect(guardarRegistro(localStorage, VOTOS)).toBe(true);
    expect(leerRegistro(localStorage)).toEqual(VOTOS);
  });

  it("lo guardado que no es un voto se ignora, y sin almacén no se rompe nada", () => {
    localStorage.setItem("tinkazo.escucha.ritmos", JSON.stringify([VOTOS[0], { ritmo: "tango", va: true, cuando }, { ritmo: "saya", va: "si", cuando }, { ritmo: "saya", va: true, cuando: "ayer" }, { ritmo: "saya", va: false, motivo: "constructor", cuando }, null, 3]));
    expect(leerRegistro(localStorage)).toEqual([VOTOS[0]]);
    localStorage.setItem("tinkazo.escucha.ritmos", "{roto");
    expect(leerRegistro(localStorage)).toEqual([]);
    expect(leerRegistro(null)).toEqual([]);
    expect(guardarRegistro(null, VOTOS)).toBe(false);
  });

  it("con que una persona diga que no va, queda apagado, aunque dos digan que sí", () => {
    expect(votosDeRitmo(VOTOS, "caporal")).toEqual({ va: 2, no: 1 });
    expect(quedaApagado(VOTOS, "caporal")).toBe(true);
    expect(quedaApagado(VOTOS, "saya")).toBe(false);
    expect(quedaApagado(VOTOS, "cueca")).toBe(false);
  });
});

describe("el archivo", () => {
  it("dice cómo quedó cada uno de los ocho y cada voto con su fecha y su motivo", () => {
    const t = registroEnTexto(VOTOS, "es", new Date(2027, 0, 5, 10, 32));
    expect(t).toContain("Guardado: 2027-01-05 10:32");
    expect(t).toContain("Caporal: dicen que va 2, dicen que no va 1. Queda apagado");
    expect(t).toContain("Cueca: todavía nadie votó");
    expect(t).toContain("2027-01-05 09:07, Caporal: No va, va muy rápido");
    expect(t).toContain("2027-01-05 09:07, Saya: Sí va");
    expect(registroEnTexto(VOTOS, "en", new Date())).toContain("Caporal: Not this one, too fast");
    expect(t).not.toMatch(/[;«»\u00b7\u2014\u2013\u2192]/);
  });

  it("cada motivo tiene su texto en los dos idiomas", () => {
    for (const clave of Object.values(MOTIVOS)) for (const l of ["es", "en"] as const) expect(TEXTOS_ESCUCHA[l][clave].length).toBeGreaterThan(3);
    expect(fechaDe(new Date(2027, 10, 3, 4, 5))).toBe("2027-11-03 04:05");
  });

  /** Una ventana de mentira: si es de tocar, si sabe compartir archivos, y qué pasa al compartir. */
  function ventana(o: { toca: boolean; comparte?: () => Promise<void> }): { w: Window & typeof globalThis; bajo: string[]; compartio: ReturnType<typeof vi.fn> } {
    const bajo: string[] = [], compartio = vi.fn(o.comparte ?? (() => Promise.resolve()));
    const documento = document.implementation.createHTMLDocument("x");
    documento.addEventListener("click", (e) => { bajo.push((e.target as HTMLAnchorElement).download); e.preventDefault(); });
    const w = { File, document: documento, setTimeout: () => 0, matchMedia: () => ({ matches: o.toca }), navigator: o.comparte ? { canShare: () => true, share: compartio } : {}, URL: { createObjectURL: () => "blob:x", revokeObjectURL: () => undefined } };
    return { w: w as unknown as Window & typeof globalThis, bajo, compartio };
  }
  const HOY = new Date(2027, 0, 5);

  it("en el celular abre el compartir del teléfono con el archivo adentro", async () => {
    const { w, bajo, compartio } = ventana({ toca: true, comparte: () => Promise.resolve() });
    expect(await entregarRegistro("hola", HOY, w)).toBe(true);
    const { files } = compartio.mock.calls[0]![0] as { files: File[] };
    expect(files[0]!.name).toBe("ritmos-escuchados-2027-01-05.txt");
    expect(files[0]!.type).toBe("text/plain");
    expect(bajo).toEqual([]);
  });

  it("en la compu, o si el teléfono no puede compartirlo, se descarga", async () => {
    const compu = ventana({ toca: false, comparte: () => Promise.resolve() });
    expect(await entregarRegistro("hola", HOY, compu.w)).toBe(true);
    expect(compu.compartio).not.toHaveBeenCalled();
    expect(compu.bajo).toEqual(["ritmos-escuchados-2027-01-05.txt"]);
    const falla = ventana({ toca: true, comparte: () => Promise.reject(new Error("no se pudo")) });
    expect(await entregarRegistro("hola", HOY, falla.w)).toBe(true);
    expect(falla.bajo).toHaveLength(1);
  });

  it("si la persona cierra el compartir no pasa nada, y si no hay cómo guardarlo lo dice", async () => {
    const cierra = ventana({ toca: true, comparte: () => Promise.reject(Object.assign(new Error("cerró"), { name: "AbortError" })) });
    expect(await entregarRegistro("hola", HOY, cierra.w)).toBeNull();
    expect(cierra.bajo).toEqual([]);
    const rota = ventana({ toca: false });
    (rota.w as unknown as { URL: { createObjectURL: () => string } }).URL.createObjectURL = () => { throw new Error("no"); };
    expect(await entregarRegistro("hola", HOY, rota.w)).toBe(false);
  });
});
