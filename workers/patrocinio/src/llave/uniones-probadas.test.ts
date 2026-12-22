/**
 * La unión sola de las cuentas de antes: solo se unen los usuarios cuyo correo comprobó el proveedor. Uno que solo tiene la huella
 * de su correo en el índice no se une solo: lo lee el relleno del libro, y le queda el camino de las dos sesiones.
 */
import { describe, expect, it } from "vitest";
import { sqlDePrueba } from "../sqlite-prueba";
import { Cupos } from "../cupos";
import { TurnoDeFichas } from "../fichas-proveedor";
import type { FichaDelRegalo } from "../pollar";
import { conciliarRegalo } from "./conciliacion";
import { rellenarLibro } from "./relleno-libro";
import { crearTablasDeLlave } from "./tablas-llave";
import { Uniones } from "./uniones";

const HUELLA = `c1:${"a".repeat(64)}`;
const PERSONA = `v1:${"b".repeat(64)}`;
const T = Date.UTC(2026, 11, 18, 12, 0, 0);

function montar() {
  const sql = sqlDePrueba();
  new Cupos(sql);
  crearTablasDeLlave(sql);
  const delLibro = (usuario: string) => sql.exec("INSERT INTO derechos (usuario, cuenta, origen, ref, sorteos, usados, creado, vence) VALUES (?, NULL, 'cupon', ?, 3, 0, ?, ?)", usuario, `cupon:${usuario}`, T - 1000, T + 86_400_000);
  const conHuella = (usuario: string) => sql.exec("INSERT INTO huellas_del_libro (huella, usuario, cuenta, creado) VALUES (?, ?, NULL, ?)", HUELLA, usuario, T - 1000);
  return { sql, delLibro, conHuella, uniones: new Uniones(sql) };
}

describe("un correo que la ficha dice sin comprobar", () => {
  const sinComprobar = async (): Promise<FichaDelRegalo> => ({ ok: true, correo: "ana@gmail.com", probado: false });
  const huellaDe = async () => HUELLA;

  it("no ocupa el regalo de ese correo: el suyo queda con la marca sin correo", async () => {
    const m = montar();
    const d = { sql: m.sql, ficha: sinComprobar, huellaDe, turno: new TurnoDeFichas(() => T), reloj: () => T };
    expect(await conciliarRegalo(d, { usuario: "pollar-1", creado: T })).toBe("sin-correo");
    expect(m.sql.exec("SELECT camino, quien FROM regalos_unicos").toArray()).toEqual([{ camino: "proveedor-sin-correo", quien: "pollar-1" }]);
  });

  it("no entra al índice del libro ni se une solo", async () => {
    const m = montar();
    m.delLibro("pollar-1");
    m.sql.exec("INSERT INTO personas (persona, huella_correo, creada, ultimo) VALUES (?, ?, ?, ?)", PERSONA, HUELLA, T, T);
    const d = { sql: m.sql, ficha: sinComprobar, fichaDeCuenta: sinComprobar, huellaDe, turno: new TurnoDeFichas(() => T), reloj: () => T };
    const r = await rellenarLibro(d, { despues: "", cuantos: 10, contar: false });
    expect(r.cuerpo).toMatchObject({ vistos: 1, sinCorreo: 1, probados: 0, unidos: 0, faltan: 0 });
    expect(m.uniones.usuariosDeLaHuella(HUELLA)).toEqual([]);
    expect(m.uniones.personaDe("pollar-1")).toBeNull();
  });
});

