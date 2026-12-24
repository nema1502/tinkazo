// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { T, setLang } from "../i18n";
import { ESTANTES, nombreDe } from "../premios-vivos/catalogo";
import type { Dibujo } from "../premios-vivos/dibujos";
import { ordenDeMuestra, premiosDistintos } from "./orden-de-premios";
import { MAX_META, armarMeta, lugaresDeMeta } from "./premios";

/**
 * Diez premios de una vez: con un rótulo por lugar no entran en los 160 bytes del sello, y va la lista corta. Nadie tiene que contar
 * letras. Lo que entraba con rótulos se sella idéntico, y lo sellado antes se lee idéntico.
 */

const pesa = (s: string): number => new TextEncoder().encode(s).length;
const leidos = (meta: string): string[] => (lugaresDeMeta(meta) ?? []).map((l) => l.premio);
const OCHO = ["Polera", "Stickers", "Taza", "Termo", "Gorra", "Buzo", "Bolsa de tela", "Libreta"];
const A_MANO = ["Canasta navideña", "Cena para dos", "Vale de 50 Bs", "Mochila negra", "Entrada doble", "Libro de cocina", "Taza grande", "Termo rosado", "Kit de stickers", "Torta casera"];

describe("diez premios de una vez", () => {
  it("los ocho del catálogo que frenaban entran todos, con su nombre entero", () => {
    const meta = armarMeta(OCHO, "es");
    expect(meta).toBe("8 premios: Polera, Stickers, Taza, Termo, Gorra, Buzo, Bolsa de tela, Libreta");
    expect(leidos(meta)).toEqual(OCHO);
  });

  it("diez del catálogo, cualquiera de sus estantes, entran con su nombre entero en los dos idiomas", () => {
    for (const lang of ["es", "en"] as const) {
      const todos = ESTANTES.flatMap((e) => Object.keys(e.cosas) as Dibujo[]).map((d) => nombreDe(d, lang)).filter((n) => !n.includes(","));
      expect(todos.length).toBeGreaterThan(20);
      for (let i = 0; i + 10 <= todos.length; i++) {
        const diez = todos.slice(i, i + 10), meta = armarMeta(diez, lang);
        expect(pesa(meta), meta).toBeLessThanOrEqual(MAX_META);
        expect(leidos(meta), meta).toHaveLength(10);
        // Un estante entero de nombres largos se puede acortar. Lo de siempre entra entero.
        if (diez.join("").length <= 125) expect(leidos(meta)).toEqual(diez);
      }
    }
  });

  it("diez escritos a mano, de largo normal, entran todos y ninguno pierde más que el final", () => {
    const meta = armarMeta(A_MANO, "es");
    expect(pesa(meta)).toBeLessThanOrEqual(MAX_META);
    expect(leidos(meta)).toHaveLength(10);
    leidos(meta).forEach((corto, i) => expect(A_MANO[i]?.startsWith(corto), corto).toBe(true));
    expect(Math.min(...leidos(meta).map((p) => p.length))).toBeGreaterThan(10);
  });

  it("si con rótulos entra, el texto es el de siempre", () => {
    expect(armarMeta(["Bici", "Termo"], "es")).toBe("1.er premio: Bici, 2.º premio: Termo");
    expect(armarMeta(["Bici", "Termo", "Libro"], "en")).toBe("1st prize: Bici, 2nd prize: Termo, 3rd prize: Libro");
    const siete = armarMeta(OCHO.slice(0, 7), "es");
    expect(siete).toBe(OCHO.slice(0, 7).map((p, i) => `${T.es.prizeLugar(i + 1)}: ${p}`).join(", "));
    expect(leidos(siete)).toEqual(OCHO.slice(0, 7));
  });

  it("lo que cambia es solo lo que antes no entraba: justo en 160 bytes van los rótulos, y con uno más la lista", () => {
    const justo = (largo: number): string => armarMeta(["x".repeat(60), "y".repeat(largo)], "es");
    expect(pesa(justo(72))).toBe(MAX_META);
    expect(justo(72)).toMatch(/^1\.er premio: /);
    expect(justo(73)).toMatch(/^2 premios: /);
  });
});

