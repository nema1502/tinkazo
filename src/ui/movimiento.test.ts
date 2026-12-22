// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Las fichas de movimiento de la herramienta (#626): lo que dice `MOV` es lo mismo que las `--mov-*` de src/movimiento.css,
 * importar el módulo no corre nada, sin `animate` todo devuelve `null` y deja el mismo estado, con movimiento reducido no se
 * corre nada y queda la marca, y con `?instant=1` o `?movimiento=0`, nada. Ninguna prueba espera a que termine una animación.
 */
const css = readFileSync(join(process.cwd(), "src/movimiento.css"), "utf8");

type Mov = typeof import("./movimiento");
let m: Mov;

/** Un `animate` de mentira: anota lo que se pidió y nunca termina solo. */
interface Pedido {
  el: Element;
  cuadros: Keyframe[];
  o: KeyframeAnimationOptions;
  anim: FakeAnim;
}
class FakeAnim {
  id = "";
  playState: AnimationPlayState = "finished";
  pausada = false;
  terminada = false;
  cancelada = false;
  onfinish: (() => void) | null = null;
  oncancel: (() => void) | null = null;
  effect = { getTiming: () => ({ iterations: 1 }) };
  pause(): void {
    this.pausada = true;
  }
  finish(): void {
    this.terminada = true;
    this.onfinish?.();
  }
  cancel(): void {
    this.cancelada = true;
    this.oncancel?.();
  }
  addEventListener(): void {}
}
let pedidos: Pedido[] = [];

function conAnimate(): void {
  Object.defineProperty(Element.prototype, "animate", {
    configurable: true,
    writable: true,
    value(this: Element, cuadros: Keyframe[], o: KeyframeAnimationOptions) {
      const anim = new FakeAnim();
      pedidos.push({ el: this, cuadros, o, anim });
      return anim;
    },
  });
}

function conMedios(q: Record<string, boolean>): void {
  vi.stubGlobal("matchMedia", (consulta: string) => ({ matches: q[consulta] ?? false, media: consulta, addEventListener: () => undefined, removeEventListener: () => undefined }));
}

beforeEach(async () => {
  vi.resetModules();
  sessionStorage.clear();
  history.replaceState(null, "", "/");
  pedidos = [];
  m = await import("./movimiento");
});

afterEach(() => {
  m.reiniciarMovimiento();
  delete (Element.prototype as Partial<Element>).animate;
  vi.unstubAllGlobals();
  vi.useRealTimers();
  delete document.documentElement.dataset.mov;
  document.body.innerHTML = "";
});

describe("las fichas", () => {
  it("MOV dice lo mismo que las --mov-* de movimiento.css", () => {
    for (const [nombre, valor] of Object.entries(m.MOV.t)) {
      const variable = `--mov-${nombre === "escalon" ? "escalon" : nombre}`;
      expect(css, variable).toContain(`${variable}: ${valor}ms`);
    }
    const curvas: Record<string, string> = { llega: "c-llega", sale: "c-sale", mueve: "c-mueve", peso: "c-peso", show: "c-show", cantoIda: "c-canto-ida", cantoVuelta: "c-canto-vuelta", suave: "c-suave" };
    for (const [clave, variable] of Object.entries(curvas)) {
      const enCss = new RegExp(`--mov-${variable}: (cubic-bezier\\([^)]*\\))`).exec(css)?.[1]?.replace(/\s+/g, "");
      expect(enCss, variable).toBe(m.MOV.c[clave as keyof typeof m.MOV.c]);
    }
  });

  it("la curva suave de CSS es suave() del show: 3t² − 2t³, a 0,001", async () => {
    const { suave } = await import("../games/pixi/zoom-emocion");
    const [x1, y1, x2, y2] = (/cubic-bezier\(([^)]*)\)/.exec(m.MOV.c.suave)?.[1] ?? "").split(",").map(Number) as [number, number, number, number];
    // La curva de Bézier, resuelta para x por bisección.
    const bez = (p1: number, p2: number, s: number): number => 3 * (1 - s) ** 2 * s * p1 + 3 * (1 - s) * s ** 2 * p2 + s ** 3;
    for (let x = 0; x <= 1.0001; x += 0.05) {
      let lo = 0;
      let hi = 1;
      for (let k = 0; k < 60; k++) {
        const mid = (lo + hi) / 2;
        if (bez(x1, x2, mid) < x) lo = mid;
        else hi = mid;
      }
      expect(Math.abs(bez(y1, y2, (lo + hi) / 2) - suave(Math.min(1, x)))).toBeLessThan(0.001);
    }
  });

  it("importar el módulo no corre nada: ni matchMedia, ni escuchas, ni sessionStorage", async () => {
    vi.resetModules();
    const media = vi.fn();
    vi.stubGlobal("matchMedia", media);
    const escucha = vi.spyOn(document, "addEventListener");
    const lee = vi.spyOn(Storage.prototype, "getItem");
    await import("./movimiento");
    expect(media).not.toHaveBeenCalled();
    expect(escucha).not.toHaveBeenCalled();
    expect(lee).not.toHaveBeenCalled();
    escucha.mockRestore();
    lee.mockRestore();
  });
});

