/**
 * Si `sorteos_devueltos` no se puede crear al arrancar, el objeto sigue, pero sin esa tabla no se puede mirar el tope de cada
 * sorteo: ningún sello que entró tarde se devuelve solo. Cada devolución que habría salido queda para hacerla a mano, con el
 * motivo `sin-tope-por-sorteo`, y la falla queda anotada para el registro y el estado. Las demás tablas siguen como siempre.
 */
import { Keypair } from "@stellar/stellar-sdk/base";
import { describe, expect, it } from "vitest";
import { DIA_MS } from "./config";
import { Cupos } from "./cupos";
import { RONDA, escena } from "./devolucion-prueba";
import { DEVOLUCIONES_POR_DIA, DEVOLUCIONES_POR_DIA_EN_TOTAL } from "./servicio";
import { sqlDePrueba, sqlQueFallaEn } from "./sqlite-prueba";

const FALLA_CREATE = /CREATE TABLE IF NOT EXISTS sorteos_devueltos/;

/** Un `Cupos` sin la tabla de sorteos devueltos, con una cuenta y cómo dejar un sello suyo en `fallo` a una hora. */
function cuposConCuenta(sorteos: number) {
  const cupos = new Cupos(sqlQueFallaEn(FALLA_CREATE));
  const inicio = Date.now();
  const g = Keypair.random().publicKey();
  cupos.admitir(g, "cupon", inicio);
  cupos.otorgar({ usuario: `u-${g}`, cuenta: g, origen: "cupon", ref: `cupon:x:${g}`, sorteos, dias: 60 }, inicio);
  const lim = { maxSellos: 100, maxSorteos: 100, topeGeneral: 150_000_000, reservaSorteo: 82_000, porSorteos: true };
  const fallido = (hash: string, cuando: number) => {
    cupos.reservar({ hash, cuenta: g, metodo: "seal", estimado: 100_000, vence: Math.floor(cuando / 1000) + 240, ganadores: 1 }, cuando, lim);
    cupos.cerrar(hash, "fallo", 6_000);
  };
  const d = { ronda: RONDA, faltaban: 25, tope: DEVOLUCIONES_POR_DIA, topeGeneral: DEVOLUCIONES_POR_DIA_EN_TOTAL };
  return { cupos, inicio, g, fallido, d };
}

describe("el arranque sin la tabla de sorteos devueltos", () => {
  it("el constructor no lanza aunque el CREATE falle como con una base llena", () => {
    expect(() => new Cupos(sqlQueFallaEn(FALLA_CREATE))).not.toThrow();
  });

  it("la falla queda anotada con su error, para el registro y el estado, y con la base sana no hay nada", () => {
    const cupos = new Cupos(sqlQueFallaEn(FALLA_CREATE));
    expect(cupos.faltaSorteosDevueltos()).toBe(true);
    expect(cupos.errorDeSorteosDevueltos()).toBe("SQLITE_FULL: database or disk is full");
    const sana = new Cupos(sqlDePrueba());
    expect(sana.faltaSorteosDevueltos()).toBe(false);
    expect(sana.errorDeSorteosDevueltos()).toBeNull();
  });

  it("el exporte trae la tabla vacía y la purga no lanza", () => {
    const cupos = new Cupos(sqlQueFallaEn(FALLA_CREATE));
    expect(cupos.exportar(true).sorteos_devueltos).toEqual([]);
    expect(() => cupos.purgar(Date.now())).not.toThrow();
  });

  it("ninguna devolución sale sola, aunque los topes del día estén libres: sin el tope de cada sorteo no se devuelve", () => {
    const { cupos, inicio, g, fallido, d } = cuposConCuenta(2);
    const huellaLista = "ab".repeat(32);
    fallido("a".repeat(64), inicio);
    expect(cupos.devolverSelloTardio("a".repeat(64), inicio, { ...d, huellaLista })).toEqual({ que: "sin-tope-por-sorteo" });
    expect(cupos.quedan({ cuenta: g }, inicio).quedan).toBe(1);
    expect(cupos.exportar(true).devoluciones).toEqual([]);

    // Otro día, con el tope de la cuenta y el de todo el portero libres, tampoco.
    const otroDia = inicio + DIA_MS + 2;
    fallido("b".repeat(64), otroDia);
    expect(cupos.devolverSelloTardio("b".repeat(64), otroDia, { ...d, huellaLista })).toEqual({ que: "sin-tope-por-sorteo" });
    expect(cupos.quedan({ cuenta: g }, otroDia).quedan).toBe(0);
    expect(cupos.resumen(otroDia)).toMatchObject({ devueltos24h: 0 });
  });

  it("anotar una devolución manual pendiente no lanza y conserva su fila", () => {
    const { cupos, inicio, g } = cuposConCuenta(1);
    const hash = "c".repeat(64);
    expect(() => cupos.anotarPorDevolver(hash, g, inicio, "tope", "cd".repeat(32))).not.toThrow();
    expect(() => cupos.anotarPorDevolver("d".repeat(64), g, inicio, "sin-tope-por-sorteo", "cd".repeat(32))).not.toThrow();
    expect(cupos.exportar(true).devoluciones_pendientes).toMatchObject([
      { hash, cuenta: g, motivo: "tope" },
      { hash: "d".repeat(64), cuenta: g, motivo: "sin-tope-por-sorteo" },
    ]);
  });

  it("en el portero, el sello que entró tarde queda para devolverlo a mano, con su motivo, y /cupo no promete la devolución", async () => {
    const s = escena({ sql: sqlQueFallaEn(FALLA_CREATE) });
    const m = await s.portero();
    const org = s.admitida(2);
    const t = s.sello(org);
    expect((await m.procesar(t.xdr)).estado).toBe(200);
    s.entroTarde(t);
    s.pasaLaEspera();
    await m.reconciliar();
    expect(s.quedan(org)).toBe(1);
    expect(s.e.anotado).toContainEqual({ evento: "devolucion-negada", datos: { hash: t.hash.slice(0, 8), motivo: "sin-tope-por-sorteo" } });
    expect(s.e.anotado.some((x) => x.evento === "sorteo-devuelto")).toBe(false);
    const pendientes = s.e.cupos.exportar(true).devoluciones_pendientes;
    expect(pendientes).toMatchObject([{ hash: t.hash, cuenta: org.publicKey(), motivo: "sin-tope-por-sorteo" }]);
    expect(s.e.cupos.resumen(s.e.ahora)).toMatchObject({ devueltos24h: 0, porDevolver24h: 1 });
    // El sitio promete la devolución solo con `devuelve: true`, y el portero no la va a hacer.
    expect((await m.cupoDe(org.publicKey())).cuerpo).toMatchObject({ devuelve: false });
  });

  it("con la base sana el exporte inicial sigue trayendo la tabla vacía, y /cupo sí promete la devolución", async () => {
    expect(new Cupos(sqlDePrueba()).exportar(true).sorteos_devueltos).toEqual([]);
    const s = escena();
    const m = await s.portero();
    const org = s.admitida(1);
    expect((await m.cupoDe(org.publicKey())).cuerpo).toMatchObject({ devuelve: true });
  });
});
