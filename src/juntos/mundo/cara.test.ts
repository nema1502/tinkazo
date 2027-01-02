// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";

/**
 * El celular con la cara del mundo, de punta a punta con el show, el número, el reloj y la cadena de mentira. Cuándo pasa cada cosa
 * lo prueba `../celular.test.ts`: acá, que cada momento tenga su cara y que ninguna adelante quién ganó.
 */
const h = vi.hoisted(() => ({ firma: "01".repeat(48), shows: [] as { fin: (conShow: boolean) => void }[], vibro: vi.fn(), webgl: true, escena: vi.fn(), foto: vi.fn(), compartir: vi.fn(), otraVez: vi.fn(), baja: true, lenta: null as Promise<void> | null, sigue: null as (() => boolean) | null, showTarda: null as Promise<void> | null, repasoAMano: false, pedidos: 0, escenaLista: 0, tarda: 0, cuadritos: 0, escenaSigue: null as (() => boolean) | null, suya: null as (() => boolean) | null }));
vi.mock("../../protocol/firma", () => ({ verifyRoundAsync: async (_r: number, f: string) => f === h.firma }));
vi.mock("../../games/webgl", () => ({ hasWebGL: () => h.webgl }));
vi.mock("../../vibrar", () => ({ vibrar: (x: unknown) => h.vibro(x) }));
vi.mock("../../ui/compartir", async (orig) => ({ ...(await orig<typeof import("../../ui/compartir")>()), abrirSorteo: (d: { ganadores: string[] }) => h.compartir(d.ganadores) }));
// Los cuadritos cierran la pantalla y recién ahí cambia lo que hay atrás: `tarda` es ese rato. En cero, cambia en el acto.
vi.mock("../../ui/show/cuadritos", () => ({
  pasarEnCuadritos: (alCubrir: () => void) => (h.cuadritos++, h.tarda ? new Promise<void>((r) => setTimeout(() => (alCubrir(), r()), h.tarda)) : (alCubrir(), Promise.resolve())),
}));
// El lienzo de quien ganó se mira en un navegador de verdad: acá solo a quién pinta.
vi.mock("./gano", async (orig) => {
  const m = await orig<typeof import("./gano")>();
  /** Lo que baja aparte, que puede no llegar. */
  const conRed = <A extends unknown[], T>(f: (...a: A) => Promise<T>) => async (...a: A): Promise<T> => {
    h.pedidos++;
    if (!h.baja) throw new TypeError("no bajó");
    return f(...a);
  };
  return { ...m, bajarLaEscena: conRed(async () => { h.escenaLista++; }), tablaDeTodos: conRed(m.tablaDeTodos), pintarAQuienGano: conRed(async (_c: unknown, s: { nombres: readonly string[] }, k: number, _desde: unknown, sigue: () => boolean, suya: () => boolean) => {
    h.escenaSigue = sigue;
    h.suya = suya;
    await h.lenta;
    h.escena(k, s.nombres.length);
  }), mandarMiFoto: async (...a: unknown[]) => {
    h.sigue = a[4] as () => boolean;
    h.foto(...a.slice(1, 3));
  } };
});

import { isMuted } from "../../sound";
import { app } from "../../state";
import { bytesToHex, randomnessOf, roundTime } from "../../protocol/quicknet";
import { listHash } from "../../protocol/canonical";
import { figuraSvg } from "../../personajes/svg";
import { quienEsQuien } from "../../quien-es-quien";
import { select } from "../../protocol/select";
import { lugarRecienVisto } from "../../ui/orden-de-premios";
import { esQuienMira } from "../../ui/show/enganche";
import { ponerElCompas } from "../../ui/espera-viva/compas";
import { fijarVersionDelEnlace, precargarEsperaViva } from "../../ui/espera-viva/index";
import { olvidarElReloj } from "../../reloj-de-la-ronda";
import { abrirJuntos, cerrarJuntos, type Opciones } from "../celular";
import type { ParaComprobar } from "../../campana/comprobar-panel";
import { cadenaDeLaNoche } from "../ayuda-de-pruebas";
import { huellaDeLaLista, marcaDeQuitado, type Leida, type Pizarra } from "../pizarra";
import { vestir } from "./cara";
import { abrirVestibulo } from "./vestibulo";

const PAGINA = readFileSync("vivo.html", "utf8");
const R = 1_000_000, NACE = roundTime(R) * 1000;
const NOMBRES = ["Ana Quispe", "Beto Rojas", "Carla Paz", "Dani Flores", "Eva Luna", "Fito Mamani"];
const PREMIOS = "1.er premio: Bici, 2.º premio: Termo";
const L = { i: "Lista001", k: "A".repeat(22), h: huellaDeLaLista(NOMBRES) };
const salen = select(randomnessOf(h.firma), listHash(NOMBRES), NOMBRES.length, 2).map((i) => NOMBRES[i] as string);
const primero = salen[lugarRecienVisto(2, 1, PREMIOS) ?? 0] as string, segundo = salen[lugarRecienVisto(2, 2, PREMIOS) ?? 0] as string, nadie = NOMBRES.find((n) => !salen.includes(n)) as string;

let pizarra: Pizarra, contador = 0, red = true, esta = true, seEntiende = true, lista = NOMBRES;
const base = (): Pizarra => ({ x: "e", q: NOMBRES.length, w: 2, g: "race", p: "normal", z: PREMIOS, l: L });
const sellada = (extra: Partial<Pizarra> = {}): Pizarra => ({ ...base(), x: "s", o: 1, d: { r: R, net: "testnet", k: "CDNWNY26VWXM7ISXJD2OFWDUAPIOAJTR5TMAXFFHWWUHZWGCEWDKYV3A", i: "7" }, ...extra });
const cadena = cadenaDeLaNoche((h) => (h === L.h ? NOMBRES.length : undefined));
const escribe = (p: Pizarra): void => {
  pizarra = p;
  cadena.escribe(p);
  contador++;
};
const irse = vi.fn(), recargar = vi.fn();
const leer = async (d: { id: string }): Promise<Leida> => {
  if (!red) return null;
  if (!esta) return "no-esta";
  if (!seEntiende) return "no-se-entiende";
  if (d.id === L.i) return { contenido: { n: lista }, n: 1, version: null };
  return { contenido: pizarra, n: contador, version: null };
};
const show: Opciones["show"] = async () => {
  await h.showTarda;
  return {
    verDeNuevo: () => h.otraVez(),
    showALaPar: () => ({ actualizar: () => undefined, cancelar: () => undefined, jugar: (x: { horario: { yaSePuede?: unknown } }, fin: (c: boolean) => void) => void (h.repasoAMano || x.horario.yaSePuede ? h.shows.push({ fin }) : fin(true)) }),
  } as never;
};
const abrir = (soy?: string | null, mas: Partial<Opciones> = {}, porNombre = false): void => {
  if (soy !== undefined) localStorage.setItem("tinkazo.juntos.soy", JSON.stringify({ noche: "Noche001", nombre: soy, t: Date.now() }));
  abrirJuntos({ id: "Noche001", clave: "B".repeat(22), ...(porNombre ? { porNombre: true as const } : {}) }, "es", {
    leer, show, azar: () => 0.5, medir: async () => undefined, comprobado: () => true,
    cadena: (...a) => cadena.leer(...a),
    traer: async (round) => ({ round, randomness: bytesToHex(randomnessOf(h.firma)), signature: h.firma }),
    vestido: vestir(abrirVestibulo(), { irse, recargar }),
    ...mas,
  });
};
const pasar = async (ms: number): Promise<void> => {
  for (let t = 0; t < ms; t += 250) await vi.advanceTimersByTimeAsync(250);
};
const $ = (sel: string): HTMLElement => document.querySelector<HTMLElement>(sel) as HTMLElement;
const cara = (): string | undefined => $("#vivo").dataset.cara;
const buscar = (escrito: string): void => {
  const q = $("#jv-soy-q") as HTMLInputElement;
  q.value = escrito;
  q.dispatchEvent(new Event("input"));
};
/** El golpe, como lo avisa el show. */
const golpe = (nombre: string): void => void document.dispatchEvent(new CustomEvent("tinkazo:show", { detail: { momento: "golpe", nombres: [nombre] } }));
/** El número ya nació hace rato: un sorteo que ya se puede jugar. */
const despues = (): void => void vi.setSystemTime(NACE + 90_000);
/** Llega hasta que la sala mostró `m` premios, con su show visto acá. */
const mostrar = async (m: number, quien: string): Promise<void> => {
  escribe(sellada({ x: "j", m: m - 1, j: { n: m, t: Date.now() + 6_500, p: 1 } }));
  await pasar(4_000);
  golpe(quien);
  h.shows.at(-1)?.fin(true);
  escribe(sellada({ x: "m", m }));
  await pasar(4_000);
};

/** La página recién abierta. */
const ponerLaPagina = (): void => {
  const pagina = new DOMParser().parseFromString(PAGINA, "text/html");
  document.body.replaceChildren(...[...pagina.body.children].filter((x) => x.tagName !== "SCRIPT").map((x) => document.importNode(x, true)));
  $("#stadium").style.display = "none";
};

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) { this.open = true; };
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) { this.open = false; this.dispatchEvent(new Event("close")); };
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("reduce"), addEventListener: () => undefined, removeEventListener: () => undefined }));
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date", "performance"] });
  vi.setSystemTime(NACE - 60_000);
  localStorage.clear();
  ponerLaPagina();
  cadena.vaciar();
  h.shows.length = 0;
  for (const f of [h.vibro, h.escena, h.foto, h.compartir, h.otraVez, irse, recargar]) f.mockReset();
  olvidarElReloj();
  Object.assign(app, { frozen: null, drawn: null });
  contador = 0;
  red = esta = seEntiende = h.baja = true;
  lista = NOMBRES;
  h.repasoAMano = false;
  h.pedidos = h.escenaLista = h.tarda = h.cuadritos = 0;
  h.lenta = h.sigue = h.showTarda = h.escenaSigue = h.suya = null;
  escribe(base());
});
afterEach(() => {
  cerrarJuntos();
  olvidarElReloj();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("el parlante", () => {
  it("no está a la vista hasta que hay quien lo oiga", () => {
    expect($(".jv-sonido").hidden).toBe(true);
    abrir();
    expect($(".jv-sonido").hidden).toBe(false);
  });

  it("dice lo que quedó en el mismo toque, sin esperar a nada", async () => {
    abrir();
    await pasar(500);
    const b = $(".jv-sonido");
    expect(b.hasAttribute("data-suena")).toBe(false);
    for (const suena of [true, false, true]) {
      b.click();
      expect(b.hasAttribute("data-suena")).toBe(suena);
      expect(isMuted()).toBe(!suena);
    }
  });
});

describe("la espera", () => {
  it("pregunta quién es, y al encontrarse la saluda su personaje con los premios y cuánta gente hay", async () => {
    abrir();
    await pasar(1_000);
    expect(cara()).toBe("quien");
    expect([...document.querySelectorAll(".vv-premio-n")].map((x) => x.textContent)).toEqual(["Termo", "Bici"]);
    const q = $("#jv-soy-q") as HTMLInputElement;
    q.value = "ana";
    q.dispatchEvent(new Event("input"));
    $(".jv-soy-op").click();
    expect(cara()).toBe("hola");
    expect($(".jv-soy-hola").textContent).toBe("Hola, Ana Quispe");
    expect($(".vv-yo svg")).not.toBeNull();
    expect($(".vv-cuantos b").textContent).toBe("6");
    expect(document.querySelectorAll(".vv-premios li")).toHaveLength(2);
    escribe({ ...base(), q: 40 });
    await pasar(7_000);
    expect($(".vv-cuantos b").textContent).toBe("40");
  });

  it("sin la lista de ahora no pregunta quién es: espera, y pregunta cuando llega", async () => {
    escribe({ x: "e", q: 0, w: 1, g: "race", p: "normal" });
    abrir();
    await pasar(1_000);
    expect(cara()).toBe("mira");
    expect($(".jv-soy-lugar").hasAttribute("data-va")).toBe(false);
    escribe(base());
    await pasar(7_000);
    expect(cara()).toBe("quien");
    expect($(".jv-soy-lugar").hasAttribute("data-va")).toBe(true);
  });

  it("quien ya escribía su nombre antes de que llegue la lista sigue, y se le dice que se está armando", async () => {
    escribe({ x: "e", q: 0, w: 1, g: "race", p: "normal" });
    const q = $("#jv-soy-q") as HTMLInputElement;
    q.value = "Ana";
    abrir();
    await pasar(1_000);
    expect(cara()).toBe("quien");
    q.dispatchEvent(new Event("input"));
    expect($(".jv-soy-linea").textContent).toBe("Todavía se está armando la lista. Quedate acá.");
  });

  it("con más premios de los que entran dice cuántos más hay, y con los justos no", async () => {
    const van = ["Bici", "Termo", "Polera", "Gorra", "Taza", "Libro"], conPremios = (w: number): Pizarra => ({ ...base(), w, z: van.slice(0, w).map((p, i) => `${i + 1}.${i === 0 || i === 2 ? "er" : "º"} premio: ${p}`).join(", ") });
    escribe(conPremios(4));
    abrir("Ana Quispe");
    await pasar(1_000);
    const dicen = (): string[] => [...document.querySelectorAll(".vv-premios li")].map((x) => x.textContent ?? "");
    expect(dicen()).toEqual(["Gorra", "Polera", "Termo", "Bici"]);
    escribe(conPremios(6));
    await pasar(7_000);
    expect(dicen()).toEqual(["Libro", "Taza", "Gorra", "Polera", "Y 2 más"]);
    // Los que quedaron sin nombre en lo sellado también se sortean, y se cuentan aunque los demás entren todos.
    escribe({ ...base(), w: 6, z: "6 en orden: Bici, Termo, - x4." });
    await pasar(7_000);
    expect(dicen()).toEqual(["Termo", "Bici", "Y 4 más"]);
  });

  it("quien solo mira ve llegar a la gente, y ningún nombre", async () => {
    abrir(null);
    await pasar(1_000);
    expect(cara()).toBe("mira");
    for (const n of NOMBRES) expect($("#vivo").textContent).not.toContain(n);
  });

  it("con un sorteo a medias, a quien no se buscó no se le pregunta nada, y la pantalla no se cierra y se abre con cada lectura", async () => {
    escribe({ ...base(), x: "c" });
    abrir();
    await pasar(3_000);
    expect(cara()).toBe("mira");
    const van = h.cuadritos;
    for (let i = 0; i < 4; i++) {
      escribe({ ...base(), x: "c", q: 7 + i });
      await pasar(8_000);
    }
    expect($(".vv-cuantos b").textContent).toBe("10");
    expect(cara()).toBe("mira");
    expect(h.cuadritos).toBe(van);
  });

  it("quien vuelve a entrar ve su nombre desde el principio, y en el viaje lo tiene abajo", async () => {
    abrir("Ana Quispe");
    await pasar(750);
    expect(cara()).toBe("hola");
    escribe(sellada({ u: 1 }));
    await pasar(7_000);
    expect(cara()).toBe("viaje");
    expect($(".vv-pie").hidden).toBe(false);
    expect($(".vv-pie b").textContent).toBe("Ana Quispe");
  });

  it("a quien quedó afuera de la lista nueva no le dice que va: mira, y también si entra con el juego en marcha", async () => {
    const sinDani = NOMBRES.filter((n) => n !== "Dani Flores"), va = (extra: Partial<Pizarra>): Pizarra => ({ ...sellada(extra), q: 5, l: { ...L, h: huellaDeLaLista(sinDani) } });
    const entra = (): void => void document.dispatchEvent(new CustomEvent("tinkazo:show", { detail: { momento: "entra" } }));
    const dice = (): string => `${$("#vivo").textContent} ${$(".vv-pie").hidden ? "" : $(".vv-pie").textContent}`;
    abrir("Dani Flores");
    await pasar(1_000);
    expect($(".jv-soy-hola").textContent).toBe("Hola, Dani Flores");
    // No estaba: la lista del reemplazo va sin su nombre.
    lista = sinDani;
    escribe(va({ u: 1 }));
    await pasar(7_000);
    expect(cara()).toBe("viaje");
    expect(dice()).toContain("Ya vamos");
    for (const no of ["Vas en el micro", "Dani"]) expect(dice()).not.toContain(no);
    escribe(va({ x: "j", m: 0, j: { n: 1, t: Date.now() + 6_500, p: 1 } }));
    await pasar(4_000);
    entra();
    expect($(".vv-pie").hidden).toBe(true);
    // Recarga con el juego en marcha: tampoco lo anima como a quien juega.
    cerrarJuntos();
    document.body.replaceChildren(...[...new DOMParser().parseFromString(PAGINA, "text/html").body.children].filter((x) => x.tagName !== "SCRIPT").map((x) => document.importNode(x, true)));
    abrir("Dani Flores");
    await pasar(1_000);
    entra();
    expect($(".vv-pie").hidden).toBe(true);
    expect(dice()).not.toContain("Vamos");
  });

  it("solo a quien está en la lista le dice que está adentro: a quien mira, que ya vamos", async () => {
    const pie = (): string | null | undefined => $(".vv-barra strong")?.textContent;
    // Entró antes de que haya lista.
    escribe({ x: "e", q: 0, w: 1, g: "race", p: "normal" });
    abrir();
    await pasar(1_000);
    expect([cara(), pie()]).toEqual(["mira", "Ya vamos"]);
    // Llegó la lista, no se encontró y tocó que solo quiere mirar.
    escribe(base());
    await pasar(7_000);
    expect(cara()).toBe("quien");
    $("[data-mirar]").click();
    expect([cara(), pie()]).toEqual(["mira", "Ya vamos"]);
    // Al final se buscó y está. La lista que sigue va sin su nombre.
    $("[data-buscar]").click();
    const q = $("#jv-soy-q") as HTMLInputElement;
    q.value = "dani";
    q.dispatchEvent(new Event("input"));
    $(".jv-soy-op").click();
    expect([cara(), pie()]).toEqual(["hola", "Estás adentro"]);
    lista = NOMBRES.filter((n) => n !== "Dani Flores");
    escribe({ ...base(), q: 5, l: { ...L, h: huellaDeLaLista(lista) } });
    await pasar(7_000);
    expect([cara(), pie()]).toEqual(["mira", "Ya vamos"]);
    expect($("#vivo").textContent).not.toContain("adentro");
  });

  it("con otra persona que se lee igual, su nombre lleva lo que las separa", async () => {
    lista = ["Rosa Elena Quispe Mamani", "Rosa Quispe", ...NOMBRES];
    escribe({ ...base(), q: lista.length, l: { ...L, h: huellaDeLaLista(lista) } });
    abrir("Rosa Elena Quispe Mamani");
    await pasar(1_000);
    expect($(".jv-soy-hola").textContent).toBe("Hola, Rosa Quispe M.");
    escribe({ ...sellada({ u: 1 }), q: lista.length, l: { ...L, h: huellaDeLaLista(lista) } });
    await pasar(7_000);
    expect($(".vv-pie b").textContent).toBe("Rosa Quispe M.");
  });

  it("el viaje va al compás de la música que suena en este celular", async () => {
    vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined }));
    fijarVersionDelEnlace("micro");
    await precargarEsperaViva();
    ponerElCompas(() => ({ desde: 0, pulsoMs: 545, pulsosPorFrase: 8 }));
    onTestFinished(() => ponerElCompas(null));
    abrir("Ana Quispe");
    await pasar(750);
    escribe(sellada({ u: 1, a: "micro" }));
    await pasar(7_000);
    expect($(".mi").style.getPropertyValue("--pulso")).toBe("545ms");
  });

  it("en el viaje su ventanilla va marcada, y es una sola", async () => {
    fijarVersionDelEnlace("micro");
    await precargarEsperaViva();
    abrir("Ana Quispe");
    await pasar(750);
    escribe(sellada({ u: 1, a: "micro" }));
    await pasar(7_000);
    expect(cara()).toBe("viaje");
    const marcadas = [...document.querySelectorAll(".mi-micro")].map((m) => m.querySelectorAll(".mi-gente[data-yo]").length);
    expect(marcadas).toContain(1);
    expect(Math.max(...marcadas)).toBe(1);
  });

  describe("quien entró por el nombre del enlace", () => {
    const entrar = async (soy?: string): Promise<void> => {
      onTestFinished(() => sessionStorage.clear());
      fijarVersionDelEnlace("micro");
      await precargarEsperaViva();
      abrir(soy, {}, true);
      await pasar(750);
    };
    const asientos = (): Element[] => [...(document.querySelector('.mi-micro[data-n="0"]') as Element).querySelectorAll(".mi-gente[data-de]")];
    const todo = (): string => `${$("#vivo").textContent} ${document.querySelector(".mi")?.textContent ?? ""}`;
    const otros = (yo: string): string[] => NOMBRES.filter((n) => n !== yo).map((n) => n.split(" ")[0] as string);

    it("va solo en su ventanilla, con la figura que tiene en la lista entera, y nadie más a la vista", async () => {
      // Donde no hay 3D sale su figura, y así se ve cuál es.
      h.webgl = false;
      onTestFinished(() => void (h.webgl = true));
      await entrar("Beto Rojas");
      escribe(sellada({ u: 1, a: "micro" }));
      await pasar(7_000);
      expect(cara()).toBe("viaje");
      expect(asientos()).toHaveLength(1);
      expect(asientos()[0]?.hasAttribute("data-yo")).toBe(true);
      const suya = document.createElement("div");
      suya.innerHTML = figuraSvg(quienEsQuien(NOMBRES).clave("Beto Rojas"), "chico");
      expect(asientos()[0]?.innerHTML).toBe(suya.innerHTML);
      expect($(".vv-pie .vv-dice").textContent).toBe("Vas en el micro");
      for (const n of otros("Beto Rojas")) expect(todo(), n).not.toContain(n);
    });

    it("sin haberse elegido, el micro va sin nadie y no le dice que va en él, y si después se encuentra, sube", async () => {
      await entrar();
      escribe(sellada({ u: 1, a: "micro" }));
      await pasar(7_000);
      expect(cara()).toBe("viaje");
      expect(asientos()).toHaveLength(0);
      expect($(".vv-pie .vv-dice").textContent).toBe("Ya vamos");
      for (const n of NOMBRES) expect(todo(), n).not.toContain(n.split(" ")[0]);
      $("[data-buscar]").click();
      buscar("Beto Rojas");
      $(".jv-soy-op").click();
      await pasar(1_000);
      expect(asientos()).toHaveLength(1);
      expect($(".vv-pie .vv-dice").textContent).toBe("Vas en el micro");
    });

    it("si se estaba buscando cuando se cerró la lista, sube al terminar", async () => {
      await entrar();
      const campo = document.querySelector<HTMLInputElement>("#vivo input") as HTMLInputElement;
      campo.focus();
      campo.value = "Beto Rojas";
      campo.dispatchEvent(new Event("input"));
      escribe(sellada({ u: 1, a: "micro" }));
      await pasar(7_000);
      expect(cara()).toBe("quien");
      (document.querySelector(".jv-soy-op") as HTMLButtonElement).click();
      await pasar(1_000);
      expect(asientos()).toHaveLength(1);
      expect(asientos()[0]?.hasAttribute("data-yo")).toBe(true);
      expect($(".vv-pie .vv-dice").textContent).toBe("Vas en el micro");
    });
  });

  it("si el micro no se puede dibujar, la espera se lee en grande y el pie no dice que va en él", async () => {
    fijarVersionDelEnlace("micro");
    vi.stubGlobal("CSS", { supports: () => false });
    abrir("Ana Quispe");
    await pasar(750);
    escribe(sellada({ u: 1, a: "micro" }));
    await pasar(7_000);
    expect(cara()).toBe("viaje");
    expect(document.querySelector(".mi")).toBeNull();
    expect($("#vivo").hasAttribute("data-sin-micro")).toBe(true);
    expect($("#vivo > .espera-reloj").textContent).toMatch(/^(?:Falta un momento|Ya casi)/);
    expect($(".vv-pie .vv-dice").textContent).toBe("Ya vamos");
  });

  it("con el micro a la vista la frase queda para el lector, y el pie dice que va en él", async () => {
    fijarVersionDelEnlace("micro");
    await precargarEsperaViva();
    abrir("Ana Quispe");
    await pasar(750);
    escribe(sellada({ u: 1, a: "micro" }));
    await pasar(7_000);
    expect(document.querySelector(".mi")).not.toBeNull();
    expect($("#vivo").hasAttribute("data-sin-micro")).toBe(false);
    expect($(".vv-pie .vv-dice").textContent).toBe("Vas en el micro");
  });

  it("al verse el juego el micro se va, también si no salió la tarjeta de reglas: si no, lo taparía entero", async () => {
    fijarVersionDelEnlace("micro");
    await precargarEsperaViva();
    abrir("Ana Quispe");
    await pasar(750);
    escribe(sellada({ u: 1, a: "micro" }));
    await pasar(7_000);
    expect(document.querySelector(".mi")).not.toBeNull();
    // Entra con la cuenta empezada: el juego sale sin tarjeta, y sigue la cara del viaje.
    escribe(sellada({ x: "j", m: 0, a: "micro", j: { n: 1, t: Date.now() + 1_500, p: 1 } }));
    await pasar(1_000);
    expect(cara()).toBe("viaje");
    expect(document.querySelector(".mi")).not.toBeNull();
    $("#stadium").style.display = "block";
    await pasar(1_000);
    expect($("#vivo").classList.contains("detras")).toBe(true);
    expect(document.querySelector(".mi")).toBeNull();
  });
});

