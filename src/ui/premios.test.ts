import { describe, expect, it } from "vitest";
import { isTurnPrize } from "../modos/turnos";
import { T } from "../i18n";
import {
  MAX_META,
  MAX_RECIENTES,
  agregarReciente,
  alternar,
  armarMeta,
  cuantoSobra,
  etiquetaDeLugar,
  esElegido,
  lugaresDeMeta,
  opciones,
  primerLugarQueNoEntra,
  recortar,
} from "./premios";

describe("premios: los recientes", () => {
  it("el último va primero y no se repite aunque cambie la mayúscula o los espacios", () => {
    expect(agregarReciente(["Libro", "Polera"], "  stickers ")).toEqual(["stickers", "Libro", "Polera"]);
    expect(agregarReciente(["Libro", "Polera"], "polera")).toEqual(["polera", "Libro"]);
    expect(agregarReciente(["Libro"], "LIBRO   ")).toEqual(["LIBRO"]);
  });

  it("no pasa del máximo: se va el más viejo", () => {
    const lleno = ["a", "b", "c", "d"];
    expect(lleno).toHaveLength(MAX_RECIENTES);
    expect(agregarReciente(lleno, "e")).toEqual(["e", "a", "b", "c"]);
  });

  it("un premio vacío no cambia nada", () => {
    expect(agregarReciente(["Libro"], "")).toEqual(["Libro"]);
    expect(agregarReciente(["Libro"], "   ")).toEqual(["Libro"]);
  });

  it("espacios dobles por dentro se juntan, como se van a leer", () => {
    expect(agregarReciente([], "Licencia   de  JetBrains")).toEqual(["Licencia de JetBrains"]);
  });

  it("un premio armado por lugares se guarda y se ofrece con sus marcas, y se sigue leyendo por lugares", () => {
    const armado = armarMeta(["Termo", "Bici", "Entrada Nº 5"], "es");
    const [guardado] = agregarReciente([], armado);
    expect(guardado).toBe(armado);
    expect(lugaresDeMeta(guardado ?? "")?.map((l) => [l.lugar, l.premio])).toEqual([
      [1, "Termo"],
      [2, "Bici"],
      [3, "Entrada Nº 5"],
    ]);
    expect(opciones([], [armado])[0]?.texto).toBe(armado);
  });
});

describe("premios: lo que se ofrece", () => {
  it("primero los recientes y después los sugeridos", () => {
    expect(opciones(["Polera", "Libro"], ["Termo"])).toEqual([
      { texto: "Termo", reciente: true },
      { texto: "Polera", reciente: false },
      { texto: "Libro", reciente: false },
    ]);
  });

  it("si un reciente coincide con un sugerido queda una sola vez, como reciente", () => {
    expect(opciones(["Polera", "Libro"], ["libro"])).toEqual([
      { texto: "libro", reciente: true },
      { texto: "Polera", reciente: false },
    ]);
  });

  it("sin recientes son solo los sugeridos, y sin nada no hay nada", () => {
    expect(opciones(["Polera"], [])).toEqual([{ texto: "Polera", reciente: false }]);
    expect(opciones([], [])).toEqual([]);
  });

  it("ignora los vacíos", () => {
    expect(opciones(["", "  "], ["", "Libro"])).toEqual([{ texto: "Libro", reciente: true }]);
  });
});

describe("premios: elegir y desmarcar", () => {
  it("está elegido el que dice el cuadro, sin importar mayúsculas ni espacios", () => {
    expect(esElegido("Libro", "libro")).toBe(true);
    expect(esElegido("  libro  ", "Libro")).toBe(true);
    expect(esElegido("Libro de Stellar", "Libro")).toBe(false);
  });

  it("con el cuadro vacío no está elegido ninguno", () => {
    expect(esElegido("", "")).toBe(false);
    expect(esElegido("   ", "Libro")).toBe(false);
  });

  it("tocar uno lo pone; tocarlo otra vez lo saca; tocar otro lo cambia", () => {
    expect(alternar("", "Libro")).toBe("Libro");
    expect(alternar("Libro", "Libro")).toBe("");
    expect(alternar("Libro", "Polera")).toBe("Polera");
    expect(alternar("algo escrito a mano", "Libro")).toBe("Libro");
  });

  it("el cuadro admite 60 caracteres: un premio largo se corta sin partir una letra", () => {
    expect(recortar("x".repeat(80))).toHaveLength(60);
    expect(recortar("Libro")).toBe("Libro");
    // Un emoji vale una letra, no dos.
    expect(Array.from(recortar("🦙".repeat(70)))).toHaveLength(60);
  });
});

