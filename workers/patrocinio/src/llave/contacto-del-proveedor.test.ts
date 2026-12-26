import { describe, expect, it } from "vitest";
import type { CambioDeNovedades, RenglonLeido } from "../../../../src/contrato-contacto";
import { Cupos } from "../cupos";
import { FICHAS_DE_CONTACTO_POR_MINUTO, TurnoDeFichas } from "../fichas-proveedor";
import type { FichaDelRegalo, Sesion } from "../pollar";
import { sqlDePrueba } from "../sqlite-prueba";
import { type DependenciasDelProveedor, RECHAZOS_POR_GRUPO_HORA, contactoDelProveedor } from "./contacto-del-proveedor";
import { type AltaNueva, RECIEN_LLEGA_MS, borrarContacto, guardarContacto, listarContactos, novedadesDe } from "./contactos";
import { ESPERA_MAXIMA_MS, completarPendiente, cuantosPendientes, vueltaDeContactos } from "./contactos-pendientes";
import { PASO_CONCILIADOR_MS, REINTENTO_PENDIENTE_MS } from "./conciliacion";
import { MARCAR_CORREO } from "./correo-probado";
import { FrenoPorHora } from "./freno-por-hora";
import { Personas, huellaDeCorreo } from "./personas";
import { crearTablasDeLlave } from "./tablas-llave";

/** Quien entra con el código del proveedor de cuentas: queda guardada con el correo que él comprobó, y con nada que diga el navegador. */

const SECRETO = "c".repeat(32), T = Date.UTC(2026, 11, 25, 12, 0, 0);
const DE_ANA = "ana@example.org", ANA = `v1:${"a".repeat(64)}`;
const LEIDO: RenglonLeido = { version: "1", idioma: "es", aparato: "celular", novedades: false };
const NADA = { guardado: false, novedades: false };

function montar(o: { red?: "mainnet" | "testnet"; topes?: ConstructorParameters<typeof TurnoDeFichas>[1] } = {}) {
  const sql = sqlDePrueba(), tablas = crearTablasDeLlave(sql), altas: AltaNueva[] = [], eventos: unknown[] = [];
  const x = { ahora: T, verificadas: 0, fichas: 0, alarmas: 0, sesion: null as Sesion | null, ficha: { ok: true, correo: DE_ANA, probado: true } as FichaDelRegalo };
  const d: DependenciasDelProveedor = {
    sql,
    tablas,
    cfg: { red: o.red ?? "mainnet", llave: { activa: true, anfitriones: ["pm.tinkazo.app"] } } as never,
    reloj: () => x.ahora,
    secreto: SECRETO,
    rechazos: new FrenoPorHora(),
    conciliaRegalos: true,
    alQuedarEsperando: async () => void x.alarmas++,
    registrar: (e, y) => void eventos.push([e, y]),
    alEntrarAlguienNuevo: (a) => void altas.push(a),
    proveedor: {
      verificar: async (t) => (x.verificadas++, x.sesion ?? { ok: true, usuario: t, vence: T * 2, cuenta: null, via: "otra" }),
      ficha: async () => (x.fichas++, x.ficha),
      turno: new TurnoDeFichas(() => x.ahora, o.topes),
    },
  };
  /** Sin `hace`, lo acaba de leer. */
  const pedir = async (que: { leido?: RenglonLeido; hace?: number; cambio?: CambioDeNovedades }, pollar = "usuario-1") => {
    const pide = que.leido ? { leido: que.leido, hace: que.hace ?? 0 } : que.cambio ? { cambio: que.cambio } : {};
    return contactoDelProveedor({ pollar, pide, anfitrion: "pm.tinkazo.app", ip: "203.0.113.7" }, d);
  };
  /** Lo que hace la alarma del objeto. */
  const vuelta = async () => {
    const p = d.proveedor!;
    const v = await vueltaDeContactos({ sql, secreto: SECRETO, registrar: d.registrar, ficha: p.ficha, turno: p.turno, reloj: d.reloj, conciliaRegalos: true });
    if (v.alta) altas.push(v.alta);
    return v.vuelve;
  };
  const lista = async () => (await listarContactos({ sql, secreto: SECRETO }, {})).cuerpo.contactos as Array<Record<string, unknown>>;
  return { sql, d, x, altas, eventos, pedir, vuelta, lista };
}

