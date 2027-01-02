import { describe, expect, it } from "vitest";
import "../i18n";
import { fotoDeEvento, fotoDeSorteo } from "../ui/compartir";
import type { DatosDeFoto } from "../ui/foto";
import { planCampanaCuadrada, planCampanaVertical } from "./campana";
import { type Caso, casosDeCampana, casosDeResultado, COMUNES, conEnteros, DE_45_LETRAS, EN_EL_MEDIO, EVENTO_DE_60, type Extras, PALABRA_LARGA, VALES } from "./casos-de-prueba";
import { logoEnLaCuadrada, PISO_DEL_LOGO } from "./lugar-del-logo";
import { medidorDePrueba } from "./letra-de-prueba";
import { colorDeLaMarca } from "./marca";
import { LUGAR, medidas } from "../personajes/figuras";
import { MARCO } from "./escena";
import { COLOR, contraste, type Figura, type Pieza, type Plan } from "./medir";
import { nombreBreve } from "./nombres";
import { caraDe, type Foto, PISO, PISO_DE_UNO_LARGO, PISO_DEL_NOMBRE, PISO_DEL_PREMIO, planCuadrada, planVertical } from "./resultado";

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
function medida({ empresa, logo, idioma: _idioma, ...f }: DatosDeFoto, proporcion = 1.28): Foto {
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
      case "premio":
        return [{ que: `el dibujo de ${x.premio}`, x0: x.x + x.lado / 18, x1: x.x + (x.lado * 17) / 18, y0: x.y + x.lado / 6, y1: x.y + (x.lado * 5) / 6 }];
      case "llama":
        return [{ que: "llama", x0: x.x, x1: x.x + x.lado, y0: x.y, y1: x.y + x.lado }];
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
    // Un premio larguísimo pierde lo que repite de los demás (`sinLoQueRepite`). Nada más se corta.
    if (t.que !== "premio") expect(t.texto, t.que).not.toMatch(/…|\.\.\./);
    expect(t.texto.trim(), t.que).not.toBe("");
    // "y 18 más" con la letra del premio, nunca con la de la fecha: reenviada en un chat tiene que leerse cuántos faltan.
    // Un nombre que ni en su forma breve entra se achica solo él. La letra de los demás no baja de su piso.
    const piso = t.que === "nombre" ? PISO_DE_UNO_LARGO : t.que === "numero" ? PISO_DEL_NOMBRE : t.que === "tinkazo" ? 36 : t.que === "mas" ? 40 : t.que === "premio" ? PISO_DEL_PREMIO : t.que === "etiqueta" ? 30 : PISO;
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

const figuras = (p: Plan): Figura[] => p.piezas.filter((x): x is Figura => x.tipo === "figura");
/** Quienes salen en la foto, sin el público. */
const protagonistas = (p: Plan): Figura[] => figuras(p).filter((x) => x.tono === "gana" || x.tono === "claro");

/** La placa: la caja más grande de color, donde van los nombres. */
const placaDe = (p: Plan): Extract<Pieza, { tipo: "caja" }> => {
  const placa = p.piezas.filter((x): x is Extract<Pieza, { tipo: "caja" }> => x.tipo === "caja" && x.w === p.w && (x.color === COLOR.oro || x.color === COLOR.crema)).at(-1);
  if (!placa) throw new Error("sin placa");
  return placa;
};

/**
 * Lo que cumple la gente de cualquier foto: entera adentro, con la cara a la vista (ni otra persona, ni el premio de otra, ni un texto,
 * ni la placa la tapan) y con algo en las manos si las levanta.
 */
function revisarLaGente(p: Plan): void {
  const gente = protagonistas(p), placa = placaDe(p);
  expect(gente.length).toBeGreaterThan(0);
  gente.forEach((g, i) => {
    const cara = caraDe(g), marco = MARCO[g.nivel][g.gesto === "gana" ? "gana" : "quieta"];
    expect(g.x - (marco.ancho / 2) * g.celda, g.nombre).toBeGreaterThanOrEqual(-4 * g.celda);
    expect(g.x + (marco.ancho / 2) * g.celda, g.nombre).toBeLessThanOrEqual(p.w + 4 * g.celda);
    expect(cara.x, g.nombre).toBeGreaterThanOrEqual(0);
    expect(cara.x + cara.w, g.nombre).toBeLessThanOrEqual(p.w);
    expect(cara.y + cara.h, `${g.nombre} y la placa`).toBeLessThanOrEqual(placa.y);
    expect(g.gesto === "gana", g.nombre).toBe(!!g.premio);
    expect(Number.isInteger(g.celda)).toBe(true);
    // Las que se pintan después pueden taparla: su cuerpo desde los hombros, sus manos y lo que levanta.
    for (const otra of gente.slice(i + 1)) {
      const o = caraDe(otra), alto = (otra.nivel === "grande" ? 91 : 35) * otra.celda, lado = (otra.nivel === "grande" ? 16 : 8) * otra.celda;
      const cajas = [o, ...(otra.premio ? [{ x: otra.x - lado, y: otra.y - alto, w: 2 * lado, h: alto - (o.h + (otra.y - o.y - o.h)) }] : [])];
      for (const c of cajas) expect(c.x < cara.x + cara.w && cara.x < c.x + c.w && c.y < cara.y + cara.h && cara.y < c.y + c.h, `${otra.nombre} tapa a ${g.nombre}`).toBe(false);
    }
    for (const t of textos(p)) expect(t.x < cara.x + cara.w && cara.x < t.x + t.ancho && t.y - t.tam < cara.y + cara.h && cara.y < t.y, `${t.texto} sobre ${g.nombre}`).toBe(false);
  });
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
        revisar(p, 56, 20, 1072);
        estan(p, caso);
        expect(p.piezas.filter((x) => x.tipo === "qr")).toHaveLength(conQr ? 1 : 0);
        // Los nombres terminan adentro de la placa, y el QR no le pisa ninguno.
        const placa = placaDe(p);
        for (const t of textos(p)) if (["nombre", "premio", "mas"].includes(t.que)) expect(t.y + t.tam * 0.24, t.texto).toBeLessThanOrEqual(placa.y + placa.h);
        revisarLaGente(p);
      }
    });

    it.each(casos)("la vertical: %s", (_n, caso) => {
      const p = planVertical(medir, medida(caso.foto));
      expect([p.w, p.h]).toEqual([1080, 1920]);
      revisar(p, 64, 250, 1670);
      estan(p, caso);
      revisarLaGente(p);
      expect(p.piezas.some((x) => x.tipo === "qr")).toBe(false);
    });

    describe.each(LOGOS)("con un logo de comunidad de %s de ancho por cada alto", (proporcion) => {
      it.each(casos.filter(([, c]) => c.foto.logo))("nada baja del piso ni se pisa: %s", (_n, caso) => {
        const f = medida(caso.foto, proporcion);
        for (const p of [planCuadrada(medir, f, true), planCuadrada(medir, f, false)]) revisar(p, 56, 20, 1072);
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

describe("con grupos de nombre largo", () => {
  it.each(LETRAS)("se nombran los dos, en las dos fotos, con %s", (_, medir) => {
    for (const ganadores of [
      ["Asociación de Artesanas y Artesanos Virgen de Copacabana", "Cooperativa de Ahorro y Crédito Jesús Nazareno del Sur"],
      ["Fraternidad Folklórica y Cultural Caporales San Simón", "Restaurante y Pensión Familiar Doña Zoila de la Plaza"],
      ["Asociación de Artesanas y Artesanos Virgen de Copacabana", "Ana Quispe"],
    ]) for (const premio of ["", "Una mochila", "Una canasta familiar con vino, quesos y un vale de la tienda"]) {
      const f = medida(fotoDeSorteo("es", { enlace: "", total: 60, premio, fecha: 1_797_400_000, numero: "278", red: "mainnet", gente: ganadores, ganadores }));
      for (const p of [planCuadrada(medir, f, true), planVertical(medir, f)]) {
        expect(de(p, "mas"), `${ganadores} ${premio}`).toEqual([]);
        for (const g of ganadores) expect(leidos(p)).toContain(g.split(" ")[0]);
        // Dos nombres se leen de lejos: el entero en letra chica no le gana a uno corto que se lee grande.
        for (const t of de(p, "nombre")) expect(t.tam, `${ganadores} ${premio}`).toBeGreaterThanOrEqual(70);
      }
    }
  });
});

describe("nadie sale más chico que antes por decir mejor quién es", () => {
  const medir = medidorDePrueba();
  const fotos = (ganadores: string[], premio: string): Plan[] => {
    const f = medida(fotoDeSorteo("es", { enlace: "", total: 60, premio, fecha: 1_797_400_000, numero: "278", red: "mainnet", gente: ganadores, ganadores }));
    return [planCuadrada(medir, f, true), planVertical(medir, f)];
  };
  it("de una empresa se lee su nombre, nunca solo su razón social", () => {
    for (const empresa of ["Empresa Constructora Los Andes S.R.L.", "Empresa Constructora Los Andes S. R. L.", "Constructora Los Andes Ltda."]) for (const premio of ["", "Una mochila"])
      for (const p of fotos([empresa, "Ana Paz"], premio)) expect(leidos(p)).toMatch(/Andes/);
  });
  it("seis grupos de nombre largo", () => {
    const seis = ["Restaurante y Pensión Familiar Doña Zoila de la Plaza", "La Fraternidad de los Caporales de San Simón", "Familia Quispe Mamani Condori Flores", "Club Deportivo Social y Cultural Los Tigres de Achumani", "Comunidad de Desarrolladores de Software Libre de Cochabamba", "Unidad Educativa Técnico Humanístico Simón Bolívar"];
    // Lo que medía el más chico con la regla anterior, en la cuadrada y en la vertical.
    for (const [premio, ...antes] of [["", 54, 52], ["Una mochila", 48, 48]] as const) fotos(seis, premio).forEach((p, i) => {
      expect(Math.min(...de(p, "nombre").map((t) => t.tam)), `${premio} ${i}`).toBeGreaterThanOrEqual(antes[i] ?? 0);
      expect(leidos(p)).toMatch(/Caporales/);
    });
  });
  it("con un apellido que también es nombre en el medio, la letra de los demás no baja", () => {
    const seis = ["Juan Flores Mamani", "María Gutiérrez Rojas", "Nora Paz Choque", "Ana Laura Quispe", "Maximiliano Cruz Villarroel", "Beto Rojas"];
    for (const premio of ["", "Una mochila"]) for (const p of fotos(seis, premio)) {
      const tam = (x: string): number => de(p, "nombre").find((t) => t.texto.startsWith(x))?.tam ?? 0;
      for (const x of ["Juan Flores", "Nora Paz", "Ana L", "Beto Rojas"]) expect(tam(x), `${x} ${premio}`).toBeGreaterThanOrEqual(60);
      expect(tam("Maximiliano Cruz"), premio).toBeGreaterThanOrEqual(44);
    }
  });
});

describe("el nombre del evento en la foto de un sorteo (#854)", () => {
  const medir = medidorDePrueba(), casos = casosDeResultado("es", EXTRAS);
  const pie = (p: Plan): Pieza[] => p.piezas.filter((x) => x.tipo === "logo" || (x.tipo === "texto" && x.que === "fecha"));

  it("va entero arriba, y el logo y la fecha quedan como sin él, con cualquier logo", () => {
    for (const [caso, evento] of [["con-evento-y-logo", "Sorteo del 24 de diciembre"], ["con-evento-largo-y-logo", EVENTO_DE_60]] as const) for (const proporcion of [...LOGOS, 1, 4]) {
      const { evento: _nombre, ...sin } = (casos[caso] as Caso).foto, f = medida((casos[caso] as Caso).foto, proporcion), otra = medida(sin, proporcion);
      for (const plan of [(x: Foto) => planCuadrada(medir, x, true), (x: Foto) => planVertical(medir, x)]) {
        expect(textos(plan(f)).filter((t) => t.que === "titulo").map((t) => t.texto).join(" ")).toContain(evento);
        expect(pie(plan(f))).toEqual(pie(plan(otra)));
      }
    }
  });

  it("el logo no baja de su piso, por poco lugar que dejen la fecha y entre cuántos", () => {
    for (const proporcion of [...LOGOS, 1, 4]) for (const tope of [-80, 0, 20]) {
      const l = logoEnLaCuadrada(proporcion, tope);
      expect(l.h, `${proporcion} con ${tope}`).toBeGreaterThanOrEqual(PISO_DEL_LOGO - 1);
      expect(Math.abs(l.w / l.h / proporcion - 1)).toBeLessThan(0.05);
    }
  });
});

describe("de lejos se lee quién ganó", () => {
  const medir = medidorDePrueba();
  const casos = casosDeResultado("es", EXTRAS);
  const fotos = (caso: string, lang: "es" | "en" = "es"): Plan[] => {
    const f = medida(((lang === "es" ? casos : casosDeResultado(lang, EXTRAS))[caso] as Caso).foto);
    return [planCuadrada(medir, f, true), planVertical(medir, f)];
  };
  const mayor = (p: Plan, ...que: Array<Texto["que"]>): number => Math.max(0, ...textos(p).filter((t) => que.includes(t.que)).map((t) => t.tam));

  it("en la de una campaña lo más grande es el premio, también al lado de una marca corta", () => {
    const base = Object.values(casosDeCampana("es", EXTRAS))[0];
    if (!base) throw new Error("sin casos");
    const largos = ["Una cena para dos personas en el restaurante La Casona", "Un año de café gratis en cualquiera de nuestras sucursales, para 3 personas", "Un fin de semana para dos personas con desayuno y paseo en bote incluidos"];
    for (const nombre of ["Kusi", "Alcancía Andina", "Cooperativa de Ahorro Jesús Nazareno Sur"]) for (const premio of [...largos, "40 dólares digitales", "10 premios de 1.000 dólares digitales", "Una bicicleta", "Un curso completo de fotografía digital", "Dos entradas para el concierto", "Una canasta familiar"]) {
      const f = { ...base, premio, empresa: { nombre, color: colorDeLaMarca(base.empresa.color) } };
      for (const p of [planCampanaCuadrada(medir, f), planCampanaVertical(medir, f)]) expect(mayor(p, "premio"), `${nombre}: ${premio}`).toBeGreaterThan(mayor(p, "marca"));
    }
  });

  it("el nombre de una persona es por lejos lo más grande", () => {
    for (const caso of ["uno", "prueba", "sin-sello", "logo", "empresa", "evento-de-uno", "de-cinco-palabras"]) {
      for (const p of fotos(caso)) expect(mayor(p, "nombre"), caso).toBeGreaterThan(1.4 * mayor(p, "titulo", "premio", "marca", "tinkazo", "direccion", "fecha", "etiqueta"));
    }
  });

  it("las medidas del nombre: corto, de 45 letras y tres completos", () => {
    const tam = (caso: string): number[] => fotos(caso).map((p) => mayor(p, "nombre"));
    expect(tam("uno")[0]).toBeGreaterThanOrEqual(110);
    expect(tam("uno")[1]).toBeGreaterThanOrEqual(110);
    for (const t of tam("nombre-de-45")) expect(t).toBeGreaterThanOrEqual(76);
    for (const t of tam("tres-completos")) expect(t).toBeGreaterThanOrEqual(60);
  });

  it("el nombre de una sola persona va completo, como se anotó, por largo que sea lo que ganó", () => {
    for (const caso of ["nombre-de-45", "de-cinco-palabras", "premio-de-60-y-nombre-de-45", "premio-larguisimo", "empresa-marca-larga", "logo-y-un-solo-premio"]) {
      for (const p of fotos(caso)) expect(leidos(p), caso).toBe((casos[caso] as Caso).nombres[0]);
    }
  });

  it("quien ganó va grande, también con un nombre larguísimo: al menos tres décimos del alto de la cuadrada", () => {
    for (const [caso, c] of Object.entries(casos)) {
      if (c.foto.filas.length !== 1 || caso === "gano-doce-veces" || caso === "premio-larguisimo" || caso === "empresa-marca-larga") continue;
      const [g] = protagonistas(fotos(caso)[0] as Plan);
      if (!g) throw new Error(caso);
      expect(MARCO[g.nivel][g.gesto === "gana" ? "gana" : "quieta"].alto * g.celda, caso).toBeGreaterThanOrEqual(324);
    }
  });

  it("un nombre de 45 letras va entero, en tres renglones que no terminan en de ni en los", () => {
    for (const p of fotos("nombre-de-45")) {
      const renglones = de(p, "nombre").map((t) => t.texto);
      expect(renglones).toEqual(["María Fernanda", "de los Ángeles", "Justiniano Peña"]);
      expect(renglones.join(" ")).toBe(DE_45_LETRAS);
    }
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

  it("hasta diez van todas las personas, con su nombre y su personaje, en columnas", () => {
    for (const [caso, n] of [["dos", 2], ["tres", 3], ["cinco", 5], ["ocho", 8], ["ocho-con-el-suyo", 8], ["diez-con-el-mismo", 10], ["diez-sin-saber-de-quien", 10], ["logo-y-muchos", 10]] as const) {
      for (const p of fotos(caso)) {
        expect(protagonistas(p).map((g) => g.nombre).sort(), caso).toEqual([...((casos[caso] as Caso).foto.filas.flatMap((x) => x.quienes ?? []).map((q) => q.nombre))].sort());
        expect(protagonistas(p), caso).toHaveLength(n);
        expect(de(p, "mas"), caso).toEqual([]);
        if (n > 5) expect(new Set(de(p, "nombre").map((t) => Math.round(t.x))).size, caso).toBe(2);
      }
    }
  });

  it("con más de diez dice cuántas ganaron, nombra a las primeras y dice cuántas faltan", () => {
    for (const [caso, n] of [["muchos", 24], ["veinticinco", 25]] as const) for (const p of fotos(caso)) {
      expect(de(p, "titulo").map((t) => t.texto).join(" ")).toBe(`Ganaron ${n} personas`);
      expect(protagonistas(p)).toHaveLength(9);
      expect(de(p, "mas").map((t) => t.texto)).toEqual([`y ${n - 9} más`]);
    }
  });

  it("un orden de turnos muestra los primeros ocho con su número, y cuántos faltan", () => {
    for (const p of fotos("turnos")) {
      expect(de(p, "numero").map((t) => t.texto)).toEqual(["1", "2", "3", "4", "5", "6", "7", "8"]);
      expect(de(p, "mas").map((t) => t.texto)).toEqual(["y 4 más"]);
      expect(de(p, "titulo").map((t) => t.texto)).toEqual(["Orden de turnos"]);
    }
  });

  it("con un premio para cada una, el suyo va con su nombre, y es el que levanta", () => {
    for (const p of fotos("por-lugar")) {
      const orden = textos(p).filter((t) => t.que === "nombre" || t.que === "premio").sort((a, b) => a.y - b.y || a.x - b.x).map((t) => t.texto).join(" ");
      expect(orden).toBe("Gabriela Flores Televisor Beto Mamani Termo María José Gutiérrez Libro");
      expect(Object.fromEntries(protagonistas(p).map((g) => [g.nombre, g.premio]))).toEqual({ "Gabriela Flores": "Televisor", "Beto Mamani": "Termo", "María José Gutiérrez": "Libro" });
    }
  });

  it("si lo que se lleva cada una no entra ni cortado, va su dibujo, y no falta nadie", () => {
    const { foto } = casos["seis-con-premio-propio"] as Caso;
    const p = planCuadrada(medir, medida({ ...foto, filas: foto.filas.map((f) => ({ ...f, premio: "Supercalifragilisticoespialidoso".repeat(3) })) }), true);
    expect(textos(p).filter((t) => t.que === "premio")).toEqual([]);
    expect(p.piezas.filter((x) => x.tipo === "premio")).toHaveLength(6);
    expect(protagonistas(p)).toHaveLength(6);
  });

  it("con los nombres enteros de premios largos en el aparato de quien organiza, igual dice qué ganó cada quien", () => {
    for (const [caso, son] of [["tres-con-enteros", 3], ["seis-con-enteros", 6]] as const) {
      const { filas } = (casos[caso] as Caso).foto;
      expect(filas.map((f) => f.premio?.length ?? 0).every((n) => n > 45), caso).toBe(true);
      for (const p of fotos(caso)) {
        const dice = de(p, "premio").map((t) => t.texto).join(" ");
        expect(protagonistas(p), caso).toHaveLength(son);
        // Cada uno dice cómo empieza y su última palabra, que es la que lo distingue.
        expect(dice.match(/Un fin/g) ?? [], dice).toHaveLength(son);
        for (const f of filas) expect(dice, caso).toContain(f.premio?.split(" ").at(-1));
      }
    }
  });

  it("los premios que entran enteros con la gente más chica van enteros: ninguno pierde palabras para que ella se vea grande", () => {
    const p = planCuadrada(medir, medida((casos["siete-comunes"] as Caso).foto), true), dice = de(p, "premio").map((t) => t.texto).join(" ");
    expect(dice).not.toContain("…");
    for (const f of (casos["siete-comunes"] as Caso).foto.filas) expect(dice).toContain(f.premio?.split(" ").at(-1));
    expect(protagonistas(p)).toHaveLength(7);
  });

  it("cuando todos terminan igual, el lugar es de lo que se ganó y no de esa palabra repetida", () => {
    const { filas } = (casos["diez-en-prueba"] as Caso).foto;
    expect(filas.every((f) => f.premio?.endsWith("personas"))).toBe(true);
    for (const caso of ["seis-en-el-medio", "diez-en-prueba"]) for (const p of fotos(caso)) {
      const dice = de(p, "premio").map((t) => t.texto).join(" ");
      if (dice.includes("personas")) expect(dice, caso).not.toMatch(/Un… /);
    }
  });

  it("a cada quien se le lee lo suyo, y nunca lo mismo que a otra persona con un premio distinto: de tres a diez, y de tres a ocho con un evento", () => {
    const PASEOS = ["el lago Titicaca", "el salar de Uyuni", "Samaipata", "Rurrenabaque", "Torotoro", "Coroico", "Tarija", "Sucre", "Potosí", "Oruro"].map((x) => `Un fin de semana con todo pago para dos en ${x}`);
    // Se apartan en el artículo: lo que se ganó es la palabra que sigue.
    const LUGARES = ["la playa de Copacabana", "el salar de Uyuni", "las cabañas de Coroico", "la laguna de Alalay", "el lago Titicaca", "los valles de Tarija", "la selva de Rurrenabaque", "las ruinas de Samaipata"].map((x) => `Un fin de semana completo en ${x} para dos personas`);
    for (const [cuales, premios, distingue] of [
      ["los lugares", LUGARES, (p: string) => /en (?:el|la|los|las) (\S+)/.exec(p)?.[1]],
      ["en el medio", EN_EL_MEDIO, (p: string) => /en (?:el )?(\S+) con/.exec(p)?.[1]], ["los vales", VALES, (p: string) => /\d+ Bs/.exec(p)?.[0]],
      ["los paseos", PASEOS, (p: string) => p.split(" ").at(-1)], ["los comunes", COMUNES, (p: string) => p.split(" ")[0]],
    ] as const) for (let son = 3; son <= premios.length; son++) for (const d of [{}, { red: "testnet" }, { evento: "Encuentro de fin de año de la comunidad" }] as const) {
      const suyos = premios.slice(0, son), ganadores = ["Gabriela Flores", "Beto Mamani", "María José Gutiérrez", "Ana Quispe", "Rosa Choque", "Hugo Vargas", "Elena Condori", "Diego Rojas", "Luz Soto", "Juan Paz"].slice(0, son);
      // Con un nombre de evento en dos renglones, los de nueve o diez no entran escritos: ahí va el dibujo de cada uno.
      if ("evento" in d && son > 8) continue;
      const foto = medida(fotoDeSorteo("es", { enlace: "", total: 60, fecha: 1_797_000_000, numero: "278", red: "mainnet", ganadores, premio: conEnteros(...suyos), ...d }));
      for (const conQr of [true, false]) {
        const p = planCuadrada(medir, foto, conQr), caso = `${son} de ${cuales}, ${JSON.stringify(d)}`, nombres = de(p, "nombre").sort((a, b) => a.x - b.x || a.y - b.y);
        expect(protagonistas(p), caso).toHaveLength(son);
        // Lo de cada persona: el premio que está debajo de su nombre, en su columna, hasta el nombre que sigue.
        const leen = nombres.map((n) => {
          const hasta = Math.min(Infinity, ...nombres.filter((o) => Math.abs(o.x - n.x) < 2 && o.y > n.y).map((o) => o.y));
          return de(p, "premio").filter((t) => t.y > n.y - 1 && t.y < hasta - 1 && Math.abs(t.x - n.x) < p.w / 2 && t.x >= n.x - 2 && (t.x < 540) === (n.x < 540 || nombres.every((o) => o.x === n.x))).map((t) => t.texto).join(" ");
        });
        expect(leen.every(Boolean), `${caso}: ${JSON.stringify(leen)}`).toBe(true);
        expect(new Set(leen).size, `${caso}: ${JSON.stringify(leen)}`).toBe(son);
        for (const premio of suyos) expect(leen.some((x) => x.includes(distingue(premio) ?? "?")), `${caso}, ${premio}: ${JSON.stringify(leen)}`).toBe(true);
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

  it("de noche siempre: el fondo es oscuro en todas, y ningún papelito cae sobre un texto", () => {
    for (const caso of Object.keys(casos)) for (const p of fotos(caso)) {
      expect([COLOR.noche, COLOR.cielo], caso).toContain((p.piezas[0] as { color: string }).color);
      const arriba = placaDe(p).y;
      for (const papel of p.piezas) if (papel.tipo === "papel") {
        const r = Math.max(papel.w, papel.h) / 2;
        for (const t of textos(p)) if (t.y < arriba) expect(papel.x + r > t.x && papel.x - r < t.x + t.ancho && papel.y + r > t.y - t.tam * 0.72 && papel.y - r < t.y, `${caso}: ${t.texto}`).toBe(false);
      }
    }
  });
});

describe("el amarillo es solo de quien ganó", () => {
  const medir = medidorDePrueba();
  it("un orden de turnos y un Amigo secreto van en crema, y los demás en amarillo", () => {
    for (const [caso, c] of Object.entries(casosDeResultado("es", EXTRAS))) {
      const f = medida(c.foto), nadie = /turnos|amigo/.test(caso);
      for (const p of [planCuadrada(medir, f, false), planVertical(medir, f)]) {
        expect(placaDe(p).color, caso).toBe(nadie ? COLOR.crema : COLOR.oro);
        expect(new Set(protagonistas(p).map((g) => g.tono)), caso).toEqual(new Set([nadie ? "claro" : "gana"]));
      }
    }
  });

  it("el público son personas de la lista que no ganaron, y nunca en amarillo", () => {
    const f = medida((casosDeResultado("es", EXTRAS)["uno"] as Caso).foto);
    for (const p of [planCuadrada(medir, f, true), planVertical(medir, f)]) {
      const publico = figuras(p).filter((g) => g.tono === "publico" || g.tono === "fondo");
      expect(publico.length).toBeGreaterThanOrEqual(6);
      for (const g of publico) {
        expect(f.gente).toContain(g.nombre);
        expect(g.nombre).not.toBe("Gabriela Flores");
        expect(g.premio).toBeUndefined();
      }
    }
    // Sin la lista a mano la foto sale igual, sin público.
    const sin = medida((casosDeResultado("es", EXTRAS)["sin-la-lista"] as Caso).foto);
    expect(figuras(planCuadrada(medir, sin, true)).map((g) => g.nombre)).toEqual(["Gabriela Flores"]);
  });
});

describe("un Amigo secreto no cuenta a quién le tocó quién", () => {
  it("los nombres van por abecedario, sin número, y la foto es la misma salga como salga el reparto", () => {
    const personas = ["Rosa Flores", "Ana Quispe", "Hugo Condori", "Beto Mamani", "Inés Mamani"];
    const con = (ganadores: string[], lang: "es" | "en" = "es"): DatosDeFoto => fotoDeSorteo(lang, { enlace: "", ganadores, total: 5, premio: lang === "es" ? "Amigo secreto" : "Secret Santa", gente: personas });
    const una = con(personas);
    expect(una.filas.map((x) => x.nombre)).toEqual(["Ana Quispe", "Beto Mamani", "Hugo Condori", "Inés Mamani", "Rosa Flores"]);
    expect(una.numeradas).toBeUndefined();
    for (const orden of [[...personas].reverse(), [...personas.slice(2), ...personas.slice(0, 2)]]) expect(con(orden)).toEqual(una);
    const p = planCuadrada(medidorDePrueba(), medida(una), false);
    expect(textos(p).filter((t) => /gan[oó]|winner/i.test(t.texto))).toEqual([]);
    expect(con(personas, "en").titulo).toBe("Secret Santa");
  });
});

describe("lo que se lee en chiquito", () => {
  const medir = medidorDePrueba();
  const fotos = (lang: "es" | "en", caso: string): Plan[] => {
    const f = medida((casosDeResultado(lang, EXTRAS)[caso] as Caso).foto);
    return [planCuadrada(medir, f, true), planVertical(medir, f)];
  };

  it("la frase dice qué ganó, en los dos idiomas, y una marca no se toca", () => {
    for (const [lang, caso, dice] of [
      ["es", "uno", "Ganó una mochila"], ["en", "uno", "Won a backpack"], ["es", "premio-sin-articulo", "Ganó iPhone 17 de 256 GB"], ["en", "premio-sin-articulo", "Won iPhone 17 de 256 GB"],
      ["es", "sin-premio", "Ganó"], ["en", "sin-premio", "Winner"], ["es", "un-equipo", "Ganó una mochila"], ["es", "empresa", "Ganó 40 dólares digitales"],
    ] as const) for (const p of fotos(lang, caso)) expect(de(p, "titulo").map((t) => t.texto).join(" "), `${lang} ${caso}`).toBe(dice);
  });

  it("en un evento, un sorteo con muchas personas dice cuántas ganaron, sin una lista con comas, y al pie se cuentan sorteos", () => {
    for (const [lang, rotulo, ganaron, mas] of [["es", "Ganaron", "10 personas", /^y \d+ sorteos? más$/], ["en", "Winners", "10 people", /^and \d+ more draws?$/]] as const) {
      const largo = casosDeResultado(lang, EXTRAS)["evento-largo"]?.foto;
      if (!largo) throw new Error("sin caso");
      for (const p of fotos(lang, "evento-largo")) {
        const dice = leidos(p);
        expect(de(p, "titulo").map((t) => t.texto), lang).toContain(rotulo);
        expect(dice, lang).toContain(ganaron);
        expect(dice.split(" ").filter((x) => x === "Gabriela"), lang).toHaveLength(1);
        const vistas = de(p, "premio").length, pie = de(p, "mas").map((t) => t.texto);
        expect(pie, lang).toHaveLength(vistas < largo.filas.length ? 1 : 0);
        for (const x of pie) expect(x, lang).toMatch(mas);
      }
    }
  });

  it("un evento con un premio por lugar dice quién se lleva qué si se ven todos. Si no, un renglón por sorteo, y nunca sorteos que no hubo", () => {
    for (const lang of ["es", "en"] as const) {
      for (const p of fotos(lang, "evento-de-tres-premios")) {
        expect(de(p, "premio").map((t) => t.texto), lang).toEqual(["Libro", "Termo", "Bici"]);
        expect(de(p, "mas"), lang).toEqual([]);
      }
      const ocho = casosDeResultado(lang, EXTRAS)["evento-de-ocho-premios"]?.foto;
      expect(ocho?.filas, lang).toHaveLength(8);
      for (const p of fotos(lang, "evento-de-ocho-premios")) {
        // Un solo sorteo: nada se cuenta al pie, y o están los ocho o dice cuántos fueron.
        expect(de(p, "mas").map((t) => t.texto), lang).toEqual([]);
        expect(leidos(p) === (lang === "es" ? "8 personas" : "8 people") || de(p, "premio").length === 8, leidos(p)).toBe(true);
      }
    }
  });

  it("quien ganó dos premios en un evento lleva en cada renglón el dibujo de ese premio", () => {
    const names = ["Ana (1/2)", "Ana (2/2)", "Beto (1/2)", "Beto (2/2)"], foto = medida(fotoDeEvento("es", "Meetup", [{ v: 2, names, ganadores: ["Ana (1/2)", "Beto (1/2)", "Ana (2/2)"], prize: "1.er premio: Bici, 2.º premio: Libro, 3.er premio: Termo", round: 100 }]));
    for (const [, medir] of LETRAS) for (const p of [planCuadrada(medir, foto, false), planVertical(medir, foto)]) {
      expect(p.piezas.flatMap((x) => (x.tipo === "premio" ? [x.premio] : []))).toEqual(["Termo", "Libro", "Bici"]);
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
        // Arriba de todo, De prueba.
        expect(de(p, "etiqueta").map((t) => t.texto), lang).toContain(lang === "es" ? "De prueba" : "Test");
      }
    }
  });

  it("un evento lleva su nombre arriba de todo y dice Ganaron en la placa, o Ganó si ganó una sola persona", () => {
    for (const [lang, caso, rotulo] of [["es", "evento", "Ganaron"], ["en", "evento", "Winners"], ["es", "evento-de-uno", "Ganó"], ["en", "evento-de-uno", "Winner"]] as const) {
      for (const p of fotos(lang, caso)) {
        const titulos = de(p, "titulo").sort((a, b) => a.y - b.y);
        expect(titulos.map((t) => t.texto), `${lang} ${caso}`).toEqual(["Meetup de diciembre", rotulo]);
        const placa = placaDe(p);
        expect(titulos[0]?.y, caso).toBeLessThan(placa.y);
        expect(titulos[1]?.y, caso).toBeGreaterThan(placa.y);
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

  it("quien ganó dos veces: la cuenta va en la frase y el nombre queda limpio", () => {
    for (const [lang, frase] of [["es", "Ganó 2 veces: Televisor y Termo"], ["en", "Won twice: Televisor and Termo"]] as const) {
      for (const p of fotos(lang, "gano-dos-veces")) {
        expect(de(p, "titulo").map((t) => t.texto).join(" "), lang).toBe(frase);
        expect(leidos(p), lang).toBe("Ana Quispe");
      }
    }
  });

  it("uno de Prueba lo dice arriba a la derecha, con una letra que se lee en el chat, y uno que no lo es no dice nada", () => {
    for (const [lang, dice] of [["es", "De prueba"], ["en", "Test"]] as const) for (const caso of ["prueba", "prueba-de-tres", "empresa-con-logo", "turnos-con-nombre"]) for (const p of fotos(lang, caso)) {
      const [etiqueta] = de(p, "etiqueta");
      expect(etiqueta?.texto, caso).toBe(dice);
      expect(etiqueta?.tam, caso).toBeGreaterThanOrEqual(46);
      expect(etiqueta?.x, caso).toBeGreaterThan(p.w / 2);
    }
    for (const p of fotos("es", "uno")) expect(de(p, "etiqueta")).toEqual([]);
  });

  it("con dólares digitales la noche es un cielo", () => {
    for (const p of [...fotos("es", "en-usdc"), ...fotos("en", "empresa")]) expect((p.piezas[0] as { color: string }).color).toBe(COLOR.cielo);
  });

  it("sus estrellas son lisas, ninguna se corta en el borde ni cae sobre un texto, y sin dólares no hay", () => {
    for (const p of [...fotos("es", "en-usdc"), ...fotos("en", "empresa")]) {
      const estrellas = p.piezas.filter((x) => x.tipo === "estrella"), arriba = placaDe(p).y;
      expect(estrellas.length).toBeGreaterThan(0);
      for (const e of estrellas) {
        expect(Math.min(e.x, p.w - e.x)).toBeGreaterThan(e.radio);
        for (const t of textos(p)) if (t.y < arriba) expect(e.x + e.radio > t.x && e.x - e.radio < t.x + t.ancho && e.y + e.radio > t.y - t.tam * 0.72 && e.y - e.radio < t.y, t.texto).toBe(false);
      }
    }
    for (const p of fotos("es", "uno")) expect(p.piezas.filter((x) => x.tipo === "estrella")).toEqual([]);
  });
});

describe("los personajes", () => {
  it("la foto les guarda el lugar que de verdad ocupan", () => {
    for (const nivel of ["grande", "chico"] as const) {
      expect(MARCO[nivel]).toEqual({ gana: medidas(nivel, "gana"), quieta: medidas(nivel) });
      // La cara queda a la izquierda de lo que levanta.
      const cara = caraDe({ tipo: "figura", nombre: "", x: 0, y: 0, celda: 1, nivel, gesto: "gana", tono: "gana" });
      expect(cara.x + cara.w).toBeLessThan(LUGAR[nivel].x - MARCO[nivel].gana.ancho / 2 + 3);
    }
  });
});
