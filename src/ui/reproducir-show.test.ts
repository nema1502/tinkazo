// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { beforeEach, expect, it, vi } from "vitest";
import type { Revision } from "../protocol/verificacion";
import { app, lugarDelShow } from "../state";

const motor = vi.hoisted(() => ({ pixi: vi.fn(), mundo: vi.fn(), tarjeta: vi.fn(), poner: vi.fn(), sacar: vi.fn(), viene: vi.fn(), empieza: vi.fn(), termina: vi.fn(), listo: vi.fn(), musica: vi.fn(), hoja: vi.fn(), escena: vi.fn(), gente: vi.fn(), dibujar: vi.fn() }));
vi.mock("./show/show", () => ({ dibujarLaGente: motor.dibujar }));
vi.mock("../music", async (de) => ({ ...(await de<object>()), startMusic: motor.musica }));
vi.mock("../games/engine", async (de) => ({ ...(await de<object>()), usePixi: () => true }));
vi.mock("../games/pixi", () => ({ playPixi: motor.pixi, preloadPixi: motor.listo }));
vi.mock("../games/mundo", () => ({ mundoShow: motor.mundo }));
vi.mock("./hoja-de-la-herramienta", () => ({ traerLaHojaDeLaHerramienta: async () => (await motor.hoja(), { poner: motor.poner, sacar: motor.sacar }) }));
vi.mock("./gamecard", async (de) => ({ ...(await de<object>()), showGameCard: motor.tarjeta }));
vi.mock("./mundo/bandera", async (de) => ({ ...(await de<object>()), mundoActivo: () => true }));
const completa = vi.hoisted(() => vi.fn());
vi.mock("./pantalla-completa", async (de) => ({ ...(await de<object>()), pedirPantallaCompleta: completa }));
vi.mock("./sonido-a-mano", () => ({ sonidoAMano: () => () => undefined }));
vi.mock("./show/cuadritos", () => ({ pasarEnCuadritos: async (hacer: () => void) => hacer() }));
vi.mock("./show/enganche", async (de) => ({
  ...(await de<object>()), vieneUnShow: motor.viene, esperarElShow: motor.escena, esperarALaGente: motor.gente,
  pantallaDelShow: () => ({ empieza: motor.empieza, termina: motor.termina, tarjeta: () => undefined }),
}));

const pieza = vi.hoisted(() => vi.fn((llama: Element | null) => llama?.after(Object.assign(document.createElement("span"), { className: "logo-pieza" }))));
const pancarta = vi.hoisted(() => vi.fn(async () => undefined));
vi.mock("./show/pancarta", () => ({ pancartaDe: pancarta, enLaEsquina: pieza }));
const { reproducir, adelantar } = await import("./reproducir-show");
const { anotarCierre, cerrarElShow } = await import("../games/en-hora");
const { toggleSound, isMuted } = await import("../sound");
const nombres = ["Ana", "Beto", "Ana", "Dani"];
const r = { nombres, ganadores: [3, 0, 2], ronda: 42, firma: "ab".repeat(48), semilla: "cd".repeat(32) } as Revision;
const plan = [{ juego: "race", puestos: [2] }, { juego: "wheel", puestos: [1] }, { juego: "trompo", puestos: [0] }] as const;
const sorteo = { r, plan: plan.map((e) => ({ juego: e.juego, puestos: [...e.puestos] })), premio: "1.er premio: Bici, 2.º premio: Polera, 3.er premio: Termo" };

beforeEach(() => {
  for (const f of Object.values(motor)) f.mockReset();
  motor.tarjeta.mockImplementation(() => ({ ready: Promise.resolve(), hide: () => undefined, update: () => undefined }));
  document.body.innerHTML = "<header></header><main><button>Ver el show</button></main>";
  vi.stubGlobal("scrollTo", vi.fn());
  localStorage.removeItem("tinkazo.shows-vistos");
});

