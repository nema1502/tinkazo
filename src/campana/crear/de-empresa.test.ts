/** Las horas que salen de una sola, la del sorteo, para la empresa que organiza con su cuenta de Tinkazo (#557). */
import { describe, expect, it } from "vitest";
import { HORAS_DEL_COMIENZO, TEXTOS_DE_EMPRESA, horasDelSorteo, proximasHoras, proximoViernes, salenDelSorteo } from "./de-empresa";
import { formularioInicial } from "./estado";
import { instantesDe, instanteDe, revisarHoras } from "./horas";
import { direccionesDeModo, pedidoDeModo } from "./modo";

const LA_PAZ = "America/La_Paz";
const a = (fecha: string, hora: string, zona = LA_PAZ): number => instanteDe(fecha, hora, zona) as number;
const JUEVES = "2027-01-07";
const VIERNES = "2027-01-08";

describe("las tres horas salen de la del sorteo", () => {
  it("se anotan desde 3 horas antes y se cierra 5 minutos antes", () => {
    expect(horasDelSorteo(VIERNES, "20:00", a(JUEVES, "10:00"), LA_PAZ)).toEqual({ fecha: VIERNES, abre: "17:00", cierra: "19:55", sorteo: "20:00" });
  });

  it("hoy a las 18:50, para las 19:30: desde las 18:55 hasta las 19:25, y la hora elegida no se mueve", () => {
    expect(horasDelSorteo(JUEVES, "19:30", a(JUEVES, "18:50"), LA_PAZ)).toEqual({ fecha: JUEVES, abre: "18:55", cierra: "19:25", sorteo: "19:30" });
  });

  it("hoy a las 18:50, para las 19:00: no alcanza, y ofrece 19:30, 20:00 y 20:30", () => {
    const ahora = a(JUEVES, "18:50");
    expect(horasDelSorteo(JUEVES, "19:00", ahora, LA_PAZ)).toBeNull();
    expect(proximasHoras(ahora, LA_PAZ)).toEqual(["19:30", "20:00", "20:30"]);
  });

  it("un sorteo de madrugada es el final de esa noche", () => {
    const h = horasDelSorteo(VIERNES, "01:00", a(JUEVES, "10:00"), LA_PAZ);
    expect(h).toEqual({ fecha: VIERNES, abre: "22:00", cierra: "00:55", sorteo: "01:00" });
    expect(instantesDe({ ...(h as NonNullable<typeof h>), zona: LA_PAZ })?.sorteoMs).toBe(a("2027-01-09", "01:00"));
  });

  it("toda hora que se propone sirve para abrir: a las 22:50, a las 23:58, de madrugada, mañana, el viernes y en Madrid", () => {
    for (const zona of [LA_PAZ, "Europe/Madrid", "Asia/Tokyo"])
      for (const hora of ["00:10", "02:00", "09:03", "18:50", "22:50", "23:30", "23:58"]) {
        const ahora = a(JUEVES, hora, zona);
        for (const sorteo of proximasHoras(ahora, zona)) {
          const h = horasDelSorteo(JUEVES, sorteo, ahora, zona);
          expect(h, `${zona} ${hora} ${sorteo}`).not.toBeNull();
          if (h) expect(revisarHoras({ ...h, zona }, ahora), `${zona} ${hora} ${sorteo} ${JSON.stringify(h)}`).toBeNull();
        }
        for (const fecha of [VIERNES, proximoViernes(JUEVES), "2027-03-28"])
          for (const sorteo of ["05:00", "12:00", "20:00", "23:55", "00:00", "01:00", "04:55"]) {
            const h = horasDelSorteo(fecha, sorteo, ahora, zona);
            if (h) expect(revisarHoras({ ...h, zona }, ahora), `${zona} ${hora} ${fecha} ${sorteo} ${JSON.stringify(h)}`).toBeNull();
            else expect(fecha).toBe(VIERNES);
          }
      }
  });

  it("el viernes es el próximo, y en viernes el de la semana que viene", () => {
    expect(proximoViernes("2027-01-04")).toBe(VIERNES);
    expect(proximoViernes(JUEVES)).toBe(VIERNES);
    expect(proximoViernes(VIERNES)).toBe("2027-01-15");
    expect(proximoViernes("2027-01-09")).toBe("2027-01-15");
  });

  it("unas horas puestas a mano se reconocen, y se muestran las tres", () => {
    const f = { ...formularioInicial(LA_PAZ, "k3f9"), ...HORAS_DEL_COMIENZO };
    expect(salenDelSorteo(f)).toBe(true);
    expect(salenDelSorteo({ ...f, cierra: "19:30" })).toBe(false);
    expect(salenDelSorteo(formularioInicial(LA_PAZ, "k3f9"))).toBe(false);
  });
});

describe("con qué empieza", () => {
  const con = (identidad: string | null, empresa?: boolean): string => pedidoDeModo({ sinBilletera: true, conGoogle: true, identidad, ...(empresa === undefined ? {} : { empresa }) }).nueva;
  it("con la bandera, en premio en mano, y los dólares a un toque", () => {
    expect([con(null, true), con("persona", true), con("dolares", true)]).toEqual(["personas-en-mano", "personas-en-mano", "personas-dolares"]);
    const d = direccionesDeModo("?lang=en&piloto=empresa", true);
    expect(new URL(d.aDolares, "https://tinkazo.app").searchParams.get("identidad")).toBe("dolares");
    expect(new URL(d.aEnMano, "https://tinkazo.app").searchParams.get("identidad")).toBeNull();
  });
  it("sin la bandera, igual que antes", () => {
    for (const empresa of [undefined, false]) expect([con(null, empresa), con("persona", empresa), con("dolares", empresa)]).toEqual(["personas-dolares", "personas-en-mano", "personas-dolares"]);
    expect(new URL(direccionesDeModo("").aEnMano, "https://tinkazo.app").searchParams.get("identidad")).toBe("persona");
  });
});

it("los dos idiomas dicen lo mismo, y el inglés sin acentos", () => {
  expect(Object.keys(TEXTOS_DE_EMPRESA.en)).toEqual(Object.keys(TEXTOS_DE_EMPRESA.es));
  for (const frase of Object.values(TEXTOS_DE_EMPRESA.en)) expect(frase).toMatch(/^[\x20-\x7e]+$/u);
});
