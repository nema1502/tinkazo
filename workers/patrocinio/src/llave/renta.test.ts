/**
 * La renta de las cuentas de sellar (paquete G), sin red: quién se mantiene, qué se extiende y hasta dónde, la bolsa con su techo,
 * archivada contra alterada, la transacción que se firma, el tramo que reserva, el cerrojo y lo que queda en el aire.
 */
import { Account, FeeBumpTransaction, Keypair, Operation, SorobanDataBuilder, StrKey, TransactionBuilder, xdr, type Transaction } from "@stellar/stellar-sdk/base";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { claveDeInstancia } from "./crear";
import { estadoDeLaLlave } from "./estado-llave";
import { TOPE_RESTAURAR_PROPIA } from "./lista-blanca-sello";
import { redDelPortero } from "./redes";
import {
  ADELANTO_MS,
  INCLUSION_INTERNA,
  LEDGERS_POR_DIA,
  MAX_CUENTAS_POR_TANDA,
  MIRAR_CADA_MS,
  REINTENTAR_MS,
  SELLO_RECIENTE_MS,
  TOPE_EXTENDER_CUENTA,
  TOPE_RESTAURAR_CUENTA,
  UMBRALES_DE_RENTA,
  armarRenta,
  clasificar,
  clavesDeLaCuenta,
  crearTablaDeRenta,
  estadoDeClave,
  proximaRenta,
  rentaEnElAire,
  resumenDeRenta,
  revisarRenta,
} from "./renta";
import { sqlDePrueba } from "../sqlite-prueba";
import { ANA, BETO, CARLA, DIA, HORA, PATROCINADORA, RENTA, T, VIDA_MINIMA, clavesDeDatos, montarRenta } from "./renta-prueba";

const FILA = redDelPortero("testnet");
const XLM = 10_000_000;
const EXTENDER_A = UMBRALES_DE_RENTA.testnet.extenderA;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: T });
});
afterEach(() => {
  vi.useRealTimers();
});

/** La interna de un sobre mandado, ya leída. */
const internaDe = (sobre: string): Transaction => {
  const t = TransactionBuilder.fromXDR(sobre, FILA.passphrase);
  if (!(t instanceof FeeBumpTransaction)) throw new Error("no-envuelto");
  return t.innerTransaction as Transaction;
};

/** Las claves que toca una interna: lo que lee al extender y lo que escribe al restaurar. */
const tocadas = (sobre: string): { tipo: string; claves: string[] } => {
  const i = internaDe(sobre);
  const env = i.toEnvelope();
  if (env.type !== "envelopeTypeTx" || env.value.tx.ext.type !== "sorobanData") throw new Error("sin-datos");
  const h = env.value.tx.ext.value.resources.footprint;
  const op = i.operations[0];
  return op?.type === "extendFootprintTtl" ? { tipo: "extender", claves: h.readOnly.map((k) => k.toXdr("base64")) } : { tipo: "restaurar", claves: h.readWrite.map((k) => k.toXdr("base64")) };
};

describe("los umbrales de cada red", () => {
  it("red principal: se extiende con menos de 30 días, hasta 60; red de prueba: con menos de 7 (su vida mínima), hasta 14", () => {
    expect(UMBRALES_DE_RENTA.mainnet).toEqual({ umbral: 30 * LEDGERS_POR_DIA, extenderA: 60 * LEDGERS_POR_DIA });
    expect(UMBRALES_DE_RENTA.testnet).toEqual({ umbral: 7 * LEDGERS_POR_DIA, extenderA: 14 * LEDGERS_POR_DIA });
    expect(UMBRALES_DE_RENTA.testnet.umbral).toBe(VIDA_MINIMA);
    expect(LEDGERS_POR_DIA).toBe(17_280);
    // Cada extensión suma por lo menos el umbral, y ninguna pasa la vida máxima de la red (3.110.400 ledgers).
    for (const u of Object.values(UMBRALES_DE_RENTA)) {
      expect(u.extenderA).toBe(2 * u.umbral);
      expect(u.extenderA).toBeLessThan(3_110_400);
    }
  });

  it("una clave se mira contra el ledger siguiente: viva con menos del umbral, extender; archivada con la vida en 0 o vencida", () => {
    const L = 1_000;
    const u = UMBRALES_DE_RENTA.mainnet.umbral;
    expect(estadoDeClave(L + 1 + u, L, u, true)).toBe("bien");
    expect(estadoDeClave(L + u, L, u, true)).toBe("extender");
    expect(estadoDeClave(L + 1, L, u, true)).toBe("extender");
    expect(estadoDeClave(L, L, u, true)).toBe("archivada");
    expect(estadoDeClave(null, L, u, true)).toBe("archivada");
    expect(estadoDeClave(undefined, L, u, true)).toBe("archivada");
    expect(estadoDeClave(L + 5 * u, L, u, false)).toBe("ausente");
  });

  it("clasificar junta lo que se extiende, lo archivado y la menor vida de una cuenta toda viva", () => {
    const L = 50_000;
    const u = 100;
    const entradas = new Map([
      ["a", { clave: "a", datos: "", ultimaModificacion: 1, vivaHasta: L + 50 }],
      ["b", { clave: "b", datos: "", ultimaModificacion: 1, vivaHasta: L + 500 }],
      ["c", { clave: "c", datos: "", ultimaModificacion: 1, vivaHasta: null }],
    ]);
    expect(clasificar(["a", "b"], { ledger: L, entradas }, u)).toEqual({ extender: ["a"], archivadas: [], ausentes: [], hasta: L + 50 });
    expect(clasificar(["a", "b", "c", "d"], { ledger: L, entradas }, u)).toEqual({ extender: ["a"], archivadas: ["c"], ausentes: ["d"], hasta: null });
    // Una que el RPC no da va aparte: no es una archivada, y la vida de las demás sigue contando.
    expect(clasificar(["a", "b", "d"], { ledger: L, entradas }, u)).toEqual({ extender: ["a"], archivadas: [], ausentes: ["d"], hasta: L + 50 });
  });
});