describe("premios: un premio por lugar", () => {
  it("con un solo lugar con premio queda tal cual, como el campo único de siempre", () => {
    expect(armarMeta(["Termo"], "es")).toBe("Termo");
    expect(armarMeta(["Termo"], "en")).toBe("Termo");
    // Los lugares sin texto no se nombran: con uno solo, el sello es el de siempre.
    expect(armarMeta(["", "Termo"], "es")).toBe("Termo");
    expect(armarMeta(["", "  "], "es")).toBe("");
    expect(armarMeta([], "es")).toBe("");
  });

  it("un solo premio se sella como se escribió: sin cambiar sus signos ni los espacios de adentro", () => {
    // Antes del campo por lugar el sello era el cuadro sin los espacios de las puntas, nada más.
    expect(armarMeta(["Entrada Nº 5"], "es")).toBe("Entrada Nº 5");
    expect(armarMeta(["  Polera  talle M "], "es")).toBe("Polera  talle M");
    expect(armarMeta(["", "1ª fila"], "es")).toBe("1ª fila");
  });

  it("con varios lugares cada premio conserva sus signos, solo sin espacios de más", () => {
    // El texto sellado no cambia: «Nº», «m²», «½» y la «º» suelta se ven en el cartel como se escribieron.
    expect(armarMeta(["Entrada Nº 5", "Terreno  200 m²", "Torta ½ kilo", "Termo 2º"], "es")).toBe(
      "1.er premio: Entrada Nº 5, 2.º premio: Terreno 200 m², 3.er premio: Torta ½ kilo, 4.º premio: Termo 2º",
    );
  });

  it("un premio que trae un rótulo escrito a mano no se lee después como otro lugar", () => {
    const meta = armarMeta(["Bici", "Termo 3º premio: Libro"], "es");
    expect(lugaresDeMeta(meta)).toEqual([
      { lugar: 1, premio: "Bici" },
      { lugar: 2, premio: "Termo 3o premio: Libro" },
    ]);
  });

  it("con varios lugares, cada premio con su rótulo, en el idioma en que se sella", () => {
    expect(armarMeta(["Bici", "Termo"], "es")).toBe("1.er premio: Bici, 2.º premio: Termo");
    expect(armarMeta(["Bici", "Termo", "Libro"], "es")).toBe("1.er premio: Bici, 2.º premio: Termo, 3.er premio: Libro");
    expect(armarMeta(["Bici", "Termo", "Libro"], "en")).toBe("1st prize: Bici, 2nd prize: Termo, 3rd prize: Libro");
  });

  it("un lugar que se dejó vacío no se nombra, y el que sigue conserva su número", () => {
    expect(armarMeta(["Bici", "", "Libro"], "es")).toBe("1.er premio: Bici, 3.er premio: Libro");
  });

  it("los premios con comas y con números quedan enteros", () => {
    const meta = armarMeta(["Polera (talle M), 2 unidades", "Kit con 3 stickers"], "es");
    expect(meta).toBe("1.er premio: Polera (talle M), 2 unidades, 2.º premio: Kit con 3 stickers");
    expect(lugaresDeMeta(meta)).toEqual([
      { lugar: 1, premio: "Polera (talle M), 2 unidades" },
      { lugar: 2, premio: "Kit con 3 stickers" },
    ]);
  });

  it("todo entra en los 160 caracteres que admite meta: el lugar que no cabe se queda fuera", () => {
    expect(MAX_META).toBe(160);
    const meta = armarMeta(["x".repeat(80), "x".repeat(80), "x".repeat(80)], "es");
    expect(Array.from(meta).length).toBeLessThanOrEqual(160);
    expect(meta.startsWith("1.er premio: ")).toBe(true);
    // Un premio solo que no cabe se corta, como se cortaba el del campo único.
    expect(Array.from(armarMeta(["y".repeat(200)], "es")).length).toBe(160);
  });

  it("lo armado pesa 160 bytes como mucho, como mide el contrato, aunque traiga tildes", () => {
    // Tres premios de 38 letras con dos tildes: 156 letras pero 163 bytes con los tres. El 3.er no entra.
    const premio = "Auriculares inalámbricos con micrófono";
    const meta = armarMeta([premio, premio, premio], "es");
    expect(new TextEncoder().encode(meta).length).toBeLessThanOrEqual(160);
    expect(lugaresDeMeta(meta)?.map((l) => l.lugar)).toEqual([1, 2]);
    expect(primerLugarQueNoEntra([premio, premio, premio], "es")).toBe(3);
  });

  it("dice cuál es el primer lugar que no entra: con cinco premios de 21 letras, el 5.º", () => {
    const premios = Array.from({ length: 5 }, () => "Auriculares Bluetooth");
    expect(primerLugarQueNoEntra(premios, "es")).toBe(5);
    expect(primerLugarQueNoEntra(premios.slice(0, 4), "es")).toBeNull();
  });

  it("cuando entran todos no hay ningún lugar fuera", () => {
    expect(primerLugarQueNoEntra(["Bici", "Termo", "Libro"], "es")).toBeNull();
    expect(primerLugarQueNoEntra(["", ""], "es")).toBeNull();
    expect(primerLugarQueNoEntra(["x".repeat(60)], "es")).toBeNull();
  });

  it("un premio solo que pesa más de 160 bytes tampoco entra, y se corta sin partir una letra", () => {
    // 41 emojis son 164 bytes: el contrato los rechazaría.
    expect(primerLugarQueNoEntra(["🦙".repeat(41)], "es")).toBe(1);
    expect(armarMeta(["🦙".repeat(41)], "es")).toBe("🦙".repeat(40));
  });

  it("ida y vuelta: lo armado se lee de vuelta lugar por lugar", () => {
    expect(lugaresDeMeta(armarMeta(["Bici", "Termo", "Libro"], "es"))).toEqual([
      { lugar: 1, premio: "Bici" },
      { lugar: 2, premio: "Termo" },
      { lugar: 3, premio: "Libro" },
    ]);
    // El formato lo reconocen los dos idiomas: lo sellado en uno se lee en el otro.
    expect(lugaresDeMeta(armarMeta(["Bici", "Termo"], "en"))).toEqual([
      { lugar: 1, premio: "Bici" },
      { lugar: 2, premio: "Termo" },
    ]);
    expect(lugaresDeMeta("1st prize: Bici, 2nd prize: Termo")).toEqual([
      { lugar: 1, premio: "Bici" },
      { lugar: 2, premio: "Termo" },
    ]);
    expect(lugaresDeMeta(armarMeta(["Bici", "", "Libro"], "es"))).toEqual([
      { lugar: 1, premio: "Bici" },
      { lugar: 3, premio: "Libro" },
    ]);
  });

  it("un meta que no sigue el formato se lee tal cual: los sorteos de antes no cambian", () => {
    expect(lugaresDeMeta("Termo")).toBeNull();
    expect(lugaresDeMeta("Turnos de limpieza")).toBeNull();
    expect(lugaresDeMeta("Polera (talle M), 2 unidades")).toBeNull();
    // Un premio que nombra los premios sin ser el texto del sello: no es el formato.
    expect(lugaresDeMeta("Gana el 1.er premio: una bici")).toBeNull();
    expect(lugaresDeMeta("1.er premio: Bici")).toBeNull();
    expect(lugaresDeMeta("1.er premio: Bici, 2.º premio: ")).toBeNull();
    expect(lugaresDeMeta("otro texto 1.er premio: Bici, 2.º premio: Termo")).toBeNull();
  });

  it("los rótulos de cada lugar, en los dos idiomas", () => {
    expect(etiquetaDeLugar(1, "es")).toBe("1.er premio");
    expect(etiquetaDeLugar(2, "es")).toBe("2.º premio");
    expect(etiquetaDeLugar(3, "es")).toBe("3.er premio");
    expect(etiquetaDeLugar(4, "es")).toBe("4.º premio");
    expect(etiquetaDeLugar(1, "en")).toBe("1st prize");
    expect(etiquetaDeLugar(2, "en")).toBe("2nd prize");
    expect(etiquetaDeLugar(3, "en")).toBe("3rd prize");
    expect(etiquetaDeLugar(4, "en")).toBe("4th prize");
    expect(etiquetaDeLugar(11, "en")).toBe("11th prize");
    expect(etiquetaDeLugar(12, "en")).toBe("12th prize");
    expect(etiquetaDeLugar(21, "en")).toBe("21st prize");
  });

  it("con turnos el nombre de siempre no se toca y se sigue reconociendo", () => {
    // En el modo de turnos no se ofrecen los campos por lugar: el cuadro queda solo, y el modo lo maneja otro módulo.
    expect(armarMeta(["Turnos de limpieza"], "es")).toBe("Turnos de limpieza");
    expect(isTurnPrize(armarMeta(["Turnos de limpieza"], "es"))).toBe(true);
    expect(isTurnPrize(armarMeta(["Turns"], "en"))).toBe(true);
    expect(isTurnPrize("Turnstile")).toBe(false);
  });

  it("los textos nuevos existen en los dos idiomas, con sus reglas de escritura", () => {
    for (const l of ["es", "en"] as const) {
      expect(typeof T[l].prizeLugar).toBe("function");
      expect(typeof T[l].prizeLugarPh).toBe("string");
      expect(typeof T[l].prizeSugerencias).toBe("function");
      expect(T[l].prizeLugar(1)).toMatch(/premio|prize/);
      expect(T[l].prizeLugarPh as string).not.toMatch(/[\u00ab\u00bb;\u00b7]/);
      for (const k of [1, 2, 3]) {
        const texto = T[l].prizeSugerencias(k);
        expect(texto).toContain(T[l].prizeLugar(k));
        expect(texto).not.toMatch(/[\u00ab\u00bb;\u00b7\u2014\u2013\u2190-\u21ff]/);
        if (l === "en") expect(texto).toMatch(/^[\x00-\x7f]+$/);
      }
    }
    expect(T.es.prizeLugar(2)).toBe("2.º premio");
    expect(T.en.prizeLugar(2)).toBe("2nd prize");
  });

  it("el aviso de que no entran existe en los dos idiomas, corto y sin palabras técnicas", () => {
    for (const l of ["es", "en"] as const) {
      for (const varios of [true, false]) {
        const texto = T[l].prizeNoEntran(varios);
        expect(texto.length).toBeGreaterThan(0);
        expect(texto.length).toBeLessThanOrEqual(80);
        expect(texto).not.toMatch(/[\u00ab\u00bb;\u00b7!\u2014]|byte|caracter|character|contrat|contract/i);
      }
    }
  });

  it("dice cuántas letras borrar del final del campo marcado para que entre", () => {
    expect(cuantoSobra(["Bici", "Termo", "Libro"], "es")).toBe(0);
    expect(cuantoSobra(["x".repeat(200)], "es")).toBe(40);
    // El primero entra (93 bytes); del segundo, de 80 letras, hay que borrar 48 para que entren los tres.
    expect(cuantoSobra(["x".repeat(80), "x".repeat(80), "Libro"], "es")).toBe(48);
    // Cada eñe pesa dos bytes y cuenta como una letra: 90 eñes son 180 bytes y hay que quitar diez letras.
    expect(cuantoSobra(["ñ".repeat(90)], "es")).toBe(10);
    expect(T.es.prizeSobran(123, true, 2)).toBe("Sobran 123 letras en el 2.º premio.");
    expect(T.es.prizeSobran(1, false)).toBe("Sobra 1 letra.");
    expect(T.en.prizeSobran(1, true, 2)).toBe("2nd prize: 1 letter over.");
    expect(T.en.prizeSobran(123, false)).toBe("123 letters over.");
    // Con varios premios el aviso nombra el lugar marcado. Con uno solo no habla de lugares.
    expect(T.es.prizeNoEntran(true, 3)).toBe("No entra el 3.er premio. Acortalo para poder sellar.");
    expect(T.en.prizeNoEntran(true, 3)).toBe("The 3rd prize does not fit. Shorten it to seal.");
    expect(T.es.prizeNoEntran(false, 1)).not.toMatch(/1\.er/);
    expect(T.es.prizeNoEntranOtros(true, 3)).toBe("No alcanza con acortar el 3.er premio. Acortá los otros para poder sellar.");
    expect(T.en.prizeNoEntranOtros(true, 3)).toBe("Shortening the 3rd prize is not enough. Shorten the others to seal.");
    for (const l of ["es", "en"] as const) {
      for (const varios of [true, false]) {
        const textos = [T[l].prizeNoEntran(varios, 12), T[l].prizeNoEntranOtros(varios, 12), T[l].prizeSobran(123, varios, 12)];
        for (const texto of textos) {
          expect(texto.length).toBeLessThanOrEqual(80);
          expect(texto).not.toMatch(/[\u00ab\u00bb;\u00b7!\u2014]|byte|caracter|character|contrat|contract/i);
        }
      }
    }
  });
});

describe("premios: los textos", () => {
  it("hay sugeridos en los dos idiomas, sin repetir ni pasarse del cuadro", () => {
    for (const l of ["es", "en"] as const) {
      const lista = T[l].prizeSugeridos;
      expect(Array.isArray(lista)).toBe(true);
      const v = lista as string[];
      expect(v.length).toBeGreaterThanOrEqual(6);
      expect(v.length).toBeLessThanOrEqual(10);
      expect(new Set(v.map((x) => x.toLocaleLowerCase())).size).toBe(v.length);
      expect(v.every((x) => x.length > 0 && x.length <= 60)).toBe(true);
    }
  });

  it("nada que huela a casino ni a plata: son cosas que se regalan en un evento", () => {
    // Tampoco un boleto: al lado de un sorteo, un premio que se llama así hace pensar en una rifa.
    const prohibidas = /dinero|efectivo|cash|bono|apuesta|bet|jackpot|casino|loter|ticket|boleto|rifa|raffle/i;
    for (const l of ["es", "en"] as const) {
      for (const p of T[l].prizeSugeridos as string[]) expect(p).not.toMatch(prohibidas);
    }
  });
});
