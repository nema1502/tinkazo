import { StrKey } from "@stellar/stellar-sdk/base";
import { describe, expect, it } from "vitest";
import { codigo } from "../altas-prueba";
import { montarPagos } from "../cobros-prueba";
import { DIA_MS, type Env } from "../config";
import { Cupos, type Limites, MINIMO_PARA_USAR_MS } from "../cupos";
import { DEVOLUCIONES_POR_DIA, DEVOLUCIONES_POR_DIA_EN_TOTAL, DEVOLUCIONES_POR_DIA_EN_TOTAL_PERSONAS, TOPES_DE_DEVOLUCION } from "../servicio";
import { sqlDePrueba, sqlQueFallaEn } from "../sqlite-prueba";

/**
 * Lo de la llave en los cupos: `uso.titular` y `derechos.pagador`. Con titular, el cupo del mes, los derechos y las
 * devoluciones son de la persona y no de cada una de sus cuentas C. Los derechos del portero no se gastan en el camino del
 * proveedor ni cuentan en su piso de créditos. El gasto de la llave y el de las G no se tocan. Sin titular, nada cambia.
 */

const persona = (n: number) => `v1:${n.toString(16).padStart(64, "0")}`;
const cuentaC = (n: number) => StrKey.encodeContract(Buffer.alloc(32, n));
const cuentaG = (n: number) => StrKey.encodeEd25519PublicKey(Buffer.alloc(32, n));
const T = Date.UTC(2026, 11, 8, 12, 0, 0);
const XLM = 10_000_000;
/** Los topes de la persona: los sorteos oficiales los pide el titular, aunque `porSorteos` no lo diga. */
const LIM_PERSONA: Limites = { maxSellos: 5, maxSorteos: 10, topeGeneral: 8 * XLM, reservaSorteo: 82_000, porSorteos: false };
const LIM_G: Limites = { maxSellos: 20, maxSorteos: 20, topeGeneral: 15 * XLM, reservaSorteo: 82_000, porSorteos: true };

let n = 0;
const hash = () => (++n).toString(16).padStart(64, "0");

function nuevo() {
  const sql = sqlDePrueba();
  const cupos = new Cupos(sql);
  /** Sorteos del portero para una persona: su regalo o un derecho cualquiera, con `pagador` igual a `portero`. */
  const darPersona = (p: string, sorteos: number, dias = 60, ref = `llave-gratis:${p}`) => cupos.otorgar({ usuario: p, cuenta: null, origen: "gratis", ref, sorteos, dias, pagador: "portero" }, T);
  /** Sorteos del proveedor para una cuenta G del libro. */
  const darG = (g: string, sorteos: number) => {
    cupos.admitir(g, "cupon", T);
    cupos.otorgar({ usuario: `usr-${g}`, cuenta: g, origen: "cupon", ref: `cupon:h:${g}`, sorteos, dias: 60 }, T);
  };
  const sellar = (cuenta: string, titular: string | null, ahora = T, lim = titular ? LIM_PERSONA : LIM_G, estimado = 1_000_000) => {
    const h = hash();
    return { h, r: cupos.reservar({ hash: h, cuenta, metodo: "seal", estimado, vence: Math.floor(ahora / 1000) + 240, ganadores: 1, titular }, ahora, lim) };
  };
  const derechosDe = (usuario: string) => sql.exec("SELECT ref, sorteos, usados, cuenta, pagador, vence FROM derechos WHERE usuario = ? ORDER BY id", usuario).toArray();
  return { sql, cupos, darPersona, darG, sellar, derechosDe };
}