describe("quién se mantiene", () => {
  it("la cuenta que selló hace 10 días se extiende y la que selló hace 100, sin sorteos, se deja archivar", async () => {
    const m = await montarRenta();
    const poco = m.red.ledger + 3 * LEDGERS_POR_DIA;
    const a = m.cuentaDe(ANA, { ultimoSello: T - 10 * DIA, vida: { hasta: poco } });
    const b = m.cuentaDe(BETO, { ultimoSello: T - 100 * DIA, vida: { hasta: poco } });
    const r = await m.vuelta();
    expect(r.extendidas).toBe(1);
    expect(m.red.enviados).toHaveLength(1);
    expect(tocadas(m.red.enviados[0] as string)).toEqual({ tipo: "extender", claves: a.claves });
    for (const k of a.claves) expect(m.vida(k)).toBe(m.red.ledger + 1 + EXTENDER_A);
    for (const k of b.claves) expect(m.vida(k)).toBe(poco);
    // A la que no se mantiene ni se la lee.
    expect(m.red.lecturas.flat()).not.toContain(b.claves[0]);
    expect(m.fila(b.cuenta)).toBeUndefined();
  });

  it("el corte es de 90 días justos desde el último sello", async () => {
    const m = await montarRenta();
    const poco = m.red.ledger + 3 * LEDGERS_POR_DIA;
    const dentro = m.cuentaDe(ANA, { ultimoSello: T - SELLO_RECIENTE_MS + 1, vida: { hasta: poco } });
    const fuera = m.cuentaDe(BETO, { ultimoSello: T - SELLO_RECIENTE_MS, vida: { hasta: poco } });
    await m.vuelta();
    expect(SELLO_RECIENTE_MS).toBe(90 * DIA);
    expect(tocadas(m.red.enviados[0] as string).claves).toEqual(dentro.claves);
    for (const k of fuera.claves) expect(m.vida(k)).toBe(poco);
  });

  it("la de una persona con sorteos sin usar del camino de la llave se mantiene aunque nunca selló", async () => {
    const m = await montarRenta();
    const a = m.cuentaDe(ANA, { ultimoSello: null, vida: { hasta: m.red.ledger + LEDGERS_POR_DIA } });
    m.darSorteos(ANA);
    await m.vuelta();
    expect(tocadas(m.red.enviados[0] as string).claves).toEqual(a.claves);
  });

  it("la de una persona con un sorteo comprado con la llave se mantiene aunque haga 200 días que no sella", async () => {
    const m = await montarRenta();
    const a = m.cuentaDe(ANA, { ultimoSello: T - 200 * DIA, vida: { hasta: m.red.ledger + LEDGERS_POR_DIA } });
    // Un sorteo pagado con la llave (#552): de la persona, sin cuenta, del portero y por 365 días.
    m.cupos.otorgar({ usuario: ANA, cuenta: null, origen: "paquete", ref: "orden:ABCD2345", sorteos: 1, dias: 365, pagador: "portero" }, m.ahora());
    await m.vuelta();
    expect(tocadas(m.red.enviados[0] as string).claves).toEqual(a.claves);
  });

  it("lo comprado que no vence la mantiene un año desde la compra, y no para siempre", async () => {
    for (const [dias, va] of [[364, true], [366, false]] as const) {
      const m = await montarRenta();
      const poco = m.red.ledger + LEDGERS_POR_DIA;
      const a = m.cuentaDe(ANA, { ultimoSello: null, vida: { hasta: poco } });
      m.cupos.otorgar({ usuario: ANA, cuenta: null, origen: "paquete", ref: "orden:ABCD2345", sorteos: 10, dias: 0, pagador: "portero" }, m.ahora() - dias * DIA);
      await m.vuelta();
      expect(m.red.enviados.flatMap((x) => tocadas(x).claves), String(dias)).toEqual(va ? a.claves : []);
      expect(resumenDeRenta(m.sql, m.cupos, m.ahora()).mantenidas).toBe(va ? 1 : 0);
    }
  });

  it("y un año desde su último sello, si es más nuevo que la compra. Usado entero, ya no", async () => {
    for (const [dias, usados, va] of [[364, 1, true], [366, 1, false], [364, 10, false]] as const) {
      const m = await montarRenta();
      const a = m.cuentaDe(ANA, { ultimoSello: T - dias * DIA, vida: { hasta: m.red.ledger + LEDGERS_POR_DIA } });
      m.cupos.otorgar({ usuario: ANA, cuenta: null, origen: "paquete", ref: "orden:ABCD2345", sorteos: 10, dias: 0, pagador: "portero" }, m.ahora() - 900 * DIA);
      m.sql.exec("UPDATE derechos SET usados = ?", usados);
      await m.vuelta();
      expect(m.red.enviados.flatMap((x) => tocadas(x).claves), `${dias} ${usados}`).toEqual(va ? a.claves : []);
    }
  });

  it("la mantienen también los sorteos de sus cuentas de antes unidas: la misma bolsa que cuenta al sellar (#570)", async () => {
    const m = await montarRenta();
    const poco = { hasta: m.red.ledger + LEDGERS_POR_DIA };
    const a = m.cuentaDe(ANA, { ultimoSello: T - 200 * DIA, vida: poco });
    const b = m.cuentaDe(BETO, { ultimoSello: T - 200 * DIA, vida: poco });
    const c = m.cuentaDe(CARLA, { ultimoSello: T - 200 * DIA, vida: poco });
    const g = (n: number) => StrKey.encodeEd25519PublicKey(Buffer.alloc(32, n));
    const hasta = m.ahora() + 30 * DIA;
    // Ana: unida a su usuario del proveedor, con sus sorteos de antes en ese usuario.
    m.sql.exec("INSERT INTO uniones (usuario, persona, cuenta, via, creado) VALUES ('usr_ana', ?, NULL, 'correo', ?)", ANA, m.ahora());
    m.sql.exec("INSERT INTO derechos (usuario, cuenta, origen, ref, sorteos, usados, creado, vence, pagador) VALUES ('usr_ana', ?, 'cupon', 'cupon:a', 2, 0, ?, ?, 'proveedor')", g(1), m.ahora(), hasta);
    // Beto: unido por su cuenta G (una alta a mano, `cuenta:G`), con sorteos del proveedor de antes sin pagador anotado.
    m.sql.exec("INSERT INTO uniones (usuario, persona, cuenta, via, creado) VALUES (?, ?, ?, 'a-mano', ?)", `cuenta:${g(2)}`, BETO, g(2), m.ahora());
    m.sql.exec("INSERT INTO derechos (usuario, cuenta, origen, ref, sorteos, usados, creado, vence, pagador) VALUES ('usr_beto', ?, 'cupon', 'cupon:b', 1, 0, ?, ?, NULL)", g(2), m.ahora(), hasta);
    // Carla: unida, pero lo de su cuenta de antes ya se usó todo.
    m.sql.exec("INSERT INTO uniones (usuario, persona, cuenta, via, creado) VALUES ('usr_carla', ?, NULL, 'correo', ?)", CARLA, m.ahora());
    m.sql.exec("INSERT INTO derechos (usuario, cuenta, origen, ref, sorteos, usados, creado, vence, pagador) VALUES ('usr_carla', ?, 'cupon', 'cupon:c', 1, 1, ?, ?, 'proveedor')", g(3), m.ahora(), hasta);
    await m.vuelta();
    const tocadasAhora = m.red.enviados.flatMap((x) => tocadas(x).claves);
    for (const k of [...a.claves, ...b.claves]) expect(tocadasAhora).toContain(k);
    for (const k of c.claves) expect(tocadasAhora).not.toContain(k);
    expect(resumenDeRenta(m.sql, m.cupos, m.ahora()).mantenidas).toBe(2);
  });

  it("sin la tabla de las uniones, la renta sigue con lo de la llave", async () => {
    const m = await montarRenta();
    m.sql.exec("DROP TABLE uniones");
    const a = m.cuentaDe(ANA, { ultimoSello: T - 200 * DIA, vida: { hasta: m.red.ledger + LEDGERS_POR_DIA } });
    m.darSorteos(ANA, { sorteos: 1 });
    await m.vuelta();
    expect(tocadas(m.red.enviados[0] as string).claves).toEqual(a.claves);
  });

  it("las personas con bolsa se buscan una vez por consulta, no una vez por cada cuenta (#570)", async () => {
    const sql = sqlDePrueba();
    const m = await montarRenta({ sql });
    const poco = { hasta: m.red.ledger + LEDGERS_POR_DIA };
    for (const p of [ANA, BETO, CARLA]) m.cuentaDe(p, { ultimoSello: T - 200 * DIA, vida: poco });
    m.sql.exec("INSERT INTO uniones (usuario, persona, cuenta, via, creado) VALUES ('usr_ana', ?, NULL, 'correo', ?)", ANA, m.ahora());
    m.sql.exec("INSERT INTO derechos (usuario, cuenta, origen, ref, sorteos, usados, creado, vence, pagador) VALUES ('usr_ana', NULL, 'cupon', 'cupon:a', 2, 0, ?, ?, 'proveedor')", m.ahora(), m.ahora() + 30 * DIA);
    m.darSorteos(BETO, { sorteos: 1 });
    const consultas: Array<{ consulta: string; enlaces: unknown[] }> = [];
    const exec = m.sql.exec.bind(m.sql);
    m.sql.exec = (consulta: string, ...enlaces: unknown[]) => {
      if (/FROM (cuentas_llave c|renta_llave r JOIN cuentas_llave c)/.test(consulta)) consultas.push({ consulta, enlaces });
      return exec(consulta, ...enlaces);
    };
    expect(resumenDeRenta(m.sql, m.cupos, m.ahora()).mantenidas).toBe(2);
    expect(proximaRenta(m.sql, m.ahora())).not.toBeNull();
    await m.vuelta();
    expect(consultas.length).toBeGreaterThan(3);
    for (const { consulta, enlaces } of consultas) {
      const plan = (sql.db.prepare(`EXPLAIN QUERY PLAN ${consulta}`).all(...(enlaces as never[])) as Array<{ detail: string }>).map((f) => f.detail);
      // Una subconsulta que depende de la cuenta se corre otra vez por cada fila de `cuentas_llave`.
      expect(plan.filter((d) => /CORRELATED/.test(d))).toEqual([]);
    }
  });

  it("no la mantienen sorteos ya usados, vencidos, ni los del camino del proveedor", async () => {
    const m = await montarRenta();
    const poco = { hasta: m.red.ledger + LEDGERS_POR_DIA };
    m.cuentaDe(ANA, { ultimoSello: null, vida: poco });
    m.cuentaDe(BETO, { ultimoSello: null, vida: poco });
    m.cuentaDe(CARLA, { ultimoSello: null, vida: poco });
    // Ana: sus sorteos están todos usados.
    m.darSorteos(ANA, { sorteos: 2 });
    m.sql.exec("UPDATE derechos SET usados = sorteos WHERE usuario = ?", ANA);
    // Beto: vencieron ayer.
    m.darSorteos(BETO, { dias: 1 });
    m.correr(2 * DIA);
    // Carla: tiene, pero del camino del proveedor (que nunca es de una persona de la llave: se escribe a mano, por si acaso).
    m.sql.exec("INSERT INTO derechos (usuario, cuenta, origen, ref, sorteos, usados, creado, vence, pagador) VALUES (?, NULL, 'gratis', 'a-mano', 3, 0, ?, ?, 'proveedor')", CARLA, m.ahora(), m.ahora() + 30 * DIA);
    const r = await m.vuelta();
    expect(m.red.lecturas).toHaveLength(0);
    expect(m.red.enviados).toHaveLength(0);
    expect(r.proxima).toBeNull();
  });

  it("una cuenta perdida, alterada, creando o rechazada no se extiende nunca, aunque haya sellado ayer", async () => {
    const m = await montarRenta();
    const poco = { hasta: m.red.ledger + LEDGERS_POR_DIA };
    const otras = ["perdida", "alterada", "creando", "rechazada"].map((estado, i) => m.cuentaDe([ANA, BETO, CARLA, `v1:${"d".repeat(64)}`][i] as string, { estado, vida: poco }));
    await m.vuelta();
    expect(m.red.lecturas).toHaveLength(0);
    expect(m.red.enviados).toHaveLength(0);
    for (const o of otras) for (const k of o.claves) expect(m.vida(k)).toBe(poco.hasta);
  });
});