describe("sin animate (jsdom)", () => {
  it("todo devuelve null y no falla", () => {
    const el = document.createElement("div");
    document.body.append(el);
    expect(m.mover(el, "x", [{ opacity: 0 }, { opacity: 1 }], { dura: 100, curva: "linear" })).toBeNull();
    expect(() => {
      m.latir(el, 1);
      m.marcar(el, "izquierda");
      m.asentar(el, { tocable: true });
      m.reasentar(el);
      m.abrir(el);
      m.terminarTodo();
      m.pausarTodo();
    }).not.toThrow();
  });
});

describe("los modos", () => {
  it("con ?instant=1 o ?movimiento=0 nada se mueve, tampoco la marca, y la página lo dice", () => {
    conAnimate();
    document.body.dataset.ficha = "momentos";
    for (const q of ["?instant=1", "?movimiento=0"]) {
      history.replaceState(null, "", `/${q}`);
      m.iniciarMovimiento();
      expect(document.documentElement.dataset.mov, q).toBe("apagado");
      expect(m.modo(), q).toBe("apagado");
      const el = document.createElement("div");
      m.latir(el, 1);
      m.marcar(el, "abajo");
      m.reiniciarMovimiento();
    }
    expect(pedidos).toHaveLength(0);
    // Sin la bandera, la página no lleva la marca: queda como siempre.
    delete document.body.dataset.ficha;
    history.replaceState(null, "", "/?instant=1");
    m.iniciarMovimiento();
    expect(document.documentElement.dataset.mov).toBeUndefined();
  });

  it("con movimiento reducido no se pide nada con transform, y la marca queda", () => {
    conAnimate();
    conMedios({ "(prefers-reduced-motion: reduce)": true });
    m.iniciarMovimiento();
    const el = document.createElement("div");
    m.latir(el, 1);
    m.asentar(el, { tocable: true });
    m.reasentar(el);
    m.abrir(el);
    m.marcar(el, "izquierda");
    expect(pedidos.map((p) => p.anim.id)).toEqual(["luz:marca"]);
    expect(JSON.stringify(pedidos[0]?.cuadros)).not.toContain("transform");
  });

  it("primeraVez se anota en la pestaña, y la segunda vez el modo es corto", () => {
    m.iniciarMovimiento();
    expect(m.modo("pegar")).toBe("normal");
    expect(m.primeraVez("pegar")).toBe(true);
    expect(m.primeraVez("pegar")).toBe(false);
    expect(m.modo("pegar")).toBe("corto");
    expect(m.modo("otra")).toBe("normal");
  });

  it("con el modo para compartir todo va corto", () => {
    sessionStorage.setItem("tinkazo.compartir", "1");
    m.iniciarMovimiento();
    expect(m.modo("pegar")).toBe("corto");
  });
});

