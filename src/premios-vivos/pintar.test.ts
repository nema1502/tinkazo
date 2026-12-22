// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { BORDE, DIBUJOS, PALETA, type Dibujo } from "./dibujos";
import { LADO, renglones, trazos, type Pintable } from "./grilla";
import { pintarPremio } from "./lienzo";
import { dibujoSvg, premioSvg } from "./svg";

const PREMIOS = Object.keys(DIBUJOS) as Dibujo[];

/** Un lienzo de mentira que recuerda el color de cada píxel. */
function lienzo(): { c: { fillStyle: string; fillRect: (x: number, y: number, w: number, h: number) => void }; pixeles: Map<string, string> } {
  const pixeles = new Map<string, string>();
  const c = {
    fillStyle: "",
    fillRect(x: number, y: number, w: number, h: number) {
      for (const v of [x, y, w, h]) expect(Number.isInteger(v), `${v} no es un píxel entero`).toBe(true);
      expect(w > 0 && h > 0).toBe(true);
      for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) pixeles.set(`${i},${j}`, c.fillStyle);
    },
  };
  return { c, pixeles };
}

describe("el premio en la página", () => {
  it.each(PREMIOS)("%s es un SVG bien escrito, con sus ojos abiertos y sus párpados escondidos", (cual) => {
    const doc = new DOMParser().parseFromString(dibujoSvg(cual), "image/svg+xml"), svg = doc.documentElement;
    expect(doc.querySelector("parsererror")).toBeNull();
    expect(svg.getAttribute("viewBox")).toBe("0 0 16 16");
    expect(svg.getAttribute("shape-rendering")).toBe("crispEdges");
    expect(svg.getAttribute("aria-hidden")).toBe("true");
    // Quieto se ve completo: los párpados solo aparecen con la hoja de estilos.
    expect(svg.querySelectorAll("g.pv-parpados")).toHaveLength(1);
    expect(svg.querySelector("g.pv-parpados")?.getAttribute("opacity")).toBe("0");
    expect(svg.querySelectorAll("text, script, image, use, foreignObject")).toHaveLength(0);
  });

  it("solo el USDC es una moneda de dos caras, con tres estrellas alrededor", () => {
    const caja = new DOMParser().parseFromString(premioSvg("usdc"), "text/html").body;
    expect(caja.children).toHaveLength(1);
    const moneda = caja.firstElementChild;
    expect(moneda?.className).toBe("pv pv-moneda");
    expect(moneda?.getAttribute("aria-hidden")).toBe("true");
    expect([...(moneda?.children ?? [])].map((h) => h.getAttribute("class"))).toEqual(["pv-frente", "pv-reverso", "pv-estrella", "pv-estrella", "pv-estrella"]);
    for (const cual of PREMIOS) if (cual !== "usdc") expect(premioSvg(cual)).toBe(dibujoSvg(cual));
  });
});

describe("el premio en un lienzo", () => {
  /** Lo que tiene que haber en cada píxel de cada cuadrito, leído del texto del dibujo. */
  function comprobar(cual: Pintable, lado: number, ojos: "abiertos" | "cerrados"): void {
    const { c, pixeles } = lienzo(), celda = pintarPremio(c, cual, 7, 3, lado, ojos), filas = renglones(cual);
    expect(celda).toBeGreaterThan(0);
    const x0 = Math.round(7 + (lado - LADO * celda) / 2), y0 = Math.round(3 + (lado - LADO * celda) / 2);
    const parpado = new Map(trazos(cual).parpados.map(([x, y, , letra]) => [`${x},${y}`, letra]));
    for (let y = 0; y < LADO; y++) {
      for (let x = 0; x < LADO; x++) {
        const letra = filas[y]?.[x] ?? ".", va = letra === "." ? undefined : letra !== "e" ? letra : (ojos === "cerrados" && parpado.get(`${x},${y}`)) || "k";
        for (const [i, j] of [[0, 0], [celda - 1, celda - 1]] as const) {
          const color = pixeles.get(`${x0 + x * celda + i},${y0 + y * celda + j}`);
          if (va === undefined) expect([undefined, BORDE]).toContain(color);
          else expect(color, `${cual} ${x},${y}`).toBe(PALETA[va as keyof typeof PALETA]);
        }
      }
    }
    for (const p of pixeles.keys()) {
      const [x = 0, y = 0] = p.split(",").map(Number);
      expect(x >= 7 && x < 7 + lado && y >= 3 && y < 3 + lado, `${p} se sale del cuadrado de ${lado}`).toBe(true);
    }
    expect([...pixeles.values()]).toContain(BORDE);
  }

  it.each([...PREMIOS, "reverso"] as const)("%s sale igual que su dibujo a 58 píxeles, con los ojos abiertos y cerrados", (cual) => {
    comprobar(cual, 58, "abiertos");
    comprobar(cual, 58, "cerrados");
  });

  it("entra en cualquier cuadrado, y crece con él", () => {
    let antes = 0;
    for (let lado = 18; lado <= 200; lado++) {
      const { c } = lienzo(), celda = pintarPremio(c, "termo", 0, 0, lado);
      expect(celda).toBeGreaterThanOrEqual(antes);
      antes = celda;
    }
    expect(antes).toBe(11);
    for (const lado of [18, 19, 35, 36, 44, 53, 72, 200]) comprobar("pelota", lado, "abiertos");
  });

  it("en un cuadrado donde no entra no pinta nada", () => {
    for (const lado of [0, 10, 17]) {
      const { c, pixeles } = lienzo();
      expect(pintarPremio(c, "termo", 0, 0, lado)).toBe(0);
      expect(pixeles.size).toBe(0);
    }
  });
});
