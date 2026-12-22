import { describe, expect, it } from "vitest";
import "../i18n";
import type { DatosDeFoto } from "../ui/foto";
import { planCampanaCuadrada, planCampanaVertical } from "./campana";
import { type Caso, casosDeCampana, casosDeResultado, DE_45_LETRAS, type Extras, PALABRA_LARGA } from "./casos-de-prueba";
import { medidorDePrueba } from "./letra-de-prueba";
import { colorDeLaMarca } from "./marca";
import { contraste, type Pieza, type Plan } from "./medir";
import { nombreBreve } from "./nombres";
import { type Foto, PISO, PISO_DEL_NOMBRE, PISO_DEL_PREMIO, planCuadrada, planVertical } from "./resultado";

/**
 * Mide todos los casos de la foto, en los dos idiomas, en las dos formas y con dos letras: la de una compu y una un 12 % más ancha,
 * por la de otro teléfono. Falla si un texto se sale de su lugar o pisa a otro, si una letra baja del piso, o si un nombre se corta.
 */

const EXTRAS: Extras = { logo: { t: "image/png", b: "" }, deEmpresa: { tipo: "image/png", datos: "" } };
const LETRAS = [["la letra de una compu", medidorDePrueba()], ["una letra más ancha", medidorDePrueba(1.12)]] as const;
type Texto = Extract<Pieza, { tipo: "texto" }>;

/** Un logo de comunidad va de 1 a 3 a 3 a 1 (`validarLogo`): los dos extremos, uno alto y uno casi cuadrado. */
const LOGOS = [3, 1.28, 0.5, 1 / 3];

/** La foto con sus logos ya medidos: el de comunidad con esa proporción y uno de empresa apaisado. */
function medida({ empresa, logo, ...f }: DatosDeFoto, proporcion = 1.28): Foto {
  return {
    ...f,
    ...(empresa ? { empresa: { nombre: empresa.nombre, color: colorDeLaMarca(empresa.color), ...(empresa.logo ? { logo: { proporcion: 3, claro: false } } : {}) } } : {}),
    ...(logo ? { logo: proporcion } : {}),
  };
}

const textos = (p: Plan): Texto[] => p.piezas.filter((x): x is Texto => x.tipo === "texto");
const de = (p: Plan, que: Texto["que"]): Texto[] => textos(p).filter((t) => t.que === que);
/** Los nombres como se leen: los renglones seguidos, y una palabra partida con guion, entera. */
const leidos = (p: Plan): string => de(p, "nombre").map((t) => t.texto).join(" ").replace(/- /g, "");

/** Dónde está la tinta de cada pieza que no es un fondo. */
interface Tinta {
  que: string;
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}
function tintas(p: Plan): Tinta[] {
  return p.piezas.flatMap((x): Tinta[] => {
    switch (x.tipo) {
      // De la altura de una mayúscula hasta la línea de base: las colas y las tildes de dos renglones vecinos sí se pueden cruzar.
      case "texto":
        return [{ que: `${x.que} ${x.texto}`, x0: x.x, x1: x.x + x.ancho, y0: x.y - x.tam * 0.72, y1: x.y }];
      case "persona":
        return [{ que: "persona", x0: x.x - x.alto * 0.85, x1: x.x, y0: x.y - x.alto, y1: x.y }];
      case "qr":
        return [{ que: "qr", x0: x.x, x1: x.x + x.lado, y0: x.y, y1: x.y + x.lado }];
      case "logo":
        return [{ que: "logo", x0: x.x, x1: x.x + x.w, y0: x.y, y1: x.y + x.h }];
      case "lugar":
        return [{ que: "lugar", x0: x.x, x1: x.x + x.alto * 0.76, y0: x.y, y1: x.y + x.alto }];
      default:
        return [];
    }
  });
}