describe("con titular, el cupo y los derechos son de la persona", () => {
  it("una persona con cuatro cuentas C comparte un solo cupo del mes y sus derechos", () => {
    const e = nuevo();
    const ana = persona(1);
    e.darPersona(ana, 100);
    const cs = [1, 2, 3, 4].map(cuentaC);
    for (let i = 0; i < 5; i++) expect(e.sellar(cs[i % 4] as string, ana).r, `sello ${i + 1}`).toMatchObject({ ok: true });
    // El sexto, de cualquiera de sus cuentas, ya no entra: el cupo es uno solo.
    for (const c of cs) expect(e.sellar(c, ana).r).toMatchObject({ ok: false, motivo: "cupo-cuenta", que: "sellos", max: 5 });
    expect(e.cupos.consultar(ana, T, LIM_PERSONA).sellos).toBe(5);
    for (const c of cs) expect(e.cupos.consultar(c, T, LIM_PERSONA).sellos, "la cuenta C no tiene cupo propio").toBe(0);
    // Los cinco sorteos salieron del derecho de la persona.
    expect(e.cupos.quedan({ usuario: ana }, T, "portero").quedan).toBe(95);
    // Otra persona tiene el suyo, aunque selle con una de esas mismas cuentas.
    const beto = persona(2);
    e.darPersona(beto, 3);
    expect(e.sellar(cs[0] as string, beto).r).toMatchObject({ ok: true });
  });

  it("sin derechos del portero no sella, también con porSorteos apagado (la red de prueba)", () => {
    const e = nuevo();
    const ana = persona(3);
    expect(e.sellar(cuentaC(9), ana).r).toEqual({ ok: false, motivo: "sin-sorteos", vencieron: 0 });
    // Un derecho del proveedor con su nombre no le sirve: los caminos no se cruzan.
    e.sql.exec("INSERT INTO derechos (usuario, cuenta, origen, ref, sorteos, usados, creado, vence) VALUES (?, NULL, 'admin', 'admin:x', 5, 0, ?, ?)", ana, T, T + DIA_MS);
    expect(e.sellar(cuentaC(9), ana).r).toMatchObject({ ok: false, motivo: "sin-sorteos" });
    // Con uno del portero, sí, y gasta ese.
    e.darPersona(ana, 2);
    expect(e.sellar(cuentaC(9), ana).r).toMatchObject({ ok: true });
    expect(e.derechosDe(ana).map((d) => [d.pagador, d.usados])).toEqual([
      [null, 0],
      ["portero", 1],
    ]);
  });

  it("la fila de uso guarda la cuenta C y el titular; lo guardado para el sorteo y el sello del portero, la cuenta C", () => {
    const e = nuevo();
    const ana = persona(4);
    e.darPersona(ana, 5);
    const c = cuentaC(4);
    const h = hash();
    e.cupos.reservar({ hash: h, cuenta: c, metodo: "seal", estimado: 1, vence: 1, ganadores: 1, titular: ana, sello: { huellaLista: "ab".repeat(32), ronda: 7 } }, T, LIM_PERSONA);
    expect(e.cupos.buscar(h)).toMatchObject({ cuenta: c, titular: ana, metodo: "seal", estado: "reservado" });
    expect(e.sql.exec("SELECT cuenta FROM reserva WHERE hash = ?", h).toArray()).toEqual([{ cuenta: c }]);
    expect(e.cupos.selloDelPortero(c, "ab".repeat(32), 7)).toBe(h);
  });

  it("un titular sin la forma de una persona lanza: nunca se anota a medias", () => {
    const e = nuevo();
    expect(() => e.sellar(cuentaC(1), "google:123")).toThrow("reservar-titular");
    expect(() => e.sellar(cuentaC(1), `v1:${"x".repeat(64)}`)).toThrow("reservar-titular");
    expect(e.sql.exec("SELECT COUNT(*) AS n FROM uso").toArray()).toEqual([{ n: 0 }]);
  });
});

