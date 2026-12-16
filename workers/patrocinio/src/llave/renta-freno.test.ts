/**
 * La renta frente a la tercera y la cuarta vuelta de la revisión del paquete G, sin red: el adelanto de la tanda no le salta el
 * freno a una cuenta que falla, lo que falla en un lote sin que se sepa por qué cuenta parte el lote (y lo que no es de nadie no lo
 * parte), una creación de cuenta reciente es un evento, el tope es de cada cuenta y no del promedio del lote, un evento que empieza
 * a mitad de la vuelta la corta, y nada de una sola cuenta corta la vuelta de las demás.
 */
import { FeeBumpTransaction, TransactionBuilder, xdr, type Transaction } from "@stellar/stellar-sdk/base";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { estadoDeLaLlave } from "./estado-llave";
import { ESPERA_POR_EVENTO_MS, TOPE_EXTENDER_CUENTA, eventoEnCurso, resumenDeRenta } from "./renta";
import { ANA, BETO, CARLA, DIA, HORA, T, montarRenta } from "./renta-prueba";
import { redDelPortero } from "./redes";

const FILA = redDelPortero("testnet");
const MINUTO = 60_000;
const persona = (i: number) => `v1:${i.toString(16).padStart(64, "0")}`;
type Montaje = Awaited<ReturnType<typeof montarRenta>>;
/** Tres días de vida: corta (menos de siete) y viva todo lo que dura cada prueba. */
const corta = (m: Montaje) => ({ hasta: m.red.ledger + 3 * 17_280 });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: T });
});
afterEach(() => {
  vi.useRealTimers();
});

const internaDe = (sobre: string): Transaction => {
  const t = TransactionBuilder.fromXDR(sobre, FILA.passphrase);
  if (!(t instanceof FeeBumpTransaction)) throw new Error("no-envuelto");
  return t.innerTransaction as Transaction;
};
/** Las claves que toca una interna mandada. */
const tocadas = (sobre: string): string[] => {
  const env = internaDe(sobre).toEnvelope();
  if (env.type !== "envelopeTypeTx" || env.value.tx.ext.type !== "sorobanData") throw new Error("sin-datos");
  const h = env.value.tx.ext.value.resources.footprint;
  return [...h.readOnly, ...h.readWrite].map((k) => k.toXdr("base64"));
};

describe("el adelanto de la tanda no le salta el freno a una cuenta que falla", () => {
  it("una cuenta que siempre falla no se reintenta antes de su espera ni más de dos veces por día, aunque otras cuentas disparen vueltas", async () => {
    const m = await montarRenta();
    const mala = m.cuentaDe(ANA, { vida: corta(m) });
    for (const k of mala.claves) m.red.fallanCon.add(k);
    const intentos: number[] = [];
    const contar = () => m.red.enviados.filter((x) => tocadas(x).some((k) => mala.claves.includes(k))).length;
    // Dos días, cada media hora una cuenta nueva que toca ya: cada una dispara una vuelta, y en la tanda sobra lugar para la mala.
    for (let i = 0; i < 96; i++) {
      m.cuentaDe(persona(i), { vida: corta(m) });
      const antes = contar();
      await m.vuelta();
      if (contar() > antes) intentos.push(m.ahora() - T);
      m.correr(30 * MINUTO);
    }
    // La primera con la cuenta de la vuelta, a la hora sola (la segunda del día), y recién al día siguiente la tercera.
    expect(intentos).toEqual([0, HORA, DIA]);
    // Nunca más de dos en un día.
    for (const t of intentos) expect(intentos.filter((x) => x >= t && x < t + DIA).length).toBeLessThanOrEqual(2);
    // La bolsa pagó solo esas tres fallas (las demás cuentas entraron bien).
    const fallidas = m.usos().filter((u) => u.estado === "fallo");
    expect(fallidas).toHaveLength(3);
    expect(fallidas.reduce((t, u) => t + Number(u.real), 0)).toBe(3 * 12_345);
  });

  it("una cuenta con una lectura sin respuesta, sin bolsa o con error vuelve recién a su hora, aunque otra dispare la vuelta", async () => {
    const m = await montarRenta();
    const a = m.cuentaDe(ANA, { vida: corta(m) });
    m.red.controlSinRed = true;
    await m.vuelta();
    expect(m.fila(a.cuenta)).toMatchObject({ nota: "sin-respuesta" });
    m.red.controlSinRed = false;
    const controles = m.red.simulacionesDeControl;
    // A los diez minutos llega otra cuenta: su vuelta no se lleva a la que espera su hora.
    m.correr(10 * MINUTO);
    m.cuentaDe(BETO, { vida: corta(m) });
    await m.vuelta();
    expect(m.red.simulacionesDeControl).toBe(controles + 2);
    expect(m.fila(a.cuenta)).toMatchObject({ nota: "sin-respuesta" });
    // A la hora, sí.
    m.correr(50 * MINUTO);
    await m.vuelta();
    expect(m.fila(a.cuenta)).toMatchObject({ nota: "extendida" });
  });

  it("una cuenta sana sigue tomando el adelanto: las tandas se juntan como antes", async () => {
    const m = await montarRenta();
    const mucho = { hasta: m.red.ledger + 30 * 17_280 };
    const a = m.cuentaDe(ANA, { vida: mucho });
    await m.vuelta();
    m.correr(5 * HORA);
    const b = m.cuentaDe(BETO, { vida: mucho });
    await m.vuelta();
    // A las 24 horas toca la de Ana, y la de Beto (que toca a las 29) entra con ella por el adelanto: una sola lectura.
    m.correr(19 * HORA);
    const lecturas = m.red.lecturas.length;
    await m.vuelta();
    expect(m.red.lecturas).toHaveLength(lecturas + 1);
    expect(m.red.lecturas.at(-1)).toContain(a.claves[0]);
    expect(m.red.lecturas.at(-1)).toContain(b.claves[0]);
  });
});

