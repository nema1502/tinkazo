/**
 * Los topes de la devolución de un sello que entró tarde (issue 352): cada sorteo se devuelve una sola vez, una
 * devolución por cuenta en 24 horas y cinco en total en 24 horas. Lo que pasa un tope no se pierde: queda en
 * `devoluciones_pendientes` con su motivo, para devolverlo a mano.
 *
 * El sorteo de un sello es la cuenta y la huella de su lista: volver a sellar la misma lista da la misma huella.
 */
import { DatabaseSync } from "node:sqlite";
import { Keypair } from "@stellar/stellar-sdk/base";
import { describe, expect, it, vi } from "vitest";
import { Administracion } from "./admin";
import { Altas } from "./altas";
import { armar } from "./armar";
import { DIA_MS, leerConfig } from "./config";
import { Cupos, PURGA_USO_MS, VENTANA_MISMO_SORTEO_MS } from "./cupos";
import { CONTRATO, RONDA, escena } from "./devolucion-prueba";
import { DEVOLUCIONES_POR_DIA, DEVOLUCIONES_POR_DIA_EN_TOTAL, type Portero } from "./servicio";
import { sqlDePrueba } from "./sqlite-prueba";

/**
 * Un sello de esa cuenta con la lista que se le diga. La secuencia cambia el hash: es otro intento del mismo sorteo. Con
 * `cuando`, el sello se arma a esa hora (su vencimiento sale del reloj), como lo armaría el navegador al otro día.
 */
function selloDeLista(k: Keypair, lista: number, secuencia: number, cuando?: number) {
  if (cuando !== undefined) vi.useFakeTimers({ toFake: ["Date"], now: cuando });
  try {
    return armar({ contrato: CONTRATO, firmante: k, ronda: BigInt(RONDA), hashLista: new Uint8Array(32).fill(lista), secuencia: String(secuencia) });
  } finally {
    if (cuando !== undefined) vi.useRealTimers();
  }
}

type Escena = ReturnType<typeof escena>;

/** El sello entra al portero, la red dice que entró tarde y la alarma lo cierra. */
async function entraTardeYSeCierra(s: Escena, m: Portero, t: { xdr: string; hash: string }): Promise<void> {
  expect((await m.procesar(t.xdr)).estado).toBe(200);
  s.entroTarde(t);
  s.pasaLaEspera();
  await m.reconciliar();
}

describe("los números que decidió el dueño", () => {
  it("una devolución por cuenta y cinco en total, cada 24 horas", () => {
    expect(DEVOLUCIONES_POR_DIA).toBe(1);
    expect(DEVOLUCIONES_POR_DIA_EN_TOTAL).toBe(5);
  });
});

