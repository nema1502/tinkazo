import { FRASE, OFICIAL, Noche, T0, WASM } from "../recibo-v3/ayuda-de-pruebas";
import type { Recibo, TransaccionDelRecibo } from "../recibo-v3/recibo";
import { decirEn } from "../i18n-v3/verificar";
import type { AvisoV3 } from "../stellar/v3/avisos";
import type { AvisosVistos, Fuentes } from "./juntar";

/** Una noche de mentira y de dónde la lee la página. No viaja en el sitio. Los nombres son inventados. */

export const LISTA = ["Ana Quispe", "Beto Salas", "Nora Rojas", "Lía Condori", "Iván Choque", "Rosa Flores", "Hugo Mamani", "Elsa Vargas", "Raúl Torrez", "Inés Cruz"];

/** Tres sorteos: un parlante, una taza y una polera con gente que llega, y una bici. Con una ausencia. Sin cerrar. */
export const nocheAbierta = (): Noche =>
  new Noche()
    .empezar(LISTA, { etiquetas: ["1. Parlante"], suplentes: 1 })
    .seguir({ etiquetas: ["2. Taza", "3. Polera"], suplentes: 2, llegan: ["Zoe Aguilar", "Omar Peña"] })
    .seguir({ etiquetas: ["4. Bici"], suplentes: 1, absent: [1], llegan: ["Sara Villca"] });
export const noche = (): Noche => nocheAbierta().terminar([0]);

/** Las firmas de cada número, aunque el recibo no las traiga: las publica drand. */
export function firmasDe(n: Noche): Map<number, string> {
  return new Map(n.tandas.flatMap((t, i) => (t.firma === null ? [] : [[Number(n.red.batches[i]?.round), t.firma] as const])));
}

/** Lo que contestan los nodos por unos avisos. `recortado`: ya no guardan desde donde se pidió. */
export const vistos = (avisos: readonly AvisoV3[], recortado = false): AvisosVistos => ({ avisos, recortado });

export type Pedidos = Record<keyof Fuentes, number>;

/** La red contesta lo que pasó en esa noche. Con `cambios` se corta o se cambia una parte. `pedidos` cuenta a quién se le preguntó. */
export function fuentesDe(n: Noche, cambios: Partial<Fuentes> = {}, ajenos: readonly AvisoV3[] = []): { fuentes: Fuentes; pedidos: Pedidos } {
  const pedidos = { oficial: 0, transacciones: 0, codigo: 0, estado: 0, avisos: 0, cierre: 0, firma: 0, firmaVale: 0, ahora: 0, deEjemplo: 0 } satisfies Pedidos;
  const firmas = firmasDe(n);
  const enteras: Fuentes = {
    oficial: (red) => (red === OFICIAL.red ? { ...OFICIAL, frase: FRASE } : null),
    transacciones: async (_red, hashes) => new Map([...n.historial].filter(([h]) => hashes.includes(h))),
    codigo: async () => WASM,
    estado: async (_red, numero) => (numero === n.numero ? n.estado() : null),
    avisos: async (_red, { numero, huella }, { desde = 0, hasta = Infinity }) =>
      vistos([...n.avisos, ...ajenos].filter((a) => a.bloque >= desde && a.bloque <= hasta && (a.id === numero || a.name === "opened" || (a.name === "sealed" && a.commitment === huella)))),
    cierre: async () => null,
    firma: async (ronda) => firmas.get(ronda) ?? null,
    firmaVale: async (ronda, firma) => n.firmasBuenas.has(`${ronda} ${firma}`),
    ahora: () => T0 * 2n,
    deEjemplo: () => new Set<string>(),
    ...cambios,
  };
  const contadas = Object.fromEntries(
    Object.entries(enteras).map(([que, hacer]) => [que, (...con: never[]) => ((pedidos[que as keyof Fuentes] += 1), (hacer as (...x: never[]) => unknown)(...con))]),
  ) as unknown as Fuentes;
  return { fuentes: contadas, pedidos };
}

const pelada = ({ hash }: TransaccionDelRecibo): TransaccionDelRecibo => ({ hash });
/** El recibo de un enlace largo que lleva solo los hashes. */
export const soloHashes = (r: Recibo): Recibo => ({
  ...r,
  apertura: pelada(r.apertura),
  tandas: r.tandas.map((t) => ({ ...t, sello: t.sello && pelada(t.sello) })),
  cierre: r.cierre && pelada(r.cierre),
});

export const es = decirEn("es");
export const hora = (s: bigint): string => `h${s}`;
