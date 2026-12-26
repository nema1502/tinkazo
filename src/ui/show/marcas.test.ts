// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../qr", () => ({ pintarQrDelComprobante: vi.fn(async () => true) }));
vi.mock("../../enlace-corto", async (de) => ({ ...(await de<object>()), acortar: vi.fn(async () => null) }));
import { app, type Beacon } from "../../state";
import { CAMBIO_QUIEN_NO_ESTA, marcarQuienNoEsta, mirarLosPagos, quienesNoEstan } from "../quien-no-esta";
import { pantallaDelShow, type ShowQueEmpieza } from "./enganche";
import { montarElShow } from "./show";

/**
 * No está con varios premios, en la escena de quien ganó (#744): se puede tocar siempre, también con premios por salir. Es una marca que
 * otro toque saca, no frena lo que sigue, y queda dicha al lado de su nombre.
 */
const NOMBRES = ["Ana Paz", "Beto Ríos", "Carla Soto", "Diego Luna", "Eva Nina", "Fito Vera", "Gabi Mora"];
const PREMIOS = "1.er premio: Bici, 2.º premio: Termo, 3.er premio: Taza";
const $ = <E extends HTMLElement>(q: string): E => document.querySelector<E>(q) as E;
const noEsta = vi.fn();
const linea = (): string => $(".sg-falta-dice").textContent ?? "";
const boton = (k: number): HTMLButtonElement => $(`.sg-marca[data-k="${k}"] button`);

/** Quedó a la vista quien ganó el lugar `recien`, con `vistos` ya mostrados, o todos juntos. */
function salio(vistos: number[], recien: number, todos = false): void {
  const winners = [1, 3, 4], marcados = app.drawn?.ausentes;
  app.frozen = { names: app.frozen?.names ?? NOMBRES, listHash: "ab", ts: 0, at: "-", prize: PREMIOS, round: 7 } as unknown as typeof app.frozen;
  app.drawn = { beacon: { round: 7, randomness: "ab".repeat(32), signature: "" } as Beacon, winners, revelados: vistos.length, ...(marcados ? { ausentes: marcados } : {}) } as typeof app.drawn;
  const s: ShowQueEmpieza = { nombres: NOMBRES, ganadores: winners, premio: PREMIOS, vistos: [], total: 3, turnos: false, stand: false, lugar: recien + 1 };
  $("#btn-again-sin").textContent = vistos.length < 3 ? "Siguiente: Termo" : "Otro sorteo";
  pantallaDelShow()?.resultado(s, { enlace: Promise.resolve(""), corto: false, volverA: $("#btn-again-sin"), vistos, recien, verATodos: todos, noEsta, seMarca: true });
}

beforeEach(async () => {
  document.body.innerHTML = `<div id="stadium"></div><div id="winner-box"><div id="winner-cards"></div>
    <section id="again-row"><div class="row" id="again-acciones"><button class="primary" id="btn-again-sin"></button><button class="ghost" id="btn-proof">Compartir</button></div></section>
    <details id="mas-resultado"><summary>Más</summary><div class="row"><button id="btn-copy">Copiar</button></div></details></div>`;
  document.body.dataset.mundo = "1";
  noEsta.mockClear();
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  montarElShow();
  // Lo de esta marca baja al montar el show, aparte.
  await vi.dynamicImportSettled();
});
afterEach(() => {
  document.querySelector<HTMLButtonElement>(".sg-x")?.click();
  pantallaDelShow()?.noEstaba(null);
  vi.restoreAllMocks();
  app.frozen = app.drawn = null;
});

describe("quien acaba de ganar, con premios por salir", () => {
  it("se marca con un toque, sin preguntar ni cerrar nada, y Siguiente sigue siendo la principal", () => {
    salio([2], 2);
    expect([boton(2).textContent, boton(2).dataset.ico, linea()]).toEqual(["No está", "persona", ""]);
    boton(2).focus();
    boton(2).click();
    expect(quienesNoEstan()).toEqual(["Eva Nina"]);
    expect([boton(2).textContent, boton(2).dataset.ico]).toEqual(["Volvió", "volver"]);
    expect(linea()).toBe("No está. Al final se sortea de nuevo: Taza");
    expect($(".sg-falta-dice").getAttribute("role")).toBe("status");
    // El foco sigue en el mismo botón, la escena sigue abierta y nada se sorteó.
    expect(document.activeElement).toBe(boton(2));
    expect(document.querySelector("[data-ausente-si]")).toBeNull();
    expect(document.querySelector(".sg")).not.toBeNull();
    expect(noEsta).not.toHaveBeenCalled();
    expect([$(".sg .primary").id, $(".sg .primary").textContent]).toContain("btn-again-sin");
    // Apareció.
    boton(2).click();
    expect([quienesNoEstan(), boton(2).textContent, linea()]).toEqual([[], "No está", ""]);
  });

  it("en la de quien gana después no se dice lo de la otra, y su marca es la suya", () => {
    salio([2], 2);
    boton(2).click();
    const antes = app.drawn?.ausentes;
    $(".sg-x").click();
    salio([1, 2], 1);
    if (app.drawn && antes) app.drawn.ausentes = antes;
    expect([linea(), boton(1).textContent]).toEqual(["", "No está"]);
    boton(1).click();
    expect(linea()).toBe("No está. Al final se sortea de nuevo: Termo");
    expect(quienesNoEstan()).toEqual(["Diego Luna", "Eva Nina"]);
  });

  it("con el último premio también está, al lado de Ver a todos", () => {
    salio([0, 1, 2], 0);
    expect($("#sg-ver-todos")).not.toBeNull();
    boton(0).click();
    expect(linea()).toBe("No está. Falta sortear de nuevo: Bici");
  });
});

