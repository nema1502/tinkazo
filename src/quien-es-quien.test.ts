// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TrazoDePrueba } from "./ayuda-de-pruebas-figura";
import { crearFigurantes } from "./foto/figurantes";
import { LienzoDePrueba } from "./foto/lienzo-de-prueba";
import { contarLaListaCerrada } from "./lista-cerrada";
import { clave, type Clave } from "./personajes/clave";
import { grilla } from "./personajes/figuras";
import { figuraSvg } from "./personajes/svg";
import { alistarLaGente, clavesDeLaGente, clavesDeLasLineas, clavesDePersonas, quienEsQuien, quienEsQuienDeATramos, SIN_REPETIR } from "./quien-es-quien";
import { losDeLaLista } from "./sitio/figuras";
import { caraHtml, vestirCaras } from "./ui/cara-de-persona";
import { prepararRetratos } from "./ui/mundo/retratos";
import { crearGentio } from "./ui/show/gentio";
import { carasDe } from "./video/caras";

/**
 * La misma persona, con la misma cara en todos lados (#542): quien se vio en el juego con un gorro rojo lo lleva también en la lista, en
 * la foto, en el video, en Mis sorteos y en la página de comprobar.
 */

/** Con nombres que se repiten, con tildes, en mayúsculas y al revés: justo donde el nombre a secas y la lista no dan lo mismo. */
const COMUNES = ["Ana Quispe", "ANA QUISPE", "Aná Quispe", "ana quispe", "Nora Paz", "Nóra Paz", "Beto Rojas", "Beto Rojas Nina", "BETO ROJAS", "Quispe Ana", "Ana", "Ñusta Paz"];
const gente = (n: number): string[] => [...COMUNES, ...Array.from({ length: Math.max(0, n - COMUNES.length) }, (_, i) => `${["Ana", "Nora", "Beto"][i % 3]} ${["Rojas", "Choque", "Paz", "Nina", "Mamani"][i % 5]} ${i}`)];

const dibujo = (k: Clave | null): string => figuraSvg(k, "chico");
/** Lo que se ve de esa persona en cada lugar, como dibujo. */
function enCadaLugar(lista: readonly string[], linea: string): Record<string, string> {
  const i = lista.indexOf(linea), q = quienEsQuien(lista), nombre = q.persona(linea);
  return {
    lista: dibujo(clavesDeLaGente(q.todos.map((p) => p.nombre))[q.todos.findIndex((p) => p.nombre === nombre)] ?? null),
    juego: dibujo(clavesDeLasLineas(lista)[i] ?? null),
    show: dibujo(crearGentio(lista).clave(linea)),
    video: dibujo(carasDe(lista)[i] ?? null),
    comprobar: dibujo(losDeLaLista(lista)(nombre)),
  };
}
/** Los trazos con que sale en la foto, cada uno con su color. */
function enLaFoto(lista: readonly string[], nombre: string): string[] {
  const l = new LienzoDePrueba(), c = l.getContext() as CanvasRenderingContext2D, van: string[] = [];
  l.width = l.height = 400;
  c.fill = (p?: unknown) => void (p instanceof TrazoDePrueba && van.push(`${String(c.fillStyle)} ${p.d}`));
  c.stroke = (p?: unknown) => void (p instanceof TrazoDePrueba && van.push(`${String(c.strokeStyle)} ${p.d}`));
  crearFigurantes("es").figura(c, { tipo: "figura", x: 200, y: 390, celda: 4, nivel: "grande", gesto: "saluda", tono: "gana", nombre, gente: lista });
  return van;
}

beforeEach(() => {
  vi.stubEnv("VITE_MUNDO", "1");
  vi.stubGlobal("Path2D", TrazoDePrueba);
  // Sin 3D: queda la figura, que es lo que se compara.
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  // Como la página al abrir: sin decirlo se bajaba el estudio de los retratos, y a veces terminaba con la prueba ya cerrada.
  prepararRetratos();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  contarLaListaCerrada(() => null);
  document.body.innerHTML = "";
  history.replaceState(null, "", "/");
});

