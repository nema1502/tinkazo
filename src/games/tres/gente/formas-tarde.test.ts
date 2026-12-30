import { afterAll, beforeAll, expect, it } from "vitest";
import { clave, SEPARADOR, type Clave } from "../../../personajes/clave";
import { semilla } from "../../../personajes/semilla";
import { todoQuieto } from "../../../prueba-todo-quieto";
import { HECHOS, suyas, traerlas, type AMedida } from "./a-medida";
import { crearGente, moldesGuardados, type Distancia } from "./gente";

/** Las formas propias de alguien bajan aparte y pueden llegar con la sala ya armada. Va sola en su archivo: después de la primera vez ya están. */
const k = (n: string): Clave => clave(n)!, tabla = HECHOS as Record<number, AMedida>, QUIEN = "Zoila Prueba", marca = semilla(`a medida ${k(QUIEN).split(SEPARADOR)[0]}`);
beforeAll(() => { tabla[marca] = Object.values(HECHOS)[0]!; });
afterAll(() => { delete tabla[marca]; });

it("si las formas propias llegan tarde, lo que estaba listo para bajar el detalle sigue listo, y ya con las suyas", async () => {
  expect(suyas()).toBeUndefined();
  const claves = [QUIEN, "Ana", "Beto"].map(k), g = crearGente(claves, { distancia: "cerca", cambia: true }), pasar = (d: Distancia): void => { claves.forEach((_, i) => g.acercar(i, d)); g.fin(); };
  // Como hace la Piñata: lo más simple de cada quien queda armado desde el principio.
  for (const d of ["muylejos", "lejos", "cerca"] as const) pasar(d);
  const deReemplazo = g.malla.geometry.getAttribute("position");
  expect(await traerlas()).toBe(true);
  await todoQuieto();
  const puntos = g.malla.geometry.getAttribute("position"), moldes = moldesGuardados();
  // Un `toBe` fallido escribiría la geometría entera.
  expect(puntos === deReemplazo).toBe(false);
  for (const d of ["lejos", "muylejos"] as const) {
    pasar(d);
    expect(g.malla.geometry.getAttribute("position") === puntos, d).toBe(true);
    const sola = crearGente(claves, { distancia: d });
    expect(g.malla.geometry.drawRange.count, d).toBe(sola.malla.geometry.drawRange.count);
    sola.destruir();
  }
  expect(moldesGuardados()).toBe(moldes);
  g.destruir();
});
