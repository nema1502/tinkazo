// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * En el en vivo nadie se entera de quién ganó sin ver el show (#955). El celular con la cara del mundo, de punta a punta: qué shows salen acá, con
 * qué, y qué se lee mientras tanto. El show, el número, el reloj y la cadena son de mentira.
 */
interface UnShow {
  o: { antes?: number; todos?: boolean; sinNombrar?: boolean };
  repaso: boolean;
  avisos: Record<string, (() => void) | undefined>;
  fin: (conShow: boolean) => void;
  cancelado: boolean;
}
const h = vi.hoisted(() => ({ firma: "01".repeat(48), shows: [] as UnShow[], baja: true }));
vi.mock("../protocol/firma", () => ({ verifyRoundAsync: async (_r: number, f: string) => f === h.firma }));
vi.mock("../games/webgl", () => ({ hasWebGL: () => true }));
vi.mock("../vibrar", () => ({ vibrar: () => undefined }));
vi.mock("../ui/show/cuadritos", () => ({ pasarEnCuadritos: (alCubrir: () => void) => (alCubrir(), Promise.resolve()) }));
vi.mock("./mundo/gano", async (orig) => ({ ...(await orig<typeof import("./mundo/gano")>()), bajarLaEscena: async () => undefined, pintarAQuienGano: async () => undefined, tablaDeTodos: () => new Promise(() => undefined) }));

import { anotarQueVi, loQueVi } from "../lo-que-vi";
import { listHash } from "../protocol/canonical";
import { bytesToHex, randomnessOf, roundTime } from "../protocol/quicknet";
import { select } from "../protocol/select";
import { olvidarElReloj } from "../reloj-de-la-ronda";
import { app } from "../state";
import { ordenDeMuestra } from "../ui/orden-de-premios";
import { abrirJuntos, cerrarJuntos } from "./celular";
import { vestir } from "./mundo/cara";
import { abrirVestibulo } from "./mundo/vestibulo";
import { huellaDeLaLista, type Leida, type Pizarra } from "./pizarra";

const PAGINA = readFileSync("vivo.html", "utf8");
const R = 1_000_000, NACE = roundTime(R) * 1000, K = "CDNWNY26VWXM7ISXJD2OFWDUAPIOAJTR5TMAXFFHWWUHZWGCEWDKYV3A";
const NOMBRES = ["Ana Quispe", "Beto Rojas", "Carla Paz", "Dani Flores", "Eva Luna", "Fito Mamani"];
const TRES = "1.er premio: Bici, 2.º premio: Termo, 3.er premio: Taza";
const L = { i: "Lista001", k: "A".repeat(22), h: huellaDeLaLista(NOMBRES) };
const D = { r: R, net: "testnet" as const, k: K, i: "7" };
const ganan = select(randomnessOf(h.firma), listHash(NOMBRES), NOMBRES.length, 3).map((i) => NOMBRES[i] as string);
/** Quién gana en el show 1, 2 y 3 de la sala, y el lugar de cada uno. */
const LUGAR = ordenDeMuestra(3, TRES), sale = LUGAR.map((k) => ganan[k] as string), nadie = NOMBRES.find((n) => !ganan.includes(n)) as string;