describe("los iguales y los vacíos", () => {
  it("los que se repiten van una vez, con cuántos son, y cada lugar conserva el suyo", () => {
    const premios = ["Bici", ...Array.from({ length: 12 }, () => "Termo"), "Gorra", "Gorra"], meta = armarMeta(premios, "es");
    expect(meta).toBe("15 premios: Bici, Termo x12, Gorra x2");
    expect(leidos(meta)).toEqual(premios);
  });

  it("doscientos noventa y nueve termos y una bici también entran", () => {
    const premios = ["Bici", ...Array.from({ length: 299 }, () => "Termo")], meta = armarMeta(premios, "es");
    expect(meta).toBe("300 premios: Bici, Termo x299");
    expect(leidos(meta)).toEqual(premios);
  });

  it("un nombre que termina en x2 no se lee como dos lugares", () => {
    const premios = ["Pizza x2", ...OCHO];
    expect(armarMeta(premios, "es")).toContain("Pizza x2 x1");
    expect(leidos(armarMeta(premios, "es"))).toEqual(premios);
  });

  it("un lugar sin premio escrito queda sin premio, y los demás en su lugar", () => {
    const meta = armarMeta([...OCHO, "", "Llavero"], "es");
    expect(lugaresDeMeta(meta)?.map((l) => l.lugar)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 10]);
    expect(lugaresDeMeta(meta)?.at(-1)).toEqual({ lugar: 10, premio: "Llavero" });
  });

  it("la coma de un nombre no parte el premio en dos", () => {
    const meta = armarMeta([...OCHO, "Taza, blanca", "12,50 dólares"], "es");
    expect(leidos(meta).slice(8)).toEqual(["Taza blanca", "12.50 dólares"]);
    expect(leidos(armarMeta([...OCHO, "1,000 USDC"], "en")).at(-1)).toBe("1000 USDC");
  });
});

describe("nombres larguísimos", () => {
  const LARGOS = Array.from({ length: 10 }, (_, i) => `Un fin de semana para dos personas en la ciudad número ${i + 1}`);

  it("se acortan solos, entran todos y ninguno queda igual a otro", () => {
    for (const lang of ["es", "en"] as const) {
      const meta = armarMeta(LARGOS, lang), cortos = leidos(meta);
      expect(pesa(meta)).toBeLessThanOrEqual(MAX_META);
      expect(cortos).toHaveLength(10);
      expect(new Set(cortos.map((p) => p.toLowerCase())).size).toBe(10);
      // Distintos en lo escrito y distintos en lo sellado: la sala y la verificación los cuentan en el mismo orden.
      expect(premiosDistintos(meta)).toBe(true);
      expect(ordenDeMuestra(10, meta)[0]).toBe(9);
    }
  });

  it("los cortos no pagan por el largo: solo se acorta el que se pasa", () => {
    const meta = armarMeta([...OCHO, "Un fin de semana para dos personas en un hotel frente al salar"], "es");
    expect(leidos(meta).slice(0, 8)).toEqual(OCHO);
    expect(leidos(meta).at(-1)).toMatch(/^Un fin de semana para dos personas/);
  });

  it("con tildes y con emojis se mide en bytes, como el contrato, y no se parte una letra", () => {
    for (const p of ["Auriculares inalámbricos con micrófono", "ñandú ".repeat(9), "🎁".repeat(60)]) {
      const meta = armarMeta([p, "Bici", `${p} dos`, p], "es");
      expect(pesa(meta)).toBeLessThanOrEqual(MAX_META);
      expect(meta).not.toContain("\uFFFD");
      expect(leidos(meta)).toHaveLength(4);
    }
  });

  it("con decenas de premios distintos igual se sella: a los últimos lugares les falta el nombre y no se les inventa uno", () => {
    const setenta = Array.from({ length: 70 }, (_, i) => `Premio sorpresa ${i + 1}`), meta = armarMeta(setenta, "es"), l = lugaresDeMeta(meta) ?? [];
    expect(pesa(meta)).toBeLessThanOrEqual(MAX_META);
    expect(meta.startsWith("70 premios: ")).toBe(true);
    expect(l.length).toBeGreaterThan(10);
    expect(l.every((x, i) => x.lugar === i + 1)).toBe(true);
  });

  it("todo lo que se arma pesa 160 bytes como mucho y se lee de vuelta con los mismos lugares", () => {
    let semilla = 7;
    const azar = (n: number): number => (semilla = (semilla * 48271) % 2147483647) % n;
    const letras = [..."abcdeñáé ,x2-🎁"];
    for (let k = 0; k < 400; k++) {
      const premios = Array.from({ length: 2 + azar(20) }, () => `P${Array.from({ length: azar(50) }, () => letras[azar(letras.length)]).join("")}z`);
      const meta = armarMeta(premios, azar(2) ? "es" : "en");
      expect(pesa(meta), meta).toBeLessThanOrEqual(MAX_META);
      expect(lugaresDeMeta(meta)?.map((l) => l.lugar), JSON.stringify([premios, meta])).toEqual(premios.map((_, i) => i + 1));
    }
  });
});

