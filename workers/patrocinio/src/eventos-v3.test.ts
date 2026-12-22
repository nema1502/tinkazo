import { Keypair } from "@stellar/stellar-sdk/base";
import { describe, expect, it } from "vitest";
import { PREMIOS_DE_UN_EVENTO, TANDAS_DE_UN_EVENTO, TRANSACCIONES_DE_UN_EVENTO, leerAmpliacion, leerDeclaracion, topeDelEvento } from "./eventos-v3";
import { COBRA, mesa } from "./eventos-v3-prueba";
import { roundTimeOf } from "../../../src/protocol/v3/ronda";

const PASE = "un-pase-que-solo-conoce-la-aplicacion";
const huellaDelPase = async () => Buffer.from(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(PASE))).toString("hex");

describe("un evento entero cuenta como uno", () => {
  it("una noche de tres tandas, con un aparato y el cierre, gasta un sorteo oficial y no deja nada guardado", async () => {
    const m = await mesa();
    const ana = m.admitida(1);
    const aparato = Keypair.random();
    const n = m.noche(ana, { devices: [aparato.publicKey()] });
    expect(await n.abrir(1, 1)).toMatchObject({ estado: 200, cuerpo: { status: "PENDING", evento: { sorteos: 1, tandas: { usadas: 1, max: 20 }, premios: { usados: 2, max: 50 } } } });
    expect(m.quedan(ana)).toBe(0);
    await m.cerrarTodo();
    expect((await n.grabar(1)).estado).toBe(200);
    // Sin sorteos, sella igual: el evento ya está pagado. Y sella el aparato, que no está en el libro.
    expect((await n.sellar(2, 6, 2, aparato)).estado).toBe(200);
    await m.cerrarTodo();
    // La tanda 3 graba la 2 con la firma que lleva.
    expect((await n.sellar(3, 1, 0, ana, { prevSignature: new Uint8Array(96).fill(5) })).estado).toBe(200);
    await m.cerrarTodo();
    expect((await n.grabar(3, aparato)).estado).toBe(200);
    expect(await n.cerrar(3)).toMatchObject({ estado: 200, cuerpo: { evento: { sorteos: 1, tandas: { usadas: 3 }, premios: { usados: 11 }, transacciones: { usadas: 6, max: TRANSACCIONES_DE_UN_EVENTO } } } });
    await m.cerrarTodo();
    expect(m.quedan(ana)).toBe(0);
    expect(m.sellosDelMes(ana)).toBe(1);
    expect(m.guardado()).toBe(0);
    expect(m.cupos.enElAire()).toBe(0);
    expect(m.gastado()).toBe(6 * COBRA);
    expect(m.cupos.gastoDeLaVentana(m.m.ahora)).toBe(6 * COBRA);
    // El evento siguiente ya no.
    expect(await m.noche(ana).abrir()).toMatchObject({ estado: 402, cuerpo: { motivo: "sin-sorteos", vencieron: 0 } });
  });

  it("en la red de prueba, donde no hay sorteos oficiales, gasta uno de los del mes", async () => {
    const m = await mesa("testnet", { MAX_SELLOS_MES: "1" });
    const ana = m.admitida();
    const n = m.noche(ana);
    expect((await n.abrir()).estado).toBe(200);
    for (const t of [2, 3, 4]) expect((await n.sellar(t)).estado).toBe(200);
    expect(m.sellosDelMes(ana)).toBe(1);
    expect(await m.noche(ana).abrir()).toMatchObject({ estado: 429, cuerpo: { motivo: "cupo-cuenta", que: "sellos", max: 1 } });
  });

  it("el mismo pedido otra vez da el mismo hash y no cuenta de nuevo, en el aire y ya adentro", async () => {
    const m = await mesa();
    const ana = m.admitida(2);
    const n = m.noche(ana);
    const uno = await n.abrir();
    expect(await n.abrir()).toMatchObject({ estado: 200, hash: uno.hash, cuerpo: { status: "DUPLICATE", estado: "ok" } });
    expect(m.quedan(ana)).toBe(1);
    expect(n.lleva()).toMatchObject({ transacciones: { usadas: 1 } });
  });

  it("dos aperturas a la vez del mismo evento gastan uno", async () => {
    const m = await mesa();
    const ana = m.admitida(2);
    const n = m.noche(ana);
    const r = await Promise.all([n.abrir(1), n.abrir(2)]);
    expect(r.map((x) => x.estado)).toEqual([200, 200]);
    expect(m.quedan(ana)).toBe(1);
    // De las dos entra una sola: cuenta la más grande.
    expect(n.lleva()).toMatchObject({ premios: { usados: 2 }, tandas: { usadas: 1 } });
  });
});