describe("el registro", () => {
  it("con el registro vacío terminarTodo no hace nada", () => {
    expect(() => m.terminarTodo()).not.toThrow();
    expect(m.movimientosVivos()).toBe(0);
  });

  it("un movimiento nuevo con la misma clave en la misma pieza cancela el anterior", () => {
    conAnimate();
    m.iniciarMovimiento();
    const el = document.createElement("div");
    m.latir(el, 1);
    m.latir(el, -1);
    expect(pedidos[0]?.anim.cancelada).toBe(true);
    expect(m.movimientosVivos()).toBe(1);
  });

  it("un latido que llega con el anterior corriendo arranca desde donde se lo ve, sin saltar al reposo", () => {
    conAnimate();
    m.iniciarMovimiento();
    const el = document.createElement("div");
    const ahora = "matrix(1.05, 0, 0, 1.05, 0, -1)";
    vi.stubGlobal("getComputedStyle", () => ({ transform: ahora, getPropertyValue: () => "" }));
    m.latir(el, 1);
    const primero = pedidos[0]?.anim;
    if (!primero) throw new Error("sin latido");
    primero.playState = "running";
    m.latir(el, 1);
    expect(pedidos[1]?.cuadros[0]?.transform).toBe(ahora);
    expect(pedidos[1]?.cuadros.at(-1)?.transform).toBe("translateY(0) scale(1)");
    // Si el anterior ya terminó, arranca del reposo, como siempre.
    const segundo = pedidos[1]?.anim;
    if (segundo) segundo.playState = "finished";
    m.latir(el, 1);
    expect(pedidos[2]?.cuadros[0]?.transform).toBe("translateY(0) scale(1)");
  });

  it("pointerdown pausa lo mov: y pointerup lo termina; la marca sigue", () => {
    conAnimate();
    m.iniciarMovimiento();
    const el = document.createElement("div");
    document.body.append(el);
    m.latir(el, 1);
    m.marcar(el, "izquierda");
    const [latido, marca] = pedidos.map((p) => p.anim);
    document.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    expect(latido?.pausada).toBe(true);
    expect(marca?.pausada).toBe(false);
    document.dispatchEvent(new Event("pointerup", { bubbles: true }));
    expect(latido?.terminada).toBe(true);
    expect(marca?.terminada).toBe(false);
    expect(m.movimientosVivos()).toBe(0);
  });

  it("sin la bandera y sin nada propio vivo, ni una tecla ni el dedo le preguntan a la página por sus animaciones", () => {
    const preguntas = vi.fn((): Animation[] => []);
    Object.defineProperty(document, "getAnimations", { configurable: true, writable: true, value: preguntas });
    try {
      m.iniciarMovimiento();
      const el = document.createElement("button");
      document.body.append(el);
      for (const tipo of ["pointerdown", "pointerup", "pointercancel"]) el.dispatchEvent(new Event(tipo, { bubbles: true }));
      el.dispatchEvent(new KeyboardEvent("keydown", { key: "a", bubbles: true }));
      document.dispatchEvent(new Event("visibilitychange"));
      expect(preguntas).not.toHaveBeenCalled();
      // Con la bandera y sin ningún renglón escribiéndose, tampoco: escribir una lista a mano no recalcula nada por tecla.
      document.body.dataset.ficha = "momentos";
      el.dispatchEvent(new KeyboardEvent("keydown", { key: "a", bubbles: true }));
      el.dispatchEvent(new Event("pointerup", { bubbles: true }));
      expect(preguntas).not.toHaveBeenCalled();
      // Con un renglón que se escribe, la tapa es de CSS: al soltar sí se pregunta.
      const li = document.createElement("li");
      document.body.append(li);
      m.escribir([li]);
      el.dispatchEvent(new Event("pointerup", { bubbles: true }));
      expect(preguntas).toHaveBeenCalled();
    } finally {
      delete document.body.dataset.ficha;
      delete (document as Partial<Document>).getAnimations;
    }
  });

  it("pointerdown también deja quieta la tapa de CSS de los renglones, y al soltar termina; las infinitas y las ajenas siguen", () => {
    const tapa = Object.assign(new FakeAnim(), { animationName: "mov-tapa" });
    const infinita = Object.assign(new FakeAnim(), { animationName: "mov-brillo", effect: { getTiming: () => ({ iterations: Infinity }) } });
    const ajena = Object.assign(new FakeAnim(), { animationName: "girar" });
    Object.defineProperty(document, "getAnimations", { configurable: true, writable: true, value: () => [tapa, infinita, ajena] });
    document.body.dataset.ficha = "momentos";
    try {
      m.iniciarMovimiento();
      const el = document.createElement("li");
      document.body.append(el);
      m.escribir([el]);
      el.dispatchEvent(new Event("pointerdown", { bubbles: true }));
      expect(tapa.pausada).toBe(true);
      expect(infinita.pausada).toBe(false);
      expect(ajena.pausada).toBe(false);
      el.dispatchEvent(new Event("pointerup", { bubbles: true }));
      expect(tapa.terminada).toBe(true);
      expect(infinita.terminada).toBe(false);
      expect(ajena.terminada).toBe(false);
    } finally {
      delete document.body.dataset.ficha;
      delete (document as Partial<Document>).getAnimations;
    }
  });

  it("un finish que falla no corta a los demás, y las infinitas se saltean", () => {
    conAnimate();
    m.iniciarMovimiento();
    const a = document.createElement("div");
    const b = document.createElement("div");
    const c = document.createElement("div");
    m.latir(a, 1);
    m.latir(b, 1);
    m.latir(c, 1);
    const [pa, pb, pc] = pedidos.map((p) => p.anim);
    if (!pa || !pb || !pc) throw new Error("faltan animaciones");
    pa.finish = () => {
      throw new Error("no se puede");
    };
    pb.effect = { getTiming: () => ({ iterations: Infinity }) };
    m.terminarTodo();
    expect(pb.terminada).toBe(false);
    expect(pc.terminada).toBe(true);
  });

  it("un resize con el mismo ancho no corta nada, y con otro ancho solo borra los fantasmas", () => {
    conAnimate();
    m.iniciarMovimiento();
    const de = document.createElement("p");
    de.textContent = "Bici";
    de.getBoundingClientRect = () => ({ left: 0, top: 0, width: 50, height: 20, right: 50, bottom: 20, x: 0, y: 0, toJSON: () => ({}) });
    document.body.append(de);
    const el = document.createElement("div");
    m.latir(el, 1);
    m.fantasma(de, [{ opacity: 1 }, { opacity: 0 }], { dura: 140, curva: "linear" });
    const capa = document.querySelector(".mov-fantasmas");
    expect(capa?.childElementCount).toBe(1);
    window.dispatchEvent(new Event("resize"));
    expect(capa?.childElementCount).toBe(1);
    expect(pedidos[0]?.anim.terminada).toBe(false);
    Object.defineProperty(window, "innerWidth", { configurable: true, value: innerWidth + 100 });
    window.dispatchEvent(new Event("resize"));
    expect(capa?.childElementCount).toBe(0);
    expect(pedidos[0]?.anim.terminada).toBe(false);
  });

  it("un fantasma no trae botones, enlaces ni ids, no toma toques y se borra al segundo", () => {
    vi.useFakeTimers();
    conAnimate();
    m.iniciarMovimiento();
    const de = document.createElement("div");
    de.id = "premio-3";
    de.innerHTML = '<button id="b">Sacar</button><a href="/">x</a><span>Bici</span>';
    de.getBoundingClientRect = () => ({ left: 4, top: 8, width: 120, height: 40, right: 124, bottom: 48, x: 4, y: 8, toJSON: () => ({}) });
    document.body.append(de);
    const clonar = vi.spyOn(Node.prototype, "cloneNode");
    const f = m.fantasma(de, [{ opacity: 1 }, { opacity: 0 }], { dura: 140, curva: "linear" });
    expect(clonar).not.toHaveBeenCalledWith(true);
    clonar.mockRestore();
    expect(f).not.toBeNull();
    expect(f?.querySelector("button, a, [id]")).toBeNull();
    expect(f?.id).toBe("");
    expect(f?.getAttribute("aria-hidden")).toBe("true");
    expect(f?.style.pointerEvents).toBe("none");
    expect(f?.isConnected).toBe(true);
    vi.advanceTimersByTime(1000);
    expect(f?.isConnected).toBe(false);
  });
});