describe("al entrar", () => {
  it("queda con el correo de su ficha y sin nombre, y le avisa al equipo una vez", async () => {
    const m = montar();
    expect(await m.pedir({ leido: { ...LEIDO, novedades: true } })).toEqual({ estado: 200, cuerpo: { guardado: true, novedades: true } });
    expect(await m.lista()).toMatchObject([{ nombre: null, correo: DE_ANA, aparato: "celular", novedades: { frase: "1" } }]);
    expect(m.altas).toEqual([{ nombre: null, correo: DE_ANA, aparato: "celular", van: 1 }]);
    m.x.ahora += 5_000;
    await m.pedir({ leido: { ...LEIDO, aparato: "compu" } });
    expect(await m.lista()).toMatchObject([{ aparato: "compu", ultimo: new Date(T + 5_000).toISOString(), novedades: { frase: "1" } }]);
    expect(m.altas).toHaveLength(1);
    // Su correo se lee una sola vez: la segunda entrada no gasta otra ficha.
    expect(m.x.fichas).toBe(1);
  });

  it("quien ya usaba Tinkazo con esa cuenta queda guardada, y no se avisa como alguien nuevo", async () => {
    const m = montar();
    m.sql.exec(MARCAR_CORREO, "usuario-1", 1, T - RECIEN_LLEGA_MS);
    await m.pedir({ leido: LEIDO });
    expect(await m.lista()).toHaveLength(1);
    expect(m.altas).toEqual([]);
  });

  it("quien ya tenía algo en Tinkazo de antes tampoco es alguien nuevo, aunque su correo se haya anotado recién", async () => {
    const m = montar();
    // Las tablas de los sorteos de siempre.
    void new Cupos(m.sql);
    m.sql.exec(MARCAR_CORREO, "usuario-1", 1, T);
    m.sql.exec("INSERT INTO altas (usuario, motivo, ref, estado, creada, actualizada) VALUES ('usuario-1', 'gratis', 'r', 'dada', ?, ?)", T - RECIEN_LLEGA_MS, T);
    await m.pedir({ leido: LEIDO });
    expect(await m.lista()).toHaveLength(1);
    expect(m.altas).toEqual([]);
    // Con lo suyo de recién, sí lo es.
    m.x.ficha = { ok: true, correo: "beto@example.org", probado: true };
    m.sql.exec("INSERT INTO altas (usuario, motivo, ref, estado, creada, actualizada) VALUES ('usuario-2', 'gratis', 'r2', 'dada', ?, ?)", T - 5_000, T);
    await m.pedir({ leido: LEIDO }, "usuario-2");
    expect(m.altas).toHaveLength(1);
  });

  it("la misma persona con el Google de Tinkazo es una sola, y conserva su sí", async () => {
    const m = montar();
    m.sql.exec("INSERT INTO uniones (usuario, persona, via, creado) VALUES ('usuario-1', ?, 'correo', ?)", ANA, T);
    await m.pedir({ leido: { ...LEIDO, novedades: true } });
    new Personas(m.sql, new Cupos(m.sql)).entrar({ persona: ANA, huella: await huellaDeCorreo(DE_ANA, SECRETO) }, T);
    expect(await guardarContacto({ sql: m.sql, secreto: SECRETO }, { persona: ANA, correo: DE_ANA, nombre: "Ana Flores", leido: LEIDO }, T + 1)).toBeNull();
    expect(await m.lista()).toMatchObject([{ nombre: "Ana Flores", novedades: { frase: "1" } }]);
    expect(novedadesDe(m.sql, ANA, T)).toEqual({ guardado: true, novedades: true });
    expect(await m.pedir({})).toEqual({ estado: 200, cuerpo: { guardado: true, novedades: true } });
  });

  it("si pidió que se borre no se vuelve a guardar ni se lee su ficha, salvo que marque la casilla", async () => {
    const m = montar();
    await m.pedir({ leido: LEIDO });
    await borrarContacto({ sql: m.sql, secreto: SECRETO }, { correo: DE_ANA }, T);
    expect(await m.pedir({ leido: LEIDO })).toEqual({ estado: 200, cuerpo: NADA });
    expect(m.x.fichas).toBe(1);
    expect(await m.pedir({ leido: { ...LEIDO, novedades: true } })).toEqual({ estado: 200, cuerpo: { guardado: true, novedades: true } });
    expect(await m.lista()).toHaveLength(1);
  });

  it("sin un correo que el proveedor haya comprobado no guarda nada, y nadie queda esperando", async () => {
    for (const ficha of [{ ok: false, falla: "definitiva" }, { ok: true, correo: DE_ANA, probado: false }] as const) {
      const m = montar();
      m.x.ficha = ficha;
      expect(await m.pedir({ leido: LEIDO })).toEqual({ estado: 200, cuerpo: NADA });
      expect(cuantosPendientes(m.sql)).toBe(0);
    }
  });

  it("en la red de prueba no pregunta ni guarda nada", async () => {
    const m = montar({ red: "testnet" });
    expect(await m.pedir({ leido: LEIDO })).toEqual({ estado: 200, cuerpo: NADA });
    expect([m.x.verificadas, m.x.fichas]).toEqual([0, 0]);
  });
});

