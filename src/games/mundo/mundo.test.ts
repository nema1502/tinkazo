// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Beacon } from "../../state";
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

  it("en Bolillas quien sale no se va: queda en su lugar con su color a los pies, y al ganar el piso toma el de quien ganó", async () => {
    const { mundoShow } = await import("./index");
    let listo = 0, pintaron = 0;
    await mundoShow("bolillas", NOMBRES, [2], beacon, () => listo++);
    for (let t = 0; t < 90 && !document.querySelector(".mundo-ganador"); t += 0.25) {
      correr(0.25);
      if (document.querySelector(".mundo-ganador")) break;
      expect(nombresALaVista()).toEqual(NOMBRES);
      const colores = [...document.querySelectorAll<HTMLElement>(".mundo-pinto")].map((e) => e.style.getPropertyValue("--pinta"));
      expect(colores.length).toBeGreaterThanOrEqual(pintaron);
      pintaron = colores.length;
      expect(new Set(colores).size).toBe(colores.length);
      for (const c of colores) expect(c).toMatch(/^#[0-9a-f]{6}$/);
    }
    // Hasta el golpe quedan dos sin pintar: la última que sale no se ve, porque diría quién ganó. Con el golpe, todas menos quien ganó.
    expect(pintaron).toBe(NOMBRES.length - 2);
    expect(document.querySelectorAll(".mundo-pinto")).toHaveLength(NOMBRES.length - 1);
    expect([...document.querySelectorAll(".mundo-pinto .mundo-nombre")].map((e) => e.textContent)).not.toContain("Nora Quispe");
    expect(document.querySelector<HTMLElement>(".mundo-piso-pinto")?.style.getPropertyValue("--gana")).toMatch(/^#[0-9a-f]{6}, #[0-9a-f]{6}$/);
    correr(8);
    expect(listo).toBe(1);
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
      // Antes de que se corone no queda una sola a la vista, ni el contador lo dice.
      if (!document.querySelector(".mundo-ganador")) expect(nombresALaVista().length).toBeGreaterThan(1);
    }
    expect(dichas.size).toBeGreaterThan(0);
    expect(document.querySelector(".mundo-palabra")).toBeNull();
    correr(8);
    expect(listo).toBe(1);
  });

  it("con movimiento reducido no hay show: va al resultado", async () => {
    reducido = true;
    const { mundoShow } = await import("./index");
    let listo = 0;
    await mundoShow("sapo", NOMBRES, [0], beacon, () => listo++);
    expect(listo).toBe(1);
    expect(document.querySelector(".mundo-show")).toBeNull();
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
