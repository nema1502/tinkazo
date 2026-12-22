import { describe, expect, it } from "vitest";
import { Noche } from "./ayuda-de-pruebas";
import { escribirRecibo, leerRecibo } from "./recibo";
import { revisarRecibo } from "./revisar";

/**
 * Los recibos falsos de `revisar.test.ts` son los que alguien pensó. Acá se cambian al azar, con una semilla: se borra, se repite, se
 * mueve o se cambia algo en cualquier lugar, una o varias veces. Ninguno rompe la revisión, y ninguno llega a verde contando otra cosa.
 */

type Json = null | boolean | number | string | Json[] | { [campo: string]: Json };

/** Un azar que da siempre lo mismo con la misma semilla. */
function azar(semilla: number): (tope: number) => number {
  let x = semilla >>> 0;
  return (tope) => {
    x = (Math.imul(x, 1_664_525) + 1_013_904_223) >>> 0;
    return Math.floor((x / 2 ** 32) * tope);
  };
}

/** Cada lugar del recibo que se puede cambiar: el objeto o la lista que lo tiene, y su campo. */
function lugares(x: Json): [{ [campo: string]: Json }, string][] {
  if (typeof x !== "object" || x === null) return [];
  const caja = x as { [campo: string]: Json };
  return Object.keys(caja).flatMap((campo) => [[caja, campo] as [typeof caja, string], ...lugares(caja[campo] as Json)]);
}

function cambiar(recibo: Json, tirar: (tope: number) => number): void {
  const todos = lugares(recibo);
  const [caja, campo] = todos[tirar(todos.length)] ?? [{}, ""];
  const [otra, otroCampo] = todos[tirar(todos.length)] ?? [{}, ""];
  const valor = caja[campo] as Json;
  const i = Number(campo);
  const que = tirar(5);
  if (que === 0) {
    if (Array.isArray(caja)) caja.splice(i, 1);
    else delete caja[campo];
  } else if (que === 1 && Array.isArray(caja)) caja.splice(i, 0, structuredClone(valor));
  else if (que === 2 && Array.isArray(caja)) caja.push(...caja.splice(i, 1));
  else if (que === 3 && typeof valor === "string" && valor !== "") {
    const donde = tirar(valor.length);
    caja[campo] = valor.slice(0, donde) + "0a1Z "[tirar(5)] + valor.slice(donde + 1);
  } else if (typeof valor === "number") caja[campo] = valor + tirar(5) - 2;
  else caja[campo] = structuredClone(otra[otroCampo] as Json);
}

describe("un recibo cambiado al azar", () => {
  const noche = new Noche()
    .empezar(["Ana Quispe", "Beto Salas", "Nora Rojas", "Lía Condori", "Iván Choque", "Rosa Flores"], { etiquetas: ["1. Parlante"], suplentes: 1 })
    .seguir({ etiquetas: ["2. Taza"], suplentes: 1, llegan: ["Zoe Aguilar", "Omar Peña"], absent: [0] })
    .seguir({ etiquetas: ["3. Bici"], llegan: ["Sara Villca"] }, { ms: 640n })
    .terminar([0]);
  const bueno = JSON.stringify(escribirRecibo(noche.recibo()));
  // Con todo lo que la red puede decir, y sin nadie a quien preguntarle más que el historial.
  const miradas = [noche.testigos({ avisos: noche.avisos, estado: noche.estado() }), noche.testigos()];

  it("no rompe nada, y si da verde cuenta lo mismo que el bueno", () => {
    const espera = revisarRecibo(noche.recibo(), noche.testigos());
    expect(espera).toMatchObject({ color: "verde", problemas: [], faltas: [] });
    const cuenta = { verde: 0, amarillo: 0, rojo: 0, "no se lee": 0 };
    for (let semilla = 1; semilla <= 600; semilla++) {
      const tirar = azar(semilla);
      const cambiado = JSON.parse(bueno) as Json;
      for (let veces = 1 + tirar(3); veces > 0; veces--) cambiar(cambiado, tirar);
      const leido = leerRecibo(cambiado);
      if (!leido.ok) {
        cuenta["no se lee"] += 1;
        continue;
      }
      for (const testigos of miradas) {
        const r = revisarRecibo(leido.recibo, testigos);
        cuenta[r.color] += 1;
        if (r.color !== "verde") continue;
        expect([semilla, r.tandas]).toEqual([semilla, espera.tandas]);
        expect(leido.recibo.lista).toEqual(noche.lista);
      }
    }
    console.info(`600 recibos cambiados al azar: ${JSON.stringify(cuenta)}`);
    for (const veces of Object.values(cuenta)) expect(veces).toBeGreaterThan(20);
  });
});
