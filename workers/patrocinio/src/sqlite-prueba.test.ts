import { describe, expect, it } from "vitest";
import { TRANSACCION_CON_PROMESA, sqlDePrueba } from "./sqlite-prueba";

/**
 * El SQLite de prueba: `transaccion` es todo o nada como `transactionSync` del objeto, y además lanza si la función devuelve
 * una promesa. Así nadie mete un `await` en un tramo que reserva (la llave mira y escribe sus dos claves en un solo tramo).
 */

function base() {
  const sql = sqlDePrueba();
  sql.exec("CREATE TABLE t (x INTEGER)");
  const cuantas = () => Number(sql.exec("SELECT COUNT(*) AS n FROM t").toArray()[0]?.n);
  return { sql, cuantas };
}

describe("sqlDePrueba.transaccion", () => {
  it("lanza si la función devuelve una promesa, y deshace lo que escribió antes de devolverla", () => {
    const { sql, cuantas } = base();
    expect(() =>
      sql.transaccion(async () => {
        sql.exec("INSERT INTO t (x) VALUES (1)");
        await Promise.resolve();
        sql.exec("INSERT INTO t (x) VALUES (2)");
      }),
    ).toThrow(TRANSACCION_CON_PROMESA);
    expect(cuantas()).toBe(0);
  });

  it("también con algo que se hace pasar por promesa, y una promesa que después falla no queda sin atender", async () => {
    const { sql, cuantas } = base();
    expect(() => sql.transaccion(() => ({ then: () => undefined }))).toThrow(TRANSACCION_CON_PROMESA);
    expect(() =>
      sql.transaccion(async () => {
        sql.exec("INSERT INTO t (x) VALUES (3)");
        throw new Error("falla-despues");
      }),
    ).toThrow(TRANSACCION_CON_PROMESA);
    // Si el rechazo quedara sin atender, la prueba entera fallaría al terminar.
    await new Promise((listo) => setTimeout(listo, 0));
    expect(cuantas()).toBe(0);
  });

  it("adentro de otra, la de afuera también se deshace", () => {
    const { sql, cuantas } = base();
    expect(() =>
      sql.transaccion(() => {
        sql.exec("INSERT INTO t (x) VALUES (1)");
        return sql.transaccion(() => Promise.resolve(7));
      }),
    ).toThrow(TRANSACCION_CON_PROMESA);
    expect(cuantas()).toBe(0);
  });

  it("lo de siempre sigue igual: devuelve el valor, escribe, deshace si lanza y anida", () => {
    const { sql, cuantas } = base();
    expect(sql.transaccion(() => (sql.exec("INSERT INTO t (x) VALUES (1)"), 5))).toBe(5);
    expect(() =>
      sql.transaccion(() => {
        sql.exec("INSERT INTO t (x) VALUES (2)");
        throw new Error("no");
      }),
    ).toThrow("no");
    sql.transaccion(() => sql.transaccion(() => sql.exec("INSERT INTO t (x) VALUES (3)")));
    expect(cuantas()).toBe(2);
    // Un valor que no es promesa, aunque sea un objeto o una función, pasa.
    expect(sql.transaccion(() => ({ ok: true }))).toEqual({ ok: true });
    const f = () => 1;
    expect(sql.transaccion(() => f)).toBe(f);
  });
});