describe("viajar", () => {
  const caja = (x: number, y: number, w = 200, h = 36) => ({ x, y, w, h });
  it("hasta 1,5 renglones viaja; más lejos, a otra columna o más de media pantalla, se marca; tamaño 0 no viaja", () => {
    expect(m.decidirViaje(caja(0, 0), caja(0, 36))).toBe("viaja");
    expect(m.decidirViaje(caja(0, 0), caja(0, 54))).toBe("viaja");
    expect(m.decidirViaje(caja(0, 0), caja(0, 55))).toBe("marca");
    expect(m.decidirViaje(caja(0, 0), caja(220, 0))).toBe("marca");
    expect(m.decidirViaje(caja(0, 0), caja(0, 30), { tope: 1000, pantalla: 40 })).toBe("marca");
    expect(m.decidirViaje(caja(0, 0, 0, 0), caja(0, 10))).toBe("nada");
    expect(m.decidirViaje(undefined, caja(0, 10))).toBe("nada");
    expect(m.decidirViaje(caja(0, 10), caja(0, 10))).toBe("nada");
  });
});

describe("escribir", () => {
  it("la tapa va solo en los diez primeros, cada uno 16 ms después del anterior, y la segunda vez todos juntos", () => {
    m.iniciarMovimiento();
    const renglones = Array.from({ length: 14 }, () => document.createElement("li"));
    m.escribir(renglones, "pegar");
    expect(renglones.filter((r) => r.classList.contains("mov-escribe"))).toHaveLength(10);
    expect(renglones[3]?.style.getPropertyValue("--i")).toBe("3");
    expect(renglones[11]?.classList.contains("mov-escribe")).toBe(false);
    const otra = Array.from({ length: 3 }, () => document.createElement("li"));
    m.escribir(otra, "pegar");
    expect(otra.map((r) => r.style.getPropertyValue("--i"))).toEqual(["0", "0", "0"]);
  });

  it("al terminar la tapa el renglón deja la clase: si después cambia de lugar, no se vuelve a escribir", () => {
    m.iniciarMovimiento();
    const li = document.createElement("li");
    document.body.append(li);
    m.escribir([li]);
    expect(li.classList.contains("mov-escribe")).toBe(true);
    li.dispatchEvent(new Event("animationend"));
    expect(li.classList.contains("mov-escribe")).toBe(false);
  });

  it("si la tapa se corta (la hoja se escondió a mitad), el renglón también deja la clase: al volver no se escribe otra vez", () => {
    m.iniciarMovimiento();
    const li = document.createElement("li");
    document.body.append(li);
    m.escribir([li]);
    li.dispatchEvent(new Event("animationcancel"));
    expect(li.classList.contains("mov-escribe")).toBe(false);
    // Una tapa nueva vuelve a poner la clase, y la saca al terminar.
    m.escribir([li]);
    expect(li.classList.contains("mov-escribe")).toBe(true);
    li.dispatchEvent(new Event("animationend"));
    expect(li.classList.contains("mov-escribe")).toBe(false);
  });

  it("con movimiento reducido no hay tapa: los nuevos llevan la marca", () => {
    conAnimate();
    conMedios({ "(prefers-reduced-motion: reduce)": true });
    m.iniciarMovimiento();
    const renglones = Array.from({ length: 3 }, () => document.createElement("li"));
    m.escribir(renglones, "pegar");
    expect(renglones.some((r) => r.classList.contains("mov-escribe"))).toBe(false);
    expect(pedidos.map((p) => p.anim.id)).toEqual(["luz:marca", "luz:marca", "luz:marca"]);
  });
});

