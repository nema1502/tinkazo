// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { datosDeLaEspera, datosDelEnlace, enlaceEspectador, versionDelEnlace, type DatosEspectador } from "./espectador-enlace";

/**
 * Un celular con la página de antes guardada y la sala con la de hoy (issue #641). Con premios distintos la sala los
 * muestra del último lugar al primero (issue #630), y la página de antes los mostraría del primero al último: el premio
 * mayor antes que la sala. Esa página solo abre los enlaces de la versión 1, así que el enlace de un sorteo que va del
 * último al primero viaja con otra versión: la página de antes no lo abre y la de hoy sí. Los demás enlaces siguen igual,
 * y la página de antes los abre como siempre.
 */

const NOMBRES = ["Ana", "Beto", "Cami", "Dani", "Eva", "Fito"];
/** El contrato oficial de Prueba (`stellar/deployments.json`). */
const CONTRATO_PRUEBA = "CDNWNY26VWXM7ISXJD2OFWDUAPIOAJTR5TMAXFFHWWUHZWGCEWDKYV3A";
const TRES = "1.er premio: Bici, 2.º premio: Parlante, 3.er premio: Polera";
const IGUALES = "1.er premio: Polera, 2.º premio: Polera, 3.er premio: Polera";
const ORIGEN = "https://tinkazo.app";

const sello = (prize: string) => ({ names: [...NOMBRES], listHash: "ab", ts: 1, at: "", prize, round: 10, raffleId: 7n });
const base = { juego: "race" as const, ritmo: "normal" as const, red: "testnet" as const, contrato: CONTRATO_PRUEBA, premios: 3 };

/** Lo que viaja en el fragmento del enlace, tal cual. */
function fragmento(enlace: string): Record<string, unknown> {
  const datos = /^#espectador=([A-Za-z0-9_-]+)$/.exec(new URL(enlace).hash)?.[1] ?? "";
  const bin = atob(datos.replace(/-/g, "+").replace(/_/g, "/"));
  return JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)))) as Record<string, unknown>;
}

/** La página de antes abría un enlace del espectador solo si era de la versión 1. */
const loAbreLaPaginaDeAntes = (enlace: string): boolean => fragmento(enlace).v === 1;

/** El enlace de la espera de una sala de hoy con este premio sellado. */
function enlaceDeLaEspera(prize: string, extra: Partial<DatosEspectador> = {}, unShow = false): string {
  const datos = datosDeLaEspera(sello(prize), { ...base, unShow });
  expect(datos).not.toBeNull();
  return enlaceEspectador({ ...(datos as DatosEspectador), ...extra }, ORIGEN);
}

describe("el enlace del celular con premios distintos de a uno", () => {
  it("la página de antes no lo abre, y la de hoy sí, con sus lugares y su premio", () => {
    const enlace = enlaceDeLaEspera(TRES);
    expect(loAbreLaPaginaDeAntes(enlace)).toBe(false);
    expect(datosDelEnlace(new URL(enlace).hash)).toMatchObject({ w: 3, l: 1, z: TRES });
  });

  it("tampoco el que la sala reescribe con los lugares que ya mostró", () => {
    const enlace = enlaceDeLaEspera(TRES, { l: 2, f: 1 });
    expect(loAbreLaPaginaDeAntes(enlace)).toBe(false);
    expect(datosDelEnlace(new URL(enlace).hash)).toMatchObject({ l: 2, f: 1 });
  });

  // El QR que se pide desde Más con el último premio ya a la vista: no queda nada que adelantar.
  it("con todos los lugares ya mostrados, la página de antes sí lo abre", () => {
    const enlace = enlaceDeLaEspera(TRES, { l: 3, f: 1 });
    expect(loAbreLaPaginaDeAntes(enlace)).toBe(true);
    expect(datosDelEnlace(new URL(enlace).hash)).toMatchObject({ l: 3, f: 1, z: TRES });
  });

  it("al reescribir uno que nació en la versión 1, sigue en la 1; uno que nació en la 2, en la 2", () => {
    const datos = datosDeLaEspera(sello(TRES), base) as DatosEspectador;
    expect(loAbreLaPaginaDeAntes(enlaceEspectador({ ...datos, l: 2, f: 1 }, ORIGEN, 1))).toBe(true);
    expect(loAbreLaPaginaDeAntes(enlaceEspectador({ ...datos, l: 2, f: 1 }, ORIGEN, 2))).toBe(false);
    expect(loAbreLaPaginaDeAntes(enlaceEspectador({ ...datos, l: 2, f: 1 }, ORIGEN))).toBe(false);
  });

  it("la versión de un enlace se lee sin abrirlo", () => {
    expect(versionDelEnlace(new URL(enlaceDeLaEspera(TRES)).hash)).toBe(2);
    expect(versionDelEnlace(new URL(enlaceDeLaEspera(IGUALES)).hash)).toBe(1);
    expect(versionDelEnlace("#espectador=roto")).toBeNull();
    expect(versionDelEnlace("")).toBeNull();
  });
});

describe("los demás enlaces siguen como siempre", () => {
  for (const [caso, prize] of [
    ["con premios iguales", IGUALES],
    ["con un solo premio para todos", "Una polera"],
    ["sin premio", ""],
  ] as const) {
    it(`${caso}, la página de antes lo abre`, () => {
      const enlace = enlaceDeLaEspera(prize);
      expect(loAbreLaPaginaDeAntes(enlace)).toBe(true);
      expect(datosDelEnlace(new URL(enlace).hash)?.l).toBe(1);
    });
  }

  it("una campaña, que muestra los premios en un solo show, también", () => {
    const enlace = enlaceDeLaEspera(TRES, {}, true);
    expect(loAbreLaPaginaDeAntes(enlace)).toBe(true);
    expect(datosDelEnlace(new URL(enlace).hash)).toMatchObject({ c: 1, z: TRES });
  });

  it("con todos los lugares ya a la vista (sin la marca de los lugares), también", () => {
    const { l: _sinMarca, ...todos } = datosDeLaEspera(sello(TRES), base) as DatosEspectador;
    const enlace = enlaceEspectador(todos, ORIGEN);
    expect(loAbreLaPaginaDeAntes(enlace)).toBe(true);
    expect(datosDelEnlace(new URL(enlace).hash)?.l).toBeUndefined();
  });

  it("una versión que nadie escribe no se abre", () => {
    const enlace = enlaceDeLaEspera(IGUALES);
    const otra = { ...fragmento(enlace), v: 3 };
    const b64 = btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(otra)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    expect(datosDelEnlace(`#espectador=${b64}`)).toBeNull();
  });
});
