import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { asTheSiteReads, readList } from "../../packages/mcp/src/lists";
import { rearmar } from "./rebuild";

/**
 * Lo que ya se selló se sigue pudiendo rearmar, y lo que el paquete para asistentes aceptaba se sigue aceptando (#593). La referencia salió de
 * correr la versión publicada antes de este cambio con cada lista, pegada y subida, con cada respuesta que ofrecía la pantalla: con sí y con no
 * a la coma, con cada atajo de la ventana, con las mayúsculas arregladas o no y con los repetidos numerados o no.
 *
 * Si una de `sellan` no se encuentra, quien organizó ese sorteo pierde su comprobante: se arregla `rebuild.ts`, nunca la referencia.
 */
interface Caso {
  texto: string;
  /** Cuántos nombres tenía cada lista que se podía sellar, y su huella. */
  sellan: string[];
  /** A quiénes leía el paquete para asistentes, y si dejaba la lista preparada para el sitio. */
  paquete?: { personas: string[]; sePrepara: boolean };
}
// La ventana de importar dibuja caras con un módulo que lee la dirección de la página, y acá no hay página.
vi.mock("../state", () => ({ avatar: () => "" }));

const casos = JSON.parse(readFileSync(join(process.cwd(), "src/ui/__referencia__/lo-que-hacia-main.json"), "utf8")) as Caso[];
const EN_CADA_UNA = 20;
const desde = Array.from({ length: Math.ceil(casos.length / EN_CADA_UNA) }, (_, i) => [i * EN_CADA_UNA + 1]);
const algunos = (d: number): Caso[] => casos.slice(d - 1, d - 1 + EN_CADA_UNA);

describe("lo que se selló antes se sigue rearmando", () => {
  it("la referencia trae de todo", () => {
    expect(casos.length).toBeGreaterThan(300);
    expect(casos.flatMap((c) => c.sellan).length).toBeGreaterThan(400);
  });
  it.each(desde)("desde la lista %i", async (d) => {
    for (const { texto, sellan } of algunos(d)) {
      for (const una of sellan) {
        const [cuantos = "", listHash = ""] = una.split(" ");
        const r = await rearmar({ id: "7", organizer: "GBZ3H2GDQV73TUPY4DFGQYPUXWUUPVJHP77VXSRF6N5P66DWPDR35KWW", listHash, count: Number(cuantos), numWinners: 1, round: 32_430_533, sealedAt: 1_789_957_797, prize: "Un libro", fromChain: true }, texto, "https://tinkazo.app");
        expect(r.ok, `${una} de ${JSON.stringify(texto)}`).toBe(true);
      }
    }
  });
});

describe("lo que el paquete para asistentes aceptaba", () => {
  let carpeta = "";
  beforeAll(() => void (carpeta = mkdtempSync(join(tmpdir(), "listas-"))));
  afterAll(() => rmSync(carpeta, { recursive: true, force: true }));
  /** Una hora adelante ya no pierde sus dos primeras cifras, y el encabezado de una columna de alumnos ya no es una persona. Lo demás, igual. */
  const cambioABien = (texto: string): boolean => /^\s*\[?\d{1,2}:\d{2}/m.test(texto) || /^(?:Alumno|Estudiante|Student|Persona|Nome completo)\n/.test(texto);
  it.each(desde)("desde la lista %i", async (d) => {
    for (const { texto, paquete } of algunos(d)) {
      if (!paquete) continue;
      writeFileSync(join(carpeta, "lista.csv"), texto);
      const personas = (await readList(carpeta, "lista.csv")).people.map((p) => p.name), que = JSON.stringify(texto);
      if (!cambioABien(texto)) expect(personas, que).toEqual(paquete.personas);
      if (paquete.sePrepara) expect(asTheSiteReads(`${personas.join("\n")}\n`), que).toEqual(personas);
    }
  });
});