describe("lo que falla en un lote sin que se sepa por qué cuenta parte el lote", () => {
  const conLote = async (prepararMala: (m: Montaje, claves: string[]) => void) => {
    const m = await montarRenta();
    const cuentas = [m.cuentaDe(ANA, { vida: corta(m) }), m.cuentaDe(BETO, { vida: corta(m) }), m.cuentaDe(CARLA, { vida: corta(m) }), m.cuentaDe(persona(9), { vida: corta(m) })];
    const mala = cuentas[0] as (typeof cuentas)[number];
    prepararMala(m, mala.claves);
    // Cuatro vueltas seguidas: el lote de cuatro se parte en dos, el de la mala otra vez, y la mala queda sola.
    for (let i = 0; i < 4; i++) await m.vuelta();
    return { m, cuentas, mala };
  };

  for (const [nombre, preparar] of [
    ["la lista blanca", (m: Montaje, claves: string[]) => claves.forEach((k) => m.red.huellaAjenaCon.add(k))],
    ["una simulación que no se lee", (m: Montaje, claves: string[]) => claves.forEach((k) => m.red.datosRotosCon.add(k))],
    ["un rechazo de la red", (m: Montaje, claves: string[]) => claves.forEach((k) => m.red.rechazaCon.add(k))],
    ["algo que lanza al mandar", (m: Montaje, claves: string[]) => claves.forEach((k) => m.red.simulacionExplotaCon.add(k))],
    [
      "un sobre que no es el de la interna firmada",
      (m: Montaje, claves: string[]) => {
        // El sobre de la patrocinadora envuelve otra interna (con otra comisión) cuando el lote lleva una clave de la mala.
        const envolver = m.deps.envolver as (x: string) => Promise<string>;
        m.deps.envolver = async (x: string) => {
          const sobre = await envolver(x);
          const lleva = tocadas(sobre).some((k) => claves.includes(k));
          if (!lleva) return sobre;
          const env = xdr.TransactionEnvelope.fromXdr(sobre, "base64");
          if (env.type !== "envelopeTypeTxFeeBump") return sobre;
          const interna = env.value.tx.innerTx.value.tx;
          interna.fee = interna.fee + 1;
          return env.toXdr("base64");
        };
      },
    ],
  ] as const) {
    it(`${nombre}: las inocentes se extienden sin ninguna falla y solo la mala, sola, suma la suya`, async () => {
      const { m, cuentas, mala } = await conLote(preparar);
      for (const c of cuentas.filter((x) => x !== mala)) expect(m.fila(c.cuenta), c.cuenta).toMatchObject({ nota: "extendida", fallas: 0 });
      expect(m.fila(mala.cuenta)).toMatchObject({ fallas: 1 });
      expect(["fallo", "error"]).toContain(m.fila(mala.cuenta)?.nota);
      // Entraron dos transacciones (el par de inocentes y la inocente que quedó sola) y ninguna que llevara una clave de la mala.
      expect(m.usos().filter((u) => u.estado === "ok")).toHaveLength(2);
      const hashDe = (x: string) => Array.from(internaDe(x).hash(), (n) => n.toString(16).padStart(2, "0")).join("");
      const conLaMala = m.red.enviados.filter((x) => tocadas(x).some((k) => mala.claves.includes(k))).map(hashDe);
      for (const u of m.usos()) if (conLaMala.includes(String(u.hash))) expect(u.estado).not.toBe("ok");
    });
  }

  it("una que entró y falló (se pagó) también parte el lote, y cada cuenta suma su falla: una falla de la red entera no paga por cada mitad", async () => {
    const m = await montarRenta();
    const cuentas = Array.from({ length: 4 }, (_, i) => m.cuentaDe(persona(i), { vida: corta(m) }));
    m.red.desenlace = "falla";
    await m.vuelta();
    await m.vuelta();
    // Una sola transacción pagada: después, cada cuenta espera su hora.
    expect(m.red.enviados).toHaveLength(1);
    for (const c of cuentas) expect(m.fila(c.cuenta)).toMatchObject({ nota: "fallo", fallas: 1, lote: 2 });
  });
});

