// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";
import { T } from "./i18n";

/**
 * Para quién (#264): cada una de las cuatro tarjetas lleva un dibujo en SVG en línea dentro de su cuadro de color
 * (`.cards3 .ico`), con el mismo trazo que los íconos de los modos de Sortear y escondido para los lectores de pantalla:
 * el título de la tarjeta ya dice lo que es. Los colores salen de variables, para que se vea bien en los dos temas.
 */
const html = readFileSync("index.html", "utf8");
const css = readFileSync("src/styles.css", "utf8");

const cuerpo = (): string => html.slice(html.indexOf("<body>") + 6, html.indexOf("</body>"));
const tarjetas = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>("#para-quien .cards3 > article")];

/**
 * El aire entre las piezas de un dibujo. El cuadro mide 24 unidades y se ve a 28 px, así que una unidad es 1,17 px y el
 * trazo de 2 unidades ocupa 2,3 px. Dos piezas más juntas que 2,5 unidades (3 px) se funden en una mancha, y más con el
 * cuadro girado -3 grados. Una pieza son los trazos que se tocan: la pata de la pizarra sale de su borde y la manija del
 * maletín, de su tapa. Las juntas y las puntas son redondas, así que la tinta de un trazo es todo lo que queda a medio
 * grosor de su línea, y el aire entre dos piezas es la distancia entre sus líneas menos un grosor entero.
 */
const AIRE_MINIMO = 2.5;
/** Cada cuánto se toma un punto de una línea, en unidades del cuadro. */
const PASO = 0.1;
/** Dos trazos a menos de esto se tocan, y son la misma pieza. */
const TOCA = 0.15;

type Punto = readonly [number, number];
interface Trazo {
  nombre: string;
  puntos: Punto[];
  /** Medio grosor de la tinta alrededor de la línea: 0 si el trazo no se pinta. */
  medio: number;
}

const recta = (a: Punto, b: Punto): Punto[] => {
  const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / PASO));
  return Array.from({ length: n + 1 }, (_, i): Punto => [a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n]);
};