let pizarra: Pizarra, contador = 0, esta = true;
const sellada = (extra: Partial<Pizarra> = {}): Pizarra => ({ x: "s", q: NOMBRES.length, w: 3, g: "race", p: "normal", z: TRES, l: L, o: 1, d: D, ...extra });
const uno = (extra: Partial<Pizarra> = {}): Pizarra => ({ ...sellada(extra), w: 1, z: "Bici", o: undefined as never });
const unico = NOMBRES[select(randomnessOf(h.firma), listHash(NOMBRES), NOMBRES.length, 1)[0] as number] as string;
const juega = (n: number, extra: Partial<Pizarra> = {}): Pizarra => sellada({ x: "j", m: n - 1, j: { n, t: Date.now() + 6_500 }, ...extra });
const escribe = (p: Pizarra): void => {
  pizarra = p;
  contador++;
};
const leer = async (d: { id: string }): Promise<Leida> => (!esta ? "no-esta" : d.id === L.i ? { contenido: { n: NOMBRES }, n: 1, version: null } : d.id === "Lista002" ? { contenido: { n: NOMBRES.slice(0, 5) }, n: 1, version: null } : { contenido: pizarra, n: contador, version: null });
const abrir = (soy?: string): void => {
  if (soy !== undefined) localStorage.setItem("tinkazo.juntos.soy", JSON.stringify({ noche: "Noche001", nombre: soy, t: Date.now() }));
  abrirJuntos({ id: "Noche001", clave: "B".repeat(22) }, "es", {
    leer, azar: () => 0.5, medir: async () => undefined, comprobado: () => true,
    cadena: async () => { throw new Error("sin cadena"); },
    traer: async (round) => ({ round, randomness: bytesToHex(randomnessOf(h.firma)), signature: h.firma }),
    vestido: vestir(abrirVestibulo(), { irse: () => undefined }),
    show: async () => {
      if (!h.baja) throw new TypeError("no bajó");
      return {
        verDeNuevo: () => undefined,
        showALaPar: (o: UnShow["o"]) => {
          const s: UnShow = { o, repaso: false, avisos: {}, fin: () => undefined, cancelado: false };
          return {
            actualizar: () => undefined,
            cancelar: () => void (s.cancelado = true),
            jugar: (x: { horario: { yaSePuede?: unknown }; avisos: UnShow["avisos"] }, fin: (c: boolean) => void) => void h.shows.push(Object.assign(s, { repaso: !x.horario.yaSePuede, avisos: x.avisos, fin })),
          };
        },
      } as never;
    },
  });
};
const pasar = async (ms: number): Promise<void> => {
  for (let t = 0; t < ms; t += 250) await vi.advanceTimersByTimeAsync(250);
};
const $ = (sel: string): HTMLElement => document.querySelector<HTMLElement>(sel) as HTMLElement;
const cara = (): string | undefined => $("#vivo").dataset.cara;
const cuenta = (): string => document.querySelector(".jv-tres")?.textContent ?? "";
/** A quiénes se nombra en la pantalla, sin contar a quien mira. */
const nombrados = (yo = nadie): string[] => NOMBRES.filter((n) => n !== yo && $("#vivo").textContent?.includes(n));
const cerrados = (): string[] => [...document.querySelectorAll(".vv-tabla .vv-cerrado b")].map((b) => b.textContent ?? "");
const van = (): number[] => h.shows.map((s) => (s.o.antes ?? 0) + 1);
const ultimo = (): UnShow => h.shows.at(-1) as UnShow;
const recargar = (): void => {
  cerrarJuntos();
  ponerLaPagina();
  Object.assign(app, { frozen: null, drawn: null });
  abrir();
};
function ponerLaPagina(): void {
  const pagina = new DOMParser().parseFromString(PAGINA, "text/html");
  document.body.replaceChildren(...[...pagina.body.children].filter((x) => x.tagName !== "SCRIPT").map((x) => document.importNode(x, true)));
  $("#stadium").style.display = "none";
}

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) { this.open = true; };
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) { this.open = false; this.dispatchEvent(new Event("close")); };
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined }));
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date", "performance"] });
  vi.setSystemTime(NACE + 90_000);
  localStorage.clear();
  ponerLaPagina();
  h.shows.length = 0;
  h.baja = esta = true;
  olvidarElReloj();
  Object.assign(app, { frozen: null, drawn: null });
});
afterEach(() => {
  cerrarJuntos();
  olvidarElReloj();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("quien llega con el show terminado", () => {
  it("lo ve primero, solo y desde el principio, y quién ganó se dice recién cuando termina", async () => {
    escribe(uno({ x: "m", m: 1 }));
    abrir(nadie);
    await pasar(3_000);
    expect([h.shows.length, ultimo().repaso, nombrados()]).toEqual([1, true, []]);
    await pasar(20_000);
    expect([h.shows.length, nombrados()]).toEqual([1, []]);
    ultimo().fin(true);
    await pasar(500);
    expect($(".espectador-ganadores").textContent).toContain(unico);
    expect(h.shows).toHaveLength(1);
  });

  it("con tres premios ve los tres, en el orden de la sala, sin nombrar a nadie en el medio", async () => {
    escribe(sellada({ x: "m", m: 3 }));
    abrir(nadie);
    await pasar(2_000);
    for (const n of [1, 2, 3]) {
      expect([van(), nombrados()]).toEqual([[1, 2, 3].slice(0, n), []]);
      ultimo().fin(true);
      await pasar(1_000);
    }
    await pasar(8_000);
    expect(h.shows).toHaveLength(3);
    for (const n of sale) expect($("#vivo").textContent).toContain(n);
  });

  it("si lo cerró a la mitad y vuelve, sale de nuevo desde el principio. Si ya lo había visto, no se repite", async () => {
    escribe(uno({ x: "m", m: 1 }));
    abrir(nadie);
    await pasar(3_000);
    recargar();
    await pasar(3_000);
    expect([h.shows.length, nombrados()]).toEqual([2, []]);
    // Cerró con el cartel puesto: ya sabe quién ganó, y el show no llegó a cerrarse.
    ultimo().avisos.alCoronar?.();
    recargar();
    await pasar(3_000);
    expect(h.shows).toHaveLength(2);
    expect($(".espectador-ganadores").textContent).toContain(unico);
    expect(localStorage.getItem("tinkazo.vistos")).not.toContain(unico);
  });

  it("si en este aparato el show no puede salir, cuenta tres y lo dice: nadie queda sin enterarse", async () => {
    h.baja = false;
    escribe(uno({ x: "m", m: 1 }));
    abrir(nadie);
    await pasar(1_000);
    expect([cuenta() !== "", nombrados()]).toEqual([true, []]);
    await pasar(3_000);
    expect([cuenta(), $(".espectador-ganadores").textContent?.includes(unico)]).toEqual(["", true]);
  });

  it("si la noche termina mientras lo mira, lo termina de ver", async () => {
    escribe(uno({ x: "m", m: 1 }));
    abrir(nadie);
    await pasar(3_000);
    esta = false;
    await pasar(20_000);
    expect([ultimo().cancelado, nombrados()]).toEqual([false, []]);
    ultimo().fin(true);
    await pasar(500);
    expect($(".espectador-ganadores").textContent).toContain(unico);
  });

  it("a quien está escribiendo su nombre se lo deja terminar, y si no contesta empieza igual", async () => {
    escribe(uno({ x: "m", m: 1 }));
    abrir();
    const campo = $("#jv-soy-q") as HTMLInputElement;
    campo.value = "Ana";
    campo.dispatchEvent(new Event("input"));
    await pasar(8_000);
    expect(h.shows).toHaveLength(0);
    await pasar(12_000);
    expect(h.shows).toHaveLength(1);
  });
});

describe("si la sala empieza otro show mientras se pone al día", () => {
  it("entra al de ahora, y lo que le faltó queda cerrado con Ver el show, sin nombrar a nadie", async () => {
    escribe(sellada({ x: "m", m: 1 }));
    abrir(nadie);
    await pasar(3_000);
    const primero = ultimo();
    escribe(juega(2));
    await pasar(4_000);
    expect([primero.cancelado, van(), ultimo().repaso, ultimo().o.sinNombrar]).toEqual([true, [1, 2], false, true]);
    ultimo().fin(true);
    escribe(sellada({ x: "m", m: 2 }));
    await pasar(4_000);
    expect(nombrados()).toEqual([sale[1]]);
    escribe(juega(3));
    await pasar(4_000);
    ultimo().fin(true);
    escribe(sellada({ x: "m", m: 3 }));
    await pasar(12_000);
    expect(h.shows).toHaveLength(3);
    $(".vv-ver-todos")?.click();
    await pasar(500);
    expect([cara(), cerrados()]).toEqual(["todos", ["Taza"]]);
    expect($("#vivo").textContent).not.toContain(sale[0]);
    // Lo que se manda o se comprueba nombra a todos: con uno sin ver, no está.
    expect([...document.querySelectorAll(".vv-acciones button")].map((b) => b.textContent)).toEqual(["Ver el show"]);
    $(".vv-acciones [data-otra-vez]").click();
    await pasar(500);
    expect([van(), ultimo().repaso]).toEqual([[1, 2, 3, 1], true]);
    ultimo().fin(true);
    await pasar(500);
    expect($("#vivo").textContent).toContain(sale[0]);
    expect(document.querySelector("[data-comprobar]")).not.toBeNull();
  });
});

describe("quien entra por el tercer premio", () => {
  const alTercero = async (yo: string): Promise<void> => {
    escribe(juega(3));
    abrir(yo);
    await pasar(3_000);
    expect([van(), ultimo().repaso, ultimo().o.sinNombrar]).toEqual([[3], false, true]);
    ultimo().fin(true);
    escribe(sellada({ x: "m", m: 3 }));
    await pasar(500);
  };

  it("ve ese show, y los dos de antes quedan cerrados hasta que los vea", async () => {
    await alTercero(nadie);
    await pasar(20_000);
    expect([h.shows.length, cara(), nombrados()]).toEqual([1, "todos", [sale[2]]]);
    expect(cerrados()).toEqual(["Termo", "Taza"]);
    // No se sabe todavía si le tocó: no se le dice que no.
    expect($("#vivo").textContent).not.toMatch(/no te tocó|Gracias por venir/);
    $(".vv-acciones [data-otra-vez]").click();
    await pasar(500);
    ultimo().fin(true);
    await pasar(500);
    ultimo().fin(true);
    await pasar(500);
    expect([van(), cerrados()]).toEqual([[3, 1, 2], []]);
    expect($("#vivo").textContent).toContain("Esta vez no te tocó");
  });

  it("si ganó uno de los que no vio, su show sale solo un momento después: no se pierde su premio", async () => {
    await alTercero(sale[0] as string);
    await pasar(6_000);
    expect(h.shows).toHaveLength(1);
    await pasar(8_000);
    expect(van()).toEqual([3, 1]);
    ultimo().fin(true);
    await pasar(500);
    // Se queda con lo suyo a la vista. El otro que no vio sigue cerrado, con su botón, y no le saca la pantalla.
    expect($("#vivo").textContent).toContain("Acercate a quien organiza.");
    await pasar(20_000);
    expect([van(), cerrados()]).toEqual([[3, 1], ["Termo"]]);
    expect(document.querySelector("[data-otra-vez]")).not.toBeNull();
  });

  it("si alguien de los que no vio ganar no estaba, tampoco se lo nombra", async () => {
    escribe(juega(3));
    abrir(nadie);
    await pasar(3_000);
    ultimo().fin(true);
    escribe(sellada({ x: "m", m: 3, r: [sale[0] as string] }));
    await pasar(12_000);
    expect(nombrados()).toEqual([sale[2]]);
  });

  it("quien vio los dos de antes en este aparato los tiene nombrados desde el principio", async () => {
    anotarQueVi(D, [LUGAR[0] as number, LUGAR[1] as number]);
    escribe(juega(3));
    abrir(nadie);
    await pasar(3_000);
    expect(ultimo().o.sinNombrar).toBeUndefined();
    ultimo().fin(true);
    escribe(sellada({ x: "m", m: 3 }));
    await pasar(12_000);
    expect(cerrados()).toEqual([]);
    expect([...loQueVi(D)]).toEqual([0, 1, 2]);
  });
});

describe("entre un premio y otro", () => {
  const botones = (): (string | null)[] => [...document.querySelectorAll(".vv-acciones button")].map((b) => b.textContent);
  /** Entra con el segundo premio en marcha y lo ve. El primero, no. */
  const alSegundo = async (yo: string): Promise<void> => {
    escribe(juega(2));
    abrir(yo);
    await pasar(3_000);
    ultimo().fin(true);
    escribe(sellada({ x: "m", m: 2 }));
    await pasar(1_000);
  };

  it("lo que no vio tiene Ver el show ahí mismo, sin esperar el último premio, y su nombre sigue a la vista", async () => {
    await alSegundo(nadie);
    // Un botón solo: el que acaba de ganar se sigue viendo entero.
    expect(botones()).toEqual(["Ver el show"]);
    // Quién es y cuántos faltan, sin decirle si le tocó.
    expect($(".vv-suyo").textContent).toBe(`${nadie} Queda 1 premio`);
    $(".vv-acciones [data-otra-vez]").click();
    await pasar(500);
    expect([van(), ultimo().repaso]).toEqual([[2, 1], true]);
    ultimo().fin(true);
    await pasar(500);
    expect([cerrados(), document.querySelector("[data-otra-vez]")]).toEqual([[], null]);
  });

  it("si la noche se corta antes del último premio, puede ver lo que le faltó y también seguir a la página", async () => {
    await alSegundo(nadie);
    esta = false;
    await pasar(30_000);
    expect(botones()).toEqual(["Ver el show", "Ir a Tinkazo"]);
    $(".vv-acciones [data-otra-vez]").click();
    await pasar(500);
    expect(van()).toEqual([2, 1]);
  });

  it("quien ganó uno que no vio se entera solo un momento después, aunque falte el último", async () => {
    await alSegundo(sale[0] as string);
    expect(h.shows).toHaveLength(1);
    await pasar(14_000);
    expect([van(), ultimo().repaso]).toEqual([[2, 1], true]);
    ultimo().fin(true);
    await pasar(500);
    expect($("#vivo").textContent).toContain("¡Ganaste!");
  });
});

describe("quien ganó y se está poniendo al día", () => {
  it("ve primero lo suyo, y si la sala lo marca como que no está se le dice encima del juego, sin esperar el final", async () => {
    const yo = sale[2] as string, telon = (): string => document.querySelector(".espectador-telon.renglon")?.textContent ?? "";
    escribe(sellada({ x: "m", m: 3 }));
    abrir(yo);
    await pasar(3_000);
    expect([van(), telon()]).toEqual([[3], ""]);
    escribe(sellada({ x: "m", m: 3, r: [yo] }));
    await pasar(5_000);
    expect(telon()).toContain("Te marcaron como que no estás.");
    // Apareció: se saca.
    escribe(sellada({ x: "m", m: 3 }));
    await pasar(5_000);
    expect(telon()).toBe("");
    escribe(sellada({ x: "m", m: 3, r: [yo] }));
    await pasar(5_000);
    ultimo().fin(true);
    await pasar(500);
    expect([telon(), $("#vivo").textContent?.includes("Te marcaron como que no estás.")]).toEqual(["", true]);
  });

  it("si marcaron a otra persona no se le dice nada: sabría quién ganó antes de verlo", async () => {
    escribe(sellada({ x: "m", m: 3, r: [sale[0] as string] }));
    abrir(nadie);
    await pasar(5_000);
    expect([van(), document.querySelector(".espectador-telon"), nombrados()]).toEqual([[1], null, []]);
  });
});

describe("si la sala ya sella el sorteo que sigue mientras repasa", () => {
  const OTRO = NOMBRES.slice(0, 5), L2 = { ...L, i: "Lista002", h: huellaDeLaLista(OTRO) };
  const sigue = (extra: Partial<Pizarra> = {}): Pizarra => ({ ...uno({ q: OTRO.length, l: L2, d: { ...D, r: R + 200, i: "8" } }), u: 1, ...extra });

  it("lo termina de ver si hay tiempo, y pasa al nuevo", async () => {
    escribe(uno({ x: "m", m: 1 }));
    abrir(nadie);
    await pasar(3_000);
    escribe(sigue());
    await pasar(10_000);
    expect([h.shows.length, ultimo().cancelado]).toEqual([1, false]);
    ultimo().fin(true);
    await pasar(1_000);
    expect(cara()).toBe("viaje");
  });

  it("y se corta un poco antes de la tarjeta del nuevo, o si la sala ya lo juega", async () => {
    for (const juega of [false, true]) {
      vi.setSystemTime(roundTime(R + 200) * 1000 - 30_000);
      ponerLaPagina();
      h.shows.length = 0;
      escribe(uno({ x: "m", m: 1 }));
      abrir(nadie);
      await pasar(3_000);
      escribe(sigue());
      await pasar(10_000);
      const repaso = h.shows[0] as UnShow;
      expect(repaso.cancelado).toBe(false);
      if (juega) escribe(sigue({ x: "j", m: 0, j: { n: 1, t: Date.now() + 6_500 } }));
      await pasar(juega ? 5_000 : 13_000);
      expect(repaso.cancelado, String(juega)).toBe(true);
      cerrarJuntos();
    }
  });
});