describe("una creación de cuenta es un evento", () => {
  it("una creación reciente o en el aire es un evento: la renta no toma el cerrojo y vuelve a probar después", async () => {
    const m = await montarRenta();
    m.cuentaDe(ANA, { vida: corta(m) });
    const evento = () => eventoEnCurso(m.sql, m.ahora());
    m.sql.exec("INSERT INTO uso (hash, cuenta, metodo, mes, creado, estado, estimado, real, vence) VALUES (?, ?, 'crear', '2026-12', ?, 'ok', 1000, 900, 0)", "c1".repeat(32), "G".padEnd(56, "A"), m.ahora() - 2 * MINUTO);
    expect(evento()).toBe(true);
    const r = await m.vuelta({ evento });
    expect(m.red.lecturas).toHaveLength(0);
    expect(r.proxima).toBe(m.ahora() + ESPERA_POR_EVENTO_MS);
    // Pasada la creación, sigue.
    m.correr(15 * MINUTO);
    expect(evento()).toBe(false);
    // Una cuenta que se está creando (en el aire) también es un evento.
    m.sql.exec("INSERT OR IGNORE INTO personas (persona, huella_correo, creada, ultimo, sesion_desde, bloqueada) VALUES (?, NULL, ?, ?, 0, 0)", BETO, T, T);
    m.sql.exec("INSERT INTO cuentas_llave (credencial, cuenta, persona, pub, rp_id, estado, gastada, creada, actualizada) VALUES ('cr', ?, ?, 'pb', 'localhost', 'creando', 0, ?, ?)", "C".padEnd(56, "B"), BETO, m.ahora() - MINUTO, m.ahora() - MINUTO);
    expect(evento()).toBe(true);
    m.sql.exec("UPDATE cuentas_llave SET estado = 'rechazada' WHERE persona = ?", BETO);
    await m.vuelta({ evento });
    expect(m.red.enviados).toHaveLength(1);
  });
});