describe("el estilo", () => {
  it("todo lo que se mueve cuelga de la bandera, y movimiento.css lo baja la herramienta, no styles.css", () => {
    const reglas = css.replace(/\/\*[\s\S]*?\*\//g, "").split("}").map((r) => r.split("{")[0]?.trim() ?? "").filter((s) => s && !s.startsWith("@") && !s.startsWith(":root") && !/^(from|to|\d+%)$/.test(s));
    for (const selector of reglas) {
      if (selector.startsWith("@keyframes")) continue;
      expect(selector, selector).toMatch(/body\[data-ficha="momentos"\]|^(from|to)$/);
    }
    expect(readFileSync(join(process.cwd(), "src/herramienta-estilos.ts"), "utf8")).toContain('import "./movimiento.css"');
    expect(readFileSync(join(process.cwd(), "src/styles.css"), "utf8")).not.toContain("--mov-hundir");
  });

  it("main.ts arranca el movimiento solo con la bandera: sin ella la página no suma escuchas", () => {
    const main = readFileSync(join(process.cwd(), "src/main.ts"), "utf8");
    // La pantalla del mundo (#773) se arma encima de la mesa por momentos: con su bandera el movimiento también va.
    expect(main).toContain("const conMundo = aplicarMundo();\nif (aplicarFichaMomentos() || conMundo) iniciarMovimiento();");
    expect(main.match(/iniciarMovimiento\(\)/g)).toHaveLength(1);
  });
});