it("repite por premio con la semilla comprobada, las medallas de la rueda y las exclusiones del resto", async () => {
  const beacon = { round: 42, signature: r.firma, randomness: r.semilla };
  const jugados: unknown[] = [];
  motor.pixi.mockImplementation((g, n, w, b, fin) => {
    if (g === "trompo") return false;
    jugados.push([g, n, w, b, lugarDelShow()?.anteriores]);
    fin();
    return true;
  });
  motor.mundo.mockImplementation((g, n, w, b, fin) => {
    jugados.push([g, n, w, b, lugarDelShow()?.anteriores]);
    fin();
  });
  await reproducir([sorteo]);
  expect(jugados).toEqual([
    ["race", nombres, [2], beacon, []],
    ["wheel", nombres, [0], beacon, [2]],
    ["trompo", ["Beto", "Dani"], [1], beacon, [2, 0]],
  ]);
  expect(lugarDelShow()).toBeNull();
  // La tarjeta de cada juego dice el premio de ese lugar, y nadie guarda ni ofrece un resultado.
  expect(motor.tarjeta.mock.calls.map((c) => [c[0], c[5], (c[12] as { lugar: number }).lugar])).toEqual([["race", "Termo", 3], ["wheel", "Polera", 2], ["trompo", "Bici", 1]]);
  expect(motor.empieza.mock.calls.every(([s]) => s.sinResultado === true && s.nombres === nombres)).toBe(true);
  expect(motor.termina).toHaveBeenCalledTimes(3);
  expect(motor.viene).toHaveBeenCalledWith(nombres);
});

