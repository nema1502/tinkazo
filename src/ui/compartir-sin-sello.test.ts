import { describe, expect, it, vi } from "vitest";
import vectors from "../../docs/vectors.json";
import { T } from "../i18n";
import { type SorteoDelEvento, decodeEvento } from "../protocol/evento";
import { PROOF_VERSION, type Proof } from "../protocol/proof";
import { mensajeDeEvento, mensajeDeSorteo, mensajeParaQuienGano } from "../modos/mensajes";
import { datosDeComprobante, fotoDeEvento, fotoDeSorteo, paqueteDeEvento, prepararEvento } from "./compartir";

/**
 * Un sorteo que no quedó guardado queda marcado en todo lo que sale de la app: el mensaje, la foto, el mensaje al
 * ganador, el evento (mensaje, foto, enlace). Lo dice en los dos idiomas y nunca promete que se pueda
 * comprobar. Sin red: solo texto y enlaces.
 */

const enlace = "https://tinkazo.app/verificar.html#rEJEMPLO";
const enlaceEvento = "https://tinkazo.app/evento.html#rEJEMPLO";
const BASE = "https://tinkazo.app";
const PIDE_VERIFICAR = /verific|verif|nadie eligi|nobody picked|hand-picked|a dedo/i;
/** Cómo lo dice cada idioma en un mensaje. */
const MARCA = { es: /sin guardar/, en: /unsaved/ } as const;

const R = vectors.quicknet.round;
const base: Proof = { v: PROOF_VERSION, names: [...vectors.list], round: R, signature: vectors.quicknet.signature };
const sellado: SorteoDelEvento = {
  ...base,
  prize: "Polera",
  sealedAt: 1_792_500_000,
  net: "testnet",
  contract: "CD2SSHBU37BSPCLNB2XMOGRL3CLUAURIJAJSG2CZVFZRDTURSIDARENH",
  id: "4",
  ganadores: ["Gabriela Flores"],
};
const sinSello: SorteoDelEvento = { ...base, prize: "Libro", sealedAt: 1_792_500_100, sinSello: true, ganadores: ["Ana"] };

describe("el mensaje de un sorteo sin sello", () => {
  const casos = [
    { ganadores: ["Ana"], premio: "Pizza" },
    { ganadores: ["Ana"], premio: "" },
    { ganadores: ["Ana", "Beto"], premio: "Pizza" },
    { ganadores: ["Ana", "Beto", "Carla"], premio: "" },
  ];
  for (const lang of ["es", "en"] as const) {
    it.each(casos)(`${lang}: $ganadores, premio "$premio": lo dice, ofrece el enlace y no promete nada`, (c) => {
      const m = mensajeDeSorteo(lang, { ...c, total: 12, enlace, sinSello: true });
      expect(m).toMatch(MARCA[lang]);
      expect(m.endsWith(`\n${enlace}`)).toBe(true);
      // Sin contar el enlace, que lleva "verificar.html" en su dirección.
      expect(m.split(enlace).join("")).not.toMatch(PIDE_VERIFICAR);
      expect(mensajeDeSorteo(lang, { ...c, total: 12, enlace })).not.toMatch(MARCA[lang]);
    });
  }

  it("la forma exacta", () => {
    expect(mensajeDeSorteo("es", { ganadores: ["Ana"], total: 12, premio: "", enlace, sinSello: true })).toBe(`Mirá cómo salió el sorteo sin guardar\n${enlace}`);
  });
});

describe("la foto de un sorteo sin sello", () => {
  for (const lang of ["es", "en"] as const) {
    it(`${lang}: lleva la etiqueta, que dice que no se puede comprobar, y nada más habla de eso`, () => {
      const f = fotoDeSorteo(lang, { ganadores: ["Ana"], total: 12, premio: "", enlace, sinSello: true });
      expect(f.etiqueta).toBe(lang === "es" ? "No se puede comprobar" : "Can't be checked");
      expect(JSON.stringify({ ...f, etiqueta: "" })).not.toMatch(/comprob|check|verif/i);
      expect(fotoDeSorteo(lang, { ganadores: ["Ana"], total: 12, premio: "", enlace })).not.toHaveProperty("etiqueta");
    });
  }
});

