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
    expect(meta).toBe("8 premios: Polera, Stickers, Taza, Termo, Gorra, Buzo, Bolsa de tela, Libreta.");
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
    expect(meta).toBe("15 premios: Bici, Termo x12, Gorra x2.");
    expect(leidos(meta)).toEqual(premios);
  });

  it("doscientos noventa y nueve termos y una bici también entran", () => {
    const premios = ["Bici", ...Array.from({ length: 299 }, () => "Termo")], meta = armarMeta(premios, "es");
    expect(meta).toBe("300 premios: Bici, Termo x299.");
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
    expect(leidos(armarMeta([...OCHO, "Taza, blanca", "Pan, queso y 2 vasos"], "es")).slice(8)).toEqual(["Taza blanca", "Pan queso y 2 vasos"]);
  });

  it("un número con coma se sella como se escribió, en los dos idiomas: ni 12,50 se vuelve 1250 ni dos premios pegados se vuelven un número", () => {
    const premios = [...OCHO, "12,50 USD", "1,000 USDC", "Tallas 8,10", "Mesa 5", "100 Bs"];
    for (const lang of ["es", "en"] as const) {
      expect(leidos(armarMeta(premios, lang))).toEqual(premios);
      // También sin lugar para el espacio de después de cada coma.
      const justo = [...premios, "Mochila", "Llavero", "Cena de dos"], meta = armarMeta(justo, lang);
      expect(meta).toContain("Gorra,Buzo");
      expect(leidos(meta)).toEqual(justo);
    }
  });

  it("si sacar las comas deja lugar para los rótulos, van con rótulos: lo que se escribe siempre se lee de vuelta", () => {
    const premios = ["Taza, blanca, grande, con tapa, y caja", "Termo, rojo, de acero, con asa, y funda", "Gorra, azul, de lana, con visera, y bolsa"], meta = armarMeta(premios, "es");
    expect(meta).toMatch(/^1\.er premio: Taza blanca grande con tapa y caja, 2/);
    expect(leidos(meta)).toEqual(premios.map((p) => p.replaceAll(",", "")));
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

  it("si lo que cambia está al final, se saca el medio y no el monto: se sabe a quién le tocó cada uno", () => {
    const vales = [100, 50, 20, 10].map((n) => `Vale de compra en el supermercado de la esquina por ${n} Bs`), cortos = leidos(armarMeta(vales, "es"));
    expect(cortos.map((c) => /^Vale de compra.*…(\d+ Bs)$/.exec(c)?.[1])).toEqual(["100 Bs", "50 Bs", "20 Bs", "10 Bs"]);
    // Con muchos, queda lo que los distingue.
    const muchos = Array.from({ length: 14 }, (_, i) => `Entrada para la función de la tarde sector ${"ABCDEFGHIJKLMN"[i]}`), son = leidos(armarMeta(muchos, "es"));
    expect(son.map((c) => c.slice(-1)).join("")).toBe("ABCDEFGHIJKLMN");
    // Y el que no se parece a otro no pierde su monto.
    expect(leidos(armarMeta([...OCHO, "Tarjeta de regalo de la librería por 250 Bs", "Canasta de frutas y verduras de estación", "Mochila negra", "Libro de cocina"], "es"))[8]).toMatch(/^Tar.*…250 Bs$/);
  });

  it("el que es el principio de otro tampoco pierde su número: ni el vale de 100 al lado del de 1000, ni la mesa 1 al lado de la 10", () => {
    const vales = [1000, 100, 50].map((n) => `Vale de compra en el supermercado central de la ciudad por Bs ${n}`);
    expect(leidos(armarMeta(vales, "es")).map((c) => /…(\D*\d+)$/.exec(c)?.[1]?.replace(/\D/g, ""))).toEqual(["1000", "100", "50"]);
    const mesas = Array.from({ length: 12 }, (_, i) => `Cena para dos en el restaurante del hotel, mesa ${i + 1}`);
    expect(leidos(armarMeta(mesas, "es")).map((c) => /…(\d+)$/.exec(c)?.[1])).toEqual(mesas.map((_, i) => String(i + 1)));
    // Sin número, lo suyo es su última palabra.
    const noches = ["Noche de hotel para dos personas frente al lago", "Noche de hotel para dos personas frente al lago con desayuno", "Noche de hotel para dos personas frente al lago con cena"];
    expect(leidos(armarMeta(noches, "es")).map((c) => c.split(/[ …]/).pop())).toEqual(["lago", "desayuno", "cena"]);
  });

  it("un número nunca se corta por la mitad: medio monto es otro monto", () => {
    const enteros = (s: string): string[] => s.match(/\d[\d.,]*/g) ?? [];
    for (let largo = 1; largo < 40; largo++) {
      const premios = [...OCHO, `${"Premio especial de la noche ".repeat(2).slice(0, largo)} 1.250.000 Bs`, "10000 USDC para quien gane hoy", "Vale 2 500 Bs", "USD 1,000 de regalo"];
      for (const corto of leidos(armarMeta(premios, "es")).slice(8)) {
        for (const n of enteros(corto)) expect(["1.250.000", "10000", "2", "500", "1,000"], corto).toContain(n);
        if (/(^|\D)2$|…500/.test(corto)) throw new Error(corto);
      }
    }
  });

  it("con decenas de premios distintos igual se sella: a los últimos lugares les falta el nombre y no se les inventa uno", () => {
    const setenta = Array.from({ length: 70 }, (_, i) => `Premio sorpresa ${i + 1}`), meta = armarMeta(setenta, "es"), l = lugaresDeMeta(meta) ?? [];
    expect(pesa(meta)).toBeLessThanOrEqual(MAX_META);
    expect(meta.startsWith("70 premios: ")).toBe(true);
    expect(l.length).toBeGreaterThan(10);
    expect(l.every((x, i) => x.lugar === i + 1)).toBe(true);
  });

  it("con guiones donde no hay premio se lee de vuelta, y nadie ve la lista entera como si fuera su premio", () => {
    const cinco = ["Bici", "Termo", "Gorra", "Taza", "Polera", "-", "-", "-", "-", "-"];
    expect(lugaresDeMeta(armarMeta(cinco, "es"))).toEqual(cinco.slice(0, 5).map((premio, i) => ({ lugar: i + 1, premio })));
    for (const lang of ["es", "en"] as const) {
      const uno = armarMeta(["Bici", ...Array.from({ length: 11 }, () => "-")], lang);
      expect(uno).toBe(lang === "es" ? "12 premios en orden: Bici, - x11." : "12 prizes in order: Bici, - x11.");
      expect(lugaresDeMeta(uno)).toEqual([{ lugar: 1, premio: "Bici" }]);
    }
  });

  it("aunque al acortar quede tan corta que con rótulos entraría, se lee de vuelta", () => {
    // Un número larguísimo no se parte: sale entero, y se lleva mucho de golpe.
    let conMarca = 0;
    for (let a = 20; a <= 60; a++) for (const b of [30, 45, 59, 60]) {
      const premios = [`Premio ${"1".repeat(a - 7)}`, `Cena ${"2".repeat(b - 5)}`, `Vale ${"3".repeat(50)}`], meta = armarMeta(premios, "es");
      expect(pesa(meta), meta).toBeLessThanOrEqual(MAX_META);
      expect(lugaresDeMeta(meta)?.map((l) => l.lugar), meta).toEqual([1, 2, 3]);
      if (meta.includes(" en orden: ")) conMarca++;
    }
    expect(conMarca).toBeGreaterThan(0);
  });

  it("todo lo que se arma pesa 160 bytes como mucho y se lee de vuelta con los mismos lugares", () => {
    let semilla = 7;
    const azar = (n: number): number => (semilla = (semilla * 48271) % 2147483647) % n;
    const letras = [..."abcdeñáé ,x25.'-🎁"];
    for (let k = 0; k < 600; k++) {
      const premios = Array.from({ length: 2 + azar(k % 3 ? 20 : 3) }, () => `P${Array.from({ length: azar(50) }, () => letras[azar(letras.length)]).join("")}z`);
      const meta = armarMeta(premios, azar(2) ? "es" : "en");
      expect(pesa(meta), meta).toBeLessThanOrEqual(MAX_META);
      expect(lugaresDeMeta(meta)?.map((l) => l.lugar), JSON.stringify([premios, meta])).toEqual(premios.map((_, i) => i + 1));
    }
  });
});