it("dice qué sorteo es al lado de la llama, de punta a punta. Uno de Prueba dice además que es una repetición, donde entran las dos cosas", async () => {
  const dice: unknown[] = [];
  motor.pixi.mockImplementation((_g, _n, _w, _b, fin) => {
    dice.push([document.querySelector<HTMLElement>(".rep-arriba")?.dataset.es, document.querySelector(".rep-arriba .st-repeticion")?.textContent]);
    fin();
    return true;
  });
  const de = (es?: "prueba" | "ejemplo" | "sin-guardar") => ({ ...sorteo, plan: [{ juego: "race" as const, puestos: [0, 1, 2] }], ...(es ? { es } : {}) });
  // En un evento se ven uno tras otro, y cada uno lleva el suyo.
  await reproducir([de("prueba"), de(), de("sin-guardar"), de("ejemplo")]);
  expect(dice).toEqual([["prueba", "Repetición, sorteo de prueba"], [undefined, "Repetición"], ["sin-guardar", "No se puede comprobar"], ["ejemplo", "Es un ejemplo"]]);
  // En un celular angosto o acostado queda qué sorteo es: con las dos cosas el rótulo tocaba el botón del sonido.
  expect(readFileSync("src/ui/reproducir-show.css", "utf8")).toMatch(/@media \(max-width: 374px\), \(max-height: 520px\) \{[^@]*\.st-repeticion > span:first-child \{ display: none; \}/);
});

it("es el estadio de la herramienta y, al cerrar, la página queda como estaba", async () => {
  const main = document.querySelector("main") as HTMLElement, antes = { ...app };
  motor.pixi.mockImplementation((_g, _n, _w, _b, fin) => {
    expect(document.body.dataset.mundo).toBe("1");
    expect(motor.poner).toHaveBeenCalledTimes(1);
    // Qué es y la equis van por encima de la tarjeta, del juego y de quien ganó: no son parte del estadio.
    expect(document.querySelector("body > .rep-arriba .st-brand .wm-llama")).not.toBeNull();
    expect(document.querySelector(".rep-arriba .st-repeticion")?.textContent).toBe("Repetición");
    expect(document.querySelector(".rep-arriba .rep-x")?.getAttribute("aria-label")).toBe("Cerrar");
    expect(document.querySelector(".rep-arriba")?.hasAttribute("inert")).toBe(false);
    expect(main.hasAttribute("inert")).toBe(true);
    expect(document.querySelector("#stadium")?.hasAttribute("inert")).toBe(false);
    fin();
    return true;
  });
  await reproducir([{ ...sorteo, plan: [{ juego: "race", puestos: [0, 1, 2] }] }]);
  expect(motor.pixi).toHaveBeenCalledTimes(1);
  expect(document.body.dataset.mundo).toBeUndefined();
  expect(main.hasAttribute("inert")).toBe(false);
  expect(document.querySelector(".st-telon")).toBeNull();
  expect(motor.sacar).toHaveBeenCalledTimes(1);
  expect(scrollTo).toHaveBeenLastCalledWith({ top: 0, behavior: "instant" });
  expect(app).toEqual(antes);
});

it("si el juego no se puede mostrar, la página vuelve igual y quien lo pidió se entera", async () => {
  motor.pixi.mockRejectedValue(new Error("sin red"));
  await expect(reproducir([sorteo])).rejects.toThrow("sin red");
  expect(document.querySelector("main")?.hasAttribute("inert")).toBe(false);
  expect(document.body.dataset.mundo).toBeUndefined();
  expect(motor.sacar).toHaveBeenCalledTimes(1);
});

/** Un juego que corre hasta que alguien lo cierra, como los de verdad: se anota y, al cerrarlo, avisa. */
const queCorre = (cerro = vi.fn()): typeof cerro => {
  motor.pixi.mockImplementation((_g, _n, _w, _b, fin) => {
    anotarCierre(() => {
      anotarCierre(null);
      cerro();
      fin();
    });
    return true;
  });
  return cerro;
};
it("el toque que llega apenas terminó el show no abre lo que estaba debajo, y un rato después sí", async () => {
  motor.pixi.mockImplementation((_g, _n, _w, _b, fin) => (fin(), true));
  const abre = vi.fn(), entrar = document.querySelector("main button") as HTMLElement;
  entrar.addEventListener("click", abre);
  const tocar = (): void => {
    for (const t of ["pointerdown", "mousedown", "click"]) {
      const e = new MouseEvent(t, { bubbles: true, cancelable: true, detail: 1 });
      // En un navegador es el mismo reloj de la página; acá no.
      Object.defineProperty(e, "timeStamp", { value: performance.now() });
      entrar.dispatchEvent(e);
    }
  };
  await reproducir([{ ...sorteo, plan: [{ juego: "race", puestos: [0, 1, 2] }] }]);
  tocar();
  expect(abre).not.toHaveBeenCalled();
  await new Promise((r) => setTimeout(r, 450));
  tocar();
  expect(abre).toHaveBeenCalledTimes(1);
});

const quedoComoEstaba = (): void => {
  expect(document.querySelector("main")?.hasAttribute("inert")).toBe(false);
  expect(document.querySelector(".rep-arriba, .st-telon")).toBeNull();
  expect(document.body.dataset.repitiendo).toBeUndefined();
  expect(motor.sacar).toHaveBeenCalledTimes(1);
};

it.each([
  ["la equis", () => (document.querySelector(".rep-x") as HTMLElement).click()],
  ["Escape", () => void document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }))],
  ["Atrás", () => history.back()],
])("con %s se cierra todo: el juego en curso, los premios que faltaban y los otros sorteos", async (_, cerrar) => {
  const cerro = queCorre(), fin = reproducir([sorteo, sorteo]);
  await vi.waitFor(() => expect(motor.pixi).toHaveBeenCalledTimes(1));
  const donde = location.href;
  cerrar();
  await fin;
  expect(cerro).toHaveBeenCalledTimes(1);
  expect(motor.pixi).toHaveBeenCalledTimes(1);
  expect(location.href).toBe(donde);
  quedoComoEstaba();
  // El paso que se había sumado no queda: el Atrás que sigue es de la página.
  await vi.waitFor(() => expect(history.state?.repeticion).toBeUndefined());
});

it.each(["Enter", " "])("con el teclado, la tecla %j en la equis la aprieta a ella: ni la tarjeta ni quien ganó la toman para saltar", async (key) => {
  queCorre();
  const { showGameCard } = await vi.importActual<typeof import("./gamecard")>("./gamecard");
  const salto = vi.fn(), llego = vi.fn();
  motor.tarjeta.mockImplementation((...a: Parameters<typeof showGameCard>) => {
    const card = showGameCard(...a);
    void card.ready.then(salto);
    return card;
  });
  const fin = reproducir([sorteo, sorteo]);
  await vi.waitFor(() => expect(document.querySelector(".gc-saltar")).not.toBeNull());
  // Con la tarjeta marcada como lo único que se lee, el lector de pantalla no llega a la equis.
  expect(document.querySelector(".game-card")?.hasAttribute("aria-modal")).toBe(false);
  // La escena de quien ganó escucha así.
  addEventListener("keydown", llego);
  const equis = document.querySelector(".rep-x") as HTMLElement, tecla = (): KeyboardEvent => new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
  const enLaEquis = tecla();
  equis.dispatchEvent(enLaEquis);
  await new Promise((r) => setTimeout(r));
  // Sin frenar, el navegador hace el clic.
  expect([enLaEquis.defaultPrevented, salto.mock.calls.length, llego.mock.calls.length]).toEqual([false, 0, 0]);
  // En la tarjeta, las mismas teclas la siguen saltando.
  document.querySelector(".gc-saltar")?.dispatchEvent(tecla());
  await vi.waitFor(() => expect(salto).toHaveBeenCalledTimes(1));
  removeEventListener("keydown", llego);
  equis.click();
  await fin;
  quedoComoEstaba();
});