describe("quien llega tarde también dice quién es (#593)", () => {
  /** Otro sorteo de la misma noche, con su lista. */
  const otro = (nombres: string[], extra: Partial<Pizarra>): Pizarra => {
    lista = nombres;
    return { ...sellada(extra), w: 1, z: "Gorra", q: nombres.length, l: { ...L, h: huellaDeLaLista(nombres) }, d: { r: R + 200, net: "testnet", k: "CDNWNY26VWXM7ISXJD2OFWDUAPIOAJTR5TMAXFFHWWUHZWGCEWDKYV3A", i: "8" } };
  };
  const armando = (nombres: string[]): Pizarra => (lista = nombres, { x: "e", q: nombres.length, w: 1, g: "race", p: "normal", z: "Gorra", l: { ...L, h: huellaDeLaLista(nombres) } });
  const marca = (): boolean => !!document.querySelector(".vv-gane:not([hidden])");
  const fiesta = (): string => document.querySelector(".vv-premio[open] h1")?.textContent ?? "";
  /** El 3, 2, 1 de quien se entera de algo que no vio. */
  const cuenta = (): string => document.querySelector(".jv-tres")?.textContent ?? "";
  const sinEl = NOMBRES.filter((n) => n !== primero);

  it("escanea con la lista ya cerrada: ve la espera entera, como todos, y Buscarme en la lista está desde el principio", async () => {
    escribe(sellada({ u: 1 }));
    abrir();
    await pasar(1_000);
    expect([cara(), $(".jv-soy").dataset.estado, $(".jv-soy-lugar").hasAttribute("data-va")]).toEqual(["viaje", "mira", true]);
    expect($(".espera-reloj").textContent).not.toBe("");
    $("[data-buscar]").click();
    await pasar(5_000);
    buscar("ana");
    $(".jv-soy-op").click();
    expect([cara(), $("#vivo").hasAttribute("data-busca")]).toEqual(["viaje", false]);
    expect($(".vv-pie b").textContent).toBe("Ana Quispe");
  });

  it("quien no contestó y no está escribiendo tampoco se pierde la espera, ni ve la pregunta en Sale el número", async () => {
    abrir();
    await pasar(1_000);
    expect(cara()).toBe("quien");
    escribe(sellada({ u: 1 }));
    await pasar(7_000);
    expect([cara(), $(".jv-soy").dataset.estado]).toEqual(["viaje", "mira"]);
  });

  it("quien está escribiendo oye igual cuánto falta, y si borra y suelta el campo pasa a la espera", async () => {
    abrir();
    await pasar(1_000);
    buscar("car");
    escribe(sellada({ u: 1 }));
    await pasar(7_000);
    expect(cara()).toBe("quien");
    expect($(".espera-reloj").textContent).not.toBe("");
    buscar("");
    await pasar(1_000);
    expect(cara()).toBe("viaje");
  });

  it("si el nombre que ganó no era el suyo, tiene No soy yo en la espera que sigue, y al elegir otro la marca se va", async () => {
    despues();
    abrir(primero);
    await pasar(1_000);
    await mostrar(1, primero);
    await mostrar(2, segundo);
    escribe(otro(sinEl, { u: 1 }));
    await pasar(7_000);
    expect([cara(), marca(), $(".jv-soy").dataset.estado, $(".jv-soy-lugar").hasAttribute("data-va"), $(".jv-soy").hasAttribute("data-quieta")]).toEqual(["viaje", true, "hola", true, false]);
    $("[data-otro]").click();
    expect($("#vivo").hasAttribute("data-busca")).toBe(true);
    buscar(nadie);
    $(".jv-soy-op").click();
    expect([marca(), fiesta(), $(".vv-pie b").textContent]).toEqual([false, "", nadie]);
  });

  it("No soy yo olvida ese nombre en el toque: si empieza el juego sin que elija otro, no vuelve", async () => {
    despues();
    abrir(primero);
    await pasar(1_000);
    await mostrar(1, primero);
    await mostrar(2, segundo);
    await pasar(8_000);
    $(".vv-gane").click();
    $(".vv-premio [data-no-soy]").click();
    expect(JSON.parse(localStorage.getItem("tinkazo.juntos.soy") ?? "{}")).toMatchObject({ nombre: null });
    escribe(otro(NOMBRES, { x: "j", m: 0, j: { n: 1, t: Date.now() + 9_000, p: 1 } }));
    await pasar(5_000);
    h.shows.at(-1)?.fin(true);
    escribe(otro(NOMBRES, { x: "m", m: 1 }));
    await pasar(5_000);
    expect([marca(), fiesta(), $("#vivo").hasAttribute("data-busca")]).toEqual([false, "", false]);
    expect($("#vivo").textContent).not.toMatch(/Ya ganaste|Es tuyo|Mandar mi foto/);
    expect($(".jv-soy").dataset.estado).toBe("mira");
  });

  it("quien se buscó tarde y ganó antes conserva su marca aunque el teléfono recargue la página", async () => {
    despues();
    abrir(null);
    await pasar(1_000);
    await mostrar(1, primero);
    await mostrar(2, segundo);
    $("[data-buscar]").click();
    buscar(primero);
    $(".jv-soy-op").click();
    expect(JSON.parse(localStorage.getItem("tinkazo.juntos.soy") ?? "{}")).toMatchObject({ nombre: primero, salio: true, premio: expect.stringMatching(/Termo|Bici/) });
  });

  it("al cerrarse la lista nada se mueve: los mismos botones, en su lugar, y lo escrito sigue", async () => {
    abrir();
    await pasar(1_000);
    buscar("car");
    const antes = [...document.querySelectorAll(".jv-soy button")], cambios = h.cuadritos;
    escribe(sellada({ u: 1 }));
    await pasar(9_000);
    expect(cara()).toBe("quien");
    expect([...document.querySelectorAll(".jv-soy button")]).toEqual(antes);
    expect([($("#jv-soy-q") as HTMLInputElement).value, h.cuadritos]).toEqual(["car", cambios]);
  });

  it("si los nombres cambian de lugar, el toque que ya venía en camino no elige a otra persona", async () => {
    abrir();
    await pasar(1_000);
    buscar("an");
    expect([...document.querySelectorAll(".jv-soy-op b")].map((x) => x.textContent)).toEqual(["Ana Quispe"]);
    lista = ["Ananda Arce", ...NOMBRES];
    escribe({ ...base(), q: 7, l: { ...L, h: huellaDeLaLista(lista) } });
    for (let i = 0; i < 40 && document.querySelectorAll(".jv-soy-op").length < 2; i++) await pasar(250);
    $(".jv-soy-op").click();
    expect(cara()).toBe("quien");
    await pasar(500);
    $(".jv-soy-op").click();
    expect($(".jv-soy-hola").textContent).toBe("Hola, Ananda Arce");
  });

  it("quien solo mira tiene Buscarme en la espera desde que empieza, y buscarse no la corta", async () => {
    abrir(null);
    await pasar(1_000);
    escribe(sellada({ u: 1 }));
    await pasar(7_000);
    expect([cara(), $(".jv-soy").dataset.estado, $(".jv-soy-lugar").hasAttribute("data-va")]).toEqual(["viaje", "mira", true]);
    $("[data-buscar]").click();
    expect($("#vivo").hasAttribute("data-busca")).toBe(true);
    await pasar(2_000);
    expect([cara(), $("#vivo").hasAttribute("data-busca")]).toEqual(["viaje", true]);
    buscar("beto");
    $(".jv-soy-op").click();
    expect([cara(), $("#vivo").hasAttribute("data-busca"), $(".vv-pie b").textContent]).toEqual(["viaje", false, "Beto Rojas"]);
  });

  it("entre un premio y otro, si es quien acaba de ganar, su fiesta es ahí mismo y con su foto", async () => {
    despues();
    abrir(null);
    await pasar(1_000);
    await mostrar(1, primero);
    expect([cara(), $(".jv-soy-lugar").hasAttribute("data-va")]).toEqual(["gano", true]);
    $("[data-buscar]").click();
    buscar(primero);
    $(".jv-soy-op").click();
    expect($("h1.espectador-ganadores").textContent).toContain(`¡Ganaste! ${primero}`);
    expect($(".vv-pie .vv-dice").textContent).toBe("Es tuyo. Acercate a quien organiza.");
    expect(h.vibro).toHaveBeenCalledWith("cartel");
    $("[data-mi-foto]").click();
    expect(h.foto.mock.calls[0]?.[0]).toBe(primero);
  });

  it("si ganó un premio de antes, se entera en el mismo toque, con su nombre, su premio y qué hacer", async () => {
    despues();
    abrir(null);
    await pasar(1_000);
    await mostrar(1, primero);
    await mostrar(2, segundo);
    $("[data-buscar]").click();
    buscar(primero);
    $(".jv-soy-op").click();
    expect(fiesta()).toMatch(new RegExp(`^¡Ganaste! ${primero}, (?:Bici|Termo)$`));
    expect($(".vv-premio .vv-suyo").textContent).toBe("Es tuyo. Acercate a quien organiza.");
    $(".vv-premio .vv-cerrar").click();
    expect([fiesta(), marca()]).toEqual(["", true]);
  });

  it("aunque la sala ya lo haya sacado de la lista que sigue, y también en la espera de ese sorteo", async () => {
    despues();
    abrir(null);
    await pasar(1_000);
    await mostrar(1, primero);
    await mostrar(2, segundo);
    escribe(otro(sinEl, { u: 1 }));
    await pasar(7_000);
    expect(cara()).toBe("viaje");
    $("[data-buscar]").click();
    buscar(primero);
    expect($(".jv-soy-op b").textContent).toBe(primero);
    $(".jv-soy-op").click();
    expect(fiesta()).toContain(primero);
    // Va a salir el juego: lo de encima se cierra, y no vuelve solo.
    escribe(otro(sinEl, { x: "j", m: 0, j: { n: 1, t: Date.now() + 9_000, p: 1 } }));
    await pasar(5_000);
    expect(fiesta()).toBe("");
  });

  it("¡Ganaste! no se pierde cuando la compu prepara la lista que sigue sin quien ganó", async () => {
    despues();
    abrir(segundo);
    await pasar(1_000);
    await mostrar(1, primero);
    await mostrar(2, segundo);
    const seVe = (): void => {
      expect(cara()).toBe("gano");
      expect($("h1.espectador-ganadores").textContent).toContain(`¡Ganaste! ${segundo}`);
      expect($(".vv-suyo").textContent).toBe("Es tuyo. Acercate a quien organiza.");
      expect($(".jv-soy").dataset.estado).toBe("hola");
      expect(esQuienMira(segundo)).toBe(true);
    };
    seVe();
    const sin = NOMBRES.filter((n) => n !== segundo);
    escribe(armando(sin));
    await pasar(20_000);
    seVe();
    // Empieza otro sorteo: queda la marca, que la vuelve a abrir.
    escribe(otro(sin, { u: 1 }));
    await pasar(7_000);
    expect([cara(), marca(), $(".jv-soy").dataset.estado]).toEqual(["viaje", true, "hola"]);
    $(".vv-gane").click();
    expect(fiesta()).toContain(`¡Ganaste! ${segundo}`);
    $(".vv-premio [data-mi-foto]").click();
    expect(h.foto.mock.calls[0]?.[0]).toBe(segundo);
  });

  const TRES = { w: 3, z: "1.er premio: Bici, 2.º premio: Termo, 3.er premio: Taza" };
  /** Tres premios de a uno, con los dos primeros ya mostrados acá. Quien mira ganó el segundo: detrás de su fiesta hay a quién ver. */
  const ganaElSegundo = async (): Promise<string> => {
    const orden = select(randomnessOf(h.firma), listHash(NOMBRES), NOMBRES.length, 3).map((i) => NOMBRES[i] as string), [uno, dos] = [1, 2].map((m) => orden[lugarRecienVisto(3, m, TRES.z) ?? 0] as string);
    despues();
    abrir(dos as string);
    await pasar(1_000);
    for (const [m, quien] of [[1, uno], [2, dos]] as const) {
      escribe(sellada({ ...TRES, x: "j", m: m - 1, j: { n: m, t: Date.now() + 6_500, p: 1 } }));
      await pasar(4_000);
      golpe(quien as string);
      h.shows.at(-1)?.fin(true);
      escribe(sellada({ ...TRES, x: "m", m }));
      await pasar(4_000);
    }
    return dos as string;
  };

  it("si la abrió otra vez y sale otro premio sin su juego, no tapa a quien acaba de ganar", async () => {
    const yo = await ganaElSegundo();
    $(".vv-cerrar").click();
    $(".vv-gane").click();
    expect(fiesta()).toContain(yo);
    escribe(sellada({ ...TRES, x: "m", m: 3 }));
    await pasar(8_000);
    expect([fiesta(), cara(), marca()]).toEqual(["", "todos", true]);
  });

  it("quien ganó la cierra cuando quiere, pasa a ver a todos y le queda la marca", async () => {
    await ganaElSegundo();
    expect([cara(), marca(), $(".vv-cerrar").hasAttribute("data-angosto")]).toEqual(["gano", false, false]);
    $(".vv-cerrar").click();
    expect([cara(), marca()]).toEqual(["todos", true]);
    await pasar(8_000);
    expect(cara()).toBe("todos");
  });

  it("su fiesta no suma una cruz si Ver a todos ya está abajo", async () => {
    despues();
    abrir(segundo);
    await pasar(1_000);
    await mostrar(1, primero);
    await mostrar(2, segundo);
    expect([cara(), $("h1.espectador-ganadores").textContent?.startsWith("¡Ganaste!"), !!document.querySelector(".vv-ver-todos"), document.querySelector(".vv-cerrar")]).toEqual(["gano", true, true, null]);
  });

  it("con un premio solo va si no hay No soy yo a la vista: quien se eligió recién la tiene solo donde ese botón no entra", async () => {
    for (const soy of [unico, null]) {
      Object.assign(app, { frozen: null, drawn: null });
      vi.setSystemTime(NACE + 90_000);
      escribe({ ...sellada({ x: "m", m: 1 }), o: undefined as never, w: 1, z: "Bici" });
      abrir(soy);
      await pasar(3_000);
      if (soy === null) {
        $("[data-buscar]").click();
        buscar(unico);
        $(".jv-soy-op").click();
      }
      expect([cara(), $("h1.espectador-ganadores").textContent]).toEqual(["gano", `¡Ganaste! ${unico}, Bici`]);
      expect([$(".vv-cerrar").hasAttribute("data-angosto"), !!document.querySelector(".vv-acciones [data-no-soy]")]).toEqual([soy === null, soy === null]);
      cerrarJuntos();
      otraPagina();
    }
  });

  it.each([["con un premio solo", 1], ["con el primero de dos, si la noche se corta ahí", 2]])("%s, quien había elegido mal su nombre llega a corregirlo desde su fiesta", async (_, w) => {
    const yo = w === 1 ? unico : primero;
    despues();
    escribe(w === 1 ? { ...sellada({ x: "m", m: 1 }), o: undefined as never, w: 1, z: "Bici" } : sellada({ x: "m", m: 1 }));
    abrir(yo);
    await pasar(3_000);
    expect([cara(), $("h1.espectador-ganadores").textContent?.startsWith(`¡Ganaste! ${yo}`)]).toEqual(["gano", true]);
    if (w === 2) {
      escribe({ ...base(), x: "c", q: 0, w: 1 });
      await pasar(8_000);
    }
    $(".vv-cerrar:not([data-angosto])").click();
    expect([cara(), marca()]).toEqual(["todos", true]);
    $(".vv-gane").click();
    $(".vv-premio [data-no-soy]").click();
    expect([fiesta(), $(".jv-soy").dataset.estado]).toEqual(["", "pregunta"]);
    buscar(nadie);
    $(".jv-soy-op").click();
    expect([marca(), $("#vivo").textContent?.includes("Es tuyo")]).toEqual([false, false]);
  });

  it("si recarga con otro sorteo en camino, la marca sigue, con su nombre y su premio", async () => {
    localStorage.setItem("tinkazo.juntos.soy", JSON.stringify({ noche: "Noche001", nombre: "Zoe Vega", salio: true, premio: "Termo", t: Date.now() }));
    escribe(sellada({ u: 1 }));
    abrir();
    await pasar(1_000);
    expect([cara(), marca()]).toEqual(["viaje", true]);
    $(".vv-gane").click();
    expect(fiesta()).toBe("¡Ganaste! Zoe Vega, Termo");
  });

  /** La página, como recién abierta. */
  const otraPagina = (): void => document.body.replaceChildren(...[...new DOMParser().parseFromString(PAGINA, "text/html").body.children].filter((x) => x.tagName !== "SCRIPT").map((x) => document.importNode(x, true)));

  /** Una lista donde sale una de las dos que se llaman igual, con un premio solo. */
  const conTocayas = (): { gana: string; todos: string[]; sello: (extra: Partial<Pizarra>) => Pizarra } => {
    for (let k = 0; ; k++) {
      const todos = ["Ana Quispe", "Ana Quispe (2)", "Beto Rojas", `Eva Luna ${"abcdefghijklmnopqrstuvwxyz"[k]}`];
      const gana = todos[select(randomnessOf(h.firma), listHash(todos), todos.length, 1)[0] as number] as string;
      if (gana.startsWith("Ana")) return { gana, todos, sello: (extra) => ({ ...sellada(extra), o: undefined as never, w: 1, z: "Bici", q: todos.length, l: { ...L, h: huellaDeLaLista(todos) } }) };
    }
  };
  const CUAL = "Hay 2 personas con ese nombre. Preguntale a quien organiza cuál es.";

  it("si hay dos con ese nombre no le asegura que es suyo: ni en la fiesta, ni al abrirla de nuevo, ni al recargar", async () => {
    const { gana, todos, sello } = conTocayas();
    lista = todos;
    despues();
    escribe(sello({ x: "m", m: 1 }));
    abrir(null);
    await pasar(2_000);
    $("[data-buscar]").click();
    buscar("ana quispe");
    [...document.querySelectorAll<HTMLElement>(".jv-soy-op")].find((b) => b.querySelector("b")?.textContent === gana)?.click();
    const dicen = (): string[] => [...document.querySelectorAll(".vv-suyo")].map((x) => x.textContent ?? "");
    expect(dicen().length).toBeGreaterThan(0);
    expect(new Set(dicen())).toEqual(new Set([CUAL]));
    if (!fiesta()) {
      $(".vv-cerrar")?.click();
      $(".vv-gane").click();
    }
    expect($(".vv-premio .vv-suyo").textContent).toBe(CUAL);
    cerrarJuntos();
    expect(JSON.parse(localStorage.getItem("tinkazo.juntos.soy") ?? "{}")).toMatchObject({ nombre: gana, salio: true, duda: 2 });
  });

  it("a quien eligió el otro número no le asegura que no le tocó: también le dice a quién preguntarle", async () => {
    const { gana, todos, sello } = conTocayas(), otra = todos.find((n) => n.startsWith("Ana") && n !== gana) as string;
    lista = todos;
    despues();
    escribe(sello({ x: "m", m: 1 }));
    for (const [quien, dice] of [[otra, CUAL], ["Beto Rojas", "Esta vez no te tocó. Gracias por venir."]] as const) {
      abrir(quien);
      await pasar(2_000);
      expect([$(".vv-suyo.vv-no").textContent?.endsWith(dice), marca()], quien).toEqual([true, false]);
      cerrarJuntos();
      document.body.replaceChildren(...[...new DOMParser().parseFromString(PAGINA, "text/html").body.children].filter((x) => x.tagName !== "SCRIPT").map((x) => document.importNode(x, true)));
    }
  });

  it("con el golpe tampoco: el pie le dice a quién preguntarle", async () => {
    const { gana, todos, sello } = conTocayas();
    lista = todos;
    despues();
    escribe(sello({}));
    abrir(gana);
    await pasar(1_000);
    escribe(sello({ x: "j", m: 0, j: { n: 1, t: Date.now() + 6_500, p: 1 } }));
    await pasar(4_000);
    golpe(gana);
    expect($(".vv-pie .vv-dice").textContent).toBe(CUAL);
  });

  it("si el nombre salió en una lista anterior y también está en la de ahora, le dice que ya salió, y no que es suyo", async () => {
    despues();
    abrir(null);
    await pasar(1_000);
    await mostrar(1, primero);
    await mostrar(2, segundo);
    escribe(otro([...NOMBRES, "Gabi Soria"], { u: 1 }));
    await pasar(7_000);
    $("[data-buscar]").click();
    buscar(primero);
    $(".jv-soy-op").click();
    expect($(".vv-premio .vv-suyo").textContent).toBe("Ese nombre ya salió antes. Si sos vos, acercate a quien organiza.");
  });

  it.each([["antes de que saliera", true], ["con ese resultado a la vista", false]])("quien se eligió %s no tiene ninguna duda, aunque la lista de ahora sea otra", async (_, antes) => {
    despues();
    abrir(antes ? primero : null);
    await pasar(1_000);
    await mostrar(1, primero);
    await mostrar(2, segundo);
    if (!antes) {
      $("[data-buscar]").click();
      buscar(primero);
      $(".jv-soy-op").click();
      expect($(".vv-premio .vv-suyo").textContent).toBe("Es tuyo. Acercate a quien organiza.");
      $(".vv-premio .vv-cerrar").click();
    }
    escribe(otro([...NOMBRES, "Gabi Soria"], { u: 1 }));
    await pasar(7_000);
    $(".vv-gane").click();
    expect($(".vv-premio .vv-suyo").textContent).toBe("Es tuyo. Acercate a quien organiza.");
  });

  it("quien tocó un nombre que no era el suyo lo corrige desde ¡Ganaste!, con el resultado todavía a la vista", async () => {
    despues();
    abrir(primero);
    await pasar(1_000);
    await mostrar(1, primero);
    await mostrar(2, segundo);
    await pasar(8_000);
    expect([cara(), marca()]).toEqual(["todos", true]);
    $(".vv-gane").click();
    $(".vv-premio [data-no-soy]").click();
    expect([fiesta(), $("#vivo").hasAttribute("data-busca"), $(".jv-soy").dataset.estado]).toEqual(["", true, "pregunta"]);
    buscar(nadie);
    $(".jv-soy-op").click();
    expect([marca(), $(".vv-suyo.vv-no").textContent]).toEqual([false, `${nadie} Esta vez no te tocó. Gracias por venir.`]);
  });

  it("quien toca el nombre de quien ganó y no es, lo corrige ahí mismo, y a la persona de verdad no le queda nada suyo a la vista", async () => {
    despues();
    abrir(null);
    await pasar(1_000);
    await mostrar(1, primero);
    await mostrar(2, segundo);
    $("[data-buscar]").click();
    buscar(segundo);
    $(".jv-soy-op").click();
    expect([cara(), $("h1.espectador-ganadores").textContent?.startsWith("¡Ganaste!")]).toEqual(["gano", true]);
    $(".vv-acciones [data-no-soy]").click();
    expect([$("#vivo").hasAttribute("data-busca"), $(".jv-soy").dataset.estado]).toEqual([true, "pregunta"]);
    buscar(nadie);
    $(".jv-soy-op").click();
    expect([cara(), $("h1.espectador-ganadores").textContent?.startsWith("Ganó"), marca()]).toEqual(["gano", true, false]);
    for (const x of ["[data-mi-foto]", "[data-no-soy]", ".vv-cerrar"]) expect(document.querySelector(`.vv-escena ${x}`), x).toBeNull();
    expect([$(".vv-suyo.vv-no").textContent, $("[data-compartir]").classList.contains("vv-tecla")]).toEqual([`${nadie} Esta vez no te tocó. Gracias por venir.`, true]);
  });

  it("si en lugar de quien ganó un premio es quien ganó otro, la foto que manda es la suya", async () => {
    despues();
    abrir(null);
    await pasar(1_000);
    await mostrar(1, primero);
    await mostrar(2, segundo);
    $("[data-buscar]").click();
    buscar(segundo);
    $(".jv-soy-op").click();
    $(".vv-acciones [data-no-soy]").click();
    buscar(primero);
    $(".jv-soy-op").click();
    $(".vv-acciones [data-mi-foto]").click();
    expect(h.foto.mock.calls[0]?.[0]).toBe(primero);
  });

  it("quien eligió su nombre antes no tiene ese botón en su fiesta: lo que ve es su premio", async () => {
    despues();
    abrir(segundo);
    await pasar(1_000);
    await mostrar(1, primero);
    await mostrar(2, segundo);
    expect([cara(), document.querySelector(".vv-acciones [data-no-soy]")]).toEqual(["gano", null]);
  });

  it("con el resultado todavía a la vista y la lista que sigue ya armada con ese nombre, tampoco le asegura que es suyo", async () => {
    despues();
    abrir(null);
    await pasar(1_000);
    await mostrar(1, primero);
    await mostrar(2, segundo);
    escribe(armando([...NOMBRES, "Gabi Soria"]));
    await pasar(9_000);
    $("[data-buscar]").click();
    buscar(primero);
    $(".jv-soy-op").click();
    const YA = "Ese nombre ya salió antes. Si sos vos, acercate a quien organiza.";
    expect($(".vv-premio .vv-suyo").textContent).toBe(YA);
    // Y al cerrarla, lo que queda abajo dice lo mismo.
    $(".vv-premio .vv-cerrar").click();
    await pasar(7_000);
    expect([$(".vv-escena .vv-acciones .vv-suyo").textContent, $("#vivo").textContent?.includes("Es tuyo")]).toEqual([YA, false]);
  });

  it("quien ganó dos veces en el mismo sorteo ve los dos premios, en la ventana y en su foto", async () => {
    // Una persona con dos participaciones, y las dos salieron.
    const l = { ...L };
    let g: number[] = [];
    // Los renglones cambian la huella y con ella quién sale: se le da ese nombre a los dos que salgan.
    for (let v = 0; v < 400; v++) {
      const prueba = NOMBRES.map((n, i) => (i < 2 ? `Eva Luna (${i + 1}/2)` : `${n} ${v}`));
      g = select(randomnessOf(h.firma), listHash(prueba), prueba.length, 2);
      if (g.every((i) => prueba[i]?.startsWith("Eva Luna"))) {
        lista = prueba;
        l.h = huellaDeLaLista(prueba);
        break;
      }
    }
    expect(g.every((i) => lista[i]?.startsWith("Eva Luna"))).toBe(true);
    despues();
    escribe({ ...sellada({ x: "m", m: 2 }), q: lista.length, l });
    abrir("Eva Luna");
    await pasar(3_000);
    $(".vv-cerrar")?.click();
    $(".vv-gane").click();
    const dice = fiesta();
    for (const p of ["Bici", "Termo"]) expect(dice).toContain(p);
    $(".vv-premio [data-mi-foto]").click();
    for (const p of ["Bici", "Termo"]) expect(h.foto.mock.calls[0]?.[1]).toContain(p);
  });

  /** El teléfono se apaga, o se queda sin internet, justo cuando sale quien ganó. */
  const seLoPierde = async (soy: string | null, sigue: () => Pizarra, mas: Partial<Opciones> = {}): Promise<void> => {
    escribe({ ...sellada(), o: undefined as never, w: 1, z: "Bici" });
    abrir(soy, mas);
    await pasar(5_000);
    expect(cara()).toBe("viaje");
    red = false;
    await pasar(20_000);
    escribe(sigue());
    red = true;
    await pasar(12_000);
  };
  const unico = NOMBRES[select(randomnessOf(h.firma), listHash(NOMBRES), NOMBRES.length, 1)[0] as number] as string;
  const YA_SALIO: { t: NonNullable<Pizarra["t"]> } = { t: { r: R, net: "testnet", k: "CDNWNY26VWXM7ISXJD2OFWDUAPIOAJTR5TMAXFFHWWUHZWGCEWDKYV3A", i: "7", m: 1, w: 1, q: NOMBRES.length, z: "Bici", g: [[0, unico]] } };
  const sinUnico = NOMBRES.filter((n) => n !== unico), QUITADO = [marcaDeQuitado(R, unico)];

  it("con el teléfono apagado cuando salió, quien ganó se entera al volver, aunque la sala ya arme otra lista sin su nombre", async () => {
    despues();
    await seLoPierde(unico, () => ({ ...armando(NOMBRES.filter((n) => n !== unico)), ...YA_SALIO }));
    expect($("h1.espectador-ganadores, .vv-tabla .soy").textContent).toContain(unico);
    expect([marca() || cara() === "gano", h.vibro.mock.calls.length]).toEqual([true, 1]);
    expect(JSON.parse(localStorage.getItem("tinkazo.juntos.soy") ?? "{}")).toMatchObject({ nombre: unico, salio: true, premio: "Bici" });
  });

  it("y si la sala ya selló el que sigue, le queda algo para abrir, sin que nada tape la espera, y si no lo toca se entera cuando ese termina, aunque el número del que se perdió no llegue nunca", async () => {
    vi.setSystemTime(NACE - 20_000);
    await seLoPierde(unico, () => ({ ...otro(sinUnico, { u: 1 }), ...YA_SALIO }), { traer: () => new Promise(() => undefined) });
    // Con otro en marcha nada sale solo, y la marca no dice qué es (#955).
    expect([cara(), $(".vv-gane").textContent, marca(), fiesta(), cuenta()]).toEqual(["viaje", "Tocá acá", true, "", ""]);
    escribe({ ...armando(sinUnico), ...YA_SALIO });
    await pasar(12_000);
    expect([fiesta(), $(".vv-premio .vv-suyo").textContent]).toEqual([`¡Ganaste! ${unico}, Bici`, "Es tuyo. Acercate a quien organiza."]);
  });

  it("si la sala no dice que lo mostró, no se adivina: la espera del que sigue no nombra a nadie", async () => {
    despues();
    await seLoPierde(unico, () => otro(NOMBRES.filter((n) => n !== unico), { u: 1 }));
    expect([cara(), marca(), fiesta()]).toEqual(["viaje", false, ""]);
  });

  it("quien vuelve con el resultado de otro sorteo a la vista, y ganó el que se perdió, tiene su fiesta, y una sola vez", async () => {
    despues();
    // Vio uno anterior, donde no ganó, y el teléfono se le apagó durante el que ganó.
    const antes = { ...sellada({ x: "m", m: 1 }), o: undefined as never, w: 1, z: "Taza", d: { ...(sellada().d as NonNullable<Pizarra["d"]>), i: "6" } };
    const ganoAntes = unico;
    escribe(antes);
    abrir(NOMBRES.find((n) => n !== ganoAntes) as string);
    await pasar(3_000);
    const yo = JSON.parse(localStorage.getItem("tinkazo.juntos.soy") ?? "{}") as { nombre: string };
    expect(["gano", "todos"]).toContain(cara());
    red = false;
    await pasar(10_000);
    escribe({ ...armando(NOMBRES), t: { ...YA_SALIO.t, i: "9", r: R + 5, g: [[0, yo.nombre]] } });
    red = true;
    await pasar(16_000);
    expect(fiesta()).toBe(`¡Ganaste! ${yo.nombre}, Bici`);
    $(".vv-premio .vv-cerrar").click();
    await pasar(12_000);
    expect([fiesta(), marca()]).toEqual(["", true]);
  });

  it("si el sorteo que sigue se sella con su premio abierto en grande, la ventana deja ver la espera, y la marca queda", async () => {
    despues();
    escribe({ ...armando(sinUnico), ...YA_SALIO });
    abrir(unico);
    await pasar(5_000);
    expect(fiesta()).toContain("¡Ganaste!");
    vi.setSystemTime(roundTime(R + 200) * 1000 - 50_000);
    escribe({ ...otro(sinUnico, { u: 1 }), ...YA_SALIO });
    await pasar(8_000);
    expect([cara(), document.querySelector(".vv-premio"), marca()]).toEqual(["viaje", null, true]);
    // La que abre la persona en la espera se queda.
    $(".vv-gane").click();
    await pasar(5_000);
    expect(fiesta()).toContain("¡Ganaste!");
  });

  it("quien entra entre dos sorteos, sin ninguna lista a la vista, igual puede decir quién es, y si ganó se entera", async () => {
    despues();
    escribe({ x: "e", q: 0, w: 1, g: "race", p: "normal", ...YA_SALIO });
    abrir();
    await pasar(1_000);
    expect([cara(), $(".jv-soy-lugar").hasAttribute("data-va"), $(".jv-soy").dataset.estado]).toEqual(["mira", true, "mira"]);
    await pasar(1_000);
    $("[data-buscar]").click();
    buscar(unico);
    await pasar(500);
    // Quien no ganó no lee que no está: esta lista no llegó nunca, y no hay qué avisar.
    buscar("Zoe Marca");
    expect([$(".jv-soy-linea").textContent, document.querySelector("[data-avisar]")]).toEqual(["Todavía se está armando la lista. Quedate acá.", null]);
    buscar(unico);
    $(".jv-soy-op").click();
    expect([fiesta(), cuenta()]).toEqual(["", "3"]);
    await pasar(3_000);
    expect(fiesta()).toBe(`¡Ganaste! ${unico}, Bici`);
  });

  it("si su premio se sortea de nuevo porque no estaba, la marca se va, y no vuelve al recargar (#744)", async () => {
    vi.setSystemTime(NACE + 90_000);
    escribe({ ...sellada({ x: "m", m: 1 }), o: undefined as never, w: 1, z: "Bici" });
    abrir(unico);
    await pasar(3_000);
    expect(marca() || cara() === "gano").toBe(true);
    vi.setSystemTime(roundTime(R + 200) * 1000 - 50_000);
    escribe(otro(sinUnico, { u: 1, v: [unico], f: QUITADO, t: { ...YA_SALIO.t, g: [] } }));
    await pasar(8_000);
    expect([cara(), marca(), $(".vv-pie .vv-dice").textContent]).toEqual(["viaje", false, "Tu premio se sortea de nuevo porque no estabas. Si estás, hablá con quien organiza."]);
    expect(JSON.parse(localStorage.getItem("tinkazo.juntos.soy") ?? "{}")).not.toHaveProperty("salio");
  });

  it.each([["con el que sigue ya sellado", true], ["con la sala armando otra lista", false]])("si lo marcaron y su premio salió para otra persona con el teléfono apagado, al volver %s nada le dice que ganó (#744)", async (_, sellado) => {
    vi.setSystemTime(NACE + 90_000);
    escribe({ ...sellada({ x: "m", m: 1 }), o: undefined as never, w: 1, z: "Bici" });
    abrir(unico);
    await pasar(3_000);
    expect(marca() || cara() === "gano").toBe(true);
    red = false;
    await pasar(10_000);
    // El de antes ya es el reemplazo: del original la pizarra solo dice que se le quitó.
    const t = { ...YA_SALIO.t, i: "9", r: R + 60, q: sinUnico.length, g: [[0, sinUnico[0] as string]] as [number, string][] };
    if (sellado) vi.setSystemTime(roundTime(R + 200) * 1000 - 50_000);
    escribe(sellado ? otro(NOMBRES, { u: 1, f: QUITADO, t }) : { ...armando(NOMBRES), f: QUITADO, t });
    red = true;
    await pasar(12_000);
    expect([marca(), fiesta()]).toEqual([false, ""]);
    expect($("#vivo").textContent).not.toMatch(/Es tuyo|Ya ganaste/);
    expect(JSON.parse(localStorage.getItem("tinkazo.juntos.soy") ?? "{}")).not.toHaveProperty("salio");
    if (!sellado) expect($(".vv-escena").textContent).toContain("Tu premio se sorteó de nuevo porque no estabas.");
  });

  describe("a quien ganó dos premios, uno ya se le pagó y para el otro no estaba (#744)", () => {
    const doble = [unico, ...NOMBRES], suyo = { i: "Lista001", k: "A".repeat(22), h: huellaDeLaLista(doble) };
    // Con esa línea dos veces en la lista, el resultado se arma a mano: en este sorteo gana los dos.
    const dos = Array.from({ length: 400 }, (_, i) => [...Array.from({ length: i % 7 }, (_x, k) => `Relleno ${i} ${k}`), ...doble]).find((l) => select(randomnessOf(h.firma), listHash(l), l.length, 2).every((i) => l[i] === unico)) as string[];
    const quedaron = dos.filter((n) => n !== unico), T2: NonNullable<Pizarra["t"]> = { ...YA_SALIO.t, m: 2, w: 2, q: new Set(dos).size, z: PREMIOS, g: [[0, unico]] };
    const loVioTodo = async (): Promise<void> => {
      vi.setSystemTime(NACE + 90_000);
      lista = dos;
      escribe({ ...sellada({ x: "m", m: 2 }), q: dos.length, l: { ...suyo, h: huellaDeLaLista(dos) } });
      abrir(unico);
      await pasar(3_000);
      $(".vv-cerrar")?.click();
      if (marca()) $(".vv-gane").click();
      for (const p of ["Bici", "Termo"]) expect($("#vivo").textContent).toContain(p);
      $(".vv-premio .vv-cerrar")?.click();
    };
    const leQueda = (): void => {
      expect(marca()).toBe(true);
      $(".vv-gane").click();
      expect(fiesta()).toBe(`¡Ganaste! ${unico}, Bici`);
      $(".vv-premio .vv-cerrar").click();
    };

    it("mientras se arma el reemplazo y con él sellado, le queda el pagado y se le va solo el otro", async () => {
      await loVioTodo();
      escribe({ ...armando(quedaron), r: [unico], t: T2 });
      await pasar(8_000);
      vi.setSystemTime(roundTime(R + 200) * 1000 - 50_000);
      escribe(otro(quedaron, { u: 1, v: [unico], f: [marcaDeQuitado(R, unico, 1)], t: T2 }));
      await pasar(8_000);
      expect(cara()).toBe("viaje");
      leQueda();
    });

    it("con el teléfono apagado todo ese rato, igual", async () => {
      await loVioTodo();
      red = false;
      await pasar(10_000);
      vi.setSystemTime(roundTime(R + 200) * 1000 - 50_000);
      escribe(otro(quedaron, { u: 1, f: [marcaDeQuitado(R, unico, 1)], t: { ...T2, i: "9", r: R + 60, w: 1, m: 1, g: [[0, quedaron[0] as string]] } }));
      red = true;
      await pasar(12_000);
      leQueda();
    });

    it("si aparece antes, vuelve a tener los dos", async () => {
      await loVioTodo();
      escribe({ ...armando(quedaron), r: [unico], t: T2 });
      await pasar(8_000);
      escribe({ ...sellada({ x: "m", m: 2 }), q: dos.length, l: { ...suyo, h: huellaDeLaLista(dos) } });
      await pasar(8_000);
      $(".vv-cerrar")?.click();
      if (marca()) $(".vv-gane").click();
      for (const p of ["Bici", "Termo"]) expect($("#vivo").textContent).toContain(p);
    });

    /** El reemplazo ya se sorteó y la sala va por otro: del original queda solo la marca de ese premio. */
    const yaVaPorOtro = (): Pizarra => ({ ...armando(quedaron), f: [marcaDeQuitado(R, unico, 1)], t: { ...T2, i: "9", r: R + 60, w: 1, m: 1, g: [[0, quedaron[0] as string]] } });
    const anotado = (): Record<string, unknown> => JSON.parse(localStorage.getItem("tinkazo.juntos.soy") ?? "{}") as Record<string, unknown>;

    it.each([["antes de saberlo", false], ["después de saberlo", true]])("si recarga la página %s, le queda solo el pagado: el otro no vuelve a salir como suyo", async (_, sabia) => {
      await loVioTodo();
      expect(anotado().premio).toMatch(/Bici.*Termo|Termo.*Bici/);
      if (!sabia) cerrarJuntos();
      escribe(yaVaPorOtro());
      if (sabia) {
        await pasar(8_000);
        cerrarJuntos();
      }
      ponerLaPagina();
      abrir();
      await pasar(3_000);
      leQueda();
      expect(anotado()).toMatchObject({ salio: true, premio: "Bici", lugares: [0] });
      // Si con el sorteo que sigue también se le va el otro, no le queda nada anotado.
      $(".vv-gane").click();
      vi.setSystemTime(roundTime(R + 200) * 1000 - 50_000);
      escribe(otro(quedaron, { u: 1, f: [marcaDeQuitado(R, unico)] }));
      await pasar(8_000);
      expect([fiesta(), marca()]).toEqual(["", false]);
      expect(anotado()).not.toHaveProperty("salio");
    });

    it("lo que quedó anotado sin decir de qué lugares era se olvida: no se sabe cuál le queda", async () => {
      despues();
      escribe(yaVaPorOtro());
      localStorage.setItem("tinkazo.juntos.soy", JSON.stringify({ noche: "Noche001", nombre: unico, salio: true, premio: "Bici, Termo", ronda: R, t: Date.now() }));
      abrir();
      await pasar(3_000);
      expect([marca(), fiesta()]).toEqual([false, ""]);
      expect(anotado()).not.toHaveProperty("salio");
    });

    it("con el resultado todavía a la vista, marcada como que no está conserva el pagado, y si aparece tiene los dos", async () => {
      await loVioTodo();
      const aLaVista = (mas: Partial<Pizarra>): void => escribe({ ...sellada({ x: "m", m: 2 }), q: dos.length, l: { ...suyo, h: huellaDeLaLista(dos) }, ...mas });
      aLaVista({ r: [unico], c: [0] });
      await pasar(8_000);
      leQueda();
      expect($("#vivo").textContent).toContain("Te marcaron como que no estás.");
      aLaVista({});
      await pasar(8_000);
      $(".vv-gane").click();
      for (const p of ["Bici", "Termo"]) expect(fiesta()).toContain(p);
    });
  });

  it("y si después gana en otro sorteo, ese premio sí es suyo", async () => {
    despues();
    escribe({ ...armando(NOMBRES), f: QUITADO, t: { ...YA_SALIO.t, i: "9", r: R + 60 } });
    abrir(unico);
    await pasar(5_000);
    expect([fiesta(), $(".vv-premio .vv-suyo").textContent]).toEqual([`¡Ganaste! ${unico}, Bici`, expect.stringMatching(/Es tuyo|Ese nombre ya salió/)]);
  });

  it("con un solo premio, a quien no estaba no le vuelve la marca: ni con el reemplazo sellado, ni al salir, ni en lo que sigue (#744)", async () => {
    vi.setSystemTime(NACE + 90_000);
    escribe({ ...sellada({ x: "m", m: 1 }), o: undefined as never, w: 1, z: "Bici" });
    let espera: Promise<void> | null = null, llega = (): void => undefined;
    abrir(unico, { leer: async (d) => (d.id === L.i && (await espera), leer(d)) });
    await pasar(3_000);
    // Lo que escribe la sala: el sorteo de antes va sin nadie.
    const t = { ...YA_SALIO.t, g: [] }, pasa = async (p: Pizarra, ms = 8_000): Promise<void> => {
      escribe(p);
      for (let i = 0; i < ms / 500; i++) {
        await pasar(500);
        if (i > 12) expect([marca(), fiesta()], p.x).toEqual([false, ""]);
      }
    };
    await pasa({ ...armando(sinUnico), r: [unico], t });
    vi.setSystemTime(roundTime(R + 200) * 1000 - 50_000);
    // Con mala señal la lista nueva tarda: mientras tanto tampoco.
    espera = new Promise((r) => (llega = r));
    await pasa(otro([...sinUnico].reverse(), { u: 1, v: [unico], f: QUITADO, t }));
    llega();
    await pasa({ ...pizarra });
    vi.setSystemTime(roundTime(R + 200) * 1000 + 60_000);
    await pasa(otro([...sinUnico].reverse(), { x: "m", m: 1, v: [unico], f: QUITADO, t }));
    await pasa({ ...armando(NOMBRES), f: QUITADO, t: { ...YA_SALIO.t, i: "8", r: R + 200, g: [[0, sinUnico[0] as string]] } }, 12_000);
    expect(JSON.parse(localStorage.getItem("tinkazo.juntos.soy") ?? "{}")).not.toHaveProperty("salio");
  });

  /** Nada de lo que se ve dice que el premio es de quien mira, ni que no le tocó. */
  const nadaSuyo = (): void => {
    expect($("#vivo").textContent).not.toMatch(/¡Ganaste! |Es tuyo|Ya ganaste|no te tocó/);
    expect([marca(), fiesta(), document.querySelector("[data-mi-foto]")]).toEqual([false, "", null]);
    expect(h.suya?.()).toBe(false);
  };
  const conUnPremio = async (): Promise<void> => {
    vi.setSystemTime(NACE + 90_000);
    escribe({ ...sellada({ x: "m", m: 1 }), o: undefined as never, w: 1, z: "Bici" });
    abrir(unico);
    await pasar(3_000);
    expect([$("h1.espectador-ganadores").textContent, $(".vv-suyo").textContent, h.suya?.()]).toEqual([`¡Ganaste! ${unico}, Bici`, "Es tuyo. Acercate a quien organiza.", true]);
  };

  it.each([["marcada como que no está", (): Partial<Pizarra> => ({ r: [unico] })], ["con su premio ya sorteado de nuevo", (): Partial<Pizarra> => ({ f: QUITADO })]])("%s, si la noche termina no le vuelve a decir que es suyo (#744)", async (_, marcas) => {
    await conUnPremio();
    escribe({ ...sellada({ x: "m", m: 1, ...marcas() }), o: undefined as never, w: 1, z: "Bici" });
    await pasar(8_000);
    nadaSuyo();
    esta = false;
    await pasar(40_000);
    // Y sigue leyendo por qué, y a quién hablarle.
    expect($(".jv-sigue").textContent).toBe(`${marcas().r ? "Te marcaron como que no estás. Si estás, acercate ya a quien organiza." : "Tu premio se sorteó de nuevo porque no estabas. Si tenés dudas, hablá con quien organiza."} El sorteo en vivo terminó.`);
    nadaSuyo();
  });

  it("si la noche termina, a quien no ganó no se le dice nada de quien faltó", async () => {
    vi.setSystemTime(NACE + 90_000);
    escribe({ ...sellada({ x: "m", m: 1, r: [unico] }), o: undefined as never, w: 1, z: "Bici" });
    abrir(sinUnico[0] as string);
    await pasar(3_000);
    esta = false;
    await pasar(40_000);
    expect($(".jv-sigue").textContent).toBe("El sorteo en vivo terminó.");
  });

  it("si la marcaron y la sala cambia la lista sin sortear lo suyo de nuevo, no le vuelve ¡Ganaste!, tampoco al recargar, y sabe por qué (#744)", async () => {
    await conUnPremio();
    escribe({ ...sellada({ x: "m", m: 1, r: [unico] }), o: undefined as never, w: 1, z: "Bici" });
    await pasar(8_000);
    nadaSuyo();
    // La sala ya la sacó de quienes ganaron, y no repite que la marcó.
    const t = { ...YA_SALIO.t, g: [] };
    escribe({ ...armando(["Uno Paz", "Dos Paz", "Tres Paz"]), t });
    await pasar(8_000);
    nadaSuyo();
    expect($("#vivo").textContent).toContain("Te marcaron como que no estás. Si estás, acercate ya a quien organiza.");
    cerrarJuntos();
    document.body.replaceChildren(...[...new DOMParser().parseFromString(PAGINA, "text/html").body.children].filter((x) => x.tagName !== "SCRIPT").map((x) => document.importNode(x, true)));
    abrir();
    await pasar(4_000);
    nadaSuyo();
    // Y en lo que sigue tampoco, aunque la sala ya no nombre ese sorteo.
    escribe({ ...armando(["Uno Paz", "Dos Paz", "Tres Paz"]), t: { ...YA_SALIO.t, i: "9", r: R + 60, g: [[0, "Uno Paz"]] } });
    await pasar(8_000);
    nadaSuyo();
  });

  it("si apareció justo cuando la sala cambiaba la lista, lo suyo vuelve: la sala la sigue contando entre quienes ganaron (#744)", async () => {
    await conUnPremio();
    escribe({ ...sellada({ x: "m", m: 1, r: [unico] }), o: undefined as never, w: 1, z: "Bici" });
    await pasar(8_000);
    nadaSuyo();
    escribe({ ...armando(sinUnico), ...YA_SALIO });
    await pasar(8_000);
    expect($("#vivo").textContent).toContain("Es tuyo. Acercate a quien organiza.");
  });

  it("con varios premios y la sala cortada a la mitad, a quien ganó no se le saca lo suyo porque la sala no llegó a contarlo", async () => {
    despues();
    abrir(segundo);
    await pasar(1_000);
    await mostrar(1, primero);
    await mostrar(2, segundo);
    escribe({ ...armando(NOMBRES), t: { ...YA_SALIO.t, m: 1, w: 2, z: PREMIOS, g: [[lugarRecienVisto(2, 1, PREMIOS) ?? 0, primero]] } });
    await pasar(8_000);
    expect(marca() || $("h1.espectador-ganadores").textContent?.startsWith("¡Ganaste!")).toBe(true);
  });

  it("la ventana abierta se cierra si el premio que muestra ya no es suyo, aunque tenga otro de antes (#744)", async () => {
    despues();
    const nuevo = { ...YA_SALIO.t, i: "9", r: R + 60, z: "Termo" };
    escribe({ ...armando(NOMBRES), ...YA_SALIO });
    abrir(unico);
    await pasar(5_000);
    $(".vv-premio .vv-cerrar").click();
    escribe({ ...armando(NOMBRES), t: nuevo });
    await pasar(11_000);
    expect(fiesta()).toBe(`¡Ganaste! ${unico}, Termo`);
    escribe({ ...armando(NOMBRES), f: [marcaDeQuitado(R + 60, unico)], t: { ...nuevo, g: [] } });
    await pasar(8_000);
    expect([fiesta(), marca()]).toEqual(["", true]);
    $(".vv-gane").click();
    expect(fiesta()).toBe(`¡Ganaste! ${unico}, Bici`);
    // Esa sí es suya: no se cierra sola.
    await pasar(8_000);
    expect(fiesta()).toBe(`¡Ganaste! ${unico}, Bici`);
  });

  it("con su premio ya sorteado de nuevo y ese resultado todavía a la vista, la tarjeta y sus botones son los de cualquiera (#744)", async () => {
    await conUnPremio();
    escribe({ ...armando(NOMBRES), f: QUITADO });
    await pasar(8_000);
    expect([cara(), $("h1.espectador-ganadores").textContent]).toEqual(["gano", `Ganó ${unico}, Bici`]);
    nadaSuyo();
    expect($("[data-compartir]").classList.contains("vv-tecla")).toBe(true);
    expect($(".vv-acciones .jv-sigue").textContent).toContain("Tu premio se sorteó de nuevo porque no estabas.");
  });

  it("si la marcaron y apareció, vuelve su fiesta entera, sin nada de quien se eligió tarde (#744)", async () => {
    // Los cuadritos tardan, como en un teléfono de verdad.
    h.tarda = 300;
    await conUnPremio();
    for (const r of [[unico], []]) {
      escribe({ ...sellada({ x: "m", m: 1, ...(r.length ? { r } : {}) }), o: undefined as never, w: 1, z: "Bici" });
      await pasar(8_000);
      if (r.length) nadaSuyo();
    }
    expect([$("h1.espectador-ganadores").textContent, !!document.querySelector("[data-mi-foto]"), h.suya?.()]).toEqual([`¡Ganaste! ${unico}, Bici`, true, true]);
    expect([document.querySelector(".vv-escena [data-no-soy]"), document.querySelectorAll(".vv-escena .vv-cerrar:not([data-angosto])").length]).toEqual([null, 1]);
  });

  it("lo mismo con premios por salir: al volver su fiesta no trae No soy yo (#744)", async () => {
    h.tarda = 300;
    despues();
    abrir(primero);
    await pasar(1_000);
    await mostrar(1, primero);
    for (const r of [[primero], []]) {
      escribe(sellada({ x: "m", m: 1, ...(r.length ? { r } : {}) }));
      await pasar(8_000);
      if (r.length) nadaSuyo();
    }
    expect([$("h1.espectador-ganadores").textContent?.startsWith("¡Ganaste!"), !!document.querySelector("[data-mi-foto]")]).toEqual([true, true]);
    expect([document.querySelector(".vv-escena [data-no-soy]"), document.querySelectorAll(".vv-escena .vv-cerrar:not([data-angosto])").length]).toEqual([null, 1]);
  });

  it("con todos los premios en un juego, a quien marcaron no le vuelve ¡Ganaste! al recargar con la lista ya cambiada (#744)", async () => {
    const tres = { o: undefined as never, w: 3, z: "1.er premio: Bici, 2.º premio: Termo, 3.er premio: Taza" };
    const salieron = select(randomnessOf(h.firma), listHash(NOMBRES), NOMBRES.length, 3).map((i) => NOMBRES[i] as string), yo = salieron[1] as string;
    despues();
    escribe({ ...sellada({ x: "m", m: 1 }), ...tres });
    abrir(yo);
    await pasar(3_000);
    expect($("#vivo").textContent).toContain("Ya ganaste. Acercate a quien organiza.");
    expect(JSON.parse(localStorage.getItem("tinkazo.juntos.soy") ?? "{}")).toMatchObject({ nombre: yo, salio: true });
    escribe({ ...sellada({ x: "m", m: 1, r: [yo] }), ...tres });
    await pasar(8_000);
    expect(marca()).toBe(false);
    // Lo que escribe la sala (`sala.test.ts`): mostró los tres, y a quien marcó ya no la nombra.
    const t = { ...YA_SALIO.t, m: 3, w: 3, z: tres.z, g: salieron.flatMap((n, k): [number, string][] => (n === yo ? [] : [[k, n]])) };
    escribe({ ...armando(["Uno Paz", "Dos Paz", "Tres Paz"]), t });
    await pasar(8_000);
    expect([marca(), fiesta()]).toEqual([false, ""]);
    cerrarJuntos();
    otraPagina();
    abrir();
    await pasar(4_000);
    expect([marca(), fiesta()]).toEqual([false, ""]);
    expect($("#vivo").textContent).not.toMatch(/¡Ganaste! |Es tuyo|Ya ganaste/);
  });

  it("con premios por salir, a quien marcaron el juego que sigue no le dice que ya ganó (#744)", async () => {
    despues();
    abrir(primero);
    await pasar(1_000);
    await mostrar(1, primero);
    escribe(sellada({ x: "m", m: 1, r: [primero] }));
    await pasar(6_000);
    escribe(sellada({ x: "j", m: 1, j: { n: 2, t: Date.now() + 6_500, p: 1 } }));
    await pasar(4_000);
    document.dispatchEvent(new CustomEvent("tinkazo:show", { detail: { momento: "corre" } }));
    expect($(".vv-pie .vv-dice").textContent).toBe("Te marcaron como que no estás. Si estás, acercate ya a quien organiza.");
  });

  it("lo que se vio acá conserva la lista entera cuando la sala pasa al que sigue: nadie cambia de personaje", async () => {
    await conUnPremio();
    vi.setSystemTime(roundTime(R + 200) * 1000 - 50_000);
    escribe({ ...otro(sinUnico, { u: 1 }), ...YA_SALIO });
    await pasar(8_000);
    h.escena.mockClear();
    $(".vv-gane").click();
    await pasar(500);
    expect(h.escena.mock.calls).toEqual([[0, NOMBRES.length]]);
    // Y si esa lista decía otra cosa de quién ganó cada lugar, tampoco vuelve lo que la sala sacó.
    $(".vv-premio .vv-cerrar").click();
    escribe({ ...pizarra, t: { ...YA_SALIO.t, g: [] } });
    await pasar(8_000);
    expect(marca()).toBe(false);
  });

  /** Ganó Ana Quispe en un sorteo que este celular no vio, y quien mira eligió el otro número de ese nombre. */
  const GANO_LA_OTRA: { t: NonNullable<Pizarra["t"]> } = { t: { ...YA_SALIO.t, g: [[0, "Ana Quispe"]], n: ["Ana Quispe (2)"] } }, TOCAYAS = [...NOMBRES, "Ana Quispe (2)"];
  const pregunta = (): void => {
    expect([fiesta(), $(".vv-premio .vv-suyo").textContent, marca()]).toEqual(["Ganó Ana Quispe, Bici", CUAL, false]);
    expect([document.querySelector("[data-mi-foto]"), h.suya?.() ?? false]).toEqual([null, false]);
    expect(JSON.parse(localStorage.getItem("tinkazo.juntos.soy") ?? "{}")).not.toHaveProperty("salio");
  };

  it("quien eligió el otro número de un nombre repetido, y no vio ese sorteo, sabe a quién preguntarle, una sola vez y sin que se le diga que ganó", async () => {
    despues();
    escribe({ ...armando(TOCAYAS), ...GANO_LA_OTRA });
    abrir("Ana Quispe (2)");
    await pasar(5_000);
    pregunta();
    await pasar(8_000);
    pregunta();
    $(".vv-premio .vv-cerrar").click();
    await pasar(12_000);
    expect(fiesta()).toBe("");
  });

  it("si la sala ya selló el que sigue, se lo dice recién entre un sorteo y otro", async () => {
    vi.setSystemTime(roundTime(R + 200) * 1000 - 50_000);
    escribe({ ...otro(TOCAYAS, { u: 1 }), ...GANO_LA_OTRA });
    abrir("Ana Quispe (2)");
    await pasar(8_000);
    expect([cara(), fiesta(), marca()]).toEqual(["viaje", "", false]);
    escribe({ ...armando(TOCAYAS), ...GANO_LA_OTRA });
    await pasar(11_000);
    pregunta();
  });

  it("y si elige ese nombre después, lo sabe en el mismo toque", async () => {
    despues();
    escribe({ ...armando(TOCAYAS), ...GANO_LA_OTRA });
    abrir(null);
    await pasar(3_000);
    expect(fiesta()).toBe("");
    $("[data-buscar]").click();
    buscar("ana quispe");
    [...document.querySelectorAll<HTMLElement>(".jv-soy-op")].find((b) => b.querySelector("b")?.textContent === "Ana Quispe (2)")?.click();
    expect([fiesta(), cuenta()]).toEqual(["", "3"]);
    await pasar(3_000);
    pregunta();
  });

  it("si lo elige con el que sigue ya sellado, nada le tapa la cuenta: se lo dice cuando termina", async () => {
    vi.setSystemTime(roundTime(R + 200) * 1000 - 50_000);
    escribe({ ...otro(TOCAYAS, { u: 1 }), ...GANO_LA_OTRA });
    abrir(null);
    await pasar(3_000);
    $("[data-buscar]").click();
    buscar("ana quispe");
    await pasar(500);
    [...document.querySelectorAll<HTMLElement>(".jv-soy-op")].find((b) => b.querySelector("b")?.textContent === "Ana Quispe (2)")?.click();
    expect([cara(), $(".jv-soy").dataset.estado, document.querySelector(".vv-premio")]).toEqual(["viaje", "hola", null]);
    await pasar(5_000);
    expect(fiesta()).toBe("");
    escribe({ ...armando(TOCAYAS), ...GANO_LA_OTRA });
    await pasar(11_000);
    pregunta();
  });

  it("si en el que sigue gana quien mira, lo del sorteo de antes ya no se le dice: ni encima de su fiesta, ni después, ni al recargar", async () => {
    // Una lista donde gana quien eligió el otro número.
    const l = { ...L }, yo = "Ana Quispe (2)";
    for (let v = 0; ; v++) {
      lista = [...NOMBRES.map((n, i) => (i ? `${n} ${v}` : n)), yo];
      if (lista[select(randomnessOf(h.firma), listHash(lista), lista.length, 1)[0] as number] === yo) break;
    }
    l.h = huellaDeLaLista(lista);
    const deEsta = lista, antes = { t: { ...GANO_LA_OTRA.t, i: "6", r: R - 60 } }, va = (extra: Partial<Pizarra>): Pizarra => ({ ...sellada(extra), o: undefined as never, w: 1, z: "Gorra", q: deEsta.length, l, ...antes });
    despues();
    escribe(va({}));
    abrir(null);
    await pasar(3_000);
    $("[data-buscar]").click();
    buscar("ana quispe");
    await pasar(500);
    [...document.querySelectorAll<HTMLElement>(".jv-soy-op")].find((b) => b.querySelector("b")?.textContent === yo)?.click();
    expect([cara(), $(".jv-soy").dataset.estado, fiesta()]).toEqual(["viaje", "hola", ""]);
    escribe(va({ x: "m", m: 1 }));
    await pasar(8_000);
    expect([cara(), $("h1.espectador-ganadores").textContent]).toEqual(["gano", `¡Ganaste! ${yo}, Gorra`]);
    escribe({ ...armando(deEsta), ...antes });
    await pasar(8_000);
    expect([fiesta(), $("h1.espectador-ganadores").textContent]).toEqual(["", `¡Ganaste! ${yo}, Gorra`]);
    $(".vv-cerrar").click();
    await pasar(8_000);
    expect(fiesta()).toBe("");
    await recarga();
    expect(fiesta()).not.toContain("Ganó");
  });

  const recarga = async (): Promise<void> => {
    cerrarJuntos();
    document.body.replaceChildren(...[...new DOMParser().parseFromString(PAGINA, "text/html").body.children].filter((x) => x.tagName !== "SCRIPT").map((x) => document.importNode(x, true)));
    abrir();
    await pasar(4_000);
  };

  it("al recargar no se lo repite, y de otro sorteo sí se lo dice", async () => {
    despues();
    escribe({ ...armando(TOCAYAS), ...GANO_LA_OTRA });
    abrir("Ana Quispe (2)");
    await pasar(5_000);
    pregunta();
    await recarga();
    expect(fiesta()).toBe("");
    escribe({ ...armando(TOCAYAS), t: { ...GANO_LA_OTRA.t, i: "9", r: R + 60, z: "Termo" } });
    await pasar(11_000);
    expect(fiesta()).toBe("Ganó Ana Quispe, Termo");
  });

  it("y si vio ese sorteo en su celular, al recargar tampoco", async () => {
    // Una lista donde gana una de las dos que se llaman igual.
    let otra = "";
    for (let v = 0; !otra; v++) {
      lista = ["Ana Quispe", "Ana Quispe (2)", ...NOMBRES.slice(1).map((n) => `${n} ${v}`)];
      const g = lista[select(randomnessOf(h.firma), listHash(lista), lista.length, 1)[0] as number] as string;
      if (g.startsWith("Ana Quispe")) otra = g === "Ana Quispe" ? "Ana Quispe (2)" : "Ana Quispe";
    }
    const gano = otra === "Ana Quispe" ? "Ana Quispe (2)" : "Ana Quispe", l = { ...L, h: huellaDeLaLista(lista) };
    despues();
    escribe({ ...sellada({ x: "m", m: 1, q: lista.length, l }), o: undefined as never, w: 1, z: "Bici" });
    abrir(otra);
    await pasar(3_000);
    expect($("#vivo").textContent).toContain(CUAL);
    escribe({ ...armando(lista), t: { ...YA_SALIO.t, q: lista.length, g: [[0, gano]], n: [otra] } });
    await pasar(8_000);
    await recarga();
    expect([cara(), fiesta()]).toEqual(["hola", ""]);
  });

  it("en la fiesta de otra persona, a quien ganó antes no se le pone Mandar mi foto de botón principal", async () => {
    const tres = { w: 3, z: "1.er premio: Bici, 2.º premio: Termo, 3.er premio: Taza" };
    const orden = select(randomnessOf(h.firma), listHash(NOMBRES), NOMBRES.length, 3).map((i) => NOMBRES[i] as string);
    const [sale1, sale2] = [1, 2].map((m) => orden[lugarRecienVisto(3, m, tres.z) ?? 0] as string);
    despues();
    abrir(sale1 as string);
    await pasar(1_000);
    for (const [m, quien] of [[1, sale1], [2, sale2]] as const) {
      escribe(sellada({ ...tres, x: "j", m: m - 1, j: { n: m, t: Date.now() + 6_500, p: 1 } }));
      await pasar(4_000);
      golpe(quien as string);
      h.shows.at(-1)?.fin(true);
      escribe(sellada({ ...tres, x: "m", m }));
      await pasar(4_000);
      expect([cara(), $("h1.espectador-ganadores").textContent?.includes(quien as string)]).toEqual(["gano", true]);
      expect(document.querySelector(".vv-escena [data-mi-foto]") !== null, `premio ${m}`).toBe(m === 1);
    }
  });

  it("en una lista numerada, a quien ganó se le dice que es suyo: los demás no se llaman igual", async () => {
    lista = Array.from({ length: 12 }, (_, i) => `Boleto ${i + 1}`);
    const l = { ...L, h: huellaDeLaLista(lista) }, gana = lista[select(randomnessOf(h.firma), listHash(lista), lista.length, 1)[0] as number] as string;
    despues();
    escribe({ ...sellada({ x: "m", m: 1, q: lista.length, l }), o: undefined as never, w: 1, z: "Bici" });
    abrir(gana);
    await pasar(3_000);
    expect($("#vivo").textContent).toContain("Es tuyo. Acercate a quien organiza.");
    expect($("#vivo").textContent).not.toContain("personas con ese nombre");
  });

  it("con la página recién abierta y la sala armando otra lista, quien había ganado lo ve en grande, una sola vez, y le queda la marca", async () => {
    despues();
    escribe({ ...armando(sinUnico), ...YA_SALIO });
    abrir(unico);
    await pasar(500);
    // Primero su momento: 3, 2, 1, sin nada que ya lo diga (#955).
    expect([fiesta(), marca(), cuenta()]).toEqual(["", false, "3"]);
    await pasar(4_000);
    expect([fiesta(), $(".vv-premio .vv-suyo").textContent, h.vibro.mock.calls.length]).toEqual([`¡Ganaste! ${unico}, Bici`, "Es tuyo. Acercate a quien organiza.", 1]);
    expect(JSON.parse(localStorage.getItem("tinkazo.juntos.soy") ?? "{}")).toMatchObject({ nombre: unico, salio: true, premio: "Bici" });
    $(".vv-premio .vv-cerrar").click();
    await pasar(8_000);
    expect([fiesta(), marca()]).toEqual(["", true]);
    // Si recarga ya lo sabe: la marca está, y nada se le abre encima.
    cerrarJuntos();
    document.body.replaceChildren(...[...new DOMParser().parseFromString(PAGINA, "text/html").body.children].filter((x) => x.tagName !== "SCRIPT").map((x) => document.importNode(x, true)));
    abrir();
    await pasar(4_000);
    expect([fiesta(), marca(), h.vibro.mock.calls.length]).toEqual(["", true, 1]);
  });

  it("con el que sigue ya sellado nada se lo dice solo, y con todo lo de ese ya a la vista es su momento (#955)", async () => {
    for (const pone of [otro(sinUnico, { u: 1 }), otro(sinUnico, { x: "m", m: 1 })]) {
      vi.setSystemTime(roundTime(R + 200) * 1000 + (pone.x === "s" ? -50_000 : 60_000));
      escribe({ ...pone, ...YA_SALIO });
      abrir(unico);
      await pasar(12_000);
      expect([fiesta(), $(".vv-gane").textContent, marca()], pone.x).toEqual(pone.x === "s" ? ["", "Tocá acá", true] : [`¡Ganaste! ${unico}, Bici`, "¡Ganaste!", true]);
      cerrarJuntos();
      document.body.replaceChildren(...[...new DOMParser().parseFromString(PAGINA, "text/html").body.children].filter((x) => x.tagName !== "SCRIPT").map((x) => document.importNode(x, true)));
    }
  });

  it("con dos sorteos seguidos que no vio, el segundo no le borra lo que ganó en el primero, tampoco si recarga (#955)", async () => {
    const otroMas: NonNullable<Pizarra["t"]> = { ...YA_SALIO.t, r: R + 100, i: "9", z: "Taza", g: [[0, sinUnico[0] as string]] };
    vi.setSystemTime(roundTime(R + 200) * 1000 - 50_000);
    escribe({ ...otro(sinUnico, { u: 1 }), ...YA_SALIO });
    abrir(unico);
    await pasar(3_000);
    for (const recarga of [false, true]) {
      if (recarga) {
        cerrarJuntos();
        document.body.replaceChildren(...[...new DOMParser().parseFromString(PAGINA, "text/html").body.children].filter((x) => x.tagName !== "SCRIPT").map((x) => document.importNode(x, true)));
      }
      // La sala ya va por otro más: de lo que ganó, la pizarra no dice nada.
      escribe({ ...otro(sinUnico, { u: 1 }), t: otroMas });
      if (recarga) abrir();
      await pasar(6_000);
      expect([$(".vv-gane").textContent, marca(), fiesta()], String(recarga)).toEqual(["Tocá acá", true, ""]);
      // Al lado va No soy yo, como con ¡Ganaste!: Buscarme es más ancho, y en un celular la tapaba.
      expect([...document.querySelectorAll(".jv-soy-lugar button")].map((b) => b.textContent), String(recarga)).toContain("No soy yo");
    }
    // En este celular queda solo lo suyo: a nadie más.
    expect(localStorage.getItem("tinkazo.juntos.soy")).not.toContain(sinUnico[0]);
    $(".vv-gane").click();
    expect([cuenta(), fiesta()]).toEqual(["3", ""]);
    await pasar(3_000);
    expect(fiesta()).toBe(`¡Ganaste! ${unico}, Bici`);
    $(".vv-premio .vv-cerrar").click();
    await pasar(1_000);
    expect([$(".vv-gane").textContent, marca()]).toEqual(["¡Ganaste!", true]);
    expect(localStorage.getItem("tinkazo.juntos.soy")).not.toContain("porContar");
  });

  it("quien recién entra y había ganado se busca, se encuentra aunque ya no esté en la lista, y se entera en ese toque", async () => {
    despues();
    escribe({ ...armando(sinUnico), ...YA_SALIO });
    abrir();
    await pasar(3_000);
    expect(cara()).toBe("quien");
    buscar(unico);
    $(".jv-soy-op").click();
    await pasar(3_000);
    expect(fiesta()).toBe(`¡Ganaste! ${unico}, Bici`);
  });

  it("si eligió ese nombre después de que saliera, y también está en la lista de ahora, no le asegura que es suyo", async () => {
    despues();
    escribe({ ...armando([...NOMBRES, "Gabi Soria"]), ...YA_SALIO });
    abrir(unico);
    await pasar(5_000);
    expect($(".vv-premio .vv-suyo").textContent).toBe("Ese nombre ya salió antes. Si sos vos, acercate a quien organiza.");
  });

  it("si el en vivo termina con otro sorteo sellado y sin mostrar, lo que ganó antes sigue a mano", async () => {
    despues();
    abrir(primero);
    await pasar(1_000);
    await mostrar(1, primero);
    await mostrar(2, segundo);
    escribe(otro(sinEl, { u: 1 }));
    await pasar(7_000);
    esta = false;
    await pasar(30_000);
    expect([cara(), $(".vv-dice-hola h1").textContent, marca(), $("#vivo").hasAttribute("data-gane")]).toEqual(["aviso", "El sorteo en vivo terminó.", true, true]);
    $(".vv-gane").click();
    expect(fiesta()).toContain(`¡Ganaste! ${primero}`);
  });

  it("entre un premio y otro, quien toca un nombre que no ganó se ve con él, sabe cuántos quedan y lo puede corregir", async () => {
    despues();
    abrir(null);
    await pasar(1_000);
    await mostrar(1, primero);
    const corrige = (): boolean => $("#vivo").hasAttribute("data-corrige") && $(".jv-soy").dataset.estado === "hola" && !$(".jv-soy").hasAttribute("data-quieta");
    expect(corrige()).toBe(false);
    $("[data-buscar]").click();
    buscar(nadie);
    $(".jv-soy-op").click();
    expect([cara(), $(".vv-pie").hidden, $(".vv-pie b").textContent, $(".vv-pie .vv-dice").textContent, corrige()]).toEqual(["gano", false, nadie, "Queda 1 premio", true]);
    // En la lista de quienes ganaron, igual.
    $("[data-otro]").click();
    buscar(primero);
    $(".jv-soy-op").click();
    expect([$("h1.espectador-ganadores").textContent?.startsWith("¡Ganaste!"), corrige()]).toEqual([true, false]);
    $(".vv-cerrar").click();
    // En la lista de quienes ganaron no va nada más: cuántos quedan ya lo dice la línea de abajo.
    expect([cara(), $(".vv-pie").hidden, corrige()]).toEqual(["todos", true, false]);
    $(".vv-gane").click();
    $(".vv-premio [data-no-soy]").click();
    buscar(nadie);
    await pasar(500);
    $(".jv-soy-op").click();
    expect([cara(), $(".vv-pie").hidden, corrige()]).toEqual(["todos", true, true]);
  });

  it("Buscarme abierto cuando sale el juego se cierra: lo que se ve después no queda tapado", async () => {
    abrir(null);
    await pasar(1_000);
    escribe(sellada({ u: 1 }));
    await pasar(7_000);
    $("[data-buscar]").click();
    expect($("#vivo").hasAttribute("data-busca")).toBe(true);
    await vi.advanceTimersByTimeAsync(NACE + 8_000 - Date.now());
    $("#stadium").style.display = "block";
    await pasar(500);
    expect($("#vivo").hasAttribute("data-busca")).toBe(false);
    // La sala todavía no lo mostró: hay que mirarla, y se lee.
    $("#stadium").style.display = "none";
    h.shows.at(-1)?.fin(false);
    await pasar(1_000);
    expect([cara(), $("#vivo").hasAttribute("data-busca"), $(".jv-soy").dataset.estado]).toEqual(["linea", false, "mira"]);
  });

  it("quien dejó su nombre a medio escribir lee que la lista se cerró y cuánto falta, sin que se le mueva nada", async () => {
    abrir();
    await pasar(1_000);
    buscar("car");
    escribe(sellada({ u: 1 }));
    await pasar(7_000);
    expect([cara(), $(".espera-reloj").textContent]).toEqual(["quien", "La lista ya se cerró. Falta un momento"]);
    // Al contestar, en la espera queda solo la frase de siempre.
    $(".jv-soy-op").click();
    expect([cara(), $(".espera-reloj").textContent]).toEqual(["viaje", "Falta un momento"]);
  });

  it("quien se busca con quien ganó a la vista, y es, se queda en su fiesta: no pasa sola a ver a todos", async () => {
    despues();
    abrir(null);
    await pasar(1_000);
    await mostrar(1, primero);
    await mostrar(2, segundo);
    $("[data-buscar]").click();
    buscar(segundo);
    $(".jv-soy-op").click();
    expect([cara(), $("h1.espectador-ganadores").textContent?.startsWith("¡Ganaste!")]).toEqual(["gano", true]);
    await pasar(12_000);
    expect(cara()).toBe("gano");
  });

  it("quien ganó y recarga ve su nombre y lo suyo mientras la noche se abre, y no la pregunta que ya contestó", async () => {
    localStorage.setItem("tinkazo.juntos.soy", JSON.stringify({ noche: "Noche001", nombre: primero, salio: true, premio: "Termo", t: Date.now() }));
    red = false;
    abrir();
    await pasar(2_000);
    expect([cara(), marca(), $(".jv-soy-hola").textContent]).toEqual(["quien", true, `Hola, ${primero}`]);
    $(".vv-gane").click();
    expect(fiesta()).toBe(`¡Ganaste! ${primero}, Termo`);
  });

  it("si el sorteo que sigue se corta, quien ya ganó conserva No soy yo", async () => {
    despues();
    abrir(primero);
    await pasar(1_000);
    await mostrar(1, primero);
    await mostrar(2, segundo);
    escribe(otro(sinEl, {}));
    await pasar(7_000);
    escribe({ ...otro(sinEl, {}), x: "c" });
    await pasar(7_000);
    expect([marca(), $(".jv-soy").dataset.estado, $(".jv-soy").hasAttribute("data-quieta")]).toEqual([true, "hola", false]);
  });

  it("quien no ganó y está solo en la lista que se arma se encuentra igual, y sabe que su celular le avisa", async () => {
    despues();
    abrir(null);
    await pasar(1_000);
    await mostrar(1, primero);
    await mostrar(2, segundo);
    escribe(armando([...sinEl, "Gabi Soria"]));
    await pasar(9_000);
    $("[data-buscar]").click();
    buscar("gabi");
    $(".jv-soy-op").click();
    expect($(".vv-suyo").textContent).toBe("Gabi Soria Si sale tu nombre, este celular te avisa.");
    expect([$(".jv-soy").dataset.estado, fiesta()]).toEqual(["hola", ""]);
  });

  it("con el juego o el resultado a la vista, el lector ya no encuentra lo que se decía en la espera", async () => {
    despues();
    abrir(nadie);
    await pasar(1_000);
    escribe(sellada());
    await pasar(7_000);
    expect($(".espera-reloj").textContent).toContain("Lo está por lanzar quien organiza");
    escribe(sellada({ x: "j", m: 0, j: { n: 1, t: Date.now() + 6_500, p: 1 } }));
    await pasar(3_000);
    $("#stadium").style.display = "block";
    await pasar(500);
    expect(document.querySelector(".espera-reloj")?.textContent ?? "").toBe("");
    $("#stadium").style.display = "none";
    golpe(primero);
    h.shows.at(-1)?.fin(true);
    escribe(sellada({ x: "m", m: 1 }));
    await pasar(4_000);
    expect(cara()).toBe("gano");
    expect(document.querySelector(".espera-reloj")).toBeNull();
    expect(document.body.textContent).not.toContain("por lanzar");
  });
});

