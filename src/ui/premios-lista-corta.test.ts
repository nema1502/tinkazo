// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { T, setLang } from "../i18n";
import { ESTANTES, nombreDe } from "../premios-vivos/catalogo";
import type { Dibujo } from "../premios-vivos/dibujos";
import { numeroDelPremio, ordenDeMuestra, premiosDistintos } from "./orden-de-premios";
import { leerListaCorta } from "./lugares-de-meta";
import { MAX_META, armarMeta, cortes, lugaresDeMeta } from "./premios";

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
    expect(meta).toBe("8 en orden: Polera, Stickers, Taza, Termo, Gorra, Buzo, Bolsa de tela, Libreta.");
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

  it("diez escritos a mano, de largo normal, entran todos y ninguno pierde más que el final, con sus tres puntos", () => {
    const meta = armarMeta(A_MANO, "es");
    expect(pesa(meta)).toBeLessThanOrEqual(MAX_META);
    expect(leidos(meta)).toHaveLength(10);
    leidos(meta).forEach((dice, i) => expect(dice.endsWith("…") ? A_MANO[i]?.startsWith(`${dice.slice(0, -1)} `) : dice === A_MANO[i], dice).toBe(true));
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
    expect(justo(73)).toMatch(/^2 en orden: /);
  });
});

describe("los iguales y los vacíos", () => {
  it("los que se repiten van una vez, con cuántos son, y cada lugar conserva el suyo", () => {
    const premios = ["Bici", ...Array.from({ length: 12 }, () => "Termo"), "Gorra", "Gorra"], meta = armarMeta(premios, "es");
    expect(meta).toBe("15 en orden: Bici, Termo x12, Gorra x2.");
    expect(leidos(meta)).toEqual(premios);
  });

  it("doscientos noventa y nueve termos y una bici también entran", () => {
    const premios = ["Bici", ...Array.from({ length: 299 }, () => "Termo")], meta = armarMeta(premios, "es");
    expect(meta).toBe("300 en orden: Bici, Termo x299.");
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
      expect(meta).toMatch(/[a-z],[A-Z]/);
      expect(leidos(meta)).toEqual(justo);
    }
  });

  it("pocos premios con muchas comas también se leen de vuelta, cada uno en su lugar", () => {
    const premios = ["Taza, blanca, grande, con tapa, y caja", "Termo, rojo, de acero, con asa, y funda", "Gorra, azul, de lana, con visera, y bolsa"], meta = armarMeta(premios, "es");
    expect(meta).toMatch(/^3 en orden: Taza blanca grande con tapa y caja, Termo/);
    expect(leidos(meta)).toEqual(premios.map((p) => p.replaceAll(",", "")));
  });
});