describe("qué se extiende, hasta dónde y cada cuánto", () => {
  it("solo las claves con menos del umbral, y hasta el `extendTo` de la red", async () => {
    const m = await montarRenta();
    const L = m.red.ledger;
    const u = UMBRALES_DE_RENTA.testnet.umbral;
    const corta = m.cuentaDe(ANA, { vida: { hasta: L + u } });
    const larga = m.cuentaDe(BETO, { vida: { hasta: L + 1 + u } });
    await m.vuelta();
    expect(m.red.enviados).toHaveLength(1);
    const i = internaDe(m.red.enviados[0] as string);
    expect(i.operations[0]).toEqual({ type: "extendFootprintTtl", extendTo: EXTENDER_A });
    expect(tocadas(m.red.enviados[0] as string).claves).toEqual(corta.claves);
    expect(m.fila(larga.cuenta)).toMatchObject({ nota: "viva", hasta: L + 1 + u });
    expect(m.fila(corta.cuenta)).toMatchObject({ nota: "extendida" });
  });

  it("se simula sin modo de autorización: el RPC no lo acepta en extender ni en restaurar", async () => {
    const m = await montarRenta();
    m.cuentaDe(ANA, { vida: { hasta: m.red.ledger + LEDGERS_POR_DIA } });
    await m.vuelta();
    expect(m.red.simulaciones.map((s) => s.modo)).toEqual([null]);
  });

  it("cada cuenta se mira una vez por día: la vuelta siguiente no lee nada hasta que pasa el día", async () => {
    const m = await montarRenta();
    m.cuentaDe(ANA, { vida: { hasta: m.red.ledger + 30 * LEDGERS_POR_DIA } });
    expect(MIRAR_CADA_MS).toBe(DIA);
    const r1 = await m.vuelta();
    expect(m.red.lecturas).toHaveLength(1);
    expect(r1.proxima).toBe(T + DIA);
    m.correr(DIA - HORA);
    const r2 = await m.vuelta();
    expect(m.red.lecturas).toHaveLength(1);
    expect(r2.proxima).toBe(T + DIA);
    m.correr(HORA);
    await m.vuelta();
    expect(m.red.lecturas).toHaveLength(2);
  });

  it("de a 40 cuentas por vuelta (el cambio 19 del cierre), en lotes de 100 claves: la que sobra va en la vuelta siguiente, enseguida", async () => {
    const m = await montarRenta();
    expect(MAX_CUENTAS_POR_TANDA).toBe(40);
    const poco = { hasta: m.red.ledger + LEDGERS_POR_DIA };
    const cuentas = Array.from({ length: 41 }, (_, i) => m.cuentaDe(`v1:${i.toString(16).padStart(64, "0")}`, { vida: poco }));
    const r1 = await m.vuelta();
    expect(r1.extendidas).toBe(40);
    expect(m.red.enviados.map((x) => tocadas(x).claves.length)).toEqual([100, 60]);
    expect(r1.proxima).toBe(m.ahora());
    const r2 = await m.vuelta();
    expect(r2.extendidas).toBe(1);
    expect(m.red.enviados).toHaveLength(3);
    for (const c of cuentas) for (const k of c.claves) expect(m.vida(k)).toBeGreaterThan(poco.hasta);
  });

  it("si hay lugar, entran las que tocan en las próximas seis horas: así las tandas se juntan", async () => {
    const m = await montarRenta();
    const mucho = { hasta: m.red.ledger + 30 * LEDGERS_POR_DIA };
    const a = m.cuentaDe(ANA, { vida: mucho });
    await m.vuelta();
    m.correr(5 * HORA);
    const b = m.cuentaDe(BETO, { vida: mucho });
    await m.vuelta();
    // Al día de la primera, la segunda (que se miró hace 19 horas) entra con ella, y las dos quedan juntas.
    m.correr(DIA - 5 * HORA);
    await m.vuelta();
    expect(m.red.lecturas.at(-1)).toEqual([claveDeInstancia(a.cuenta), ...clavesDeDatos(a.cuenta), claveDeInstancia(b.cuenta), ...clavesDeDatos(b.cuenta)]);
    expect(Number(m.fila(a.cuenta)?.mirada)).toBe(Number(m.fila(b.cuenta)?.mirada));
    expect(ADELANTO_MS).toBe(6 * HORA);
  });
});

