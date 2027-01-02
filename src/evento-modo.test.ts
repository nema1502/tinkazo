import { beforeEach, describe, expect, it, vi } from "vitest";
import { T } from "./i18n";
import { deLosDosModos, eventoEsDePrueba, rotuloDePrueba, veredictoConModo } from "./evento-modo";
import { mensajeDeEvento } from "./modos/mensajes";
import { fotoDeEvento, prepararEvento } from "./ui/compartir";
import { PROOF_VERSION, type Proof } from "./protocol/proof";
import type { SorteoDelEvento } from "./protocol/evento";
import { TEXTOS_DE_OTRO_SORTEO } from "./otro-sorteo-textos";

/**
 * Un evento de Prueba lo dice: en la página (en cualquier color), en la foto y en el mensaje. Todo depende del modo
 * Oficial: sin él queda exactamente como en producción.
 */

const h = vi.hoisted(() => ({ oficial: true }));
vi.mock("./stellar/config", async (orig) => {
  const real = await orig<typeof import("./stellar/config")>();
  return {
    ...real,
    get hayModoOficial() {
      return h.oficial;
    },
  };
});

const tt = (lang: "es" | "en") => (k: string): string => String(T[lang][k] ?? TEXTOS_DE_OTRO_SORTEO[lang][k]);

const sorteo = (net?: string, i = 1): SorteoDelEvento => {
  const comprobante: Proof = { v: PROOF_VERSION, names: ["Ana", "Beto"], round: 32_000_000 + i, prize: `Premio ${i}`, signature: "ab".repeat(48), sealedAt: 1_792_500_000 + i, ...(net ? { net, contract: "CABC", id: String(i) } : {}) };
  return { ...comprobante, ganadores: ["Ana"] };
};

beforeEach(() => {
  h.oficial = true;
});

describe("el modo del evento, en su página", () => {
  it("un evento es de Prueba si algún sorteo trae net de testnet", () => {
    expect(eventoEsDePrueba([sorteo("testnet")])).toBe(true);
    expect(eventoEsDePrueba([sorteo("mainnet"), sorteo("testnet", 2)])).toBe(true);
    expect(eventoEsDePrueba([sorteo("mainnet")])).toBe(false);
    expect(eventoEsDePrueba([sorteo()])).toBe(false);
  });

  for (const lang of ["es", "en"] as const) {
    it(`en los tres colores el rótulo dice que es de prueba, con la marca (${lang})`, () => {
      const como = (sorteos: SorteoDelEvento[]) => rotuloDePrueba(sorteos, "Kicker", tt(lang));
      expect([como([sorteo("testnet")]), como([sorteo("testnet"), sorteo("testnet", 2)]), como([sorteo("testnet"), sorteo("mainnet", 2)])]).toEqual([T[lang].msgPrueba, String(T[lang].evNSorteosPrueba).replace("{n}", "2"), `${T[lang].netTest}, Kicker`]);
      for (const estado of ["ok", "partial", "bad"] as const) expect(veredictoConModo({ estado, kicker: "Kicker", detalle: "Detalle.", prueba: como([sorteo("testnet")]) }, tt(lang))).toMatchObject({ marca: true, kicker: T[lang].msgPrueba });
    });

    it(`en amarillo el detalle dice que ahí se sortea gratis. En verde ya lo dice su texto, y en rojo no va: se habla de lo que no cuadra (${lang})`, () => {
      const de = (estado: "ok" | "partial" | "bad" | "working", detalle = "D.") => veredictoConModo({ estado, kicker: "K", detalle, prueba: "P" }, tt(lang)).detalle;
      expect([de("partial"), de("partial", "")]).toEqual([`D. ${TEXTOS_DE_OTRO_SORTEO[lang].pruebaGratis}`, TEXTOS_DE_OTRO_SORTEO[lang].pruebaGratis]);
      for (const estado of ["ok", "bad", "working"] as const) expect(de(estado)).toBe("D.");
    });
  }

  it("uno Oficial queda como viene, sin marca", () => {
    for (const estado of ["ok", "partial", "bad", "working"] as const) {
      expect(veredictoConModo({ estado, kicker: "K", detalle: "D.", prueba: "" }, tt("es"))).toEqual({ kicker: "K", detalle: "D.", marca: false });
    }
  });
});