describe("nada de una sola cuenta corta la vuelta de las demás", () => {
  it("una fila con una dirección rota suma su falla y las demás se extienden", async () => {
    const m = await montarRenta();
    const a = m.cuentaDe(ANA, { vida: corta(m) });
    const b = m.cuentaDe(BETO, { vida: corta(m) });
    m.sql.exec("UPDATE cuentas_llave SET cuenta = 'CROTA' WHERE cuenta = ?", a.cuenta);
    const r = await m.vuelta();
    expect(r.extendidas).toBe(1);
    expect(m.fila(b.cuenta)).toMatchObject({ nota: "extendida" });
    expect(m.fila("CROTA")).toMatchObject({ nota: "error", fallas: 1 });
    expect(m.eventos).toContainEqual(["error-interno", { donde: "renta-claves", error: expect.any(String) }]);
  });

  it("lo que lanza al mandar el lote de una cuenta no corta el resto de la vuelta: las restauraciones que siguen se hacen", async () => {
    const m = await montarRenta();
    const a = m.cuentaDe(ANA, { vida: corta(m) });
    const b = m.cuentaDe(BETO, { vida: { archivadas: [0] } });
    for (const k of a.claves) m.red.simulacionExplotaCon.add(k);
    const r = await m.vuelta();
    expect(r.restauradas).toBe(1);
    expect(m.fila(b.cuenta)).toMatchObject({ nota: "restaurada" });
    expect(m.fila(a.cuenta)).toMatchObject({ nota: "error", fallas: 1, mirada: T + HORA - DIA });
    expect(m.eventos).toContainEqual(["error-interno", { donde: "renta-envio", error: "TypeError" }]);
  });

  it("lo que lanza después de mandar deja la renta en el aire: no se manda otra en esa vuelta y la termina la alarma", async () => {
    const m = await montarRenta();
    for (let i = 0; i < 40; i++) m.cuentaDe(persona(i), { vida: corta(m) });
    m.red.envioExplota = true;
    m.red.desenlace = "nada";
    const r = await m.vuelta();
    expect(r.extendidas).toBe(0);
    // El primer lote llegó a la red y quedó en el aire: el segundo no se mandó.
    expect(m.red.enviados).toHaveLength(1);
    expect(m.usos()).toEqual([expect.objectContaining({ estado: "reservado" })]);
    expect(m.eventos).toContainEqual(["error-interno", { donde: "renta-envio", error: "TypeError" }]);
  });

  it("lo que lanza al terminar una renta en el aire no corta las demás ni la vuelta", async () => {
    const m = await montarRenta();
    const a = m.cuentaDe(ANA, { vida: corta(m) });
    m.red.desenlace = "nada";
    await m.vuelta();
    const hash = String(m.usos()[0]?.hash);
    m.red.consultaExplotaCon.add(hash);
    m.red.desenlace = "bien";
    // Otra cuenta que toca: la vuelta sigue aunque la consulta de la renta en el aire lance.
    m.correr(3 * MINUTO);
    const b = m.cuentaDe(BETO, { vida: corta(m) });
    await m.vuelta();
    expect(m.eventos).toContainEqual(["error-interno", { donde: "renta-terminar", error: "TypeError" }]);
    expect(m.fila(b.cuenta)).toMatchObject({ nota: "extendida" });
    expect(m.fila(a.cuenta)).toMatchObject({ nota: "extendiendo" });
  });
});

describe("lo que no es de nadie no parte el lote, y un lote que entra bien vuelve a su tamaño", () => {
  it("si la red pide reintentar, el lote vuelve en una hora tal cual: sin falla y sin partir", async () => {
    const m = await montarRenta();
    const cuentas = Array.from({ length: 4 }, (_, i) => m.cuentaDe(persona(i), { vida: corta(m) }));
    m.red.envio = { status: "TRY_AGAIN_LATER" };
    await m.vuelta();
    for (const c of cuentas) expect(m.fila(c.cuenta)).toMatchObject({ nota: "reintento", fallas: 0, lote: null, mirada: T + HORA - DIA });
    expect(m.usos()).toEqual([expect.objectContaining({ estado: "devuelto" })]);
    // A la hora, el mismo lote de cuatro.
    m.red.envio = { status: "PENDING" };
    m.correr(HORA);
    await m.vuelta();
    expect(m.red.enviados.map((x) => tocadas(x).length)).toEqual([16, 16]);
    for (const c of cuentas) expect(m.fila(c.cuenta)).toMatchObject({ nota: "extendida", fallas: 0 });
  });

  it("un lote partido que después entra bien vuelve a los lotes de siempre", async () => {
    const m = await montarRenta();
    const cuentas = Array.from({ length: 4 }, (_, i) => m.cuentaDe(persona(i), { vida: corta(m) }));
    m.red.limiteHuella = 8;
    await m.vuelta();
    expect(m.fila(cuentas[0]?.cuenta as string)).toMatchObject({ nota: "partida", lote: 2 });
    m.red.limiteHuella = null;
    await m.vuelta();
    for (const c of cuentas) expect(m.fila(c.cuenta)).toMatchObject({ nota: "extendida", lote: null, lote_hasta: null });
  });
});

