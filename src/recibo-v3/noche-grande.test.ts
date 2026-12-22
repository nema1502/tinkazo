import { describe, expect, it } from "vitest";
import { sha256 } from "@noble/hashes/sha2.js";
import { encodeFragment } from "../protocol/proof";
import ensayo from "../stellar/v3/fixtures/ensayo.json";
import { Noche } from "./ayuda-de-pruebas";
import { escribirRecibo, type Recibo } from "./recibo";
import { revisarRecibo } from "./revisar";

/** Una noche grande: 20 tandas y 2.000 líneas. Cuánto tarda en comprobarse y cuánto pesa su enlace (docs/recibo-v3.md). */

const lista = (texto: string): string[] => texto.split(" ");
const NOMBRES = lista(
  "Ana Beto Nora Lía Iván Rosa Hugo Elsa Raúl Inés Omar Zoe Sara Juan Paz Luis Eva Noé Mía Leo Carla Diego Elena Pablo Sofía Rodrigo Valeria Miguel Camila Andrés Paola Franco Daniela Óscar Lucía Jorge María Carlos Tania Wilmer",
);
const APELLIDOS = lista(
  "Quispe Mamani Condori Flores Choque Rojas Vargas Torrez Cruz Salas Gutiérrez Aguilar Peña Arce Suárez Villca Mendoza Ibáñez Limachi Rocha Ortiz Pérez López Soliz Justiniano Roca Céspedes Montaño Zeballos Copa Ticona Apaza Huanca Colque Poma Nina Yujra Calle Alarcón Paredes",
);
const alAzar = (semilla: string): Uint8Array => sha256(new TextEncoder().encode(semilla));
const de = <T>(cosas: readonly T[], byte: number | undefined): T => cosas[(byte ?? 0) % cosas.length] as T;

/** Nombres con dos apellidos, repartidos al azar: así pesan lo que pesa una lista de verdad, que se comprime poco. */
function personas(cuantas: number): string[] {
  const todas = new Set<string>();
  for (let i = 0; todas.size < cuantas; i++) {
    const b = alAzar(`persona ${i}`);
    todas.add(`${de(NOMBRES, b[0])} ${de(APELLIDOS, b[1])} ${de(APELLIDOS, b[2])}`);
  }
  return [...todas];
}

/** Dos premios y seis suplentes por tanda, y sesenta personas con diez participaciones: es lo que más cuesta revisar. */
function nocheGrande(): Noche {
  const conVarias = personas(1_460).slice(1_400);
  const todas = [...personas(1_460).slice(0, 1_400), ...conVarias.flatMap((p) => Array.from({ length: 10 }, (_, k) => `${p} (${k + 1}/10)`))];
  const inicial = 1_905;
  const n = new Noche().empezar(todas.slice(0, inicial), { etiquetas: ["1. Taza", "2. Polera"], suplentes: 6 });
  const afuera = new Set<number>();
  const grupo = (l: number): string => (n.lista[l] ?? "").split(" (")[0] ?? "";
  for (let t = 2; t <= 20; t++) {
    const salieron = (n.red.batches[t - 2]?.selected ?? []).slice(0, 2);
    salieron.forEach((l) => afuera.add(l));
    // Quien ganó con una de sus líneas sale con todas.
    const retire = n.lista.flatMap((l, i) => (l.endsWith("/10)") && !afuera.has(i) && salieron.some((s) => grupo(s) === grupo(i)) ? [i] : []));
    retire.forEach((l) => afuera.add(l));
    n.seguir({ etiquetas: [`${2 * t - 1}. Taza`, `${2 * t}. Polera`], suplentes: 6, llegan: todas.slice(inicial + 5 * (t - 2), inicial + 5 * (t - 1)), retire });
  }
  return n.terminar();
}

/**
 * El mismo recibo con sobres del peso de los de verdad. Los de la red de mentira no llevan los recursos ni lo que la red pide
 * declarar: acá va un sello del ensayo en la red de prueba, con sus huellas y su firma cambiadas en cada tanda.
 */
