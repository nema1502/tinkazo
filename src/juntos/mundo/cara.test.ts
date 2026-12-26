// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";

/**
 * El celular con la cara del mundo, de punta a punta con el show, el número, el reloj y la cadena de mentira. Cuándo pasa cada cosa
 * lo prueba `../celular.test.ts`: acá, que cada momento tenga su cara y que ninguna adelante quién ganó.
 */
const h = vi.hoisted(() => ({ firma: "01".repeat(48), shows: [] as { fin: (conShow: boolean) => void }[], vibro: vi.fn(), webgl: true, escena: vi.fn(), foto: vi.fn(), compartir: vi.fn(), otraVez: vi.fn(), baja: true, lenta: null as Promise<void> | null, sigue: null as (() => boolean) | null, showTarda: null as Promise<void> | null, pedidos: 0, escenaLista: 0, tarda: 0, cuadritos: 0, escenaSigue: null as (() => boolean) | null }));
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
  return { ...m, bajarLaEscena: conRed(async () => { h.escenaLista++; }), tablaDeTodos: conRed(m.tablaDeTodos), pintarAQuienGano: conRed(async (_c: unknown, s: { nombres: readonly string[] }, k: number, _desde: unknown, sigue: () => boolean) => {
    h.escenaSigue = sigue;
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
import { huellaDeLaLista, type Leida, type Pizarra } from "../pizarra";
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
const escribe = (p: Pizarra): void => {
  pizarra = p;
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
    showALaPar: () => ({ actualizar: () => undefined, cancelar: () => undefined, jugar: (_x: unknown, fin: (c: boolean) => void) => void h.shows.push({ fin }) }),
  } as never;
};
const abrir = (soy?: string | null, mas: Partial<Opciones> = {}, porNombre = false): void => {
  if (soy !== undefined) localStorage.setItem("tinkazo.juntos.soy", JSON.stringify({ noche: "Noche001", nombre: soy, t: Date.now() }));
  abrirJuntos({ id: "Noche001", clave: "B".repeat(22), ...(porNombre ? { porNombre: true as const } : {}) }, "es", {
    leer, show, azar: () => 0.5, medir: async () => undefined, comprobado: () => true,
    cadena: async () => { throw new Error("sin cadena"); },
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

beforeEach(() => {
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("reduce"), addEventListener: () => undefined, removeEventListener: () => undefined }));
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date", "performance"] });
  vi.setSystemTime(NACE - 60_000);
  localStorage.clear();
  const pagina = new DOMParser().parseFromString(PAGINA, "text/html");
  document.body.replaceChildren(...[...pagina.body.children].filter((x) => x.tagName !== "SCRIPT").map((x) => document.importNode(x, true)));
  $("#stadium").style.display = "none";
  h.shows.length = 0;
  for (const f of [h.vibro, h.escena, h.foto, h.compartir, h.otraVez, irse, recargar]) f.mockReset();
  olvidarElReloj();
  Object.assign(app, { frozen: null, drawn: null });
  contador = 0;
  red = esta = seEntiende = h.baja = true;
  lista = NOMBRES;
  h.pedidos = h.escenaLista = h.tarda = h.cuadritos = 0;
  h.lenta = h.sigue = h.showTarda = h.escenaSigue = null;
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

    it("sin haberse elegido, el micro va sin nadie y no le dice que va en él", async () => {
      await entrar();
      escribe(sellada({ u: 1, a: "micro" }));
      await pasar(7_000);
      expect(cara()).toBe("viaje");
      expect(asientos()).toHaveLength(0);
      expect($(".vv-pie .vv-dice").textContent).toBe("Ya vamos");
      for (const n of NOMBRES) expect(todo(), n).not.toContain(n.split(" ")[0]);
    });

    it("si se estaba buscando cuando se cerró la lista, sube al terminar", async () => {
      await entrar();
      const campo = document.querySelector<HTMLInputElement>("#vivo input") as HTMLInputElement;
      campo.focus();
      campo.value = "Beto Rojas";
      campo.dispatchEvent(new Event("input"));
      escribe(sellada({ u: 1, a: "micro" }));
      await pasar(7_000);
      expect(cara()).toBe("viaje");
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
