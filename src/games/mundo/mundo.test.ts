// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Beacon } from "../../state";
import { SILUETAS } from "../../ui/llama-lanuda-datos";
import type { Horario } from "../en-hora";

/**
 * El show sin WebGL y el relevo, corridos de verdad en una página de mentira y con el reloj a mano. Lo que se mira es el contrato
 * de los juegos (`docs/juegos.md`): `done` una sola vez y siempre, el ganador que se le dio, la pantalla devuelta, saltar, el
 * movimiento reducido y la hora fija de la sala.
 */
const beacon: Beacon = { round: 77, randomness: "5ab3c1d2".repeat(8), signature: "00" };
const NOMBRES = ["Ana Flores", "Beto Rojas", "Nora Quispe", "Luz Vargas", "Leo Mamani", "Eva Soliz", "Ivo Choque", "Mia Paz"];

let reducido = false;
let ahora = 0;
let vueltas: FrameRequestCallback[] = [];
/** Corre `s` segundos de reloj a `porSegundo` cuadros. */
function correr(s: number, porSegundo = 30): void {
  for (let i = 0; i < s * porSegundo; i++) {
    ahora += 1000 / porSegundo;
    const lote = vueltas;
    vueltas = [];
    for (const f of lote) f(ahora);
  }
}

beforeEach(() => {
  vi.resetModules();
  reducido = false;
  ahora = 1000;
  vueltas = [];
  document.documentElement.dataset.theme = "dark";
  document.body.innerHTML = '<section id="sec-draw"></section><div id="stadium" style="display:none"><canvas id="race-canvas"></canvas><span id="st-round"></span><div id="commentary"></div><p id="commentary-sr"></p></div>';
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("reduced-motion") ? reducido : q.includes("dark"), addEventListener: () => undefined }));
  vi.stubGlobal("requestAnimationFrame", (f: FrameRequestCallback) => vueltas.push(f));
  vi.stubGlobal("cancelAnimationFrame", () => (vueltas = []));
  vi.spyOn(performance, "now").mockImplementation(() => ahora);
  Element.prototype.scrollIntoView = () => undefined;
  // La página de mentira no dibuja: sin lienzo las personas salen igual, con su nombre.
  HTMLCanvasElement.prototype.getContext = () => null;
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** Lo que hay en la escena sin 3D, con los retratos ya hechos de quienes se diga. */
const banco = vi.hoisted(() => ({ hechos: new Set<string>() }));
vi.mock("../../personajes/retrato", async (de) => ({ ...(await de<object>()), retratoListo: (k: string | null) => (k !== null && banco.hechos.has(k) ? document.createElement("canvas") : null) }));

const estadio = (): HTMLElement => document.getElementById("stadium") as HTMLElement;
const nombresALaVista = (): string[] => [...document.querySelectorAll(".mundo-p:not(.mundo-sale) .mundo-nombre")].map((e) => (e.textContent ?? "").replace(/\s+/g, " "));

/**
 * De `n` personas a la vista, cuántas salieron: hasta el golpe quedan dos en pie (quien gana y quien sale última, que diría quién
 * ganó), y con el golpe sale esa, en su lugar.
 */
function enElGolpeSale(antes: readonly number[], conElGolpe: number, n: number): void {
  expect(Math.max(...antes)).toBe(n - 2);
  expect(conElGolpe).toBe(n - 1);
}