describe("cada sorteo se devuelve una sola vez", () => {
  it("aunque su sello falle dos veces: la segunda, otro día, queda para devolverla a mano", async () => {
    const s = escena();
    const m = await s.portero();
    const org = s.admitida(2);
    const primero = selloDeLista(org, 40, 100);
    await entraTardeYSeCierra(s, m, primero);
    expect(s.quedan(org)).toBe(2);
    expect(s.e.cupos.exportar(true).sorteos_devueltos).toMatchObject([{ cuenta: org.publicKey(), huella_lista: "28".repeat(32), hash: primero.hash }]);

    // Al otro día el tope de la cuenta ya no cuenta, pero es el mismo sorteo: no vuelve solo.
    s.e.ahora += DIA_MS;
    const segundo = selloDeLista(org, 40, 101, s.e.ahora);
    expect(segundo.hash).not.toBe(primero.hash);
    await entraTardeYSeCierra(s, m, segundo);
    expect(s.quedan(org)).toBe(1);
    expect(s.e.anotado).toContainEqual({ evento: "devolucion-negada", datos: { hash: segundo.hash.slice(0, 8), motivo: "mismo-sorteo" } });
    expect(s.e.cupos.exportar(true).devoluciones_pendientes).toMatchObject([{ hash: segundo.hash, cuenta: org.publicKey(), motivo: "mismo-sorteo" }]);
    expect(s.e.cupos.resumen(s.e.ahora)).toMatchObject({ devueltos24h: 0, porDevolver24h: 1 });
  });

  it("otro sorteo de la misma cuenta, pasado el día, sí vuelve", async () => {
    const s = escena();
    const m = await s.portero();
    const org = s.admitida(2);
    await entraTardeYSeCierra(s, m, selloDeLista(org, 41, 100));
    s.e.ahora += DIA_MS;
    await entraTardeYSeCierra(s, m, selloDeLista(org, 42, 101, s.e.ahora));
    expect(s.quedan(org)).toBe(2);
    expect(s.e.cupos.exportar(true).sorteos_devueltos).toHaveLength(2);
    expect(s.e.cupos.exportar(true).devoluciones_pendientes).toEqual([]);
  });

  it("la misma lista sellada por otra cuenta es otro sorteo: vuelve", async () => {
    const s = escena();
    const m = await s.portero();
    const ana = s.admitida(1);
    const beto = s.admitida(1);
    await entraTardeYSeCierra(s, m, selloDeLista(ana, 43, 100));
    await entraTardeYSeCierra(s, m, selloDeLista(beto, 43, 100));
    expect(s.quedan(ana)).toBe(1);
    expect(s.quedan(beto)).toBe(1);
  });

  it("en Cupos, sin el portero: la huella se compara sin mirar mayúsculas y el mismo hash sigue siendo repetido", () => {
    const cupos = new Cupos(sqlDePrueba());
    const ahora = Date.now();
    const g = Keypair.random().publicKey();
    cupos.admitir(g, "cupon", ahora);
    cupos.otorgar({ usuario: `u-${g}`, cuenta: g, origen: "cupon", ref: `cupon:x:${g}`, sorteos: 2, dias: 60 }, ahora);
    const lim = { maxSellos: 100, maxSorteos: 100, topeGeneral: 150_000_000, reservaSorteo: 82_000, porSorteos: true };
    const fallido = (hash: string, cuando: number) => {
      cupos.reservar({ hash, cuenta: g, metodo: "seal", estimado: 100_000, vence: Math.floor(cuando / 1000) + 240, ganadores: 1 }, cuando, lim);
      cupos.cerrar(hash, "fallo", 6_000);
    };
    const d = { ronda: RONDA, faltaban: 25, tope: DEVOLUCIONES_POR_DIA, topeGeneral: DEVOLUCIONES_POR_DIA_EN_TOTAL };
    fallido("a".repeat(64), ahora);
    expect(cupos.devolverSelloTardio("a".repeat(64), ahora, { ...d, huellaLista: "AB".repeat(32) })).toEqual({ que: "devuelto", sorteos: 1 });
    expect(cupos.devolverSelloTardio("a".repeat(64), ahora, { ...d, huellaLista: "ab".repeat(32) })).toEqual({ que: "repetido" });
    const manana = ahora + DIA_MS + 1;
    fallido("b".repeat(64), manana);
    expect(cupos.devolverSelloTardio("b".repeat(64), manana, { ...d, huellaLista: "ab".repeat(32) })).toEqual({ que: "mismo-sorteo" });
    expect(cupos.quedan({ cuenta: g }, manana).quedan).toBe(1);
  });
});