describe("las devoluciones vuelven al titular y copian el pagador", () => {
  it("devolver: el sello vuelve al cupo de la persona y el sorteo a su derecho", () => {
    const e = nuevo();
    const ana = persona(5);
    e.darPersona(ana, 3);
    const { h } = e.sellar(cuentaC(5), ana);
    expect(e.cupos.consultar(ana, T, LIM_PERSONA).sellos).toBe(1);
    e.cupos.devolver(h, T);
    expect(e.cupos.consultar(ana, T, LIM_PERSONA).sellos).toBe(0);
    expect(e.cupos.quedan({ usuario: ana }, T, "portero").quedan).toBe(3);
    expect(e.cupos.buscar(h)?.estado).toBe("devuelto");
  });

  it("devolver con el derecho por vencer: vuelve en uno nuevo de la persona, sin cuenta y del portero", () => {
    const e = nuevo();
    const ana = persona(6);
    // Un derecho que se renueva por mes y vence en 10 minutos: el sorteo devuelto no puede volver a él.
    e.cupos.otorgar({ usuario: ana, cuenta: null, origen: "gratis", ref: `mes:2026-12:${ana}`, sorteos: 1, dias: 1, vence: T + 10 * 60_000, pagador: "portero" }, T);
    const { h } = e.sellar(cuentaC(6), ana);
    e.cupos.devolver(h, T);
    const nuevos = e.derechosDe(ana).filter((d) => String(d.ref).startsWith("devuelto:"));
    expect(nuevos).toEqual([{ ref: `devuelto:${h}:1`, sorteos: 1, usados: 0, cuenta: null, pagador: "portero", vence: T + DIA_MS }]);
    expect(e.cupos.prometido(T).sorteos).toBe(0);
  });

  it("el tope de devoluciones de todo el portero: las cuentas G y las personas de la llave, cada una en su bolsa", () => {
    const e = nuevo();
    const topes = { tope: 1, topeGeneral: 3, topePersonas: 2 };
    const devuelta = (n: number, cuenta: string, ms = T - 1000) => e.sql.exec("INSERT INTO devoluciones (hash, cuenta, ms, sorteos, ronda, faltaban) VALUES (?, ?, ?, 1, 9, 25)", `${n}`.padStart(64, "0"), cuenta, ms);
    const g = (n: number) => StrKey.encodeEd25519PublicKey(Buffer.alloc(32, n));
    const topeDe = (cuenta: string) => e.cupos.topeDeDevoluciones(cuenta, T, topes);
    // Una de una persona y dos de cuentas G: ninguna bolsa llena, aunque entre todas sean tres.
    devuelta(1, persona(21));
    devuelta(11, g(2));
    devuelta(12, g(3));
    expect(topeDe(persona(30))).toBeNull();
    expect(topeDe(g(1))).toBeNull();
    // La segunda de una persona llena la de las personas (2), no la de las G.
    devuelta(2, persona(22));
    expect(topeDe(persona(30))).toBe("tope-general");
    expect(topeDe(g(1))).toBeNull();
    // La tercera de una G llena la de las G (3).
    devuelta(13, g(4));
    expect(topeDe(g(1))).toBe("tope-general");
    // Lo de hace más de un día no cuenta en ninguna de las dos.
    const otro = nuevo();
    for (let i = 1; i <= 3; i++) otro.sql.exec("INSERT INTO devoluciones (hash, cuenta, ms, sorteos, ronda, faltaban) VALUES (?, ?, ?, 1, 9, 25)", `${i}`.padStart(64, "0"), persona(20 + i), T - DIA_MS - 1);
    expect(otro.cupos.topeDeDevoluciones(persona(30), T, topes)).toBeNull();
    // El tope de cada una sigue: una persona con su devolución del día, `tope`.
    expect(topeDe(persona(21))).toBe("tope");
  });

  it("el portero pide el tope de las personas aparte del de las G, con el mismo número", () => {
    expect(TOPES_DE_DEVOLUCION).toEqual({ tope: DEVOLUCIONES_POR_DIA, topeGeneral: DEVOLUCIONES_POR_DIA_EN_TOTAL, topePersonas: DEVOLUCIONES_POR_DIA_EN_TOTAL_PERSONAS });
    expect(DEVOLUCIONES_POR_DIA_EN_TOTAL_PERSONAS).toBe(DEVOLUCIONES_POR_DIA_EN_TOTAL);
  });

  it("devolverSelloTardio: al titular, con el pagador copiado, y el tope del día es de la persona y no de cada cuenta", () => {
    const e = nuevo();
    const ana = persona(7);
    // Un derecho que vence antes del mínimo para usarlo: el devuelto nace nuevo, de la persona.
    e.darPersona(ana, 2, 1);
    const ahora = T + DIA_MS - MINIMO_PARA_USAR_MS + 1;
    const a = e.sellar(cuentaC(7), ana);
    const b = e.sellar(cuentaC(8), ana);
    e.cupos.cerrar(a.h, "fallo", 6_000);
    e.cupos.cerrar(b.h, "fallo", 6_000);
    const d = { ronda: 9, faltaban: 25, tope: 1, topeGeneral: 5 };
    expect(e.cupos.devolverSelloTardio(a.h, ahora, { ...d, huellaLista: "aa".repeat(32) })).toEqual({ que: "devuelto", sorteos: 1, aNuevo: 1 });
    // La segunda devolución del día es de la misma persona, aunque el sello sea de otra de sus cuentas.
    expect(e.cupos.devolverSelloTardio(b.h, ahora, { ...d, huellaLista: "bb".repeat(32) })).toEqual({ que: "tope" });
    expect(e.sql.exec("SELECT cuenta FROM devoluciones").toArray()).toEqual([{ cuenta: ana }]);
    const nuevos = e.derechosDe(ana).filter((x) => String(x.ref).startsWith("devuelto:"));
    expect(nuevos).toEqual([{ ref: `devuelto:${a.h}:1`, sorteos: 1, usados: 0, cuenta: null, pagador: "portero", vence: ahora + DIA_MS }]);
    expect(e.cupos.consultar(ana, T, LIM_PERSONA).sellos).toBe(1);
    // Lo de la persona no cuenta para el piso del proveedor, tampoco lo devuelto.
    expect(e.cupos.prometido(ahora).sorteos).toBe(0);
  });

  it("anotarPorDevolver deja el sorteo devuelto a nombre de la persona", () => {
    const e = nuevo();
    const ana = persona(8);
    e.darPersona(ana, 2);
    const a = e.sellar(cuentaC(9), ana);
    e.cupos.cerrar(a.h, "fallo", 6_000);
    e.cupos.anotarPorDevolver(a.h, cuentaC(9), T, "tope", "CC".repeat(32));
    expect(e.sql.exec("SELECT cuenta, huella_lista FROM sorteos_devueltos").toArray()).toEqual([{ cuenta: ana, huella_lista: "cc".repeat(32) }]);
  });
});