describe("un envío que sale tarde, o por segunda vez", () => {
  const SI = { ...LEIDO, novedades: true }, APAGA = { cambio: { novedades: false, frase: "1" } } as const, MIN = 60_000;

  it("no vuelve a prender las novedades que se apagaron después, ni en la lista ni esperando su correo", async () => {
    for (const espera of [false, true]) {
      const m = montar();
      if (espera) m.x.ficha = { ok: false, falla: "limite" };
      await m.pedir({ leido: SI });
      m.x.ahora = T + MIN;
      await m.pedir(APAGA);
      m.x.ahora = T + 3 * MIN;
      expect(await m.pedir({ leido: SI, hace: 3 * MIN }), String(espera)).toEqual({ estado: 200, cuerpo: { guardado: true, novedades: false } });
      m.x.ficha = { ok: true, correo: DE_ANA, probado: true };
      m.x.ahora = T + 20 * MIN;
      await m.vuelta();
      expect(await m.lista(), String(espera)).toMatchObject([{ correo: DE_ANA, novedades: null }]);
      // Marcarla de nuevo al entrar, después de apagarla, sí es un sí.
      m.x.ahora = T + 30 * MIN;
      expect(await m.pedir({ leido: SI, hace: MIN }), String(espera)).toEqual({ estado: 200, cuerpo: { guardado: true, novedades: true } });
      expect((await m.lista())[0]?.novedades, String(espera)).toEqual({ desde: new Date(T + 29 * MIN).toISOString(), frase: "1" });
    }
  });

  it("no vuelve a guardar a quien después pidió que se borre, y no gasta otra ficha", async () => {
    const m = montar();
    await m.pedir({ leido: SI });
    m.x.ahora = T + MIN;
    await borrarContacto({ sql: m.sql, secreto: SECRETO }, { correo: DE_ANA }, m.x.ahora);
    m.x.ahora = T + 3 * MIN;
    expect(await m.pedir({ leido: SI, hace: 3 * MIN })).toEqual({ estado: 200, cuerpo: NADA });
    expect([await m.lista(), m.x.fichas, cuantosPendientes(m.sql)]).toEqual([[], 1, 0]);
  });

  it("si es lo primero que llega, queda con la hora en que lo leyó", async () => {
    const m = montar(), leyo = new Date(T - 3 * MIN).toISOString();
    await m.pedir({ leido: SI, hace: 3 * MIN });
    expect(await m.lista()).toMatchObject([{ guardado: leyo, ultimo: leyo, novedades: { desde: leyo } }]);
    // Y uno viejo no atrasa la última vez.
    await m.pedir({ leido: LEIDO });
    await m.pedir({ leido: SI, hace: 3 * MIN });
    expect((await m.lista())[0]?.ultimo).toBe(new Date(T).toISOString());
  });
});