it("cerrada con el juego todavía armándose, la página vuelve ya, y ese juego se cierra solo sin llevarse al que sigue", async () => {
  let armar = (): void => undefined;
  const cerro = vi.fn(() => anotarCierre(null));
  motor.pixi.mockImplementation(() => new Promise((listo) => {
    armar = () => {
      anotarCierre(cerro);
      listo(true);
    };
  }));
  const fin = reproducir([sorteo]);
  await vi.waitFor(() => expect(motor.pixi).toHaveBeenCalledTimes(1));
  (document.querySelector(".rep-x") as HTMLElement).click();
  await fin;
  quedoComoEstaba();
  armar();
  await vi.waitFor(() => expect(cerro).toHaveBeenCalledTimes(1));
  // El que sigue corre entero.
  const otro = queCorre(), otra = reproducir([{ ...sorteo, plan: sorteo.plan.slice(0, 1) }]);
  await vi.waitFor(() => expect(motor.pixi).toHaveBeenCalledTimes(2));
  await new Promise((r) => setTimeout(r));
  expect(otro).not.toHaveBeenCalled();
  (document.querySelector(".rep-x") as HTMLElement).click();
  await otra;
});

it("la tarjeta y la escena de quien ganó también dicen que es una repetición", async () => {
  queCorre();
  motor.tarjeta.mockImplementation(() => {
    const card = document.createElement("div"), escena = document.createElement("div");
    card.className = "game-card";
    card.setAttribute("aria-describedby", "gc-regla");
    escena.className = "sala pantalla sg";
    document.body.append(card, escena);
    return { ready: Promise.resolve(), hide: () => (card.remove(), escena.remove()), update: () => undefined };
  });
  const fin = reproducir([sorteo]);
  await vi.waitFor(() => expect(document.querySelector(".game-card")?.getAttribute("aria-describedby")).toBe("rep-que-es gc-regla"));
  expect(document.querySelector(".sg")?.getAttribute("aria-describedby")).toBe("rep-que-es");
  expect(document.getElementById("rep-que-es")?.textContent).toBe("Repetición");
  (document.querySelector(".rep-x") as HTMLElement).click();
  await fin;
});

it("sin Saltar, el foco va a la tarjeta apenas se deja ver: escondida, el navegador no se lo da", async () => {
  queCorre();
  const tarjeta = document.createElement("div"), enfoca = vi.spyOn(tarjeta, "focus");
  tarjeta.className = "game-card";
  tarjeta.style.visibility = "hidden";
  motor.tarjeta.mockImplementation(() => (document.body.append(tarjeta), { ready: Promise.resolve(), hide: () => tarjeta.remove(), update: () => undefined }));
  const fin = reproducir([unJuego]);
  await vi.waitFor(() => expect(motor.pixi).toHaveBeenCalledTimes(1));
  expect(enfoca).not.toHaveBeenCalled();
  tarjeta.style.visibility = "";
  await vi.waitFor(() => expect(document.activeElement).toBe(tarjeta));
  tarjeta.style.color = "red";
  await new Promise((r) => setTimeout(r));
  expect(enfoca).toHaveBeenCalledTimes(1);
  equis();
  await fin;
});

