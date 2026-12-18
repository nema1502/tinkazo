import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MEMORIA, enOrden, quienSale, vaALaBase, type Reciente } from "./logo-recientes";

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

/** Una base de mentira con lo justo que usa Tus logos: abrir, leer todo, escribir y borrar, siempre después de un turno. */
function baseDeMentira(inicial: Reciente[] = []): { datos: Map<string, unknown>; indexedDB: unknown } {
  const datos = new Map<string, unknown>(inicial.map((x) => [x.id, x]));
  const pedido = (f: () => unknown): Record<string, unknown> => {
    const q: Record<string, unknown> = {};
    setTimeout(() => {
      q.result = f();
      (q.onsuccess as (() => void) | undefined)?.();
    }, 0);
    return q;
  };
  const store = {
    getAll: () => pedido(() => [...datos.values()]),
    put: (x: { id: string }) => pedido(() => (datos.set(x.id, x), x.id)),
    delete: (id: string) => pedido(() => void datos.delete(id)),
  };
  const db = { transaction: () => ({ objectStore: () => store }) };
  return { datos, indexedDB: { open: () => pedido(() => db) } };
}

describe("qué queda guardado en el navegador", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it("solo lo confirmado con Listo va a la base", () => {
    expect(vaALaBase(r("probada", 1))).toBe(false);
    expect(vaALaBase(r("buena", 1, { confirmado: true, huella: "h" }))).toBe(true);
  });

  it("una imagen que solo se probó no se escribe: se va al cerrar la página", async () => {
    const b = baseDeMentira();
    vi.stubGlobal("indexedDB", b.indexedDB);
    const { DB } = await import("./logo-recientes");
    expect(await DB.poner(r("probada", 1))).toBe(true);
    expect(b.datos.has("probada")).toBe(false);
    expect(await DB.poner(r("buena", 2, { confirmado: true, huella: "h" }))).toBe(true);
    expect(b.datos.has("buena")).toBe(true);
  });

  it("lo que quedó sin confirmar de antes sale de la base al abrir Tus logos", async () => {
    const b = baseDeMentira([r("vieja-probada", 1), r("buena", 2, { confirmado: true, huella: "h" })]);
    vi.stubGlobal("indexedDB", b.indexedDB);
    const { DB } = await import("./logo-recientes");
    expect((await DB.todos()).map((x) => x.id)).toEqual(["buena"]);
    expect([...b.datos.keys()]).toEqual(["buena"]);
  });

  it("borrar uno de Tus logos saca su archivo en el acto, y lo que sobra al abrir también se lleva el suyo", () => {
    const v = readFileSync("src/ui/logo-ventana.ts", "utf8");
    const borrar = v.slice(v.indexOf("function borrar("), v.indexOf("function devolver("));
    // El archivo se olvida antes de ofrecer Deshacer, no cuando vence: cerrar la pestaña en esos segundos ya no lo deja.
    expect(borrar.indexOf("olvidarArchivo(x.huella)")).toBeGreaterThan(-1);
    expect(borrar.indexOf("olvidarArchivo(x.huella)")).toBeLessThan(borrar.indexOf("setTimeout(olvidarIdo"));
    const olvidar = v.slice(v.indexOf("function olvidarIdo("), v.indexOf("function borrar("));
    expect(olvidar).not.toContain("olvidarArchivo");
    // Deshacer lo devuelve desde la memoria, sin volver a ponerlo si no era el puesto.
    expect(v).toContain("if (archivo) guardarLogo(archivo, eraPuesto);");
    const cargar = v.slice(v.indexOf("async function cargar("), v.indexOf("export async function abrir("));
    expect(cargar).toContain("if (sale.huella) olvidarArchivo(sale.huella);");
  });
});
