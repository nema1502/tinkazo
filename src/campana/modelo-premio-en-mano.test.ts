import { describe, expect, it } from "vitest";
import { leerTextoDeCampana } from "../../workers/sala/src/campana";
import { leerCampana } from "./modelo";

/**
 * El premio en mano en la lectura del sitio: qué se entrega, escrito en español y en inglés, en lugar de un monto. Solo va con
 * identidad persona y con todos los premios en "0". La sala lee el mismo campo y los casos compartidos tienen que recibir la
 * misma respuesta en las dos lecturas, también con texto invisible, sustitutos sueltos y emojis en el tope.
 */

const CIERRA = 1764356400000;

const base = (): Record<string, unknown> => ({
  v: 1,
  evento: "e7k2m9",
  red: "testnet",
  estado: "abierta",
  empresa: { nombre: "Empresa de ejemplo", logo: null, color: "verde" },
  lugar: { es: "Evento de ejemplo", en: "Sample event" },
  zona: "America/La_Paz",
  premios: ["400000000"],
  abre_ms: 1764331200000,
  cierra_ms: CIERRA,
  sorteo_ms: 1764365400000,
  recibir_hasta_ms: 1779917400000,
  entrada: "google",
  pasos: [],
  bases: { es: "Bases", en: "Rules" },
  anotadas: 37,
  contrato: null,
  promo: null,
  comprobante: null,
});

const EN_MANO = { es: "Auriculares", en: "Headphones" };
/** Una campaña de personas con premio en mano: identidad persona, el premio escrito y todos los montos en cero. */
const MANO = { identidad: "persona", premio_en_mano: EN_MANO, premios: ["0", "0", "0"] };

const delSitio = (cambios: Record<string, unknown>) => leerCampana({ ...base(), ...cambios });
/** Lo que dice la sala del mismo texto, con la hora justo antes del cierre. */
const delaSala = (cambios: Record<string, unknown>) => leerTextoDeCampana(JSON.stringify({ ...base(), ...cambios }), CIERRA - 1);

function campoDelSitio(cambios: Record<string, unknown>): string {
  const lectura = delSitio(cambios);
  if (lectura.ok) throw new Error("se esperaba un error");
  return lectura.campo;
}