it("solo pide la pantalla completa si alguien tocó para verlo", async () => {
  const funcion = { alAbrir: () => undefined, alAchicar: () => document.querySelector("main") as HTMLElement, alVolver: () => undefined };
  for (const [solo, pagina] of [[true, funcion], [false, null], [false, { ...funcion, pedida: true }]] as const) {
    queCorre();
    completa.mockClear();
    const fin = reproducir([unJuego], null, undefined, pagina);
    await vi.waitFor(() => expect(motor.pixi).toHaveBeenCalled());
    expect(completa.mock.calls.length > 0, `solo ${solo}`).toBe(!solo);
    (document.getElementById("race-canvas") as HTMLElement).dataset.corona = "1";
    (document.querySelector(".rep-x") as HTMLElement).click();
    await fin;
    motor.pixi.mockReset();
  }
});

it("prender el sonido en medio del juego trae también su música, y con quien ganó ya a la vista no", async () => {
  queCorre();
  if (!isMuted()) toggleSound();
  const fin = reproducir([sorteo]);
  await vi.waitFor(() => expect(motor.pixi).toHaveBeenCalledTimes(1));
  toggleSound();
  expect(motor.musica).toHaveBeenCalledExactlyOnceWith(parseInt(r.semilla!.slice(8, 16), 16));
  toggleSound();
  (document.getElementById("race-canvas") as HTMLElement).dataset.corona = "1";
  toggleSound();
  expect(motor.musica).toHaveBeenCalledTimes(1);
  (document.querySelector(".rep-x") as HTMLElement).click();
  await fin;
  toggleSound();
  toggleSound();
  expect(motor.musica).toHaveBeenCalledTimes(1);
});

const unJuego = { ...sorteo, r: { ...r, huella: "ab", k: 3 }, plan: sorteo.plan.slice(0, 1) }, equis = (): void => (document.querySelector(".rep-x") as HTMLElement).click();
it("cerrarlo con quien ganó ya a la vista es haberlo visto, y solo en el último juego", async () => {
  queCorre();
  const lienzo = (): HTMLElement => document.getElementById("race-canvas") as HTMLElement, hasta = (n: number) => vi.waitFor(() => expect(motor.pixi).toHaveBeenCalledTimes(n));
  const antes = reproducir([unJuego]);
  await hasta(1);
  equis();
  expect(await antes).toBe(false);
  expect(localStorage.getItem("tinkazo.shows-vistos")).toBeNull();
  const visto = reproducir([unJuego]);
  await hasta(2);
  lienzo().dataset.corona = "1";
  equis();
  expect(await visto).toBe(true);
  // Queda anotado para las demás páginas de este aparato, y antes no.
  expect(localStorage.getItem("tinkazo.shows-vistos")).toBe(JSON.stringify(["42:ab:3"]));
  localStorage.removeItem("tinkazo.shows-vistos");
  // La corona del show de antes no cuenta para este.
  const otro = reproducir([unJuego]);
  await hasta(3);
  equis();
  expect(await otro).toBe(false);
  const faltaban = reproducir([sorteo]);
  await hasta(4);
  lienzo().dataset.corona = "1";
  equis();
  expect(await faltaban).toBe(false);
  expect(localStorage.getItem("tinkazo.shows-vistos")).toBeNull();
});

it("si no está listo a tiempo falla sin tapar la página, y la hoja que llega tarde no queda puesta", async () => {
  let llego = (): void => undefined;
  motor.hoja.mockImplementation(() => new Promise<void>((ya) => (llego = ya)));
  await expect(reproducir([unJuego], null, 20)).rejects.toThrow("tarda");
  expect(document.body.dataset.repitiendo).toBeUndefined();
  expect(motor.poner).not.toHaveBeenCalled();
  expect(motor.pixi).not.toHaveBeenCalled();
  llego();
  await vi.waitFor(() => expect(motor.sacar).toHaveBeenCalledTimes(1));
});

const nuncaLlega = () => new Promise<void>(() => undefined);
it("si no está la pantalla del show a tiempo, tampoco tapa nada", async () => {
  motor.escena.mockImplementation((ms: number) => new Promise((ya) => setTimeout(ya, ms)));
  await expect(reproducir([unJuego], null, 20)).rejects.toThrow("tarda");
  expect(motor.poner).not.toHaveBeenCalled();
});

