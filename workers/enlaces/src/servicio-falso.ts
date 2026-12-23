/**
 * El servicio de enlaces entero, para las pruebas y los ensayos: el código de verdad (`index.ts`), con los objetos de Cloudflare
 * hechos con una base SQLite en memoria. Lo que se guarda pasa por la base como en el servicio: los bytes entran y salen como
 * `ArrayBuffer`, y una llamada a un objeto es siempre una promesa. Nada de esto viaja en el servicio.
 */
import { DatabaseSync } from "node:sqlite";

/** La comparación en tiempo constante es una extensión de Cloudflare: acá alcanza con que compare. */
export function ponerTimingSafeEqual(): void {
  const subtle = crypto.subtle as unknown as { timingSafeEqual?: (a: ArrayBuffer, b: ArrayBuffer) => boolean };
  subtle.timingSafeEqual ??= (a, b) => {
    const [x, y] = [new Uint8Array(a), new Uint8Array(b)];
    return x.length === y.length && x.every((v, i) => v === y[i]);
  };
}

type Clase = new (ctx: never, env: never) => object;

/** Un espacio de objetos de una clase: `idFromName` y `get`, y cada objeto con su propia base. */
export function espacioDe(clase: Clase, env: () => unknown) {
  const objetos = new Map<string, { objeto: Record<string, (...a: unknown[]) => unknown>; db: DatabaseSync }>();
  /** Las alarmas puestas, que como la base no se pierden si el objeto se duerme. */
  const alarmas = new Map<string, number>();
  const nacer = (nombre: string, db: DatabaseSync) => {
    const exec = (consulta: string, ...valores: unknown[]) => {
      const filas = db.prepare(consulta).all(...(valores.map((v) => (v instanceof ArrayBuffer ? new Uint8Array(v) : v)) as never[])) as Record<string, unknown>[];
      const claras = filas.map((f) => Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v instanceof Uint8Array ? v.slice().buffer : v])));
      return { toArray: () => claras };
    };
    const storage = { sql: { exec }, getAlarm: async () => alarmas.get(nombre) ?? null, setAlarm: async (t: number) => void alarmas.set(nombre, t) };
    const o = { objeto: new clase({ storage } as never, env() as never) as never, db };
    objetos.set(nombre, o);
    return o;
  };
  return {
    idFromName: (nombre: string) => ({ nombre }),
    get: (id: { nombre: string }) =>
      new Proxy({} as Record<string, (...a: unknown[]) => Promise<unknown>>, {
        get: (_, metodo: string) => async (...a: unknown[]) => {
          const { objeto } = objetos.get(id.nombre) ?? nacer(id.nombre, new DatabaseSync(":memory:"));
          return (objeto[metodo] as (...a: unknown[]) => unknown).apply(objeto, a);
        },
      }),
    /** El objeto se apaga y vuelve: la memoria se pierde y la base queda. */
    dormir: (): void => {
      for (const [nombre, { db }] of [...objetos]) nacer(nombre, db);
    },
    /** Corren las alarmas a las que ya les llegó la hora. Dice cuántas. */
    sonar: async (): Promise<number> => {
      const listas = [...alarmas].filter(([, t]) => t <= Date.now());
      for (const [nombre] of listas) {
        alarmas.delete(nombre);
        await objetos.get(nombre)?.objeto["alarm"]?.();
      }
      return listas.length;
    },
    /** Todo lo que hay guardado en todas las tablas, para mirarlo como lo miraría quien se lleva la base. */
    volcado: (): string => {
      const filas: unknown[] = [];
      for (const [nombre, { db }] of objetos) {
        for (const { name } of db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]) {
          filas.push([nombre, name, db.prepare(`SELECT * FROM ${name}`).all().map((f) => Object.fromEntries(Object.entries(f as object).map(([k, v]) => [k, v instanceof Uint8Array ? Buffer.from(v).toString("base64") : v])))]);
        }
      }
      return JSON.stringify(filas);
    },
    bases: () => new Map([...objetos].map(([n, o]) => [n, o.db])),
  };
}