describe("lo que salió", () => {
  it("a quien no le toca ve a quien ganó y cuántos quedan, y nada de lo que falta", async () => {
    despues();
    abrir(nadie);
    await pasar(1_000);
    await mostrar(1, primero);
    expect(cara()).toBe("gano");
    expect($(".espectador-ganadores").textContent).toContain(primero);
    expect($("#vivo").textContent).not.toContain(segundo);
    expect($(".vv-pie .vv-dice").textContent).toBe("Queda 1 premio");
    expect(h.vibro).not.toHaveBeenCalled();
    expect(document.querySelector("[data-mi-foto]")).toBeNull();
  });

  it("a quien le toca vibra una vez, se lo dice y puede mandar su foto", async () => {
    despues();
    abrir(primero);
    await pasar(1_000);
    await mostrar(1, primero);
    expect(h.vibro.mock.calls).toEqual([["cartel"]]);
    expect($(".vv-pie .vv-dice").textContent).toBe("Es tuyo. Acercate a quien organiza.");
    $("[data-mi-foto]").click();
    expect(h.foto.mock.calls[0]?.[0]).toBe(primero);
  });

  it("a quien le tocó se lo dice en grande y también al lector, y a los demás les dice quién ganó", async () => {
    despues();
    abrir(primero);
    await pasar(1_000);
    await mostrar(1, primero);
    expect($(".espectador-ganadores").textContent).toContain(`¡Ganaste! ${primero}`);
    expect(esQuienMira(primero)).toBe(true);
    expect(esQuienMira(segundo)).toBe(false);
    cerrarJuntos();
  });

  it("si empieza otro sorteo con el resultado de antes a la vista, no dice que ya ganaste: delataría el que sigue", async () => {
    despues();
    abrir(primero);
    await pasar(1_000);
    await mostrar(1, primero);
    // El mismo número: en el sorteo nuevo también le va a tocar, y todavía nadie lo sabe.
    escribe(sellada({ x: "j", m: 0, j: { n: 1, t: Date.now() + 6_500, p: 1 }, d: { r: R, net: "testnet", k: "CDNWNY26VWXM7ISXJD2OFWDUAPIOAJTR5TMAXFFHWWUHZWGCEWDKYV3A", i: "8" } }));
    await pasar(4_000);
    expect(app.drawn).not.toBeNull();
    document.dispatchEvent(new CustomEvent("tinkazo:show", { detail: { momento: "corre" } }));
    expect($(".vv-pie .vv-dice").textContent).toBe("Vamos");
  });

  it("la ventana para mandar la foto se cierra cuando sale el juego que sigue", async () => {
    despues();
    abrir(primero);
    await pasar(1_000);
    await mostrar(1, primero);
    const ventana = document.createElement("dialog"), cierra = vi.fn(() => ventana.removeAttribute("open"));
    Object.assign(ventana, { close: cierra });
    ventana.setAttribute("open", "");
    document.body.append(ventana);
    golpe(primero);
    expect(cierra).not.toHaveBeenCalled();
    document.dispatchEvent(new CustomEvent("tinkazo:show", { detail: { momento: "entra" } }));
    expect(cierra).toHaveBeenCalledTimes(1);
    ventana.remove();
  });

  it("la ventana que baja tarde ya no se abre si mientras tanto salió el juego que sigue, o se cerró otra lista", async () => {
    despues();
    abrir(primero);
    await pasar(1_000);
    await mostrar(1, primero);
    const sigue = (): boolean | undefined => h.sigue?.();
    $("[data-mi-foto]").click();
    expect(sigue()).toBe(true);
    document.dispatchEvent(new CustomEvent("tinkazo:show", { detail: { momento: "entra" } }));
    expect(sigue()).toBe(false);
    $("[data-mi-foto]").click();
    expect(sigue()).toBe(true);
    escribe(sellada({ u: 1, d: { r: R + 200, net: "testnet", k: "CDNWNY26VWXM7ISXJD2OFWDUAPIOAJTR5TMAXFFHWWUHZWGCEWDKYV3A", i: "8" } }));
    await pasar(7_000);
    expect(cara()).toBe("viaje");
    expect(sigue()).toBe(false);
  });

  it("si el juego del segundo premio se corta, quien ganó el primero vuelve a la vista, sin vibrar otra vez", async () => {
    despues();
    abrir(primero);
    await pasar(1_000);
    await mostrar(1, primero);
    expect(cara()).toBe("gano");
    escribe(sellada({ x: "j", m: 1, j: { n: 2, t: Date.now() + 6_500, p: 1 } }));
    await pasar(3_000);
    expect(cara()).toBe("linea");
    h.vibro.mockClear();
    // La sala se recargó con ese juego en marcha.
    escribe(sellada({ x: "c", m: 1 }));
    await pasar(40_000);
    expect(cara()).toBe("gano");
    expect($(".espectador-ganadores").textContent).toContain(primero);
    expect($(".vv-pie .vv-dice").textContent).toBe("Es tuyo. Acercate a quien organiza.");
    expect(h.vibro).not.toHaveBeenCalled();
  });

  it("con la escena bajando despacio quién ganó ya se lee, y cuando está pintada queda para el lector", async () => {
    let llega: () => void = () => undefined;
    h.lenta = new Promise((r) => (llega = r));
    despues();
    abrir(nadie);
    await pasar(1_000);
    await mostrar(1, primero);
    const p = $(".espectador-ganadores");
    expect(p.classList.contains("sr-only")).toBe(false);
    expect(p.textContent).toMatch(new RegExp(`^Ganó ${primero}, (?:Bici|Termo)$`));
    llega();
    await pasar(250);
    expect(p.isConnected).toBe(true);
    expect(p.classList.contains("sr-only")).toBe(true);
  });

  it("en un sorteo de turnos le dice el suyo, a la vista y al lector", async () => {
    const orden = { w: NOMBRES.length, z: "Turnos de exposición", o: 0 as const };
    const salieron = select(randomnessOf(h.firma), listHash(NOMBRES), NOMBRES.length, NOMBRES.length).map((i) => NOMBRES[i]);
    despues();
    escribe({ ...sellada({ x: "m", m: 1 }), ...orden } as unknown as Pizarra);
    abrir("Carla Paz");
    await pasar(9_000);
    expect(cara()).toBe("todos");
    const dice = `Tu turno es el ${salieron.indexOf("Carla Paz") + 1}`;
    expect($(".vv-suyo").textContent).toBe(dice);
    expect($(".vv-oir").textContent).toBe(dice);
    expect($("#vivo").textContent).not.toContain("Gracias por venir");
    expect(document.querySelector("[data-mi-foto]")).toBeNull();
  });

  for (const [cuantos, z, w] of [["a medias", PREMIOS, 2], ["con todo", "Bici", 1]] as const) it(`quien entra con lo que salió ya a la vista, ${cuantos}, se lee como la lista la distingue`, async () => {
    // Dos que se leerían igual, en un lugar de la lista donde a la que entra no le toca.
    const listas = NOMBRES.map((_, i) => [...NOMBRES.slice(0, i), "Rosa Elena Quispe Mamani", "Rosa Quispe", ...NOMBRES.slice(i)]);
    lista = listas.find((x) => !select(randomnessOf(h.firma), listHash(x), x.length, w).some((i) => x[i] === "Rosa Elena Quispe Mamani")) as string[];
    const l = { ...L, h: huellaDeLaLista(lista) };
    despues();
    escribe({ ...sellada({ x: "m", m: 1 }), q: lista.length, w, z, l });
    abrir("Rosa Elena Quispe Mamani");
    await pasar(9_000);
    const seLee = (): void => expect($(w === 2 ? ".vv-pie b" : ".vv-suyo b").textContent).toBe("Rosa Quispe M.");
    seLee();
    // La sala termina la noche: su nombre sigue siendo el suyo.
    esta = false;
    await pasar(40_000);
    expect($("#vivo").textContent).toContain("El sorteo en vivo terminó.");
    seLee();
  });

  it("en un sorteo de turnos el golpe no le dice a nadie que es suyo, ni vibra: salen todos", async () => {
    const orden = { w: NOMBRES.length, z: "Turnos de exposición", o: 0 as const };
    despues();
    abrir("Carla Paz");
    await pasar(1_000);
    escribe({ ...sellada({ x: "j", m: 0, j: { n: 1, t: Date.now() + 11_000, p: 1 } }), ...orden } as unknown as Pizarra);
    await pasar(8_000);
    expect(h.shows).toHaveLength(1);
    document.dispatchEvent(new CustomEvent("tinkazo:show", { detail: { momento: "golpe", nombres: NOMBRES } }));
    await pasar(2_000);
    expect(h.vibro).not.toHaveBeenCalled();
    expect($("#vivo").textContent).not.toContain("Es tuyo");
    h.shows[0]?.fin(true);
    escribe({ ...sellada({ x: "m", m: 1 }), ...orden } as unknown as Pizarra);
    await pasar(4_000);
    expect($(".vv-suyo").textContent).toContain("Tu turno es el");
  });

  for (const quien of ["ganó", "no ganó"]) it(`si la noche termina o la sala se recarga con premios por salir, a quien ${quien} se lo dice, y no promete los que faltan`, async () => {
    despues();
    abrir(quien === "ganó" ? primero : nadie);
    await pasar(1_000);
    await mostrar(1, primero);
    const suyo = quien === "ganó" ? "Es tuyo. Acercate a quien organiza." : "Queda 1 premio", pie = (): string | null => $(".vv-pie .vv-dice").textContent;
    expect(pie()).toBe(suyo);
    expect(document.querySelector(".jv-sigue")).toBeNull();
    escribe(sellada({ x: "c", m: 1 }));
    await pasar(8_000);
    expect(cara()).toBe("gano");
    expect($(".jv-sigue").textContent).toBe("Los demás premios se ven en la pantalla de la sala.");
    expect(pie()).toBe(quien === "ganó" ? suyo : "");
    // La sala siguió donde estaba.
    escribe(sellada({ x: "m", m: 1 }));
    await pasar(8_000);
    expect(document.querySelector(".jv-sigue")).toBeNull();
    expect(pie()).toBe(suyo);
    esta = false;
    await pasar(40_000);
    expect(cara()).toBe("gano");
    expect($(".jv-sigue").textContent).toBe("El sorteo en vivo terminó.");
    expect(pie()).toBe(quien === "ganó" ? suyo : "Gracias por venir");
    // Y hay por dónde seguir. Quien ganó tiene antes la suya, y es una sola la principal.
    const salidas = [...document.querySelectorAll<HTMLElement>(".vv-acciones button")];
    expect(salidas.map((b) => b.textContent)).toEqual(quien === "ganó" ? ["Mandar mi foto", "Ir a Tinkazo"] : ["Ir a Tinkazo"]);
    expect(document.querySelectorAll(".vv-acciones .vv-tecla")).toHaveLength(1);
    // Si la noche vuelve, no queda.
    esta = true;
    escribe(sellada({ x: "m", m: 1, q: 7 }));
    await pasar(21_000);
    expect(document.querySelector("[data-irse]")).toBeNull();
    esta = false;
    await pasar(40_000);
    $("[data-irse]").click();
    expect(irse).toHaveBeenCalledTimes(1);
  });

  it("si la noche termina con premios por salir y la escena no bajó, quien mira también tiene por dónde seguir", async () => {
    despues();
    h.baja = false;
    abrir(nadie);
    await pasar(1_000);
    await mostrar(1, primero);
    expect(cara()).toBe("todos");
    expect(document.querySelector("[data-irse]")).toBeNull();
    esta = false;
    await pasar(40_000);
    expect($(".jv-sigue").textContent).toBe("El sorteo en vivo terminó.");
    expect(document.querySelectorAll("[data-irse]")).toHaveLength(1);
    $("[data-irse]").click();
    expect(irse).toHaveBeenCalledTimes(1);
  });

  it("con un premio solo, quien no se había buscado se busca al ver quién ganó, y si es ella se lo festeja", async () => {
    const uno = { w: 1, z: "Bici" }, [unico = ""] = select(randomnessOf(h.firma), listHash(NOMBRES), NOMBRES.length, 1).map((i) => NOMBRES[i] as string);
    despues();
    abrir(null);
    await pasar(1_000);
    escribe({ ...sellada({ x: "m", m: 1 }), ...uno });
    await pasar(9_000);
    if (cara() !== "gano") throw new Error(`cara ${cara()}`);
    expect($(".espectador-ganadores").textContent).toBe(`Ganó ${unico}, Bici`);
    expect($(".jv-soy-lugar").hasAttribute("data-va")).toBe(true);
    expect($(".jv-soy").dataset.estado).toBe("mira");
    $("[data-buscar]").click();
    expect($("#vivo").hasAttribute("data-busca")).toBe(true);
    const q = $("#jv-soy-q") as HTMLInputElement;
    q.value = unico;
    q.dispatchEvent(new Event("input"));
    $(".jv-soy-op").click();
    expect($("#vivo").hasAttribute("data-busca")).toBe(false);
    expect(cara()).toBe("gano");
    expect($(".espectador-ganadores").textContent).toBe(`¡Ganaste! ${unico}, Bici`);
    expect($(".vv-suyo").textContent).toBe("Es tuyo. Acercate a quien organiza.");
    $("[data-mi-foto]").click();
    expect(h.foto.mock.calls[0]?.[0]).toBe(unico);
  });

  it("la escena que baja tarde ya no se pinta si se pasó a ver a todos, y si falla no saca de lo que hay", async () => {
    let falla: (e: Error) => void = () => undefined;
    h.lenta = new Promise((_, no) => (falla = no));
    despues();
    abrir(nadie);
    await pasar(1_000);
    await mostrar(1, primero);
    expect(cara()).toBe("gano");
    const laDeAntes = h.escenaSigue;
    expect(laDeAntes?.()).toBe(true);
    h.lenta = null;
    await mostrar(2, segundo);
    expect(cara()).toBe("gano");
    expect(laDeAntes?.()).toBe(false);
    falla(new Error("no bajó"));
    await pasar(250);
    expect(cara()).toBe("gano");
    expect(h.escenaSigue?.()).toBe(true);
    $(".vv-ver-todos").click();
    expect(h.escenaSigue?.()).toBe(false);
  });

  it("si el juego termina sin mostrar a nadie, el celular no se queda en el micro: dice que mire la sala", async () => {
    despues();
    abrir("Ana Quispe");
    await pasar(750);
    escribe(sellada());
    await pasar(7_000);
    expect(cara()).toBe("viaje");
    escribe(sellada({ x: "j", m: 0, j: { n: 1, t: Date.now() + 9_000, p: 1 } }));
    await pasar(7_000);
    expect(h.shows).toHaveLength(1);
    // Mientras el juego está por salir, sigue el viaje.
    expect(cara()).toBe("viaje");
    h.shows[0]?.fin(false);
    await pasar(500);
    expect(cara()).toBe("linea");
    expect($(".vv-dice-hola h1").textContent).toContain("sigue en la pantalla de la sala");
  });

  it("a quien le toca el último premio, o el único, también le dice qué hacer, a la vista y para el lector", async () => {
    escribe({ ...sellada(), w: 1, z: "Bici" });
    const [unico = ""] = select(randomnessOf(h.firma), listHash(NOMBRES), NOMBRES.length, 1).map((i) => NOMBRES[i] as string);
    despues();
    abrir(unico);
    await pasar(1_000);
    golpe(unico);
    escribe({ ...sellada({ x: "m", m: 1 }), w: 1, z: "Bici" });
    await pasar(8_000);
    expect(cara()).toBe("gano");
    expect($(".vv-pie").hidden).toBe(true);
    expect($(".vv-acciones .vv-suyo").textContent).toBe("Es tuyo. Acercate a quien organiza.");
    expect($(".vv-oir").textContent).toBe("Es tuyo. Acercate a quien organiza.");
  });

  it("a quien marcaron como que no está no le dice que el premio es suyo: le dice que se acerque ya (#744)", async () => {
    escribe({ ...sellada(), w: 1, z: "Bici" });
    const [unico = ""] = select(randomnessOf(h.firma), listHash(NOMBRES), NOMBRES.length, 1).map((i) => NOMBRES[i] as string);
    despues();
    abrir(unico);
    await pasar(1_000);
    golpe(unico);
    escribe({ ...sellada({ x: "m", m: 1 }), w: 1, z: "Bici" });
    await pasar(8_000);
    expect($("#vivo").textContent).toContain("Es tuyo");
    escribe({ ...sellada({ x: "m", m: 1, r: [unico] }), w: 1, z: "Bici" });
    await pasar(8_000);
    expect($("#vivo").textContent).not.toMatch(/Es tuyo|Ya ganaste/);
    expect($(".vv-acciones .jv-sigue").textContent).toBe("Te marcaron como que no estás. Si estás, acercate ya a quien organiza.");
    // Apareció: vuelve a ser suyo.
    escribe({ ...sellada({ x: "m", m: 1 }), w: 1, z: "Bici" });
    await pasar(8_000);
    expect($(".vv-acciones .vv-suyo").textContent).toBe("Es tuyo. Acercate a quien organiza.");
    expect(document.querySelector(".vv-acciones .jv-sigue")).toBeNull();
  });

  it("a quien se reemplaza, el pie le dice qué pasó con su premio mientras espera y mientras corre el juego, y nunca Vamos (#744)", async () => {
    lista = NOMBRES.slice(1);
    escribe({ ...sellada({ v: [NOMBRES[0] as string] }), q: lista.length, w: 1, z: "Bici", l: { ...(sellada().l as NonNullable<Pizarra["l"]>), h: huellaDeLaLista(lista) } });
    abrir(NOMBRES[0]);
    await pasar(3_000);
    const dice = "Tu premio se sortea de nuevo porque no estabas. Si estás, hablá con quien organiza.";
    expect([$(".vv-pie").hidden, $(".vv-pie .vv-dice").textContent]).toEqual([false, dice]);
    document.dispatchEvent(new CustomEvent("tinkazo:show", { detail: { momento: "corre" } }));
    expect($(".vv-pie .vv-dice").textContent).toBe(dice);
  });

  it("a quien no le tocó, con todo a la vista se ve con su nombre y que esta vez no, y nada le dice que es suyo", async () => {
    despues();
    abrir(nadie);
    await pasar(1_000);
    await mostrar(1, primero);
    // Todavía queda un premio: nada le dice que no le tocó.
    expect($("#vivo").textContent).not.toContain("no te tocó");
    await mostrar(2, segundo);
    const dice = (): void => {
      expect($("[data-comprobar]")).not.toBeNull();
      expect(document.querySelectorAll(".vv-suyo")).toHaveLength(1);
      expect($(".vv-suyo.vv-no").textContent).toBe(`${nadie} Esta vez no te tocó. Gracias por venir.`);
      expect($(".vv-suyo .vv-fig svg")).not.toBeNull();
      expect($(".vv-oir").textContent).toBe(`${nadie}. Esta vez no te tocó. Gracias por venir.`);
    };
    expect(cara()).toBe("gano");
    dice();
    await pasar(9_000);
    expect(cara()).toBe("todos");
    dice();
  });

  it("a quien solo mira no se le dice nada suyo", async () => {
    despues();
    abrir(null);
    await pasar(1_000);
    await mostrar(1, primero);
    await mostrar(2, segundo);
    expect(document.querySelector(".vv-suyo")).toBeNull();
    expect($(".vv-oir").textContent).toBe("");
  });

  it("Compartir, Ver de nuevo y Comprobar andan también si lo que salió entra detrás de los cuadritos", async () => {
    h.tarda = 300;
    // La ventana de Comprobar yo se prueba aparte: acá, que el botón la abra con este sorteo.
    const ventana = vi.fn((_: ParaComprobar, __: HTMLElement) => () => undefined);
    despues();
    escribe(sellada({ x: "m", m: 2 }));
    abrir(nadie, { comprobar: async () => ({ abrirPanel: ventana }) });
    await pasar(9_000);
    expect(cara()).toBe("todos");
    $("[data-comprobar]").click();
    await pasar(250);
    expect(ventana).toHaveBeenCalledTimes(1);
    expect(ventana.mock.calls[0]?.[0].consulta()).toMatchObject({ ronda: R, lista: NOMBRES, persona: nadie });
    $("[data-otra-vez]").click();
    $("[data-compartir]").click();
    vi.useRealTimers();
    await vi.waitFor(() => expect(h.otraVez).toHaveBeenCalledTimes(1));
    await vi.waitFor(() => expect(h.compartir).toHaveBeenCalledTimes(1), 10_000);
    expect(new Set(h.compartir.mock.calls[0]?.[0])).toEqual(new Set(salen));
  });

  it("Ver de nuevo que baja tarde no sale encima del sorteo que ya empezó", async () => {
    despues();
    escribe(sellada({ x: "m", m: 2 }));
    abrir(nadie);
    await pasar(9_000);
    let llega: () => void = () => undefined;
    h.showTarda = new Promise((r) => (llega = r));
    $("[data-otra-vez]").click();
    escribe(sellada({ x: "j", m: 0, j: { n: 1, t: Date.now() + 9_000, p: 1 }, d: { r: R, net: "testnet", k: "CDNWNY26VWXM7ISXJD2OFWDUAPIOAJTR5TMAXFFHWWUHZWGCEWDKYV3A", i: "8" } }));
    await pasar(7_000);
    llega();
    await pasar(1_000);
    expect(h.shows).toHaveLength(1);
    expect(h.otraVez).not.toHaveBeenCalled();
    expect($("#st-skip").hidden).toBe(true);
  });

  it("si el pie crece con el juego andando, el juego se entera, y una vez por cambio", async () => {
    const oye = vi.fn();
    addEventListener("tinkazo:reserva", oye);
    try {
      abrir("Ana Quispe");
      await pasar(750);
      escribe(sellada({ u: 1 }));
      await pasar(7_000);
      const pie = $(".vv-pie"), corre = (): void => void document.dispatchEvent(new CustomEvent("tinkazo:show", { detail: { momento: "corre" } }));
      corre();
      oye.mockClear();
      Object.defineProperty(pie, "offsetHeight", { value: 140, configurable: true });
      corre();
      corre();
      expect(document.documentElement.style.getPropertyValue("--reserva-abajo")).toBe("158px");
      expect(oye).toHaveBeenCalledTimes(1);
    } finally {
      removeEventListener("tinkazo:reserva", oye);
    }
  });

  it("si la sala salta el show del segundo, el golpe del primero no vale: a quien le toca le vibra", async () => {
    despues();
    abrir(segundo);
    await pasar(1_000);
    await mostrar(1, primero);
    expect(h.vibro).not.toHaveBeenCalled();
    escribe(sellada({ x: "m", m: 2 }));
    await pasar(8_000);
    // Ya salieron todos y acá no se vio ese final: van juntos, y arriba de los botones le dice que es suyo.
    expect(cara()).toBe("todos");
    expect($(".vv-suyo").textContent).toBe("Es tuyo. Acercate a quien organiza.");
    expect(h.vibro.mock.calls).toEqual([["cartel"]]);
  });

  it("quien se está buscando cuando sale otro sorteo ve lo que salió, y no una pantalla vacía", async () => {
    despues();
    abrir(null);
    await pasar(1_000);
    await mostrar(1, primero);
    await mostrar(2, segundo);
    await pasar(9_000);
    expect(cara()).toBe("todos");
    $("[data-buscar]").click();
    expect($("#vivo").hasAttribute("data-busca")).toBe(true);
    escribe(sellada({ x: "m", m: 1, d: { r: R, net: "testnet", k: "CDNWNY26VWXM7ISXJD2OFWDUAPIOAJTR5TMAXFFHWWUHZWGCEWDKYV3A", i: "8" } }));
    await pasar(8_000);
    expect(cara()).toBe("gano");
    expect($("#vivo").hasAttribute("data-busca")).toBe(false);
  });

  it("quien ya ganó no corre en el juego que sigue, y abajo se lo dice", async () => {
    despues();
    abrir(primero);
    await pasar(1_000);
    await mostrar(1, primero);
    const corre = (): void => void document.dispatchEvent(new CustomEvent("tinkazo:show", { detail: { momento: "corre" } }));
    corre();
    expect($(".vv-pie .vv-dice").textContent).toBe("Ya ganaste. Acercate a quien organiza.");
    // Si lo marcaron como que no está, el premio que sigue no le dice que el suyo lo espera.
    escribe(sellada({ x: "m", m: 1, r: [primero] }));
    await pasar(8_000);
    corre();
    expect($(".vv-pie .vv-dice").textContent).toBe("Te marcaron como que no estás. Si estás, acercate ya a quien organiza.");
  });

  it("la escena de quien ganó se pide cuando entra el juego, antes del golpe, y sin señal no rompe nada", async () => {
    abrir(nadie);
    await pasar(750);
    const entra = (): void => void document.dispatchEvent(new CustomEvent("tinkazo:show", { detail: { momento: "entra" } }));
    expect(h.escenaLista).toBe(0);
    entra();
    expect(h.escenaLista).toBe(1);
    h.baja = false;
    expect(entra).not.toThrow();
    await pasar(250);
    expect(cara()).toBe("hola");
  });

  it("a quien todavía no le tocó, el juego que sigue lo anima", async () => {
    despues();
    abrir(nadie);
    await pasar(1_000);
    await mostrar(1, primero);
    document.dispatchEvent(new CustomEvent("tinkazo:show", { detail: { momento: "corre" } }));
    expect($(".vv-pie .vv-dice").textContent).toBe("Vamos");
  });

  it("al final se ven todos, con lo suyo, y quien mira queda marcado", async () => {
    despues();
    abrir(segundo);
    await pasar(1_000);
    await mostrar(1, primero);
    await mostrar(2, segundo);
    expect(cara()).toBe("gano");
    // Quien ganó recién se queda en su fiesta hasta que toca Ver a todos.
    $(".vv-ver-todos").click();
    await pasar(500);
    vi.useRealTimers();
    await vi.waitFor(() => expect(document.querySelectorAll(".vv-tabla li")).toHaveLength(2), 10_000);
    expect($(".vv-tabla .soy").textContent).toContain(segundo);
    expect(document.querySelector(".vv-ver-todos")).toBeNull();
    expect($("[data-comprobar]")).not.toBeNull();
  });
});