describe("cuando no hay lugar para leer su correo", () => {
  const conRegalo = (m: ReturnType<typeof montar>, proximo: number) => m.sql.exec("INSERT INTO regalos_pendientes (id, ref, usuario, creado, proximo) VALUES (1, 'gratis:otra', 'otra', 1, ?) ON CONFLICT(id) DO UPDATE SET proximo = excluded.proximo", proximo);

  it("con mucha gente entrando junta quedan todas: la alarma las completa con la hora y el sí de cada una, y las altas siguen teniendo turno", async () => {
    const m = montar(), de = (u: string) => ({ ok: true, correo: `${u}@example.org`, probado: true }) as const;
    m.d.proveedor!.ficha = async (u) => (m.x.fichas++, de(u));
    for (let i = 0; i < 12; i++) expect(await m.pedir({ leido: { ...LEIDO, novedades: i === 11 } }, `usuario-${i}`)).toEqual({ estado: 200, cuerpo: { guardado: true, novedades: i === 11 } });
    expect(await m.lista()).toHaveLength(FICHAS_DE_CONTACTO_POR_MINUTO);
    expect([cuantosPendientes(m.sql), m.x.alarmas]).toEqual([12 - FICHAS_DE_CONTACTO_POR_MINUTO, 12]);
    // El correo de un canje sigue teniendo lugar.
    expect(m.d.proveedor?.turno.hayLugar("fondo")).toBe(true);
    expect(m.d.proveedor?.turno.hayLugar("alta")).toBe(true);
    // La base no dice de quién es: solo el identificador de su cuenta.
    expect(JSON.stringify(m.sql.exec("SELECT * FROM contactos_pendientes").toArray())).not.toContain("example");
    let vuelve: number | null = T, vueltas = 0;
    while (vuelve !== null && vueltas++ < 40) {
      m.x.ahora = Math.max(vuelve, m.x.ahora);
      vuelve = await m.vuelta();
      if (vuelve !== null) expect(vuelve).toBeGreaterThanOrEqual(m.x.ahora + PASO_CONCILIADOR_MS);
    }
    const lista = await m.lista();
    expect(lista).toHaveLength(12);
    expect(lista.find((c) => c.correo === "usuario-11@example.org")).toMatchObject({ guardado: new Date(T).toISOString(), novedades: { desde: new Date(T).toISOString(), frase: "1" } });
    expect([cuantosPendientes(m.sql), m.x.fichas, m.altas.length]).toEqual([0, 12, 12]);
  });

  it("un regalo sin conciliar que ya toca va primero, y uno que todavía no toca no la frena", async () => {
    const m = montar();
    conRegalo(m, 0);
    expect(await m.pedir({ leido: LEIDO })).toEqual({ estado: 200, cuerpo: { guardado: true, novedades: false } });
    expect(await m.vuelta()).toBe(T + PASO_CONCILIADOR_MS);
    expect([m.x.fichas, await m.lista()]).toEqual([0, []]);
    conRegalo(m, T + 60_000);
    expect(await m.vuelta()).toBeNull();
    expect(await m.lista()).toMatchObject([{ correo: DE_ANA }]);
  });

  it("mientras espera cambia sus novedades, y vale lo último que dijo", async () => {
    const m = montar();
    m.x.ficha = { ok: false, falla: "limite" };
    await m.pedir({ leido: { ...LEIDO, novedades: true } });
    expect(await m.pedir({})).toEqual({ estado: 200, cuerpo: { guardado: true, novedades: true } });
    expect(await m.pedir({ cambio: { novedades: false, frase: "1" } })).toEqual({ estado: 200, cuerpo: { guardado: true, novedades: false } });
    m.x.ahora += REINTENTO_PENDIENTE_MS;
    m.x.ficha = { ok: true, correo: DE_ANA, probado: true };
    expect(await m.vuelta()).toBeNull();
    expect(await m.lista()).toMatchObject([{ correo: DE_ANA, novedades: null }]);
  });

  it("si las apaga justo mientras se guarda, no vale el sí que se había leído: sigue esperando y queda como dijo", async () => {
    const m = montar(), ficha = { ok: true, correo: DE_ANA, probado: true } as const;
    m.x.ficha = { ok: false, falla: "limite" };
    await m.pedir({ leido: { ...LEIDO, novedades: true } });
    // El secreto se pide después de leer lo que esperaba y antes de escribir: ahí llega el cambio.
    const enElMedio = {
      sql: m.sql,
      get secreto() {
        novedadesDe(m.sql, "usuario-1", T, { novedades: false, frase: "1" }, "usuario");
        return SECRETO;
      },
    };
    expect(await completarPendiente(enElMedio, "usuario-1", ficha, T)).toBeNull();
    expect([await m.lista(), cuantosPendientes(m.sql)]).toEqual([[], 1]);
    await completarPendiente({ sql: m.sql, secreto: SECRETO }, "usuario-1", ficha, T);
    expect(await m.lista()).toMatchObject([{ correo: DE_ANA, novedades: null }]);
    expect(cuantosPendientes(m.sql)).toBe(0);
  });

  it("si pidió que se borre mientras esperaba, el sí de antes no alcanza para guardarla", async () => {
    const m = montar();
    conRegalo(m, 0);
    await m.pedir({ leido: { ...LEIDO, novedades: true } });
    await borrarContacto({ sql: m.sql, secreto: SECRETO }, { correo: DE_ANA }, T + 1);
    m.sql.exec("DELETE FROM regalos_pendientes");
    m.x.ahora = T + 2;
    expect(await m.vuelta()).toBeNull();
    expect([await m.lista(), cuantosPendientes(m.sql)]).toEqual([[], 0]);
    // Ya se sabe cuál es su cuenta: tampoco se guarda si después cambia de correo ahí, y sí si lo acepta de nuevo.
    m.x.ficha = { ok: true, correo: "ana.nueva@example.org", probado: true };
    expect(await m.pedir({ leido: LEIDO })).toEqual({ estado: 200, cuerpo: NADA });
    expect([await m.lista(), cuantosPendientes(m.sql)]).toEqual([[], 0]);
    await m.pedir({ leido: { ...LEIDO, novedades: true } });
    expect(await m.lista()).toMatchObject([{ correo: "ana.nueva@example.org" }]);
  });

  it("si el proveedor no da su ficha, se vuelve a pedir cada vez más tarde, y al mes se deja", async () => {
    const m = montar();
    m.x.ficha = { ok: false, falla: "pasajera" };
    expect(await m.pedir({ leido: LEIDO })).toEqual({ estado: 200, cuerpo: { guardado: true, novedades: false } });
    expect(await m.vuelta()).toBe(T + REINTENTO_PENDIENTE_MS);
    expect(m.x.fichas).toBe(1);
    m.x.ahora = T + REINTENTO_PENDIENTE_MS;
    expect(await m.vuelta()).toBe(m.x.ahora + 2 * REINTENTO_PENDIENTE_MS);
    m.x.ahora = T + ESPERA_MAXIMA_MS + 1;
    expect(await m.vuelta()).toBeNull();
    expect(m.eventos).toContainEqual(["contacto-sin-ficha", { intentos: 2 }]);
  });
});

