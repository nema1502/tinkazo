/**
 * Un SQLite de prueba con la forma de `ctx.storage.sql` de un Durable Object, hecho con
 * `node:sqlite`. Así las pruebas de unidad corren el SQL de verdad, sin red ni workerd.
 * No entra en el Worker.
 *
 * `transaccion` hace lo que `ctx.storage.transactionSync` en el objeto: todo o nada, y una
 * adentro de otra se deshace con la de afuera (con puntos de guardado). Y es más estricta que el
 * objeto en una cosa: si la función devuelve una promesa, lanza y deshace lo escrito. Un `await`
 * adentro de un tramo que reserva partiría el tramo en dos y otro pedido podría meterse en el medio:
 * así ninguna prueba deja pasar uno.
 */
import { DatabaseSync } from "node:sqlite";
import type { Sql } from "./cupos";

/** Lo que lanza `transaccion` si la función devolvió una promesa. */
export const TRANSACCION_CON_PROMESA = "transaccion-con-promesa";

const esPromesa = (v: unknown): v is PromiseLike<unknown> => (typeof v === "object" || typeof v === "function") && v !== null && typeof (v as { then?: unknown }).then === "function";

export function sqlDePrueba(db: DatabaseSync = new DatabaseSync(":memory:")): Sql & { db: DatabaseSync } {
  let profundidad = 0;
  return {
    db,
    exec(consulta, ...enlaces) {
      const st = db.prepare(consulta);
      const filas = /^\s*(select|with|pragma|explain)/i.test(consulta) ? (st.all(...(enlaces as never[])) as Array<Record<string, unknown>>) : (st.run(...(enlaces as never[])), []);
      return { toArray: () => filas };
    },
    transaccion<T>(fn: () => T): T {
      const punto = `t${++profundidad}`;
      db.exec(`SAVEPOINT ${punto}`);
      try {
        const v = fn();
        if (esPromesa(v)) {
          // Que la promesa no quede sin atender cuando falle sola: el error que importa es este.
          Promise.resolve(v).catch(() => undefined);
          throw new Error(TRANSACCION_CON_PROMESA);
        }
        db.exec(`RELEASE ${punto}`);
        return v;
      } catch (e) {
        db.exec(`ROLLBACK TO ${punto}`);
        db.exec(`RELEASE ${punto}`);
        throw e;
      } finally {
        profundidad--;
      }
    },
  };
}

/**
 * El mismo SQLite de prueba, donde toda consulta que cumpla `falla` lanza como lo haría una base llena o rota. Sirve para ver
 * que lo que se crea o se escribe al arrancar no tumba al objeto. Cambia `exec` del `sql` que recibe y lo devuelve.
 */
export function sqlQueFallaEn(falla: RegExp, sql: ReturnType<typeof sqlDePrueba> = sqlDePrueba()): ReturnType<typeof sqlDePrueba> {
  const exec = sql.exec;
  sql.exec = (consulta, ...enlaces) => {
    if (falla.test(consulta)) {
      throw new Error("SQLITE_FULL: database or disk is full");
    }
    return exec(consulta, ...enlaces);
  };
  return sql;
}