it("si lo único que falta son los muñecos arranca igual, como el ejemplo", async () => {
  motor.gente.mockImplementation(nuncaLlega);
  queCorre();
  const fin = reproducir([unJuego], null, 60);
  await vi.waitFor(() => expect(motor.pixi).toHaveBeenCalledTimes(1));
  equis();
  await fin;
});

it("lo que se dice antes no le gasta su tiempo: quien llega con la sala en marcha entra igual por donde va", async () => {
  const { roundTime, QUICKNET } = await import("../protocol/quicknet"), { tomarHorario } = await import("../games/en-hora"), ronda = 32254977;
  vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ round: ronda + 5 })));
  expect(roundTime(ronda + 5) - roundTime(ronda)).toBe(5 * QUICKNET.period);
  motor.listo.mockImplementation(() => new Promise((ya) => setTimeout(ya, 120)));
  queCorre();
  const alTapar = vi.fn(), pagina = document.querySelector("main") as HTMLElement;
  const fin = reproducir([{ ...unJuego, r: { ...r, ronda, veredicto: "verde" } as Revision }], null, 700, { antes: () => new Promise((ya) => setTimeout(ya, 800)), alTapar, alAbrir: () => undefined, alAchicar: () => pagina, alVolver: () => undefined });
  await vi.waitFor(() => expect(motor.pixi).toHaveBeenCalledTimes(1), { timeout: 5000 });
  expect(alTapar).toHaveBeenCalledTimes(1);
  expect(motor.tarjeta).not.toHaveBeenCalled();
  expect((performance.now() - tomarHorario()!.horario.inicio) / 1000).toBeGreaterThan(8);
  (document.getElementById("race-canvas") as HTMLElement).dataset.corona = "1";
  equis();
  expect(await fin).toBe(true);
  vi.unstubAllGlobals();
});

it("quien entra a la mitad de un evento, se va y vuelve con el show de la sala ya terminado, sigue desde donde lo dejó", async () => {
  const { tomarHorario, relojDelShow } = await import("../games/en-hora"), { duraEnLaSala } = await import("./donde-va"), ronda = 32254977;
  vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ round: ronda + 5 })));
  motor.listo.mockResolvedValue(undefined);
  queCorre();
  const pagina = document.querySelector("main") as HTMLElement, suyo = { ...unJuego, r: { ...r, ronda, veredicto: "verde" } as Revision };
  const fin = reproducir([suyo, suyo], null, undefined, { alTapar: () => undefined, alAbrir: () => undefined, alAchicar: () => pagina, alVolver: () => undefined });
  await vi.waitFor(() => expect(motor.pixi).toHaveBeenCalledTimes(1), { timeout: 5000 });
  const { horario } = tomarHorario()!, termina = duraEnLaSala("race", nombres.length, 1);
  // El reloj de verdad del show, con un juego donde se ve quién gana seis segundos antes de que termine.
  let t = 0, now = performance.now();
  const va = (now - horario.inicio) / 1000, reloj = relojDelShow(horario, { ritmo: 1 });
  const corre = (s: number): void => {
    for (const h = now + s * 1000; now < h; ) reloj.cuadro((now += 16), (dt) => void (t += dt), () => false, () => termina - 6 - t);
  };
  corre(1);
  expect(t).toBeCloseTo(va + 1, 0);
  const dondeEstaba = t;
  reloj.esconder(now);
  reloj.mostrar((now += 120_000));
  corre(1);
  expect(reloj.estado.sigueSolo).toBe(true);
  expect(t - dondeEstaba).toBeLessThan(1.2);
  for (const [n, k] of [[1, "1"], [2, "2"]] as const) {
    await vi.waitFor(() => expect(motor.pixi).toHaveBeenCalledTimes(n), { timeout: 5000 });
    (document.getElementById("race-canvas") as HTMLElement).dataset.corona = k;
    if (n === 1) cerrarElShow();
  }
  equis();
  expect(await fin).toBe(true);
  vi.unstubAllGlobals();
});