describe("leerCampana con premio en mano", () => {
  it("sin el campo, la campaña es la de siempre y no lleva la clave", () => {
    const lectura = delSitio({});
    expect(lectura.ok).toBe(true);
    if (!lectura.ok) return;
    expect(Object.keys(lectura.campana)).not.toContain("premioEnMano");
    expect(lectura.campana.premios).toEqual([400000000n]);
  });

  it("con identidad persona y todos los premios en 0, lee el premio escrito y los montos en cero", () => {
    const lectura = delSitio(MANO);
    expect(lectura.ok).toBe(true);
    if (!lectura.ok) return;
    expect(lectura.campana.premioEnMano).toEqual(EN_MANO);
    expect(lectura.campana.premios).toEqual([0n, 0n, 0n]);
    expect(lectura.campana.identidad).toBe("persona");
  });

  it("el premio en mano sin identidad persona falla en premio_en_mano", () => {
    expect(campoDelSitio({ premio_en_mano: EN_MANO, premios: ["0"] })).toBe("premio_en_mano");
    expect(campoDelSitio({ ...MANO, identidad: "cuenta" })).toBe("premio_en_mano");
    expect(campoDelSitio({ ...MANO, identidad: null })).toBe("premio_en_mano");
  });

  it("el premio en mano con montos en dólares falla en premios", () => {
    expect(campoDelSitio({ ...MANO, premios: ["400000000"] })).toBe("premios");
    expect(campoDelSitio({ ...MANO, premios: ["0", "100000"] })).toBe("premios");
    expect(campoDelSitio({ ...MANO, premios: ["00"] })).toBe("premios");
  });

  it("premios en 0 sin premio en mano fallan: no habría qué mostrar", () => {
    expect(campoDelSitio({ identidad: "persona", premios: ["0"] })).toBe("premios");
    expect(campoDelSitio({ premios: ["0"] })).toBe("premios");
  });

  it("una campaña de personas con montos, sin premio en mano, se lee como hoy", () => {
    const lectura = delSitio({ identidad: "persona" });
    expect(lectura.ok).toBe(true);
    if (!lectura.ok) return;
    expect(lectura.campana.identidad).toBe("persona");
    expect(Object.keys(lectura.campana)).not.toContain("premioEnMano");
  });

  it("el premio escrito va de 1 a 60 puntos de código en cada idioma", () => {
    expect(delSitio({ ...MANO, premio_en_mano: { es: "a", en: "b" } }).ok).toBe(true);
    expect(delSitio({ ...MANO, premio_en_mano: { es: "a".repeat(60), en: "b".repeat(60) } }).ok).toBe(true);
    expect(delSitio({ ...MANO, premio_en_mano: { es: "\u{1F381}".repeat(60), en: "b" } }).ok).toBe(true);
    for (const malo of [
      { es: "", en: "Headphones" },
      { es: "Auriculares", en: "" },
      { es: "a".repeat(61), en: "Headphones" },
      { es: "Auriculares", en: "b".repeat(61) },
      { es: "\u{1F381}".repeat(61), en: "Headphones" },
    ]) {
      expect(campoDelSitio({ ...MANO, premio_en_mano: malo }), JSON.stringify(malo)).toBe("premio_en_mano");
    }
  });

  it("rechaza un premio que no tiene ningún carácter visible", () => {
    for (const premio of ["\u{2800}", "\u{FE0F}", "\u{2028}", "\u{00A0} \u{2800}"]) {
      expect(
        campoDelSitio({ ...MANO, premio_en_mano: { es: premio, en: "Headphones" } }),
        `es ${JSON.stringify(premio)}`,
      ).toBe("premio_en_mano");
      expect(
        campoDelSitio({ ...MANO, premio_en_mano: { es: "Auriculares", en: premio } }),
        `en ${JSON.stringify(premio)}`,
      ).toBe("premio_en_mano");
    }
  });

  it("saca una mitad de emoji suelta al leer, sin dejar la campaña sin abrir, y deja el emoji entero", () => {
    const leido = (premio: Record<string, string>): unknown => {
      const lectura = delSitio({ ...MANO, premio_en_mano: premio });
      return lectura.ok ? lectura.campana.premioEnMano : lectura.campo;
    };
    expect(leido({ es: "\uD83DAuriculares", en: "Headphones" })).toEqual({ es: "Auriculares", en: "Headphones" });
    expect(leido({ es: "Auriculares\uDE00", en: "Headphones\uD83D" })).toEqual({ es: "Auriculares", en: "Headphones" });
    expect(leido({ es: "\u{1F381}", en: "\u{1F381}" })).toEqual({ es: "\u{1F381}", en: "\u{1F381}" });
    // Firmado con la regla anterior: 60 unidades de UTF-16 con emojis (30 puntos) y una mitad suelta justo en el tope.
    const treinta = "\u{1F381}".repeat(30);
    expect(leido({ es: treinta, en: treinta })).toEqual({ es: treinta, en: treinta });
    const justo = `${"x".repeat(58)}\uD83D\u{1F381}`.slice(0, 60);
    expect(leido({ es: justo, en: "Headphones" })).toEqual({ es: "x".repeat(58), en: "Headphones" });
    for (const premio of ["\uD83D", "\uDE00", "\uD83D "]) {
      expect(campoDelSitio({ ...MANO, premio_en_mano: { es: premio, en: "Headphones" } }), JSON.stringify(premio)).toBe(
        "premio_en_mano",
      );
    }
  });

  it("de 1 a 10 premios, como siempre", () => {
    expect(delSitio({ ...MANO, premios: Array(10).fill("0") }).ok).toBe(true);
    expect(campoDelSitio({ ...MANO, premios: Array(11).fill("0") })).toBe("premios");
    expect(campoDelSitio({ ...MANO, premios: [] })).toBe("premios");
  });
});

