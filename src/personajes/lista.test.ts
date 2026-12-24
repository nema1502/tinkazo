import { describe, expect, it } from "vitest";
import { clave, SEPARADOR } from "./clave";
import { elegir, grilla } from "./figuras";
import { clavesDeLista } from "./lista";
import vectores from "./vectores.json";

const dibujo = (k: ReturnType<typeof clave>): string => JSON.stringify(grilla(k, "chico").trazos);
const distintas = (nombres: readonly string[]): number => new Set(clavesDeLista(nombres).map(dibujo)).size;
const GENTE = vectores.nombres.slice(0, 200).map(([nombre = ""]) => nombre);

describe("las claves de una lista", () => {
  it("dan lo que tienen anotado, con el nombre primero, con el apellido primero y con gente repetida", () => {
    expect(vectores.listas.length).toBeGreaterThanOrEqual(4);
    for (const { que, nombres, suman } of vectores.listas) expect(clavesDeLista(nombres).map((k) => (k ?? "").slice((k ?? "").indexOf(SEPARADOR)).replaceAll(SEPARADOR, "|")), que).toEqual(suman);
  });

  it("nadie sale igual a otro, ni con el mismo nombre", () => {
    expect(distintas(GENTE)).toBe(200);
    expect(distintas(Array.from({ length: 300 }, () => "Ana Quispe"))).toBe(300);
  });

  it("son las mismas para la misma lista en el mismo orden, y sumar a alguien al final no cambia la figura de nadie", () => {
    const treinta = GENTE.slice(0, 30), claves = clavesDeLista(treinta);
    expect(clavesDeLista([...treinta])).toEqual(claves);
    // Tampoco si esa fila va con el apellido adelante: cada una se lee sola.
    for (const suma of [["Ana Quispe"], ["QUISPE MAMANI JUAN"], Array.from({ length: 30 }, () => "MAMANI CONDORI ROSA"), ["Mesa 4"]]) expect(clavesDeLista([...treinta, ...suma]).slice(0, 30)).toEqual(claves);
  });

  it("alguien lleva en la lista el mismo largo de pelo que en su celular", () => {
    const largo = (k: ReturnType<typeof clave>): string => { const { pelo, suelto } = elegir(k as NonNullable<typeof k>); return pelo === "trenzas" ? "largo" : suelto; };
    const mezclada = ["Juan Mamani", "QUISPE FLORES ANA", "Gaby", "CONDORI VARGAS JOSE", "Rosa Quispe", "Lic. Carla Vargas"];
    for (const lista of [mezclada, vectores.listas[1]!.nombres, vectores.listas[2]!.nombres]) expect(clavesDeLista(lista).map(largo)).toEqual(lista.map((n) => largo(clave(n))));
    expect(mezclada.map((n) => largo(clave(n)))).toEqual(["nada", "largo", "suelto", "nada", "largo", "largo"]);
  });

  it("la clave empieza con la del nombre, y la cara, los hombros y el lado salen solo de él", () => {
    clavesDeLista(GENTE).forEach((k, i) => {
      const sola = clave(GENTE[i]);
      expect(k?.split(SEPARADOR)[0]).toBe(sola);
      if (k === null || sola === null) return;
      const { cabeza, pose, lado } = elegir(k), siempre = elegir(sola);
      expect([cabeza, pose, lado]).toEqual([siempre.cabeza, siempre.pose, siempre.lado]);
    });
  });

  it("sin nombre va null, y no le cambia la vuelta a los demás", () => {
    expect(clavesDeLista(["Ana Quispe", "", "Carlos Rojas", null, "  "])).toEqual([clavesDeLista(["Ana Quispe", "Carlos Rojas"])[0], null, clavesDeLista(["Ana Quispe", "Carlos Rojas"])[1], null, null]);
    expect(clavesDeLista([])).toEqual([]);
  });

  it("nunca falla con nombres raros", () => {
    const raros = ["李雷", "🦙🦙", "x".repeat(200), "\uD83D", "p1:aaaa", `Ana${SEPARADOR}9`, "-", "constructor"];
    for (const k of clavesDeLista(raros)) if (k !== null) expect(grilla(k, "chico").trazos.length).toBeGreaterThan(8);
  });
});