describe("desde Mis sorteos: los datos salen del comprobante", () => {
  it.each([["con la marca", { ...base, sinSello: true }], ["sin la marca", base]])("sin ancla no quedó guardado, %s", (_, p) => {
    const d = datosDeComprobante(p, enlace, ["Ana"]);
    expect(d.sinSello).toBe(true);
    expect(mensajeDeSorteo("es", d)).toContain("sin guardar");
  });
  it("con un ancla, el ancla manda: el de siempre", () => {
    expect(datosDeComprobante({ ...sellado, sinSello: true }, enlace, ["Ana"])).not.toHaveProperty("sinSello");
    expect(datosDeComprobante({ ...sellado, sinSello: true }, enlace, ["Ana"]).numero).toBe("4");
  });
  it("un reparto con nombres a secas cuenta por persona si el enlace trae el modo, como la verificación", () => {
    const names = ["Ana Quispe (1/3)", "Ana Quispe (2/3)", "Ana Quispe (3/3)", "Beto Rojas", "Carla Suarez"];
    const conModo = "https://tinkazo.app/verificar.html?modo=varias#rEJEMPLO";
    expect(datosDeComprobante({ ...base, names }, conModo, ["Ana Quispe (2/3)"]).personas).toBe(3);
    // Con la misma regla nombra a la persona, sin la marca de la línea sellada.
    expect(datosDeComprobante({ ...base, names }, conModo, ["Ana Quispe (2/3)"]).ganadores).toEqual(["Ana Quispe"]);
    // Sin el modo en el enlace pero con la bandera apagada a propósito, la lista se cuenta como siempre: cada línea, una persona, tal cual se selló.
    vi.stubEnv("VITE_MODOS", "0");
    expect(datosDeComprobante({ ...base, names }, enlace, ["Ana Quispe (2/3)"]).personas).toBe(5);
    expect(datosDeComprobante({ ...base, names }, enlace, ["Ana Quispe (2/3)"]).ganadores).toEqual(["Ana Quispe (2/3)"]);
    vi.unstubAllEnvs();
  });
  it("un orden repartido lleva el modo de turnos en el enlace y también cuenta por persona, como la verificación", () => {
    const names = ["Ana Quispe (1/2)", "Ana Quispe (2/2)", "Beto Rojas", "Carla Suarez (1/2)", "Carla Suarez (2/2)"];
    const deTurnos = "https://tinkazo.app/verificar.html?modo=turnos#rEJEMPLO";
    const d = datosDeComprobante({ ...base, names, prize: "Turnos" }, deTurnos, names);
    expect(d.personas).toBe(3);
    expect(d.total).toBe(5);
  });
});

describe("el mensaje al ganador de un sorteo sin sello", () => {
  it("lo dice, y no promete que nadie lo eligió ni que lo revise", () => {
    for (const lang of ["es", "en"] as const) {
      for (const ganadores of [["Ana"], ["Ana", "Beto"], ["Ana", "Beto", "Carla", "Nora"]]) {
        const d = { ganadores, premio: "una polera", total: 12, enlace, fecha: 1_792_500_000 };
        const m = mensajeParaQuienGano(lang, { ...d, sinSello: true });
        expect(m).toMatch(MARCA[lang]);
        expect(m).toContain(enlace);
        expect(m.split(enlace).join("")).not.toMatch(/a dedo|hand-picked|revis|check it|comprob|faro|beacon|se cerró|was locked/i);
        expect(mensajeParaQuienGano(lang, d)).not.toMatch(MARCA[lang]);
      }
    }
  });
});