describe("la bolsa de renta", () => {
  it("reserva una sola fila `extender` sin titular, de la bolsa de renta: ni el tope de las G ni las otras bolsas se mueven", async () => {
    const m = await montarRenta();
    m.cuentaDe(ANA, { vida: { hasta: m.red.ledger + LEDGERS_POR_DIA } });
    m.cuentaDe(BETO, { vida: { hasta: m.red.ledger + LEDGERS_POR_DIA } });
    await m.vuelta();
    const usos = m.usos();
    expect(usos).toHaveLength(1);
    const recursos = Math.floor((115 * 8 * m.red.costoPorClave + 99) / 100) + 20_000;
    expect(usos[0]).toMatchObject({ metodo: "extender", estado: "ok", titular: null, cuenta: RENTA.publicKey(), estimado: recursos + 2 * 1000, real: Math.floor(recursos * 0.8) });
    expect(m.cupos.gastoDeBolsa("renta", m.ahora())).toBe(Math.floor(recursos * 0.8));
    expect(m.cupos.gastoDeBolsa("crear", m.ahora())).toBe(0);
    expect(m.cupos.gastoDeBolsa("sello", m.ahora())).toBe(0);
    expect(m.cupos.gastoDeLaVentana(m.ahora())).toBe(0);
  });

  it("con la bolsa llena no se manda nada: la cuenta queda en `bolsa` y se vuelve a mirar en una hora", async () => {
    const m = await montarRenta();
    const a = m.cuentaDe(ANA, { vida: { hasta: m.red.ledger + 3 * LEDGERS_POR_DIA } });
    m.cupos.reservarGasto({ hash: "ab".repeat(32), cuenta: RENTA.publicKey(), titular: null, metodo: "extender", estimado: 2 * XLM - 100_000, vence: 1 }, T - HORA, 2 * XLM);
    m.cupos.cerrar("ab".repeat(32), "ok", 2 * XLM - 100_000);
    const r = await m.vuelta();
    expect(m.red.enviados).toHaveLength(0);
    expect(m.fila(a.cuenta)).toMatchObject({ nota: "bolsa", fallas: 0 });
    expect(r.proxima).toBe(T + REINTENTAR_MS);
    expect(m.eventos).toContainEqual(["llave-renta", expect.objectContaining({ resultado: "bolsa" })]);
    // El estado la cuenta aparte, y no como una mirada que salió bien.
    expect(resumenDeRenta(m.sql, m.cupos, m.ahora())).toMatchObject({ sinBolsa: 1, miradas24h: 0, mantenidas: 1 });
    // Al salir de las 24 horas lo gastado, la bolsa vuelve a alcanzar.
    m.correr(DIA);
    await m.vuelta();
    expect(m.red.enviados).toHaveLength(1);
    expect(tocadas(m.red.enviados[0] as string)).toEqual({ tipo: "extender", claves: a.claves });
  });

  it("el ajuste en caliente sube la bolsa hasta su techo de 4 XLM, nunca más: un valor por encima del techo no vale", async () => {
    const m = await montarRenta();
    m.cuentaDe(ANA, { vida: { hasta: m.red.ledger + LEDGERS_POR_DIA } });
    m.cupos.reservarGasto({ hash: "cd".repeat(32), cuenta: RENTA.publicKey(), titular: null, metodo: "extender", estimado: 3 * XLM, vence: 1 }, T - HORA, 4 * XLM);
    // Cinco XLM, escritos a mano por encima del techo: vale el de por defecto (2) y la bolsa ya está pasada.
    m.cupos.fijarAjuste("llave_bolsa_renta", String(5 * XLM), T);
    await m.vuelta();
    expect(m.red.enviados).toHaveLength(0);
    // Con el techo, sí alcanza.
    m.cupos.fijarAjuste("llave_bolsa_renta", String(4 * XLM), T);
    m.correr(REINTENTAR_MS);
    await m.vuelta();
    expect(m.red.enviados).toHaveLength(1);
  });

  it("cada cuenta de una extensión tiene su tope de recursos: por encima, no se paga y queda en `tope`", async () => {
    const m = await montarRenta();
    const a = m.cuentaDe(ANA, { vida: { hasta: m.red.ledger + LEDGERS_POR_DIA } });
    m.red.costoPorClave = Math.ceil(TOPE_EXTENDER_CUENTA / 4) + 1;
    await m.vuelta();
    expect(m.red.enviados).toHaveLength(0);
    expect(m.fila(a.cuenta)).toMatchObject({ nota: "tope" });
    expect(m.usos()).toHaveLength(0);
    expect(TOPE_EXTENDER_CUENTA).toBe(2_000_000);
  });

  it("con la llave en pausa no se lee ni se manda nada, y no se pide la alarma por eso", async () => {
    const m = await montarRenta();
    m.cuentaDe(ANA, { vida: { hasta: m.red.ledger + LEDGERS_POR_DIA } });
    m.cupos.fijarAjuste("llave_pausa", "1", T);
    const r = await m.vuelta();
    expect(m.red.lecturas).toHaveLength(0);
    expect(m.red.enviados).toHaveLength(0);
    expect(r.proxima).toBeNull();
    m.cupos.fijarAjuste("llave_pausa", "0", T);
    await m.vuelta();
    expect(m.red.enviados).toHaveLength(1);
  });

  it("sin la cuenta de la renta o el sobre en la configuración no se manda nada, se anota y se vuelve a probar en una hora", async () => {
    const m = await montarRenta();
    m.cuentaDe(ANA, { vida: { hasta: m.red.ledger + LEDGERS_POR_DIA } });
    const r = await m.vuelta({ origen: null });
    expect(m.red.lecturas).toHaveLength(0);
    expect(r.proxima).toBe(T + REINTENTAR_MS);
    expect(m.eventos).toContainEqual(["error-config", { faltaLlave: "renta-cuenta" }]);
    expect((await m.vuelta({ envolver: null })).proxima).toBe(T + REINTENTAR_MS);
  });

  it("la tabla de la renta nace aparte: si no se puede crear, solo la renta queda apagada y se anota", async () => {
    const { sqlQueFallaEn } = await import("../sqlite-prueba");
    const eventos: unknown[] = [];
    expect(crearTablaDeRenta(sqlQueFallaEn(/renta_llave/), (e, d) => eventos.push([e, d]))).toBe(false);
    expect(eventos).toEqual([["error-interno", { donde: "renta-tabla", tabla: "renta_llave", error: "Error" }]]);
    const m = await montarRenta();
    expect(m.lista).toBe(true);
  });

  it("con la llave apagada tampoco: solo se termina lo que quedó en el aire", async () => {
    const m = await montarRenta();
    m.cuentaDe(ANA, { vida: { hasta: m.red.ledger + LEDGERS_POR_DIA } });
    const r = await m.vuelta({ prendida: false });
    expect(m.red.lecturas).toHaveLength(0);
    expect(r.proxima).toBeNull();
  });
});

