import { describe, expect, it } from "vitest";
import { Cupos } from "../cupos";
import { sqlDePrueba } from "../sqlite-prueba";
import { pendientes, ponerAlDia, quitarPendiente } from "./conciliacion";
import { SIN_CONCILIAR } from "./personas";
import { crearTablasDeLlave } from "./tablas-llave";

/**
 * La cuenta guardada de los regalos del proveedor sin conciliar: suma solo lo que se dio desde la última vez, por el id de
 * `derechos`, y es siempre la misma que contar de una vez.
 */

const T = 1_800_000_000_000;

function nuevo() {
  const sql = sqlDePrueba();
  const cupos = new Cupos(sql);
  crearTablasDeLlave(sql);
  const dar = (ref: string, origen = "gratis") => cupos.otorgar({ usuario: ref.split(":").pop() ?? "x", cuenta: null, origen, ref, sorteos: 3, dias: 60 }, T);
  const hasta = () => Number(sql.exec("SELECT valor FROM conciliacion WHERE clave = 'hasta'").toArray()[0]?.valor ?? 0);
  const maximo = () => Number(sql.exec("SELECT MAX(id) AS n FROM derechos").toArray()[0]?.n ?? 0);
  const deUnaVez = () => Number(sql.exec(`SELECT COUNT(*) AS n ${SIN_CONCILIAR}`).toArray()[0]?.n);
  return { sql, dar, hasta, maximo, deUnaVez };
}

describe("la cuenta de los regalos sin conciliar", () => {
  it("guarda hasta qué derecho miró: la vez siguiente recorre solo lo nuevo, y sin nada nuevo no recorre nada", () => {
    const e = nuevo();
    e.dar("gratis:usr_1");
    // Lo que no es un primer regalo del proveedor no cuenta, pero sí se pasa por encima.
    e.dar("cupon:x:usr_2", "cupon");
    e.dar("mes:2026-12:usr_3");
    expect(ponerAlDia(e.sql)).toBe(1);
    const tope = e.maximo();
    expect(e.hasta()).toBe(tope);
    // Desde acá, se mira qué rango recorre.
    const recorridos: unknown[][] = [];
    const exec = e.sql.exec;
    e.sql.exec = (consulta, ...enlaces) => {
      if (consulta.includes("substr(d.ref")) recorridos.push(enlaces);
      return exec(consulta, ...enlaces);
    };
    e.dar("gratis:usr_4");
    expect(ponerAlDia(e.sql)).toBe(2);
    expect(recorridos).toEqual([[tope, tope + 1]]);
    expect(ponerAlDia(e.sql)).toBe(2);
    expect(recorridos).toHaveLength(1);
    expect(e.deUnaVez()).toBe(2);
  });

  it("quitar uno que no está en la lista no descuenta, y la cuenta nunca baja de cero", () => {
    const e = nuevo();
    e.dar("gratis:usr_1");
    expect(ponerAlDia(e.sql)).toBe(1);
    // Uno nuevo, todavía no contado: quitarlo no toca la cuenta (al ponerla al día ya tiene su fila y no se suma).
    e.dar("gratis:usr_2");
    e.sql.exec("INSERT INTO regalos_unicos (huella, camino, quien, ref, creado) VALUES ('sin-correo|gratis:usr_2', 'proveedor-sin-correo', 'usr_2', 'gratis:usr_2', ?)", T);
    quitarPendiente(e.sql, "gratis:usr_2");
    expect(pendientes(e.sql)).toBe(1);
    expect(ponerAlDia(e.sql)).toBe(1);
    // El contado, con su fila: sale de la lista y de la cuenta, una sola vez.
    e.sql.exec("INSERT INTO regalos_unicos (huella, camino, quien, ref, creado) VALUES ('sin-correo|gratis:usr_1', 'proveedor-sin-correo', 'usr_1', 'gratis:usr_1', ?)", T);
    quitarPendiente(e.sql, "gratis:usr_1");
    quitarPendiente(e.sql, "gratis:usr_1");
    expect(pendientes(e.sql)).toBe(0);
    expect(ponerAlDia(e.sql)).toBe(0);
    expect(e.deUnaVez()).toBe(0);
  });
});