describe("dos mundos de derechos", () => {
  it("prometido no cambia con doscientas personas con derechos del portero", () => {
    const e = nuevo();
    e.darG(cuentaG(1), 3);
    const antes = e.cupos.prometido(T);
    expect(antes.sorteos).toBe(3);
    for (let i = 0; i < 200; i++) e.darPersona(persona(1000 + i), 3);
    expect(e.cupos.prometido(T)).toEqual(antes);
  });

  it("una cuenta G no gasta ni ve un derecho del portero, aunque tenga su cuenta", () => {
    const e = nuevo();
    const g = cuentaG(2);
    e.cupos.admitir(g, "cupon", T);
    // A mano: un derecho del portero con la cuenta de la G (otorgar no lo deja escribir).
    e.sql.exec("INSERT INTO derechos (usuario, cuenta, origen, ref, sorteos, usados, creado, vence, pagador) VALUES (?, ?, 'gratis', 'x', 5, 0, ?, ?, 'portero')", persona(9), g, T, T + DIA_MS);
    expect(e.cupos.quedan({ cuenta: g }, T).quedan).toBe(0);
    expect(e.sellar(g, null).r).toEqual({ ok: false, motivo: "sin-sorteos", vencieron: 0 });
  });

  it("otorgar: uno del portero es de una persona y sin cuenta; uno del proveedor nunca es de una persona", () => {
    const e = nuevo();
    const base = { origen: "gratis" as const, sorteos: 1, dias: 1 };
    expect(() => e.cupos.otorgar({ ...base, usuario: "usr_1", cuenta: null, ref: "a", pagador: "portero" }, T)).toThrow("derecho-pagador");
    expect(() => e.cupos.otorgar({ ...base, usuario: persona(1), cuenta: cuentaG(1), ref: "b", pagador: "portero" }, T)).toThrow("derecho-pagador");
    expect(() => e.cupos.otorgar({ ...base, usuario: persona(1), cuenta: null, ref: "c" }, T)).toThrow("derecho-usuario");
    expect(() => e.cupos.otorgar({ ...base, usuario: persona(1), cuenta: null, ref: "d", pagador: "proveedor" }, T)).toThrow("derecho-usuario");
    expect(e.cupos.otorgar({ ...base, usuario: persona(1), cuenta: null, ref: "e", pagador: "portero" }, T)).toEqual({ repetido: false });
    expect(e.cupos.otorgar({ ...base, usuario: "usr_1", cuenta: null, ref: "f" }, T)).toEqual({ repetido: false });
    expect(e.sql.exec("SELECT ref, pagador FROM derechos ORDER BY id").toArray()).toEqual([
      { ref: "e", pagador: "portero" },
      { ref: "f", pagador: null },
    ]);
  });
});