describe("mundoShow", () => {
  it("empieza con todos, termina en quien ganó, devuelve la pantalla y avisa una sola vez", async () => {
    const { mundoShow } = await import("./index");
    let listo = 0;
    await mundoShow("sapo", NOMBRES, [2], beacon, () => listo++);
    expect(estadio().style.display).toBe("block");
    expect(estadio().dataset.motor).toBe("mundo");
    correr(0.5);
    expect(nombresALaVista()).toEqual(NOMBRES);
    let corono = "";
    let t = 0;
    while (listo === 0 && t < 90) {
      correr(0.25);
      t += 0.25;
      corono ||= document.querySelector(".mundo-ganador")?.textContent ?? "";
      if (!corono) expect(nombresALaVista()).toContain("Nora Quispe");
    }
    expect(corono).toBe("Nora Quispe");
    expect(listo).toBe(1);
    // Normal promete 38 segundos.
    expect(t).toBeGreaterThan(30);
    expect(t).toBeLessThan(46);
    expect(document.querySelector(".mundo-show")).toBeNull();
    expect(estadio().style.display).toBe("none");
    expect(estadio().dataset.motor).toBeUndefined();
    expect(document.body.style.overflow).toBe("");
    expect(document.getElementById("race-canvas")?.style.visibility).toBe("");
    correr(2);
    expect(listo).toBe(1);
  });

  it("con la pantalla nueva dice cuándo arranca y quiénes ganaron, todos juntos: cada quien tiene su golpe también sin 3D", async () => {
    const { mundoShow } = await import("./index"), { ponerCaraDelShow } = await import("../cara");
    const dijo: unknown[] = [], oir = (e: Event): void => void dijo.push((e as CustomEvent).detail);
    document.addEventListener("tinkazo:show", oir);
    try {
      for (const conCara of [true, false]) {
        dijo.length = 0;
        document.body.dataset.mundo = "1";
        ponerCaraDelShow(conCara ? ({} as Parameters<typeof ponerCaraDelShow>[0]) : null);
        let listo = 0;
        await mundoShow("sapo", NOMBRES, [2, 4], beacon, () => listo++);
        correr(0.5);
        expect(dijo).toEqual(conCara ? [{ momento: "corre" }] : []);
        for (let t = 0; t < 90 && !listo; t += 0.25) correr(0.25);
        expect(listo).toBe(1);
        expect(dijo).toEqual(conCara ? [{ momento: "corre" }, { momento: "golpe", nombres: ["Nora Quispe", "Leo Mamani"] }] : []);
      }
    } finally {
      document.removeEventListener("tinkazo:show", oir);
      ponerCaraDelShow(null);
      delete document.body.dataset.mundo;
    }
  });

  it("si la persona había vuelto a la página con Atrás, el show se muestra en el silencio de antes de quién ganó, no cuando ya pasó (#955)", async () => {
    const { mundoShow } = await import("./index");
    let listo = 0, volvio = 0, corono = 0;
    document.body.setAttribute("data-show-aparte", "");
    await mundoShow("sapo", NOMBRES, [2], beacon, () => listo++);
    for (let t = 0; t < 90 && !listo; t += 0.05) {
      correr(0.05, 60);
      if (!volvio && !document.body.hasAttribute("data-show-aparte")) volvio = ahora;
      if (!corono && document.querySelector(".mundo-ganador")) corono = ahora;
      // Un Atrás después del silencio no lo vuelve a esconder: el golpe se ve.
      if (volvio && !corono) {
        document.body.setAttribute("data-show-aparte", "");
        correr(0.05, 60);
        expect(document.body.hasAttribute("data-show-aparte")).toBe(false);
      }
    }
    expect(volvio).toBeGreaterThan(20_000);
    expect(corono - volvio).toBeGreaterThan(250);
    expect(corono - volvio).toBeLessThan(3_000);
  });

  it("en Bolillas quien sale no se va: queda en su lugar con su color a los pies, y al ganar el piso toma el de quien ganó", async () => {
    const { mundoShow } = await import("./index");
    let listo = 0, pintaron = 0;
    const antes: number[] = [];
    await mundoShow("bolillas", NOMBRES, [2], beacon, () => listo++);
    for (let t = 0; t < 90 && !document.querySelector(".mundo-ganador"); t += 0.1) {
      correr(0.1);
      if (document.querySelector(".mundo-ganador")) break;
      expect(nombresALaVista()).toEqual(NOMBRES);
      antes.push(document.querySelectorAll(".mundo-pinto").length);
      const colores = [...document.querySelectorAll<HTMLElement>(".mundo-pinto")].map((e) => e.style.getPropertyValue("--pinta"));
      expect(colores.length).toBeGreaterThanOrEqual(pintaron);
      pintaron = colores.length;
      expect(new Set(colores).size).toBe(colores.length);
      for (const c of colores) expect(c).toMatch(/^#[0-9a-f]{6}$/);
    }
    // Hasta el golpe quedan dos sin pintar (la última que sale diría quién ganó), y en el golpe suma su color en su lugar.
    enElGolpeSale(antes, document.querySelectorAll(".mundo-pinto").length, NOMBRES.length);
    expect([...document.querySelectorAll(".mundo-pinto .mundo-nombre")].map((e) => e.textContent)).not.toContain("Nora Quispe");
    expect(document.querySelector<HTMLElement>(".mundo-piso-pinto")?.style.getPropertyValue("--gana")).toMatch(/^#[0-9a-f]{6}, #[0-9a-f]{6}$/);
    correr(8);
    expect(listo).toBe(1);
  });

  it("en el Guajojó quien se duerme no se va: queda acostado en su lugar, y quien gana no se distingue hasta el golpe", async () => {
    const { mundoShow } = await import("./index");
    await mundoShow("guajojo", NOMBRES, [2], beacon, () => undefined);
    let duermen = 0;
    const antes: number[] = [];
    for (let t = 0; t < 90 && !document.querySelector(".mundo-ganador"); t += 0.1) {
      correr(0.1);
      if (document.querySelector(".mundo-ganador")) break;
      expect(nombresALaVista()).toEqual(NOMBRES);
      const ahora = [...document.querySelectorAll(".mundo-duerme .mundo-nombre")].map((e) => e.textContent);
      expect(ahora.length).toBeGreaterThanOrEqual(duermen);
      expect(ahora).not.toContain("Nora Quispe");
      duermen = ahora.length;
      antes.push(duermen);
    }
    enElGolpeSale(antes, document.querySelectorAll(".mundo-duerme").length, NOMBRES.length);
    expect(nombresALaVista()).toEqual(NOMBRES);
    expect([...document.querySelectorAll(".mundo-duerme .mundo-nombre")].map((e) => e.textContent)).not.toContain("Nora Quispe");
    correr(8);
  });

  it("con más gente de la que entra, en el Guajojó quien se durmió a la vista no salta ni se cae: si hace falta su lugar se apaga ahí, y quien gana termina a la vista", async () => {
    vi.stubGlobal("innerWidth", 390);
    vi.stubGlobal("innerHeight", 844);
    const { mundoShow } = await import("./index");
    const muchos = Array.from({ length: 69 }, (_, i) => `Persona ${i + 1}`);
    await mundoShow("guajojo", muchos, [2], beacon, () => undefined);
    correr(0.5);
    const caben = nombresALaVista().length;
    expect(caben).toBeLessThan(40);
    const lugares = new Map<string, string>();
    let dormidos = 0, llego = false;
    const antes: number[] = [];
    for (let t = 0; t < 90 && !document.querySelector(".mundo-ganador"); t += 0.1) {
      const enVela = new Set([...document.querySelectorAll(".mundo-p:not(.mundo-duerme):not(.mundo-sale) .mundo-nombre")].map((e) => e.textContent));
      correr(0.1);
      if (document.querySelector(".mundo-ganador")) break;
      // Nadie se va con la caída, y nadie se va recién dormido.
      expect(document.querySelectorAll(".mundo-sale:not(.mundo-duerme)")).toHaveLength(0);
      for (const e of document.querySelectorAll(".mundo-sale .mundo-nombre")) expect(enVela.has(e.textContent)).toBe(false);
      expect(nombresALaVista()).toHaveLength(caben);
      // Quien ya estaba no se mueve de su lugar.
      for (const e of document.querySelectorAll<HTMLElement>(".mundo-p:not(.mundo-sale)")) {
        const quien = e.textContent ?? "";
        expect(lugares.get(quien) ?? e.style.transform).toBe(e.style.transform);
        lugares.set(quien, e.style.transform);
      }
      dormidos = document.querySelectorAll(".mundo-duerme:not(.mundo-sale)").length;
      antes.push(dormidos);
      const estaElla = nombresALaVista().includes("Persona 3");
      if (llego) expect(estaElla).toBe(true);
      llego ||= estaElla;
    }
    expect(llego).toBe(true);
    // Al final la pantalla sigue llena: quien gana, y los demás durmiendo.
    enElGolpeSale(antes, document.querySelectorAll(".mundo-duerme:not(.mundo-sale)").length, caben);
    expect(nombresALaVista()).toHaveLength(caben);
    expect(nombresALaVista()).toContain("Persona 3");
    correr(8);
  });

  it("van todos con su muñeco o todos con su figura, con el personaje que tienen en la lista cerrada", async () => {
    const [{ mundoShow }, { contarLaListaCerrada }, { quienEsQuien }, { skipGame }] = await Promise.all([import("./index"), import("../../lista-cerrada"), import("../../quien-es-quien"), import("../overlay")]);
    // La lista entera va en otro orden y con quien ya ganó: el personaje sale de ella y no de la que recibe el juego.
    const cerrada = ["Olga Mita", ...[...NOMBRES].reverse()], copias: unknown[] = [], suya = quienEsQuien(cerrada).clave;
    HTMLCanvasElement.prototype.getContext = (() => new Proxy({} as Record<string, unknown>, {
      get: (o, k: string) => o[k] ?? (k === "drawImage" ? (que: unknown) => void copias.push(que) : k === "measureText" ? (t: string) => ({ width: t.length * 10 }) : () => undefined),
      set: (o, k: string, v) => ((o[k] = v), true),
    })) as never;
    contarLaListaCerrada(() => cerrada);
    try {
      for (const falta of [true, false]) {
        banco.hechos = new Set(NOMBRES.slice(falta ? 1 : 0).map((n) => String(suya(n))));
        copias.length = 0;
        await mundoShow("sapo", NOMBRES, [2], beacon, () => undefined);
        correr(0.5);
        expect(copias.length > 0, `falta uno: ${falta}`).toBe(!falta);
        skipGame();
        skipGame();
        correr(8);
      }
    } finally {
      contarLaListaCerrada(() => null);
      banco.hechos.clear();
    }
  });

  /** Una página que dibuja y dice que sus imágenes están listas. `falla` dice qué no se puede pintar: ahí lanza, como el navegador. */
  function conLienzo(falla: (que: unknown) => boolean): { pintado: unknown[]; siluetas: () => number } {
    const pintado: unknown[] = [], rellenos: unknown[] = [];
    vi.stubGlobal("Path2D", class { constructor(readonly traza: string) {} });
    vi.spyOn(HTMLImageElement.prototype, "complete", "get").mockReturnValue(true);
    vi.spyOn(HTMLImageElement.prototype, "naturalWidth", "get").mockReturnValue(480);
    HTMLCanvasElement.prototype.getContext = (() => new Proxy({} as Record<string, unknown>, {
      get: (o, k: string) => o[k] ?? (k === "drawImage" ? (que: unknown) => {
        if (falla(que)) throw new DOMException("The HTMLImageElement provided is in the 'broken' state.", "InvalidStateError");
        pintado.push(que);
      } : k === "fill" ? (que: unknown) => void rellenos.push(que) : k === "measureText" ? (t: string) => ({ width: t.length * 10 }) : () => undefined),
      set: (o, k: string, v) => ((o[k] = v), true),
    })) as never;
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    return { pintado, siluetas: () => rellenos.filter((x) => (x as { traza?: string } | undefined)?.traza === SILUETAS.anima).length };
  }

  it.each([
    ["la imagen de la llama rota", "race", (que: unknown) => que instanceof HTMLImageElement],
    ["la llama y los retratos rotos", "race", () => true],
    ["los retratos rotos", "sapo", () => true],
  ] as const)("con %s, el juego llega hasta el final y se ve a quien ganó", async (_, juego, falla) => {
    const { mundoShow } = await import("./index"), { siluetas } = conLienzo(falla);
    banco.hechos = new Set((await import("../../quien-es-quien")).clavesDeLasLineas(NOMBRES).map(String));
    try {
      let listo = 0, corono = "", figuras = 0;
      await mundoShow(juego, NOMBRES, [2], beacon, () => listo++);
      correr(0.5);
      expect(nombresALaVista()).toEqual(NOMBRES);
      // En la carrera, cada quien sobre la silueta de su llama.
      if (juego === "race") expect(siluetas()).toBeGreaterThanOrEqual(NOMBRES.length);
      for (let t = 0; t < 90 && !listo; t += 0.25) {
        correr(0.25);
        corono ||= document.querySelector(".mundo-ganador")?.textContent ?? "";
        figuras ||= document.querySelectorAll(".mundo-figuras canvas").length;
      }
      expect([corono, figuras, listo]).toEqual(["Nora Quispe", 1, 1]);
    } finally {
      banco.hechos.clear();
    }
  });

  it("la llama y el fondo que no bajaron se piden otra vez, y entran con el juego ya empezado", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      const pedidas: HTMLImageElement[] = [], Suya = Image;
      vi.stubGlobal("Image", class { constructor() { const i = new Suya(); pedidas.push(i); return i; } });
      const { mundoShow } = await import("./index");
      vi.spyOn(Math, "random").mockReturnValue(0);
      const { pintado, siluetas } = conLienzo(() => false), ancho = vi.spyOn(HTMLImageElement.prototype, "naturalWidth", "get").mockReturnValue(0);
      const anotar = vi.spyOn(HTMLImageElement.prototype, "src", "set");
      await mundoShow("race", NOMBRES, [2], beacon, () => undefined);
      const llamas = pedidas.filter((i) => i.src.includes("/llama/")), fondo = document.querySelector<HTMLImageElement>(".mundo-fondo") as HTMLImageElement, todas = [...llamas, fondo];
      expect(llamas).toHaveLength(2);
      for (const i of todas) i.dispatchEvent(new Event("error"));
      expect(fondo.style.visibility).toBe("hidden");
      const antes = siluetas();
      expect(antes).toBeGreaterThanOrEqual(NOMBRES.length);
      anotar.mockClear();
      vi.advanceTimersByTime(2_999);
      expect(anotar).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      expect(anotar).toHaveBeenCalledTimes(3);
      // Tampoco bajó: se espera más, o a que vuelva la conexión.
      for (const i of todas) i.dispatchEvent(new Event("error"));
      vi.advanceTimersByTime(14_999);
      expect(anotar).toHaveBeenCalledTimes(3);
      dispatchEvent(new Event("online"));
      expect(anotar).toHaveBeenCalledTimes(6);
      pintado.length = 0;
      ancho.mockReturnValue(480);
      for (const i of todas) i.dispatchEvent(new Event("load"));
      expect(fondo.style.visibility).toBe("");
      expect(pintado.some((x) => llamas.includes(x as HTMLImageElement))).toBe(true);
      expect(siluetas()).toBe(antes);
    } finally {
      vi.useRealTimers();
    }
  });

  it("si el juego se cierra con su fondo sin bajar, no lo pide más ni deja la escena guardada", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      const { crearMundo } = await import("./vista"), m = crearMundo(estadio(), { juego: "sapo", nombres: NOMBRES, ganadores: [2], oscuro: true, semilla: 7 });
      const fondo = document.querySelector(".mundo-fondo") as HTMLImageElement;
      fondo.dispatchEvent(new Event("error"));
      const pedir = vi.spyOn(HTMLImageElement.prototype, "src", "set");
      m.soltar();
      // Aunque vuelva a la página: ya nadie se acuerda de él.
      document.body.append(fondo);
      vi.advanceTimersByTime(600_000);
      dispatchEvent(new Event("online"));
      expect(pedir).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("no vuelve a elegir a quiénes se ve si nadie salió: en un equipo sin WebGL, ordenar la lista en cada cuadro es caro", async () => {
    const ronda = await vi.importActual<typeof import("./ronda")>("./ronda"), elige = vi.fn(ronda.seVen);
    vi.doMock("./ronda", () => ({ ...ronda, seVen: elige }));
    try {
      const { crearMundo } = await import("./vista"), nombres = Array.from({ length: 200 }, (_, i) => `Persona ${i + 1}`), todos = nombres.map((_, i) => i);
      const m = crearMundo(estadio(), { juego: "bolillas", nombres, ganadores: [3], oscuro: true, semilla: 7, pinta: () => "#112233" });
      const pocos = todos.slice(0, 5);
      for (let i = 0; i < 60; i++) m.poner({ siguen: todos });
      // Con más gente de la que entra no sobra ningún lugar: no hay nada que elegir entre quienes salieron.
      expect(elige).toHaveBeenCalledTimes(1);
      expect(document.querySelector(".mundo-pinto")).toBeNull();
      for (let i = 0; i < 60; i++) m.poner({ siguen: pocos });
      expect(elige).toHaveBeenCalledTimes(3);
      expect(document.querySelectorAll(".mundo-pinto").length).toBeGreaterThan(0);
      m.soltar();
    } finally {
      vi.doUnmock("./ronda");
    }
  });

  it("en Bolillas, con más gente de la que entra, quien sale y estaba a la vista se queda y toma su color: nadie que salió antes le saca el lugar", async () => {
    const { crearMundo } = await import("./vista"), nombres = Array.from({ length: 200 }, (_, i) => `Persona ${i + 1}`);
    const m = crearMundo(estadio(), { juego: "bolillas", nombres, ganadores: [3], oscuro: true, semilla: 7, pinta: () => "#112233" });
    const seVen = (cuales = ""): string[] => [...document.querySelectorAll(`.mundo-p${cuales}:not(.mundo-sale) .mundo-nombre`)].map((e) => e.textContent ?? "");
    let siguen = nombres.map((_, i) => i);
    m.poner({ siguen });
    const caben = seVen().length;
    expect(caben).toBeLessThan(200);
    let miradas = 0;
    // Salen de a uno, empezando por el último de la lista, y al final queda quien ganó.
    for (const sale of [...siguen].reverse().filter((i) => i !== 3)) {
      const antes = seVen(), pintadas = seVen(".mundo-pinto"), entraban = siguen.length < caben;
      siguen = siguen.filter((i) => i !== sale);
      m.poner({ siguen });
      if (!entraban) continue;
      miradas++;
      expect(antes).toContain(nombres[sale]);
      expect(seVen(".mundo-pinto"), `sale ${nombres[sale]}`).toEqual(expect.arrayContaining([...pintadas, nombres[sale]]));
      expect(seVen()).toHaveLength(caben);
    }
    expect(miradas).toBeGreaterThan(5);
    m.soltar();
  });

  it("en la carrera cada quien va en su llama, con el piso que pasa por debajo; los otros juegos quedan como estaban", async () => {
    const { crearMundo } = await import("./vista"), siguen = NOMBRES.map((_, i) => i);
    for (const juego of ["race", "sapo", "trompo", "pinata", "wheel", "guajojo", "toborochi", "bolillas"]) {
      const corren = juego === "race", m = crearMundo(estadio(), { juego, nombres: NOMBRES, ganadores: [2], oscuro: true, semilla: 7 });
      m.poner({ siguen, adelante: corren ? 4 : null });
      expect(document.querySelector(".mundo-llamas") !== null, juego).toBe(corren);
      expect(document.querySelectorAll(".mundo-suelo"), juego).toHaveLength(corren ? 2 : 0);
      expect(document.querySelectorAll(".mundo-polvo"), juego).toHaveLength(corren ? NOMBRES.length : 0);
      const c = document.querySelector<HTMLCanvasElement>(".mundo-p .mundo-fig") as HTMLCanvasElement;
      // La llama con quien la monta es más alta que ancha. Los demás van en su cuadrado.
      expect(c.width < c.height, juego).toBe(corren);
      m.soltar();
    }
  });

  it("en la carrera, quien va adelante sale del plan, y nadie que no siga ni ninguna cabeza tapa un nombre", async () => {
    const { crearMundo } = await import("./vista"), nombres = Array.from({ length: 24 }, (_, i) => `Persona ${i + 1}`), siguen = nombres.map((_, i) => i);
    const m = crearMundo(estadio(), { juego: "race", nombres, ganadores: [9], oscuro: true, semilla: 7 });
    const caja = (i: number): HTMLElement => [...document.querySelectorAll<HTMLElement>(".mundo-p")].find((e) => e.textContent?.replace(/\s+/g, " ") === nombres[i]) as HTMLElement;
    const altura = (e: HTMLElement): number => Number(/, ([\d.]+)px\)/.exec(e.style.transform)?.[1]), capa = (e: HTMLElement): number => Number(e.style.zIndex);
    m.poner({ siguen, adelante: 4 });
    expect([...document.querySelectorAll(".mundo-va")]).toEqual([caja(4)]);
    const todas = [...document.querySelectorAll<HTMLElement>(".mundo-p")];
    for (const a of todas) for (const b of todas) if (altura(a) < altura(b) - 1) expect(capa(a)).toBeGreaterThan(capa(b));
    m.poner({ siguen: siguen.filter((i) => i !== 4), adelante: null });
    expect(document.querySelector(".mundo-va")).toBeNull();
    expect(caja(4).classList.contains("mundo-sale")).toBe(true);
    expect(capa(caja(4))).toBe(0);
    // Quien gana no tiene nada distinto hasta el golpe.
    const como = (i: number): string => caja(i).className.replace("mundo-entra", "").trim();
    expect(new Set(siguen.filter((i) => i !== 4 && caja(i)).map(como)).size).toBe(1);
    m.coronar();
    expect(document.querySelectorAll(".mundo-figuras .mundo-fig")).toHaveLength(1);
    m.soltar();
  });

  it("saltar lleva derecho a quien ganó, y cierra igual", async () => {
    const [{ mundoShow }, { skipGame }] = await Promise.all([import("./index"), import("../overlay")]);
    let listo = 0;
    await mundoShow("trompo", NOMBRES, [5, 1], beacon, () => listo++);
    correr(1);
    skipGame();
    const cartel = [...document.querySelectorAll(".mundo-uno-de-varios")].map((e) => e.textContent);
    expect(cartel).toEqual(["1. Eva Soliz", "2. Beto Rojas"]);
    expect(document.getElementById("commentary")?.textContent).toContain("Eva Soliz");
    // El cartel ya dice quién ganó: la caja del relator no lo tapa, y se va con el show.
    expect(estadio().classList.contains("mundo-corona")).toBe(true);
    skipGame();
    correr(6);
    expect(listo).toBe(1);
    expect(estadio().classList.contains("mundo-corona")).toBe(false);
  });

  it("la palabra de la sala sale grande en la escena, el relator calla y el lector la oye", async () => {
    const { mundoShow } = await import("./index");
    let listo = 0;
    await mundoShow("guajojo", NOMBRES, [4], beacon, () => listo++);
    const dichas = new Set<string>();
    for (let t = 0; t < 90 && !document.querySelector(".mundo-ganador"); t += 0.1) {
      correr(0.1);
      const p = document.querySelector(".mundo-palabra");
      if (p && !dichas.has(p.textContent ?? "")) {
        dichas.add(p.textContent ?? "");
        expect(document.getElementById("commentary")?.textContent).toBe("");
        expect(document.getElementById("commentary-sr")?.textContent?.toUpperCase()).toBe(p.textContent);
      }
      // Antes de que se corone no queda una sola despierta, ni el contador lo dice.
      if (!document.querySelector(".mundo-ganador")) expect(document.querySelectorAll(".mundo-p:not(.mundo-duerme)").length).toBeGreaterThan(1);
    }
    expect(dichas.size).toBeGreaterThan(0);
    expect(document.querySelector(".mundo-palabra")).toBeNull();
    correr(8);
    expect(listo).toBe(1);
  });

  it("ninguna línea pide el golpe de la música antes de que se vea quién gana, tampoco con muchos premios", async () => {
    const calor = vi.fn();
    vi.doMock("../../music", async (de) => ({ ...(await de<object>()), musicCue: calor }));
    try {
      const { mundoShow } = await import("./index");
      const muchos = Array.from({ length: 30 }, (_, i) => `Persona ${i + 1}`);
      await mundoShow("toborochi", muchos, [2, 5, 7, 11, 13, 17, 19, 23], beacon, () => undefined);
      const antes: number[] = [];
      const corono = (): boolean => document.getElementById("race-canvas")?.dataset.corona !== undefined;
      for (let t = 0; t < 90 && !corono(); t += 0.1) {
        correr(0.1);
        if (!corono()) antes.push(...calor.mock.calls.splice(0).map(([c]) => c as number));
      }
      expect(antes.length).toBeGreaterThan(5);
      expect(Math.max(...antes)).toBeLessThan(0.99);
      expect(calor.mock.calls.at(-1)?.[0]).toBe(1);
      correr(8);
    } finally {
      vi.doUnmock("../../music");
    }
  });

  it("si salen juntos los que faltaban, el cartel sigue la cuenta de los que ya salieron", async () => {
    const [{ mundoShow }, { skipGame }, { setNumerosDelShow }] = await Promise.all([import("./index"), import("../overlay"), import("../../state")]);
    setNumerosDelShow([3, 4, 5]);
    await mundoShow("trompo", NOMBRES, [5, 1, 0], beacon, () => undefined);
    correr(1);
    skipGame();
    expect([...document.querySelectorAll(".mundo-uno-de-varios")].map((e) => e.textContent)).toEqual(["3. Eva Soliz", "4. Beto Rojas", "5. Ana Flores"]);
    setNumerosDelShow(null);
  });

  it("la carrera, que espera el golpe con su foto de llegada, dice qué está pasando y no nombra a nadie, termine como termine la recta", async () => {
    const { mundoShow } = await import("./index");
    for (const azar of ["5ab3c1d2", "1c0ffee0", "9d41e7b3", "07f2a6c8"]) {
      let listo = 0, dicho = "";
      await mundoShow("race", NOMBRES, [2], { ...beacon, randomness: azar.repeat(8) }, () => listo++);
      for (let t = 0; t < 90 && !document.querySelector(".mundo-ganador"); t += 0.1) {
        dicho = document.getElementById("commentary")?.textContent ?? "";
        correr(0.1);
      }
      expect(dicho, azar).toBe("¡Foto finish!");
      correr(8);
      expect(listo).toBe(1);
    }
  });

  it("con movimiento reducido no hay show: va al resultado", async () => {
    reducido = true;
    const { mundoShow } = await import("./index");
    let listo = 0;
    await mundoShow("sapo", NOMBRES, [0], beacon, () => listo++);
    expect(listo).toBe(1);
    expect(document.querySelector(".mundo-show")).toBeNull();
  });

  it("en un celular chico del en vivo la primera fila no tapa cuántos quedan: el contador sube con el mismo alto que mira la fila (#955)", async () => {
    const { crearMundo } = await import("./vista");
    vi.stubGlobal("innerWidth", 320);
    vi.stubGlobal("innerHeight", 560);
    const alto = vi.spyOn(Element.prototype, "clientHeight", "get"), ancho = vi.spyOn(Element.prototype, "clientWidth", "get").mockReturnValue(320);
    const sube = (h: number): boolean | undefined => {
      alto.mockReturnValue(h);
      const m = crearMundo(estadio(), { juego: "sapo", nombres: NOMBRES, ganadores: [2], oscuro: true, semilla: 7 });
      m.poner({ siguen: [0, 1, 2, 3] });
      const baja = document.querySelector(".mundo-show")?.classList.contains("mundo-baja");
      m.soltar();
      return baja;
    };
    // La pantalla mide 560, y con el nombre de quien mira abajo a esta capa le quedan 476.
    expect([sube(476), sube(560)]).toEqual([true, false]);
    const css = readFileSync("src/games/mundo/mundo.css", "utf8");
    expect(css).toMatch(/\.mundo-baja \.mundo-cuenta \{ top: 17px/);
    expect(css).not.toMatch(/max-height: *519px/);
    ancho.mockRestore();
  });

  it("el mundo quieto es el del celular de quien pidió menos movimiento: la pantalla de la sala festeja igual (#955)", async () => {
    reducido = true;
    const [{ crearMundo }, { setMiraEnSuCelular }] = await Promise.all([import("./vista"), import("../../solo-mirar")]);
    const quieto = (enSuCelular: boolean): boolean | undefined => {
      setMiraEnSuCelular(enSuCelular);
      const m = crearMundo(estadio(), { juego: "sapo", nombres: NOMBRES, ganadores: [2], oscuro: true, semilla: 7 }), es = document.querySelector(".mundo-show")?.classList.contains("mundo-tranquilo");
      m.soltar();
      return es;
    };
    expect([quieto(true), quieto(false)]).toEqual([true, false]);
    // Lo que el sistema apaga por su cuenta alcanza también a la sala: ahí no van el papel picado, los rayos ni quien gana.
    const css = readFileSync("src/games/mundo/mundo.css", "utf8"), porSuCuenta = css.split("@media (prefers-reduced-motion: reduce) {").slice(1).map((x) => x.split(/\r?\n\}/)[0]).join();
    expect(porSuCuenta).not.toMatch(/mundo-(?:papel|rayos|figuras|podio|cartel|show)/);
    expect(css).toMatch(/\.mundo-tranquilo :is\([^)]*\.mundo-papel\)/);
  });

  it("en el celular de quien mira no pasa del momento decisivo hasta que la sala llega", async () => {
    const [{ mundoShow }, hora] = await Promise.all([import("./index"), import("../en-hora")]);
    hora.pedirHorario({ inicio: ahora, retener: true, alcanzar: true });
    let listo = 0;
    await mundoShow("pinata", NOMBRES, [3], beacon, () => listo++);
    correr(80);
    expect(listo).toBe(0);
    expect(document.querySelector(".mundo-ganador")).toBeNull();
    expect(nombresALaVista().length).toBeGreaterThan(1);
    // Corona a su propio tiempo: ni la sala ni el celular dan por hecho que van a la par.
    expect(hora.estadoDelShow()?.aSuTiempo).toBe(true);
    hora.soltarElFinal();
    correr(15);
    expect(listo).toBe(1);
  });

  it.each([["pinata", [3]], ["race", [3]], ["toborochi", [3, 5]]] as const)("en el en vivo, %s espera justo antes de que se vea quién gana, no en su momento decisivo, y un rato antes avisa", async (juego, ganan) => {
    const [{ mundoShow }, hora, { rondaDelJuego }, { sembrar, semillaDe }] = await Promise.all([import("./index"), import("../en-hora"), import("./de-los-juegos"), import("../pixi/kit/azar")]);
    const ronda = await rondaDelJuego(juego, NOMBRES, ganan, beacon, sembrar(semillaDe(beacon.randomness)));
    const dice: [string, number][] = [], anota = (que: string): void => void dice.push([que, ahora - empezo]);
    let puede = false, listo = 0;
    const empezo = ahora;
    hora.pedirHorario({ inicio: ahora, alcanzar: true, yaSePuede: () => puede }, { alAcercarse: () => anota("cerca"), alEsperarEnElBorde: (en) => anota(en ? "espera" : "sigue") });
    await mundoShow(juego, NOMBRES, ganan, beacon, () => listo++);
    correr(90);
    const { paceFactor } = await import("../../state"), borde = (ronda.seVe ?? ronda.duracion) * paceFactor() * 1000;
    expect(dice.map(([que]) => que)).toEqual(["cerca", "espera"]);
    expect(Math.abs((dice[1]?.[1] ?? 0) - borde)).toBeLessThan(200);
    expect((dice[1]?.[1] ?? 0) - (dice[0]?.[1] ?? 0)).toBeGreaterThan(800);
    expect(nombresALaVista().length).toBeGreaterThan(ganan.length);
    expect([listo, document.querySelector(".mundo-ganador")]).toEqual([0, null]);
    puede = true;
    correr(15);
    expect(listo).toBe(1);
  });

  it("en el Toborochi con varios premios, quien gana se ve cuando quedan solos arriba, bastante antes del golpe: el celular que se quedó atrás llega a verlo (#955)", async () => {
    const [{ mundoShow }, hora, { rondaDelJuego }, { sembrar, semillaDe }] = await Promise.all([import("./index"), import("../en-hora"), import("./de-los-juegos"), import("../pixi/kit/azar")]);
    const ganan = [3, 5], ronda = await rondaDelJuego("toborochi", NOMBRES, ganan, beacon, sembrar(semillaDe(beacon.randomness)));
    expect(ronda.siguen((ronda.quedanSolos as number) - 0.11).length).toBeGreaterThan(ganan.length);
    expect([...ronda.siguen(ronda.quedanSolos as number)]).toEqual(ganan);
    expect((await rondaDelJuego("toborochi", NOMBRES, [3], beacon, sembrar(semillaDe(beacon.randomness)))).quedanSolos).toBeUndefined();
    const inicio = ahora;
    hora.pedirHorario({ inicio, alcanzar: true });
    await mundoShow("toborochi", NOMBRES, ganan, beacon, () => undefined);
    correr(5);
    const e = hora.estadoDelShow();
    expect((e?.falta ?? 0) - (e?.faltaParaVerse ?? 0)).toBeGreaterThan(2);
    // Se queda atrás: la sala ya va por el golpe.
    hora.ponerElHorario(inicio - ((e?.falta ?? 0) - 1) * 1000);
    correr(1);
    expect(nombresALaVista().length).toBeGreaterThan(ganan.length);
    const faltan = hora.estadoDelShow()?.faltaParaVerse ?? 0;
    expect(faltan).toBeGreaterThan(2);
    expect(faltan).toBeLessThan(3.6);
  });

  it.each([["pinata", [3]], ["race", [3]]] as const)("%s dice cuánto le falta para que se vea quién gana: si la sala lo saltó, el celular corre hasta cuatro segundos antes (#955)", async (juego, ganan) => {
    const [{ mundoShow }, hora] = await Promise.all([import("./index"), import("../en-hora")]);
    const inicio = ahora;
    let corono = 0;
    hora.pedirHorario({ inicio, alcanzar: true }, { alCoronar: () => (corono = ahora) });
    await mundoShow(juego, NOMBRES, ganan, beacon, () => undefined);
    correr(5);
    const falta = hora.estadoDelShow()?.falta ?? 0;
    expect(falta).toBeGreaterThan(6);
    hora.ponerElHorario(inicio - (falta - 4) * 1000);
    const salto = ahora;
    correr(15);
    expect(Math.abs(corono - salto - 4_000)).toBeLessThan(400);
  });

  it("con poca gente, en los juegos sin su plan aparte, corona a la vez que la sala y no antes", async () => {
    const [{ mundoShow }, { segundosDelShow }, { WINNER_HOLD }, hora] = await Promise.all([import("./index"), import("../../state"), import("../overlay"), import("../en-hora")]);
    const corono = (): boolean => document.getElementById("race-canvas")?.dataset.corona !== undefined;
    for (const juego of ["wheel", "trompo", "pinata", "sapo"] as const) for (const tarde of [0, 12]) {
      // Lo de la sala, sin la tarjeta ni la cuenta. Ella corona tres segundos antes de cerrarse.
      const dura = segundosDelShow("normal", juego, 3, 1, true) - 3.5 - 3, empezo = ahora;
      let listo = 0;
      // Quien llega tarde entra por donde va, en la misma hora. Nadie entra con menos de doce segundos por delante (`ui/donde-va.ts`).
      hora.pedirHorario({ inicio: empezo - tarde * 1000, alcanzar: true });
      await mundoShow(juego, NOMBRES.slice(0, 3), [1], beacon, () => listo++, dura);
      let t = tarde;
      for (; t < 90 && !corono(); t += 0.1) correr(0.1);
      expect(t, `${juego}, ${tarde}`).toBeGreaterThan(dura - WINNER_HOLD - 0.4);
      expect(t, `${juego}, ${tarde}`).toBeLessThan(dura - WINNER_HOLD + 0.6);
      correr(10);
      expect(listo).toBe(1);
    }
  });

  it("dura lo mismo a 60 y a 8 cuadros por segundo", async () => {
    const duran: number[] = [];
    for (const porSegundo of [60, 8]) {
      const { mundoShow } = await import("./index");
      const t0 = ahora;
      let fin = 0;
      await mundoShow("sapo", NOMBRES, [2], beacon, () => (fin = ahora));
      while (!fin && ahora - t0 < 90_000) correr(0.5, porSegundo);
      duran.push((fin - t0) / 1000);
    }
    expect(Math.abs((duran[0] as number) - (duran[1] as number))).toBeLessThan(0.6);
  });
});

