// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cuentaDePrueba, lineaDePrueba } from "../../campana/cuentas-de-prueba";
import { ponerEtiquetas } from "../../equipos/etiquetas";
import { clave, type Clave } from "../../personajes/clave";
import { figuraSvg } from "../../personajes/svg";
import { clavesDeLaGente, quienEsQuien } from "../../quien-es-quien";
import { cualPremio } from "../../premios-vivos/cual";
import { premioSvg } from "../../premios-vivos/svg";
import { alguien } from "./dibujos";
import { ponerLaGente, suGenteDe } from "../como-se-leyo";
import { CARA_DE_MIS_SORTEOS } from "./mis-sorteos";

/** Mis sorteos con la cara nueva: cada tarjeta con quien ganó, el mismo personaje del juego, sin trabar la página (#542, #773). */
type Fila = Parameters<typeof suGenteDe>[0];
let vez = 0;
const fila = (names: readonly string[], winners: readonly string[], mas: Partial<Fila> = {}): Fila => ({ listHash: `lista ${++vez}`, names, winners, ...mas });
const tarjeta = (e: Fila): string => CARA_DE_MIS_SORTEOS.dibujar({ premio: "Termo", ganaron: (e.winners ?? []).filter(Boolean), suGente: suGenteDe(e) });
/** Pinta las tarjetas como `history.ts`: el texto entero, su orden y después su gente. */
function pintar(...filas: Fila[]): HTMLElement {
  document.body.innerHTML = `<div id="l">${filas.map((e) => `<article class="hist-card">${tarjeta(e)}</article>`).join("")}</div>`;
  const l = document.getElementById("l") as HTMLElement;
  CARA_DE_MIS_SORTEOS.ordenar(l);
  ponerLaGente(l);
  return l;
}
const enOro = (k: Clave | null): string => {
  const d = document.createElement("div");
  d.innerHTML = figuraSvg(k, "grande", "gana");
  return d.innerHTML;
};
/** De quién es cada figura. Mientras viene su muñeco se ve en sombra, y eso no cambia de quién es. */
const quienes = (l: Element): string[] => [...l.querySelectorAll(".vn-persona > svg.fig")].map((f) => f.outerHTML.replace(/ style="[^"]*"/, ""));

const LISTA = ["Ana Quispe", "ANA QUISPE", "Aná Quispe", "Beto Rojas", "BETO ROJAS", "Nora Paz", "Nóra Paz"];

beforeEach(() => ponerEtiquetas(new Map()));
afterEach(() => {
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

describe("quien ganó", () => {
  it("lleva la cara de su lista, y no la de su nombre a secas", async () => {
    const q = quienEsQuien(LISTA), otra = LISTA.filter((n) => enOro(q.clave(n)) !== enOro(clave(n))).slice(0, 2);
    expect(otra).toHaveLength(2);
    const l = pintar(fila(LISTA, otra));
    await vi.waitFor(() => expect(quienes(l)).toEqual(otra.map((n) => enOro(q.clave(n)))));
    expect(l.querySelector("[data-falta]")).toBeNull();
    // El dibujo entero, con su premio en alto.
    expect(l.querySelector(".vn-persona.vn-alza.vn-oro .vn-lleva")).not.toBeNull();
  });

  it("con un premio por persona, cada una levanta el suyo, en el orden en que salieron", async () => {
    const premio = "1.er premio: Bici, 2.º premio: Polera, 3.er premio: Termo", cosas = ["Bici", "Polera", "Termo"], gano = ["Ana Quispe", "Beto Rojas", "Nora Paz"];
    document.body.innerHTML = `<div id="l"><article class="hist-card">${CARA_DE_MIS_SORTEOS.dibujar({ premio, premios: cosas, ganaron: gano, suGente: suGenteDe(fila(LISTA, gano)) })}</article></div>`;
    const l = document.getElementById("l") as HTMLElement;
    ponerLaGente(l);
    await vi.waitFor(() => expect(l.querySelectorAll(".vn-lleva")).toHaveLength(3));
    const lleva = [...l.querySelectorAll(".vn-lleva")].map((x) => x.innerHTML);
    const dibujo = (p: string): string => { const d = document.createElement("div"); d.innerHTML = alguien(null, { cosa: premioSvg(cualPremio(p)), oro: true }); return d.querySelector(".vn-lleva")?.innerHTML ?? ""; };
    expect(new Set(lleva).size).toBe(3);
    expect(lleva).toEqual(["Termo", "Polera", "Bici"].map(dibujo));
  });

  it("al volver a pintarse sale en el acto: la lista no se arma otra vez", async () => {
    const e = fila(LISTA, ["Nora Paz"]);
    await vi.waitFor(() => expect(quienes(document.getElementById("l") ?? pintar(e))).toHaveLength(1));
    expect(quienes(pintar(e))).toHaveLength(1);
  });

  it("si se vuelve a pintar antes de que llegue la gente, nadie queda en el lugar de otro", async () => {
    pintar(fila(LISTA, ["Ana Quispe"]), fila(LISTA, ["Beto Rojas"]));
    const l = pintar(fila(LISTA, ["Nora Paz"]), fila(LISTA, ["ANA QUISPE"])), q = quienEsQuien(LISTA);
    await vi.waitFor(() => expect(quienes(l)).toEqual(["Nora Paz", "ANA QUISPE"].map((n) => enOro(q.clave(n)))));
  });

  it("un equipo es el que se vio en el juego, y si ya no se sabe su nombre va el hueco neutro", async () => {
    const cuentas = [cuentaDePrueba(1), cuentaDePrueba(2), cuentaDePrueba(3)], equipos = ["Los Cóndores", "LOS CONDORES", "Pumas"];
    const e = fila(cuentas, [cuentas[1] as string]);
    expect(quienes(pintar(e))).toEqual([enOro(null)]);
    ponerEtiquetas(new Map(cuentas.map((c, i) => [c, equipos[i] as string])));
    const l = pintar(e);
    await vi.waitFor(() => expect(quienes(l)).toEqual([enOro(quienEsQuien(equipos).clave("LOS CONDORES"))]));
  });

  it("en una campaña de personas, con su nombre en esta pestaña, la del juego, y sin él, el hueco neutro", async () => {
    const lineas = [lineaDePrueba(1), lineaDePrueba(2), lineaDePrueba(3)], nombres = ["Nora", "NORA", "Beto"];
    // Como queda guardado: el nombre, y su lugar en la lista.
    const e = fila(lineas, ["", "NORA"], { winnerSpots: [0, 1] });
    expect(quienes(pintar(e))).toEqual([enOro(null)]);
    ponerEtiquetas(new Map(lineas.map((x, i) => [x, nombres[i] as string])), "personas");
    const l = pintar(e);
    await vi.waitFor(() => expect(quienes(l)).toEqual([enOro(quienEsQuien(nombres).clave("NORA"))]));
  });

  it("sin la lista en este aparato, la de su nombre", () => {
    const html = CARA_DE_MIS_SORTEOS.dibujar({ premio: "Termo", ganaron: ["Ana Quispe"], suGente: suGenteDe({ listHash: "x", winners: ["Ana Quispe"] }) });
    expect(html).toContain(alguien(clave("Ana Quispe"), { cosa: "|", oro: true }).split("|")[0]);
  });
});

describe("sin trabar la página", () => {
  it("nada se arma al pintar ni con Mis sorteos escondido, y cada tarjeta se arma cuando está por verse", async () => {
    let mirar: (v: unknown[]) => void = () => undefined;
    const miradas: Element[] = [];
    vi.stubGlobal("IntersectionObserver", class {
      constructor(f: (v: unknown[]) => void) { mirar = f; }
      observe(x: Element): void { miradas.push(x); }
      unobserve(): void { /* ya se vio */ }
      disconnect(): void { /* se volvió a pintar */ }
    });
    const l = pintar(...Array.from({ length: 60 }, (_, i) => fila(LISTA.map((n) => `${n} ${i}`), [`Nora Paz ${i}`]))), escenas = [...l.querySelectorAll(".vn-escena")];
    await vi.waitFor(() => expect(miradas).toEqual(escenas));
    await new Promise((r) => setTimeout(r, 30));
    expect(quienes(l)).toEqual([]);
    mirar([{ isIntersecting: false, target: escenas[2] }, { isIntersecting: true, target: escenas[5] }]);
    await vi.waitFor(() => expect(quienes(escenas[5] as Element)).toHaveLength(1));
    expect(quienes(l)).toHaveLength(1);
  });

  it("sin nadie que mostrar no se busca a nadie, y va el premio solo", () => {
    const suGente = vi.fn(() => ""), html = CARA_DE_MIS_SORTEOS.dibujar({ premio: "Termo", ganaron: [], suGente });
    expect(html).toContain('data-vn="premio"');
    expect(suGente).not.toHaveBeenCalled();
  });

  it("doscientos sorteos no sacan de la memoria a la lista del sorteo de ahora", async () => {
    const deAhora = LISTA.map((n) => `${n} de ahora`), claves = clavesDeLaGente(deAhora);
    const l = pintar(...Array.from({ length: 200 }, (_, i) => fila([`Ana ${i}`, `Beto ${i}`], [`Ana ${i}`])));
    await vi.waitFor(() => expect(quienes(l)).toHaveLength(200), { timeout: 20_000 });
    expect(clavesDeLaGente(deAhora)).toBe(claves);
  });
});
