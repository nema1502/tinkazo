// @vitest-environment node
import { describe, expect, it } from "vitest";
import { COSAS, ESTANTES, nombreDe, SIN_DIBUJO } from "./catalogo";
import { cualPremio } from "./cual";
import { DIBUJOS, type Dibujo } from "./dibujos";
import ejemplos from "./ejemplos.json";
import { conMonto, etiquetaDeMonto, llevaMonto, montoDe, MONTOS, type ConMonto } from "./montos";

const PREMIOS = Object.keys(DIBUJOS) as Dibujo[];
const IDIOMAS = ["es", "en"] as const;
const CON_MONTO = Object.keys(MONTOS) as ConMonto[];

describe("el catálogo", () => {
  it("son cinco estantes, y cada dibujo está en uno solo", () => {
    expect(ESTANTES.map((e) => e.nombre.es)).toEqual(["Merch", "Plata", "Tecno", "Salidas", "Casa"]);
    expect(ESTANTES.map((e) => e.nombre.en)).toEqual(["Merch", "Money", "Tech", "Outings", "Home"]);
    const cosas = ESTANTES.flatMap((e) => Object.keys(e.cosas));
    expect(new Set(cosas).size).toBe(cosas.length);
    expect([...cosas].sort()).toEqual([...PREMIOS].sort());
    for (const e of ESTANTES) expect(e.cosas).toHaveProperty(e.dibujo);
  });

  const visibles = IDIOMAS.flatMap((l) => [
    ...PREMIOS.map((d) => [l, nombreDe(d, l)] as const),
    ...ESTANTES.map((e) => [l, e.nombre[l]] as const),
    ...CON_MONTO.flatMap((d) => MONTOS[d][l].flatMap((m) => [[l, conMonto(d, l, m)], [l, etiquetaDeMonto(d, m, l)]] as const)),
  ]);

  it("nada de lo que se lee suena a juego por plata ni a alcohol o tabaco", () => {
    for (const [, texto] of visibles) expect(texto).not.toMatch(/rifa|raffle|loter|boleto|ticket|apuest|\bbet|gambl|casino|bingo|vino|wine|cerveza|beer|cigar|tabaco|tobacco/i);
  });

  it("los nombres son cortos y limpios, y en inglés van sin tildes", () => {
    for (const [l, texto] of visibles) {
      expect(texto.length).toBeLessThanOrEqual(24);
      expect(texto).toBe(texto.trim());
      expect(texto).not.toMatch(/[;«»]/);
      if (l === "en") expect(texto).toMatch(/^[\x20-\x7e]+$/);
    }
    for (const l of IDIOMAS) expect(new Set(PREMIOS.map((d) => nombreDe(d, l))).size).toBe(PREMIOS.length);
  });
});

