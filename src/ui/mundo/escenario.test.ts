// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { montarEscenario, type Escenario } from "./escenario";

/** El 3D no hace falta: acá se mira desde dónde se abre el lugar. */
vi.mock("../vitrina/en-vivo", () => ({ montarEnVivo: () => ({ mostrar: () => undefined, mirar: () => undefined, soltar: () => undefined }) }));
const aparato = vi.hoisted(() => ({ ahorroDeDatos: false, conexion: null as string | null }));
vi.mock("../../games/engine", () => ({ entorno3D: () => aparato }));

const caja = (left: number, top: number, width: number, height: number): DOMRect => ({ left, top, width, height, x: left, y: top, right: left + width, bottom: top + height, toJSON: () => null });
let escenario: Escenario | null = null;
afterEach(() => {
  escenario?.soltar();
  escenario = null;
  document.body.replaceChildren();
});

describe("las imágenes de los otros juegos", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    Object.assign(aparato, { ahorroDeDatos: false, conexion: null });
  });
  it.each([
    ["con la página quieta bajan antes de pedirlas", {}, true],
    ["con 4G también", { conexion: "4g" }, true],
    ["con ahorro de datos no", { ahorroDeDatos: true }, false],
    ["con una conexión lenta no", { conexion: "3g" }, false],
  ])("%s", (_, x, bajan) => {
    Object.assign(aparato, x);
    vi.useFakeTimers();
    const pedidas: string[] = [];
    vi.stubGlobal("Image", class { set src(s: string) { pedidas.push(s); } });
    const fondo = document.createElement("div");
    document.body.append(fondo);
    escenario = montarEscenario(fondo, { seVe: () => true });
    vi.advanceTimersByTime(5000);
    expect(pedidas.length > 0).toBe(bajan);
  });
});

describe("el portal que abre un juego", () => {
  it.each([
    ["adentro", caja(100, 60, 44, 44), "122px", "82px"],
    ["en una carta que quedó más abajo del lugar", caja(20, 1000, 300, 200), "170px", "253px"],
    ["a un costado y arriba", caja(-400, -300, 100, 100), "0px", "0px"],
    ["pasado el borde derecho", caja(900, 60, 100, 100), "683px", "110px"],
  ])("se abre siempre desde un punto del lugar, así el círculo lo cubre entero: %s", (_, tocado, x, y) => {
    const fondo = document.createElement("div"), desde = document.createElement("button");
    document.body.append(fondo, desde);
    escenario = montarEscenario(fondo, { seVe: () => true });
    const capas = fondo.querySelector<HTMLElement>(".mu-capas") as HTMLElement;
    capas.getBoundingClientRect = () => caja(0, 0, 683, 253);
    desde.getBoundingClientRect = () => tocado;
    escenario.mostrar("toborochi", "entra", desde);
    const { style } = capas.lastElementChild as HTMLElement;
    expect([style.getPropertyValue("--px"), style.getPropertyValue("--py")]).toEqual([x, y]);
  });

  it("al terminar de abrirse no queda ningún recorte puesto", () => {
    const css = readFileSync(join(process.cwd(), "src/ui/mundo/mundo.css"), "utf8");
    expect(/\.mu-entra \{ animation: mu-portal ([^;]+);/.exec(css)?.[1]).toMatch(/ backwards$/);
    // El 142 % de un círculo es la diagonal entera de su caja: desde cualquier punto de adentro la cubre.
    expect(css).toContain("clip-path: circle(142% at var(--px, 50%) var(--py, 45%))");
  });

  it("en un celular angosto la tecla achica su letra y puede bajar de renglón: comparte la fila con cuánta gente hay", () => {
    const css = readFileSync(join(process.cwd(), "src/ui/mundo/mundo.css"), "utf8");
    const tecla = /\n\.mu-tecla, body\[data-mundo-vivo\] main #sec-participants #tecla #btn-freeze \{([^}]+)\}/.exec(css)?.[1];
    // Entrar para sellar, a 24 px y con su dibujo, recién entra desde unos 410 px de ancho.
    expect(tecla).toContain("font-size: clamp(18px, 5.6vw, 24px)");
    expect(tecla).toContain("white-space: normal");
  });
});
