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
  horario: Horario;
  fin: (conShow: boolean) => void;
  cancelado: boolean;
}
const h = vi.hoisted(() => ({ firma: "01".repeat(48), shows: [] as UnShow[], baja: true, cuelga: false, suelta: () => undefined as void, vibro: 0, salio: 0, tranquilo: [] as boolean[], listaTarda: 0 }));
vi.mock("../protocol/firma", () => ({ verifyRoundAsync: async (_r: number, f: string) => f === h.firma }));
vi.mock("../games/webgl", () => ({ hasWebGL: () => true }));
vi.mock("../vibrar", () => ({ vibrar: () => void h.vibro++ }));
vi.mock("../ui/show/cuadritos", () => ({ pasarEnCuadritos: (alCubrir: () => void) => (alCubrir(), Promise.resolve()) }));
vi.mock("./mundo/gano", async (orig) => ({ ...(await orig<typeof import("./mundo/gano")>()), bajarLaEscena: async () => undefined, pintarAQuienGano: async () => undefined, tablaDeTodos: () => new Promise(() => undefined) }));

import { anotarQueVi, loQueVi } from "../lo-que-vi";
import { estadoDelShow, pedirHorario, relojDelShow, type Horario } from "../games/en-hora";
import { listHash } from "../protocol/canonical";
import { bytesToHex, randomnessOf, roundTime } from "../protocol/quicknet";
import { select } from "../protocol/select";
import { olvidarElReloj } from "../reloj-de-la-ronda";
import { setMiraEnSuCelular, showTranquilo } from "../solo-mirar";
import { app } from "../state";
import { esQuienMira } from "../ui/show/enganche";
import { ordenDeMuestra } from "../ui/orden-de-premios";
import { abrirJuntos, cerrarJuntos, type Vestido } from "./celular";
import { vestir } from "./mundo/cara";
import { abrirVestibulo } from "./mundo/vestibulo";
import { cadenaDeLaNoche } from "./ayuda-de-pruebas";
import { huellaDeLaLista, marcaDeQuitado, type Leida, type Pizarra } from "./pizarra";

const PAGINA = readFileSync("vivo.html", "utf8");
const R = 1_000_000, NACE = roundTime(R) * 1000, K = "CDNWNY26VWXM7ISXJD2OFWDUAPIOAJTR5TMAXFFHWWUHZWGCEWDKYV3A";
const NOMBRES = ["Ana Quispe", "Beto Rojas", "Carla Paz", "Dani Flores", "Eva Luna", "Fito Mamani"];
const TRES = "1.er premio: Bici, 2.º premio: Termo, 3.er premio: Taza";
const L = { i: "Lista001", k: "A".repeat(22), h: huellaDeLaLista(NOMBRES) };
const D = { r: R, net: "testnet" as const, k: K, i: "7" };
const ganan = select(randomnessOf(h.firma), listHash(NOMBRES), NOMBRES.length, 3).map((i) => NOMBRES[i] as string);
/** Quién gana en el show 1, 2 y 3 de la sala, y el lugar de cada uno. */
const LUGAR = ordenDeMuestra(3, TRES), sale = LUGAR.map((k) => ganan[k] as string), nadie = NOMBRES.find((n) => !ganan.includes(n)) as string;