/** Lo que vale para cualquier foto. `margen` es el de los costados; `arriba` y `abajo`, entre dónde va todo. */
function revisar(p: Plan, margen: number, arriba: number, abajo: number): void {
  for (const t of textos(p)) {
    expect(t.texto, t.que).not.toMatch(/…|\.\.\./);
    expect(t.texto.trim(), t.que).not.toBe("");
    // "y 18 más" con la letra del premio, nunca con la de la fecha: reenviada en un chat tiene que leerse cuántos faltan.
    const piso = t.que === "nombre" || t.que === "numero" ? PISO_DEL_NOMBRE : t.que === "tinkazo" ? 36 : t.que === "mas" ? 44 : PISO;
    expect(t.tam, `${t.que}: ${t.texto}`).toBeGreaterThanOrEqual(piso);
  }
  const ts = tintas(p);
  for (const t of ts) {
    expect(t.x0, t.que).toBeGreaterThanOrEqual(margen - 0.5);
    expect(t.x1, t.que).toBeLessThanOrEqual(p.w - margen + 0.5);
    expect(t.y0, t.que).toBeGreaterThanOrEqual(arriba);
    expect(t.y1, t.que).toBeLessThanOrEqual(abajo);
  }
  ts.forEach((a, i) => {
    for (const b of ts.slice(i + 1)) {
      const seTocan = a.x0 < b.x1 - 0.5 && b.x0 < a.x1 - 0.5 && a.y0 < b.y1 && b.y0 < a.y1;
      expect(seTocan, `${a.que} y ${b.que}`).toBe(false);
    }
  });
}

/** Lo que se lleva cada uno, también el premio de cada fila de un evento, se lee en chiquito: nunca con la letra de la fecha. */
function alMenos44(p: Plan): void {
  for (const t of de(p, "premio")) expect(t.tam, t.texto).toBeGreaterThanOrEqual(PISO_DEL_PREMIO);
}

/** Cada nombre que tiene que estar, entero o con su primer nombre y su primer apellido, y en su orden. */
function estan(p: Plan, caso: Caso): void {
  const dice = leidos(p);
  let desde = 0;
  for (const nombre of caso.nombres) {
    const donde = [nombre, nombreBreve(nombre)].map((n) => dice.indexOf(n, desde)).filter((i) => i >= 0);
    expect(donde.length, `${nombre} en ${dice}`).toBeGreaterThan(0);
    desde = Math.min(...donde);
  }
}

describe.each(LETRAS)("con %s", (_letra, medir) => {
  describe.each(["es", "en"] as const)("en %s", (lang) => {
    const casos = Object.entries(casosDeResultado(lang, EXTRAS));

    it.each(casos)("la cuadrada: %s", (_n, caso) => {
      for (const conQr of [true, false]) {
        const p = planCuadrada(medir, medida(caso.foto), conQr);
        expect([p.w, p.h]).toEqual([1080, 1080]);
        revisar(p, 72, 20, 1072);
        estan(p, caso);
        expect(p.piezas.filter((x) => x.tipo === "qr")).toHaveLength(conQr ? 1 : 0);
        // El medio no se mete en la banda de abajo.
        for (const t of textos(p)) if (["titulo", "nombre", "premio", "mas"].includes(t.que)) expect(t.y + t.tam * 0.24, t.texto).toBeLessThanOrEqual(820);
        alMenos44(p);
      }
    });

    it.each(casos)("la vertical: %s", (_n, caso) => {
      const p = planVertical(medir, medida(caso.foto));
      expect([p.w, p.h]).toEqual([1080, 1920]);
      revisar(p, 64, 250, 1670);
      estan(p, caso);
      alMenos44(p);
      expect(p.piezas.some((x) => x.tipo === "qr")).toBe(false);
    });

    describe.each(LOGOS)("con un logo de comunidad de %s de ancho por cada alto", (proporcion) => {
      it.each(casos.filter(([, c]) => c.foto.logo))("nada baja del piso ni se pisa: %s", (_n, caso) => {
        const f = medida(caso.foto, proporcion);
        for (const p of [planCuadrada(medir, f, true), planCuadrada(medir, f, false)]) revisar(p, 72, 20, 1072);
        const vertical = planVertical(medir, f);
        revisar(vertical, 64, 250, 1670);
        // El logo conserva su forma, y también uno apaisado al lado del QR se ve: nunca de menos de 48 px de alto.
        for (const p of [planCuadrada(medir, f, true), vertical]) {
          const logo = p.piezas.find((x) => x.tipo === "logo");
          if (logo?.tipo !== "logo") throw new Error("sin logo");
          expect(Math.abs(logo.w / logo.h / proporcion - 1)).toBeLessThan(0.03);
          expect(logo.h).toBeGreaterThanOrEqual(48);
        }
        for (const p of [planCuadrada(medir, f, true), vertical]) expect(de(p, "fecha").map((t) => t.texto).join(", ")).toBe(`${f.fecha}, ${f.entre}`);
      });
    });

    it.each(Object.entries(casosDeCampana(lang, EXTRAS)))("la campaña: %s", (_n, { empresa, ...d }) => {
      const f = { ...d, empresa: { nombre: empresa.nombre, color: colorDeLaMarca(empresa.color), ...(empresa.logo ? { logo: { proporcion: 3, claro: false } } : {}) } };
      for (const [p, margen, arriba, abajo] of [[planCampanaCuadrada(medir, f), 72, 20, 1072], [planCampanaVertical(medir, f), 64, 250, 1670]] as const) {
        revisar(p, margen, arriba, abajo);
        expect(p.piezas.some((x) => x.tipo === "qr")).toBe(false);
        for (const [que, dice] of [["marca", f.empresa.nombre], ["premio", f.premio], ["horas", f.cuando.join(" ")], ["lugar", f.lugar]] as const) {
          expect(de(p, que).map((t) => t.texto).join(" ")).toBe(dice);
        }
      }
    });
  });
});

