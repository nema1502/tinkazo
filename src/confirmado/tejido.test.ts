// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from "vitest";
import type { OpcionesDeRetrato } from "../personajes/retrato";

/** Tu personaje con el prendedor puesto, en Tu cuenta: se cambia desde afuera, y se devuelve. */
const banco = vi.hoisted(() => ({ pedidos: [] as unknown[], contesta: (_: unknown): Promise<unknown> => Promise.resolve(null), enteros: [] as unknown[] }));
vi.mock("../personajes/retrato", async (traer) => ({ ...(await traer<object>()), pedirRetratos: async (quienes: unknown[], o: OpcionesDeRetrato) => {
  banco.pedidos.push([quienes, o]);
  return [await banco.contesta(o)];
} }));
vi.mock("../ui/mundo/retratos", () => ({
  copiar: () => Object.assign(document.createElement("canvas"), { className: "fig mu-retrato" }),
  ponerEntero: (_: HTMLElement, clave: unknown, o: unknown) => void banco.enteros.push([clave, o]),
}));

const lienzo = (): HTMLCanvasElement => document.createElement("canvas");
const PERSONA = '<div class="vn-escena"><div class="vn-persona" data-vn-de="ana rojas"><svg class="fig" style="filter:brightness(0)"></svg></div></div>';
let caja: HTMLElement, alDia: typeof import("./tejido").alDia;
beforeEach(async () => {
  vi.resetModules();
  Object.assign(banco, { pedidos: [], enteros: [], contesta: async () => lienzo() });
  document.body.innerHTML = `<div class="acct-body">${PERSONA}<div class="cf-caja" data-pin="puesto"></div></div>`;
  caja = document.querySelector(".cf-caja") as HTMLElement;
  ({ alDia } = await import("./tejido"));
});
const persona = (): HTMLElement => document.querySelector(".vn-persona") as HTMLElement;
const tejido = (): boolean => persona().querySelector(":scope > .cf-tejido") !== null && persona().dataset.tejido === "" && persona().children.length === 1;

it("pide su muñeco igual que el de la ventana, con el prendedor, y lo pone en el mismo lugar", async () => {
  await alDia(caja);
  expect(banco.pedidos).toEqual([[["ana rojas"], { vista: "entero", pose: "saluda", hora: 0.7, lado: 256, prendedor: true }]]);
  expect(tejido()).toBe(true);
  // Volver a pintar la tarjeta, o abrir Tu cuenta otra vez, no lo dibuja de nuevo.
  await alDia(caja);
  persona().outerHTML = '<div class="vn-persona" data-vn-de="ana rojas"><canvas class="fig"></canvas></div>';
  await alDia(caja);
  expect(tejido()).toBe(true);
  expect(banco.pedidos).toHaveLength(1);
});

it("donde no se puede no toca nada: queda la imagen de la hoja", async () => {
  banco.contesta = async () => null;
  await alDia(caja);
  expect(persona().dataset.tejido).toBeUndefined();
  expect(persona().querySelector("svg.fig")).not.toBeNull();
});

it("con el hueco no pide nada, y si borra todo su personaje vuelve a ser el de siempre", async () => {
  caja.dataset.pin = "hueco";
  await alDia(caja);
  expect(banco.pedidos).toEqual([]);
  caja.dataset.pin = "puesto";
  await alDia(caja);
  expect(tejido()).toBe(true);
  caja.dataset.pin = "hueco";
  await alDia(caja);
  expect(persona().dataset.tejido).toBeUndefined();
  expect(persona().children).toHaveLength(1);
  // Había quedado la sombra de su figura: vuelve en color, y su muñeco se pide de nuevo.
  expect(persona().querySelector<SVGElement>("svg.fig")?.style.filter).toBe("");
  expect(banco.enteros).toEqual([["ana rojas", { pose: "saluda", lado: 200 }]]);
});

it("si mientras se hacía cambió su personaje, se cerró la ventana o el prendedor ya no va, no se pone", async () => {
  const cambios: (() => void)[] = [
    () => (persona().dataset.vnDe = "ana rojas 2"),
    () => caja.parentElement?.remove(),
    () => (caja.dataset.pin = "hueco"),
    () => (caja.hidden = true),
  ];
  const cuerpo = document.body.innerHTML;
  for (const cambia of cambios) {
    vi.resetModules();
    ({ alDia } = await import("./tejido"));
    document.body.innerHTML = cuerpo;
    caja = document.querySelector(".cf-caja") as HTMLElement;
    const suya = persona();
    let llega = (_: unknown): void => undefined;
    banco.contesta = () => new Promise((listo) => (llega = listo));
    const va = alDia(caja);
    await vi.waitFor(() => expect(banco.pedidos.length).toBeGreaterThan(0));
    cambia();
    llega(lienzo());
    await va;
    expect(suya.querySelector(".cf-tejido"), String(cambia)).toBeNull();
    banco.pedidos = [];
  }
});

it("si su personaje todavía no está, lo espera, y si no hay ninguno se queda tranquilo", async () => {
  const escena = document.querySelector(".vn-escena") as HTMLElement;
  escena.remove();
  await alDia(caja);
  expect(banco.pedidos).toEqual([]);
  caja.before(escena);
  await vi.waitFor(() => expect(tejido()).toBe(true));
  escena.remove();
  await alDia(caja, 0);
  expect(banco.pedidos).toHaveLength(1);
});
