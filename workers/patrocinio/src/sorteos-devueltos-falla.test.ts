/**
 * Si `sorteos_devueltos` no se puede crear al arrancar, el objeto sigue y las devoluciones conservan los topes del día.
 * Solo se deja de aplicar el tope de cada sorteo, que necesita esa tabla. Las demás tablas y consultas siguen como siempre.
 */
import { Keypair } from "@stellar/stellar-sdk/base";
import { describe, expect, it } from "vitest";
import { DIA_MS } from "./config";
import { Cupos } from "./cupos";
import { RONDA } from "./devolucion-prueba";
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

  it("el exporte trae la tabla vacía y la purga no lanza", () => {
    const cupos = new Cupos(sqlQueFallaEn(FALLA_CREATE));
    expect(cupos.exportar(true).sorteos_devueltos).toEqual([]);
    expect(() => cupos.purgar(Date.now())).not.toThrow();
  });

  it("la devolución sigue con los topes del día aunque dos sellos sean de la misma lista", () => {
    const { cupos, inicio, fallido, d } = cuposConCuenta(2);
    const huellaLista = "ab".repeat(32);
    fallido("a".repeat(64), inicio);
    expect(cupos.devolverSelloTardio("a".repeat(64), inicio, { ...d, huellaLista })).toEqual({ que: "devuelto", sorteos: 1 });

    // Sin la tabla no se aplica el tope de cada sorteo: con el día libre, la misma lista vuelve a devolverse.
    const otroDia = inicio + DIA_MS + 2;
    fallido("b".repeat(64), otroDia);
    expect(cupos.devolverSelloTardio("b".repeat(64), otroDia, { ...d, huellaLista })).toEqual({ que: "devuelto", sorteos: 1 });
  });

  it("anotar una devolución manual pendiente no lanza y conserva su fila", () => {
    const { cupos, inicio, g } = cuposConCuenta(1);
    const hash = "c".repeat(64);
    expect(() => cupos.anotarPorDevolver(hash, g, inicio, "tope", "cd".repeat(32))).not.toThrow();
    expect(cupos.exportar(true).devoluciones_pendientes).toMatchObject([{ hash, cuenta: g, motivo: "tope" }]);
  });

  it("con la base sana el exporte inicial sigue trayendo la tabla vacía", () => {
    expect(new Cupos(sqlDePrueba()).exportar(true).sorteos_devueltos).toEqual([]);
  });
});