describe("el sitio y la sala leen igual el premio en mano", () => {
  const casos: [string, Record<string, unknown>][] = [
    ["premio en mano completo", MANO],
    ["un solo premio", { ...MANO, premios: ["0"] }],
    ["diez premios", { ...MANO, premios: Array(10).fill("0") }],
    ["once premios", { ...MANO, premios: Array(11).fill("0") }],
    ["un solo caracter en cada idioma", { ...MANO, premio_en_mano: { es: "a", en: "b" } }],
    ["sesenta caracteres", { ...MANO, premio_en_mano: { es: "a".repeat(60), en: "b".repeat(60) } }],
    ["sesenta y uno en español", { ...MANO, premio_en_mano: { es: "a".repeat(61), en: "b" } }],
    ["sesenta y uno en inglés", { ...MANO, premio_en_mano: { es: "a", en: "b".repeat(61) } }],
    ["sesenta emojis", { ...MANO, premio_en_mano: { es: "\u{1F381}".repeat(60), en: "\u{1F381}".repeat(60) } }],
    ["sesenta y un emojis", { ...MANO, premio_en_mano: { es: "\u{1F381}".repeat(61), en: "b" } }],
    ["solo espacio braille", { ...MANO, premio_en_mano: { es: "\u{2800}", en: "b" } }],
    ["solo selector de emoji", { ...MANO, premio_en_mano: { es: "a", en: "\u{FE0F}" } }],
    ["solo separador de línea", { ...MANO, premio_en_mano: { es: "\u{2028}", en: "b" } }],
    ["sustituto alto suelto", { ...MANO, premio_en_mano: { es: "\uD83DAuriculares", en: "b" } }],
    ["sustituto bajo suelto", { ...MANO, premio_en_mano: { es: "a", en: "Headphones\uDE00" } }],
    ["solo un sustituto suelto", { ...MANO, premio_en_mano: { es: "\uD83D", en: "b" } }],
    ["sesenta unidades de la regla anterior con emojis", { ...MANO, premio_en_mano: { es: "\u{1F381}".repeat(30), en: "b" } }],
    ["español vacío", { ...MANO, premio_en_mano: { es: "", en: "b" } }],
    ["inglés vacío", { ...MANO, premio_en_mano: { es: "a", en: "" } }],
    ["solo espacios en español", { ...MANO, premio_en_mano: { es: "   ", en: "b" } }],
    ["solo espacios en inglés", { ...MANO, premio_en_mano: { es: "a", en: " " } }],
    ["un salto de línea", { ...MANO, premio_en_mano: { es: "a\nb", en: "c" } }],
    ["un carácter de control", { ...MANO, premio_en_mano: { es: "a", en: "b\u0000c" } }],
    ["un carácter que no se ve", { ...MANO, premio_en_mano: { es: "a​b", en: "c" } }],
    ["sin el idioma inglés", { ...MANO, premio_en_mano: { es: "a" } }],
    ["con un número en lugar de texto", { ...MANO, premio_en_mano: { es: 1, en: "b" } }],
    ["un texto suelto", { ...MANO, premio_en_mano: "Auriculares" }],
    ["una lista", { ...MANO, premio_en_mano: ["Auriculares", "Headphones"] }],
    ["nulo", { ...MANO, premio_en_mano: null }],
    ["sin identidad", { premio_en_mano: EN_MANO, premios: ["0"] }],
    ["identidad cuenta", { ...MANO, identidad: "cuenta" }],
    ["identidad desconocida", { ...MANO, identidad: "Persona" }],
    ["identidad nula", { ...MANO, identidad: null }],
    ["con un monto en dólares", { ...MANO, premios: ["400000000"] }],
    ["con un monto de un centavo", { ...MANO, premios: ["100000"] }],
    ["con un cero escrito 00", { ...MANO, premios: ["00"] }],
    ["con un cero y un monto", { ...MANO, premios: ["0", "400000000"] }],
    ["persona con montos y sin premio en mano", { identidad: "persona" }],
    ["la campaña de siempre", {}],
  ];

  for (const [nombre, cambios] of casos) {
    it(`${nombre}: las dos lecturas dicen lo mismo`, () => {
      const sitio = delSitio(cambios);
      const sala = delaSala(cambios);
      expect(sitio.ok, `sitio ${sitio.ok ? "acepta" : sitio.campo}, sala ${sala.ok ? "acepta" : sala.campo}`).toBe(sala.ok);
      if (!sitio.ok && !sala.ok) expect(sitio.campo).toBe(sala.campo);
    });
  }

  it("una campaña de personas con premio en mano que se acepta lleva lo mismo en las dos", () => {
    const sitio = delSitio(MANO);
    const sala = delaSala(MANO);
    expect(sitio.ok && sala.ok).toBe(true);
    if (sitio.ok && sala.ok) {
      expect(sitio.campana.identidad).toBe("persona");
      expect(sala.identidad).toBe("persona");
      expect(sitio.campana.premios.length).toBe(sala.premios);
    }
  });
});

describe("lo firmado con la regla anterior sigue abriendo y lo nuevo se firma estricto", () => {
  const conMitad = { ...MANO, premio_en_mano: { es: "\uD83DAuriculares", en: "Headphones\uDE00" } };
  const treintaEmojis = { ...MANO, premio_en_mano: { es: "\u{1F381}".repeat(30), en: "\u{1F381}".repeat(30) } };

  it("un premio firmado con una mitad suelta se abre en el sitio y en la sala, ya limpio en el sitio", () => {
    const sitio = delSitio(conMitad);
    expect(sitio.ok && sitio.campana.premioEnMano).toEqual({ es: "Auriculares", en: "Headphones" });
    expect(delaSala(conMitad).ok).toBe(true);
  });

  it("uno de 60 unidades con emojis se abre en las dos lecturas", () => {
    expect(delSitio(treintaEmojis).ok).toBe(true);
    expect(delaSala(treintaEmojis).ok).toBe(true);
  });

  it("lo que se firma por primera vez no acepta la mitad suelta, pero sí los 60 emojis", () => {
    const alFirmar = (cambios: Record<string, unknown>) => leerTextoDeCampana(JSON.stringify({ ...base(), ...cambios }), CIERRA - 1, true);
    expect(alFirmar(conMitad)).toEqual({ ok: false, motivo: "forma", campo: "premio_en_mano" });
    expect(alFirmar(treintaEmojis).ok).toBe(true);
    expect(alFirmar({ ...MANO, premio_en_mano: { es: "\u{1F381}".repeat(60), en: "b" } }).ok).toBe(true);
  });
});