describe("archivada no es alterada", () => {
  it("una cuenta con la instancia archivada y el contenido bien se restaura dentro de su tope, y sigue activa", async () => {
    const m = await montarRenta();
    const a = m.cuentaDe(ANA, { vida: { archivadas: [0] } });
    const r = await m.vuelta();
    expect(r.restauradas).toBe(1);
    expect(m.red.enviados).toHaveLength(1);
    expect(tocadas(m.red.enviados[0] as string)).toEqual({ tipo: "restaurar", claves: [a.claves[0]] });
    expect(m.vida(a.claves[0] as string)).toBe(m.red.ledger + VIDA_MINIMA);
    expect(m.estadoDe(a.cuenta)).toBe("activa");
    expect(m.fila(a.cuenta)).toMatchObject({ nota: "restaurada" });
    expect(m.eventos.some(([e]) => e === "llave-alterada")).toBe(false);
    expect(m.usos()[0]).toMatchObject({ metodo: "extender", estado: "ok" });
  });

  it("una archivada que el RPC ni devuelve entra a la restauración, y la simulación dice qué se restaura", async () => {
    const m = await montarRenta();
    const a = m.cuentaDe(ANA, { vida: { ocultas: [0, 3] } });
    await m.vuelta();
    expect(tocadas(m.red.enviados[0] as string).claves).toEqual([a.claves[0], a.claves[3]]);
    expect(m.estadoDe(a.cuenta)).toBe("activa");
  });

  it("con la instancia viva y un dato archivado, se restaura solo el dato", async () => {
    const m = await montarRenta();
    const a = m.cuentaDe(ANA, { vida: { archivadas: [3] } });
    await m.vuelta();
    expect(tocadas(m.red.enviados[0] as string)).toEqual({ tipo: "restaurar", claves: [a.claves[3]] });
  });

  it("una cuenta con algo archivado se atiende entera por la restauración: sus claves cortas esperan a la mirada siguiente", async () => {
    const m = await montarRenta();
    const a = m.cuentaDe(ANA, { vida: { hasta: m.red.ledger + LEDGERS_POR_DIA, archivadas: [3] } });
    await m.vuelta();
    expect(m.red.enviados).toHaveLength(1);
    expect(tocadas(m.red.enviados[0] as string)).toEqual({ tipo: "restaurar", claves: [a.claves[3]] });
    expect(m.vida(a.claves[0] as string)).toBe(m.red.ledger + LEDGERS_POR_DIA);
  });

  it("solo una prueba de contenido distinto la marca alterada: no se paga nada y queda anotado para la vigilancia", async () => {
    const m = await montarRenta();
    const a = m.cuentaDe(ANA, { vida: { hasta: m.red.ledger + LEDGERS_POR_DIA, reglas: 2 } });
    const b = m.cuentaDe(BETO, { vida: { archivadas: [0], reglas: 2 } });
    await m.vuelta();
    expect(m.red.enviados).toHaveLength(0);
    expect(m.estadoDe(a.cuenta)).toBe("alterada");
    expect(m.estadoDe(b.cuenta)).toBe("alterada");
    expect(m.eventos.filter(([e]) => e === "llave-alterada")).toEqual([
      ["llave-alterada", { motivo: expect.any(String), donde: "renta" }],
      ["llave-alterada", { motivo: expect.any(String), donde: "renta" }],
    ]);
    // Y una alterada sale de la renta para siempre: ni se la vuelve a leer.
    const lecturas = m.red.lecturas.length;
    m.correr(2 * DIA);
    await m.vuelta();
    expect(m.red.lecturas).toHaveLength(lecturas);
  });

  it("un control que no contesta no decide nada: ni se marca ni se paga, y se vuelve a mirar en una hora", async () => {
    const m = await montarRenta();
    const a = m.cuentaDe(ANA, { vida: { archivadas: [0] } });
    m.red.controlSinRed = true;
    const r = await m.vuelta();
    expect(m.red.enviados).toHaveLength(0);
    expect(m.estadoDe(a.cuenta)).toBe("activa");
    expect(m.fila(a.cuenta)).toMatchObject({ nota: "sin-respuesta" });
    expect(r.proxima).toBe(T + REINTENTAR_MS);
    m.red.controlSinRed = false;
    m.correr(REINTENTAR_MS);
    await m.vuelta();
    expect(m.red.enviados).toHaveLength(1);
  });

  it("una restauración por encima de su tope propio no se paga, y la cuenta sigue activa", async () => {
    const m = await montarRenta();
    const a = m.cuentaDe(ANA, { vida: { archivadas: [0, 1] } });
    m.red.costoRestaurar = Math.floor(TOPE_RESTAURAR_CUENTA / 2) + 1;
    await m.vuelta();
    expect(TOPE_RESTAURAR_CUENTA).toBe(TOPE_RESTAURAR_PROPIA);
    expect(m.red.enviados).toHaveLength(0);
    expect(m.fila(a.cuenta)).toMatchObject({ nota: "tope" });
    expect(m.estadoDe(a.cuenta)).toBe("activa");
  });

  it("una clave que ya no existe no frena para siempre la extensión de las vivas de su cuenta: se prueba una vez y se recuerda", async () => {
    const m = await montarRenta();
    const a = m.cuentaDe(ANA, { vida: { hasta: m.red.ledger + 3 * LEDGERS_POR_DIA } });
    m.red.vidas.delete(a.claves[2] as string);
    // La primera mirada la manda a la restauración (el RPC no la da: podría estar archivada fuera de lo que sirve). No hay nada que
    // restaurar: queda `ausente`, y la renta se acuerda de esa clave.
    await m.vuelta();
    expect(m.red.enviados).toHaveLength(0);
    expect(m.fila(a.cuenta)).toMatchObject({ nota: "ausente" });
    expect(JSON.parse(String(m.fila(a.cuenta)?.ausentes))).toEqual([a.claves[2]]);
    // La mirada siguiente ya no la pide: extiende las vivas, que se acortaban.
    m.correr(DIA);
    await m.vuelta();
    expect(m.red.enviados).toHaveLength(1);
    expect(tocadas(m.red.enviados[0] as string)).toEqual({ tipo: "extender", claves: a.claves.filter((_, i) => i !== 2) });
    expect(m.fila(a.cuenta)).toMatchObject({ nota: "extendida" });
    expect(resumenDeRenta(m.sql, m.cupos, m.ahora())).toMatchObject({ ausentes: 1, extendidas24h: 1 });
    // Si el RPC la vuelve a dar (existe otra vez), se olvida.
    m.red.vidas.set(a.claves[2] as string, m.red.ledger + 60 * LEDGERS_POR_DIA);
    m.correr(DIA);
    await m.vuelta();
    expect(m.fila(a.cuenta)?.ausentes ?? null).toBeNull();
  });

  it("lo que falta y no está archivado (no existe) no se paga: queda `ausente`, sin marcar nada", async () => {
    const m = await montarRenta();
    const a = m.cuentaDe(ANA, { vida: { hasta: m.red.ledger + 30 * LEDGERS_POR_DIA } });
    m.red.vidas.delete(a.claves[2] as string);
    await m.vuelta();
    expect(m.red.enviados).toHaveLength(0);
    expect(m.fila(a.cuenta)).toMatchObject({ nota: "ausente" });
    expect(m.estadoDe(a.cuenta)).toBe("activa");
  });

  it("cada cuenta archivada en su propia restauración, todas las que entren en la vuelta", async () => {
    const m = await montarRenta();
    const a = m.cuentaDe(ANA, { vida: { archivadas: [0] } });
    const b = m.cuentaDe(BETO, { vida: { archivadas: [0] } });
    const r = await m.vuelta();
    expect(r.restauradas).toBe(2);
    expect(m.red.enviados).toHaveLength(2);
    expect(m.red.enviados.map((x) => tocadas(x).claves).sort()).toEqual([[a.claves[0]], [b.claves[0]]].sort());
    expect(m.red.enviados.map((x) => internaDe(x).sequence)).toEqual(["501", "502"]);
    expect(m.fila(a.cuenta)).toMatchObject({ nota: "restaurada" });
    expect(m.fila(b.cuenta)).toMatchObject({ nota: "restaurada" });
  });
});