describe("más de 50 premios", () => {
  it("60 premios en tres tandas, declarados al abrir: gasta dos, una sola vez", async () => {
    const m = await mesa();
    const ana = m.admitida(3);
    const n = m.noche(ana);
    expect(await n.abrir(20, 0, { premios: 60, pase: null })).toMatchObject({ estado: 200, cuerpo: { evento: { sorteos: 2, premios: { usados: 20, max: 300 } } } });
    expect(m.quedan(ana)).toBe(1);
    for (const t of [2, 3]) expect((await n.sellar(t, 20)).estado).toBe(200);
    expect(m.quedan(ana)).toBe(1);
    expect(n.lleva()).toMatchObject({ sorteos: 2, premios: { usados: 60 } });
  });

  it("con uno solo no abre los 60, y lo dice antes de pagar nada", async () => {
    const m = await mesa();
    const ana = m.admitida(1);
    expect(await m.noche(ana).abrir(20, 0, { premios: 60, pase: null })).toMatchObject({ estado: 402, cuerpo: { motivo: "sin-sorteos" } });
    expect(m.quedan(ana)).toBe(1);
    expect(m.red.enviadas).toBe(0);
  });

  it("se suman al armar el programa, con el pase, y otra vez no gasta de nuevo", async () => {
    const m = await mesa();
    const ana = m.admitida(2);
    const n = m.noche(ana);
    await n.abrir(20, 0, { premios: 20, pase: await huellaDelPase() });
    expect(await m.portero.sumarPremios(n.id, 60, "otro pase")).toEqual({ estado: 403, cuerpo: { motivo: "pase" } });
    expect(m.quedan(ana)).toBe(1);
    for (let i = 0; i < 2; i++) expect(await m.portero.sumarPremios(n.id, 60, PASE)).toMatchObject({ estado: 200, cuerpo: { evento: { sorteos: 2, premios: { max: 300 } } } });
    expect(m.quedan(ana)).toBe(0);
    for (const t of [2, 3]) expect((await n.sellar(t, 20)).estado).toBe(200);
    expect(m.sellosDelMes(ana)).toBe(2);
  });

  it("sin pase, sin evento, sin sorteos o con la noche terminada no se suma nada", async () => {
    const m = await mesa();
    const ana = m.admitida(1);
    const n = m.noche(ana);
    await n.abrir(20);
    expect(await m.portero.sumarPremios(n.id, 60, PASE)).toEqual({ estado: 403, cuerpo: { motivo: "pase" } });
    expect(await m.portero.sumarPremios("ab".repeat(32), 60, PASE)).toEqual({ estado: 403, cuerpo: { motivo: "evento-ajeno" } });
    const nora = m.admitida(1);
    const otra = m.noche(nora);
    await otra.abrir(20, 0, { premios: 20, pase: await huellaDelPase() });
    expect(await m.portero.sumarPremios(otra.id, 60, PASE)).toMatchObject({ estado: 402, cuerpo: { motivo: "sin-sorteos" } });
    m.m.ahora += 13 * 3_600_000;
    expect(await m.portero.sumarPremios(otra.id, 60, PASE)).toEqual({ estado: 409, cuerpo: { motivo: "fuera-de-plazo" } });
    expect(otra.lleva()).toMatchObject({ sorteos: 1 });
  });

  it("si nadie lo dijo, los toma el sello que pasa de 50, y sin sorteos no pasa", async () => {
    const m = await mesa();
    const [ana, nora] = [m.admitida(2), m.admitida(1)];
    for (const [k, estado, sorteos] of [[ana, 200, 2], [nora, 402, 1]] as const) {
      const n = m.noche(k);
      await n.abrir(30);
      expect((await n.sellar(2, 20)).estado).toBe(200);
      expect(n.lleva()).toMatchObject({ sorteos: 1 });
      expect((await n.sellar(3, 1)).estado).toBe(estado);
      expect(n.lleva()).toMatchObject({ sorteos });
      expect(m.quedan(k)).toBe(0);
    }
  });
});