describe("el tope es de cada cuenta, no del promedio del lote", () => {
  it("una cuenta cara entre baratas no se paga dentro del lote: el lote se parte hasta dejarla sola, y sola queda en tope", async () => {
    const m = await montarRenta();
    m.red.costoPorClave = 10_000;
    const baratas = Array.from({ length: 3 }, (_, i) => m.cuentaDe(persona(i), { vida: corta(m) }));
    const cara = m.cuentaDe(persona(9), { vida: corta(m) });
    // Sus datos son grandes (lo que mueve su renta) y la red le cobra caro: sola pasa su tope, pero el lote de cuatro no pasa el de
    // cuatro cuentas. Sin la parte de cada una, se pagaría dentro del lote.
    for (const k of cara.claves.slice(1)) {
      m.red.tamanios.set(k, 30_000);
      m.red.costos.set(k, 2_000_000);
    }
    expect(4 * 10_000 * 3 + 10_000 + 3 * 2_000_000).toBeLessThan(4 * TOPE_EXTENDER_CUENTA);
    for (let i = 0; i < 4; i++) await m.vuelta();
    for (const x of m.red.enviados) for (const k of cara.claves) expect(tocadas(x)).not.toContain(k);
    for (const c of baratas) expect(m.fila(c.cuenta)).toMatchObject({ nota: "extendida" });
    expect(m.fila(cara.cuenta)).toMatchObject({ nota: "tope" });
    expect(m.eventos).toContainEqual(["llave-renta", expect.objectContaining({ resultado: "recursos-altos", cara: 1 })]);
  });
});

describe("un evento que empieza mientras la renta lee o controla la frena antes de lo largo", () => {
  it("un evento que empieza después de mirar la cuenta de la renta: no lee las cuentas", async () => {
    const m = await montarRenta();
    m.cuentaDe(ANA, { vida: corta(m) });
    let llamadas = 0;
    // La primera mirada (al empezar) no lo ve; la de antes de leer, sí.
    const r = await m.vuelta({ evento: () => ++llamadas > 1 });
    expect(m.red.lecturas).toHaveLength(0);
    expect(m.red.enviados).toHaveLength(0);
    expect(r.proxima).toBe(m.ahora() + ESPERA_POR_EVENTO_MS);
    expect(m.eventos).toContainEqual(["llave-renta", { resultado: "cede-a-un-evento" }]);
  });

  it("un evento que empieza durante los controles en vivo: los que faltan no se hacen, ni se manda nada", async () => {
    const m = await montarRenta();
    const cuentas = Array.from({ length: 6 }, (_, i) => m.cuentaDe(persona(i), { vida: corta(m) }));
    // El evento empieza con el primer control: los cuatro que ya empezaron terminan, los otros dos quedan para después.
    const r = await m.vuelta({ evento: () => m.red.simulacionesDeControl > 0 });
    // Una lectura con las claves de las seis y, aparte, la de la instancia que hace cada uno de los cuatro controles.
    const [tanda, ...deLosControles] = m.red.lecturas;
    expect(tanda).toHaveLength(6 * (cuentas[0]?.claves.length as number));
    expect(deLosControles).toHaveLength(4);
    for (const l of deLosControles) expect(l).toHaveLength(1);
    expect(m.red.simulacionesDeControl).toBe(4 * 2);
    // Lo controlado queda anotado y vale para la vuelta siguiente. Las otras dos siguen sin controlar.
    expect(cuentas.filter((c) => m.fila(c.cuenta)?.controlada != null)).toHaveLength(4);
    expect(m.red.enviados).toHaveLength(0);
    expect(r.proxima).toBe(m.ahora() + ESPERA_POR_EVENTO_MS);
  });
});