describe("lo sellado antes se lee igual que siempre", () => {
  it("un premio escrito parecido a la lista corta, que con rótulos entraba, sigue siendo un solo premio", () => {
    for (const viejo of ["3 premios: Taza, Polera, Termo", "2 prizes: Mug, Bike", "10 premios sorpresa", "5 premios: a elegir", "8 premios: Polera, Taza", "12 premios: ", "10 premios: Taza grande x10", "3 premios: Taza, Polera, Termo."]) {
      expect(lugaresDeMeta(viejo), viejo).toBeNull();
    }
  });

  it("un premio solo escrito igual que una lista se sella sin su punto final: no se lee como varios", () => {
    const parecido = "3 premios en orden: Taza, Polera, Termo.";
    expect(lugaresDeMeta(parecido)).toHaveLength(3);
    expect(armarMeta([parecido], "es")).toBe("3 premios en orden: Taza, Polera, Termo");
    expect(lugaresDeMeta(armarMeta([parecido], "es"))).toBeNull();
  });

  it("un premio solo que no entra se corta sin partir un número, y se nota que sigue", () => {
    const meta = armarMeta([`${"🎁".repeat(37)} 1.250.000 Bs`], "es");
    expect(pesa(meta)).toBeLessThanOrEqual(MAX_META);
    expect(meta).toBe(`${"🎁".repeat(37)}…`);
    expect(armarMeta(["獎".repeat(60)], "es")).toBe(`${"獎".repeat(52)}…`);
    expect(armarMeta([`  ${"x".repeat(160)} `], "es")).toBe("x".repeat(160));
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

  it("dos sorteos que se acortarían al mismo texto se sellan distinto, y cada uno muestra los suyos también después de recargar", async () => {
    const conFinal = (x: string): string[] => ["Un fin de semana", "Una cena para dos", "Un paseo en bici", "Una noche de hotel"].map((p) => `${p} en un lugar que todavía es sorpresa ${x}`);
    const viejos = conFinal("rojo"), nuevos = conFinal("azul");
    expect(armarMeta(viejos, "es")).toBe(armarMeta(nuevos, "es"));
    const uno = await campos(viejos), deAntes = uno.premioActual();
    uno.recordarPremio(deAntes);
    const otro = await campos(nuevos), deAhora = otro.premioActual();
    expect(otro.premioActual()).toBe(deAhora);
    expect(otro.lugaresDeMeta(deAhora)?.map((l) => l.premio)).toEqual(nuevos);
    otro.recordarPremio(deAhora);
    for (const m of [otro, await campos([""])]) {
      expect(m.lugaresDeMeta(deAntes)?.map((l) => l.premio)).toEqual(viejos);
      expect(m.lugaresDeMeta(deAhora)?.map((l) => l.premio)).toEqual(nuevos);
    }
    // El mismo sorteo otra vez se sella con el mismo texto.
    expect((await campos(viejos)).premioActual()).toBe(deAntes);
  });

  it("un premio con comas se ve con sus comas, y un premio solo escrito a mano como una lista queda tal cual", async () => {
    const m = await campos(["Taza, blanca, grande, con tapa, y caja", "Termo, rojo, de acero, con asa, y funda", "Gorra, azul, de lana, con visera, y bolsa"]), meta = m.premioActual();
    expect(m.lugaresDeMeta(meta)?.[0]?.premio).toBe("Taza, blanca, grande, con tapa, y caja");
    const solo = await campos(["3 premios: Taza, Polera, Termo."]);
    expect(solo.premioActual()).toBe("3 premios: Taza, Polera, Termo.");
    expect(solo.lugaresDeMeta(solo.premioActual())).toBeNull();
  });

  it("antes de sellar se dice cómo van a leerse en los celulares, y cuántos quedan sin nombre", async () => {
    vi.useFakeTimers();
    try {
      const dice = async (valores: readonly string[], lang: "es" | "en" = "es"): Promise<HTMLElement> => {
        const m = await campos(valores), linea = Object.assign(document.createElement("p"), { id: "prize-corto" });
        document.body.append(linea);
        (await import("../i18n")).setLang(lang);
        m.ponerPremio(m.premioActual());
        vi.advanceTimersByTime(700);
        return linea;
      };
      expect((await dice(OCHO)).textContent).toBe("");
      const cortos = await dice(LARGOS);
      expect(cortos.textContent).toMatch(/^En los celulares y al comprobar, estos nombres van más cortos: .*…D, .*…C, .*…B y 1 más\.$/);
      expect(cortos.dataset.sinNombre).toBe("");
      const muchos = await dice(Array.from({ length: 70 }, (_, i) => `Premio sorpresa ${i + 1}`));
      expect(muchos.dataset.sinNombre).toMatch(/^Son muchos premios distintos: \d+ van a salir sin nombre en los celulares\.$/);
      expect((await dice(LARGOS, "en")).textContent).toMatch(/^On phones and when checking, these names are shorter: .* and 1 more\.$/);
    } finally {
      vi.useRealTimers();
    }
  });

  it("si el texto ya no se puede acortar más, no se queda dando vueltas y valen los nombres de ahora", async () => {
    // Un tope, para que una vuelta sin fin falle en vez de colgar la prueba.
    const pesar = TextEncoder.prototype.encode;
    let veces = 0;
    const tope = vi.spyOn(TextEncoder.prototype, "encode").mockImplementation(function (this: TextEncoder, s?: string) {
      if (++veces > 200_000) throw new Error("da vueltas sin fin");
      return pesar.call(this, s);
    });
    try {
      const diez = Array.from({ length: 10 }, () => "TV,"), uno = await campos(diez), meta = uno.premioActual();
      expect(meta).toBe("10 premios: TV x10.");
      uno.recordarPremio(meta);
      const otro = await campos(diez.map(() => "TV"));
      expect(otro.premioActual()).toBe(meta);
      expect(new Set(otro.lugaresDeMeta(meta)?.map((l) => l.premio))).toEqual(new Set(["TV"]));
    } finally {
      tope.mockRestore();
    }
  });

  it("dos que se sellan igual se ven igual, y un guion no es un premio: este aparato cuenta los mismos que los demás", async () => {
    const m = await campos([...OCHO, "Taza blanca", "Taza, blanca", "-"]), meta = m.premioActual();
    expect(m.lugaresDeMeta(meta)?.map((l) => l.premio)).toEqual([...OCHO, "Taza blanca", "Taza blanca"]);
    expect(m.lugaresDeMeta(meta)?.map((l) => l.lugar)).toEqual(lugaresDeMeta(meta)?.map((l) => l.lugar));
  });

  it("No está con varios ausentes: sus premios vuelven a los campos con el nombre entero", async () => {
    const m = await campos(LARGOS), meta = m.premioActual();
    m.recordarPremio(meta);
    const { premiosDeLosLugares } = await import("./lugares-de-meta"), suyos = premiosDeLosLugares(meta, [2, 3, 4]) ?? [];
    expect(suyos).toEqual(LARGOS.slice(1));
    (document.getElementById("nw") as HTMLInputElement).value = "3";
    const nuevo = m.sellarCon(suyos, "es");
    expect(pesa(nuevo)).toBeLessThanOrEqual(MAX_META);
    m.ponerPremio(nuevo);
    expect(m.premiosDeLosCampos()).toEqual(LARGOS.slice(1));
    expect(m.lugaresDeMeta(m.premioActual())?.map((l) => l.premio)).toEqual(LARGOS.slice(1));
  });

  it("una lista con un solo premio y lo demás en guiones vuelve a su campo, no entera al primero", async () => {
    const m = await campos(Array.from({ length: 12 }, () => ""));
    m.ponerPremio("12 premios en orden: Bici, - x11.");
    expect(m.premiosDeLosCampos().filter(Boolean)).toEqual(["Bici"]);
  });

  it("un premio solo que no entra se avisa antes de sellar, como va a quedar", async () => {
    vi.useFakeTimers();
    try {
      for (const [lang, dice] of [["es", "Este premio es muy largo y se guarda así: "], ["en", "This prize is too long and is saved like this: "]] as const) {
        const m = await campos(["獎".repeat(60)]), linea = Object.assign(document.createElement("p"), { id: "prize-corto" });
        document.body.append(linea);
        (await import("../i18n")).setLang(lang);
        m.vaciarLugares();
        vi.advanceTimersByTime(700);
        expect(linea.textContent).toBe(`${dice}${"獎".repeat(52)}…`);
        (document.getElementById("prize") as HTMLInputElement).value = "🎁".repeat(40);
        m.vaciarLugares();
        expect(linea.textContent).toBe("");
      }
    } finally {
      vi.useRealTimers();
    }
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
