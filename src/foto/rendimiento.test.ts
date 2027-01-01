import { describe, expect, it } from "vitest";
import "../i18n";
import { fotoDeSorteo } from "../ui/compartir";
import { DOCE_PREMIOS as PREMIOS } from "./casos-de-prueba";
import { medidorDePrueba } from "./letra-de-prueba";
import type { Medidor, Pieza } from "./medir";
import { type Foto, PISO_DEL_NOMBRE, planCuadrada, planVertical } from "./resultado";

/**
 * Lo que cuesta armar una foto. Se arma en la página, mientras la pantalla de compartir espera: con varias personas y un premio
 * largo para cada una, la cuenta de dónde se corta cada premio no puede repetirse por cada tamaño de letra que se prueba. Se cuenta
 * cuántas veces se mide un texto, que es lo que cuesta en el navegador, y no el tiempo, que depende de la máquina.
 */

const FECHA = Date.UTC(2026, 11, 16, 16) / 1000;
const lugares = (premios: readonly string[]): string => premios.map((p, i) => `${i + 1}.${i === 0 ? "er" : "º"} premio: ${p}`).join(", ");
const SEIS = ["Gabriela Flores", "Beto Mamani", "María José Gutiérrez", "Juan Carlos Condori", "Ana Quispe", "Hugo Condori"];

function contado(): { medir: Medidor; veces: () => number } {
  const medir = medidorDePrueba();
  let n = 0;
  return {
    medir: (t, l) => {
      n++;
      return medir(t, l);
    },
    veces: () => n,
  };
}

const foto = (ganadores: readonly string[], premio: string, personas?: number): Foto =>
  fotoDeSorteo("es", { enlace: "", ganadores, total: 90, ...(personas ? { personas } : {}), premio, fecha: FECHA, numero: "278", red: "mainnet" }) as Foto;

type Texto = Extract<Pieza, { tipo: "texto" }>;
const textos = (piezas: readonly Pieza[]): Texto[] => piezas.filter((x): x is Texto => x.tipo === "texto");

describe("armar la foto no traba la página", () => {
  it("seis personas con un premio de 60 letras cada una: las tres fotos con pocas medidas", () => {
    const { medir, veces } = contado();
    const f = foto(SEIS, lugares(PREMIOS.slice(0, 6)));
    planCuadrada(medir, f, true);
    planCuadrada(medir, f, false);
    planVertical(medir, f);
    expect(veces()).toBeLessThan(60_000);
  });

  it.each([1, 3, 6, 12])("con el logo de una marca y %i que ganan, buscarle lugar a su pancarta no multiplica la cuenta", (n) => {
    const nombres = [...SEIS, "Nora Vaca", "Dani Luna", "Rosa Paz", "Tito Arce", "Eva Nina", "Carla Soto"].slice(0, n);
    for (const premio of [n === 1 ? PREMIOS[0]! : lugares(PREMIOS.slice(0, n)), "Un vale de 500 Bs"]) {
      const f: Foto = { ...foto(nombres, premio), logo: 2.5 };
      for (const plan of [(m: Medidor, x: Foto) => planCuadrada(m, x, true), planVertical]) for (const enSuLugar of [1, 0.42]) {
        const sin = contado(), con = contado();
        plan(sin.medir, f);
        plan(con.medir, { ...f, tela: { ancho: 2.9, logo: 0.5, enSuLugar } });
        expect(con.veces(), `${premio.slice(0, 20)}, sin ella ${sin.veces()}`).toBeLessThan(Math.max(6_000, 5 * sin.veces()));
        expect(con.veces()).toBeLessThan(45_000);
      }
    }
  });
});

describe("una persona con muchos premios", () => {
  it("doce premios de 60 letras: el nombre sigue grande y el premio no lo pisa", () => {
    const f = foto(Array.from({ length: 12 }, () => "Ana Quispe"), lugares(PREMIOS), 60);
    for (const p of [planCuadrada(medidorDePrueba(), f, true), planVertical(medidorDePrueba(), f)]) {
      const ts = textos(p.piezas);
      const nombres = ts.filter((t) => t.que === "nombre");
      expect(nombres.map((t) => t.texto).join(" ")).toBe("Ana Quispe");
      for (const t of nombres) expect(t.tam).toBeGreaterThanOrEqual(PISO_DEL_NOMBRE);
      // Lo de abajo del nombre empieza debajo de él.
      const piso = Math.max(...nombres.map((t) => t.y));
      for (const t of ts.filter((x) => x.que === "premio")) expect(t.y - t.tam * 0.72, t.texto).toBeGreaterThan(piso);
    }
  });
});