describe("evento con un sorteo sellado y uno sin sello", () => {
  const sorteos = [sellado, sinSello];

  it("el mensaje cuenta cuántos van sin sello y no promete que se pueda comprobar", () => {
    const d = { titulo: "Meetup", sorteos: 2, enlaces: enlaceEvento };
    expect(mensajeDeEvento("es", { ...d, sinSello: 1 })).toBe(`Mirá cómo salió. Meetup: 2 sorteos, 1 sin guardar\n${enlaceEvento}`);
    expect(mensajeDeEvento("en", { ...d, sinSello: 1 })).toBe(`See how it turned out. Meetup: 2 draws, 1 unsaved\n${enlaceEvento}`);
    expect(mensajeDeEvento("es", { ...d, sorteos: 1, sinSello: 1 })).toBe(`Mirá cómo salió. Meetup: 1 sorteo, sin guardar\n${enlaceEvento}`);
    expect(mensajeDeEvento("en", { ...d, sorteos: 1, sinSello: 1 })).toBe(`See how it turned out. Meetup: 1 draw, unsaved\n${enlaceEvento}`);
    for (const lang of ["es", "en"] as const) expect(mensajeDeEvento(lang, { ...d, sinSello: 0 })).not.toMatch(MARCA[lang]);
  });

  it("la foto: el que no quedó guardado lleva la etiqueta adelante de su premio y no nombra a nadie. Si son todos, arriba dice que no se puede comprobar", () => {
    for (const [lang, chica, arriba, gente] of [["es", "Sin guardar", "No se puede comprobar", "18 personas"], ["en", "Not saved", "Can't be checked", "18 people"]] as const) {
      const f = fotoDeEvento(lang, "Meetup", sorteos);
      expect(f.filas.map((x) => x.nombre)).toEqual(["Gabriela Flores", gente]);
      expect(f.filas.map((x) => x.premio)).toEqual(["Polera", "Libro"]);
      expect(f.filas.map((x) => x.etiqueta)).toEqual([undefined, chica]);
      expect(f).not.toHaveProperty("etiqueta");
      const ninguno = fotoDeEvento(lang, "Meetup", [sinSello]);
      expect([ninguno.etiqueta, ninguno.rotulo]).toEqual([arriba, undefined]);
      // Saluda gente de la lista, sin ningún premio en la mano: la foto no queda vacía, y no parece que alguien haya ganado.
      expect(ninguno.filas).toEqual([{ nombre: gente, breves: [], premio: "Libro", quienes: base.names.slice(0, 3).map((nombre) => ({ nombre, gente: base.names })) }]);
      for (const x of [f.filas[1], ninguno]) expect(JSON.stringify(x)).not.toContain("Ana\"");
    }
  });

  it("el enlace del evento lleva la marca de cada sorteo, y el paquete completo lo dice", async () => {
    const r = await paqueteDeEvento("Meetup", sorteos, "es", BASE);
    expect(r).not.toBeNull();
    // Uno es de Prueba y el otro sin sello: no se puede decir que los dos son de prueba.
    expect(r?.mensaje.split("\n")[0]).toMatch(/Meetup: 2 sorteos, 1 de prueba, 1 sin guardar$/);
    const enlaceDelEvento = r?.partes[0]?.enlace ?? "";
    const ev = await decodeEvento(enlaceDelEvento.slice(enlaceDelEvento.indexOf("#")));
    expect(ev.sorteos.map((s) => s.sinSello === true)).toEqual([false, true]);
  });

  it("preparar el evento (sin enlace corto): mensaje y foto con la marca", async () => {
    for (const lang of ["es", "en"] as const) {
      const l = await prepararEvento("Meetup", sorteos, lang, { corto: false, base: BASE });
      expect(l.mensaje).toMatch(MARCA[lang]);
      expect(l.mensaje).not.toMatch(/verific|verif/i);
      expect(l.foto.filas[1]?.etiqueta).toMatch(/^(Sin guardar|Not saved)$/);
      // Con alguno sellado el QR sirve para ver el evento. Sin ninguno, la foto va sin QR.
      expect(l.conQr).toBe(true);
      expect((await prepararEvento("Meetup", [sinSello], lang, { corto: false, base: BASE })).conQr).toBe(false);
    }
  }, 30_000);
});