describe("lo sellado antes se lee igual que siempre", () => {
  it("un premio escrito parecido a la lista corta, que con rótulos entraba, sigue siendo un solo premio", () => {
    for (const viejo of ["3 premios: Taza, Polera, Termo", "2 prizes: Mug, Bike", "10 premios sorpresa", "5 premios: a elegir", "8 premios: Polera, Taza", "12 premios: "]) {
      expect(lugaresDeMeta(viejo), viejo).toBeNull();
    }
  });

  it("si no suma los lugares que anuncia, no es la lista", () => {
    expect(lugaresDeMeta(armarMeta(OCHO, "es").replace("8 premios", "9 premios"))).toBeNull();
    expect(lugaresDeMeta(`${armarMeta(OCHO, "es")}, Gorra x999`)).toBeNull();
  });
});

describe("en la pantalla se ve el nombre entero", () => {
  const LARGOS = Array.from({ length: 4 }, (_, i) => `Un fin de semana para dos personas en la ciudad ${"ABCD"[i]}`);
  const campos = async (valores: readonly string[]): Promise<typeof import("./premios")> => {
    vi.resetModules();
    document.body.innerHTML =
      `<input id="nw" type="number" value="${valores.length}" /><div id="premio-campo"><input id="prize" /><div id="prize-chips"></div></div><div id="prize-lugares"></div>`;
    (document.getElementById("prize") as HTMLInputElement).value = valores[0] ?? "";
    (document.getElementById("prize-lugares") as HTMLElement).replaceChildren(
      ...valores.slice(1).map((v) => Object.assign(document.createElement("input"), { value: v })).map((e, i) => (e.dataset.lugar = String(i + 2), e)),
    );
    return import("./premios");
  };

  beforeEach(() => {
    localStorage.clear();
    setLang("es");
  });

  it("lo que se sella va corto, y quien organiza lo lee entero, también después de recargar", async () => {
    const m = await campos(LARGOS), meta = m.premioActual();
    expect(pesa(meta)).toBeLessThanOrEqual(MAX_META);
    expect(m.lugaresDeMeta(meta)?.map((l) => l.premio)).toEqual(LARGOS);
    m.recordarPremio(meta);
    // Otra página abierta en el mismo aparato.
    const otra = await campos([""]);
    expect(otra.lugaresDeMeta(meta)?.map((l) => l.premio)).toEqual(LARGOS);
    // En otro aparato, y en la verificación, se lee lo sellado.
    localStorage.clear();
    const lejos = await campos([""]);
    expect(lejos.lugaresDeMeta(meta)?.map((l) => l.premio)).not.toEqual(LARGOS);
    expect(lejos.lugaresDeMeta(meta)).toHaveLength(4);
  });

  it("mientras se escribe no se junta un texto por letra", async () => {
    const m = await campos(LARGOS), { enteros } = await import("./lugares-de-meta");
    for (const letra of "abcdef") {
      (document.getElementById("prize") as HTMLInputElement).value += letra;
      m.premioActual();
    }
    expect(enteros.size).toBe(1);
  });

  it("con datos rotos en el aparato se ve lo sellado y nada se rompe", async () => {
    localStorage.setItem("tinkazo.premios-enteros", '[["x",3],7,["y",["a"]]]');
    const m = await campos(["Bici", "Termo"]);
    expect(m.premioActual()).toBe("1.er premio: Bici, 2.º premio: Termo");
    expect(m.lugaresDeMeta("x")).toBeNull();
  });
});