describe("la misma persona en cada lugar", () => {
  it.each([12, 60, 200, 1000])("con %i personas", (n) => {
    const lista = gente(n);
    for (const quien of [...COMUNES, lista[lista.length - 1] as string]) {
      const vistas = enCadaLugar(lista, quien);
      expect(new Set(Object.values(vistas)).size, `${quien}: ${JSON.stringify(Object.keys(vistas))}`).toBe(1);
    }
  });

  it("la lista decide: a quien se llama casi igual le toca otra cara, y el nombre a secas no alcanza", () => {
    const lista = gente(60), q = quienEsQuien(lista), suyos = COMUNES.map((n) => dibujo(q.clave(n)));
    expect(new Set(suyos).size).toBe(COMUNES.length);
    expect(COMUNES.filter((n) => dibujo(clave(n)) !== dibujo(q.clave(n))).length).toBeGreaterThan(3);
  });

  it("en la foto, también", () => {
    const lista = gente(60), distinta = COMUNES.find((n) => JSON.stringify(grilla(clave(n), "chico", "saluda").trazos) !== JSON.stringify(grilla(quienEsQuien(lista).clave(n), "chico", "saluda").trazos)) as string;
    // La clave de la lista ya es un personaje: si la foto la usa, sale igual con esa lista que con otra que le da la misma.
    expect(enLaFoto(lista, distinta).length).toBeGreaterThan(10);
    expect(enLaFoto(lista, distinta)).toEqual(enLaFoto([...lista, "Nora Vargas"], distinta));
    expect(enLaFoto(lista, distinta)).not.toEqual(enLaFoto([distinta], distinta));
  });

  it("quien tiene varias participaciones es una sola persona", () => {
    history.replaceState(null, "", "/?modo=varias");
    const lista = ["Ana Quispe (1/3)", "Ana Quispe (2/3)", "Ana Quispe (3/3)", "ANA QUISPE", "Beto Rojas (1/2)", "Beto Rojas (2/2)"];
    const [una, dos, tres, otra] = clavesDeLasLineas(lista);
    expect([dos, tres]).toEqual([una, una]);
    expect(otra).not.toBe(una);
    for (const linea of lista) expect(new Set(Object.values(enCadaLugar(lista, linea))).size, linea).toBe(1);
  });

  it("si el juego las mostró sueltas y la página de comprobar las junta, va la primera", () => {
    const lista = ["Ana Quispe (1/2)", "Ana Quispe (2/2)", "Beto Rojas (1/1)"];
    expect(losDeLaLista(lista)("Ana Quispe")).toBe(quienEsQuien(lista).clave("Ana Quispe (1/2)"));
  });

  it("en el juego del segundo premio, sin quien ya ganó, nadie cambia de cara", () => {
    const lista = gente(60), quedan = lista.slice(1), antes = clavesDeLasLineas(lista).slice(1);
    // Con la lista más corta a solas alguien cambiaría: por eso manda la lista cerrada.
    expect(clavesDePersonas(quedan)).not.toEqual(antes);
    contarLaListaCerrada(() => lista);
    expect(clavesDeLasLineas(quedan)).toEqual(antes);
    // Una lista que no es la de este sorteo se lee sola.
    expect(clavesDeLasLineas(["Nora Vargas", "Beto Rojas"])).toEqual(clavesDePersonas(["Nora Vargas", "Beto Rojas"]));
  });

  it(`con más de ${SIN_REPETIR} cada quien va con la cara de su nombre, en todos lados`, () => {
    const lista = gente(SIN_REPETIR + 1);
    expect(clavesDeLasLineas(lista)).toEqual(lista.map((n) => clave(n)));
    expect(clavesDeLasLineas(lista.slice(1))).not.toEqual(lista.slice(1).map((n) => clave(n)));
  });

  it.each([200, 1000])("de a tramos, con %i, da lo mismo y suelta la página en el medio", async (n) => {
    const lista = gente(n).map((x) => `${x} de a tramos`);
    // Un reloj que corre rápido: cada tramo se termina en cada persona.
    let ahora = 0;
    vi.spyOn(performance, "now").mockImplementation(() => (ahora += 50));
    let sueltas = 0;
    await alistarLaGente(lista, () => ++sueltas > 0);
    expect(sueltas).toBeGreaterThan(n / 2);
    expect(clavesDeLaGente(lista)).toEqual(clavesDePersonas(lista));
  });

  it("de a tramos, si la lista ya es otra, deja de trabajar", async () => {
    let ahora = 0, sueltas = 0;
    vi.spyOn(performance, "now").mockImplementation(() => (ahora += 50));
    await alistarLaGente(gente(100).map((x) => `${x} que ya no`), () => ++sueltas < 3);
    expect(sueltas).toBe(3);
    expect(await quienEsQuienDeATramos(gente(100).map((x) => `${x} que tampoco`), () => false)).toBeNull();
  });

  it("mirar muchas listas de a tramos no saca de la memoria a la del sorteo de ahora", async () => {
    const deAhora = gente(60).map((x) => `${x} de ahora`), claves = clavesDeLaGente(deAhora);
    for (let i = 0; i < 30; i++) {
      const otra = [`Ana ${i}`, `Beto ${i}`, `Nora ${i}`], q = await quienEsQuienDeATramos(otra);
      expect(otra.map((n) => q?.clave(n))).toEqual(clavesDePersonas(otra));
    }
    // El mismo arreglo, y no otro igual: no se volvió a armar.
    expect(clavesDeLaGente(deAhora)).toBe(claves);
  });

  it("de una campaña de personas la página no sabe los nombres: nadie recibe una cara inventada", () => {
    const lista = [`p1:${"a".repeat(26)}`, `p1:${"b".repeat(25)}a`];
    expect([lista[0] as string, "Lugar 1", "Lugar 2"].map(losDeLaLista(lista))).toEqual([null, null, null]);
  });
});

describe("en la página", () => {
  it("al lado de su nombre va la misma cara, y no su emblema", async () => {
    const lista = gente(60);
    document.body.innerHTML = `<div id="x">${COMUNES.map((n) => caraHtml(n, 44)).join("")}</div>`;
    const caja = document.getElementById("x") as HTMLElement;
    expect(caja.querySelector("img")).toBeNull();
    vestirCaras(caja, () => lista);
    await vi.waitFor(() => expect(caja.querySelectorAll(".cara-persona > svg.fig")).toHaveLength(COMUNES.length));
    const plantilla = document.createElement("div");
    [...caja.children].forEach((c, i) => {
      plantilla.innerHTML = dibujo(quienEsQuien(lista).clave(COMUNES[i] as string));
      expect(c.innerHTML, COMUNES[i]).toBe(plantilla.innerHTML);
    });
  });

  it("sin la cara nueva, el emblema de siempre", () => {
    vi.stubEnv("VITE_MUNDO", "");
    expect(caraHtml("Ana Quispe", 44)).toMatch(/^<img src="data:image\/svg\+xml[^"]*" alt="" \/>$/);
  });

  it("un nombre con signos no abre una etiqueta", () => {
    document.body.innerHTML = caraHtml('Ana "<b>" & Co', 44);
    expect(document.body.children).toHaveLength(1);
    expect((document.body.firstElementChild as HTMLElement).dataset.cara).toBe('Ana "<b>" & Co');
  });
});