describe("el orden de lectura: de lejos se lee quién ganó", () => {
  const medir = medidorDePrueba();
  const casos = casosDeResultado("es", EXTRAS);
  const fotos = (caso: string): Plan[] => {
    const f = medida((casos[caso] as Caso).foto);
    return [planCuadrada(medir, f, true), planVertical(medir, f)];
  };
  const mayor = (p: Plan, ...que: Array<Texto["que"]>): number => Math.max(0, ...textos(p).filter((t) => que.includes(t.que)).map((t) => t.tam));

  it("el nombre de una persona es por lejos lo más grande", () => {
    for (const caso of ["uno", "prueba", "sin-sello", "logo", "empresa", "evento-de-uno"]) {
      for (const p of fotos(caso)) expect(mayor(p, "nombre"), caso).toBeGreaterThan(2 * mayor(p, "titulo", "premio", "marca", "tinkazo", "direccion", "fecha"));
    }
  });

  it("las medidas del nombre: corto, de 45 letras y tres completos", () => {
    const tam = (caso: string): number[] => fotos(caso).map((p) => mayor(p, "nombre"));
    expect(tam("uno")[0]).toBeGreaterThanOrEqual(220);
    expect(tam("uno")[1]).toBeGreaterThanOrEqual(200);
    expect(tam("nombre-de-45")[0]).toBeGreaterThanOrEqual(128);
    expect(tam("nombre-de-45")[1]).toBeGreaterThanOrEqual(112);
    for (const t of tam("tres-completos")) expect(t).toBeGreaterThanOrEqual(75);
  });

  it("un nombre de 45 letras va entero, en tres renglones que no terminan en de ni en los", () => {
    for (const p of fotos("nombre-de-45")) {
      const renglones = de(p, "nombre").map((t) => t.texto);
      expect(renglones).toEqual(["María Fernanda", "de los Ángeles", "Justiniano Peña"]);
      expect(renglones.join(" ")).toBe(DE_45_LETRAS);
    }
  });

  it("el nombre largo de una no achica a los demás", () => {
    for (const caso of ["cinco", "por-lugar-largos"]) for (const p of fotos(caso)) expect(mayor(p, "nombre"), caso).toBeGreaterThanOrEqual(64);
  });

  it("solo una palabra que no entra se parte, con guion y en pedazos parejos", () => {
    for (const p of fotos("palabra-larga")) {
      const renglones = de(p, "nombre").map((t) => t.texto);
      expect(renglones).toHaveLength(2);
      expect(renglones[0]).toMatch(/-$/);
      expect(renglones.join("").replace("-", "")).toBe(PALABRA_LARGA);
    }
    for (const [caso, c] of Object.entries(casos)) {
      if (caso.includes("palabra-larga")) continue;
      for (const p of fotos(caso)) for (const t of textos(p)) expect(t.texto, `${caso} ${c.nombres[0]}`).not.toMatch(/\S-$/);
    }
  });

  it("con muchos dice cuántos ganaron, nombra a los primeros y dice cuántos faltan", () => {
    for (const p of fotos("muchos")) {
      expect(de(p, "titulo").map((t) => t.texto).join(" ")).toBe("Ganaron 24 personas");
      const vistos = de(p, "numero").length;
      expect(vistos).toBeGreaterThanOrEqual(6);
      expect(de(p, "mas").map((t) => t.texto)).toEqual([`y ${24 - vistos} más`]);
    }
  });

  it("un orden de turnos muestra los primeros ocho con su número, y cuántos faltan", () => {
    for (const p of fotos("turnos")) {
      expect(de(p, "numero").map((t) => t.texto)).toEqual(["1", "2", "3", "4", "5", "6", "7", "8"]);
      expect(de(p, "mas").map((t) => t.texto)).toEqual(["y 4 más"]);
      expect(de(p, "titulo").map((t) => t.texto)).toEqual(["Orden de turnos"]);
    }
  });

  it("diez personas con un solo premio no son turnos: en la vertical van las diez con su número, y no las primeras ocho", () => {
    const [cuadrada, vertical] = fotos("diez-sin-saber-de-quien");
    if (!cuadrada || !vertical) throw new Error("sin fotos");
    expect(de(vertical, "numero").map((t) => t.texto)).toEqual(["1", "2", "3", "4", "5", "6", "7", "8", "9", "10"]);
    expect(de(vertical, "mas")).toEqual([]);
    // La cuadrada no tiene alto para diez con una letra que se lea: nombra a los que entran y dice cuántos faltan.
    const vistos = de(cuadrada, "numero").length;
    expect(vistos).toBeGreaterThanOrEqual(6);
    expect(de(cuadrada, "mas").map((t) => t.texto)).toEqual([`y ${10 - vistos} más`]);
  });

  it("con premio por lugar, cada premio va debajo de su nombre", () => {
    for (const p of fotos("por-lugar")) {
      const orden = textos(p).filter((t) => t.que === "nombre" || t.que === "premio").sort((a, b) => a.y - b.y).map((t) => t.texto).join(" ");
      expect(orden).toBe("Gabriela Flores Televisor Beto Mamani Termo María José Gutiérrez Libro");
    }
  });

  it("en la de una empresa, Ganó está mucho más cerca del nombre que de la marca", () => {
    for (const caso of ["empresa", "empresa-marca-larga", "empresa-con-logo"]) {
      for (const p of fotos(caso)) {
        const [gano] = de(p, "titulo"), [nombre] = de(p, "nombre"), marca = de(p, "marca").at(-1);
        if (!gano || !nombre || !marca) throw new Error(caso);
        const abajoDeLaMarca = p.h === 1080 ? 164 : marca.y;
        const alNombre = nombre.y - nombre.tam * 0.72 - gano.y, aLaMarca = gano.y - gano.tam * 0.72 - abajoDeLaMarca;
        expect(alNombre, caso).toBeLessThan(aLaMarca + gano.tam * 0.3);
        expect(gano.x).toBe(nombre.x);
      }
    }
  });

  it("todo se lee: cada texto se distingue de su fondo", () => {
    for (const caso of Object.keys(casos)) {
      for (const p of fotos(caso)) {
        for (const t of textos(p)) {
          // El fondo es la última caja pintada antes del texto que lo tiene adentro.
          const debajo = p.piezas.slice(0, p.piezas.indexOf(t)).filter((x) => (x.tipo === "caja" || x.tipo === "muesca") && t.x >= x.x && t.x < x.x + x.w && t.y - 4 >= x.y && t.y - 4 < x.y + x.h).at(-1);
          if (!debajo || !("color" in debajo)) throw new Error(t.texto);
          expect(contraste(t.color, debajo.color), `${caso}: ${t.texto}`).toBeGreaterThanOrEqual(4.5);
        }
      }
    }
  });
});