describe("el gasto de la llave y el de las G no se tocan", () => {
  it("con la bolsa de sellos de la llave llena, las G sellan; con el tope general lleno, la persona sella", () => {
    const e = nuevo();
    const ana = persona(10);
    e.darPersona(ana, 100);
    const g = cuentaG(3);
    e.darG(g, 100);
    // La bolsa de la persona: 3 sellos de 1 XLM más lo guardado para su sorteo.
    const bolsa = { ...LIM_PERSONA, maxSellos: 100, topeGeneral: 3 * (XLM + 82_000) };
    for (let i = 0; i < 3; i++) expect(e.sellar(cuentaC(10), ana, T, bolsa, XLM).r).toMatchObject({ ok: true });
    expect(e.sellar(cuentaC(10), ana, T, bolsa, XLM).r).toEqual({ ok: false, motivo: "fondo" });
    // El tope general de las G no vio nada de eso: con el mismo tope, las G sellan.
    const topeG = { ...LIM_G, topeGeneral: 3 * (XLM + 82_000) };
    expect(e.cupos.gastoDeLaVentana(T)).toBe(0);
    expect(e.cupos.reservadoParaSorteos(T)).toBe(0);
    for (let i = 0; i < 3; i++) expect(e.sellar(g, null, T, topeG, XLM).r).toMatchObject({ ok: true });
    expect(e.sellar(g, null, T, topeG, XLM).r).toEqual({ ok: false, motivo: "fondo" });
    // Y al revés: la bolsa de sellos de la llave no vio el gasto de las G.
    expect(e.cupos.gastoDeBolsa("sello", T)).toBe(3 * (XLM + 82_000));
    expect(e.cupos.gastoDeLaVentana(T) + e.cupos.reservadoParaSorteos(T)).toBe(3 * (XLM + 82_000));
  });

  it("reservarGasto: una fila en uso, en su bolsa, sin tocar el cupo, lo guardado ni los sellos del portero", () => {
    const e = nuevo();
    const ana = persona(11);
    const c = cuentaC(11);
    expect(e.cupos.reservarGasto({ hash: "c1".repeat(32), cuenta: c, titular: ana, metodo: "crear", estimado: 2 * XLM, vence: 99 }, T, 3 * XLM)).toEqual({ ok: true, yaContado: false });
    // El mismo hash otra vez no se cuenta dos veces.
    expect(e.cupos.reservarGasto({ hash: "c1".repeat(32), cuenta: c, titular: ana, metodo: "crear", estimado: 2 * XLM, vence: 99 }, T, 3 * XLM)).toEqual({ ok: true, yaContado: true });
    // La bolsa de crear: con 2 gastados y un tope de 3, otro de 2 no entra.
    expect(e.cupos.reservarGasto({ hash: "c2".repeat(32), cuenta: cuentaC(12), titular: ana, metodo: "crear", estimado: 2 * XLM, vence: 99 }, T, 3 * XLM)).toEqual({ ok: false, motivo: "bolsa" });
    // La renta es otra bolsa.
    expect(e.cupos.reservarGasto({ hash: "e1".repeat(32), cuenta: c, titular: null, metodo: "extender", estimado: 2 * XLM, vence: 99 }, T, 3 * XLM)).toEqual({ ok: true, yaContado: false });
    expect(e.cupos.gastoDeBolsa("crear", T)).toBe(2 * XLM);
    expect(e.cupos.gastoDeBolsa("renta", T)).toBe(2 * XLM);
    expect(e.cupos.gastoDeBolsa("sello", T)).toBe(0);
    // Nada de esto es del tope de las G, ni del cupo, ni de lo guardado.
    expect(e.cupos.gastoDeLaVentana(T)).toBe(0);
    for (const t of ["cuentas", "reserva", "sellos_portero"]) expect(e.sql.exec(`SELECT COUNT(*) AS n FROM ${t}`).toArray(), t).toEqual([{ n: 0 }]);
    expect(e.cupos.resumen(T)).toMatchObject({ gasto24h: 0, sellos24h: 0, sorteos24h: 0 });
    // Devolver una creación solo la marca devuelta: el cupo de sorteos del mes no se toca.
    e.cupos.devolver("c1".repeat(32), T);
    expect(e.cupos.buscar("c1".repeat(32))?.estado).toBe("devuelto");
    expect(e.cupos.gastoDeBolsa("crear", T)).toBe(0);
    expect(() => e.cupos.reservarGasto({ hash: "x", cuenta: c, titular: "otra", metodo: "crear", estimado: 1, vence: 1 }, T, XLM)).toThrow("gasto-titular");
  });
});

