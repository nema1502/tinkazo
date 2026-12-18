import { describe, expect, it } from "vitest";
import { MEMORIA, enOrden, quienSale, type Reciente } from "./logo-recientes";

/** Tus logos: cuál sale cuando hay más de ocho y en qué orden se ven. Sin IndexedDB: es la regla, no la base. */
const r = (id: string, usado: number, extra: Partial<Reciente> = {}): Reciente => ({
  id, usado, confirmado: false, original: new Blob(), mini: "data:image/webp;base64,", motor: 2,
  receta: { forma: "libre", fondo: "#ffffff", giro: 0, zoom: 1, x: 0, y: 0, v: 1 }, ...extra,
});

describe("cuál sale cuando hay más de ocho", () => {
  it("se recuerdan ocho", () => expect(MEMORIA).toBe(8));

  it("primero el más viejo que nunca se confirmó: probar fotos feas no echa a las buenas", () => {
    const L = [r("buena", 1, { confirmado: true, huella: "hb" }), r("fea1", 5), r("fea2", 3), r("nuevo", 9)];
    expect(quienSale(L, null, "nuevo", new Set())?.id).toBe("fea2");
  });

  it("si todos se confirmaron, el de uso más viejo que ningún sorteo tenga anotado", () => {
    const L = [r("a", 1, { confirmado: true, huella: "ha" }), r("b", 2, { confirmado: true, huella: "hb" }), r("c", 3, { confirmado: true, huella: "hc" })];
    expect(quienSale(L, null, "c", new Set(["ha"]))?.id).toBe("b");
    // Si todos los usa un sorteo, el más viejo igual.
    expect(quienSale(L, null, "c", new Set(["ha", "hb"]))?.id).toBe("a");
  });

  it("nunca el que está puesto ni el que acaba de llegar", () => {
    const L = [r("puesto", 0, { confirmado: true, huella: "hp" }), r("nuevo", 1)];
    expect(quienSale(L, "hp", "nuevo", new Set())).toBeUndefined();
  });
});

describe("el orden de Tus logos", () => {
  it("el puesto primero, después el que se mira y los demás del más nuevo al más viejo", () => {
    const L = [r("a", 5), r("b", 9), r("puesto", 1, { huella: "hp", confirmado: true }), r("mira", 2)];
    expect(enOrden(L, "hp", "mira").map((x) => x.id)).toEqual(["puesto", "mira", "b", "a"]);
    expect(enOrden(L, null, null).map((x) => x.id)).toEqual(["b", "a", "mira", "puesto"]);
  });
});
