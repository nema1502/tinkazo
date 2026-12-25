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

  it("mide el uso con el mismo reloj que el archivo que viaja: sellar con un logo lo vuelve nuevo en los dos", () => {
    // A se usó hace poco en un sorteo (su archivo dice 100), aunque su renglón se tocó por última vez antes que B.
    const L = [r("a", 1, { confirmado: true, huella: "ha" }), r("b", 2, { confirmado: true, huella: "hb" }), r("c", 3, { confirmado: true, huella: "hc" })];
    const archivo: Record<string, number> = { ha: 100, hb: 2, hc: 3 };
    expect(quienSale(L, null, "c", new Set(), (h) => archivo[h] ?? 0)?.id).toBe("b");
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

/**
 * Una base de mentira con lo justo que usa Tus logos: abrir, leer todo, escribir y borrar, siempre después de un turno. Como
 * la de verdad, cada pedido avisa que salió bien antes de que su transacción se confirme. Con `lleno`, la escritura sale
 * bien y la transacción se cae después (el disco lleno): no queda nada escrito. Con `noAbre`, la primera vez no abre.
 * `cerrar` cierra la conexión abierta como lo hace el navegador al borrar los datos del sitio: con aviso o sin él.
 */
function baseDeMentira(
  inicial: Reciente[] = [],
  op: { lleno?: boolean; noAbre?: number } = {},
): { datos: Map<string, unknown>; indexedDB: unknown; aperturas: () => number; cerrar: (avisa: boolean) => void } {
  const datos = new Map<string, unknown>(inicial.map((x) => [x.id, x]));
  let aperturas = 0;
  const pedido = (f: () => unknown, tx?: Record<string, unknown>, escribe = false): Record<string, unknown> => {
    const q: Record<string, unknown> = {};
    setTimeout(() => {
      const copia = new Map(datos);
      q.result = f();
      (q.onsuccess as (() => void) | undefined)?.();
      if (!tx) return;
      setTimeout(() => {
        if (escribe && op.lleno) {
          datos.clear();
          for (const [k, v] of copia) datos.set(k, v);
          tx.error = new DOMException("lleno", "QuotaExceededError");
          (tx.onabort as (() => void) | undefined)?.();
        } else (tx.oncomplete as (() => void) | undefined)?.();
      }, 0);
    }, 0);
    return q;
  };
  let ultima: Record<string, unknown> | null = null;
  const nueva = (): Record<string, unknown> => {
    const db: Record<string, unknown> = { cerrada: false, close: () => void (db.cerrada = true) };
    db.transaction = () => {
      if (db.cerrada) throw new DOMException("cerrada", "InvalidStateError");
      const tx: Record<string, unknown> = {};
      tx.objectStore = () => ({
        getAll: () => pedido(() => [...datos.values()], tx),
        put: (x: { id: string }) => pedido(() => (datos.set(x.id, x), x.id), tx, true),
        delete: (id: string) => pedido(() => void datos.delete(id), tx, true),
      });
      return tx;
    };
    return (ultima = db);
  };
  const abrir = (): Record<string, unknown> => {
    const q: Record<string, unknown> = {};
    const n = ++aperturas;
    setTimeout(() => {
      if (n <= (op.noAbre ?? 0)) {
        q.error = new DOMException("no", "UnknownError");
        (q.onerror as (() => void) | undefined)?.();
      } else {
        q.result = nueva();
        (q.onsuccess as (() => void) | undefined)?.();
      }
    }, 0);
    return q;
  };
  const cerrar = (avisa: boolean): void => {
    if (!ultima) return;
    ultima.cerrada = true;
    if (avisa) (ultima.onclose as (() => void) | undefined)?.();
  };
  return { datos, indexedDB: { open: abrir }, aperturas: () => aperturas, cerrar };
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

  it("si la escritura sale bien pero el navegador no la confirma (lleno), no se da por guardada", async () => {
    const b = baseDeMentira([], { lleno: true });
    vi.stubGlobal("indexedDB", b.indexedDB);
    const { DB } = await import("./logo-recientes");
    expect(await DB.poner(r("buena", 2, { confirmado: true, huella: "h" }))).toBe(false);
    expect(b.datos.has("buena")).toBe(false);
  });

  it("si la base no abre una vez, la vez siguiente se prueba de nuevo", async () => {
    const b = baseDeMentira([], { noAbre: 1 });
    vi.stubGlobal("indexedDB", b.indexedDB);
    const { DB } = await import("./logo-recientes");
    expect(await DB.poner(r("buena", 2, { confirmado: true, huella: "h" }))).toBe(false);
    expect(await DB.poner(r("buena", 2, { confirmado: true, huella: "h" }))).toBe(true);
    expect(b.aperturas()).toBe(2);
    expect(b.datos.has("buena")).toBe(true);
  });

  for (const avisa of [true, false]) {
    it(`si el navegador cierra la base ${avisa ? "y lo avisa" : "sin avisar"}, la vez siguiente se abre de nuevo`, async () => {
      const b = baseDeMentira();
      vi.stubGlobal("indexedDB", b.indexedDB);
      const { DB } = await import("./logo-recientes");
      expect(await DB.poner(r("una", 1, { confirmado: true, huella: "h1" }))).toBe(true);
      b.cerrar(avisa);
      expect(await DB.poner(r("otra", 2, { confirmado: true, huella: "h2" }))).toBe(true);
      expect(b.datos.has("otra")).toBe(true);
      expect(b.aperturas()).toBe(2);
    });
  }

  it("lo que quedó sin confirmar de antes sale de la base al abrir Tus logos", async () => {
    const b = baseDeMentira([r("vieja-probada", 1), r("buena", 2, { confirmado: true, huella: "h" })]);
    vi.stubGlobal("indexedDB", b.indexedDB);
    const { DB } = await import("./logo-recientes");
    expect((await DB.todos()).map((x) => x.id)).toEqual(["buena"]);
    expect([...b.datos.keys()]).toEqual(["buena"]);
  });

  it("borrar uno de Tus logos saca su archivo en el acto, y lo que sobra al abrir también se lleva el suyo", () => {
    const v = readFileSync("src/ui/logo-editor.ts", "utf8");
    const borrar = v.slice(v.indexOf("function borrar("), v.indexOf("function devolver("));
    // El archivo se olvida antes de ofrecer Deshacer, no cuando vence: cerrar la pestaña en esos segundos ya no lo deja.
    expect(borrar.indexOf("olvidarArchivo(x.huella)")).toBeGreaterThan(-1);
    expect(borrar.indexOf("olvidarArchivo(x.huella)")).toBeLessThan(borrar.indexOf("setTimeout(olvidarIdo"));
    const olvidar = v.slice(v.indexOf("function olvidarIdo("), v.indexOf("function borrar("));
    expect(olvidar).not.toContain("olvidarArchivo");
    // Deshacer lo devuelve desde la memoria, sin volver a ponerlo si no era el puesto o si el editor se abrió para otra cosa.
    expect(v).toContain("if (archivo) guardarLogo(archivo, eraPuesto && !destino);");
    const cargar = v.slice(v.indexOf("async function cargar("), v.indexOf("export async function abrir("));
    expect(cargar).toContain("if (sale.huella) olvidarArchivo(sale.huella);");
  });
});