describe("solo los eventos que abrió el servicio, y solo quien está anotado", () => {
  it("un evento que nadie abrió por acá no recibe tandas, grabados ni cierres, y no se simula ni se manda nada", async () => {
    const m = await mesa();
    const n = m.noche(m.admitida(5));
    for (const r of [await n.sellar(2), await n.grabar(1), await n.cerrar(1)]) expect(r).toMatchObject({ estado: 403, cuerpo: { motivo: "evento-ajeno" } });
    expect([m.red.simuladas, m.red.enviadas]).toEqual([0, 0]);
    expect(m.gastado()).toBe(0);
  });

  it("otra cuenta no sella, no graba y no cierra, aunque tenga sorteos", async () => {
    const m = await mesa();
    const n = m.noche(m.admitida(1));
    await n.abrir();
    const nora = m.admitida(5);
    for (const r of [await n.sellar(2, 1, 0, nora), await n.grabar(1, nora), await n.cerrar(1, nora)]) expect(r).toMatchObject({ estado: 403, cuerpo: { motivo: "cuenta-sin-anotar" } });
    expect(m.red.enviadas).toBe(1);
  });

  it("una tanda que se selló por afuera no se graba", async () => {
    const m = await mesa();
    const n = m.noche(m.admitida(1));
    await n.abrir();
    expect(await n.grabar(2)).toMatchObject({ estado: 403, cuerpo: { motivo: "evento-ajeno" } });
  });

  it("abre solo una cuenta que entró por la app", async () => {
    for (const red of ["testnet", "mainnet"] as const) {
      const m = await mesa(red);
      expect(await m.noche(Keypair.random()).abrir()).toMatchObject({ estado: 403, cuerpo: { motivo: "cuenta-ajena" } });
    }
  });

  it("un evento abierto no se abre de nuevo, y uno con la apertura fallada no recibe tandas", async () => {
    const m = await mesa();
    const ana = m.admitida(2);
    const n = m.noche(ana);
    await n.abrir();
    await m.cerrarTodo();
    expect(await n.abrir(3)).toMatchObject({ estado: 409, cuerpo: { motivo: "evento-abierto" } });
    m.red.cierra = "FAILED";
    const otra = m.noche(ana);
    await otra.abrir();
    expect((await otra.sellar(2)).estado).toBe(200);
    await m.cerrarTodo();
    expect(await otra.sellar(3)).toMatchObject({ estado: 403, cuerpo: { motivo: "evento-ajeno" } });
  });

  it("una ronda escrita para después de que termine el evento no se paga: alargaría su renta", async () => {
    const m = await mesa();
    const n = m.noche(m.admitida(1));
    await n.abrir();
    const en = (horas: number) => (BigInt(Math.floor(m.m.ahora / 1000) + horas * 3_600) - roundTimeOf(1n)) / 3n;
    expect(await n.sellar(2, 1, 0, undefined, { when: { at: en(24 * 40) } })).toMatchObject({ estado: 409, cuerpo: { motivo: "fuera-de-plazo" } });
    expect((await n.sellar(2, 1, 0, undefined, { when: { at: en(2) } })).estado).toBe(200);
  });
});