describe("la transacción que se firma", () => {
  it("la arma la cuenta propia de la renta (nunca el desplegador) y la paga la patrocinadora con su aumento de comisión", async () => {
    const m = await montarRenta();
    m.cuentaDe(ANA, { vida: { hasta: m.red.ledger + LEDGERS_POR_DIA } });
    await m.vuelta();
    const t = TransactionBuilder.fromXDR(m.red.enviados[0] as string, FILA.passphrase);
    expect(t).toBeInstanceOf(FeeBumpTransaction);
    const f = t as FeeBumpTransaction;
    expect(f.feeSource).toBe(PATROCINADORA.publicKey());
    expect(f.innerTransaction.source).toBe(RENTA.publicKey());
    expect(f.innerTransaction.sequence).toBe("501");
    expect(f.innerTransaction.operations).toHaveLength(1);
  });

  it("una extensión y una restauración en la misma vuelta salen con secuencias seguidas, aunque el RPC dé la de antes", async () => {
    const m = await montarRenta();
    m.cuentaDe(ANA, { vida: { hasta: m.red.ledger + LEDGERS_POR_DIA } });
    m.cuentaDe(BETO, { vida: { archivadas: [0] } });
    // La red de mentira contesta siempre la secuencia 500, como un RPC que va un ledger atrás.
    await m.vuelta();
    expect(m.red.enviados.map((x) => internaDe(x).sequence)).toEqual(["501", "502"]);
    expect(m.red.enviados.map((x) => internaDe(x).operations[0]?.type)).toEqual(["extendFootprintTtl", "restoreFootprint"]);
  });

  const base = () => {
    const a = Keypair.random().publicKey();
    const cuenta = "CA54T2CC533MRCLBWGRGSSGEZIRVPUJBB3BJ75TZZBCI2KULOHHJZXJK";
    const claves = [claveDeInstancia(cuenta), ...clavesDeDatos(cuenta)];
    const e = { tipo: "extender" as const, origen: a, secuencia: "11", venceS: 1_800_000_000, extenderA: EXTENDER_A, permitidas: new Set(claves), topeRecursos: 500_000 };
    const datos = new SorobanDataBuilder().setReadOnly(claves.map((k) => xdr.LedgerKey.fromXdr(k, "base64"))).setResourceFee(400_000n).build();
    const buena = armarRenta({ tipo: "extender", origen: a, actual: 10n, claves, extenderA: EXTENDER_A, venceS: 1_800_000_000, passphrase: FILA.passphrase, datos });
    return { a, cuenta, claves, e, datos, buena };
  };

  it("la lista blanca acepta la renta esperada y nada más (cada campo cambiado, un motivo)", () => {
    const { a, cuenta, claves, e, datos, buena } = base();
    expect(revisarRenta(buena, e)).toEqual({ ok: true, claves, recursos: 400_000 });
    const armar = (f: (b: TransactionBuilder) => TransactionBuilder, src = a, seq = "10") => f(new TransactionBuilder(new Account(src, seq), { fee: String(INCLUSION_INTERNA), networkPassphrase: FILA.passphrase })).build();
    const op = Operation.extendFootprintTtl({ extendTo: EXTENDER_A });
    const casos: Array<[string, Transaction, Partial<typeof e>?]> = [
      ["origen", armar((b) => b.addOperation(op).setSorobanData(datos).setTimebounds(0, 1_800_000_000), Keypair.random().publicKey())],
      ["secuencia", armar((b) => b.addOperation(op).setSorobanData(datos).setTimebounds(0, 1_800_000_000), a, "11")],
      ["tiempo", armar((b) => b.addOperation(op).setSorobanData(datos).setTimebounds(0, 1_800_000_001))],
      ["operacion", armar((b) => b.addOperation(Operation.restoreFootprint({})).setSorobanData(datos).setTimebounds(0, 1_800_000_000))],
      ["origen-de-la-operacion", armar((b) => b.addOperation(Operation.extendFootprintTtl({ extendTo: EXTENDER_A, source: Keypair.random().publicKey() })).setSorobanData(datos).setTimebounds(0, 1_800_000_000))],
      ["extender-a", armar((b) => b.addOperation(Operation.extendFootprintTtl({ extendTo: EXTENDER_A + 1 })).setSorobanData(datos).setTimebounds(0, 1_800_000_000))],
      ["recursos", buena, { topeRecursos: 399_999 }],
    ];
    for (const [motivo, tx, cambio] of casos) expect(revisarRenta(tx, { ...e, ...(cambio ?? {}) }), motivo).toEqual({ ok: false, motivo });
    // Un memo: el SDK no deja armar una así, pero un sobre se puede escribir a mano.
    const conMemo = buena.toEnvelope();
    if (conMemo.type !== "envelopeTypeTx") throw new Error("sobre");
    conMemo.value.tx.memo = xdr.Memo.memoText("x");
    expect(revisarRenta(TransactionBuilder.fromXDR(conMemo.toXdr("base64"), FILA.passphrase) as Transaction, e)).toEqual({ ok: false, motivo: "memo" });
    // Una clave de otra cuenta, una escritura, una huella vacía o repetida, o restauraciones automáticas: huella.
    const otra = claveDeInstancia("CBPUUKHBI6UZAUC5BNK7BEEJCS54NBPUSIFVC6HTCKPHYZOSOVPFJXVO");
    const conHuella = (ro: string[], rw: string[], archivadas = 0) =>
      armar((b) =>
        b
          .addOperation(op)
          .setSorobanData(
            new xdr.SorobanTransactionData({
              ext: archivadas ? xdr.SorobanTransactionDataExt.resourceExt(new xdr.SorobanResourcesExtV0({ archivedSorobanEntries: [0] })) : xdr.SorobanTransactionDataExt.v0(),
              resources: new xdr.SorobanResources({ footprint: new xdr.LedgerFootprint({ readOnly: ro.map((k) => xdr.LedgerKey.fromXdr(k, "base64")), readWrite: rw.map((k) => xdr.LedgerKey.fromXdr(k, "base64")) }), instructions: 0, diskReadBytes: 0, writeBytes: 0 }),
              resourceFee: 400_000n,
            }),
          )
          .setTimebounds(0, 1_800_000_000),
      );
    expect(revisarRenta(conHuella([...claves, otra], []), e)).toEqual({ ok: false, motivo: "huella" });
    expect(revisarRenta(conHuella(claves, [claves[0] as string]), e)).toEqual({ ok: false, motivo: "huella" });
    expect(revisarRenta(conHuella([], []), e)).toEqual({ ok: false, motivo: "huella" });
    expect(revisarRenta(conHuella([claves[0] as string, claves[0] as string], []), e)).toEqual({ ok: false, motivo: "huella" });
    expect(revisarRenta(conHuella(claves, [], 1), e)).toEqual({ ok: false, motivo: "huella" });
    // Dos operaciones.
    expect(revisarRenta(armar((b) => b.addOperation(op).addOperation(op).setSorobanData(datos).setTimebounds(0, 1_800_000_000)), e)).toEqual({ ok: false, motivo: "operaciones" });
    // La comisión de la interna distinta de su oferta más los recursos.
    const otraComision = new TransactionBuilder(new Account(a, "10"), { fee: String(INCLUSION_INTERNA + 1), networkPassphrase: FILA.passphrase }).addOperation(op).setSorobanData(datos).setTimebounds(0, 1_800_000_000).build();
    expect(revisarRenta(otraComision, e)).toEqual({ ok: false, motivo: "recursos" });
    expect(cuenta).toMatch(/^C/);
  });

  it("una restauración escribe y no lee, y solo claves permitidas", () => {
    const { a, claves } = base();
    const e = { tipo: "restaurar" as const, origen: a, secuencia: "11", venceS: 1_800_000_000, extenderA: EXTENDER_A, permitidas: new Set(claves), topeRecursos: 500_000 };
    const datos = new SorobanDataBuilder().setReadWrite([xdr.LedgerKey.fromXdr(claves[0] as string, "base64")]).setResourceFee(100_000n).build();
    const buena = armarRenta({ tipo: "restaurar", origen: a, actual: 10n, claves: [claves[0] as string], extenderA: EXTENDER_A, venceS: 1_800_000_000, passphrase: FILA.passphrase, datos });
    expect(revisarRenta(buena, e)).toEqual({ ok: true, claves: [claves[0]], recursos: 100_000 });
    const leyendo = armarRenta({ tipo: "restaurar", origen: a, actual: 10n, claves: [], extenderA: EXTENDER_A, venceS: 1_800_000_000, passphrase: FILA.passphrase, datos: new SorobanDataBuilder().setReadOnly([xdr.LedgerKey.fromXdr(claves[0] as string, "base64")]).setResourceFee(100_000n).build() });
    expect(revisarRenta(leyendo, e)).toEqual({ ok: false, motivo: "huella" });
    expect(revisarRenta(buena, { ...e, tipo: "extender" })).toEqual({ ok: false, motivo: "operacion" });
  });
});

describe("las claves de una cuenta", () => {
  const cuenta = "CA54T2CC533MRCLBWGRGSSGEZIRVPUJBB3BJ75TZZBCI2KULOHHJZXJK";
  const datos = clavesDeDatos(cuenta);

  it("la instancia primero y después los datos guardados, sin repetidas y a lo sumo cuatro", () => {
    expect(clavesDeLaCuenta({ cuenta, claves: JSON.stringify([...datos, datos[0]]), sobre: null })).toEqual([claveDeInstancia(cuenta), ...datos]);
    expect(clavesDeLaCuenta({ cuenta, claves: JSON.stringify([claveDeInstancia(cuenta), ...datos, ...clavesDeDatos(cuenta, "otra")]), sobre: null })).toHaveLength(4);
  });

  it("nunca una clave de otra cuenta, temporal o que no es un dato: la renta paga solo lo propio", () => {
    const ajena = clavesDeDatos("CBPUUKHBI6UZAUC5BNK7BEEJCS54NBPUSIFVC6HTCKPHYZOSOVPFJXVO")[0] as string;
    const temporal = xdr.LedgerKey.contractData(
      new xdr.LedgerKeyContractData({ contract: xdr.LedgerKey.fromXdr(datos[0] as string, "base64").contractData.contract, key: xdr.ScVal.scvU32(9), durability: xdr.ContractDataDurability.temporary }),
    ).toXdr("base64");
    const codigo = xdr.LedgerKey.contractCode(new xdr.LedgerKeyContractCode({ hash: new Uint8Array(32) as never })).toXdr("base64");
    expect(clavesDeLaCuenta({ cuenta, claves: JSON.stringify([ajena, temporal, codigo, "no-es-xdr", 7, datos[1]]), sobre: null })).toEqual([claveDeInstancia(cuenta), datos[1]]);
    expect(clavesDeLaCuenta({ cuenta, claves: "{roto", sobre: null })).toEqual([claveDeInstancia(cuenta)]);
  });

  it("sin claves guardadas, las saca de la huella de escritura del sobre de su creación", () => {
    const fuente = Keypair.random();
    const interna = new TransactionBuilder(new Account(fuente.publicKey(), "1"), { fee: "100", networkPassphrase: FILA.passphrase })
      .addOperation(Operation.extendFootprintTtl({ extendTo: 1 }))
      .setSorobanData(new SorobanDataBuilder().setReadWrite([claveDeInstancia(cuenta), ...datos, ...clavesDeDatos("CBPUUKHBI6UZAUC5BNK7BEEJCS54NBPUSIFVC6HTCKPHYZOSOVPFJXVO")].map((k) => xdr.LedgerKey.fromXdr(k, "base64"))).build())
      .setTimeout(0)
      .build();
    const sobre = TransactionBuilder.buildFeeBumpTransaction(fuente, "1000", interna, FILA.passphrase).toXDR();
    expect(clavesDeLaCuenta({ cuenta, claves: null, sobre })).toEqual([claveDeInstancia(cuenta), ...datos]);
  });
});