describe("lo de quien ganó, con todos a la vista", () => {
  it("es una lista que se lee entera: nadie va arriba de un bloque, que acá nadie acomoda", async () => {
    despues();
    abrir(nadie);
    await pasar(1_000);
    await mostrar(1, primero);
    await mostrar(2, segundo);
    $(".vv-ver-todos").click();
    await pasar(500);
    vi.useRealTimers();
    await vi.waitFor(() => expect(document.querySelector(".vv-tabla .sg-tabla")).not.toBeNull(), 10_000);
    expect($(".vv-tabla .sg-tabla").matches(".sg-bloques:not(.sg-en-lista)")).toBe(false);
    const filas = [...document.querySelectorAll(".vv-tabla .sg-tabla > li")];
    expect(filas).toHaveLength(2);
    // La figura, el premio y el nombre, uno al lado del otro.
    for (const li of filas) expect([...li.children].map((x) => x.classList[0])).toEqual(["sg-quien", "sg-cosa", "sg-dice"]);
  });

  it("se ve desde su nombre, aunque la fila todavía esté entrando desde abajo", async () => {
    // Su lugar en la página, y dónde se la ve mientras entra.
    const lugar = vi.spyOn(HTMLElement.prototype, "offsetTop", "get").mockImplementation(function (this: HTMLElement) {
      return this.matches("li.soy") ? 300 : 100;
    });
    const seVe = vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      return new DOMRect(0, this.matches("li.soy") ? 340 : 100, 300, 90);
    });
    onTestFinished(() => [lugar, seVe].forEach((x) => x.mockRestore()));
    despues();
    abrir(segundo);
    await pasar(1_000);
    await mostrar(1, primero);
    await mostrar(2, segundo);
    $(".vv-ver-todos").click();
    await pasar(500);
    vi.useRealTimers();
    await vi.waitFor(() => expect($(".vv-tabla .sg-tabla .soy").textContent).toContain(segundo), 10_000);
    expect($(".vv-tabla").scrollTop).toBe(194);
  });

  it.each([[455, true], [378, false]])("si no entran todos, van en renglones bajos: la lista mide %i y hay 378. Al girar el celular se vuelve a medir", async (mide, bajos) => {
    let entra = 378;
    const miran: { caja: Element; f: () => void }[] = [];
    vi.stubGlobal("ResizeObserver", class { constructor(private readonly f: () => void) {} observe(caja: Element) { miran.push({ caja, f: this.f }); } disconnect() {} });
    const lista = vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(function (this: HTMLElement) { return this.matches(".sg-tabla, .vv-llana") ? mide : 0; });
    const hay = vi.spyOn(Element.prototype, "clientHeight", "get").mockImplementation(function (this: Element) { return this.matches(".vv-tabla") ? entra : 0; });
    onTestFinished(() => [lista, hay].forEach((x) => x.mockRestore()));
    despues();
    abrir(nadie);
    await pasar(1_000);
    await mostrar(1, primero);
    await mostrar(2, segundo);
    $(".vv-ver-todos").click();
    await pasar(500);
    vi.useRealTimers();
    await vi.waitFor(() => expect(document.querySelector(".vv-tabla .sg-tabla")).not.toBeNull(), 10_000);
    expect($(".vv-tabla").matches(".vv-juntos")).toBe(bajos);
    for (const [alto, juntos] of [[500, false], [200, true], [455, false]] as const) {
      entra = alto;
      miran.filter((x) => x.caja === $(".vv-tabla")).forEach((x) => x.f());
      expect($(".vv-tabla").matches(".vv-juntos"), `con lugar para ${alto}`).toBe(juntos);
    }
  });

  it("los renglones bajos son de un celular parado: en la compu y en una tableta se leen de lejos", () => {
    const css = readFileSync("src/juntos/mundo/noche.css", "utf8"), media = /@media \(orientation: portrait\) and \(max-width: 599px\) \{([\s\S]*?)\n\}/.exec(css)?.[1] ?? "";
    expect(media.match(/\.vv-juntos/g)?.length).toBe(5);
    expect(css.match(/\.vv-juntos/g)?.length).toBe(5);
  });

  it("en una pantalla baja se desplaza todo, lo justo para que lo suyo se vea entero", async () => {
    const mide = (que: "offsetTop" | "offsetHeight", de: (e: HTMLElement) => number) => vi.spyOn(HTMLElement.prototype, que, "get").mockImplementation(function (this: HTMLElement) { return de(this); });
    const espias = [mide("offsetTop", (e) => (e.matches("li.soy") ? 300 : 100)), mide("offsetHeight", (e) => (e.matches("li") ? 60 : 0))];
    const alto = vi.spyOn(Element.prototype, "clientHeight", "get").mockImplementation(function (this: Element) { return this.matches(".jv-cuerpo") ? 250 : 0; });
    onTestFinished(() => [...espias, alto].forEach((x) => x.mockRestore()));
    despues();
    abrir(segundo);
    await pasar(1_000);
    await mostrar(1, primero);
    await mostrar(2, segundo);
    $(".vv-ver-todos").click();
    await pasar(500);
    expect($(".jv-cuerpo").scrollTop).toBe(300 + 60 + 12 - 250);
  });
});