describe("el mundo con la sala a una hora fija", () => {
  it("si el plan del juego no llega, no lo espera más de lo que falta para la hora", async () => {
    vi.doMock("../pixi/guajojo-plan", () => new Promise(() => undefined));
    const esperas = vi.spyOn(globalThis, "setTimeout");
    const [{ mundoShow }, hora] = await Promise.all([import("./index"), import("../en-hora")]);
    // El 3D ya gastó su segundo.
    hora.pedirHorario({ inicio: ahora - 1000 });
    await mundoShow("guajojo", NOMBRES, [4], beacon, () => undefined);
    const ms = esperas.mock.calls.map((c) => c[1]);
    expect(ms).toContain(200);
    expect(ms).not.toContain(3000);
    expect(document.querySelector(".mundo-show")).not.toBeNull();
    vi.doUnmock("../pixi/guajojo-plan");
  });

  /** El show pedido con hora y todavía esperando su plan. `llega` lo suelta: sin plan va la ronda propia. */
  async function esperandoElPlan(horario: Horario, done: () => void = () => undefined) {
    let falla: (e: Error) => void = () => undefined;
    const plan = new Promise<never>((_, mal) => (falla = mal));
    vi.doMock("./de-los-juegos", async (orig) => {
      const real = await orig<typeof import("./de-los-juegos")>();
      return { ...real, rondaDelJuego: async (...a: Parameters<typeof real.rondaDelJuego>) => plan.catch(() => real.rondaDelJuego("sapo", a[1], a[2], a[3], a[4])) };
    });
    const [{ mundoShow }, hora] = await Promise.all([import("./index"), import("../en-hora")]);
    hora.pedirHorario(horario);
    const show = mundoShow("guajojo", NOMBRES, [4], beacon, done);
    vi.doUnmock("./de-los-juegos");
    return { hora, llega: () => (falla(new Error("sin plan")), show) };
  }

  it("el cierre que se pide mientras se espera el plan no se pierde: el show no se llega a ver y avisa una vez", async () => {
    let listo = 0;
    const { hora, llega } = await esperandoElPlan({ inicio: ahora, retener: true, alcanzar: true }, () => listo++);
    // El celular vio que lo grabado no es lo que calculó.
    hora.cerrarElShow();
    await llega();
    await Promise.resolve();
    expect(listo).toBe(1);
    expect(document.querySelector(".mundo-show")).toBeNull();
    expect(estadio().style.display).toBe("none");
    correr(90);
    expect(listo).toBe(1);
  });

  it("la hora que se corrige mientras se espera el plan es la que sigue el juego", async () => {
    const { hora, llega } = await esperandoElPlan({ inicio: ahora, retener: true, alcanzar: true });
    const deVerdad = ahora + 4_000;
    hora.ponerElHorario(deVerdad);
    await llega();
    expect(hora.estadoDelShow()?.inicio).toBe(deVerdad);
    correr(0.1);
    expect(hora.estadoDelShow()?.tardeAlArrancar).toBeLessThan(-3);
  });
});

