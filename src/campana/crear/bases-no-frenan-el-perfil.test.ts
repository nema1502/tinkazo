import { describe, expect, it } from "vitest";
import { basesDicenQueNoSeGuarda } from "../../../workers/sala/src/perfiles";
import { TEXTOS_CREAR_CAMPANA } from "../textos-crear";
import { basesAutomaticas, type DatosDeLasBases } from "./bases";

/**
 * Las bases que se escriben solas en una campaña de personas no frenan el guardado del perfil: ninguna de sus frases, en los dos
 * idiomas y con cada combinación de lo que cambia el armador, trae una palabra de borrar o de plazo ni nada que la sala lea como
 * una promesa sobre el correo. Se llaman las bases automáticas de verdad y se las pasa por la lectura de la sala, tal como quedan
 * firmadas. Las campañas de cuentas no se prueban aquí: nunca guardan un perfil.
 */
const dic = (idioma: "es" | "en", clave: string): string => TEXTOS_CREAR_CAMPANA[idioma][clave] ?? "";

const BASE: DatosDeLasBases = {
  marca: "Alcancía Andina",
  ganan: 3,
  monto: 40,
  sorteoMs: Date.UTC(2026, 10, 21, 22, 30),
  zona: "America/La_Paz",
  conRedes: true,
  costo: { es: null, en: null },
};

/** Las horas que cambian el texto: de madrugada, de mañana, de mediodía, de tarde y de noche, en dos zonas. */
const HORAS: [number, string][] = [
  [Date.UTC(2026, 10, 21, 4, 5), "America/La_Paz"],
  [Date.UTC(2026, 10, 21, 13, 0), "America/La_Paz"],
  [Date.UTC(2026, 10, 21, 16, 0), "America/La_Paz"],
  [Date.UTC(2026, 10, 21, 22, 30), "America/La_Paz"],
  [Date.UTC(2026, 10, 22, 3, 59), "America/La_Paz"],
  [Date.UTC(2026, 10, 21, 22, 30), "America/Mexico_City"],
];
const MODOS: [string, Partial<DatosDeLasBases>][] = [
  ["de personas con premio en mano", { premioEnMano: "Auriculares" }],
  ["de personas con premio en mano de varias palabras", { premioEnMano: "Una cena para dos en el centro" }],
  ["de personas con dólares", { personas: true }],
];
const AFOROS: (number | undefined)[] = [undefined, 2, 150, 300];

describe("las bases automáticas de una campaña de personas no frenan el perfil", () => {
  const combinaciones: [string, DatosDeLasBases][] = [];
  for (const [modo, cambio] of MODOS) {
    for (const ganan of [1, 3]) {
      for (const conRedes of [true, false]) {
        for (const aforo of AFOROS) {
          for (const [sorteoMs, zona] of HORAS) {
            combinaciones.push([
              `${modo}, ${ganan} premios, ${conRedes ? "con" : "sin"} redes, aforo ${aforo ?? "ninguno"}, ${new Date(sorteoMs).toISOString()} en ${zona}`,
              { ...BASE, ...cambio, ganan, conRedes, zona, sorteoMs, ...(aforo === undefined ? {} : { aforo }) },
            ]);
          }
        }
      }
    }
  }

  it("son todas las combinaciones que arma el panel", () => {
    expect(combinaciones).toHaveLength(MODOS.length * 2 * 2 * AFOROS.length * HORAS.length);
  });

  it("ninguna frena, con los dos idiomas juntos y cada uno por separado", () => {
    for (const [nombre, datos] of combinaciones) {
      const bases = basesAutomaticas(datos, dic);
      // Cada renglón por separado dice cuál es la frase que frena si alguna lo hace.
      for (const idioma of ["es", "en"] as const) {
        for (const renglon of bases[idioma].split("\n")) {
          expect(basesDicenQueNoSeGuarda(JSON.stringify({ identidad: "persona", bases: { [idioma]: renglon } })), `${nombre}: ${renglon}`).toBe(false);
        }
        expect(basesDicenQueNoSeGuarda(JSON.stringify({ identidad: "persona", bases: { [idioma]: bases[idioma] } })), `${nombre}: ${idioma}`).toBe(false);
      }
      expect(basesDicenQueNoSeGuarda(JSON.stringify({ identidad: "persona", bases })), nombre).toBe(false);
    }
  });

  it("el renglón del tamaño no trae ninguna palabra de plazo", () => {
    for (const aforo of [2, 150, 300]) {
      const es = basesAutomaticas({ ...BASE, personas: true, aforo }, dic).es.split("\n")[2];
      expect(es).toBe(`El máximo es de ${aforo} personas. Con la lista completa no entra nadie más.`);
    }
  });
});