describe("quién es", () => {
  it("una sesión que no vale no toca nada, y demasiadas de la misma conexión ya no llegan al proveedor", async () => {
    const m = montar();
    await m.pedir({ leido: LEIDO });
    m.x.sesion = { ok: false, motivo: "sesion" };
    for (let i = 0; i < RECHAZOS_POR_GRUPO_HORA; i++) expect((await m.pedir({ cambio: { novedades: true, frase: "1" } })).estado).toBe(401);
    const antes = m.x.verificadas;
    expect((await m.pedir({})).estado).toBe(429);
    expect(m.x.verificadas).toBe(antes);
    expect(await m.lista()).toMatchObject([{ novedades: null }]);
  });

  it("con el proveedor caído, o sin él, lo dice y no guarda", async () => {
    const m = montar();
    m.x.sesion = { ok: false, motivo: "pollar" };
    expect(await m.pedir({ leido: LEIDO })).toEqual({ estado: 502, cuerpo: { motivo: "pollar" } });
    expect((await contactoDelProveedor({ pollar: "x", pide: {}, anfitrion: "pm.tinkazo.app", ip: "203.0.113.7" }, { ...m.d, proveedor: null })).estado).toBe(503);
    m.x.sesion = { ok: true, usuario: ANA, vence: T * 2, cuenta: null, via: null };
    expect((await m.pedir({ leido: LEIDO })).estado).toBe(502);
    expect(await m.lista()).toEqual([]);
  });
});

describe("las novedades desde su cuenta", () => {
  it("se miran y se cambian con su sesión, y solo las suyas", async () => {
    const m = montar();
    await m.pedir({ leido: LEIDO });
    expect(await m.pedir({ cambio: { novedades: true, frase: "1" } })).toEqual({ estado: 200, cuerpo: { guardado: true, novedades: true } });
    expect(await m.pedir({ cambio: { novedades: false, frase: "1" } }, "usuario-2")).toEqual({ estado: 200, cuerpo: NADA });
    expect(await m.pedir({})).toEqual({ estado: 200, cuerpo: { guardado: true, novedades: true } });
    expect(JSON.stringify(m.eventos)).not.toMatch(/ana@|usuario-/u);
  });
});