describe("un evento que empieza a mitad de la vuelta la corta", () => {
  it("con un sello que llega mientras la renta manda su primer lote, el segundo no se manda", async () => {
    const m = await montarRenta();
    for (let i = 0; i < 40; i++) m.cuentaDe(persona(i), { vida: corta(m) });
    let hayEvento = false;
    m.red.antesDeSimular = () => {
      hayEvento = true;
    };
    const r = await m.vuelta({ evento: () => hayEvento });
    expect(m.red.enviados).toHaveLength(1);
    expect(r.extendidas).toBe(25);
    expect(m.eventos).toContainEqual(["llave-renta", { resultado: "cede-a-un-evento" }]);
  });
});

describe("las cifras del estado", () => {
  it("archivadas, las que pasan su tope y las que no tienen nada que restaurar van aparte, y solo de las cuentas que se mantienen", async () => {
    const m = await montarRenta();
    // Ana: su instancia archivada, se restaura (una clave, dentro del tope). Beto: dos claves archivadas, pasa el tope de su
    // restauración. Carla: le falta una clave que no existe, no hay nada que restaurar.
    const a = m.cuentaDe(ANA, { vida: { archivadas: [0] } });
    const b = m.cuentaDe(BETO, { vida: { archivadas: [0, 1] } });
    const c = m.cuentaDe(CARLA, { vida: { hasta: m.red.ledger + 30 * 17_280 } });
    m.red.vidas.delete(c.claves[2] as string);
    m.red.costoRestaurar = 1_500_000;
    await m.vuelta();
    expect(m.fila(a.cuenta)).toMatchObject({ nota: "restaurada" });
    expect(m.fila(b.cuenta)).toMatchObject({ nota: "tope" });
    expect(m.fila(c.cuenta)).toMatchObject({ nota: "ausente" });
    expect(resumenDeRenta(m.sql, m.cupos, m.ahora())).toMatchObject({ archivadas: 0, tope: 1, ausentes: 1, restauradas24h: 1 });
    // Una cuenta que deja de mantenerse (sin sellar hace 100 días y sin sorteos) deja de contar, aunque siga su fila.
    m.sql.exec("UPDATE cuentas_llave SET ultimo_sello = ? WHERE cuenta = ?", T - 100 * DIA, b.cuenta);
    expect(resumenDeRenta(m.sql, m.cupos, m.ahora())).toMatchObject({ tope: 0, mantenidas: 2 });
  });

  it("si la renta no puede correr, el bloque passkey lo dice (sin su tabla, sin su resumen o con el motivo del objeto): nunca queda apagada en silencio", async () => {
    const m = await montarRenta();
    m.cuentaDe(ANA, { vida: { hasta: m.red.ledger + 30 * 17_280 } });
    const base = { sql: m.sql, cupos: m.cupos, cfg: { gratisMes: false, gratisMesTope: 0 }, ahora: m.ahora(), selladorasConfiguradas: 2 };
    expect(estadoDeLaLlave({ ...base, rentaLista: false, rentaApagada: null })).toMatchObject({ renta: { apagada: "tabla" }, archivado: null });
    for (const motivo of ["sin-cuenta", "sin-patrocinadora", "sin-firmante", "firmante-renta"])
      expect(estadoDeLaLlave({ ...base, rentaLista: true, rentaApagada: motivo })).toMatchObject({ renta: { apagada: motivo, mantenidas: 1 }, archivado: { cuentas: 0 } });
    // Un resumen que no se puede leer no deja la renta en null: dice `error`.
    const rota = {
      ...m.sql,
      exec: (consulta: string, ...enlaces: unknown[]) => {
        if (/renta_llave/.test(consulta)) throw new Error("SQLITE_FULL: database or disk is full");
        return m.sql.exec(consulta, ...enlaces);
      },
    };
    expect(estadoDeLaLlave({ ...base, sql: rota, rentaLista: true, rentaApagada: null }).renta).toEqual({ apagada: "error" });
    const bien = estadoDeLaLlave({ ...base, rentaLista: true, rentaApagada: null });
    expect(bien.renta).toMatchObject({ mantenidas: 1, sinBolsa: 0, sinCuentaEnLaRed: 0 });
    expect(bien.renta).not.toHaveProperty("apagada");
  });
});