describe("lo que se lee en chiquito", () => {
  const medir = medidorDePrueba();
  const fotos = (lang: "es" | "en", caso: string): Plan[] => {
    const f = medida((casosDeResultado(lang, EXTRAS)[caso] as Caso).foto);
    return [planCuadrada(medir, f, true), planVertical(medir, f)];
  };

  it("en un evento, un sorteo con muchas personas dice cuántas ganaron, sin una lista con comas, y al pie se cuentan sorteos", () => {
    for (const [lang, rotulo, ganaron, mas] of [["es", "Ganaron", "10 personas", /^y \d+ sorteos? más$/], ["en", "Winners", "10 people", /^and \d+ more draws?$/]] as const) {
      for (const p of fotos(lang, "evento-largo")) {
        const dice = leidos(p);
        expect(de(p, "titulo").map((t) => t.texto), lang).toContain(rotulo);
        expect(dice, lang).toContain(ganaron);
        expect(dice, lang).not.toContain("Beto");
        expect(dice.split(" ").filter((x) => x === "Gabriela"), lang).toHaveLength(1);
        const pie = de(p, "mas").map((t) => t.texto);
        expect(pie, lang).toHaveLength(1);
        expect(pie[0], lang).toMatch(mas);
      }
    }
  });

  it("el sorteo de un evento hecho sin sello lleva la etiqueta adelante de su premio, en el mismo renglón", () => {
    for (const [lang, chica] of [["es", "Sin sello"], ["en", "No seal"]] as const) {
      for (const p of fotos(lang, "evento-largo")) {
        const [etiqueta] = de(p, "etiqueta").filter((t) => t.texto === chica);
        const premio = de(p, "premio").find((t) => t.texto === "Mochila");
        if (!etiqueta || !premio) throw new Error(lang);
        expect(Math.abs(etiqueta.y - premio.y), lang).toBeLessThan(premio.tam * 0.3);
        expect(etiqueta.x, lang).toBeLessThan(premio.x);
        // La etiqueta del título dice De prueba, al lado del rótulo Ganaron.
        expect(de(p, "etiqueta").map((t) => t.texto), lang).toContain(lang === "es" ? "De prueba" : "Test");
      }
    }
  });

  it("un evento dice Ganaron debajo de su nombre, y Ganó si ganó una sola persona", () => {
    for (const [lang, caso, rotulo] of [["es", "evento", "Ganaron"], ["en", "evento", "Winners"], ["es", "evento-de-uno", "Ganó"], ["en", "evento-de-uno", "Winner"]] as const) {
      for (const p of fotos(lang, caso)) {
        const titulos = de(p, "titulo").sort((a, b) => a.y - b.y).map((t) => t.texto);
        expect(titulos, `${lang} ${caso}`).toEqual(["Meetup de diciembre", rotulo]);
        // Y va pegado a los nombres, entre el título y el primero.
        const [primero] = de(p, "nombre");
        const [, r] = de(p, "titulo").sort((a, b) => a.y - b.y);
        const [titulo] = de(p, "titulo").sort((a, b) => a.y - b.y);
        if (!primero || !r || !titulo) throw new Error(caso);
        expect(r.y, caso).toBeLessThan(primero.y);
        // El nombre del evento es el contexto: más chico que Ganaron.
        expect(titulo.tam, caso).toBeLessThan(r.tam);
      }
    }
  });

  it("el pie de un evento dice sorteo en singular cuando falta uno solo", () => {
    for (const lang of ["es", "en"] as const) {
      const f = casosDeResultado(lang, EXTRAS)["evento-largo"]?.foto;
      expect(f?.masDeUno).toBe(lang === "es" ? "y 1 sorteo más" : "and 1 more draw");
      expect(f?.mas).toBe(lang === "es" ? "y {n} sorteos más" : "and {n} more draws");
    }
  });

  it("y 18 más va con la letra del premio, también cuando hay un premio al pie", () => {
    for (const caso of ["muchos", "turnos"]) {
      for (const p of fotos("es", caso)) {
        const mas = de(p, "mas"), premio = de(p, "premio");
        expect(mas.length, caso).toBeGreaterThan(0);
        for (const m of mas) for (const x of premio) expect(m.tam, caso).toBeGreaterThanOrEqual(x.tam);
      }
    }
  });

  it("quien ganó dos veces: la cuenta va en el rótulo y el nombre queda limpio", () => {
    for (const [lang, rotulo] of [["es", "Ganó 2 veces"], ["en", "Won twice"]] as const) {
      for (const p of fotos(lang, "gano-dos-veces")) {
        expect(de(p, "titulo").map((t) => t.texto).join(" "), lang).toBe(rotulo);
        expect(leidos(p), lang).toBe("Ana Quispe");
      }
    }
  });
});