let pizarra: Pizarra, contador = 0, esta = true, noEsta = 0;
const sellada = (extra: Partial<Pizarra> = {}): Pizarra => ({ x: "s", q: NOMBRES.length, w: 3, g: "race", p: "normal", z: TRES, l: L, o: 1, d: D, ...extra });
const uno = (extra: Partial<Pizarra> = {}): Pizarra => ({ ...sellada(extra), w: 1, z: "Bici", o: undefined as never });
const unico = NOMBRES[select(randomnessOf(h.firma), listHash(NOMBRES), NOMBRES.length, 1)[0] as number] as string;
const juega = (n: number, extra: Partial<Pizarra> = {}): Pizarra => sellada({ x: "j", m: n - 1, j: { n, t: Date.now() + 6_500 }, ...extra });
const cadena = cadenaDeLaNoche((h) => (h === L.h ? NOMBRES.length : undefined));
const escribe = (p: Pizarra): void => {
  pizarra = p;
  cadena.escribe(p);
  contador++;
};
const leer = async (d: { id: string }): Promise<Leida> => {
  if (h.listaTarda && d.id === "Lista003") await new Promise((r) => setTimeout(r, h.listaTarda));
  return loQueHay(d);
};
const loQueHay = (d: { id: string }): Leida => (!esta ? (noEsta++, "no-esta") : d.id === L.i ? { contenido: { n: NOMBRES }, n: 1, version: null } : d.id === "Lista003" ? { contenido: { n: NOMBRES.filter((n) => n !== unico) }, n: 1, version: null } : d.id === "Lista002" ? { contenido: { n: NOMBRES.slice(0, 5) }, n: 1, version: null } : { contenido: pizarra, n: contador, version: null });
/** Cuántas veces se dibuja lo que salió. */
const contando = (v: Vestido): Vestido => ({
  ...v,
  caras: (...a) => {
    const c = v.caras(...a), { salio } = c;
    return Object.assign(c, { salio: (o: Parameters<typeof salio>[0]) => (h.salio++, salio.call(c, o)) });
  },
});
const abrir = (soy?: string): void => {
  if (soy !== undefined) localStorage.setItem("tinkazo.juntos.soy", JSON.stringify({ noche: "Noche001", nombre: soy, t: Date.now() }));
  abrirJuntos({ id: "Noche001", clave: "B".repeat(22) }, "es", {
    leer, azar: () => 0.5, medir: async () => undefined, comprobado: () => true,
    cadena: (...a) => cadena.leer(...a),
    traer: async (round) => ({ round, randomness: bytesToHex(randomnessOf(h.firma)), signature: h.firma }),
    vestido: contando(vestir(abrirVestibulo(), { irse: () => undefined })),
    show: async () => {
      if (h.cuelga) await new Promise<void>((r) => (h.suelta = r));
      if (!h.baja) throw new TypeError("no bajó");
      return {
        verDeNuevo: () => void h.tranquilo.push(showTranquilo()),
        showALaPar: (o: UnShow["o"]) => {
          const s: UnShow = { o, repaso: false, avisos: {}, horario: { inicio: 0 }, fin: () => undefined, cancelado: false };
          return {
            actualizar: () => undefined,
            cancelar: () => void (s.cancelado = true),
            jugar: (x: { horario: Horario; avisos: UnShow["avisos"] }, fin: (c: boolean) => void) => void h.shows.push(Object.assign(s, { repaso: !x.horario.yaSePuede, avisos: x.avisos, horario: x.horario, fin })),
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
  cadena.vaciar();
  h.shows.length = 0;
  h.baja = esta = true;
  h.cuelga = false;
  h.vibro = h.salio = h.tranquilo.length = h.listaTarda = 0;
  pedirHorario(null);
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

  const buscarse = (quien: string): HTMLInputElement => {
    const campo = $("#jv-soy-q") as HTMLInputElement;
    campo.value = quien;
    campo.dispatchEvent(new Event("input"));
    return campo;
  };

  it("quien todavía no dijo quién es tiene un momento para hacerlo antes del primero, y si ganó algo eso va primero", async () => {
    escribe(sellada({ x: "m", m: 3 }));
    abrir();
    await pasar(6_000);
    expect([h.shows.length, $("#vivo").dataset.cara, nombrados()]).toEqual([0, "quien", []]);
    buscarse(sale[2] as string);
    expect(document.querySelectorAll(".jv-soy-op")).toHaveLength(1);
    $(".jv-soy-op").click();
    await pasar(500);
    expect([van(), ultimo().repaso]).toEqual([[3], true]);
  });

  it("quien empezó a escribir antes de que llegara la lista también se encuentra", async () => {
    escribe(sellada({ x: "m", m: 3 }));
    abrir();
    buscarse(sale[2] as string);
    expect(document.querySelectorAll(".jv-soy-op")).toHaveLength(0);
    await pasar(3_000);
    expect([h.shows.length, document.querySelectorAll(".jv-soy-op").length]).toEqual([0, 1]);
    $(".jv-soy-op").click();
    await pasar(500);
    expect(van()).toEqual([3]);
  });

  it("si toca Solo quiero mirar arranca ya, y si no toca nada, a los diez segundos. Entre un show y otro no espera más", async () => {
    escribe(sellada({ x: "m", m: 3 }));
    abrir();
    await pasar(3_000);
    expect(h.shows).toHaveLength(0);
    $("[data-mirar]").click();
    await pasar(500);
    expect(van()).toEqual([1]);
    cerrarJuntos();
    ponerLaPagina();
    localStorage.clear();
    h.shows.length = 0;
    Object.assign(app, { frozen: null, drawn: null });
    abrir();
    await pasar(9_000);
    expect(h.shows).toHaveLength(0);
    await pasar(2_500);
    expect(van()).toEqual([1]);
    ultimo().fin(true);
    await pasar(1_000);
    expect(van()).toEqual([1, 2]);
  });

  it("si un juego corrió y acá no se pudo ver, se cuenta tres para ese solo: los de antes siguen cerrados, o con su show", async () => {
    escribe(juega(2));
    abrir(nadie);
    await pasar(3_000);
    ultimo().fin(false);
    escribe(sellada({ x: "m", m: 2 }));
    await pasar(8_000);
    expect([van(), nombrados(), [...loQueVi(D)]]).toEqual([[2], [sale[1]], [LUGAR[1]]]);
    cerrarJuntos();
    ponerLaPagina();
    localStorage.clear();
    h.shows.length = 0;
    Object.assign(app, { frozen: null, drawn: null });
    escribe(sellada({ x: "m", m: 3 }));
    abrir(nadie);
    await pasar(3_000);
    ultimo().fin(false);
    await pasar(4_000);
    expect([van(), nombrados(), [...loQueVi(D)]]).toEqual([[1, 2], [], [LUGAR[0]]]);
  });

  it("Ver de nuevo después de recargar también es la versión tranquila para quien pidió menos movimiento", async () => {
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("reduce"), addEventListener: () => undefined, removeEventListener: () => undefined }));
    anotarQueVi(D, [0]);
    setMiraEnSuCelular(false);
    escribe(uno({ x: "m", m: 1 }));
    abrir(nadie);
    await pasar(3_000);
    expect(h.shows).toHaveLength(0);
    $(".vv-acciones [data-otra-vez]").click();
    await pasar(500);
    expect(h.tranquilo).toEqual([true]);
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

  it.each([["se dice solo el que tocaba", nadie, 0, [sale[0]]], ["lo que se dice es lo de quien ganó", sale[2] as string, 2, []]])("y si son tres premios, %s: los demás quedan cerrados, con Ver el show, y no como vistos", async (_, yo, cual, seNombran) => {
    h.baja = false;
    escribe(sellada({ x: "m", m: 3 }));
    abrir(yo);
    await pasar(5_000);
    for (const espera of [0, 30_000]) {
      await pasar(espera);
      expect([cuenta(), nombrados(yo), [...loQueVi(D)], h.shows.length]).toEqual(["", seNombran, [LUGAR[cual]], 0]);
      expect(document.querySelector(".vv-acciones [data-otra-vez]")?.textContent).toBe("Ver el show");
    }
    // Ahora sí baja: los otros dos, con su juego.
    h.baja = true;
    $(".vv-acciones [data-otra-vez]").click();
    await pasar(500);
    ultimo().fin(true);
    await pasar(1_000);
    expect(van()).toEqual([1, 2, 3].filter((n) => n !== cual + 1));
  });

  it("si la red se cuelga y el show no termina de bajar, a los veinte segundos cuenta tres y lo dice", async () => {
    h.cuelga = true;
    escribe(uno({ x: "m", m: 1 }));
    abrir(nadie);
    await pasar(15_000);
    expect([cuenta(), nombrados()]).toEqual(["", []]);
    await pasar(6_500);
    expect([cuenta() !== "", nombrados()]).toEqual([true, []]);
    await pasar(4_000);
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

  it("y si entre un show y otro sigue escribiendo, se lo espera otra vez", async () => {
    escribe(sellada({ x: "m", m: 3 }));
    abrir();
    const campo = $("#jv-soy-q") as HTMLInputElement;
    campo.value = "Ana";
    campo.dispatchEvent(new Event("input"));
    await pasar(20_000);
    expect(van()).toEqual([1]);
    ultimo().fin(true);
    await pasar(8_000);
    expect([van(), nombrados("Ana Quispe")]).toEqual([[1], []]);
    await pasar(12_000);
    expect(van()).toEqual([1, 2]);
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
    // Y en segundo plano: la fiesta es de quien acaba de ganar, y ese show es de un premio de antes.
    expect($(".vv-acciones [data-otra-vez]").classList.contains("vv-tecla")).toBe(false);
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
    // Ahora sí es lo principal, y hay uno solo.
    expect([...document.querySelectorAll(".vv-acciones .vv-tecla")].map((b) => b.textContent)).toEqual(["Ver el show"]);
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
  const AVISO = "Te marcaron como que no estás.", pie = (): string => $(".vv-pie .vv-dice").textContent ?? "";
  const golpe = (nombre: string): void => void document.dispatchEvent(new CustomEvent("tinkazo:show", { detail: { momento: "golpe", nombres: [nombre] } }));
  /** El reloj de verdad de ese show, que dura `dura` segundos hasta que se ve quién gana. */
  const conReloj = (dura: number): { t: () => number; corre: (s: number) => Promise<void> } => {
    const r = relojDelShow(ultimo().horario, { ritmo: 1, avisos: ultimo().avisos });
    let t = 0;
    return {
      t: () => t,
      corre: async (s) => {
        for (let n = 0; n < s * 20; n++) {
          await vi.advanceTimersByTimeAsync(50);
          r.cuadro(performance.now(), (dt) => void (t += dt), () => false, () => dura - t);
        }
      },
    };
  };

  it("ve primero lo suyo, y si la sala lo marca como que no está no se le dice encima del juego: corre hasta poco antes de quién gana, y se entera ahí de las dos cosas", async () => {
    const yo = sale[2] as string;
    escribe(sellada({ x: "m", m: 3 }));
    abrir(yo);
    await pasar(3_000);
    expect([van(), ultimo().repaso]).toEqual([[3], true]);
    const juego = conReloj(35);
    await juego.corre(5);
    expect(juego.t()).toBeLessThan(6);
    escribe(sellada({ x: "m", m: 3, r: [yo] }));
    await juego.corre(8);
    // Lo mejor del juego lo ve entero, y nada le contó que ganó.
    expect([juego.t() > 31, document.querySelector(".espectador-telon"), $("#vivo").textContent?.includes(AVISO)]).toEqual([true, null, false]);
    golpe(yo);
    expect(pie()).toContain(AVISO);
    ultimo().fin(true);
    await pasar(500);
    expect($("#vivo").textContent).toContain(AVISO);
  });

  it("también si lo suyo no es un repaso: volvió con ese juego ya terminado en la sala, y lo está terminando de ver", async () => {
    const en = (m: number, x: "j" | "m", r?: string[]): Pizarra => uno({ x, m, j: { n: 1, t: NACE + 96_500 }, ...(r ? { r } : {}) });
    escribe(en(0, "j"));
    abrir(unico);
    await pasar(5_000);
    expect(ultimo().repaso).toBe(false);
    const juego = conReloj(24);
    await juego.corre(6);
    // El teléfono se durmió, y al volver la sala ya terminó.
    const antes = juego.t();
    await vi.advanceTimersByTimeAsync(60_000);
    escribe(en(1, "m"));
    await juego.corre(4);
    expect([estadoDelShow()?.sigueSolo, juego.t() - antes < 6]).toEqual([true, true]);
    escribe(en(1, "m", [unico]));
    await juego.corre(8);
    expect([juego.t() > 20, ultimo().cancelado, document.querySelector(".espectador-telon"), $("#vivo").textContent?.includes(AVISO)]).toEqual([true, false, null, false]);
    golpe(unico);
    expect(pie()).toContain(AVISO);
  });

  it.each([["todavía no salió", "Tu premio se sortea de nuevo porque no estabas."], ["ya salió", "Tu premio se sorteó de nuevo porque no estabas."]])("si su premio ya se sortea de nuevo y el reemplazo %s, tampoco espera el juego entero, y nada le dice que es suyo ni se lo festeja", async (cuando, dice) => {
    const quedan = NOMBRES.filter((n) => n !== unico), L3 = { ...L, i: "Lista003", h: huellaDeLaLista(quedan) }, f = [marcaDeQuitado(R, unico)];
    const antes = { ...D, m: 1, w: 1, q: NOMBRES.length, z: "Bici", g: [] };
    escribe(uno({ x: "m", m: 1 }));
    abrir(unico);
    await pasar(3_000);
    const juego = conReloj(35);
    await juego.corre(5);
    escribe(cuando === "ya salió" ? { x: "e", q: 0, w: 1, g: "race", p: "normal", f, t: { ...antes, r: R + 8, i: "8", g: [[0, nadie]] } } : uno({ q: quedan.length, l: L3, d: { ...D, r: R + 900, i: "9" }, u: 1, v: [unico], f, t: antes }));
    await juego.corre(8);
    expect([juego.t() > 31, ultimo().cancelado, $("#vivo").textContent?.includes(dice), nombrados(unico)]).toEqual([true, false, false, []]);
    h.vibro = 0;
    golpe(unico);
    expect([pie().startsWith(dice), esQuienMira(unico)]).toEqual([true, false]);
    await juego.corre(2);
    ultimo().fin(true);
    await pasar(3_000);
    expect([h.vibro, $("#vivo").textContent?.includes(dice), $("#vivo").textContent?.includes("Es tuyo"), $(".vv-gane").hidden]).toEqual([0, true, false, true]);
  });

  it("si conserva otro premio de ese sorteo, se le dice solo del que se sortea de nuevo", async () => {
    const yo = sale[2] as string, lugar = LUGAR[2] as number, conLugar = (): void => void document.dispatchEvent(new CustomEvent("tinkazo:show", { detail: { momento: "golpe", nombres: [yo], lugar: lugar + 1 } }));
    for (const [cual, dice, esSuyo] of [[lugar, "Tu premio se sortea de nuevo", false], [lugar + 1, "Es tuyo.", true]] as const) {
      cerrarJuntos();
      ponerLaPagina();
      localStorage.clear();
      escribe(sellada({ x: "m", m: 3, f: [marcaDeQuitado(R, yo, cual)] }));
      abrir(yo);
      await pasar(3_000);
      conLugar();
      expect(pie()).toContain(dice);
      // El cartel del show de ese premio tampoco lo festeja como suyo.
      const { datosDeGano } = await import("../ui/show/show"), deEse = { nombres: NOMBRES, ganadores: [NOMBRES.indexOf(yo)], premio: TRES, total: 3, vistos: [], lugar: lugar + 1, turnos: false, stand: false, sinResultado: true };
      expect(datosDeGano(deEse, NOMBRES.indexOf(yo)).titular !== undefined).toBe(esSuyo);
    }
  });

  it("a quien está y ganó, el golpe le dice que es suyo", async () => {
    escribe(uno({ x: "m", m: 1 }));
    abrir(unico);
    await pasar(3_000);
    golpe(unico);
    expect(pie()).toBe("Es tuyo. Acercate a quien organiza.");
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

  const YA_SALIO = { ...D, m: 1, w: 1, q: NOMBRES.length, z: "Bici", g: [[0, unico]] as [number, string][] };
  /** El celular venía con el juego de la sala y quedó atrás: ella ya lo mostró y selló otro. */
  const atrasado = async (t?: Pizarra["t"]): Promise<UnShow> => {
    escribe(uno({ x: "j", m: 0, j: { n: 1, t: Date.now() + 6_500 } }));
    abrir(nadie);
    await pasar(3_000);
    expect([h.shows.length, ultimo().repaso]).toEqual([1, false]);
    escribe(sigue(t ? { t } : {}));
    await pasar(10_000);
    return h.shows[0] as UnShow;
  };

  it("quien venía con el juego de la sala y quedó atrás también lo termina de ver, y se entera ahí", async () => {
    const show = await atrasado(YA_SALIO);
    expect([h.shows.length, show.cancelado, nombrados()]).toEqual([1, false, []]);
    show.fin(true);
    await pasar(1_000);
    expect([cara(), [...loQueVi(D)]]).toEqual(["viaje", [0]]);
  });

  it("y se corta si ya viene la tarjeta del nuevo, o si la sala nunca mostró ese", async () => {
    vi.setSystemTime(roundTime(R + 200) * 1000 - 30_000);
    const show = await atrasado(YA_SALIO);
    expect(show.cancelado).toBe(false);
    await pasar(13_000);
    expect(show.cancelado).toBe(true);
    cerrarJuntos();
    vi.setSystemTime(NACE + 90_000);
    ponerLaPagina();
    h.shows.length = 0;
    expect((await atrasado()).cancelado).toBe(true);
  });

  it("con tres premios por repasar los ve todos, uno tras otro, y recién ahí pasa al nuevo", async () => {
    escribe(sellada({ x: "m", m: 3 }));
    abrir(nadie);
    await pasar(3_000);
    escribe({ ...sigue(), u: undefined as never });
    await pasar(6_000);
    for (const n of [1, 2, 3]) {
      expect([van(), cara() === "viaje", nombrados()]).toEqual([[1, 2, 3].slice(0, n), false, []]);
      ultimo().fin(true);
      await pasar(1_000);
    }
    expect([h.shows.length, cara(), [...loQueVi(D)]]).toEqual([3, "viaje", [0, 1, 2]]);
  });

  it("entre un show y otro también se corta si ya viene la tarjeta del nuevo", async () => {
    vi.setSystemTime(roundTime(R + 200) * 1000 - 30_000);
    escribe(sellada({ x: "m", m: 3 }));
    abrir(nadie);
    await pasar(3_000);
    escribe(sigue());
    await pasar(5_000);
    ultimo().fin(true);
    await pasar(1_000);
    expect(van()).toEqual([1, 2]);
    await pasar(14_000);
    expect([h.shows[1]?.cancelado, van().slice(0, 2)]).toEqual([true, [1, 2]]);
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

describe("quien tiene dos premios de un mismo sorteo", () => {
  it("si ya supo de uno, del otro que no vio se entera con su cuenta de tres", async () => {
    const yo = unico, z = "1.er premio: Bici, 2.º premio: Termo";
    for (const lugares of [[0], [0, 1]]) {
      cerrarJuntos();
      ponerLaPagina();
      localStorage.clear();
      anotarQueVi(D, [0]);
      localStorage.setItem("tinkazo.juntos.soy", JSON.stringify({ noche: "Noche001", nombre: yo, t: NACE - 60_000, salio: true, premio: "Bici", ronda: R, lugares, sellado: z }));
      escribe({ x: "e", q: NOMBRES.length, w: 1, g: "race", p: "normal", z: "Gorra", l: L, t: { ...D, m: 2, w: 2, q: 8, z, g: [[0, yo], [1, yo]] } });
      abrir();
      let conto = false;
      for (let n = 0; n < 24; n++) {
        await pasar(250);
        conto ||= cuenta() !== "";
        if (!conto && lugares.length < 2) expect($("#vivo").textContent).not.toContain("Termo");
      }
      // Lo suyo queda a mano.
      for (let n = 0; n < 24 && !conto && lugares.length < 2; n++) {
        $(".vv-premio .vv-cerrar")?.click();
        await pasar(250);
        conto ||= cuenta() !== "";
      }
      expect(conto, String(lugares)).toBe(lugares.length < 2);
    }
  });
});

describe("lo que ganó y no vio, con la sala ya en otro sorteo", () => {
  const marca = (): HTMLElement => $(".vv-gane"), ventana = (): string => document.querySelector(".vv-premio h1")?.textContent ?? "";
  const oye = (): string => [...document.querySelectorAll("p.sr-only[role=status]")].map((p) => p.textContent).join("");
  /** Otro sorteo, ya sin quien ganó el primero en la lista. */
  const QUEDAN = NOMBRES.filter((n) => n !== unico), L3 = { ...L, i: "Lista003", h: huellaDeLaLista(QUEDAN) };
  const otro = (i: string, extra: Partial<Pizarra> = {}): Pizarra => uno({ z: "Gorra", q: QUEDAN.length, l: L3, d: { ...D, r: R + Number(i), i }, ...extra });
  const salio = (i: string, quien: string, z = "Termo"): NonNullable<Pizarra["t"]> => ({ ...D, r: R + Number(i), i, m: 1, w: 1, q: NOMBRES.length, z, g: [[0, quien]] });

  it("si ese sorteo no está guardado, la pizarra lo inventó: ni cuenta de tres, ni ventana, ni marca para abrirla", async () => {
    escribe({ x: "e", q: 0, w: 1, g: "race", p: "normal", t: salio("8", unico) });
    cadena.vaciar();
    abrir(unico);
    for (let n = 0; n < 160; n++) {
      await pasar(250);
      expect([cuenta(), ventana(), marca().hidden, $("#vivo").hasAttribute("data-gane")]).toEqual(["", "", true, false]);
    }
  });

  it("con el resultado de un sorteo viejo a la vista y la sala jugando otro, nada tapa ese show: se entera cuando termina", async () => {
    escribe(uno({ x: "m", m: 1 }));
    abrir(nadie);
    await pasar(3_000);
    ultimo().fin(true);
    await pasar(3_000);
    expect($(".espectador-ganadores").textContent).toContain(unico);
    // Con el teléfono apagado pasó uno que ganó, y la sala ya juega otro más. El show tarda en bajar.
    h.cuelga = true;
    escribe(otro("9", { x: "j", m: 0, j: { n: 1, t: Date.now() + 6_500 }, t: salio("8", nadie) }));
    for (let n = 0; n < 32; n++) {
      await pasar(250);
      expect([cuenta(), ventana(), marca().hidden]).toEqual(["", "", true]);
    }
    h.suelta();
    await pasar(500);
    expect([h.shows.length, cuenta()]).toEqual([2, ""]);
    ultimo().fin(true);
    escribe({ x: "e", q: 0, w: 1, g: "race", p: "normal", t: salio("8", nadie) });
    await pasar(16_000);
    expect(ventana()).toBe(`¡Ganaste! ${nadie}, Termo`);
  });

  it("y tampoco tapa el repaso de otro que recién baja", async () => {
    escribe(uno({ x: "m", m: 1 }));
    abrir(nadie);
    await pasar(3_000);
    ultimo().fin(true);
    await pasar(3_000);
    h.cuelga = true;
    escribe(otro("9", { x: "m", m: 1, t: salio("8", nadie) }));
    for (let n = 0; n < 40; n++) {
      await pasar(250);
      expect([cuenta(), ventana()]).toEqual(["", ""]);
    }
  });

  it("si la sala pasó dos sorteos más adelante, lo que mostró y acá se cortó no se pierde: queda a mano, guardado, y es solo lo suyo", async () => {
    for (const vivo of [false, true]) {
      cerrarJuntos();
      ponerLaPagina();
      localStorage.clear();
      h.shows.length = 0;
      escribe(vivo ? uno({ x: "j", m: 0, j: { n: 1, t: Date.now() + 6_500 } }) : uno({ x: "m", m: 1 }));
      abrir(unico);
      await pasar(3_000);
      expect(ultimo().repaso).toBe(!vivo);
      // La sala lo mostró, y acá todavía corre.
      if (vivo) {
        escribe(uno({ x: "m", m: 1 }));
        await pasar(5_000);
      }
      escribe(otro("9", { x: "j", m: 0, j: { n: 1, t: Date.now() + 6_500 }, t: salio("8", nadie) }));
      await pasar(5_000);
      expect([h.shows[0]?.cancelado, h.shows.length, nombrados(unico)], String(vivo)).toEqual([true, 2, []]);
      const guardado = localStorage.getItem("tinkazo.juntos.soy") ?? "";
      expect(guardado).toContain("porContar");
      for (const n of NOMBRES) if (n !== unico) expect(guardado).not.toContain(n);
      ultimo().fin(true);
      escribe({ x: "e", q: 0, w: 1, g: "race", p: "normal", t: salio("9", nadie, "Gorra") });
      await pasar(16_000);
      expect(ventana(), String(vivo)).toBe(`¡Ganaste! ${unico}, Bici`);
    }
  });

  it("también si el teléfono se bloqueó en pleno juego y se despertó dos sorteos después, sin haber leído nunca que la sala lo mostró", async () => {
    for (const x of ["j", "s", "e", "c"] as const) {
      cerrarJuntos();
      ponerLaPagina();
      localStorage.clear();
      h.shows.length = 0;
      Object.assign(app, { frozen: null, drawn: null });
      escribe(uno({ x: "j", m: 0, j: { n: 1, t: Date.now() + 6_500 } }));
      abrir(unico);
      await pasar(3_000);
      expect([h.shows.length, ultimo().repaso]).toEqual([1, false]);
      const t = salio("8", nadie);
      escribe(x === "j" ? otro("9", { x, m: 0, j: { n: 1, t: Date.now() + 6_500 }, t }) : x === "s" ? otro("900", { x, u: 1, t }) : x === "c" ? otro("9", { x, t }) : { x, q: 0, w: 1, g: "race", p: "normal", t });
      await pasar(8_000);
      expect(nombrados(unico), x).toEqual([]);
      if (x === "j") {
        expect([h.shows[0]?.cancelado, h.shows.length]).toEqual([true, 2]);
        expect(localStorage.getItem("tinkazo.juntos.soy")).toContain("porContar");
        ultimo().fin(true);
        escribe({ x: "e", q: 0, w: 1, g: "race", p: "normal", t: salio("9", nadie, "Gorra") });
        await pasar(16_000);
        expect(ventana()).toBe(`¡Ganaste! ${unico}, Bici`);
      } else {
        // Hay tiempo: lo termina de ver acá.
        expect([h.shows.length, ultimo().cancelado], x).toEqual([1, false]);
        ultimo().fin(true);
        await pasar(500);
        expect([...loQueVi(D)], x).toEqual([0]);
      }
    }
  });

  it("pero de uno que empezó y del que la sala no volvió a decir nada, si lo último que mostró es más viejo, no se dice que ganó", async () => {
    escribe(uno({ x: "j", m: 0, j: { n: 1, t: Date.now() + 6_500 } }));
    abrir(unico);
    await pasar(3_000);
    escribe(otro("9", { x: "j", m: 0, j: { n: 1, t: Date.now() + 6_500 }, t: { ...salio("8", nadie), r: R - 5, i: "5" } }));
    await pasar(5_000);
    expect(localStorage.getItem("tinkazo.juntos.soy")).not.toContain("porContar");
  });

  it("si la sala sella otro mientras cuenta tres, y su lista tarda en bajar, no abre su ventana para cerrarla enseguida: queda a mano", async () => {
    h.listaTarda = 2_500;
    escribe({ x: "e", q: 0, w: 1, g: "race", p: "normal", t: salio("8", nadie) });
    abrir(nadie);
    for (let n = 0; n < 40 && !cuenta(); n++) await pasar(250);
    expect(cuenta()).not.toBe("");
    escribe(otro("900", { u: 1, t: salio("8", nadie) }));
    // Una lectura más, que no llega a cortar la cuenta.
    await pasar(1_500);
    dispatchEvent(new Event("focus"));
    for (let n = 0; n < 20; n++) {
      await pasar(250);
      expect(ventana()).toBe("");
    }
    expect([cuenta(), marca().hidden, $("#vivo").dataset.cara]).toEqual(["", false, "viaje"]);
    marca().click();
    await pasar(3_500);
    expect(ventana()).toBe(`¡Ganaste! ${nadie}, Termo`);
  });

  it("sin la lista que sigue, con una parte del nombre no se ofrece a nadie: serían quienes ganaron. Con el nombre entero se encuentra", async () => {
    escribe(otro("9", { x: "e", l: undefined as never, d: undefined as never, t: salio("8", unico) }));
    abrir();
    await pasar(3_000);
    [...document.querySelectorAll<HTMLElement>(".jv-soy-lugar button")].find((b) => b.textContent?.includes("Buscarme"))?.click();
    const campo = $("#jv-soy-q") as HTMLInputElement, escribir = (q: string): number => {
      campo.value = q;
      campo.dispatchEvent(new Event("input"));
      return document.querySelectorAll(".jv-soy-op").length;
    };
    expect([escribir(unico.slice(0, 3)), $(".jv-soy-linea").textContent]).toEqual([0, "Escribí tu nombre y tu apellido."]);
    expect(escribir(unico)).toBe(1);
  });

  it("con otro ya sellado vibra una vez, lo anuncia y pide el toque, sin decir qué es", async () => {
    escribe(otro("900", { u: 1, t: salio("8", nadie) }));
    abrir(nadie);
    await pasar(3_000);
    expect([marca().hidden, marca().textContent, marca().getAttribute("aria-label"), h.vibro]).toEqual([false, "Tocá acá", "Tocá acá, hay algo para vos", 1]);
    expect(oye()).toContain("Hay algo para vos.");
    await pasar(10_000);
    expect([h.vibro, $("#vivo").textContent?.includes("Ganaste")]).toEqual([1, false]);
    marca().click();
    await pasar(3_500);
    expect([ventana().startsWith("¡Ganaste!"), marca().getAttribute("aria-label"), oye().includes("Hay algo para vos.")]).toEqual([true, null, false]);
  });

  it.each([["antes de que saliera se le dice que es suyo", NACE - 60_000, "Es tuyo. Acercate a quien organiza."], ["después, y ese nombre sigue en la lista, se le dice que pregunte", NACE + 80_000, "Ese nombre ya salió antes. Si sos vos, acercate a quien organiza."]])("a quien eligió su nombre %s, también si recarga con la sala dos sorteos más adelante", async (_, t, dice) => {
    escribe(otro("900", { u: 1, t: salio("8", nadie) }));
    localStorage.setItem("tinkazo.juntos.soy", JSON.stringify({ noche: "Noche001", nombre: nadie, t }));
    abrir();
    await pasar(3_000);
    expect(marca().hidden).toBe(false);
    escribe(otro("901", { u: 1, t: salio("900", QUEDAN[0] as string) }));
    await pasar(3_000);
    // Dos veces: recargar tampoco lo borra de lo guardado.
    for (let n = 0; n < 2; n++) {
      recargar();
      await pasar(3_000);
    }
    marca().click();
    await pasar(3_500);
    expect([ventana(), $(".vv-premio .vv-suyo").textContent]).toEqual([`¡Ganaste! ${nadie}, Termo`, dice]);
  });

  it("quien recién dice quién es lo descubre en ese toque: vibra con su fiesta, y no antes", async () => {
    escribe(otro("900", { u: 1, t: salio("8", nadie) }));
    abrir();
    await pasar(3_000);
    [...document.querySelectorAll<HTMLElement>(".jv-soy-lugar button")].find((b) => b.textContent?.includes("Buscarme"))?.click();
    const campo = $("#jv-soy-q") as HTMLInputElement;
    campo.value = nadie;
    campo.dispatchEvent(new Event("input"));
    $(".jv-soy-op").click();
    expect([cuenta(), h.vibro]).toEqual(["3", 0]);
    await pasar(3_000);
    expect([ventana(), h.vibro]).toEqual([`¡Ganaste! ${nadie}, Termo`, 1]);
  });
});

describe("si la noche termina", () => {
  it("durante un 3, 2, 1, igual queda por dónde seguir", async () => {
    const antes = { ...D, r: R - 5, i: "5", m: 1, w: 1, q: 6, z: "Termo", g: [[0, nadie]] as [number, string][] };
    escribe(juega(1));
    abrir(nadie);
    await pasar(3_000);
    ultimo().fin(true);
    escribe(sellada({ x: "m", m: 1, t: antes }));
    await pasar(6_000);
    // La segunda lectura que dice que no está cae con la cuenta en marcha.
    esta = false;
    noEsta = 0;
    for (let n = 0; n < 200 && !noEsta; n++) await pasar(250);
    $(".vv-gane").click();
    await pasar(1_750);
    dispatchEvent(new Event("focus"));
    await pasar(250);
    expect([noEsta, $(".en-vivo"), cuenta() !== ""]).toEqual([2, null, true]);
    await pasar(3_000);
    expect(document.querySelector(".vv-premio h1")?.textContent).toContain("Termo");
    $(".vv-premio .vv-cerrar").click();
    expect([document.querySelector("[data-irse]") !== null, $("#vivo").textContent?.includes("El sorteo en vivo terminó.")]).toEqual([true, true]);
  });

  it("con premios sin ver y nada que salga solo, no se vuelve a dibujar", async () => {
    escribe(juega(3));
    abrir(nadie);
    await pasar(3_000);
    ultimo().fin(true);
    escribe(sellada({ x: "m", m: 3 }));
    await pasar(4_000);
    esta = false;
    await pasar(30_000);
    expect([$(".en-vivo"), cerrados().length + Number(cara() === "gano") > 0]).toEqual([null, true]);
    h.salio = 0;
    await pasar(20_000);
    expect([h.salio, h.shows.length, document.querySelector("[data-otra-vez]") !== null]).toEqual([0, 1, true]);
  });
});