describe("el relevo a mitad del show", () => {
  it("entra con quienes siguen en ese instante, sigue sus salidas y corona a quien ganó; al cerrar no deja nada", async () => {
    const [{ relevoDelEstadio }, siguen] = await Promise.all([import("./relevo"), import("./siguen")]);
    const r = relevoDelEstadio(estadio(), true, beacon.randomness);
    r.gente(NOMBRES, [2]);
    let quedan = [0, 2, 4, 7];
    siguen.anotarQuienesSiguen(() => ({ forma: "de-pie", quienes: quedan }));
    r.cuadro();
    expect(document.querySelector(".mundo-show")).toBeNull();
    r.entrar();
    expect(estadio().dataset.motor).toBe("mundo");
    await vi.waitFor(() => expect(document.querySelector(".mundo-show")).not.toBeNull());
    expect(nombresALaVista()).toEqual(["Ana Flores", "Nora Quispe", "Leo Mamani", "Mia Paz"]);
    quedan = [2, 7];
    ahora += 1000;
    r.cuadro();
    expect(nombresALaVista()).toEqual(["Nora Quispe", "Mia Paz"]);
    r.palabra("¡Quietos!");
    expect(document.querySelector(".mundo-palabra")?.textContent).toBe("¡QUIETOS!");
    r.coronar();
    expect(document.querySelector(".mundo-palabra")).toBeNull();
    expect(document.querySelector(".mundo-ganador")?.textContent).toBe("Nora Quispe");
    r.soltar();
    expect(document.querySelector(".mundo-show")).toBeNull();
    expect(siguen.quienesSiguen()).toBeNull();
  });

  it("en Bolillas, quien ya salió sigue ahí con el color de su canica, como si el mundo hubiera estado desde el principio", async () => {
    const [{ relevoDelEstadio }, siguen] = await Promise.all([import("./relevo"), import("./siguen")]);
    const r = relevoDelEstadio(estadio(), true, beacon.randomness);
    r.gente(NOMBRES, [2]);
    siguen.anotarQuienesSiguen(() => ({ forma: "de-pie", quienes: [2, 5], pinta: (i) => `#00000${i}` }));
    r.entrar();
    await vi.waitFor(() => expect(document.querySelector(".mundo-show")).not.toBeNull());
    expect(nombresALaVista().sort()).toEqual([...NOMBRES].sort());
    const colores = [...document.querySelectorAll<HTMLElement>(".mundo-pinto")].map((e) => e.style.getPropertyValue("--pinta"));
    expect(colores).toEqual(["#000000", "#000001", "#000003", "#000004", "#000006", "#000007"]);
    r.soltar();
  });

  it("quien ya salió y se queda pasa al fondo: quienes siguen se encuentran de un vistazo", async () => {
    const { crearMundo } = await import("./vista"), css = document.createElement("style");
    css.textContent = readFileSync("src/games/mundo/mundo.css", "utf8");
    document.head.append(css);
    const m = crearMundo(estadio(), { juego: "bolillas", nombres: NOMBRES, ganadores: [2], oscuro: true, semilla: 7, pinta: () => "#112233" });
    m.poner({ siguen: [2, 5] });
    const tenue = (cual: string): number => Number(getComputedStyle(document.querySelector(cual) as Element).opacity || 1);
    expect(document.querySelectorAll(".mundo-pinto")).toHaveLength(NOMBRES.length - 2);
    expect(tenue(".mundo-pinto .mundo-cuerpo")).toBeLessThan(0.7);
    expect(tenue(".mundo-pinto .mundo-nombre")).toBeLessThan(0.9);
    for (const parte of ["cuerpo", "nombre"]) expect(tenue(`.mundo-p:not(.mundo-pinto) .mundo-${parte}`)).toBe(1);
    m.soltar();
    css.remove();
  });

  it("en el Guajojó, quien se durmió sigue en su lugar, dormido: no desaparece porque se cortó el 3D", async () => {
    const [{ relevoDelEstadio }, siguen] = await Promise.all([import("./relevo"), import("./siguen")]);
    estadio().dataset.juego = "guajojo";
    const r = relevoDelEstadio(estadio(), true, beacon.randomness);
    r.gente(NOMBRES, [2]);
    let quedan = [0, 2, 4, 7];
    siguen.anotarQuienesSiguen(() => ({ forma: "de-pie", quienes: quedan }));
    r.entrar();
    await vi.waitFor(() => expect(document.querySelector(".mundo-show")).not.toBeNull());
    expect(nombresALaVista()).toEqual(NOMBRES);
    expect(document.querySelectorAll(".mundo-duerme")).toHaveLength(4);
    quedan = [2, 7];
    ahora += 1000;
    r.cuadro();
    expect(nombresALaVista()).toEqual(NOMBRES);
    expect(document.querySelectorAll(".mundo-duerme")).toHaveLength(6);
    r.soltar();
    delete estadio().dataset.juego;
  });

  it("en el Guajojó, si quedan solo quienes ganan antes de hora, la última salida no se ve hasta el golpe", async () => {
    const [{ relevoDelEstadio }, siguen] = await Promise.all([import("./relevo"), import("./siguen")]);
    estadio().dataset.juego = "guajojo";
    const enVela = (): string[] => [...document.querySelectorAll(".mundo-p:not(.mundo-duerme) .mundo-nombre")].map((e) => e.textContent ?? "");
    // La segunda vez el 3D se corta justo ahí, sin haber visto quién estaba antes.
    for (const antesVio of [true, false]) {
      const r = relevoDelEstadio(estadio(), true, beacon.randomness);
      r.gente(NOMBRES, [2]);
      let quedan = antesVio ? [2, 7] : [2];
      siguen.anotarQuienesSiguen(() => ({ forma: "de-pie", quienes: quedan }));
      r.entrar();
      await vi.waitFor(() => expect(document.querySelector(".mundo-show")).not.toBeNull());
      quedan = [2];
      ahora += 1000;
      r.cuadro();
      expect(enVela(), `${antesVio}`).toHaveLength(2);
      expect(enVela()).toContain("Nora Quispe");
      if (antesVio) expect(enVela()).toContain("Mia Paz");
      r.coronar();
      expect(enVela()).toEqual(["Nora Quispe"]);
      expect(nombresALaVista()).toEqual(NOMBRES);
      r.soltar();
    }
    delete estadio().dataset.juego;
  });

  it("en una carrera señala a quien va adelante, y en los últimos tres segundos a nadie: no es quien más gana", async () => {
    const [{ relevoDelEstadio }, siguen] = await Promise.all([import("./relevo"), import("./siguen")]);
    const r = relevoDelEstadio(estadio(), true, beacon.randomness);
    r.gente(NOMBRES, [2]);
    let faltan = 10;
    siguen.anotarQuienesSiguen(() => ({ forma: "carrera", quienes: [4], faltan }));
    r.entrar();
    await vi.waitFor(() => expect(document.querySelector(".mundo-show")).not.toBeNull());
    expect(document.querySelector(".mundo-va")?.textContent).toContain("Leo");
    for (const f of [3, 1, 0]) {
      faltan = f;
      ahora += 1000;
      r.cuadro();
      expect(document.querySelector(".mundo-va"), `${f}`).toBeNull();
    }
    r.soltar();
  });

  it("en la carrera, quien ya salió no vuelve a aparecer ni a contarse, y no se señala a nadie que no esté", async () => {
    const [{ relevoDelEstadio }, siguen] = await Promise.all([import("./relevo"), import("./siguen")]);
    const r = relevoDelEstadio(estadio(), true, beacon.randomness);
    r.gente(NOMBRES, [2]);
    let quedan = [1, 2, 4, 7], primera = 4, sinContador = false;
    siguen.anotarQuienesSiguen(() => ({ forma: "carrera", quienes: [primera], siguen: quedan, sinContador, faltan: 10 }));
    r.entrar();
    await vi.waitFor(() => expect(document.querySelector(".mundo-show")).not.toBeNull());
    expect(nombresALaVista()).toEqual(["Beto Rojas", "Nora Quispe", "Leo Mamani", "Mia Paz"]);
    expect(document.querySelector(".mundo-cuenta b")?.textContent).toBe("4");
    expect(document.querySelector(".mundo-va")?.textContent).toContain("Leo");
    quedan = [2, 7];
    primera = 1;
    sinContador = true;
    ahora += 1000;
    r.cuadro();
    expect(nombresALaVista()).toEqual(["Nora Quispe", "Mia Paz"]);
    expect(document.querySelector(".mundo-va")).toBeNull();
    expect(document.querySelector(".mundo-cuenta.mundo-callada")).not.toBeNull();
    r.soltar();
  });

  it("el sapo, el trompo y la piñata también dicen quiénes siguen, sin que nadie los audite", async () => {
    const [{ relevoDelEstadio }, { exponerNino }] = await Promise.all([import("./relevo"), import("../pixi/nino")]);
    const r = relevoDelEstadio(estadio(), true, beacon.randomness);
    r.gente(NOMBRES, [2]);
    exponerNino({
      forma: "de-pie",
      duracion: 20,
      t: () => 9,
      verdad: () => ({ adelante: { quienes: [2, 5], lugar: "centro" }, hacia: "centro", progreso: 0.5, paso: { tipo: "nada", desde: 0 } }),
    });
    r.entrar();
    await vi.waitFor(() => expect(document.querySelector(".mundo-show")).not.toBeNull());
    expect(nombresALaVista()).toEqual(["Nora Quispe", "Eva Soliz"]);
    r.soltar();
  });

  it("si el show cierra antes de que el mundo baje, no aparece nada después", async () => {
    const { relevoDelEstadio } = await import("./relevo");
    let trae: (m: typeof import("./vista")) => void = () => undefined;
    const r = relevoDelEstadio(estadio(), true, beacon.randomness, () => new Promise((ok) => (trae = ok)));
    r.gente(NOMBRES, [2]);
    r.entrar();
    r.soltar();
    trae(await import("./vista"));
    await Promise.resolve();
    expect(document.querySelector(".mundo-show")).toBeNull();
  });
});