it("si ya no alcanza la gente para otro reemplazo, quien acaba de ganar queda sin el toque y la línea dice por qué", () => {
  salio([1, 2], 1);
  if (app.frozen) app.frozen.names = NOMBRES.slice(0, 5);
  marcarQuienNoEsta(2);
  marcarQuienNoEsta(1);
  salio([0, 1, 2], 0);
  expect($(".sg-marca").hidden).toBe(true);
  expect(linea()).toBe("Ya no queda nadie para otro reemplazo.");
});

describe("todos juntos", () => {
  it("cada quien lleva su marca al lado del nombre, y la línea dice todos los premios que faltan", () => {
    salio([0, 1, 2], 0, true);
    expect(document.querySelectorAll(".sg-tabla .sg-marca")).toHaveLength(3);
    boton(1).click();
    boton(2).click();
    expect([...document.querySelectorAll(".sg-tabla > li")].map((li) => li.querySelector(".sg-falto")?.textContent ?? "")).toEqual(["", "No está", "No está"]);
    expect(linea()).toBe("Falta sortear de nuevo: Termo, Taza");
    expect($(".sg-falta-dice").parentElement).toBe($(".sg-abajo"));
    boton(1).click();
    expect(document.querySelectorAll(".sg-falto")).toHaveLength(1);
  });

  it("en el celular uno solo pregunta quién, marca al elegir y a quien ya está marcado lo vuelve a poner", () => {
    salio([0, 1, 2], 0, true);
    const abre = $("#sg-falta-abre"), elegir = (n: number): HTMLButtonElement => {
      abre.click();
      return document.querySelectorAll<HTMLButtonElement>(".sg-falta-lista button")[n] as HTMLButtonElement;
    };
    elegir(1).click();
    expect(quienesNoEstan()).toEqual(["Diego Luna"]);
    // Se cerró la lista, el foco volvió al botón y no hay ninguna pregunta.
    expect([document.querySelector(".sg-falta-panel"), document.activeElement]).toEqual([null, abre]);
    // Con alguien marcado, ese botón dice que ahí también se lo vuelve a poner.
    expect(abre.textContent).toBe("No está o volvió");
    const suyo = elegir(1);
    // Dice cómo está, con su cartelito, y aparte qué hace el toque.
    expect(suyo.textContent).toBe("Diego Luna Termo No está Tocá si volvió");
    expect([...suyo.querySelectorAll(".sg-falto")].map((x) => x.textContent)).toEqual(["No está"]);
    suyo.click();
    expect([quienesNoEstan(), abre.textContent]).toEqual([[], "No está"]);
  });

  it("en el celular no se ofrece a quien ya no se puede marcar, y la línea dice por qué", () => {
    salio([0, 1, 2], 0, true);
    // Quedan dos personas para reemplazar.
    if (app.frozen) app.frozen.names = NOMBRES.slice(0, 5);
    boton(0).click();
    boton(1).click();
    expect($(".sg-marca[data-k=\"2\"]").hidden).toBe(true);
    expect(linea()).toBe("Falta sortear de nuevo: Bici, Termo. Ya no queda nadie para otro reemplazo.");
    $("#sg-falta-abre").click();
    expect([...document.querySelectorAll(".sg-falta-lista b")].map((b) => b.textContent)).toEqual(["Beto Ríos", "Diego Luna"]);
  });

  it("con todos los premios ya pagados no ofrece No está: abría una lista vacía", () => {
    salio([0, 1, 2], 0, true);
    const abre = $("#sg-falta-abre"), seVe = (): boolean => !abre.closest("[hidden]");
    // La consulta de los pagos llega con la escena abierta.
    const pagados = (son: number): void => {
      mirarLosPagos((k) => k < son);
      document.dispatchEvent(new CustomEvent(CAMBIO_QUIEN_NO_ESTA, { detail: app.drawn }));
    };
    expect(seVe()).toBe(true);
    pagados(3);
    expect([seVe(), document.querySelector(".sg-falta")]).toEqual([false, null]);
    pagados(2);
    expect([seVe(), abre.parentElement?.className]).toEqual([true, "sg-falta"]);
    pagados(0);
  });

  it("al cerrar la escena deja de oír", () => {
    salio([0, 1, 2], 0, true);
    const tabla = $(".sg-tabla"), otro = boton(1);
    $(".sg-x").click();
    otro.click();
    expect(tabla.querySelector(".sg-falto")).toBeNull();
  });
});
