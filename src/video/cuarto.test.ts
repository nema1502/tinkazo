// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import type { Clave } from "../personajes/clave";
import { hayCadenaEnElShow, params } from "../state";
import { carasDe } from "./caras";
import { loQueSeJugo } from "./se-jugo";
import { PEDIDO, type PedidoAlCuarto } from "./trato";

/** El cuarto vuelve a jugar el juego de esa noche: cada persona con la misma cara que vio la sala y que lleva en el rótulo del video. */

const h = vi.hoisted(() => ({ caras: [] as (string | null)[], seVen: [] as string[], nombres: [] as string[] }));
// El juego reparte los personajes como los de verdad: con los nombres que recibe, y con las piezas de su propia ventana.
vi.mock("../games/tres/sapo-3d", () => ({
  lanzador3D: async () => async (nombres: string[]) => {
    const { clavesDeLasLineas } = await import("../quien-es-quien");
    h.caras = [...clavesDeLasLineas(nombres)] as (Clave | null)[];
    const { elegirMuneco } = await import("../games/tres/gente/a-medida"), { CARAS } = await import("../personajes/dibujos");
    h.seVen = h.caras.map((c) => (c ? CARAS[elegirMuneco(c as Clave).cara] ?? "sin cara" : ""));
    h.nombres = nombres;
  },
}));

const ventana = globalThis as unknown as Record<string, PedidoAlCuarto | undefined>;
afterEach(async () => {
  delete ventana[PEDIDO];
  (await import("../lista-cerrada")).contarLaListaCerrada(() => null);
});

it("en el juego del segundo premio, sin quien ya ganó, cada quien sigue con su cara de la lista entera", async () => {
  // Con nombres casi iguales: ahí el personaje lo decide la lista, y con la lista corta alguien cambia.
  const base = ["Ana Quispe", "ANA QUISPE", "Aná Quispe", "ana quispe", "Nora Paz", "Nóra Paz", "Beto Rojas", "BETO ROJAS"];
  const lista = [...base, ...Array.from({ length: 52 }, (_, i) => `${["Ana", "Nora", "Beto"][i % 3]} ${["Rojas", "Choque", "Paz"][i % 3]} ${i}`)];
  const jugado = loQueSeJugo({ participantes: lista, ganaron: [{ persona: 0, premio: "Termo" }, { persona: 9, premio: "Taza" }], seJugo: { ganan: [9], afuera: [0] } });
  const suyas = carasDe(lista), esperadas = jugado.participantes.map((_, i) => suyas[jugado.persona(i)]);
  expect(carasDe(jugado.participantes)).not.toEqual(esperadas);
  ventana[PEDIDO] = { juego: "sapo", participantes: jugado.participantes, lista, ganadores: jugado.ganadores, ronda: { round: 7, signature: "", randomness: "ab" }, idioma: "es", listo: () => undefined, fallo: (e) => { throw e; } };
  await import("./cuarto");
  await vi.waitFor(() => expect(h.nombres).toHaveLength(59));
  expect(h.caras).toEqual(esperadas);
});

it("quien eligió su personaje también lo lleva en el juego del video", async () => {
  // El cuarto es otra ventana, con sus propias piezas: lo elegido se lo tiene que dar la página.
  const { enchufe, codigoDe } = await import("../vestidor/codigo"), { claveSola } = await import("../personajes/clave");
  vi.resetModules();
  const lista = ["Ana Quispe", "Nora Paz", "Beto Rojas"], personajes = enchufe(claveSola("Ana Quispe")!, "1000008");
  ventana[PEDIDO] = { juego: "sapo", participantes: lista, lista, personajes, ganadores: [0], ronda: { round: 7, signature: "", randomness: "ab" }, idioma: "es", listo: () => undefined, fallo: (e) => { throw e; } };
  await import("./cuarto");
  await vi.waitFor(() => expect(h.nombres).toEqual(lista));
  expect(h.caras.map((c) => codigoDe(c!))).toEqual(["1000008", "", ""]);
});

it("quien eligió unos lentes tiene su cara también en el video: la arma la página y el cuarto la conoce", async () => {
  vi.resetModules();
  const { enchufe, escribir, NADA } = await import("../vestidor/codigo"), { claveSola } = await import("../personajes/clave"), { CARAS } = await import("../personajes/dibujos");
  // El cuarto es otra ventana: carga sus propias copias de todo.
  vi.resetModules();
  const lista = ["Ana Quispe", "Nora Paz", "Eva Rios"];
  for (const [gesto, lentes] of [[2, 5], [8, 6], [3, 4]] as const) {
    vi.resetModules();
    h.nombres = [];
    const personajes = enchufe(claveSola("Ana Quispe")!, escribir({ ...NADA, gesto, lentes }));
    ventana[PEDIDO] = { juego: "sapo", participantes: lista, lista, personajes, caras: CARAS, ganadores: [0], ronda: { round: 7, signature: "", randomness: "ab" }, idioma: "es", listo: () => undefined, fallo: (e) => { throw e; } };
    await import("./cuarto");
    await vi.waitFor(() => expect(h.nombres).toEqual(lista));
    expect(h.seVen[0]).toMatch(/^\d* \d \d/);
    expect(h.seVen).not.toContain("sin cara");
  }
});

it("la capa de los carteles no se ve, y la ruleta lleva una flecha por premio, como en la sala", async () => {
  // Se trae acá y no arriba: el cuarto corre el pedido que encuentra al cargarse.
  const { alistar } = await import("./cuarto");
  alistar("es");
  expect(hayCadenaEnElShow()).toBe(true);
  expect(params.get("calidad")).toBe("baja");
});