describe("los topes de un evento", () => {
  it("cien sellos que entran y fallan se frenan en el tope de transacciones", async () => {
    const m = await mesa();
    const n = m.noche(m.admitida(1));
    await n.abrir();
    await m.cerrarTodo();
    m.red.cierra = "FAILED";
    let pagadas = 1;
    let ultima: unknown;
    for (let i = 0; i < 100; i++) {
      const r = await n.sellar(2, 1 + (i % 40));
      if (r.estado === 200) pagadas++;
      else ultima = r.cuerpo;
      await m.cerrarTodo();
    }
    expect(ultima).toEqual({ motivo: "tope-evento", que: "transacciones", max: TRANSACCIONES_DE_UN_EVENTO });
    // El último lugar queda para grabar lo sellado.
    expect(pagadas).toBe(TRANSACCIONES_DE_UN_EVENTO - 1);
    m.red.cierra = "SUCCESS";
    expect((await n.grabar(1)).estado).toBe(200);
    expect(await n.cerrar(1)).toMatchObject({ estado: 429, cuerpo: { que: "transacciones" } });
    expect(m.guardado()).toBe(0);
  });

  it("los que fallan caros se frenan antes, en el tope de XLM, y nunca se pasa de lo que costaban sueltos", async () => {
    const m = await mesa();
    const topeTx = 10_000_000;
    m.red.simulacion = { ok: true, minResourceFee: 600_000 };
    m.red.cobra = 900_000;
    m.red.cierra = "FAILED";
    const ana = m.admitida(1);
    const n = m.noche(ana);
    let ultima: unknown;
    for (let i = 0; i < 40; i++) {
      const r = await n.abrir(1 + i);
      if (r.estado !== 200) ultima = r.cuerpo;
      await m.cerrarTodo();
    }
    const max = topeDelEvento(1, topeTx);
    expect(max).toBe(20_000_000);
    expect(ultima).toEqual({ motivo: "tope-evento", que: "xlm", max });
    expect(m.gastado()).toBeLessThanOrEqual(max);
    expect(m.gastado()).toBeGreaterThan(max - 3_000_000);
    expect(m.quedan(ana)).toBe(0);
  });

  it("20 tandas y ninguna más, y siempre queda lugar para grabarlas y cerrar", async () => {
    const m = await mesa();
    const n = m.noche(m.admitida(1));
    await n.abrir();
    for (let t = 2; t <= TANDAS_DE_UN_EVENTO; t++) {
      expect((await n.grabar(t - 1)).estado).toBe(200);
      expect((await n.sellar(t)).estado).toBe(200);
    }
    expect(await n.sellar(TANDAS_DE_UN_EVENTO + 1)).toMatchObject({ estado: 429, cuerpo: { motivo: "tope-evento", que: "tandas", max: 20 } });
    expect((await n.grabar(TANDAS_DE_UN_EVENTO)).estado).toBe(200);
    expect((await n.cerrar(TANDAS_DE_UN_EVENTO)).estado).toBe(200);
  });

  it("300 premios y ninguno más, contando los suplentes", async () => {
    const m = await mesa();
    const n = m.noche(m.admitida(9));
    await n.abrir(200, 50);
    expect(await n.sellar(2, 50, 1)).toMatchObject({ estado: 429, cuerpo: { motivo: "tope-evento", que: "premios", max: PREMIOS_DE_UN_EVENTO } });
    expect((await n.sellar(2, 49, 1)).estado).toBe(200);
    expect(n.lleva()).toMatchObject({ sorteos: 2 });
  });

  it("lo sellado siempre se puede grabar, aunque los fallos se hayan comido el resto", async () => {
    const m = await mesa();
    const n = m.noche(m.admitida(1));
    await n.abrir();
    await m.cerrarTodo();
    m.red.simulacion = { ok: true, minResourceFee: 600_000 };
    m.red.cobra = 1_000_000;
    m.red.cierra = "FAILED";
    for (let i = 0; i < 45; i++) {
      await n.sellar(2, 1 + i);
      await m.cerrarTodo();
    }
    expect(await n.sellar(2, 50)).toMatchObject({ cuerpo: { que: "xlm" } });
    m.red.simulacion = { ok: true, minResourceFee: 20_000 };
    expect((await n.grabar(1)).estado).toBe(200);
  });

  it("y cuenta en el tope del día, con lo guardado para grabar", async () => {
    const m = await mesa("mainnet", { TOPE_GENERAL_STROOPS: "300000" });
    const n = m.noche(m.admitida(1));
    // Abrir: 130.000 de estimado y 82.000 para grabar.
    expect((await n.abrir()).estado).toBe(200);
    expect(await n.sellar(2)).toMatchObject({ estado: 503, cuerpo: { motivo: "fondo" } });
    expect((await n.grabar(1)).estado).toBe(200);
  });
});

