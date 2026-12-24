// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { irSolo, recargarSolo } from "./sin-vueltas";

/** El freno de los saltos que la página hace sola (#854): corta un círculo y nunca un camino de verdad. */
const SITIO = "https://tinkazo.app";

/** Una pestaña: su almacén, su nombre y adónde fue. */
interface Pestana {
  readonly almacen: Pick<Storage, "getItem" | "setItem">;
  nombre: string;
  readonly idas: string[];
}
function pestana(almacen?: Pestana["almacen"]): Pestana {
  const guardado = new Map<string, string>();
  return { almacen: almacen ?? { getItem: (k) => guardado.get(k) ?? null, setItem: (k, v) => void guardado.set(k, v) }, nombre: "", idas: [] };
}

/** Se abre `aca` en esa pestaña y la página, sola, hace lo suyo. Devuelve si frenó. */
function abre(p: Pestana, aca: string, hacer: () => void): boolean {
  const u = new URL(aca, SITIO);
  document.body.innerHTML = "<main><h1>Entrando</h1></main>";
  window.name = p.nombre;
  vi.stubGlobal("sessionStorage", p.almacen);
  vi.stubGlobal("location", { href: u.href, origin: u.origin, pathname: u.pathname, search: u.search, hash: u.hash, replace: (v: string) => void p.idas.push(v), reload: () => void p.idas.push("otra vez") });
  hacer();
  p.nombre = window.name;
  return document.getElementById("sin-vueltas") !== null;
}
const va = (destino: string) => (): void => irSolo(destino);

const negado = (): never => {
  throw new DOMException("no se puede guardar", "SecurityError");
};

beforeEach(() => {
  vi.useFakeTimers({ now: 1_766_600_000_000 });
  document.documentElement.lang = "es";
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  window.name = "";
});

describe("un círculo se corta", () => {
  it.each([["/en/", "/en/"], ["/en/?lang=en", "/en/?lang=en"], ["/en/", "/en/#sortear"]])("de %s a %s, la misma página: no salta ni una vez", (aca, destino) => {
    const p = pestana();
    expect(abre(p, aca, va(destino))).toBe(true);
    expect(p.idas).toEqual([]);
  });

  it("el mismo destino salta tres veces y la cuarta frena", () => {
    const p = pestana();
    const freno = [1, 2, 3, 4, 5].map(() => (vi.advanceTimersByTime(700), abre(p, "/precios/", va("/precios.html"))));
    expect(freno).toEqual([false, false, false, true, true]);
    expect(p.idas).toHaveLength(3);
  });

  it("dos páginas que se mandan una a la otra también", () => {
    const p = pestana();
    let vueltas = 0;
    for (; vueltas < 50; vueltas++) if (abre(p, vueltas % 2 ? "/b" : "/a", va(vueltas % 2 ? "/a" : "/b"))) break;
    expect(vueltas).toBe(6);
  });

  it("en un celular lento, con ocho segundos por vuelta, también", () => {
    const p = pestana();
    const freno = [1, 2, 3, 4].map(() => (vi.advanceTimersByTime(8_000), abre(p, "/precios/", va("/precios.html"))));
    expect(freno).toEqual([false, false, false, true]);
  });

  it("una dirección que crece en cada vuelta nunca se repite, y también se corta", () => {
    const p = pestana();
    let vueltas = 0;
    for (; vueltas < 50; vueltas++) if (abre(p, `/x?${"a=1&".repeat(vueltas)}`, va(`/x?${"a=1&".repeat(vueltas + 1)}`))) break;
    expect(vueltas).toBe(10);
  });

  it("volver a cargar la página sola tiene el mismo tope", () => {
    const p = pestana();
    expect([1, 2, 3, 4].map(() => abre(p, "/evento.html#zABC", recargarSolo))).toEqual([false, false, false, true]);
    expect(p.idas).toEqual(["otra vez", "otra vez", "otra vez"]);
  });
});