describe("las columnas de la llave, en su lista aparte", () => {
  it("se suman al arrancar, también sobre un objeto que ya las tiene, y no falta nada", () => {
    const sql = sqlDePrueba();
    expect(new Cupos(sql).columnasDeLlaveQueFaltan()).toEqual([]);
    const c = new Cupos(sql);
    expect(c.columnasDeLlaveQueFaltan()).toEqual([]);
    expect([c.hayTitular, c.hayPagador]).toEqual([true, true]);
    const columnas = (t: string) => sql.exec(`PRAGMA table_info(${t})`).toArray().map((f) => String(f.name));
    expect(columnas("uso")).toContain("titular");
    expect(columnas("derechos")).toContain("pagador");
    expect(sql.exec("SELECT name FROM sqlite_master WHERE type = 'index' AND name = 'uso_titular'").toArray()).toHaveLength(1);
  });

  it("si un ALTER de la llave falla: el objeto no se cae, la venta no se entera y lo de hoy sigue igual", () => {
    const sql = sqlQueFallaEn(/^ALTER TABLE uso ADD COLUMN titular/);
    const c = new Cupos(sql);
    expect(c.columnasDeLlaveQueFaltan()).toEqual(["uso.titular", "uso_titular"]);
    expect(c.columnasQueFaltan()).toEqual([]);
    expect(c.hayTitular).toBe(false);
    // Las G sellan como siempre, con el SQL de siempre.
    const g = cuentaG(5);
    c.admitir(g, "cupon", T);
    c.otorgar({ usuario: "usr_g", cuenta: g, origen: "cupon", ref: "cupon:h:g", sorteos: 2, dias: 60 }, T);
    expect(c.reservar({ hash: "a".repeat(64), cuenta: g, metodo: "seal", estimado: 1, vence: 1, ganadores: 1 }, T, LIM_G)).toMatchObject({ ok: true });
    expect(c.gastoDeLaVentana(T)).toBe(1);
    // Y nada de la llave se anota sin su titular.
    expect(() => c.reservar({ hash: "b".repeat(64), cuenta: cuentaC(5), metodo: "seal", estimado: 1, vence: 1, titular: persona(5) }, T, LIM_PERSONA)).toThrow("reservar-titular");
    expect(() => c.reservarGasto({ hash: "c".repeat(64), cuenta: cuentaC(5), titular: persona(5), metodo: "crear", estimado: 1, vence: 1 }, T, XLM)).toThrow("gasto-sin-titular");
    expect(c.gastoDeBolsa("crear", T)).toBe(0);
  });

  it("si falta derechos.pagador: el piso es el de hoy y no se da ningún derecho del portero", () => {
    const sql = sqlQueFallaEn(/^ALTER TABLE derechos ADD COLUMN pagador/);
    const c = new Cupos(sql);
    expect(c.columnasDeLlaveQueFaltan()).toEqual(["derechos.pagador"]);
    expect(c.hayPagador).toBe(false);
    c.otorgar({ usuario: "usr_1", cuenta: null, origen: "gratis", ref: "gratis:usr_1", sorteos: 3, dias: 60 }, T);
    expect(c.prometido(T).sorteos).toBe(3);
    expect(c.quedan({ usuario: "usr_1" }, T).quedan).toBe(3);
    expect(c.quedan({ usuario: persona(1) }, T, "portero").quedan).toBe(0);
    expect(() => c.otorgar({ usuario: persona(1), cuenta: null, origen: "gratis", ref: "llave-gratis:x", sorteos: 3, dias: 60, pagador: "portero" }, T)).toThrow("derecho-pagador");
  });

  it("un ALTER de la llave que falla deja la venta abierta, y uno de la venta la cierra como siempre", async () => {
    const env: Partial<Env> = { COMPRAS_QR: "1", CARGAS: "1", COMPRAS_QR_DIA: "6" };
    const m = montarPagos(env, { sql: sqlQueFallaEn(/^ALTER TABLE (uso ADD COLUMN titular|derechos ADD COLUMN pagador)/) });
    expect(m.cupos.columnasDeLlaveQueFaltan()).toEqual(["uso.titular", "derechos.pagador", "uso_titular"]);
    expect((await m.puerta.resumen()).faltaAltas).toBeUndefined();
    await m.lote([codigo(1)]);
    const ana = m.persona("usr_ana", cuentaG(21));
    expect(await m.cupon(ana.token, codigo(1))).toMatchObject({ estado: 200, cuerpo: { ok: true, sorteosSumados: 3 } });
    // La orden nueva nace: la venta sigue abierta.
    const beto = m.persona("usr_beto", cuentaG(22));
    expect(await m.orden(beto.token, "alta")).toMatchObject({ estado: 200 });
    m.pm.creditos = 1_000_000;
    expect(await m.puerta.cargaAbierta()).toBe(true);
  });
});

describe("el exporte de uso y derechos sin su lista de columnas", () => {
  it("si PRAGMA table_info falla, vuelve al exporte de siempre: con la llave apagada, sin las columnas de la llave", () => {
    const sql = sqlDePrueba();
    const cupos = new Cupos(sql);
    const ahora = 1_800_000_000_000;
    cupos.otorgar({ usuario: "usr_1", cuenta: null, origen: "gratis", ref: "gratis:usr_1", sorteos: 3, dias: 60 }, ahora);
    const apagada = cupos.exportar(true, false);
    const prendida = cupos.exportar(true, true);
    expect(Object.keys(apagada.derechos?.[0] ?? {})).not.toContain("pagador");
    expect(Object.keys(prendida.derechos?.[0] ?? {})).toContain("pagador");
    const exec = sql.exec;
    sql.exec = (consulta, ...enlaces) => {
      if (/PRAGMA table_info/.test(consulta)) throw new Error("SQLITE_FULL: database or disk is full");
      return exec(consulta, ...enlaces);
    };
    expect(cupos.exportar(true, false)).toEqual(apagada);
    expect(cupos.exportar(true, true)).toEqual(prendida);
  });
});