describe("nombres larguísimos", () => {
  /** El número de su lugar, solo o de varios seguidos. */
  const NUMERO = /^(?:Premio|Prize)s? \d+(?: (?:a|to) \d+)?$/;
  const LARGOS = Array.from({ length: 10 }, (_, i) => `Un fin de semana para dos personas en la ciudad número ${i + 1}`);

  it("se acortan solos y entran todos: el que con el corte sería igual a otro va con su número, el mismo con que lo cuenta la pantalla grande", () => {
    for (const lang of ["es", "en"] as const) {
      const meta = armarMeta(LARGOS, lang), son = leidos(meta);
      expect(pesa(meta)).toBeLessThanOrEqual(MAX_META);
      expect(son).toHaveLength(10);
      son.forEach((dice, i) => expect([LARGOS[i], `${lang === "es" ? "Premio" : "Prize"} ${10 - i}`]).toContain(dice));
      // Distintos en lo escrito y distintos en lo sellado: la sala y la verificación los cuentan en el mismo orden.
      expect(premiosDistintos(meta)).toBe(true);
      expect(ordenDeMuestra(10, meta)[0]).toBe(9);
    }
  });

  it("el número es el orden en que salen: el primero de la sala es el 1. Con premios todos iguales, o sin esa pantalla, el de su lugar", () => {
    const sello = {}, meta = armarMeta(LARGOS, "es"), son = leidos(meta);
    document.body.dataset.mundo = "1";
    ordenDeMuestra(10, meta).forEach((lugar, va) => { if (NUMERO.test(son[lugar] ?? "")) expect(son[lugar]).toBe(`Premio ${numeroDelPremio(sello, va + 1, lugar + 1)}`); });
    delete document.body.dataset.mundo;
    expect(son.filter((x) => NUMERO.test(x)).length).toBeGreaterThan(3);
    leidos(armarMeta(LARGOS, "es", MAX_META, false)).forEach((dice, i) => expect([LARGOS[i], `Premio ${i + 1}`]).toContain(dice));
    const vale = `Vale de compra ${"獎".repeat(45)} por 100 Bs`;
    expect(leidos(armarMeta([vale, vale, vale], "es"))).toEqual(["Premios 1 a 3", "Premios 1 a 3", "Premios 1 a 3"]);
    expect(leidos(armarMeta([vale, "-", vale], "es"))).toEqual(["Premio 1", "Premio 3"]);
  });

  it("los cortos no pagan por el largo: solo se acorta el que se pasa, en una palabra entera y con sus tres puntos", () => {
    const largo = "Un fin de semana para dos personas en un hotel frente al salar", son = leidos(armarMeta([...OCHO, largo, "Canasta navideña", "Mochila"], "es"));
    expect(son.filter((_, i) => i !== 8)).toEqual([...OCHO, "Canasta navideña", "Mochila"]);
    expect(son[8]).toBe("Un fin de semana para dos personas en un hotel frente al…");
  });

  it("un teléfono no se lee como otro modelo: lo cortado siempre lleva los puntos, y Pro no es una moneda", () => {
    expect(cortes("Funda iPhone 16 Pro Max")).toEqual(["Funda iPhone 16 Pro…", "Funda iPhone 16…", "Funda iPhone…", "Funda…"]);
    const son = leidos(armarMeta(["Funda iPhone 16 Pro Max", ...LARGOS.slice(0, 3), "Parlante para la ducha con luces", ...OCHO], "es"));
    expect(["Funda iPhone 16 Pro Max", "Funda iPhone 16 Pro…", "Funda iPhone 16…", "Funda iPhone…", "Funda…"]).toContain(son[0]);
  });

  it("un número y su moneda o su unidad son un solo pedazo, y el monto no se pierde", () => {
    expect(cortes("Vale de 100 Bs por mes durante un año")).toEqual(["Vale de 100 Bs por mes durante un…", "Vale de 100 Bs por mes durante…", "Vale de 100 Bs por mes…", "Vale de 100 Bs por…", "Vale de 100 Bs…"]);
    for (const [premio, menos] of [
      ["Vale US$ 1 000 para todo el local", "Vale US$ 1 000…"], ["Vale $us 50 en la librería", "Vale $us 50…"], ["Gift card 20 USDC de regalo", "Gift card 20 USDC…"],
      ["Bono de 50 mil Bs para el viaje", "Bono de 50 mil Bs…"], ["Bs. 200 en efectivo", "Bs. 200…"], ["Memoria de 128 GB con estuche", "Memoria de 128 GB…"],
      ["Café de altura 5 kg molido", "Café de altura 5 kg…"], ["Descuento del 20% en zapatos", "Descuento del 20%…"], ["Cena de 100bs. con postre", "Cena de 100bs…"], ["Soles S/ 80 de compras", "Soles S/ 80…"],
    ] as const) expect(cortes(premio).at(-1), premio).toBe(menos);
    // Con el monto en la última palabra no hay cómo cortar.
    for (const p of ["Vale de compra en el supermercado de la esquina por 100 Bs", "Tarjeta de regalo por cien bolivianos", "Polera", "🎁🎁🎁"]) expect(cortes(p), p).toEqual([]);
    // «S/M» es una talla.
    expect(cortes("Polera S/M de algodón").at(-1)).toBe("Polera…");
  });

  it("vales que solo cambian en el monto: cada uno va entero o con su número", () => {
    const vales = [100, 50, 20, 10].map((n) => `Vale de compra en el supermercado de la esquina por ${n} Bs`), son = leidos(armarMeta(vales, "es"));
    son.forEach((dice, i) => expect([vales[i], `Premio ${4 - i}`]).toContain(dice));
    // Y no todos pierden el suyo: los que entran van enteros.
    expect(son.filter((x) => vales.includes(x))).toHaveLength(2);
  });

  it("varios seguidos iguales que no se pueden cortar llevan los números de todos, no el del primero", () => {
    const vale = (que: string): string => `Vale de ${que} en el supermercado de la esquina por 100 Bs`;
    for (const [lang, dice] of [["es", "Premios 1 a 3"], ["en", "Prizes 1 to 3"]] as const) {
      const son = leidos(armarMeta([vale("compra"), vale("consumo"), "Bici", ...Array.from({ length: 3 }, () => vale("regalo para toda la familia"))], lang));
      expect(son.slice(3)).toEqual([dice, dice, dice]);
    }
  });

  it("si alguien escribió «Premio 3» en otro lugar, no quedan dos iguales", () => {
    const son = leidos(armarMeta(["Premio 2", ...LARGOS.slice(0, 9)], "es"));
    expect(new Set(son.map((x) => x.toLowerCase())).size).toBe(10);
    expect(son[0]).toBe("Premio 10");
  });

  it("el que es el comienzo de otro se queda con su nombre", () => {
    const otros = Array.from({ length: 12 }, (_, i) => `Kit ${"abcdefghijkl"[i]} de la tienda de siempre`);
    for (const [corto, largo] of [["Polera", "Polera talla XL"], ["Taza", "Taza con tapa"], ["Vale 50 Bs", "Vale 50 Bs para libros"]] as const) for (const dos of [[corto, largo], [largo, corto]]) {
      const son = leidos(armarMeta([...dos, ...otros], "es")), ajeno = son[dos.indexOf(largo)] ?? "";
      expect(son[dos.indexOf(corto)]).toBe(corto);
      expect(ajeno.replace("…", ""), son.join(", ")).not.toBe(corto);
    }
  });

  it("con decenas de premios distintos igual se sella: a los últimos lugares les falta el nombre", () => {
    const setenta = Array.from({ length: 70 }, (_, i) => `Premio sorpresa ${i + 1}`), meta = armarMeta(setenta, "es"), l = lugaresDeMeta(meta) ?? [];
    expect(pesa(meta)).toBeLessThanOrEqual(MAX_META);
    expect(meta.startsWith("70 en orden")).toBe(true);
    expect(l.length).toBeGreaterThan(10);
    expect(l.every((x, i) => x.lugar === i + 1)).toBe(true);
  });

  it("con guiones donde no hay premio se lee de vuelta, y nadie ve la lista entera como si fuera su premio", () => {
    const cinco = ["Bici", "Termo", "Gorra", "Taza", "Polera", "-", "-", "-", "-", "-"];
    expect(lugaresDeMeta(armarMeta(cinco, "es"))).toEqual(cinco.slice(0, 5).map((premio, i) => ({ lugar: i + 1, premio })));
    for (const lang of ["es", "en"] as const) {
      const uno = armarMeta(["Bici", ...Array.from({ length: 11 }, () => "-")], lang);
      expect(uno).toBe(lang === "es" ? "12 en orden: Bici, - x11." : "12 in order: Bici, - x11.");
      expect(lugaresDeMeta(uno)).toEqual([{ lugar: 1, premio: "Bici" }]);
    }
  });

  /** Un azar que se repite, para que una falla se pueda volver a mirar. */
  const azarDe = (semilla: number) => (n: number): number => (semilla = (semilla * 48271) % 2147483647) % n;

  it("con cientos de listas de premios reales, lo sellado nunca dice un monto ni un producto que el premio entero no tenga, y dos distintos nunca quedan iguales", () => {
    const azar = azarDe(11), una = <T,>(de: readonly T[]): T => de[azar(de.length)] as T, conMonedas = /(?:US\$|\$us|\$|Bs\.?|USDC?)\s?\d[\d.,]*|\d[\d.,]*\s?(?:mil )?(?:Bs|USDC?|XLM|GB|kg|cm|%|dólares)/g;
    const hechos: (() => string)[] = [
      () => `Vale de ${una(["compra", "consumo", "regalo"])} en ${una(["el supermercado de la esquina", "la librería de siempre"])} por ${una(["100", "50", "1.500", "12,50", "2 000"])} ${una(["Bs", "USDC", "USD", "dólares"])}`,
      () => `Vale de ${una(["100", "50", "10"])} ${una(["Bs", "USD"])} por mes durante ${una(["un año", "seis meses"])}`,
      () => `Tarjeta de regalo ${una(["$", "US$ ", "$us ", "Bs "])}${una(["10", "100", "1.000"])} ${una(["para la cena", "en la tienda del barrio", ""])}`,
      () => `${una(["Funda", "Protector", "iPhone", "Cargador para iPhone"])} ${una(["15", "16", "16 Pro", "16 Pro Max"])} ${una(["negro", "azul con estuche", "de 128 GB", "de 256 GB", ""])}`,
      () => `Cena para ${una(["dos", "2", "4 personas"])} en ${una(["el restaurante del hotel", "la terraza"])}, mesa ${1 + azar(12)}`,
      () => `${una(["Café", "Chocolate", "Quinua real"])} ${una(["de altura", "orgánico", "molido"])} ${una(["1 kg", "5 kg", "500 gr"])} ${una(["con su taza", "en caja", ""])}`,
      () => `Descuento del ${una(["10", "20", "50"])}% en ${una(["zapatos", "toda la tienda hasta fin de mes"])}`,
      () => una([...OCHO, ...A_MANO]),
      () => `${una(["Polera", "Buzo", "Campera de lana"])} ${una(["negra", "blanca", "roja"])} talla ${una(["S", "M", "L", "XL"])} ${una(["", "del equipo", "firmada por la banda"])}`,
      () => `${una(["Un fin de semana", "Una noche", "Dos noches"])} de hotel para dos personas frente al ${una(["lago", "salar", "lago con desayuno", "lago con cena"])}`,
      () => `Entrada ${una(["general", "VIP"])} para la función del ${una(["sábado", "domingo"])}, sector ${una(["A", "B", "C", "D"])}`,
    ];
    let cortados = 0, conNumero = 0, enteros = 0;
    for (let k = 0; k < 700; k++) {
      const lang = una(["es", "en"] as const), pocos = Array.from({ length: 1 + azar(4) }, () => una(hechos));
      const premios = Array.from({ length: 2 + azar(14) }, () => una(pocos)().trim().replace(/\s+/g, " ").slice(0, 60).trim());
      const meta = armarMeta(premios, lang), lugares = lugaresDeMeta(meta) ?? [];
      expect(pesa(meta), meta).toBeLessThanOrEqual(MAX_META);
      expect(lugares.map((l) => l.lugar), meta).toEqual(premios.map((_, i) => i + 1));
      const quien = new Map<string, string>();
      lugares.forEach(({ lugar, premio: dice }) => {
        // La coma separa: lo escrito se compara sin las suyas, salvo la de un número.
        const entero = (premios[lugar - 1] ?? "").replace(/,(?!\d)/g, ""), aviso = `${entero} se lee ${dice} en ${meta}`;
        if (dice.replace(/,(?!\d)/g, "").toLowerCase() === entero.toLowerCase()) enteros++;
        else if (NUMERO.test(dice)) {
          conNumero++;
          const [desde = 0, hasta = desde] = (dice.match(/\d+/g) ?? []).map(Number);
          const va = premiosDistintos(meta) ? premios.length + 1 - lugar : lugar;
          expect(va >= desde && va <= hasta, aviso).toBe(true);
        } else {
          cortados++;
          // Es su comienzo, hasta el final de una palabra, con los tres puntos y con todos sus montos.
          const comienzo = dice.slice(0, -1);
          expect(dice.endsWith("…"), aviso).toBe(true);
          expect(entero.toLowerCase().startsWith(comienzo.toLowerCase()), aviso).toBe(true);
          expect(entero.slice(comienzo.length), aviso).toMatch(/^[.,:;]? /);
          expect(comienzo.match(conMonedas) ?? [], aviso).toEqual(entero.match(conMonedas) ?? []);
        }
        const k = dice.replace("…", "").replace(/,(?!\d)/g, "").toLowerCase(), suyo = entero.toLowerCase();
        expect(quien.get(k) ?? suyo, aviso).toBe(suyo);
        quien.set(k, suyo);
      });
    }
    // La prueba mira las tres formas de verdad.
    expect(Math.min(cortados, conNumero, enteros)).toBeGreaterThan(300);
  });

  it("todo lo que se arma pesa 160 bytes como mucho y se lee de vuelta con los mismos lugares", () => {
    const azar = azarDe(7), letras = [..."abcdeñáé ,x25.'-🎁"];
    for (let k = 0; k < 600; k++) {
      const premios = Array.from({ length: 2 + azar(k % 3 ? 14 : 3) }, () => `P${Array.from({ length: azar(50) }, () => letras[azar(letras.length)]).join("")}z`);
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

  it("tampoco si es largo, termina en punto y suma justo: cada persona ganaba todo eso, y nadie pierde el resto", () => {
    for (const viejo of [
      "3 premios: una cena para dos en el restaurante de la plaza, un vale de compra en la librería de siempre, y una torta casera para compartir con la familia.",
      "2 prizes: a weekend for two at the hotel by the lake with breakfast included, and a dinner for two at the restaurant on the main square with live music.",
    ]) {
      // Con un rótulo por lugar pasaba de los 160 bytes: por esa cuenta se leía como lista.
      expect(pesa(viejo.replace(/^\d \w+: /, "")) + 30, viejo).toBeGreaterThan(160);
      expect(pesa(viejo)).toBeLessThanOrEqual(MAX_META);
      expect(lugaresDeMeta(viejo), viejo).toBeNull();
      expect(armarMeta([viejo], "es")).toBe(viejo);
    }
  });

  it("un premio solo escrito igual que una lista se sella sin su punto final: no se lee como varios", () => {
    const parecido = "3 en orden: Taza, Polera, Termo.";
    expect(lugaresDeMeta(parecido)).toHaveLength(3);
    expect(armarMeta([parecido], "es")).toBe("3 en orden: Taza, Polera, Termo");
    expect(lugaresDeMeta(armarMeta([parecido], "es"))).toBeNull();
  });

  it("un premio solo que no entra pierde el final en una palabra entera, y si no tiene dónde cortar va con su número", () => {
    expect(armarMeta([`${"獎品 ".repeat(22)}1.250.000`], "es")).toBe(`${"獎品 ".repeat(22).trim()}…`);
    expect(armarMeta([`${"🎁".repeat(37)} 1.250.000 Bs`], "es")).toBe("Premio 1");
    expect(armarMeta(["獎".repeat(60)], "en")).toBe("Prize 1");
    expect(armarMeta([`  ${"x".repeat(160)} `], "es")).toBe("x".repeat(160));
  });

  it("si no suma los lugares que anuncia, no es la lista", () => {
    expect(lugaresDeMeta(armarMeta(OCHO, "es").replace("8 en orden", "9 en orden"))).toBeNull();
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

  /** El sorteo con ese texto quedó sellado: está en Mis sorteos, con sus premios. */
  const sellado = async (meta: string): Promise<void> => {
    const n = await import("./nombres-de-premios"), clave = "tinkazo.history.testnet";
    n.anotarPorSellar(meta, "ab");
    const filas = JSON.parse(localStorage.getItem(clave) ?? "[]") as unknown[], premios = n.tomarLosDelSello(meta, "ab");
    localStorage.setItem(clave, JSON.stringify([...filas, { prize: meta, ...(premios ? { premios } : {}) }]));
    n.ponerLosDelHistorial();
  };

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    setLang("es");
  });

  it("lo que se sella va corto, y quien organiza lo lee entero, también después de recargar", async () => {
    const m = await campos(LARGOS), meta = m.premioActual();
    expect(pesa(meta)).toBeLessThanOrEqual(MAX_META);
    expect(m.lugaresDeMeta(meta)?.map((l) => l.premio)).toEqual(LARGOS);
    await sellado(meta);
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
    await sellado(deAntes);
    const otro = await campos(nuevos), deAhora = otro.premioActual();
    expect(otro.premioActual()).toBe(deAhora);
    expect(otro.lugaresDeMeta(deAhora)?.map((l) => l.premio)).toEqual(nuevos);
    await sellado(deAhora);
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
      expect(cortos.textContent).toBe("En los celulares y al comprobar, estos premios se leen así: Premio 4, Premio 3.");
      // Arriba de la tecla, con la ventana de los premios cerrada, también se dice.
      expect(cortos.dataset.afuera).toBe("En los celulares y al comprobar, algunos premios van con su número.");
      // Si a ninguno le falta el nombre, solo dice que van más cortos.
      expect((await dice(["Canasta con vino, quesos y un vale de la tienda", "Mochila con todo lo del curso adentro", "Entrada doble al cine con pochoclo", "Termo de acero con su bombilla"])).dataset.afuera).toBe("En los celulares, algunos premios van más cortos.");
      const muchos = await dice(Array.from({ length: 70 }, (_, i) => `Premio sorpresa ${i + 1}`));
      expect(muchos.dataset.afuera).toMatch(/^Son muchos premios distintos: \d+ van a salir sin nombre en los celulares\.$/);
      expect((await dice(LARGOS, "en")).textContent).toBe("On phones and when checking, these prizes read like this: Prize 4, Prize 3.");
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
      expect(meta).toBe("10 en orden: TV x10.");
      await sellado(meta);
      const otro = await campos(diez.map(() => "TV"));
      expect(otro.premioActual()).toBe(meta);
      expect(new Set(otro.lugaresDeMeta(meta)?.map((l) => l.premio))).toEqual(new Set(["TV"]));
    } finally {
      tope.mockRestore();
    }
  });

  it("tampoco da vueltas entre dos textos, ni le saca el nombre a un premio para que el texto sea otro", async () => {
    const pesar = TextEncoder.prototype.encode;
    let veces = 0;
    const tope = vi.spyOn(TextEncoder.prototype, "encode").mockImplementation(function (this: TextEncoder, s?: string) {
      if (++veces > 200_000) throw new Error("da vueltas sin fin");
      return pesar.call(this, s);
    });
    try {
      const ocho = Array.from({ length: 8 }, () => "TV");
      for (const [uno, diez] of [["TV", "Kit"], ["TV,", "Kit"], ["TV", "Kit,"], ["TV,", "Kit,"]] as const) {
        const m = await campos([uno, ...ocho, diez]), meta = m.premioActual();
        expect(leerListaCorta(meta)?.map((l) => l.premio), meta).toEqual(["TV", ...ocho, "Kit"]);
        expect(m.lugaresDeMeta(meta)).toHaveLength(10);
        await sellado(meta);
      }
    } finally {
      tope.mockRestore();
    }
  });

  it("cambiar de idioma o cerrar la página con el sello en camino no pierde los nombres enteros", async () => {
    const m = await campos(LARGOS), meta = m.premioActual();
    m.guardarEnteros(meta, "ab");
    // Se está mandando: la pantalla vuelve a armar el texto, ahora en inglés.
    (await import("../i18n")).setLang("en");
    expect(m.premioActual()).not.toBe(meta);
    expect(m.lugaresDeMeta(meta)?.map((l) => l.premio)).toEqual(LARGOS);
    // La página se cerró antes de saber si entró: el sello que se retoma vuelve a sus campos con los nombres enteros.
    const otra = await campos(["", "", "", ""]);
    otra.ponerPremio(meta);
    expect(otra.premiosDeLosCampos()).toEqual(LARGOS);
  });

  it("en un ensayo no se anota nada, y cambiar de idioma después de sellar tampoco pierde los nombres enteros", async () => {
    const m = await campos(LARGOS), meta = m.premioActual();
    m.guardarEnteros(meta);
    expect(sessionStorage).toHaveLength(0);
    (await import("../i18n")).setLang("en");
    expect(m.premioActual()).not.toBe(meta);
    expect(m.lugaresDeMeta(meta)?.map((l) => l.premio)).toEqual(LARGOS);
  });

  it("dos que se sellan igual se ven igual, y un guion no es un premio: este aparato cuenta los mismos que los demás", async () => {
    const m = await campos([...OCHO, "Taza blanca", "Taza, blanca", "-"]), meta = m.premioActual();
    expect(m.lugaresDeMeta(meta)?.map((l) => l.premio)).toEqual([...OCHO, "Taza blanca", "Taza blanca"]);
    expect(m.lugaresDeMeta(meta)?.map((l) => l.lugar)).toEqual(lugaresDeMeta(meta)?.map((l) => l.lugar));
  });

  it("No está con varios ausentes: sus premios vuelven a los campos con el nombre entero", async () => {
    const m = await campos(LARGOS), meta = m.premioActual();
    await sellado(meta);
    const { premiosDeLosLugares } = await import("./lugares-de-meta"), suyos = premiosDeLosLugares(meta, [2, 3, 4]) ?? [];
    expect(suyos).toEqual(LARGOS.slice(1));
    (document.getElementById("nw") as HTMLInputElement).value = "3";
    const nuevo = m.sellarCon(suyos, "es");
    expect(pesa(nuevo)).toBeLessThanOrEqual(MAX_META);
    m.ponerPremio(nuevo);
    expect(m.premiosDeLosCampos()).toEqual(LARGOS.slice(1));
    expect(m.lugaresDeMeta(m.premioActual())?.map((l) => l.premio)).toEqual(LARGOS.slice(1));
  });

  it("No está con un lugar con premio y otro sin premio: el reemplazo no les promete el mismo a los dos", async () => {
    const { premiosDeLosLugares } = await import("./lugares-de-meta"), m = await campos(["", ""]);
    (document.getElementById("nw") as HTMLInputElement).value = "2";
    m.ponerPremio(m.sellarCon(premiosDeLosLugares("1.er premio: Bici, 2.º premio: Termo", [2, 3], [2, 1]) ?? [], "es"));
    // Lo que se sella sale de los campos.
    expect(m.lugaresDeMeta(m.premioActual())).toEqual([{ lugar: 1, premio: "Termo" }, { lugar: 2, premio: "Premio 1 del sorteo anterior" }]);
  });

  it("una lista con un solo premio y lo demás en guiones vuelve a su campo, no entera al primero", async () => {
    const m = await campos(Array.from({ length: 12 }, () => ""));
    m.ponerPremio("12 en orden: Bici, - x11.");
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
        expect(linea.textContent).toBe(`${dice}${lang === "es" ? "Premio" : "Prize"} 1`);
        (document.getElementById("prize") as HTMLInputElement).value = "🎁".repeat(40);
        m.vaciarLugares();
        expect(linea.textContent).toBe("");
      }
    } finally {
      vi.useRealTimers();
    }
  });

  it("el nombre de un orden de turnos o de un Amigo secreto entra en el sello y sigue diciendo qué es", async () => {
    const { paraElSello } = await import("./premios");
    expect(paraElSello("Turnos de limpieza")).toBe("Turnos de limpieza");
    expect(paraElSello(`Turnos: ${"獎".repeat(52)}`)).toBe("Turnos…");
    expect(paraElSello(`Amigo secreto ${"🎁".repeat(45)}`)).toBe("Amigo secreto…");
    // El monto no se pierde: sin dónde cortar queda vacío, y va el nombre de siempre del modo.
    expect(paraElSello(`Turnos ${"獎".repeat(50)} 1 Bs`)).toBe("");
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
    localStorage.setItem("tinkazo.history.testnet", '[7,null,{"prize":3},{"prize":"2 en orden: x, y.","premios":[1]}]');
    sessionStorage.setItem("tinkazo.premios-por-sellar", '["x",3]');
    const m = await campos(["Bici", "Termo"]);
    expect(m.premioActual()).toBe("1.er premio: Bici, 2.º premio: Termo");
    expect(m.lugaresDeMeta("x")).toBeNull();
  });
});