function conSobresDeVerdad(r: Recibo): Recibo {
  const sello = ensayo.transacciones[3]?.envelopeXdr ?? "";
  const cambiar = (i: number): string => {
    const bytes = Uint8Array.from(atob(sello), (c) => c.charCodeAt(0));
    const nuevos = [1, 2, 3, 4, 5, 6, 7, 8].flatMap((k) => [...alAzar(`sobre ${i} ${k}`)]);
    // La firma de la transacción va al final. Las huellas, la firma de la ronda y las cuentas, adentro.
    bytes.set(nuevos.slice(0, 64), bytes.length - 64);
    bytes.set(nuevos.slice(64, 256), 500);
    return btoa(String.fromCharCode(...bytes));
  };
  const tandas = r.tandas.map((t, i) => (t.sello === null ? t : { ...t, sello: { ...t.sello, sobre: cambiar(i) } }));
  return { ...r, apertura: { ...r.apertura, sobre: ensayo.transacciones[0]?.envelopeXdr }, tandas } as Recibo;
}

/** Las letras del enlace, con los sobres y los resultados, y sin ellos. */
async function letras(n: Noche): Promise<{ conTodo: number; sinSobres: number }> {
  const recibo = conSobresDeVerdad(n.recibo());
  const medir = async (sinSobres: boolean): Promise<number> => (await encodeFragment(escribirRecibo(recibo, { sinSobres }))).length;
  return { conTodo: await medir(false), sinSobres: await medir(true) };
}

describe("un evento común, de 4 tandas y 47 personas", () => {
  it("el enlace pesa lo que dice docs/recibo-v3.md", async () => {
    const todas = personas(47);
    const n = new Noche()
      .empezar(todas.slice(0, 43), { etiquetas: ["1. Parlante"], suplentes: 1 })
      .seguir({ etiquetas: ["2. Taza", "3. Polera", "4. Gorra", "5. Libro", "6. Sticker", "7. Sticker"], suplentes: 2, llegan: todas.slice(43, 45) })
      .seguir({ etiquetas: ["8. Bici"], llegan: todas.slice(45) })
      .seguir({ etiquetas: ["8. Bici"], absent: [0] })
      .terminar();
    expect(revisarRecibo(n.recibo(), n.testigos())).toMatchObject({ color: "verde", faltas: [], problemas: [] });
    const { conTodo, sinSobres } = await letras(n);
    console.info(`enlace de 4 tandas y 47 personas: ${conTodo} letras con los sobres, ${sinSobres} sin ellos`);
    expect(sinSobres).toBeLessThan(3_000);
    expect(conTodo).toBeLessThan(15_000);
  });
});

describe("una noche de 20 tandas y 2.000 líneas", () => {
  const n = nocheGrande();

  it("se comprueba en menos de un segundo, con las firmas ya miradas", () => {
    expect(n.lista).toHaveLength(2_000);
    const recibo = n.recibo();
    const testigos = n.testigos({ avisos: n.avisos, estado: n.estado() });
    const tiempos = [1, 2, 3].map(() => {
      const antes = performance.now();
      const r = revisarRecibo(recibo, testigos);
      const tardo = performance.now() - antes;
      expect(r.tandas).toHaveLength(20);
      expect(r).toMatchObject({ color: "verde", faltas: [], problemas: [] });
      return tardo;
    });
    console.info(`revisar 20 tandas y 2.000 líneas: ${tiempos.map((t) => t.toFixed(0)).join(", ")} ms`);
    // La mejor de tres: una máquina compartida puede trabarse en una.
    expect(Math.min(...tiempos)).toBeLessThan(1_000);
  });

  it("el enlace pesa lo que dice docs/recibo-v3.md", async () => {
    const { conTodo, sinSobres } = await letras(n);
    console.info(`enlace de 20 tandas y 2.000 líneas: ${conTodo} letras con los sobres, ${sinSobres} sin ellos`);
    expect(sinSobres).toBeLessThan(20_000);
    expect(conTodo).toBeLessThan(40_000);
  });
});