describe("si el navegador no deja guardar", () => {
  it.each([
    ["no deja ni mirar", { getItem: negado, setItem: negado }],
    ["deja mirar y no guardar", { getItem: () => null, setItem: negado }],
  ])("%s: la cuenta sigue en el nombre de la ventana, sin borrar el que tenía", (_, almacen) => {
    const p = pestana(almacen);
    p.nombre = "la-de-antes";
    expect([1, 2, 3, 4].map(() => abre(p, "/precios/", va("/precios.html")))).toEqual([false, false, false, true]);
    expect(p.nombre.startsWith("la-de-antes")).toBe(true);
  });

  it("si vuelve a dejar, el nombre queda como estaba y la cuenta no se pierde", () => {
    let anda = false;
    const bueno = pestana().almacen;
    const p = pestana({ getItem: (k) => (anda ? bueno.getItem(k) : negado()), setItem: (k, v) => (anda ? bueno.setItem(k, v) : negado()) });
    p.nombre = "la-de-antes";
    abre(p, "/precios/", va("/precios.html"));
    anda = true;
    expect([1, 2, 3].map(() => abre(p, "/precios/", va("/precios.html")))).toEqual([false, false, true]);
    expect(p.nombre).toBe("la-de-antes");
  });

  it("con algo roto guardado, empieza de cero y sigue contando", () => {
    for (const roto of ["{", "null", "7", "[null]"]) {
      const p = pestana();
      p.almacen.setItem("tinkazo.saltos", roto);
      expect([1, 2, 3, 4].map(() => abre(p, "/precios/", va("/precios.html"))), roto).toEqual([false, false, false, true]);
    }
  });
});

describe("un camino de verdad no se corta", () => {
  it("cinco enlaces distintos de Tinkazo seguidos, en la misma pestaña", () => {
    const p = pestana();
    // Los comprobantes van todos a la misma página: lo que cambia es el final.
    for (const x of ["zUno", "zDos", "zTres", "zCuatro", "zCinco"]) expect(abre(p, `/c/${x}#clave`, va(`/verificar.html?o=short#${x}`)), x).toBe(false);
    expect(p.idas).toHaveLength(5);
  });

  it("entrar, volver con el botón atrás y entrar de nuevo", () => {
    const p = pestana();
    for (let i = 0; i < 3; i++) {
      expect(abre(p, "/devfest", va("/evento.html?o=short#zABC"))).toBe(false);
      vi.advanceTimersByTime(2_000);
    }
  });

  it("dos pestañas con el mismo enlace a la vez cuentan cada una lo suyo", () => {
    const [una, otra] = [pestana(), pestana()];
    for (let i = 0; i < 3; i++) for (const p of [una, otra]) expect(abre(p, "/devfest", va("/evento.html#zABC"))).toBe(false);
  });

  it("el mismo enlace muchas veces en el día", () => {
    const p = pestana();
    for (let i = 0; i < 12; i++) {
      expect(abre(p, "/devfest", va("/evento.html#zABC"))).toBe(false);
      vi.advanceTimersByTime(10_001);
    }
  });
});

describe("lo que se ve cuando frena", () => {
  it.each([
    ["es", ["No pudimos abrir esta página", "Ir a Tinkazo", "Probar de nuevo"]],
    ["en", ["We couldn't open this page", "Go to Tinkazo", "Try again"]],
  ])("en %s dice qué pasó y por dónde seguir, y lo de atrás no se lee", (idioma, dice) => {
    document.documentElement.lang = idioma;
    abre(pestana(), "/en/", () => {
      irSolo("/en/");
      irSolo("/en/");
    });
    const caja = document.querySelectorAll<HTMLElement>("#sin-vueltas");
    expect(caja).toHaveLength(1);
    expect(caja[0]?.getAttribute("role")).toBe("alert");
    expect([...(caja[0]?.children ?? [])].map((e) => e.textContent)).toEqual(dice);
    expect(document.activeElement?.getAttribute("href")).toBe("/");
    expect(document.querySelector("main")?.inert).toBe(true);
  });

  it("Probar de nuevo vuelve a empezar la cuenta: la persona lo pidió", () => {
    const p = pestana();
    for (let i = 0; i < 4; i++) abre(p, "/precios/", va("/precios.html"));
    document.querySelector<HTMLButtonElement>("#sin-vueltas button")?.click();
    expect(p.idas.at(-1)).toBe("otra vez");
    expect(abre(p, "/precios/", va("/precios.html"))).toBe(false);
  });

  it("un destino de otro sitio no se abre solo", () => {
    for (const afuera of ["https://otro.example/x", "//otro.example/x", "javascript:alert(1)"]) {
      const p = pestana();
      expect(abre(p, "/devfest", va(afuera)), afuera).toBe(true);
      expect(p.idas).toEqual([]);
    }
  });

  it("no guarda la dirección: puede llevar la clave de un enlace", () => {
    const guardado: string[] = [];
    abre(pestana({ getItem: () => null, setItem: (_, v) => void guardado.push(v) }), "/devfest", va("/evento.html#la-clave"));
    expect(guardado).toHaveLength(1);
    expect(guardado[0]).not.toMatch(/evento|clave/);
  });
});