describe("lo que no entró", () => {
  it("una apertura que la red no tomó devuelve su sorteo en el acto, y el evento se abre de nuevo", async () => {
    const m = await mesa();
    const ana = m.admitida(2);
    const n = m.noche(ana);
    m.red.envio = { status: "ERROR", codigo: "txBadSeq" };
    expect(await n.abrir(20, 0, { premios: 60, pase: null })).toMatchObject({ estado: 400, cuerpo: { motivo: "rechazada" } });
    expect([m.quedan(ana), m.sellosDelMes(ana), m.guardado()]).toEqual([2, 0, 0]);
    expect(n.lleva()).toBeNull();
    m.red.envio = { status: "PENDING" };
    expect((await n.abrir(20, 0, { premios: 60, pase: null })).estado).toBe(200);
    expect([m.quedan(ana), m.sellosDelMes(ana)]).toEqual([0, 2]);
  });

  it("una que nunca apareció en la red vuelve con la alarma, y una que entró y falló no: se reintenta sin gastar otro", async () => {
    const m = await mesa();
    const ana = m.admitida(1);
    const n = m.noche(ana);
    const perdida = await n.abrir();
    m.red.vistas.delete(perdida.hash);
    m.m.ahora += 20 * 60_000;
    await m.cerrarTodo();
    expect([m.quedan(ana), m.guardado(), m.numero("SELECT COUNT(*) AS n FROM consumos")]).toEqual([1, 0, 0]);

    m.red.cierra = "FAILED";
    expect((await n.abrir()).estado).toBe(200);
    await m.cerrarTodo();
    expect([m.quedan(ana), m.guardado()]).toEqual([0, 0]);
    m.red.cierra = "SUCCESS";
    expect((await n.abrir(2)).estado).toBe(200);
    await m.cerrarTodo();
    expect((await n.sellar(2)).estado).toBe(200);
    expect(m.quedan(ana)).toBe(0);
    expect(m.sellosDelMes(ana)).toBe(1);
  });

  it("un grabado que no entró devuelve su lugar, y se graba después", async () => {
    const m = await mesa();
    const n = m.noche(m.admitida(1));
    await n.abrir();
    m.red.envio = { status: "TRY_AGAIN_LATER" };
    expect(await n.grabar(1)).toMatchObject({ estado: 502, cuerpo: { motivo: "red" } });
    expect(m.guardado()).toBe(1);
    m.red.envio = { status: "PENDING" };
    expect((await n.grabar(1)).estado).toBe(200);
    expect(m.guardado()).toBe(0);
  });

  it("un sorteo del regalo de un mes que ya terminó vuelve en uno que se puede usar", async () => {
    const m = await mesa();
    const ana = m.admitida(0);
    const cuenta = ana.publicKey();
    m.cupos.otorgar({ usuario: `u-${cuenta}`, cuenta, origen: "gratis", ref: `mes:2026-12:u-${cuenta}`, sorteos: 1, dias: 1 }, m.m.ahora);
    const perdida = await m.noche(ana).abrir();
    expect(m.quedan(ana)).toBe(0);
    m.red.vistas.delete(perdida.hash);
    m.m.ahora += 25 * 3_600_000;
    await m.cerrarTodo();
    expect(m.quedan(ana)).toBe(1);
  });
});