describe("un evento con sorteos de los dos modos", () => {
  const mezcla = [sorteo("mainnet"), sorteo("testnet", 2), sorteo("mainnet", 3)];

  it("se reconoce si hay alguno que no es de Prueba, también uno sin guardar", () => {
    expect(deLosDosModos(mezcla)).toBe(true);
    expect(deLosDosModos([sorteo("testnet"), sorteo("testnet", 2)])).toBe(false);
    expect(deLosDosModos([sorteo("mainnet"), sorteo()])).toBe(false);
    expect(deLosDosModos([sorteo("testnet"), sorteo()])).toBe(true);
  });

  it("con uno de Prueba y uno sin guardar, ni la foto ni el mensaje dicen que los dos son de prueba, y de ese la foto no nombra a nadie", async () => {
    const sinSello = { ...sorteo(undefined, 2), sinSello: true as const, contract: undefined, id: undefined } as unknown as SorteoDelEvento;
    const r = await prepararEvento("Meetup", [sorteo("testnet"), sinSello], "es", { corto: false, base: "https://tinkazo.app" });
    expect(r.mensaje).toMatch(/^Mirá cómo salió\. Meetup: 2 sorteos, 1 de prueba, 1 sin guardar$/m);
    expect(r.foto.etiqueta).toBeUndefined();
    expect(r.foto.filas.map((x) => x.etiqueta)).toEqual([T.es.fotoPrueba, T.es.fotoSinGuardar]);
    expect([r.foto.filas[1]?.nombre, r.foto.filas[1]?.quienes, JSON.stringify(r.foto.filas[1]).includes(sinSello.ganadores[0] as string)]).toEqual([String(T.es.evPersonas).replace("{n}", String(sinSello.names.length)), undefined, false]);
  }, 30_000);

  it("el mensaje dice cuántos son de prueba, y no que lo son todos", async () => {
    const es = await prepararEvento("Meetup", mezcla, "es", { corto: false, base: "https://tinkazo.app" });
    expect(es.mensaje).toMatch(/^Mirá cómo salió\. Meetup: 3 sorteos, 1 de prueba$/m);
    const en = await prepararEvento("Meetup", mezcla, "en", { corto: false, base: "https://tinkazo.app" });
    expect(en.mensaje).toMatch(/^See how it turned out\. Meetup: 3 draws, 1 of them a test$/m);
    const dos = await prepararEvento("Meetup", [...mezcla, sorteo("testnet", 4)], "en", { corto: false, base: "https://tinkazo.app" });
    expect(dos.mensaje).toMatch(/^See how it turned out\. Meetup: 4 draws, 2 of them tests$/m);
  }, 30_000);

  it("con el nombre de siempre, que ya dice que son sorteos, también", async () => {
    const r = await prepararEvento("Sorteos del 20 de octubre", mezcla, "es", { corto: false, base: "https://tinkazo.app" });
    expect(r.mensaje).toMatch(/^Mirá cómo salió\. Sorteos del 20 de octubre, 1 de prueba$/m);
  }, 30_000);

  it("en la foto lo dice cada sorteo de prueba, y no el rótulo de todos", () => {
    const f = fotoDeEvento("es", "Meetup", mezcla, null, true);
    expect(f.etiqueta).toBeUndefined();
    expect(f.filas.map((x) => x.etiqueta)).toEqual([undefined, T.es.fotoPrueba, undefined]);
    // Sin el modo Oficial a la vista no se marca nada.
    expect(fotoDeEvento("es", "Meetup", mezcla, null, false).filas.some((x) => x.etiqueta)).toBe(false);
  });
});

describe("la foto y el mensaje de un evento de Prueba", () => {
  const corto = "https://tinkazo.app/c/abc";

  it("la foto lleva la etiqueta De prueba solo si se lo piden, y la de Oficial no", () => {
    expect(fotoDeEvento("es", "Meetup", [sorteo("testnet")], null, true).etiqueta).toBe(T.es.fotoPrueba as string);
    expect(fotoDeEvento("es", "Meetup", [sorteo("mainnet")], null, false).etiqueta).not.toBe(T.es.fotoPrueba as string);
    expect(fotoDeEvento("en", "Meetup", [sorteo("testnet")], null, true).etiqueta).toBe(T.en.fotoPrueba as string);
  });

  it("el mensaje dice que son sorteos de prueba solo si es de Prueba", () => {
    const base = { titulo: "Meetup", sorteos: 1, enlaces: corto, lineas: ["Polera: Ana"] };
    expect(mensajeDeEvento("es", { ...base, prueba: true })).toMatch(/^Mirá cómo salió\. Meetup: 1 sorteo de prueba$/m);
    expect(mensajeDeEvento("en", { ...base, prueba: true })).toMatch(/^See how it turned out\. Meetup: 1 test draw$/m);
    expect(mensajeDeEvento("es", base)).not.toMatch(/prueba/i);
  });

  it("preparar un evento de Prueba con el modo Oficial a la vista pone la marca en foto y mensaje", async () => {
    const r = await prepararEvento("Meetup", [sorteo("testnet")], "es", { corto: false, base: "https://tinkazo.app" });
    expect(r.mensaje).toMatch(/^Mirá cómo salió\. Meetup: 1 sorteo de prueba$/m);
    expect(r.foto.etiqueta).toBe(T.es.fotoPrueba as string);
  }, 30_000);

  it("uno Oficial no lleva la marca", async () => {
    const r = await prepararEvento("Meetup", [sorteo("mainnet")], "es", { corto: false, base: "https://tinkazo.app" });
    expect(r.mensaje).not.toMatch(/de prueba/);
    expect(r.foto.etiqueta).not.toBe(T.es.fotoPrueba as string);
  }, 30_000);

  it("sin modo Oficial, el de Prueba queda como en producción: sin la marca", async () => {
    h.oficial = false;
    const r = await prepararEvento("Meetup", [sorteo("testnet")], "es", { corto: false, base: "https://tinkazo.app" });
    expect(r.mensaje).not.toMatch(/de prueba/);
    expect(r.foto.etiqueta).not.toBe(T.es.fotoPrueba as string);
  }, 30_000);
});