/** Una curva de Bézier, cuadrática o cúbica, por sus puntos de control. */
const bezier = (control: Punto[]): Punto[] => {
  let largo = 0;
  for (let i = 1; i < control.length; i++) {
    const [a, b] = [control[i - 1]!, control[i]!];
    largo += Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  const n = Math.max(1, Math.ceil(largo / PASO));
  return Array.from({ length: n + 1 }, (_, k): Punto => {
    const t = k / n;
    let p = control;
    while (p.length > 1) p = p.slice(1).map((q, i): Punto => [p[i]![0] + (q[0] - p[i]![0]) * t, p[i]![1] + (q[1] - p[i]![1]) * t]);
    return p[0]!;
  });
};

/** Un arco de elipse escrito como en SVG, de `a` a `b`, pasado a centro y ángulos (SVG 1.1, apéndice F.6.5). */
const arco = (a: Punto, b: Punto, rx0: number, ry0: number, giro: number, grande: boolean, horario: boolean): Punto[] => {
  if (rx0 === 0 || ry0 === 0) return recta(a, b);
  const fi = (giro * Math.PI) / 180;
  const [cos, sin] = [Math.cos(fi), Math.sin(fi)];
  const [dx, dy] = [(a[0] - b[0]) / 2, (a[1] - b[1]) / 2];
  const [x1, y1] = [cos * dx + sin * dy, -sin * dx + cos * dy];
  let [rx, ry] = [Math.abs(rx0), Math.abs(ry0)];
  const lambda = (x1 * x1) / (rx * rx) + (y1 * y1) / (ry * ry);
  if (lambda > 1) [rx, ry] = [rx * Math.sqrt(lambda), ry * Math.sqrt(lambda)];
  const cuenta = (rx * rx * ry * ry - rx * rx * y1 * y1 - ry * ry * x1 * x1) / (rx * rx * y1 * y1 + ry * ry * x1 * x1);
  const k = (grande === horario ? -1 : 1) * Math.sqrt(Math.max(0, cuenta));
  const [cxp, cyp] = [(k * rx * y1) / ry, (-k * ry * x1) / rx];
  const [cx, cy] = [cos * cxp - sin * cyp + (a[0] + b[0]) / 2, sin * cxp + cos * cyp + (a[1] + b[1]) / 2];
  const t1 = Math.atan2((y1 - cyp) / ry, (x1 - cxp) / rx);
  let dt = Math.atan2((-y1 - cyp) / ry, (-x1 - cxp) / rx) - t1;
  if (horario && dt < 0) dt += 2 * Math.PI;
  if (!horario && dt > 0) dt -= 2 * Math.PI;
  const n = Math.max(1, Math.ceil((Math.abs(dt) * Math.max(rx, ry)) / PASO));
  const puntos = Array.from({ length: n + 1 }, (_, i): Punto => {
    const t = t1 + (dt * i) / n;
    return [cx + rx * Math.cos(t) * cos - ry * Math.sin(t) * sin, cy + rx * Math.cos(t) * sin + ry * Math.sin(t) * cos];
  });
  puntos[n] = b;
  return puntos;
};

/** Los tramos sueltos de un `d` de SVG, cada uno como una lista de puntos. Un comando que no conoce hace fallar la prueba. */
function tramos(d: string): Punto[][] {
  const fichas = d.match(/[a-z]|[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi) ?? [];
  const salida: Punto[][] = [];
  let linea: Punto[] = [];
  let p: Punto = [0, 0];
  let inicio: Punto = [0, 0];
  // El segundo punto de control de la cúbica anterior, que S refleja.
  let control: Punto | null = null;
  let comando = "";
  let i = 0;
  const numero = (): number => {
    const v = Number(fichas[i++]);
    if (!Number.isFinite(v)) throw new Error(`faltan números en "${d}"`);
    return v;
  };
  const punto = (relativo: boolean): Punto => {
    const [x, y] = [numero(), numero()];
    return relativo ? [p[0] + x, p[1] + y] : [x, y];
  };
  const seguir = (puntos: Punto[]): void => {
    linea.push(...puntos.slice(1));
    p = puntos[puntos.length - 1]!;
  };
  const cortar = (): void => {
    if (linea.length > 1) salida.push(linea);
    linea = [];
  };
  while (i < fichas.length) {
    if (/^[a-z]$/i.test(fichas[i]!)) comando = fichas[i++]!;
    const relativo = comando === comando.toLowerCase();
    let siguiente: Punto | null = null;
    switch (comando.toUpperCase()) {
      case "M":
        cortar();
        p = inicio = punto(relativo);
        linea = [p];
        // Los pares que siguen a una M son líneas.
        comando = relativo ? "l" : "L";
        break;
      case "L":
        seguir(recta(p, punto(relativo)));
        break;
      case "H": {
        const x = numero();
        seguir(recta(p, [relativo ? p[0] + x : x, p[1]]));
        break;
      }
      case "V": {
        const y = numero();
        seguir(recta(p, [p[0], relativo ? p[1] + y : y]));
        break;
      }
      case "C": {
        const [c1, c2, fin] = [punto(relativo), punto(relativo), punto(relativo)];
        seguir(bezier([p, c1, c2, fin]));
        siguiente = c2;
        break;
      }
      case "S": {
        const c1: Punto = control ? [2 * p[0] - control[0], 2 * p[1] - control[1]] : p;
        const [c2, fin] = [punto(relativo), punto(relativo)];
        seguir(bezier([p, c1, c2, fin]));
        siguiente = c2;
        break;
      }
      case "Q": {
        const [c, fin] = [punto(relativo), punto(relativo)];
        seguir(bezier([p, c, fin]));
        break;
      }
      case "A": {
        const [rx, ry, giro, grande, horario] = [numero(), numero(), numero(), numero() !== 0, numero() !== 0];
        seguir(arco(p, punto(relativo), rx, ry, giro, grande, horario));
        break;
      }
      case "Z":
        seguir(recta(p, inicio));
        cortar();
        linea = [inicio];
        break;
      default:
        throw new Error(`esta prueba no mide el comando "${comando}" de "${d}"`);
    }
    control = siguiente;
  }
  cortar();
  return salida;
}

/** Los trazos de un dibujo: un círculo, un rectángulo o cada tramo suelto de un `path`. */
function trazosDe(svg: Element): Trazo[] {
  const medio = Number(svg.getAttribute("stroke-width")) / 2;
  return [...svg.children].flatMap((el, n): Trazo[] => {
    const nombre = `${el.localName} ${n + 1}`;
    const m = el.getAttribute("stroke") === "none" ? 0 : medio;
    const v = (atributo: string): number => Number(el.getAttribute(atributo) ?? 0);
    if (el.localName === "circle") {
      const [cx, cy, r] = [v("cx"), v("cy"), v("r")];
      const k = Math.max(8, Math.ceil((2 * Math.PI * r) / PASO));
      const puntos = Array.from({ length: k + 1 }, (_, i): Punto => [cx + r * Math.cos((2 * Math.PI * i) / k), cy + r * Math.sin((2 * Math.PI * i) / k)]);
      return [{ nombre, puntos, medio: m }];
    }
    if (el.localName === "rect") {
      const [x, y, w, h] = [v("x"), v("y"), v("width"), v("height")];
      const esquinas: Punto[] = [[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]];
      return [{ nombre, puntos: esquinas.slice(1).flatMap((q, i) => recta(esquinas[i]!, q)), medio: m }];
    }
    if (el.localName === "path") return tramos(el.getAttribute("d") ?? "").map((puntos, k) => ({ nombre: `${nombre}, tramo ${k + 1}`, puntos, medio: m }));
    throw new Error(`el dibujo usa <${el.localName}>, que esta prueba no mide`);
  });
}

/** La distancia más corta entre las líneas de dos trazos. */
const distancia = (a: Trazo, b: Trazo): number => {
  let menor = Infinity;
  for (const [px, py] of a.puntos) {
    for (const [qx, qy] of b.puntos) {
      const d = (px - qx) * (px - qx) + (py - qy) * (py - qy);
      if (d < menor) menor = d;
    }
  }
  return Math.sqrt(menor);
};

/** Junta los trazos que se tocan: cada grupo es una pieza del dibujo. */
function piezas(trazos: Trazo[]): Trazo[][] {
  const grupo = trazos.map((_, i) => i);
  const raiz = (i: number): number => (grupo[i] === i ? i : (grupo[i] = raiz(grupo[i]!)));
  for (let i = 0; i < trazos.length; i++) {
    for (let j = i + 1; j < trazos.length; j++) if (distancia(trazos[i]!, trazos[j]!) <= TOCA) grupo[raiz(i)] = raiz(j);
  }
  const porRaiz = new Map<number, Trazo[]>();
  trazos.forEach((t, i) => porRaiz.set(raiz(i), [...(porRaiz.get(raiz(i)) ?? []), t]));
  return [...porRaiz.values()];
}

beforeEach(() => {
  document.body.innerHTML = cuerpo();
});

describe("los dibujos de Para quién", () => {
  it("cada una de las cuatro tarjetas trae un solo dibujo en línea, escondido para los lectores de pantalla", () => {
    const lista = tarjetas();
    expect(lista).toHaveLength(4);
    for (const t of lista) {
      const ico = t.firstElementChild;
      expect(ico?.matches("span.ico"), t.textContent ?? "").toBe(true);
      expect(ico?.getAttribute("aria-hidden")).toBe("true");
      const svgs = [...(ico?.querySelectorAll("svg") ?? [])];
      expect(svgs).toHaveLength(1);
      expect(svgs[0]?.getAttribute("focusable")).toBe("false");
    }
  });

  it("el trazo es el de los íconos de los modos de Sortear, y ninguna pieza lo cambia", () => {
    // Los íconos de la herramienta viven en src/iconos.css, en un solo lugar, todos con el mismo trazo y la misma grilla.
    const iconos = readFileSync("src/iconos.css", "utf8");
    const trazo = /\[data-ico="regalo"\][^}]*stroke-width='(\d)'/.exec(iconos)?.[1];
    expect(trazo).toBe("2");
    for (const t of tarjetas()) {
      const svg = t.querySelector(".ico svg");
      expect(svg?.getAttribute("viewBox")).toBe("0 0 24 24");
      expect(svg?.getAttribute("fill")).toBe("none");
      expect(svg?.getAttribute("stroke")).toBe("currentColor");
      expect(svg?.getAttribute("stroke-width")).toBe("2");
      expect(svg?.getAttribute("stroke-linejoin")).toBe("round");
      // El mismo grosor en los cuatro: así se ven como una familia.
      expect(svg?.querySelector("[stroke-width]"), t.querySelector("h3")?.textContent ?? "").toBeNull();
    }
  });

  it("cada dibujo se lee a 28 px: entre sus piezas queda aire y nada se sale del cuadro", () => {
    for (const t of tarjetas()) {
      const titulo = t.querySelector("h3")?.textContent ?? "";
      const svg = t.querySelector(".ico svg");
      expect(svg, titulo).not.toBeNull();
      if (!svg) continue;
      const [x0, y0, ancho, alto] = (svg.getAttribute("viewBox") ?? "").split(/\s+/).map(Number) as [number, number, number, number];
      const trazos = trazosDe(svg);
      expect(trazos.length, titulo).toBeGreaterThan(0);
      const afuera = trazos
        .filter((tr) => tr.puntos.some(([x, y]) => x - tr.medio < x0 - 0.01 || y - tr.medio < y0 - 0.01 || x + tr.medio > x0 + ancho + 0.01 || y + tr.medio > y0 + alto + 0.01))
        .map((tr) => tr.nombre);
      expect(afuera, titulo).toEqual([]);
      const grupos = piezas(trazos);
      const juntas: string[] = [];
      for (let i = 0; i < grupos.length; i++) {
        for (let j = i + 1; j < grupos.length; j++) {
          let aire = Infinity;
          let par = "";
          for (const a of grupos[i]!) {
            for (const b of grupos[j]!) {
              const d = distancia(a, b) - a.medio - b.medio;
              if (d < aire) [aire, par] = [d, `${a.nombre} y ${b.nombre}`];
            }
          }
          if (aire < AIRE_MINIMO - 1e-6) juntas.push(`${par}: ${aire.toFixed(2)} de aire`);
        }
      }
      expect(juntas, titulo).toEqual([]);
    }
  });

  it("sin imágenes externas ni colores fijos: todo sale de currentColor y de las variables del tema", () => {
    for (const t of tarjetas()) {
      const svg = t.querySelector(".ico svg");
      expect(svg).not.toBeNull();
      expect(svg?.querySelector("image, use, text, foreignObject")).toBeNull();
      expect(svg?.outerHTML).not.toMatch(/#[0-9a-f]{3,8}\b|rgb\(|href=/i);
      for (const el of svg?.querySelectorAll("[fill], [stroke]") ?? []) {
        for (const atr of ["fill", "stroke"]) {
          const v = el.getAttribute(atr);
          if (v !== null) expect(v, el.outerHTML).toMatch(/^(none|currentColor|var\(--[a-z-]+\))$/);
        }
      }
    }
    // El color del trazo sobre el cuadro de color es una variable del tema, y el dibujo cabe en el cuadro.
    const regla = /\.cards3 \.ico svg\s*\{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(regla).toMatch(/color:\s*var\(--on-accent\)/);
    expect(regla).toMatch(/width:\s*\d+px/);
    expect(regla).toMatch(/height:\s*\d+px/);
  });

  it("cada texto de las tarjetas tiene su clave en español y en inglés, y el dibujo queda fuera de los textos", () => {
    const lista = tarjetas();
    expect(lista).toHaveLength(4);
    for (const t of lista) {
      // El título y la línea de cada tarjeta se traducen.
      expect(t.querySelector("h3[data-i]"), t.innerHTML).not.toBeNull();
      expect(t.querySelector("p[data-i]"), t.innerHTML).not.toBeNull();
      for (const el of t.querySelectorAll<HTMLElement>("[data-i]")) {
        const clave = el.dataset.i ?? "";
        for (const idioma of ["es", "en"] as const) {
          const v = T[idioma][clave];
          expect(typeof v === "string" ? v.trim() : "", `${idioma}.${clave}`).not.toBe("");
        }
      }
      // Al cambiar de idioma se reemplaza todo el contenido de cada data-i: el dibujo no puede quedar adentro.
      const ico = t.querySelector(".ico");
      expect(ico?.closest("[data-i], [data-i-html]"), t.innerHTML).toBeNull();
      expect(ico?.querySelector("[data-i], [data-i-html]"), t.innerHTML).toBeNull();
    }
  });
});