it("sin placa de video y con la sala jugando, el mundo dura lo que dura el juego de ella. Una repetición, lo suyo", async () => {
  const { duraEnLaSala } = await import("./donde-va"), { forzarRitmo } = await import("../state"), ronda = 32254977;
  motor.pixi.mockReturnValue(false);
  motor.mundo.mockImplementation((_g, _n, _w, _b, fin) => {
    (document.getElementById("race-canvas") as HTMLElement).dataset.corona = "1";
    fin();
  });
  const funcion = { alAbrir: () => undefined, alAchicar: () => document.querySelector("main") as HTMLElement, alVolver: () => undefined }, duro: number[] = [];
  for (const desde of [0, 500]) {
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ round: ronda + desde })));
    await reproducir([{ r: { ...r, nombres: ["Ana", "Beto", "Dani"], ganadores: [1], ronda, veredicto: "verde" } as Revision, plan: [{ juego: "wheel", puestos: [0] }], premio: "Termo", ritmo: "epico" }], null, undefined, funcion);
    duro.push(motor.mundo.mock.calls.at(-1)![5]);
  }
  forzarRitmo("epico");
  expect(duro).toEqual([duraEnLaSala("wheel", 3, 1), 0]);
  expect(duro[0]).toBeGreaterThan(35);
  forzarRitmo(null);
  vi.unstubAllGlobals();
});

it("mientras se espera el número ya se dibuja a la gente", async () => {
  adelantar(nombres);
  await vi.waitFor(() => expect(motor.dibujar).toHaveBeenCalledExactlyOnceWith(nombres));
});

it("arrancado sin ningún toque, Atrás lo cierra igual donde el navegador lo avisa", async () => {
  const vigias: (EventTarget & { destroy: () => void })[] = [];
  vi.stubGlobal("CloseWatcher", class extends EventTarget { destroy = vi.fn(); constructor() { super(); vigias.push(this); } });
  Object.defineProperty(navigator, "userActivation", { configurable: true, value: { hasBeenActive: false } });
  queCorre();
  const fin = reproducir([unJuego]);
  await vi.waitFor(() => expect(motor.pixi).toHaveBeenCalledTimes(1));
  vigias[0]!.dispatchEvent(new Event("close"));
  await fin;
  quedoComoEstaba();
  expect(vigias[0]!.destroy).toHaveBeenCalledTimes(1);
  // Con un toque antes, el historial alcanza.
  Object.defineProperty(navigator, "userActivation", { configurable: true, value: { hasBeenActive: true } });
  motor.sacar.mockReset();
  const otra = reproducir([unJuego]);
  await vi.waitFor(() => expect(motor.pixi).toHaveBeenCalledTimes(2));
  expect(vigias).toHaveLength(1);
  equis();
  await otra;
  Reflect.deleteProperty(navigator, "userActivation");
  vi.unstubAllGlobals();
});

it("la marca que trae el comprobante va en su show, en la pancarta y en la esquina, y al cerrar no queda ni puesta ni guardada. Sin ella, no se pide nada", async () => {
  // Que se vio sí queda anotado, sin nada de la marca.
  const { LOGO_DE_PRUEBA } = await import("../logo-guardado"), loGuardado = (): string => JSON.stringify({ ...localStorage, "tinkazo.shows-vistos": "" }), guardado = loGuardado();
  motor.pixi.mockImplementation((_g, _n, _w, _b, fin) => {
    fin();
    return true;
  });
  pancarta.mockClear();
  await reproducir([sorteo]);
  expect(pieza).not.toHaveBeenCalled();
  expect(pancarta).not.toHaveBeenCalled();
  // En la esquina, por si en esa pantalla la pancarta no entra.
  let enLaEsquina = false;
  motor.pixi.mockImplementation((_g, _n, _w, _b, fin) => {
    setTimeout(() => {
      enLaEsquina ||= document.querySelector(".rep-arriba .st-brand + .logo-pieza") !== null;
      fin();
    }, 20);
    return true;
  });
  await reproducir([{ ...sorteo, logo: LOGO_DE_PRUEBA }, sorteo]);
  expect(enLaEsquina).toBe(true);
  expect(pieza).toHaveBeenCalledOnce();
  await vi.waitFor(() => expect(pancarta.mock.calls).toEqual([[LOGO_DE_PRUEBA], [LOGO_DE_PRUEBA], [LOGO_DE_PRUEBA], [null], [null], [null], [null]]));
  expect(document.querySelector(".logo-pieza")).toBeNull();
  expect(loGuardado()).toBe(guardado);
});