describe("el lugar de la persona que ganó", () => {
  const medir = medidorDePrueba();
  it("se para sobre el borde de abajo, del mismo alto en casi todos, y si no queda lugar no va", () => {
    const casos = casosDeResultado("es", EXTRAS);
    const en = (caso: string): Array<Extract<Pieza, { tipo: "persona" }>> => {
      const f = medida((casos[caso] as Caso).foto);
      return [planCuadrada(medir, f, true), planVertical(medir, f)].flatMap((p) => p.piezas.filter((x) => x.tipo === "persona"));
    };
    expect(en("uno").map((x) => x.alto)).toEqual([168, 210]);
    expect(en("uno").map((x) => x.y)).toEqual([820, 1498]);
    // Sin premio, un nombre en dos renglones se achica un poco y le deja su esquina.
    expect(en("sin-premio-en-dos-renglones")).toHaveLength(2);
    // Uno que llena el ancho con la letra más grande sube y la deja abajo: la llama no se va según lo que mida el apellido.
    expect(en("sin-premio-ancho")).toHaveLength(2);
    // Un premio que necesita el ancho entero, y la foto de una empresa, van sin ella.
    expect(en("premio-de-60")).toEqual([]);
    expect(en("empresa")).toEqual([]);
    for (const caso of Object.keys(casos)) for (const x of en(caso)) expect(x.alto, caso).toBeGreaterThanOrEqual(130);
  });
});