/** Un `Cupos` con una cuenta con `sorteos`, y cómo dejar un sello suyo en `fallo` a una hora. */
function cuposConCuenta(sorteos: number) {
  const cupos = new Cupos(sqlDePrueba());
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

describe("el sorteo dura unos días", () => {
  it("la huella es solo la de la lista: pasada la ventana, la misma lista de la misma cuenta es otro sorteo y vuelve", () => {
    const { cupos, inicio, g, fallido, d } = cuposConCuenta(2);
    const lista = "ac".repeat(32);
    fallido("a".repeat(64), inicio);
    expect(cupos.devolverSelloTardio("a".repeat(64), inicio, { ...d, huellaLista: lista })).toEqual({ que: "devuelto", sorteos: 1 });
    // Justo al borde todavía es el mismo sorteo.
    const borde = inicio + VENTANA_MISMO_SORTEO_MS - 1;
    fallido("b".repeat(64), borde);
    expect(cupos.devolverSelloTardio("b".repeat(64), borde, { ...d, huellaLista: lista })).toEqual({ que: "mismo-sorteo" });
    // La semana siguiente, la misma lista es el sorteo de esa semana.
    const semana = inicio + 7 * DIA_MS;
    fallido("c".repeat(64), semana);
    expect(cupos.devolverSelloTardio("c".repeat(64), semana, { ...d, huellaLista: lista })).toEqual({ que: "devuelto", sorteos: 1 });
    expect(cupos.exportar(true).sorteos_devueltos).toEqual([{ cuenta: g, huella_lista: lista, hash: "c".repeat(64), ms: semana }]);
    expect(VENTANA_MISMO_SORTEO_MS).toBe(3 * DIA_MS);
  });

  it("lo de más de 35 días se purga, como las devoluciones", () => {
    const { cupos, inicio, fallido, d } = cuposConCuenta(1);
    fallido("a".repeat(64), inicio);
    cupos.devolverSelloTardio("a".repeat(64), inicio, { ...d, huellaLista: "ad".repeat(32) });
    cupos.purgar(inicio + PURGA_USO_MS - 1);
    expect(cupos.exportar(true).sorteos_devueltos).toHaveLength(1);
    cupos.purgar(inicio + PURGA_USO_MS + 1);
    expect(cupos.exportar(true).sorteos_devueltos).toEqual([]);
  });
});

describe("un sorteo apartado por un tope del día ya tuvo su devolución", () => {
  it("la que se hace a mano: otro sello del mismo sorteo que entra tarde después no vuelve solo", () => {
    const { cupos, inicio, g, fallido, d } = cuposConCuenta(3);
    fallido("a".repeat(64), inicio);
    expect(cupos.devolverSelloTardio("a".repeat(64), inicio, { ...d, huellaLista: "a1".repeat(32) })).toMatchObject({ que: "devuelto" });
    // Otro sorteo el mismo día: el tope de la cuenta lo aparta para devolverlo a mano, y queda anotado como ese sorteo.
    fallido("b".repeat(64), inicio + 1);
    expect(cupos.devolverSelloTardio("b".repeat(64), inicio + 1, { ...d, huellaLista: "B2".repeat(32) })).toEqual({ que: "tope" });
    cupos.anotarPorDevolver("b".repeat(64), g, inicio + 1, "tope", "B2".repeat(32));
    expect(cupos.exportar(true).sorteos_devueltos).toContainEqual({ cuenta: g, huella_lista: "b2".repeat(32), hash: "b".repeat(64), ms: inicio + 1 });
    // Al otro día ese mismo sorteo vuelve a entrar tarde: ya tuvo su devolución, la de a mano.
    const manana = inicio + DIA_MS + 2;
    fallido("c".repeat(64), manana);
    expect(cupos.devolverSelloTardio("c".repeat(64), manana, { ...d, huellaLista: "b2".repeat(32) })).toEqual({ que: "mismo-sorteo" });
    cupos.anotarPorDevolver("c".repeat(64), g, manana, "mismo-sorteo", "b2".repeat(32));
    // La de mismo-sorteo no corre la ventana: sigue la del sello apartado.
    expect(cupos.exportar(true).sorteos_devueltos).toContainEqual({ cuenta: g, huella_lista: "b2".repeat(32), hash: "b".repeat(64), ms: inicio + 1 });
    // El mismo sello apartado, si se vuelve a probar con el día libre, es el mismo intento y no otro sorteo: vuelve.
    expect(cupos.devolverSelloTardio("b".repeat(64), manana, { ...d, huellaLista: "b2".repeat(32) })).toMatchObject({ que: "devuelto" });
  });
});

describe("una devolución por cuenta en 24 horas", () => {
  it("la segunda del día de una cuenta, de otro sorteo, queda pendiente con el motivo tope", async () => {
    const s = escena();
    const m = await s.portero();
    const org = s.admitida(2);
    const primera = selloDeLista(org, 50, 100);
    await entraTardeYSeCierra(s, m, primera);
    expect(s.quedan(org)).toBe(2);
    // El tope quedó lleno: no se promete otra. Lo que ya volvió se dice del sello, con su hash, en `devuelto`.
    expect((await m.cupoDe(org.publicKey(), primera.hash)).cuerpo).toMatchObject({ devuelve: false, devuelto: true });
    const segunda = selloDeLista(org, 51, 101);
    await entraTardeYSeCierra(s, m, segunda);
    expect(s.quedan(org)).toBe(1);
    expect(s.e.cupos.exportar(true).devoluciones_pendientes).toMatchObject([{ hash: segunda.hash, cuenta: org.publicKey(), motivo: "tope" }]);
    expect(s.e.cupos.resumen(s.e.ahora)).toMatchObject({ devueltos24h: 1, porDevolver24h: 1 });
    // Ese sorteo queda con su devolución, la de a mano.
    expect(s.e.cupos.exportar(true).sorteos_devueltos).toContainEqual(expect.objectContaining({ cuenta: org.publicKey(), huella_lista: "33".repeat(32), hash: segunda.hash }));
  });
});

describe("cinco devoluciones en total en 24 horas", () => {
  it("la sexta del día, de una cuenta sin devoluciones, queda pendiente con el motivo tope-general", async () => {
    const s = escena();
    const m = await s.portero();
    // Los cinco sellos juntos y una sola vuelta de la alarma: un sello vence 4 minutos después de armado.
    const cinco = Array.from({ length: 5 }, () => s.admitida(1));
    for (const [i, org] of cinco.entries()) {
      const t = selloDeLista(org, 60 + i, 100);
      expect((await m.procesar(t.xdr)).estado).toBe(200);
      s.entroTarde(t);
    }
    s.pasaLaEspera();
    await m.reconciliar();
    expect(s.e.cupos.resumen(s.e.ahora).devueltos24h).toBe(5);
    for (const org of cinco) expect(s.quedan(org)).toBe(1);

    const sexta = s.admitida(1);
    const t = selloDeLista(sexta, 70, 100);
    await entraTardeYSeCierra(s, m, t);
    expect(s.quedan(sexta)).toBe(0);
    expect(s.e.anotado).toContainEqual({ evento: "devolucion-negada", datos: { hash: t.hash.slice(0, 8), motivo: "tope-general" } });
    expect(s.e.cupos.exportar(true).devoluciones_pendientes).toMatchObject([{ hash: t.hash, cuenta: sexta.publicKey(), motivo: "tope-general" }]);
    expect(s.e.cupos.resumen(s.e.ahora)).toMatchObject({ devueltos24h: 5, porDevolver24h: 1 });
  });
});

describe("lo pendiente se devuelve a mano", () => {
  it("con la cuenta de la fila pendiente, dar un sorteo (POST /v1/admin/derechos) se lo devuelve", async () => {
    const sql = sqlDePrueba();
    const s = escena({ sql });
    const m = await s.portero();
    const org = s.admitida(1);
    await entraTardeYSeCierra(s, m, selloDeLista(org, 80, 100));
    s.e.ahora += DIA_MS;
    // El mismo sorteo otra vez: no vuelve solo y la cuenta se queda sin sorteos.
    const t = selloDeLista(org, 80, 101, s.e.ahora);
    await entraTardeYSeCierra(s, m, t);
    expect(s.quedan(org)).toBe(0);
    const [pendiente] = s.e.cupos.exportar(true).devoluciones_pendientes ?? [];
    expect(pendiente).toMatchObject({ hash: t.hash, motivo: "mismo-sorteo" });

    const admin = new Administracion({
      cfg: leerConfig({ RED: "mainnet", ALTAS: "1" }),
      cupos: s.e.cupos,
      altas: new Altas(sql, s.e.cupos),
      cuponSecreto: null,
      red: s.e.red,
      reloj: () => s.e.ahora,
    });
    const r = await admin.atender("derechos-dar", { cuenta: pendiente?.cuenta, sorteos: 1, dias: 1, ref: `devuelto-${t.hash.slice(0, 8)}` });
    expect(r).toMatchObject({ estado: 200, cuerpo: { ok: true, repetido: false, sorteos: { quedan: 1 } } });
    expect(s.quedan(org)).toBe(1);
  });
});

describe("el portero que ya está desplegado", () => {
  it("arranca sobre su tabla de devoluciones de antes: suma la tabla nueva vacía y no toca lo que había", () => {
    const db = new DatabaseSync(":memory:");
    db.exec("CREATE TABLE devoluciones (hash TEXT PRIMARY KEY, cuenta TEXT NOT NULL, ms INTEGER NOT NULL, sorteos INTEGER NOT NULL, ronda INTEGER NOT NULL, faltaban INTEGER NOT NULL)");
    const g = Keypair.random().publicKey();
    const ahora = Date.now();
    const vieja = { hash: "9".repeat(64), cuenta: g, ms: ahora - 60_000, sorteos: 1, ronda: RONDA, faltaban: 25 };
    db.prepare("INSERT INTO devoluciones (hash, cuenta, ms, sorteos, ronda, faltaban) VALUES (?, ?, ?, ?, ?, ?)").run(vieja.hash, vieja.cuenta, vieja.ms, vieja.sorteos, vieja.ronda, vieja.faltaban);
    const sql = sqlDePrueba(db);
    const cupos = new Cupos(sql);
    expect(cupos.exportar(true).devoluciones).toEqual([vieja]);
    expect(cupos.exportar(true).sorteos_devueltos).toEqual([]);
    expect(cupos.columnasQueFaltan()).toEqual([]);
    // La devolución de antes sigue contando para el tope de la cuenta.
    expect(cupos.topeDeDevoluciones(g, ahora, { tope: DEVOLUCIONES_POR_DIA, topeGeneral: DEVOLUCIONES_POR_DIA_EN_TOTAL })).toBe("tope");
    // Arrancar otra vez no cambia nada.
    expect(new Cupos(sql).exportar(true)).toEqual(cupos.exportar(true));
  });
});