describe("qué dibujo le toca a lo que se escribe", () => {
  it.each(PREMIOS)("el nombre de %s encuentra su dibujo en los dos idiomas", (cual) => {
    for (const l of IDIOMAS) for (const texto of [nombreDe(cual, l), nombreDe(cual, l).toUpperCase(), `3 ${nombreDe(cual, l)}`, `  ${nombreDe(cual, l)}  x2`]) expect(cualPremio(texto, l), texto).toBe(cual);
  });

  it.each(IDIOMAS)("cada palabra de la lista en %s encuentra su dibujo, y también en mayúsculas o con un número adelante", (l) => {
    for (const [destino, cosa] of [...Object.entries(COSAS), ["sorpresa", SIN_DIBUJO] as const]) {
      const propias = (l === "es" ? cosa[0] : cosa[1]).split("|");
      const palabras = `${(cosa === SIN_DIBUJO ? propias[0] : propias[1]) ?? ""} ${cosa[2] ?? ""}`.trim();
      if (!palabras) continue;
      for (const p of palabras.split(" ")) {
        const texto = p.replace("?", "").split("_").join(" ");
        expect(p, "sin tildes ni mayúsculas").toMatch(/^\??[a-z$€_]+$/);
        for (const t of [texto, texto.toUpperCase(), `2 ${texto}`]) expect(cualPremio(t, l), `${t} en ${l}`).toBe(destino);
        // El plural, donde lo tiene.
        if (/[aeiou]$/.test(texto) && !texto.includes(" ")) expect(cualPremio(`${texto}s`, l), `${texto}s en ${l}`).toBe(destino);
      }
    }
  });

  const escritos = Object.entries(ejemplos).flatMap(([cual, textos]) => textos.map((t) => [t, cual] as const));

  it(`acierta los ${escritos.length} premios de ejemplo, escritos como los escribe la gente, con la pantalla en cualquier idioma`, () => {
    expect(escritos.length).toBeGreaterThanOrEqual(150);
    expect(new Set(escritos.map(([t]) => t)).size).toBe(escritos.length);
    const fallas = escritos.flatMap(([t, va]) => IDIOMAS.flatMap((l) => (cualPremio(t, l) === va ? [] : [`${t} (${l}): va ${va} y dio ${cualPremio(t, l)}`])));
    expect(fallas).toEqual([]);
  });

  it("los ejemplos cubren todos los dibujos", () => {
    expect(Object.keys(ejemplos).sort()).toEqual([...PREMIOS].sort());
  });

  it("como se dice en cada país", () => {
    for (const t of ["Polera", "Remera", "Playera", "Camiseta", "Franela", "Polo"]) expect(cualPremio(t)).toBe("polera");
    for (const t of ["Lapicera", "Lapicero", "Bolígrafo", "Birome", "Esfero", "Pluma"]) expect(cualPremio(t)).toBe("lapicera");
    for (const t of ["Torta", "Pastel", "Tarta", "Queque", "Bizcocho"]) expect(cualPremio(t)).toBe("torta");
    for (const t of ["Buzo", "Polerón", "Sudadera", "Canguro"]) expect(cualPremio(t)).toBe("buzo");
    for (const t of ["Parlante", "Bocina", "Altavoz"]) expect(cualPremio(t)).toBe("parlante");
  });

  it("en español manda lo primero y en inglés lo último", () => {
    expect(cualPremio("Mochila para laptop")).toBe("mochila");
    expect(cualPremio("Laptop backpack")).toBe("mochila");
    expect(cualPremio("Cargador de celular")).toBe("cargador");
    expect(cualPremio("Phone charger")).toBe("cargador");
    expect(cualPremio("Photo with the speaker")).toBe("foto");
    expect(cualPremio("Taza con stickers")).toBe("taza");
  });

  it("una palabra con dos sentidos sigue al idioma en que está escrito, y si no se sabe, al de la pantalla", () => {
    expect(cualPremio("Notebook HP", "es")).toBe("laptop");
    expect(cualPremio("Notebook HP", "en")).toBe("libreta");
    expect(cualPremio("Notebook and pen", "es")).toBe("libreta");
  });

  it("los diminutivos son lo mismo en chico", () => {
    expect(["Gorrito", "Tacita", "Llaverito", "Bolsita", "Cafecito", "Librito"].map((t) => cualPremio(t))).toEqual(["gorra", "taza", "llavero", "bolsa", "cafe", "libro"]);
  });

  it("el porcentaje es un descuento, salvo que hable de otra cosa", () => {
    for (const t of ["20%", "20% off", "30 % en tu compra", "2x1"]) expect(cualPremio(t), t).toBe("descuento");
    expect(cualPremio("Polera 100% algodón")).toBe("polera");
    expect(cualPremio("Beca del 100%")).toBe("curso");
  });

  it("no encuentra una palabra adentro de otra", () => {
    for (const t of ["Famoso", "Chatarra", "Pintura", "Capital", "Tela", "Penumbra"]) expect(cualPremio(t), t).toBe("sorpresa");
  });

  it("el alcohol, el tabaco y el juego por plata van con la caja sorpresa, aunque nombren otra cosa", () => {
    for (const t of ["Botella de vino", "Copa de cerveza", "Bottle of wine", "Wine bottle", "Boleto de lotería", "Entrada al casino"]) expect(cualPremio(t), t).toBe("sorpresa");
  });

  it("lo vacío, lo raro y lo larguísimo no fallan", () => {
    for (const t of ["", "   ", "???", "\u{1F381}", "постер", "賞品", "constructor", "__proto__", "toString"]) expect(cualPremio(t), t).toBe("sorpresa");
    expect(cualPremio(`${"a".repeat(20_000)} taza`)).toBe("taza");
    expect(cualPremio(`${"1 ".repeat(20_000)}taza`)).toBe("taza");
    expect(cualPremio(`\u{1F3C6} Taza \u{1F3C6}`)).toBe("taza");
  });
});

describe("los montos", () => {
  it("los llevan cuatro premios, en el estante de la plata", () => {
    expect(PREMIOS.filter(llevaMonto).sort()).toEqual(Object.keys(ESTANTES[1]?.cosas ?? {}).sort());
  });

  it("en español van en bolivianos y en inglés en dólares, como los escribe una persona", () => {
    expect(conMonto("usdc", "es", 20)).toBe("20 USDC");
    expect(conMonto("vale", "es", 100)).toBe("Vale de Bs 100");
    expect(conMonto("efectivo", "es", 200)).toBe("Bs 200 en efectivo");
    expect(conMonto("descuento", "es", 30)).toBe("30% de descuento");
    expect(conMonto("usdc", "en", 20)).toBe("20 USDC");
    expect(conMonto("vale", "en", 50)).toBe("$50 gift card");
    expect(conMonto("efectivo", "en", 20)).toBe("$20 cash");
    expect(conMonto("descuento", "en", 30)).toBe("30% off");
  });

  it.each(CON_MONTO)("%s: cada monto conserva su dibujo y se reconoce al volver", (cual) => {
    for (const l of IDIOMAS) {
      const montos = MONTOS[cual][l];
      expect([...montos].sort((a, b) => a - b)).toEqual(montos);
      expect(conMonto(cual, l)).toBe(conMonto(cual, l, montos[1]));
      for (const m of montos) {
        const nombre = conMonto(cual, l, m);
        for (const pantalla of IDIOMAS) expect(cualPremio(nombre, pantalla), nombre).toBe(cual);
        expect(montoDe(cual, ` ${nombre} `, l)).toBe(m);
      }
      expect(montoDe(cual, "Lo que haya", l)).toBeUndefined();
    }
  });
});