describe("la unión sola con la huella del correo", () => {
  it("un usuario del proveedor sin correo probado no se une solo, y queda para las dos sesiones", () => {
    const m = montar();
    m.delLibro("pollar-1");
    m.conHuella("pollar-1");
    expect(m.uniones.unirSola(PERSONA, HUELLA, T)).toEqual({ resultado: "sin-probar" });
    expect(m.uniones.personaDe("pollar-1")).toBeNull();
  });

  it("un usuario de la huella sin la marca y unido a otra persona frena la unión de los que sí la tienen: ocupada", () => {
    const m = montar();
    const OTRA = `v1:${"c".repeat(64)}`;
    for (const u of ["pollar-1", "pollar-2"]) {
      m.delLibro(u);
      m.conHuella(u);
    }
    m.sql.exec("INSERT INTO correo_probado (usuario, creado) VALUES (?, ?)", "pollar-1", T);
    m.sql.exec("INSERT INTO uniones (usuario, persona, cuenta, via, creado) VALUES (?, ?, NULL, 'dos-sesiones', ?)", "pollar-2", OTRA, T - 1);
    expect(m.uniones.unirSola(PERSONA, HUELLA, T)).toEqual({ resultado: "ocupada" });
    expect(m.uniones.personaDe("pollar-1")).toBeNull();
  });

  it("con usuarios de la huella con la marca y sin ella, se unen los marcados y los otros quedan sin unir", () => {
    const m = montar();
    for (const u of ["pollar-1", "pollar-2"]) {
      m.delLibro(u);
      m.conHuella(u);
    }
    m.sql.exec("INSERT INTO correo_probado (usuario, creado) VALUES (?, ?)", "pollar-1", T);
    expect(m.uniones.unirSola(PERSONA, HUELLA, T)).toEqual({ resultado: "unida", cuantos: 1 });
    expect(m.uniones.personaDe("pollar-1")).toBe(PERSONA);
    expect(m.uniones.personaDe("pollar-2")).toBeNull();
  });

  it("un usuario del proveedor que entró con Google sí se une solo", () => {
    const m = montar();
    m.delLibro("pollar-1");
    m.conHuella("pollar-1");
    m.sql.exec("INSERT INTO correo_probado (usuario, creado) VALUES (?, ?)", "pollar-1", T);
    expect(m.uniones.unirSola(PERSONA, HUELLA, T)).toEqual({ resultado: "unida", cuantos: 1 });
    expect(m.uniones.personaDe("pollar-1")).toBe(PERSONA);
  });

  it("las altas a mano de una cuenta G siguen la misma regla: se unen con el correo de su ficha comprobado", () => {
    const m = montar();
    const G = "cuenta:GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";
    m.delLibro(G);
    m.conHuella(G);
    expect(m.uniones.unirSola(PERSONA, HUELLA, T)).toEqual({ resultado: "sin-probar" });
    m.sql.exec("INSERT INTO correo_probado (usuario, creado) VALUES (?, ?)", G, T);
    expect(m.uniones.unirSola(PERSONA, HUELLA, T)).toEqual({ resultado: "unida", cuantos: 1 });
  });

  it("uno que el relleno leyó y la ficha no comprueba no se une solo", () => {
    const m = montar();
    m.delLibro("pollar-1");
    m.conHuella("pollar-1");
    m.sql.exec("INSERT INTO correo_probado (usuario, probado, creado) VALUES ('pollar-1', 0, ?)", T);
    expect(m.uniones.unirSola(PERSONA, HUELLA, T)).toEqual({ resultado: "sin-probar" });
  });

  it("una unión que ya estaba hecha no se toca: la persona sigue con sus cuentas y el repetido no une a nadie más", () => {
    const m = montar();
    m.delLibro("pollar-1");
    m.conHuella("pollar-1");
    m.sql.exec("INSERT INTO uniones (usuario, persona, cuenta, via, creado) VALUES (?, ?, NULL, 'correo', ?)", "pollar-1", PERSONA, T - 1);
    expect(m.uniones.unirSola(PERSONA, HUELLA, T)).toEqual({ resultado: "nada" });
    expect(m.uniones.personaDe("pollar-1")).toBe(PERSONA);
  });

  it("un usuario de antes con huella y sin vía conocida no queda probado ni en el primer arranque ni en el segundo", () => {
    const m = montar();
    m.delLibro("pollar-1");
    m.delLibro("pollar-2");
    m.conHuella("pollar-1");
    m.sql.exec("INSERT INTO regalos_unicos (huella, camino, quien, ref, creado) VALUES (?, 'proveedor', 'pollar-2', 'gratis:pollar-2', ?)", HUELLA, T - 1);
    // Otro arranque del objeto con lo de antes ya en el índice.
    crearTablasDeLlave(m.sql);
    expect(m.sql.exec("SELECT usuario FROM correo_probado").toArray()).toEqual([]);
    crearTablasDeLlave(m.sql);
    expect(m.sql.exec("SELECT usuario FROM correo_probado").toArray()).toEqual([]);
    expect(m.uniones.unirSola(PERSONA, HUELLA, T)).toEqual({ resultado: "sin-probar" });
  });

  it("un usuario que el relleno suma al índice después de un arranque no queda probado en el arranque siguiente", () => {
    const m = montar();
    m.delLibro("pollar-3");
    m.conHuella("pollar-3");
    crearTablasDeLlave(m.sql);
    expect(m.sql.exec("SELECT usuario FROM correo_probado WHERE usuario = 'pollar-3'").toArray()).toEqual([]);
    expect(m.uniones.unirSola(PERSONA, HUELLA, T)).toEqual({ resultado: "sin-probar" });
  });

  it("un usuario ya marcado al entrar con Google sigue marcado después de otro arranque, y uno borrado a mano no reaparece", () => {
    const m = montar();
    for (const u of ["pollar-1", "pollar-2"]) {
      m.delLibro(u);
      m.conHuella(u);
    }
    m.sql.exec("INSERT INTO correo_probado (usuario, creado) VALUES ('pollar-1', ?), ('pollar-2', ?)", T, T);
    m.sql.exec("DELETE FROM correo_probado WHERE usuario = 'pollar-2'");
    crearTablasDeLlave(m.sql);
    const marcados = m.sql.exec("SELECT usuario FROM correo_probado ORDER BY usuario").toArray().map((f) => String(f.usuario));
    expect(marcados).toEqual(["pollar-1"]);
  });
});
