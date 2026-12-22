// @vitest-environment node
import { describe, expect, it } from "vitest";
import { BORDE, DIBUJOS, PALETA, REVERSO, type Dibujo } from "./dibujos";
import { LADO, renglones, trazos, type Pintable, type Tramo } from "./grilla";

const TODOS: readonly Pintable[] = [...(Object.keys(DIBUJOS) as Dibujo[]), "reverso"];

/** Dónde está una letra, en columna y fila. */
const donde = (filas: readonly string[], letra: string): string[] => filas.flatMap((f, y) => [...f].flatMap((c, x) => (c === letra ? [`${x},${y}`] : [])));

/** Los cuadritos de una capa, uno por uno, con su letra. */
function sueltos(capa: readonly Tramo[]): Map<string, string> {
  const salida = new Map<string, string>();
  for (const [x, y, ancho, letra] of capa) {
    for (let i = 0; i < ancho; i++) {
      expect(salida.has(`${x + i},${y}`), `${x + i},${y} se pinta dos veces`).toBe(false);
      salida.set(`${x + i},${y}`, letra);
    }
  }
  return salida;
}

/** Contraste de dos colores, como lo pide WCAG. */
function contraste(a: string, b: string): number {
  const luz = (hex: string): number => {
    const [r = 0, g = 0, az = 0] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * az;
  };
  const [clara = 0, oscura = 0] = [luz(a), luz(b)].sort((x, y) => y - x);
  return (clara + 0.05) / (oscura + 0.05);
}

describe("los dibujos de los premios", () => {
  it("son cincuenta y dos, más la otra cara de la moneda", () => {
    expect(TODOS).toHaveLength(53);
  });

  it.each(TODOS)("%s mide 16 por 16, con letras de la paleta y dos ojos", (cual) => {
    // Se lee el texto tal como está escrito, sin lo que arregla `renglones`.
    const crudo = (cual === "reverso" ? REVERSO : DIBUJOS[cual]).replace(/^\n/, "").split("\n"), filas = renglones(cual);
    expect(filas).toEqual(crudo);
    expect(filas).toHaveLength(LADO);
    for (const [y, fila] of filas.entries()) {
      expect(fila, `renglón ${y}`).toHaveLength(LADO);
      for (const c of fila) expect(c === "." || c === "e" || c in PALETA, `«${c}» no está en la paleta`).toBe(true);
    }
    const ojos = donde(filas, "e"), arriba = ojos.slice(0, 2), abajo = ojos.slice(2);
    expect(ojos).toHaveLength(4);
    expect(abajo).toEqual(arriba.map((p) => { const [x, y] = p.split(","); return `${x},${Number(y) + 1}`; }));
    // Los dos a la misma altura, y ninguno pegado a algo oscuro que se lo coma.
    expect(new Set(arriba.map((p) => p.split(",")[1])).size).toBe(1);
    for (const p of [...arriba, ...abajo]) {
      const [x = 0, y = 0] = p.split(",").map(Number);
      for (const vecino of [filas[y]?.[x - 1], filas[y]?.[x + 1]]) expect(vecino, `el ojo de ${p}`).not.toMatch(/[.ke]/);
    }
  });

  it("no hay dos iguales", () => {
    expect(new Set(TODOS.map((d) => renglones(d).join("\n"))).size).toBe(TODOS.length);
  });

  /** Los renglones que pintan algo, y dónde empieza y termina cada uno. */
  const lados = (cual: Dibujo): { desde: number; hasta: number }[] => renglones(cual).filter((f) => /[^.]/.test(f)).map((f) => ({ desde: f.search(/[^.]/), hasta: f.replace(/\.+$/, "").length }));

  it("el efectivo son tres billetes en escalera, y los ojos del de adelante miran desde el verde, lejos del signo", () => {
    expect([...new Set(lados("efectivo").map((l) => l.desde))]).toEqual([4, 2, 0]);
    const filas = renglones("efectivo");
    for (const p of donde(filas, "e")) {
      const [x = 0, y = 0] = p.split(",").map(Number);
      for (const dy of [-1, 0, 1]) for (const dx of [-1, 0, 1]) expect(filas[y + dy]?.[x + dx], `al lado del ojo de ${p}`).toMatch(/[ge]/);
    }
    // Lo claro es solo el signo, y está en el medio del billete.
    const signo = donde(filas, "w").map((p) => Number(p.split(",")[0]));
    expect([Math.min(...signo), Math.max(...signo)]).toEqual([5, 8]);
    expect(filas.join("")).not.toMatch(/[ls]/);
  });

  it("el vale es un cupón acostado con los costados troquelados, y no la caja sorpresa", () => {
    const vale = lados("vale"), costado = vale.slice(1, -1);
    expect(vale.length).toBeLessThan(12);
    expect(lados("sorpresa")).toHaveLength(16);
    for (const lado of ["desde", "hasta"] as const) expect(costado.filter((l, i) => i > 0 && l[lado] !== costado[i - 1]?.[lado])).toHaveLength(6);
  });

  it("los stickers son una hoja con la esquina de abajo despegada, y no una estrella suelta", () => {
    const hoja = lados("stickers");
    expect(hoja.slice(-4).map((l) => l.hasta)).toEqual([15, 14, 13, 12]);
    expect(hoja.slice(1, 11).every((l) => l.desde === 0 && l.hasta === LADO)).toBe(true);
  });

  it("ninguno usa amarillo, que es de quien ganó", () => {
    for (const [letra, color] of Object.entries(PALETA)) {
      const [r = 0, g = 0, b = 0] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
      expect(r > 220 && g > 170 && b < 130, `${letra} ${color}`).toBe(false);
    }
  });

  it.each(TODOS)("%s se pinta entero, y al parpadear solo cambia la mitad de arriba de cada ojo", (cual) => {
    const filas = renglones(cual), t = trazos(cual), abiertos = sueltos(t.dibujo), parpados = sueltos(t.parpados);
    for (let y = 0; y < LADO; y++) {
      for (let x = 0; x < LADO; x++) {
        const c = filas[y]?.[x] ?? ".";
        expect(abiertos.get(`${x},${y}`), `${x},${y}`).toBe(c === "." ? undefined : c === "e" ? "k" : c);
      }
    }
    expect([...parpados.keys()].sort()).toEqual(donde(filas, "e").slice(0, 2).sort());
    expect([...parpados.values()]).not.toContain("k");
  });
});