describe("el tramo que reserva", () => {
  it("una cuenta marcada perdida mientras se simulaba no se paga: nada reservado, nada mandado", async () => {
    const m = await montarRenta();
    const a = m.cuentaDe(ANA, { vida: { hasta: m.red.ledger + LEDGERS_POR_DIA } });
    m.red.antesDeSimular = () => {
      m.sql.exec("UPDATE cuentas_llave SET estado = 'perdida' WHERE cuenta = ?", a.cuenta);
    };
    await m.vuelta();
    expect(m.red.simulaciones).toHaveLength(1);
    expect(m.red.enviados).toHaveLength(0);
    expect(m.usos()).toHaveLength(0);
    expect(m.cupos.gastoDeBolsa("renta", m.ahora())).toBe(0);
  });

  it("la pausa puesta mientras se simulaba tampoco deja pagar", async () => {
    const m = await montarRenta();
    m.cuentaDe(ANA, { vida: { hasta: m.red.ledger + LEDGERS_POR_DIA } });
    m.red.antesDeSimular = () => m.cupos.fijarAjuste("llave_pausa", "1", T);
    await m.vuelta();
    expect(m.red.enviados).toHaveLength(0);
    expect(m.usos()).toHaveLength(0);
  });
});

describe("el cerrojo de la renta y lo que queda en el aire", () => {
  it("con su cerrojo ocupado (otra renta suya en el aire) no se lee ni se manda nada, y se vuelve pronto", async () => {
    const m = await montarRenta();
    m.cuentaDe(ANA, { vida: { hasta: m.red.ledger + LEDGERS_POR_DIA } });
    m.ocupar(true);
    const r = await m.vuelta();
    expect(m.red.lecturas).toHaveLength(0);
    expect(m.red.enviados).toHaveLength(0);
    expect(r.proxima).toBe(m.ahora() + 20_000);
  });

  it("una renta mandada que no entra en la vuelta queda en el aire, ocupa su cerrojo y la cierra la vuelta siguiente", async () => {
    const m = await montarRenta();
    const a = m.cuentaDe(ANA, { vida: { hasta: m.red.ledger + LEDGERS_POR_DIA } });
    m.red.desenlace = "nada";
    await m.vuelta();
    expect(m.usos()[0]).toMatchObject({ estado: "enviado" });
    expect(m.fila(a.cuenta)).toMatchObject({ nota: "extendiendo" });
    expect(rentaEnElAire(m.sql, m.ahora())).toBe(true);
    expect(proximaRenta(m.sql, m.ahora())).toBe(m.ahora() + 20_000);
    // La red no la tiene y su hora de cierre todavía no pasó el vencimiento más el margen: se espera.
    m.red.cierreDeConsulta = Math.floor(m.ahora() / 1000) + 30;
    await m.vuelta();
    expect(m.usos()[0]).toMatchObject({ estado: "enviado" });
    // Pasado eso, y con todos los RPC diciendo que no la tienen, vuelve: no se pagó nada, y no es de la cuenta (sin falla, en una hora).
    m.correr(3 * 60_000);
    m.red.cierreDeConsulta = Math.floor(m.ahora() / 1000);
    await m.vuelta();
    expect(m.usos()[0]).toMatchObject({ estado: "devuelto" });
    expect(m.fila(a.cuenta)).toMatchObject({ nota: "reintento", fallas: 0, mirada: m.ahora() - DIA + HORA });
    expect(rentaEnElAire(m.sql, m.ahora())).toBe(false);
  });

  it("si un RPC no contestó, que nadie la tenga no prueba nada: sigue en el aire", async () => {
    const m = await montarRenta();
    m.cuentaDe(ANA, { vida: { hasta: m.red.ledger + LEDGERS_POR_DIA } });
    m.red.desenlace = "nada";
    await m.vuelta();
    m.correr(10 * 60_000);
    m.red.cierreDeConsulta = Math.floor(m.ahora() / 1000);
    m.red.consultaIncompleta = true;
    await m.vuelta();
    expect(m.usos()[0]).toMatchObject({ estado: "enviado" });
  });

  it("una que entró y falló se cobra: `fallo` con lo cobrado, y sus cuentas se vuelven a mirar en una hora", async () => {
    const m = await montarRenta();
    const a = m.cuentaDe(ANA, { vida: { hasta: m.red.ledger + LEDGERS_POR_DIA } });
    m.red.desenlace = "falla";
    const r = await m.vuelta();
    expect(m.usos()[0]).toMatchObject({ estado: "fallo", real: 12_345 });
    expect(m.fila(a.cuenta)).toMatchObject({ nota: "fallo" });
    expect(r.proxima).toBe(m.ahora() + REINTENTAR_MS);
    expect(m.cupos.gastoDeBolsa("renta", m.ahora())).toBe(12_345);
  });

  it("un rechazo limpio de la red que no es por lo que lleva (la comisión), con todos los RPC sin la transacción, vuelve sin pagar y sin falla", async () => {
    const m = await montarRenta();
    const a = m.cuentaDe(ANA, { vida: { hasta: m.red.ledger + LEDGERS_POR_DIA } });
    m.red.envio = { status: "ERROR", codigo: "txFeeBumpInnerFailed/txInsufficientFee" };
    await m.vuelta();
    expect(m.usos()[0]).toMatchObject({ estado: "devuelto" });
    // No es de la cuenta: en una hora tal cual.
    expect(m.fila(a.cuenta)).toMatchObject({ nota: "reintento", fallas: 0, mirada: m.ahora() - DIA + HORA });
    expect(rentaEnElAire(m.sql, m.ahora())).toBe(false);
  });

  it("un rechazo por lo que lleva (su huella o sus recursos) sí es de la cuenta: sola, suma su falla", async () => {
    const m = await montarRenta();
    const a = m.cuentaDe(ANA, { vida: { hasta: m.red.ledger + LEDGERS_POR_DIA } });
    m.red.envio = { status: "ERROR", codigo: "txSorobanInvalid" };
    await m.vuelta();
    expect(m.usos()[0]).toMatchObject({ estado: "devuelto" });
    expect(m.fila(a.cuenta)).toMatchObject({ nota: "fallo", fallas: 1 });
  });

  it("un corte al mandar deja la renta en el aire (pudo haber entrado) y nunca la manda dos veces", async () => {
    const m = await montarRenta();
    m.cuentaDe(ANA, { vida: { hasta: m.red.ledger + LEDGERS_POR_DIA } });
    m.red.envio = "corte";
    m.red.desenlace = "nada";
    await m.vuelta();
    expect(m.usos()[0]).toMatchObject({ estado: "reservado" });
    m.red.envio = { status: "PENDING" };
    m.correr(30_000);
    await m.vuelta();
    expect(m.red.enviados).toHaveLength(1);
  });

  it("una extensión cuenta en las 24 horas aunque la cuenta se haya vuelto a mirar y esté `viva`", async () => {
    const m = await montarRenta();
    const a = m.cuentaDe(ANA, { vida: { hasta: m.red.ledger + LEDGERS_POR_DIA } });
    await m.vuelta();
    expect(m.fila(a.cuenta)).toMatchObject({ nota: "extendida" });
    // Diecinueve horas después llega otra cuenta: la vuelta la mira y, por el adelanto de las sanas, mira también la de Ana, que queda
    // `viva`. Su extensión sigue en las 24 horas.
    m.correr(19 * HORA);
    m.cuentaDe(BETO, { vida: { hasta: m.red.ledger + 30 * LEDGERS_POR_DIA } });
    await m.vuelta();
    expect(m.fila(a.cuenta)).toMatchObject({ nota: "viva" });
    expect(resumenDeRenta(m.sql, m.cupos, m.ahora())).toMatchObject({ extendidas24h: 1, miradas24h: 2 });
    m.correr(6 * HORA);
    expect(resumenDeRenta(m.sql, m.cupos, m.ahora())).toMatchObject({ extendidas24h: 0 });
  });

  it("si la parte de los sellos de siempre ya cerró la fila de `uso`, la renta solo pone al día sus cuentas", async () => {
    const m = await montarRenta();
    const a = m.cuentaDe(ANA, { vida: { hasta: m.red.ledger + LEDGERS_POR_DIA } });
    m.red.desenlace = "nada";
    await m.vuelta();
    const hash = String(m.usos()[0]?.hash);
    m.cupos.cerrar(hash, "ok", 4_321);
    m.red.consultaSinRed = true;
    await m.vuelta();
    expect(m.fila(a.cuenta)).toMatchObject({ nota: "extendida" });
    expect(m.usos()[0]).toMatchObject({ estado: "ok", real: 4_321 });
  });

  it("con un evento en curso no va a la red, pero pone al día lo que la parte de los sellos ya cerró", async () => {
    const m = await montarRenta();
    const a = m.cuentaDe(ANA, { vida: { hasta: m.red.ledger + LEDGERS_POR_DIA } });
    m.red.desenlace = "nada";
    await m.vuelta();
    m.cupos.cerrar(String(m.usos()[0]?.hash), "ok", 4_321);
    // Que termine la espera de la vuelta anterior antes de contar lo que se pregunta a la red.
    await m.cerrojo.libre();
    const consultas = m.red.consultas;
    const lecturas = m.red.lecturas.length;
    await m.vuelta({ evento: () => true });
    expect(m.fila(a.cuenta)).toMatchObject({ nota: "extendida" });
    expect(m.red.consultas).toBe(consultas);
    expect(m.red.lecturas).toHaveLength(lecturas);
  });

  it("si la parte de los sellos de siempre la devolvió (nunca apareció), sus cuentas vuelven en una hora tal cual: sin falla", async () => {
    const m = await montarRenta();
    const a = m.cuentaDe(ANA, { vida: { hasta: m.red.ledger + LEDGERS_POR_DIA } });
    m.red.desenlace = "nada";
    await m.vuelta();
    const hash = String(m.usos()[0]?.hash);
    m.cupos.devolver(hash, m.ahora());
    m.red.consultaSinRed = true;
    const antes = m.ahora();
    await m.vuelta();
    expect(m.fila(a.cuenta)).toMatchObject({ nota: "reintento", fallas: 0, mirada: antes - DIA + HORA });
    expect(m.usos()[0]).toMatchObject({ estado: "devuelto" });
  });
});