describe("lo que puede salir mal", () => {
  it("si el show no baja, igual se lee quién ganó y qué se llevó, y cuando llega van con sus personajes", async () => {
    despues();
    h.baja = false;
    abrir(nadie);
    await pasar(1_000);
    await mostrar(1, primero);
    expect(cara()).toBe("todos");
    const [li, ...otros] = document.querySelectorAll(".vv-tabla li");
    expect(otros).toHaveLength(0);
    expect(li?.querySelector("b")?.textContent).toBe(primero);
    expect(li?.querySelector("span")?.textContent).toMatch(/^(?:Bici|Termo)$/);
    expect($("#vivo").textContent).not.toContain(segundo);
    // Se vuelve a pedir solo, cada vez más espaciado.
    const van = h.pedidos;
    await pasar(8_000);
    expect(h.pedidos).toBeGreaterThan(van);
    h.baja = true;
    await pasar(16_000);
    vi.useRealTimers();
    await vi.waitFor(() => expect(document.querySelector(".vv-tabla .sg-tabla")).not.toBeNull(), 10_000);
    expect(document.querySelector(".vv-llana")).toBeNull();
  });

  it("sin internet lo dice y sigue en lo que estaba", async () => {
    abrir("Ana Quispe");
    await pasar(1_000);
    red = false;
    await pasar(20_000);
    expect($(".jv-red").hidden).toBe(false);
    expect(cara()).toBe("hola");
    red = true;
    await pasar(12_000);
    expect($(".jv-red").hidden).toBe(true);
  });

  it("un enlace que ya no abre lo dice con la misma cara, y tiene por dónde seguir", async () => {
    esta = false;
    abrir();
    await pasar(1_000);
    expect(cara()).toBe("aviso");
    expect(document.querySelector(".espectador-roto")).toBeNull();
    expect($(".vv-dice-hola h1").textContent).toBe("Este sorteo en vivo ya terminó");
    $("#vivo .vv-tecla").click();
    expect(irse).toHaveBeenCalledTimes(1);
  });

  it("si lo que llega no se entiende no dice que terminó: pide mirar internet, y deja probar de nuevo", async () => {
    seEntiende = false;
    abrir();
    await pasar(30_000);
    expect(cara()).toBe("aviso");
    expect($(".vv-dice-hola h1").textContent).toBe("No pudimos abrir el sorteo");
    expect($("#vivo").textContent).not.toContain("ya terminó");
    expect($(".vv-dice-hola .vv-nota").textContent).toContain("QR");
    expect($("#vivo .vv-tecla").textContent).toBe("Probar de nuevo");
    $("#vivo .vv-tecla").click();
    expect(recargar).toHaveBeenCalledTimes(1);
    expect(irse).not.toHaveBeenCalled();
  });

  it("un enlace que llegó cortado lo dice, sin romperse, antes de buscar nada", () => {
    expect(() => vestir(abrirVestibulo(), { irse }).roto("incompleto")).not.toThrow();
    expect(cara()).toBe("aviso");
    expect($(".vv-dice-hola h1").textContent).toContain("incompleto");
    $("#vivo .vv-tecla").click();
    expect(irse).toHaveBeenCalledTimes(1);
  });

  it("si la noche vuelve después de darse por terminada, la salida se va con el aviso", async () => {
    abrir("Ana Quispe");
    await pasar(1_000);
    esta = false;
    await pasar(20_000);
    expect(document.querySelector("#vivo .espera-accion")).not.toBeNull();
    esta = true;
    escribe({ ...base(), q: 7 });
    await pasar(21_000);
    expect(cara()).toBe("hola");
    expect(document.querySelector("#vivo .espera-accion")).toBeNull();
  });

  it("si la noche termina sin nada que mostrar, lo dice y lleva a la portada", async () => {
    abrir("Ana Quispe");
    await pasar(1_000);
    esta = false;
    await pasar(20_000);
    expect(cara()).toBe("aviso");
    $("#vivo .espera-accion").click();
    expect(irse).toHaveBeenCalledTimes(1);
  });
});