describe("el borde", () => {
  /** Los fondos donde se van a ver: la página, la tarjeta y el tono de los botones, de noche y de día (docs/marca.md). */
  const FONDOS = { noche: ["#171126", "#221a33", "#322843"], dia: ["#fff6e9", "#ffffff", "#f4ead9"] };

  it.each(Object.entries(FONDOS))("se distingue en los fondos de %s", (_cuando, fondos) => {
    for (const fondo of fondos) expect(contraste(BORDE, fondo), fondo).toBeGreaterThanOrEqual(3);
  });

  it.each(TODOS)("rodea a %s sin cortes, por afuera y sin pisarlo", (cual) => {
    const filas = renglones(cual), lleno = (x: number, y: number): boolean => (filas[y]?.[x] ?? ".") !== ".";
    const medios = new Set(trazos(cual).borde.flatMap(([mx, my, ancho]) => Array.from({ length: ancho }, (_, i) => `${mx + i},${my}`)));
    // Lo que se alcanza desde la esquina sin cruzar el dibujo es el afuera.
    const afuera = new Set<string>(), faltan = [[-1, -1]];
    for (let p = faltan.pop(); p; p = faltan.pop()) {
      const [x = 0, y = 0] = p;
      if (x < -1 || y < -1 || x > LADO || y > LADO || lleno(x, y) || afuera.has(`${x},${y}`)) continue;
      afuera.add(`${x},${y}`);
      faltan.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
    }
    for (const m of medios) {
      const [mx = 0, my = 0] = m.split(",").map(Number);
      expect(afuera.has(`${Math.floor(mx / 2) - 1},${Math.floor(my / 2) - 1}`), `medio cuadrito ${m}`).toBe(true);
    }
    for (let y = 0; y < LADO; y++) {
      for (let x = 0; x < LADO; x++) {
        if (!lleno(x, y)) continue;
        // En medios cuadritos, este empieza en 2x + 2 y 2y + 2.
        const cx = 2 * x + 2, cy = 2 * y + 2;
        for (const [dx, dy, lados] of [[-1, 0, [[cx - 1, cy], [cx - 1, cy + 1]]], [1, 0, [[cx + 2, cy], [cx + 2, cy + 1]]], [0, -1, [[cx, cy - 1], [cx + 1, cy - 1]]], [0, 1, [[cx, cy + 2], [cx + 1, cy + 2]]]] as const) {
          if (afuera.has(`${x + dx},${y + dy}`)) for (const [mx, my] of lados) expect(medios.has(`${mx},${my}`), `al lado de ${x},${y}`).toBe(true);
        }
      }
    }
  });
});