describe("lo que la renta no puede pagar se ve", () => {
  it("sin la cuenta de la renta en la red (bien configurada pero sin crear) no lee ni controla: las cuentas quedan `sin-cuenta` y el estado lo dice", async () => {
    const m = await montarRenta();
    const a = m.cuentaDe(ANA, { vida: { hasta: m.red.ledger + 3 * LEDGERS_POR_DIA } });
    const b = m.cuentaDe(BETO, { vida: { archivadas: [0] } });
    m.red.sinCrear.add(RENTA.publicKey());
    const r = await m.vuelta();
    // Lo mira antes de leer las cuentas: ni lecturas, ni controles, ni envíos.
    expect(m.red.lecturas).toHaveLength(0);
    expect(m.red.simulacionesDeControl).toBe(0);
    expect(m.red.enviados).toHaveLength(0);
    for (const c of [a, b]) expect(m.fila(c.cuenta)).toMatchObject({ nota: "sin-cuenta", fallas: 0 });
    expect(r.proxima).toBe(m.ahora() + REINTENTAR_MS);
    expect(m.eventos).toContainEqual(["error-config", { faltaLlave: "renta-sin-cuenta-en-la-red" }]);
    // El estado: cuántas no se pudieron pagar, ninguna mirada que salió bien, y la renta apagada con su motivo.
    const estado = () => estadoDeLaLlave({ sql: m.sql, cupos: m.cupos, cfg: { gratisMes: false, gratisMesTope: 0 }, ahora: m.ahora(), rentaLista: true, rentaApagada: null, selladorasConfiguradas: 2 }).renta;
    expect(resumenDeRenta(m.sql, m.cupos, m.ahora())).toMatchObject({ sinCuentaEnLaRed: 2, miradas24h: 0, mantenidas: 2 });
    expect(estado()).toMatchObject({ apagada: "cuenta-inexistente", sinCuentaEnLaRed: 2 });
    // Con la cuenta creada, la vuelta de la hora siguiente paga, y la renta ya no está apagada.
    m.red.sinCrear.clear();
    m.correr(REINTENTAR_MS);
    await m.vuelta();
    expect(m.red.enviados).toHaveLength(2);
    expect(estado()).not.toHaveProperty("apagada");
    expect(estado()).toMatchObject({ sinCuentaEnLaRed: 0, miradas24h: 2 });
  });
});

describe("cuándo vuelve y el estado", () => {
  it("sin ninguna cuenta que mantener, nada; con una sin mirar, ya; mirada, al día", async () => {
    const m = await montarRenta();
    expect(proximaRenta(m.sql, T)).toBeNull();
    m.cuentaDe(ANA, { vida: { hasta: m.red.ledger + 30 * LEDGERS_POR_DIA } });
    expect(proximaRenta(m.sql, T)).toBe(T);
    await m.vuelta();
    expect(proximaRenta(m.sql, T)).toBe(T + DIA);
  });

  it("el resumen para el bloque `passkey`: lo gastado, la bolsa, y cuántas se mantienen, se extendieron, se restauraron o siguen archivadas", async () => {
    const m = await montarRenta();
    m.cuentaDe(ANA, { vida: { hasta: m.red.ledger + LEDGERS_POR_DIA } });
    m.cuentaDe(BETO, { vida: { archivadas: [0] } });
    const c = m.cuentaDe(CARLA, { vida: { archivadas: [0] } });
    m.red.costoRestaurar = TOPE_RESTAURAR_CUENTA; // la de Carla no entra en su tope (dos veces el costo de una clave)
    m.red.vidas.set(c.claves[1] as string, 0);
    await m.vuelta();
    const r = resumenDeRenta(m.sql, m.cupos, m.ahora());
    // Las miradas que salieron bien: Ana extendida y Beto restaurado. Carla pasa su tope: no queda al día, no cuenta.
    expect(r).toMatchObject({ bolsa: 2 * XLM, mantenidas: 3, miradas24h: 2, extendidas24h: 1, enElAire: 0 });
    // Las miradas de hace más de un día no cuentan.
    expect(resumenDeRenta(m.sql, m.cupos, m.ahora() + DIA + 1)).toMatchObject({ miradas24h: 0 });
    expect(Number(r.gasto24h)).toBeGreaterThan(0);
    // Beto se restauró; Carla pasa su tope: va aparte, y no cuenta entre las archivadas.
    expect(r).toMatchObject({ restauradas24h: 1, tope: 1, archivadas: 0 });
    expect(JSON.stringify(r)).not.toMatch(/C[A-Z2-7]{55}|v1:/);
  });
});