describe("lo que se guarda", () => {
  it("nada de los eventos existe hasta que se abre uno, y a los 35 días no queda nada", async () => {
    const m = await mesa();
    const tablas = () => m.numero("SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name LIKE 'eventos_v3%'");
    expect(tablas()).toBe(0);
    expect(m.cupos.exportar(true)).not.toHaveProperty("eventos_v3");
    const n = m.noche(m.admitida(1));
    await n.abrir();
    expect(tablas()).toBe(2);
    expect(m.cupos.exportar(true)).toMatchObject({ eventos_v3: [{ evento: n.id, sorteos: 1 }], eventos_v3_tandas: [{ que: "open", tanda: 1 }], consumos: [{ hash: n.id, cuantos: 1 }] });
    await m.cerrarTodo();
    m.cupos.purgar(m.m.ahora + 36 * 86_400_000);
    expect(m.cupos.exportar(true)).not.toHaveProperty("eventos_v3");
    expect(m.numero("SELECT COUNT(*) AS n FROM eventos_v3_tandas")).toBe(0);
  });

  it("apagarlos con un evento en curso no paga nada más, y la alarma cierra lo que quedó en el aire", async () => {
    const m = await mesa();
    const ana = m.admitida(1);
    const n = m.noche(ana);
    const abrio = await n.abrir();
    const { portero } = await mesa("mainnet", { CONTRATO_V3: "0" });
    expect((await portero.estado()).cuerpo).not.toHaveProperty("eventosV3");
    m.red.vistas.delete(abrio.hash);
    m.m.ahora += 20 * 60_000;
    // Otra instancia, con las mismas tablas: como al desplegar de nuevo.
    const { Cupos } = await import("./cupos");
    const cupos = new Cupos(m.sql);
    cupos.devolver(abrio.hash, m.m.ahora);
    expect(m.quedan(ana)).toBe(1);
  });

  it("el estado dice cuántos, sin ninguna cuenta", async () => {
    const m = await mesa();
    expect((await m.portero.estado()).cuerpo.eventosV3).toEqual({ prendido: true, eventos24h: 0, transacciones24h: 0, fallidas24h: 0 });
    m.red.cierra = "FAILED";
    await m.noche(m.admitida(1)).abrir();
    await m.cerrarTodo();
    expect((await m.portero.estado()).cuerpo.eventosV3).toEqual({ prendido: true, eventos24h: 1, transacciones24h: 1, fallidas24h: 1 });
  });
});

describe("el cupo", () => {
  it("dice el contrato, los topes y lo que lleva el evento solo a quien pregunta", async () => {
    const m = await mesa();
    const ana = m.admitida(1);
    const n = m.noche(ana);
    await n.abrir(3);
    const cupo = async (...x: [string?, { evento: string | null }?]) => (await m.portero.cupoDe(ana.publicKey(), ...x)).cuerpo;
    expect(await cupo()).not.toHaveProperty("v3");
    expect((await cupo(undefined, { evento: null })).v3).toMatchObject({ horas: 12, dias: 7, tandas: 20, premios: { porSorteo: 50, max: 300 }, evento: null });
    expect((await cupo(undefined, { evento: n.id })).v3).toMatchObject({ evento: { sorteos: 1, premios: { usados: 3, max: 50 }, termina: expect.any(Number) } });
    expect((await cupo(undefined, { evento: "ab".repeat(32) })).v3).toMatchObject({ evento: null });
  });
});

describe("lo que se declara", () => {
  const pase = "ab".repeat(32);
  it("se lee con su forma exacta", () => {
    expect(leerDeclaracion({ premios: 60, pase })).toEqual({ premios: 60, pase });
    expect(leerDeclaracion({ premios: 1 })).toEqual({ premios: 1, pase: null });
    for (const mal of [null, 3, "60", {}, { premios: 0 }, { premios: 301 }, { premios: 1.5 }, { premios: "60" }, { premios: 60, pase: "corto" }, { premios: 60, pase: 7 }]) expect(leerDeclaracion(mal)).toBeNull();
  });
  it("y sumar premios también", () => {
    expect(leerAmpliacion(JSON.stringify({ evento: pase, premios: 60, pase }))).toEqual({ evento: pase, premios: 60, pase });
    for (const mal of [null, "", "{", "null", "[]", JSON.stringify({ evento: pase, premios: 60 }), JSON.stringify({ evento: "x", premios: 60, pase }), JSON.stringify({ evento: pase, premios: 301, pase }), JSON.stringify({ evento: pase, premios: 60, pase: "corto" })]) {
      expect(leerAmpliacion(mal)).toBeNull();
    }
  });
});
