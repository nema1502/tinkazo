// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clave } from "../../personajes/clave";

/** El escenario con un motor de mentira: cada retrato es un lienzo de verdad, y se cuenta cuántos quedan con memoria. */
const h = vi.hoisted(() => ({ motor: true, lento: false, tarda: 0, pedidos: 0, ahora: 0 }));
vi.mock("../../games/tres/gente/aparato", () => ({ vanLosRetratos: () => h.motor, enLoMinimo: () => h.lento }));
vi.mock("../../personajes/retrato", () => ({ seDejaron: () => false, pedirRetratos: async () => (h.pedidos++, (h.ahora += h.tarda), [document.createElement("canvas")]) }));

let { crearEscena, TURNO_MS } = await import("./escena");
let escena: ReturnType<typeof crearEscena>;
const montar = (): HTMLElement => {
  escena = crearEscena();
  document.body.append(escena.e);
  escena.poner("gente");
  return escena.e;
};
const tiras = (): HTMLCanvasElement[] => [...escena.e.querySelectorAll<HTMLCanvasElement>(".ent-saluda canvas, .ent-festeja canvas")];
const enElMedio = (): string => escena.e.querySelector(".ent-placa")?.textContent ?? "";

beforeEach(() => {
  h.motor = true;
  h.lento = false;
  h.tarda = h.pedidos = h.ahora = 0;
  delete document.documentElement.dataset.mov;
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "requestAnimationFrame"] });
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ drawImage: () => undefined } as never);
  HTMLImageElement.prototype.decode = async () => undefined;
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(function (this: HTMLCanvasElement, f) {
    f(new Blob(["tira"]));
  });
  vi.stubGlobal("createImageBitmap", async () => ({ width: 8, height: 1, close: () => undefined }));
  vi.spyOn(performance, "now").mockImplementation(() => h.ahora);
});
afterEach(() => {
  escena.soltar();
  document.body.replaceChildren();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("el escenario de la entrada", () => {
  it("el campo del correo le gana a la letra que la página pone a todos los campos, y la compu baja se recorre", () => {
    montar();
    const css = readFileSync("src/ingreso/escena/escena.css", "utf8");
    expect(css).toMatch(/\.ent-velo input\.ent-campo \{ font-size: 21px; \}/);
    expect(css).toMatch(/\.ent-cuerpo > \* \{ flex: none; \}/);
    expect(css).toMatch(/@media \(min-width: 700px\) and \(max-height: 640px\) \{ \.ent-cuerpo \{ overflow: hidden auto;/);
  });

  it("en una compu de poca altura lo que se guarda y los términos van más juntos, y más abajo queda una sola línea de las tres: los términos no quedan abajo del borde", () => {
    montar();
    const css = readFileSync("src/ingreso/escena/escena.css", "utf8").replace(/\r\n/g, "\n");
    const hasta = (alto: number): string => css.split(`@media (min-width: 700px) and (max-height: ${alto}px) {`).slice(1).map((x) => x.split("\n@media")[0]).join("\n");
    expect(hasta(640)).toContain(".ent-guarda { gap: 0; font-size: 15px; line-height: 1.2; } .ent-guarda + .ent-legal { margin-top: -8px; font-size: 15px; }");
    expect(hasta(540)).toContain(".ent-trio li:nth-child(n + 2) { display: none; }");
  });

  it("en una pantalla angosta la ventana se recorre si no entra, y sin lugar el escenario no se dibuja atrás del texto", () => {
    montar();
    const css = readFileSync("src/ingreso/escena/escena.css", "utf8");
    expect(css).toMatch(/@media \(max-width: 699px\) \{ \.ent-vt:not\(\[data-paso="hola"\]\) \{ overflow: hidden auto; \}/);
    expect(css).toMatch(/@container \(max-height: \d+px\) \{ \.ent-tabla \{ display: none; \} \}/);
  });

  it("es adorno: el lector de pantalla no lo lee y nada adentro recibe el foco", () => {
    const e = montar();
    expect(e.getAttribute("aria-hidden")).toBe("true");
    expect(e.querySelector("button, a, input, [tabindex]")).toBeNull();
  });

  it("como mucho dos personas animadas a la vez, también después de varios turnos", async () => {
    montar();
    escena.turnarse(true);
    const vistos = new Set<string>();
    for (let i = 0; i < 6; i++) {
      await vi.advanceTimersByTimeAsync(TURNO_MS);
      vistos.add(enElMedio());
      const quienes = new Set(tiras().map((t) => t.closest(".ent-pj")));
      expect(quienes.size).toBeGreaterThan(0);
      expect(quienes.size).toBeLessThanOrEqual(2);
    }
    expect(vistos.size).toBeGreaterThan(4);
  });

  it("al cerrar no queda ningún lienzo con memoria", async () => {
    montar();
    escena.turnarse(true);
    await vi.advanceTimersByTimeAsync(TURNO_MS * 2);
    const antes = tiras();
    expect(antes.length).toBeGreaterThan(0);
    escena.soltar();
    expect(tiras()).toHaveLength(0);
    expect(antes.every((t) => t.width === 0 && t.height === 0)).toBe(true);
  });

  it("con las animaciones apagadas nadie se turna ni se anima", async () => {
    document.documentElement.dataset.mov = "apagado";
    montar();
    const quien = enElMedio();
    escena.turnarse(true);
    await vi.advanceTimersByTimeAsync(TURNO_MS * 3);
    expect(enElMedio()).toBe(quien);
    expect(tiras()).toHaveLength(0);
  });

  it("en un aparato flojo queda todo quieto: nadie se turna solo, y tocar a quien espera lo trae", async () => {
    h.lento = true;
    montar();
    const quien = enElMedio();
    escena.turnarse(true);
    await vi.advanceTimersByTimeAsync(TURNO_MS * 3);
    expect([enElMedio(), tiras().length, h.pedidos]).toEqual([quien, 0, 0]);
    expect(escena.e.dataset.lento).toBe("");
    escena.e.querySelector<HTMLElement>('.ent-pj[data-lugar="1"]')?.click();
    await vi.advanceTimersByTimeAsync(TURNO_MS * 3);
    expect(enElMedio()).not.toBe(quien);
    expect(escena.e.querySelector('.ent-pj[data-lugar="0"] .ent-quieto img')).not.toBeNull();
    // Y lo que se movía sin parar en los estilos, tampoco.
    expect(readFileSync("src/ingreso/escena/escena.css", "utf8")).toMatch(/\.ent-escena\[data-lento\] :is\(\.ent-quieto, \.ent-brinco img, \.ent-cosa img\) \{ animation: none !important; \}/);
  });

  it("sin motor queda el dibujo quieto y se siguen turnando", async () => {
    h.motor = false;
    montar();
    const quien = enElMedio();
    escena.turnarse(true);
    await vi.advanceTimersByTimeAsync(TURNO_MS * 1.5);
    expect(enElMedio()).not.toBe(quien);
    expect(tiras()).toHaveLength(0);
  });

  it("cada gesto se dibuja una sola vez: dada la vuelta entera, la gente sigue saludando sin dibujar nada más", async () => {
    montar();
    const cuantos = escena.e.querySelectorAll(".ent-pj").length;
    escena.turnarse(true);
    await vi.advanceTimersByTimeAsync(TURNO_MS * (cuantos + 2));
    const unaVuelta = h.pedidos;
    expect(unaVuelta).toBeLessThanOrEqual(cuantos * 18);
    await vi.advanceTimersByTimeAsync(TURNO_MS * cuantos * 2);
    expect(h.pedidos).toBe(unaVuelta);
    expect(escena.e.querySelector('.ent-pj[data-lugar="0"] .ent-saluda canvas')).not.toBeNull();
  });

  it("mientras baja lo de Google no se dibuja ningún gesto, y cuando su botón está, sí", async () => {
    montar();
    escena.turnarse(true);
    escena.esperar(true);
    await vi.advanceTimersByTimeAsync(TURNO_MS * 2);
    expect(h.pedidos).toBe(0);
    escena.esperar(false);
    await vi.advanceTimersByTimeAsync(TURNO_MS / 2);
    expect(tiras().length).toBeGreaterThan(0);
  });

  it("en la compu, después de cada turno se ven dos a la derecha, con su dibujo", async () => {
    vi.stubGlobal("innerWidth", 1366);
    montar();
    escena.turnarse(true);
    for (let i = 0; i < 4; i++) {
      await vi.advanceTimersByTimeAsync(TURNO_MS);
      for (const lugar of ["1", "2"]) expect(escena.e.querySelector(`.ent-pj[data-lugar="${lugar}"] .ent-quieto img`), `turno ${i}, lugar ${lugar}`).not.toBeNull();
    }
  });

  it("en un celular al 200 %, donde el escenario no se ve, no se dibuja a nadie ni corre el turno", async () => {
    vi.stubGlobal("matchMedia", (m: string) => ({ matches: m.includes("max-width: 300px") }));
    montar();
    const quien = enElMedio();
    escena.turnarse(true);
    await vi.advanceTimersByTimeAsync(TURNO_MS * 3);
    expect(enElMedio()).toBe(quien);
    expect(tiras()).toHaveLength(0);
    // Al renovar está tu personaje, y tampoco se ve: no se baja el motor.
    escena.poner({ de: clave("Rosa Poma")!, nombre: "Rosa Poma" });
    await vi.advanceTimersByTimeAsync(0);
    expect(h.pedidos).toBe(0);
    vi.unstubAllGlobals();
  });

  it("ahí sus imágenes esperan al paso que las muestra, y no se adelanta ninguna. Con lugar, bajan enseguida", async () => {
    const pedidas: string[] = [];
    const imagenes = (): (string | null)[] => {
      montar();
      escena.cosa("sobre");
      const todas = [...escena.e.querySelectorAll("img")].filter((i) => i.getAttribute("src"));
      expect(todas.length).toBeGreaterThanOrEqual(5);
      return [...new Set(todas.map((i) => i.getAttribute("loading")))];
    };
    vi.stubGlobal("Image", class { set src(s: string) { pedidas.push(s); } });
    vi.stubGlobal("matchMedia", (m: string) => ({ matches: m.includes("max-width: 300px") }));
    vi.resetModules();
    const { adelantarLaEscena } = await import("./escena");
    adelantarLaEscena();
    expect(pedidas).toEqual([]);
    expect(imagenes()).toEqual(["lazy"]);
    escena.soltar();
    document.body.replaceChildren();
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    adelantarLaEscena();
    expect(pedidas).toHaveLength(4);
    expect(imagenes()).toEqual([null]);
  });

  it("con la pestaña escondida se frena", async () => {
    montar();
    escena.turnarse(true);
    const quien = enElMedio();
    vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    document.dispatchEvent(new Event("visibilitychange"));
    await vi.advanceTimersByTimeAsync(TURNO_MS * 3);
    expect(enElMedio()).toBe(quien);
  });

  it("si dibujar resulta lento, se deja y queda todo quieto", async () => {
    vi.resetModules();
    ({ crearEscena, TURNO_MS } = await import("./escena"));
    h.tarda = 500;
    montar();
    escena.turnarse(true);
    await vi.advanceTimersByTimeAsync(TURNO_MS * 2);
    const quien = enElMedio();
    expect([escena.e.dataset.lento, tiras().length]).toEqual(["", 0]);
    expect(h.pedidos).toBeLessThan(8);
    await vi.advanceTimersByTimeAsync(TURNO_MS * 3);
    expect(enElMedio()).toBe(quien);
    vi.resetModules();
    ({ crearEscena, TURNO_MS } = await import("./escena"));
  });

  it("la llama va del lado de la mano que no saluda", () => {
    montar();
    escena.poner({ de: clave("Rosa Poma")!, nombre: "Rosa Poma" });
    expect(escena.e.dataset.lado).toBe("izquierda");
    expect(enElMedio()).toBe("Rosa");
    escena.poner({ de: clave("Emilia Vargas")!, nombre: "Emilia Vargas" });
    expect(escena.e.dataset.lado).toBe("derecha");
  });
});
