import { Keypair } from "@stellar/stellar-sdk/base";
import { describe, expect, it } from "vitest";
import { Cupos, type Limites } from "./cupos";
import { EVENTO_MS, SELLOS_POR_DIA } from "./eventos";
import { TOPES_LLAVE } from "./llave/topes-llave";
import { TABLAS_DE_UNIONES } from "./llave/uniones";
import { sqlDePrueba, sqlQueFallaEn } from "./sqlite-prueba";

/**
 * El evento entero que cuenta como un solo sorteo oficial (`eventos.ts`), sobre los cupos y sin red: qué entra, qué abre otro, qué
 * vuelve cuando un sello se devuelve, qué se aparta en la bolsa y qué pasa al prender y apagar la regla con gente en el medio.
 */

const H = 3_600_000;
const MIN = 60_000;
/** Un sábado a las 19:00 de Bolivia. */
const T0 = Date.UTC(2026, 10, 28, 23, 0, 0);
const HOY: Limites = { maxSellos: 100, maxSorteos: 100, topeGeneral: 1_000_000_000, reservaSorteo: 1_000_000, porSorteos: true };
const CON: Limites = { ...HOY, maxSellos: 60, evento: { porDia: SELLOS_POR_DIA } };
const ANA = `v1:${"a".repeat(64)}`;
const COSTO = 2_000_000;

let n = 0;
const hash = () => (++n).toString(16).padStart(64, "0");
const cuentaG = () => Keypair.random().publicKey();

function mesa() {
  const sql = sqlDePrueba();
  const c = new Cupos(sql);
  for (const [, q] of TABLAS_DE_UNIONES) sql.exec(q);
  const darALaPersona = (sorteos: number, persona = ANA, dias = 60) => c.otorgar({ usuario: persona, cuenta: null, origen: "gratis", ref: `r:${hash()}`, sorteos, dias, pagador: "portero" }, T0 - H);
  const darALaCuenta = (g: string, sorteos: number, origen: "admin" | "campana" = "admin", dias = 60) => c.otorgar({ usuario: `cuenta:${g}`, cuenta: g, origen, ref: `r:${hash()}`, sorteos, dias }, T0 - H);
  const conLlave = (ahora: number, x: { ganadores?: number; lim?: Limites; persona?: string; hash?: string; estimado?: number } = {}) =>
    c.reservar({ hash: x.hash ?? hash(), cuenta: "C".padEnd(56, "A"), metodo: "seal", estimado: x.estimado ?? COSTO, vence: Math.floor(ahora / 1000) + 60, ganadores: x.ganadores ?? 1, titular: x.persona ?? ANA }, ahora, x.lim ?? CON);
  const conCuenta = (g: string, ahora: number, x: { ganadores?: number; lim?: Limites; hash?: string; estimado?: number } = {}) =>
    c.reservar({ hash: x.hash ?? hash(), cuenta: g, metodo: "seal", estimado: x.estimado ?? COSTO, vence: Math.floor(ahora / 1000) + 60, ganadores: x.ganadores ?? 1 }, ahora, x.lim ?? CON);
  const dePersona = (ahora: number, persona = ANA) => c.quedanDeLaBolsa(persona, ahora).quedan;
  const deCuenta = (g: string, ahora: number) => c.quedanDeLaCuenta(g, ahora).quedan;
  const unir = (g: string, persona = ANA, ahora = T0) => sql.exec("INSERT INTO uniones (usuario, persona, cuenta, via, creado) VALUES (?, ?, ?, 'correo', ?)", `cuenta:${g}`, persona, g, ahora);
  const evento = (ahora: number, persona = ANA, lim: Limites = CON) => c.eventoDe({ cuenta: "", titular: persona }, ahora, lim);
  const filas = (tabla: string) => Number(sql.exec(`SELECT COUNT(*) AS n FROM ${tabla}`).toArray()[0]?.n);
  /** El sello entró a la red y el contrato lo rechazó por llegar tarde: se devuelve solo. */
  const entroTarde = (h: string, ahora: number) => {
    c.cerrar(h, "fallo", 5_000);
    return c.devolverSelloTardio(h, ahora, { ronda: 1, huellaLista: h, faltaban: 20, tope: 9 });
  };
  return { sql, c, darALaPersona, darALaCuenta, conLlave, conCuenta, dePersona, deCuenta, unir, evento, filas, entroTarde };
}

/** Las noches de verdad: siete noches con 13 sellos en total, dos de ellas con 3 y con 4 sellos seguidos en menos de diez minutos. */
const NOCHES = [3, 4, 2, 1, 1, 1, 1];

describe("las noches de verdad", () => {
  it("siete noches con 13 sellos gastaban 13, y contadas por evento gastan 7", () => {
    expect(NOCHES.reduce((a, b) => a + b, 0)).toBe(13);
    for (const [lim, gastan] of [
      [HOY, 13],
      [CON, 7],
    ] as const) {
      const m = mesa();
      m.darALaPersona(20);
      NOCHES.forEach((sellos, noche) => {
        for (let i = 0; i < sellos; i++) expect(m.conLlave(T0 + noche * 24 * H + i * 3 * MIN, { lim }).ok).toBe(true);
      });
      expect(20 - m.dePersona(T0 + 7 * 24 * H)).toBe(gastan);
    }
  });

  it("la noche de seis sellos gasta uno de los cinco, y no los cinco y uno más", () => {
    const m = mesa();
    m.darALaPersona(5);
    for (let i = 0; i < 6; i++) expect(m.conLlave(T0 + i * 12 * MIN).ok).toBe(true);
    expect(m.dePersona(T0 + 2 * H)).toBe(4);
    const antes = mesa();
    antes.darALaPersona(5);
    const res = Array.from({ length: 6 }, (_, i) => antes.conLlave(T0 + i * 12 * MIN, { lim: HOY }));
    expect(res.map((r) => r.ok)).toEqual([true, true, true, true, true, false]);
  });

  it("una noche que cruza la medianoche y el fin de mes es una sola", () => {
    const m = mesa();
    const finDeMes = Date.UTC(2026, 11, 1, 3, 30, 0);
    m.c.otorgar({ usuario: ANA, cuenta: null, origen: "gratis", ref: "mes:2026-11:ana", sorteos: 1, dias: 30, vence: finDeMes + 30 * MIN, pagador: "portero" }, T0);
    expect(m.conLlave(finDeMes).ok).toBe(true);
    // Pasó la medianoche de Bolivia y cambió el mes: el derecho venció, y el evento ya está pagado.
    expect(m.dePersona(finDeMes + H)).toBe(0);
    expect(m.conLlave(finDeMes + H).ok).toBe(true);
    expect(m.conLlave(finDeMes + 3 * H).ok).toBe(true);
  });
});

describe("qué entra en un evento", () => {
  it("dura 12 horas desde el primer sello: un milisegundo antes entra, y en la hora 12 justa abre otro", () => {
    const m = mesa();
    m.darALaPersona(5);
    m.conLlave(T0);
    m.conLlave(T0 + EVENTO_MS - 1);
    expect(m.dePersona(T0 + EVENTO_MS)).toBe(4);
    expect(m.evento(T0 + EVENTO_MS - 1)?.abierto).toMatchObject({ faltaMs: 1, lleva: 2 });
    expect(m.evento(T0 + EVENTO_MS)?.abierto).toBeNull();
    m.conLlave(T0 + EVENTO_MS);
    expect(m.dePersona(T0 + EVENTO_MS)).toBe(3);
  });

  it("con la llave entran 8 tandas y la novena abre otro", () => {
    const m = mesa();
    m.darALaPersona(5);
    for (let i = 0; i < 8; i++) m.conLlave(T0 + i * MIN);
    expect(m.dePersona(T0 + H)).toBe(4);
    expect(m.evento(T0 + H)).toMatchObject({ abierto: { lleva: 8, quedan: 0 }, usa: [{ hasta: 50, usa: 1 }, { hasta: 300, usa: 2 }] });
    m.conLlave(T0 + H);
    expect(m.dePersona(T0 + H)).toBe(3);
  });

  it("por el proveedor entran 2 y la tercera abre otro", () => {
    const m = mesa();
    const g = cuentaG();
    m.darALaCuenta(g, 5);
    for (const [i, quedan] of [4, 4, 3, 3, 2].entries()) {
      m.conCuenta(g, T0 + i * MIN);
      expect(m.deCuenta(g, T0 + H), `tanda ${i + 1}`).toBe(quedan);
    }
  });

  it("una campaña con la inscripción paga entra con 8 por el proveedor, y gasta primero lo suyo aunque venza después", () => {
    const m = mesa();
    const g = cuentaG();
    m.darALaCuenta(g, 1, "admin", 2);
    expect(m.c.eventoDe({ cuenta: g, titular: null }, T0, CON)).toMatchObject({ tandas: 2 });
    expect(m.c.eventoDe({ cuenta: g, titular: null }, T0, CON)).not.toHaveProperty("deCampana");
    m.darALaCuenta(g, 3, "campana", 10);
    // El sello no dice de qué campaña es: el primero que abre, sea cual sea, estrena las 8. Se avisa antes del toque.
    expect(m.c.eventoDe({ cuenta: g, titular: null }, T0, CON)).toMatchObject({ tandas: 8, deCampana: true });
    for (let i = 0; i < 8; i++) expect(m.conCuenta(g, T0 + i * MIN).ok).toBe(true);
    expect(m.sql.exec("SELECT origen, usados FROM derechos ORDER BY id").toArray()).toEqual([
      { origen: "admin", usados: 0 },
      { origen: "campana", usados: 1 },
    ]);
    m.conCuenta(g, T0 + H);
    expect(m.deCuenta(g, T0 + H)).toBe(2);
  });

  it("con la llave también avisa antes del toque que el próximo estrena lo de una campaña, y solo si es verdad", () => {
    const m = mesa();
    const g = cuentaG();
    m.unir(g);
    m.darALaPersona(1, ANA, 5);
    m.darALaCuenta(g, 3, "campana", 10);
    m.darALaPersona(5);
    const origenes = () => m.sql.exec("SELECT origen, usados FROM derechos ORDER BY id").toArray();
    // La llave gasta lo que vence primero: el regalo de 5 días. La campaña sigue entera, y no se avisa nada.
    expect(m.evento(T0)).toMatchObject({ tandas: 8 });
    expect(m.evento(T0)).not.toHaveProperty("deCampana");
    m.conLlave(T0);
    expect(origenes()[1]).toEqual({ origen: "campana", usados: 0 });
    // El que sigue ya sale de la campaña: este es el que hay que saber antes de ensayar.
    const noche = (i: number) => T0 + i * 24 * H;
    expect(m.evento(noche(1))).toMatchObject({ tandas: 8, deCampana: true });
    m.conLlave(noche(1));
    expect(origenes()[1]).toEqual({ origen: "campana", usados: 1 });
    // Ya estrenada, no se vuelve a avisar, y por el proveedor entran 2: es lo que el aviso evitaba.
    expect(m.evento(noche(2))).toMatchObject({ tandas: 8 });
    expect(m.evento(noche(2))).not.toHaveProperty("deCampana");
    expect(m.c.eventoDe({ cuenta: g, titular: null }, noche(2), CON)).toMatchObject({ tandas: 2 });
  });

  it("agrandar un evento no gasta lo de una campaña si hay otro, aunque venza después, por los dos caminos", () => {
    for (const llave of [false, true]) {
      const m = mesa();
      const g = cuentaG();
      if (llave) m.unir(g);
      m.darALaCuenta(g, 3);
      const sellar = (ahora: number, ganadores: number) => (llave ? m.conLlave(ahora, { ganadores }) : m.conCuenta(g, ahora, { ganadores }));
      const evento = () => m.c.eventoDe({ cuenta: llave ? "" : g, titular: llave ? ANA : null }, T0 + 2 * MIN, CON);
      sellar(T0, 10);
      m.darALaCuenta(g, 3, "campana", 10);
      expect(evento()).not.toHaveProperty("deCampanaAlAgrandar");
      expect(sellar(T0 + MIN, 60).ok).toBe(true);
      expect(m.sql.exec("SELECT origen, usados FROM derechos ORDER BY id").toArray()).toEqual([
        { origen: "admin", usados: 2 },
        { origen: "campana", usados: 0 },
      ]);
      // La campaña sigue entera: el que abra el próximo la estrena, y se dice.
      expect(evento()).toMatchObject({ deCampana: true });
      expect(m.sql.exec("SELECT max_sin_llave AS n FROM eventos").toArray()).toEqual([{ n: 2 }]);
    }
  });

  it("si para agrandar solo queda lo de la campaña, se avisa antes y ese evento recibe las 8", () => {
    const m = mesa();
    const g = cuentaG();
    m.darALaCuenta(g, 1);
    m.conCuenta(g, T0, { ganadores: 10 });
    m.darALaCuenta(g, 3, "campana", 10);
    const evento = (ahora: number) => m.c.eventoDe({ cuenta: g, titular: null }, ahora, CON);
    const deCampana = () => Number(m.sql.exec("SELECT usados AS n FROM derechos WHERE origen = 'campana'").toArray()[0]?.n);
    const max = () => m.sql.exec("SELECT max_sin_llave AS n FROM eventos ORDER BY id").toArray().map((f) => Number(f.n));
    expect(evento(T0 + MIN)).toMatchObject({ deCampana: true, deCampanaAlAgrandar: true });
    // El que agranda no entró y se devuelve: la campaña vuelve entera, y el evento a sus 2.
    const tarde = hash();
    m.conCuenta(g, T0 + MIN, { ganadores: 60, hash: tarde });
    expect([deCampana(), max()]).toEqual([1, [8]]);
    m.entroTarde(tarde, T0 + 2 * MIN);
    expect([deCampana(), max()]).toEqual([0, [2]]);
    expect(evento(T0 + 3 * MIN)).toMatchObject({ deCampanaAlAgrandar: true });
    for (let i = 0; i < 7; i++) expect(m.conCuenta(g, T0 + (4 + i) * MIN, { ganadores: i ? 1 : 60 }).ok).toBe(true);
    expect([deCampana(), max(), m.deCuenta(g, T0 + H)]).toEqual([1, [8], 2]);
    expect(evento(T0 + H)).toMatchObject({ abierto: { lleva: 8, quedan: 0 } });
    expect(evento(T0 + H)).not.toHaveProperty("deCampanaAlAgrandar");
  });

  it("con más de 50 premios se avisa aparte: el segundo que gasta puede ser el de la campaña", () => {
    const m = mesa();
    const g = cuentaG();
    m.unir(g);
    m.darALaPersona(1, ANA, 5);
    m.darALaCuenta(g, 3, "campana", 10);
    const usados = () => Number(m.sql.exec("SELECT usados AS n FROM derechos WHERE origen = 'campana'").toArray()[0]?.n);
    expect(m.evento(T0)).toMatchObject({ deCampanaConDos: true });
    expect(m.evento(T0)).not.toHaveProperty("deCampana");
    m.conLlave(T0, { ganadores: 60 });
    expect(usados()).toBe(1);
    expect(m.evento(T0 + 24 * H)).not.toHaveProperty("deCampanaConDos");
    // Con dos que vencen antes, la campaña no se toca y no se avisa nada.
    const otra = mesa();
    otra.unir(g);
    otra.darALaPersona(2, ANA, 5);
    otra.darALaCuenta(g, 3, "campana", 10);
    expect(otra.evento(T0)).not.toHaveProperty("deCampanaConDos");
  });

  it("las 8 del proveedor son del primer evento de cada campaña: los otros dos siguen con 2, y así una campaña nunca paga 24 sellos", () => {
    const m = mesa();
    const g = cuentaG();
    m.darALaCuenta(g, 3, "campana", 10);
    const noche = (i: number) => T0 + i * 24 * H;
    const max = () => m.sql.exec("SELECT max_sin_llave AS n FROM eventos ORDER BY id").toArray().map((f) => Number(f.n));
    for (let i = 0; i < 8; i++) expect(m.conCuenta(g, noche(0) + i * MIN).ok).toBe(true);
    // Lo que se dice antes del toque es lo que después entra.
    expect(m.c.eventoDe({ cuenta: g, titular: null }, noche(1), CON)).toMatchObject({ tandas: 2 });
    expect(m.c.eventoDe({ cuenta: g, titular: null }, noche(1), CON)).not.toHaveProperty("deCampana");
    for (let i = 0; i < 2; i++) m.conCuenta(g, noche(1) + i * MIN);
    expect(m.deCuenta(g, noche(1) + H)).toBe(1);
    for (let i = 0; i < 2; i++) m.conCuenta(g, noche(2) + i * MIN);
    expect(m.conCuenta(g, noche(2) + H)).toMatchObject({ ok: false, motivo: "sin-sorteos" });
    expect(max()).toEqual([8, 2, 2]);
    // Otra campaña trae las suyas.
    m.darALaCuenta(g, 3, "campana", 10);
    m.conCuenta(g, noche(3));
    expect(max()).toEqual([8, 2, 2, 8]);
  });

  it("si el primer sello de la campaña no entró y se devuelve, el que sigue vuelve a abrir el de 8", () => {
    const m = mesa();
    const g = cuentaG();
    m.darALaCuenta(g, 3, "campana", 10);
    const tarde = hash();
    m.conCuenta(g, T0, { hash: tarde });
    m.entroTarde(tarde, T0 + MIN);
    expect(m.c.eventoDe({ cuenta: g, titular: null }, T0 + 2 * MIN, CON)).toMatchObject({ tandas: 8, abierto: null });
    m.conCuenta(g, T0 + 2 * MIN);
    expect(m.sql.exec("SELECT max_sin_llave AS n FROM eventos").toArray()).toEqual([{ n: 8 }]);
  });

  it("de 51 a 300 premios cuenta 2, y la tanda que lo pasa de 50 gasta uno más o abre otro, lo que salga menos", () => {
    const m = mesa();
    m.darALaPersona(10);
    m.conLlave(T0, { ganadores: 60 });
    expect(m.dePersona(T0)).toBe(8);
    // Hasta 300 entran en ese evento, que ya cuenta 2.
    m.conLlave(T0 + MIN, { ganadores: 200 });
    expect(m.dePersona(T0 + MIN)).toBe(8);
    expect(m.evento(T0 + 2 * MIN)?.usa).toEqual([
      { hasta: 40, usa: 0 },
      { hasta: 50, usa: 1 },
      { hasta: 300, usa: 2 },
    ]);
    const otra = mesa();
    otra.darALaPersona(10);
    otra.conLlave(T0, { ganadores: 10 });
    expect(otra.evento(T0)?.usa).toEqual([
      { hasta: 40, usa: 0 },
      { hasta: 290, usa: 1 },
      { hasta: 300, usa: 2 },
    ]);
    // 10 y 60 son un evento de 70 premios: cuenta 2, no 3.
    otra.conLlave(T0 + MIN, { ganadores: 60 });
    expect(otra.dePersona(T0 + MIN)).toBe(8);
    expect(otra.filas("eventos")).toBe(1);
  });

  it("en la misma noche entran todos los modos: un sorteo, unos turnos y un amigo secreto gastan uno mientras no pasen de 50 premios", () => {
    const m = mesa();
    m.darALaPersona(5);
    // El servicio no sabe el modo: en Turnos y en Amigo secreto sale cada persona de la lista, y cada una cuenta como un premio.
    const [sorteo, turnos, amigoSecreto] = [3, 20, 27];
    for (const [i, ganadores] of [sorteo, turnos, amigoSecreto].entries()) expect(m.conLlave(T0 + i * H, { ganadores }).ok).toBe(true);
    expect([m.dePersona(T0 + 3 * H), m.filas("eventos")]).toEqual([4, 1]);
    // Con la cuenta en 50 justos, lo que sigue abre otro. Unos turnos de más de 50 personas cuentan 2 desde el principio.
    expect(m.conLlave(T0 + 3 * H, { ganadores: 1 }).ok).toBe(true);
    expect([m.dePersona(T0 + 3 * H), m.filas("eventos")]).toEqual([3, 2]);
    const otra = mesa();
    otra.darALaPersona(5);
    otra.conLlave(T0, { ganadores: 51 });
    expect(otra.dePersona(T0)).toBe(3);
  });

  it("lo que dice que gasta cada tanda es lo que después gasta", () => {
    for (const previas of [[], [1], [45], [50], [10, 60], [1, 1, 1, 1, 1, 1, 1, 1], [200, 90]]) {
      for (const premios of [1, 5, 6, 41, 50, 51, 240, 300]) {
        const m = mesa();
        m.darALaPersona(20);
        previas.forEach((g, i) => m.conLlave(T0 + i * MIN, { ganadores: g }));
        const ahora = T0 + H;
        const antes = m.dePersona(ahora);
        const dice = m.evento(ahora)?.usa.find((f) => premios <= f.hasta)?.usa;
        expect(m.conLlave(ahora, { ganadores: premios }).ok).toBe(true);
        expect(antes - m.dePersona(ahora), `${previas.join("+")} y ${premios}`).toBe(dice);
      }
    }
  });

  it("dos sellos a la vez con un solo sorteo: entran los dos, y gastan uno", () => {
    const m = mesa();
    m.darALaPersona(1);
    expect([m.conLlave(T0), m.conLlave(T0)].map((r) => r.ok)).toEqual([true, true]);
    expect(m.dePersona(T0)).toBe(0);
    expect(m.filas("eventos")).toBe(1);
  });

  it("el mismo sello pedido dos veces es una sola tanda", () => {
    const m = mesa();
    m.darALaPersona(1);
    const h = hash();
    m.conLlave(T0, { hash: h });
    expect(m.conLlave(T0, { hash: h })).toMatchObject({ ok: true, yaContado: true });
    expect(m.evento(T0)?.abierto?.lleva).toBe(1);
  });

  it("el evento de una persona no le sirve a otra", () => {
    const m = mesa();
    const beto = `v1:${"b".repeat(64)}`;
    m.darALaPersona(1);
    m.conLlave(T0);
    expect(m.conLlave(T0, { persona: beto })).toEqual({ ok: false, motivo: "sin-sorteos", vencieron: 0 });
    expect(m.evento(T0, beto)?.abierto).toBeNull();
  });

  it("con la llave y sin sorteos, dos tandas de más pasan sin gastar, y la tercera no", () => {
    const m = mesa();
    m.darALaPersona(1);
    for (let i = 0; i < 8; i++) m.conLlave(T0 + i * MIN);
    expect(m.evento(T0 + H)?.cortesia).toBe(2);
    expect([1, 2, 3].map((i) => m.conLlave(T0 + H + i * MIN).ok)).toEqual([true, true, false]);
    expect(m.evento(T0 + 2 * H)).toMatchObject({ cortesia: 0, abierto: { lleva: 10 } });
    // Sin un evento abierto no hay cortesía, y por el proveedor tampoco.
    expect(m.conLlave(T0 + EVENTO_MS).ok).toBe(false);
    const g = cuentaG();
    m.darALaCuenta(g, 1);
    m.conCuenta(g, T0);
    m.conCuenta(g, T0);
    expect(m.conCuenta(g, T0).ok).toBe(false);
  });

  it("la cortesía es para un sello de hasta 50 premios y para quien no tiene ningún sorteo", () => {
    const m = mesa();
    m.darALaPersona(1);
    m.conLlave(T0, { ganadores: 50 });
    for (const ganadores of [51, 300]) expect(m.conLlave(T0 + MIN, { ganadores })).toMatchObject({ ok: false, motivo: "sin-sorteos" });
    expect(m.conLlave(T0 + MIN, { ganadores: 50 }).ok).toBe(true);
    // Con uno libre y un sello que pide dos, el libre no se guarda para después: no pasa.
    const otra = mesa();
    otra.darALaPersona(2);
    otra.conLlave(T0, { ganadores: 40 });
    for (let i = 0; i < 7; i++) otra.conLlave(T0 + i * MIN);
    expect(otra.dePersona(T0 + H)).toBe(1);
    expect(otra.conLlave(T0 + H, { ganadores: 60 })).toMatchObject({ ok: false, motivo: "sin-sorteos" });
    expect(otra.evento(T0 + H)?.cortesia).toBe(2);
  });

  it("un sorteo no mira los eventos ni gasta nada", () => {
    const m = mesa();
    m.darALaPersona(1);
    const h = hash();
    m.conLlave(T0, { hash: h });
    expect(m.c.reservar({ hash: hash(), cuenta: "C".padEnd(56, "A"), metodo: "draw", estimado: COSTO, vence: 1, titular: ANA, selloHash: h }, T0 + MIN, CON).ok).toBe(true);
    expect(m.evento(T0 + MIN)?.abierto?.lleva).toBe(1);
  });
});

describe("la cuenta unida a otra es la misma noche", () => {
  it("el evento que abrió la cuenta de antes sirve con la llave después de unirse, y al revés", () => {
    const m = mesa();
    const g = cuentaG();
    m.darALaCuenta(g, 1);
    m.conCuenta(g, T0);
    // Antes de unirse son dos personas para el portero.
    expect(m.conLlave(T0 + MIN)).toMatchObject({ ok: false, motivo: "sin-sorteos" });
    m.unir(g);
    expect(m.conLlave(T0 + 2 * MIN).ok).toBe(true);
    expect(m.conCuenta(g, T0 + 3 * MIN).ok).toBe(true);
    expect(m.evento(T0 + H)?.abierto?.lleva).toBe(3);
    // Por el proveedor ya entraron las dos. Con la llave siguen entrando.
    expect(m.c.eventoDe({ cuenta: g, titular: null }, T0 + H, CON)?.abierto?.quedan).toBe(0);
    expect(m.evento(T0 + H)?.abierto?.quedan).toBe(5);
  });

  it("dos eventos abiertos antes de unirse siguen valiendo los dos, hasta llenarse", () => {
    const m = mesa();
    const g = cuentaG();
    m.darALaCuenta(g, 1);
    m.darALaPersona(1);
    m.conCuenta(g, T0);
    m.conLlave(T0 + MIN);
    m.unir(g);
    for (let i = 0; i < 10; i++) expect(m.conLlave(T0 + 2 * MIN + i * MIN, { lim: { ...CON, evento: { porDia: 99 } } }).ok).toBe(true);
    expect(m.dePersona(T0 + H)).toBe(0);
    expect(m.filas("eventos")).toBe(2);
  });

  it("el tope del día suma los dos caminos", () => {
    const m = mesa();
    const g = cuentaG();
    m.darALaCuenta(g, 20);
    m.darALaPersona(20);
    m.unir(g);
    for (let i = 0; i < 6; i++) {
      expect(m.conCuenta(g, T0 + i * MIN).ok).toBe(true);
      expect(m.conLlave(T0 + i * MIN).ok).toBe(true);
    }
    const lleno = { ok: false, motivo: "cupo-cuenta", que: "sellos", liberaEn: T0 + 24 * H, max: 12 };
    expect(m.conCuenta(g, T0 + H)).toEqual(lleno);
    expect(m.conLlave(T0 + H)).toEqual(lleno);
    expect(m.evento(T0 + H)?.tope).toEqual({ quedan: 0, max: 12, faltaMs: 23 * H });
    // Pasadas las 24 horas del primero, vuelve.
    expect(m.conLlave(T0 + 24 * H).ok).toBe(true);
  });
});

describe("el tope del mes es de la persona", () => {
  it("suma la llave y la cuenta de antes unida: no son dos topes", () => {
    const m = mesa();
    const g = cuentaG();
    m.darALaCuenta(g, 20);
    m.darALaPersona(20);
    m.unir(g);
    const lim: Limites = { ...CON, maxSellos: 6, evento: { porDia: 99 } };
    const ahora = Date.UTC(2026, 10, 10, 23, 0, 0);
    for (let i = 0; i < 3; i++) {
      expect(m.conCuenta(g, ahora + i * MIN, { lim }).ok).toBe(true);
      expect(m.conLlave(ahora + i * MIN, { lim }).ok).toBe(true);
    }
    const lleno = { ok: false, motivo: "cupo-cuenta", que: "sellos", liberaEn: Date.UTC(2026, 11, 1), max: 6 };
    expect(m.conCuenta(g, ahora + H, { lim })).toEqual(lleno);
    expect(m.conLlave(ahora + H, { lim })).toEqual(lleno);
    expect([m.c.consultar(ANA, ahora + H, lim).quedan, m.c.consultar(g, ahora + H, lim).quedan]).toEqual([0, 0]);
    expect(m.evento(ahora + H, ANA, lim)?.tope).toMatchObject({ quedan: 0, max: 6 });
    // El mes que viene vuelve entero. Y sin la regla, cada camino tiene el suyo, como siempre.
    expect(m.c.consultar(ANA, Date.UTC(2026, 11, 2), lim).quedan).toBe(6);
    expect(m.c.consultar(ANA, ahora + H, { ...HOY, maxSellos: 6 }).quedan).toBe(3);
    // Una cuenta verificada tiene los suyos.
    expect(m.c.consultar(g, ahora + H, { ...lim, evento: { porDia: null } }).quedan).toBe(3);
  });
});

describe("lo que vuelve cuando un sello se devuelve", () => {
  it("el único sello del evento que entra tarde devuelve su sorteo, y el reintento abre el evento otra vez", () => {
    const m = mesa();
    m.darALaPersona(1);
    const h = hash();
    m.conLlave(T0, { hash: h });
    expect(m.entroTarde(h, T0 + MIN)).toEqual({ que: "devuelto", sorteos: 1 });
    expect(m.dePersona(T0 + MIN)).toBe(1);
    expect(m.filas("eventos")).toBe(0);
    expect(m.conLlave(T0 + 2 * MIN).ok).toBe(true);
    expect(m.dePersona(T0 + 2 * MIN)).toBe(0);
  });

  it("si el evento ya tiene otro sello, el que entró tarde suelta su lugar y el sorteo sigue pagando el evento", () => {
    const m = mesa();
    m.darALaPersona(1);
    const [uno, dos] = [hash(), hash()];
    m.conLlave(T0, { hash: uno });
    m.conLlave(T0 + MIN, { hash: dos });
    expect(m.entroTarde(uno, T0 + 2 * MIN)).toEqual({ que: "devuelto", sorteos: 0 });
    expect(m.dePersona(T0 + 2 * MIN)).toBe(0);
    expect(m.evento(T0 + 2 * MIN)?.abierto).toMatchObject({ lleva: 1, quedan: 7 });
    // Y si el otro también se devuelve, el sorteo vuelve una sola vez.
    m.c.devolver(dos, T0 + 3 * MIN);
    expect(m.dePersona(T0 + 3 * MIN)).toBe(1);
    expect(m.filas("eventos")).toBe(0);
    expect(m.filas("consumos")).toBe(0);
  });

  it("la tanda que lo pasó de 50 devuelve su uno de más, aunque lo haya gastado otra", () => {
    const m = mesa();
    m.darALaPersona(3);
    const [uno, dos, tres] = [hash(), hash(), hash()];
    m.conLlave(T0, { hash: uno, ganadores: 30 });
    m.conLlave(T0 + MIN, { hash: dos, ganadores: 20 });
    m.conLlave(T0 + 2 * MIN, { hash: tres, ganadores: 60 });
    expect(m.dePersona(T0 + H)).toBe(1);
    m.c.devolver(tres, T0 + H);
    expect(m.dePersona(T0 + H)).toBe(2);
    const otra = mesa();
    otra.darALaPersona(3);
    otra.conLlave(T0, { hash: uno, ganadores: 60 });
    otra.conLlave(T0 + MIN, { hash: dos, ganadores: 5 });
    expect(otra.dePersona(T0 + H)).toBe(1);
    otra.c.devolver(uno, T0 + H);
    expect(otra.dePersona(T0 + H)).toBe(2);
    expect(otra.evento(T0 + H)?.usa[0]).toEqual({ hasta: 45, usa: 0 });
  });

  it("devolver todo, en cualquier orden, deja la bolsa como estaba", () => {
    const tandas = [30, 5, 60, 1, 120, 40, 2];
    for (const orden of [[0, 1, 2, 3, 4, 5, 6], [6, 5, 4, 3, 2, 1, 0], [2, 0, 5, 1, 6, 4, 3], [4, 2, 0, 6, 1, 3, 5]]) {
      const m = mesa();
      m.darALaPersona(4);
      m.darALaPersona(9, ANA, 90);
      const hashes = tandas.map((ganadores, i) => {
        const h = hash();
        expect(m.conLlave(T0 + i * MIN, { hash: h, ganadores }).ok).toBe(true);
        return h;
      });
      for (const i of orden) {
        const antes = m.dePersona(T0 + H);
        m.c.devolver(hashes[i] as string, T0 + H);
        expect(m.dePersona(T0 + H)).toBeGreaterThanOrEqual(antes);
      }
      expect(m.dePersona(T0 + H)).toBe(13);
      for (const t of ["consumos", "eventos", "eventos_tandas"]) expect(m.filas(t), t).toBe(0);
    }
  });

  it("a mano también: una tanda que no gastó nada suelta su lugar", () => {
    const m = mesa();
    m.darALaPersona(1);
    m.conLlave(T0);
    const h = hash();
    m.conLlave(T0 + MIN, { hash: h });
    m.c.cerrar(h, "fallo", 5_000);
    m.c.anotarPorDevolver(h, "C".padEnd(56, "A"), T0 + MIN, "tope");
    expect(m.c.devolverSelloAMano(h, T0 + H, { ref: "aviso-1", ronda: 1, huellaLista: h })).toEqual({ que: "devuelto", sorteos: 0, aNuevo: 0, motivo: "tope" });
    expect(m.evento(T0 + H)?.abierto?.lleva).toBe(1);
  });

  it("a mano y sin nada que devolver, la misma lista pagada después y que llega tarde sí devuelve su sorteo", () => {
    const m = mesa();
    m.darALaPersona(3);
    m.conLlave(T0);
    const [gratis, pagada] = [hash(), hash()];
    const LISTA = "ab".repeat(32);
    m.conLlave(T0 + MIN, { hash: gratis });
    m.c.cerrar(gratis, "fallo", 5_000);
    m.c.anotarPorDevolver(gratis, "C".padEnd(56, "A"), T0 + MIN, "tope");
    expect(m.c.devolverSelloAMano(gratis, T0 + H, { ref: "aviso-1", ronda: 1, huellaLista: LISTA })).toMatchObject({ que: "devuelto", sorteos: 0 });
    // Otra noche, la misma lista abre su evento y paga.
    m.conLlave(T0 + 13 * H, { hash: pagada });
    expect(m.dePersona(T0 + 13 * H)).toBe(1);
    m.c.cerrar(pagada, "fallo", 5_000);
    expect(m.c.devolverSelloTardio(pagada, T0 + 14 * H, { ronda: 2, huellaLista: LISTA, faltaban: 20, tope: 9 })).toEqual({ que: "devuelto", sorteos: 1 });
    expect(m.dePersona(T0 + 14 * H)).toBe(2);
    // Y una sola vez por sorteo, como siempre.
    const otra = hash();
    m.conLlave(T0 + 15 * H, { hash: otra });
    m.c.cerrar(otra, "fallo", 5_000);
    expect(m.c.devolverSelloTardio(otra, T0 + 15 * H, { ronda: 3, huellaLista: LISTA, faltaban: 20, tope: 9 })).toEqual({ que: "mismo-sorteo" });
  });

  it("un sello que falló no ocupa tanda ni premios, y lo que gastó sigue pagando el evento", () => {
    const m = mesa();
    m.darALaPersona(5);
    const falla = (ahora: number, ganadores = 1) => {
      const h = hash();
      expect(m.conLlave(ahora, { hash: h, ganadores }).ok).toBe(true);
      m.c.cerrar(h, "fallo", 5_000);
      return h;
    };
    const primero = falla(T0, 50);
    expect(m.dePersona(T0 + MIN)).toBe(4);
    expect(m.evento(T0 + MIN)).toMatchObject({ abierto: { lleva: 0, quedan: 8 }, usa: [{ hasta: 50, usa: 0 }, { hasta: 300, usa: 1 }], tope: { quedan: 11 } });
    // El reintento de los mismos 50 premios entra sin gastar otro, y otra que falla tampoco le saca un lugar a la noche.
    m.conLlave(T0 + MIN, { ganadores: 43 });
    falla(T0 + 2 * MIN, 5);
    for (let i = 0; i < 7; i++) expect(m.conLlave(T0 + (3 + i) * MIN).ok).toBe(true);
    expect(m.dePersona(T0 + H)).toBe(4);
    expect(m.evento(T0 + H)?.abierto).toMatchObject({ lleva: 8, quedan: 0 });
    // Devolver el que pagó no regala nada: los que quedan siguen necesitando ese sorteo.
    expect(m.entroTarde(primero, T0 + H)).toEqual({ que: "devuelto", sorteos: 0 });
    expect(m.dePersona(T0 + H)).toBe(4);
  });

  it("por el proveedor también: el que falló no se lleva una de las dos tandas", () => {
    const m = mesa();
    const g = cuentaG();
    m.darALaCuenta(g, 5);
    const h = hash();
    m.conCuenta(g, T0, { hash: h });
    m.c.cerrar(h, "fallo", 5_000);
    m.conCuenta(g, T0 + MIN);
    m.conCuenta(g, T0 + 2 * MIN);
    expect(m.deCuenta(g, T0 + H)).toBe(4);
    m.conCuenta(g, T0 + 3 * MIN);
    expect(m.deCuenta(g, T0 + H)).toBe(3);
  });

  it("devolver y fallar en cualquier orden nunca deja más sorteos de los que había, ni pierde uno", () => {
    for (const [pagan, fallan] of [[[40, 40, 5], [1]], [[60, 5, 5], [0]], [[20, 20, 20], [0, 2]], [[1, 1, 1], [0, 1, 2]]] as const) {
      const m = mesa();
      m.darALaPersona(6);
      const hashes = pagan.map((ganadores, i) => {
        const h = hash();
        expect(m.conLlave(T0 + i * MIN, { hash: h, ganadores }).ok).toBe(true);
        if ((fallan as readonly number[]).includes(i)) m.c.cerrar(h, "fallo", 5_000);
        return h;
      });
      hashes.forEach((h, i) => ((fallan as readonly number[]).includes(i) ? m.entroTarde(h, T0 + H) : m.c.devolver(h, T0 + H)));
      expect(m.dePersona(T0 + H), JSON.stringify({ pagan, fallan })).toBe(6);
      for (const t of ["consumos", "eventos"]) expect(m.filas(t), t).toBe(0);
    }
  });

  it("el sello que devolvió lo que gastó no ocupa el tope del día, y el que no tenía nada que devolver sí", () => {
    const m = mesa();
    m.darALaPersona(5);
    const hashes = Array.from({ length: 12 }, () => hash());
    // El primero de 60 premios gasta 2, y los que siguen entran con él hasta llenarlo. Los demás abren otro.
    hashes.forEach((h, i) => m.conLlave(T0 + i * MIN, { hash: h, ganadores: i === 0 ? 60 : 1 }));
    expect(m.conLlave(T0 + H)).toMatchObject({ motivo: "cupo-cuenta", max: 12 });
    expect(m.entroTarde(hashes[3] as string, T0 + H)).toEqual({ que: "devuelto", sorteos: 0 });
    expect(m.conLlave(T0 + H)).toMatchObject({ motivo: "cupo-cuenta", max: 12 });
    expect(m.entroTarde(hashes[0] as string, T0 + H)).toEqual({ que: "devuelto", sorteos: 1 });
    expect(m.conLlave(T0 + H).ok).toBe(true);
  });

  it("la tanda que no gastó nada no usa la devolución del día: queda para el sello que sí pagó", () => {
    const m = mesa();
    m.darALaPersona(3);
    const tarde = (h: string, ahora: number) => {
      m.c.cerrar(h, "fallo", 5_000);
      return m.c.devolverSelloTardio(h, ahora, { ronda: 1, huellaLista: h, faltaban: 20, tope: 1, topePersonas: 1 });
    };
    const [abre, gratis, otraNoche] = [hash(), hash(), hash()];
    m.conLlave(T0, { hash: abre });
    m.conLlave(T0 + MIN, { hash: gratis });
    expect(tarde(gratis, T0 + H)).toEqual({ que: "devuelto", sorteos: 0 });
    expect(m.evento(T0 + H)?.abierto?.lleva).toBe(1);
    // Una sola vez, y con su respuesta para quien pregunta por ese intento.
    expect(tarde(gratis, T0 + H)).toEqual({ que: "repetido" });
    expect([m.c.devueltoEste(ANA, gratis), m.c.sinNadaQueDevolver(ANA, gratis)]).toEqual([false, true]);
    // El que pagó vuelve solo el mismo día, y ese sí llena el tope.
    m.conLlave(T0 + 13 * H, { hash: otraNoche });
    expect(m.dePersona(T0 + 13 * H)).toBe(1);
    expect(tarde(otraNoche, T0 + 14 * H)).toEqual({ que: "devuelto", sorteos: 1 });
    expect([m.c.devueltoEste(ANA, otraNoche), m.c.sinNadaQueDevolver(ANA, otraNoche)]).toEqual([true, false]);
    expect(m.dePersona(T0 + 14 * H)).toBe(2);
    const otro = hash();
    m.conLlave(T0 + 15 * H, { hash: otro });
    expect(tarde(otro, T0 + 15 * H)).toEqual({ que: "tope" });
    m.c.purgar(T0 + 40 * 24 * H);
    expect(m.filas("eventos_tandas")).toBe(0);
  });
});

describe("la bolsa del día", () => {
  /** Lo que ocupa una tanda: el sello y lo guardado para su sorteo. */
  const TANDA = COSTO + CON.reservaSorteo;
  const conBolsa = (tandas: number): Limites => ({ ...CON, topeGeneral: tandas * TANDA });
  const persona = (i: number) => `v1:${String(i).repeat(64)}`;

  it("el primer sello aparta lo de una tanda más, y quien todavía no abrió su evento no lo puede gastar", () => {
    const m = mesa();
    const lim = conBolsa(4);
    for (const i of [1, 2, 3]) m.darALaPersona(5, persona(i));
    for (const i of [1, 2]) expect(m.conLlave(T0 + i * MIN, { persona: persona(i), lim }).ok).toBe(true);
    expect(m.c.eventos.apartado(true, T0 + 3 * MIN)).toBe(2 * TANDA);
    // Gastado va la mitad, y lo que queda es de los dos que ya empezaron.
    expect(m.evento(T0 + 3 * MIN, persona(3), lim)?.lugar).toBe(false);
    expect(m.conLlave(T0 + 3 * MIN, { persona: persona(3), lim })).toEqual({ ok: false, motivo: "fondo" });
    for (const i of [1, 2]) expect(m.conLlave(T0 + (3 + i) * MIN, { persona: persona(i), lim }).ok).toBe(true);
    expect(m.conLlave(T0 + 9 * MIN, { persona: persona(1), lim })).toEqual({ ok: false, motivo: "fondo" });
  });

  it("a quien está en el medio de su evento lo frena solo lo gastado: nunca se queda sin seguir donde sin la regla seguía", () => {
    // Siempre las mismas cuentas: un azar escrito, sin `Math.random`.
    let semilla = 20_261_223;
    const azar = (hasta: number) => (semilla = (semilla * 48_271) % 2_147_483_647) % hasta;
    let siguieron = 0;
    let masQueAntes = 0;
    for (let vuelta = 0; vuelta < 40; vuelta++) {
      const [con, sin] = [mesa(), mesa()];
      const personas = 3 + azar(9);
      const tope = (4 + azar(14)) * TANDA;
      for (let i = 1; i <= personas; i++) for (const m of [con, sin]) m.darALaPersona(60, `v1:${i.toString(16).padStart(64, "0")}`);
      for (let k = 0; k < 40; k++) {
        const quien = `v1:${(1 + azar(personas)).toString(16).padStart(64, "0")}`;
        const ahora = T0 + k * MIN;
        const enElMedio = con.c.eventos.abiertos({ persona: quien, cuenta: null }, ahora).length > 0;
        const dijo = con.evento(ahora, quien, { ...CON, topeGeneral: tope })?.lugar;
        const deHoy = con.conLlave(ahora, { persona: quien, lim: { ...CON, topeGeneral: tope } });
        const deAntes = sin.conLlave(ahora, { persona: quien, lim: { ...HOY, topeGeneral: tope } });
        if (deHoy.ok || deHoy.motivo === "fondo") expect(dijo, `vuelta ${vuelta}, sello ${k}`).toBe(deHoy.ok);
        expect(con.c.gastoDeBolsa("sello", ahora)).toBeLessThanOrEqual(tope);
        if (!enElMedio || (!deHoy.ok && deHoy.motivo !== "fondo")) continue;
        if (deAntes.ok) expect(deHoy.ok, `vuelta ${vuelta}, sello ${k}`).toBe(true);
        else if (deHoy.ok) masQueAntes++;
        if (deHoy.ok) siguieron++;
      }
    }
    // De verdad pasó: muchos siguieron, y varios donde sin la regla la bolsa ya estaba vacía.
    expect(siguieron).toBeGreaterThan(200);
    expect(masQueAntes).toBeGreaterThan(20);
  });

  /** Lo que se reserva en la red principal por un sello de la llave: el sello y lo guardado para su sorteo, unos 0,244 XLM. */
  const DE_VERDAD = { estimado: 1_200_000, reservaSorteo: 1_236_000 };
  const { porDefecto, techo } = TOPES_LLAVE.llave_bolsa_sello;
  it.each([
    ["el tope de siempre, 8 XLM", porDefecto, { sin: 32, con: 16 }],
    ["el techo, 12 XLM", techo, { sin: 49, con: 25 }],
  ])("cuánta gente entra en un día con %s, y qué pasa con quien ya abrió", (_, topeGeneral, entran) => {
    const nuevas = (base: Limites) => {
      const m = mesa();
      const lim = { ...base, topeGeneral, reservaSorteo: DE_VERDAD.reservaSorteo };
      const quien = (i: number) => `v1:${i.toString(16).padStart(64, "0")}`;
      let n = 0;
      do m.darALaPersona(5, quien(++n));
      while (m.conLlave(T0 + n * MIN, { persona: quien(n), lim, estimado: DE_VERDAD.estimado }).ok);
      return { m, lim, quien, entraron: n - 1 };
    };
    expect(nuevas(HOY).entraron).toBe(entran.sin);
    const { m, lim, quien, entraron } = nuevas(CON);
    expect(entraron).toBe(entran.con);
    // La persona que no entró, con sus 5 eventos sin usar, lo sabía antes del toque. Las que ya abrieron siguen: cada una su segunda
    // tanda, y las que quieran una tercera mientras a la bolsa le quede plata.
    let ahora = T0 + 2 * H;
    expect(m.evento(ahora, quien(entraron + 1), lim)?.lugar).toBe(false);
    const sigue = (i: number) => m.conLlave((ahora += MIN), { persona: quien(i), lim, estimado: DE_VERDAD.estimado });
    const lugares = entran.sin - entraron;
    for (let i = 1; i <= Math.floor(lugares / 2); i++) for (const tanda of [2, 3]) expect(sigue(i).ok, `la ${tanda} de la persona ${i}`).toBe(true);
    if (lugares % 2) expect(sigue(entraron).ok).toBe(true);
    // Recién ahí se terminó, para todas igual y con la bolsa gastada: los mismos sellos que sin la regla, y nunca más que el tope.
    expect(sigue(1)).toEqual({ ok: false, motivo: "fondo" });
    expect(m.evento(ahora, quien(1), lim)?.lugar).toBe(false);
    const gastado = m.c.gastoDeBolsa("sello", ahora);
    expect(gastado).toBeLessThanOrEqual(topeGeneral);
    expect(gastado + DE_VERDAD.estimado + DE_VERDAD.reservaSorteo).toBeGreaterThan(topeGeneral);
  });

  it("un evento que ya llegó a sus premios o a sus tandas no aparta nada", () => {
    const m = mesa();
    m.darALaPersona(5);
    m.conLlave(T0, { ganadores: 49 });
    expect(m.c.eventos.apartado(true, T0)).toBe(TANDA);
    m.conLlave(T0 + MIN);
    expect(m.c.eventos.apartado(true, T0 + MIN)).toBe(0);
    // De 51 a 300 ya paga 2, y sigue recibiendo.
    const grande = mesa();
    grande.darALaPersona(5);
    grande.conLlave(T0, { ganadores: 60 });
    expect(grande.c.eventos.apartado(true, T0)).toBe(TANDA);
    grande.conLlave(T0 + MIN, { ganadores: 240 });
    expect(grande.c.eventos.apartado(true, T0 + MIN)).toBe(0);
  });

  it("una persona aparta una sola noche, aunque abra un evento por cada sorteo que tiene", () => {
    const m = mesa();
    m.darALaPersona(5, persona(1));
    m.darALaPersona(1, persona(2));
    const lim = conBolsa(7);
    // Cada uno de 40 premios: el siguiente no entra y abre otro, y el de antes todavía tiene lugar.
    for (let i = 0; i < 5; i++) expect(m.conLlave(T0 + i * MIN, { persona: persona(1), ganadores: 40, lim }).ok).toBe(true);
    expect(m.filas("eventos")).toBe(5);
    expect(m.c.eventos.apartado(true, T0 + H)).toBe(TANDA);
    expect(m.conLlave(T0 + H, { persona: persona(2), lim }).ok).toBe(true);
  });

  it("si el sello que abrió otro evento no entra, el de antes recupera lo que apartaba", () => {
    const m = mesa();
    m.darALaPersona(9);
    const [b, c] = [hash(), hash()];
    m.conLlave(T0, { ganadores: 40 });
    m.conLlave(T0 + MIN, { ganadores: 40, hash: b });
    expect(m.c.eventos.apartado(true, T0 + MIN)).toBe(TANDA);
    m.c.devolver(b, T0 + 2 * MIN);
    expect(m.filas("eventos")).toBe(1);
    expect(m.c.eventos.apartado(true, T0 + 2 * MIN)).toBe(TANDA);
    // Con dos más, en cualquier orden: siempre aparta una sola noche.
    for (const orden of [[b, c], [c, b]]) {
      m.conLlave(T0 + 3 * MIN, { ganadores: 40, hash: b });
      m.conLlave(T0 + 4 * MIN, { ganadores: 40, hash: c });
      for (const h of orden) {
        expect(m.c.eventos.apartado(true, T0 + 5 * MIN)).toBe(TANDA);
        m.c.devolver(h, T0 + 5 * MIN);
      }
      expect(m.c.eventos.apartado(true, T0 + 5 * MIN)).toBe(TANDA);
      expect(m.filas("eventos")).toBe(1);
    }
  });

  it("con la bolsa casi llena, la tanda apartada entra y se dice que entra, aunque los sellos de los demás salgan más caros", () => {
    const m = mesa();
    for (const i of [1, 2]) m.darALaPersona(9, persona(i));
    const CARO = COSTO + 300_000;
    // Lo que queda después de los seis caros alcanza para una tanda como la que se apartó, y no para otra cara.
    const lim: Limites = { ...CON, topeGeneral: COSTO + 6 * (CARO + CON.reservaSorteo) + TANDA + 100_000 };
    const abre = hash();
    m.conLlave(T0, { persona: persona(1), lim, hash: abre });
    // La red cobró menos de lo reservado: la tanda que sigue se reserva igual que la primera, y eso es lo que queda apartado.
    m.c.cerrar(abre, "ok", COSTO / 2);
    expect(m.c.eventos.apartado(true, T0)).toBe(TANDA);
    let otros = 0;
    while (m.conLlave(T0 + ++otros * MIN, { persona: persona(2), lim, estimado: CARO }).ok);
    expect(otros).toBe(7);
    const ahora = T0 + 20 * MIN;
    expect(m.evento(ahora, persona(1), lim)?.lugar).toBe(true);
    expect(m.evento(ahora, persona(2), lim)?.lugar).toBe(false);
    expect(m.conLlave(ahora, { persona: persona(1), lim }).ok).toBe(true);
    expect(m.evento(T0 + H, persona(1), lim)?.lugar).toBe(false);
  });

  it("lo que se dice antes del toque es lo que después pasa, con lo apartado contado", () => {
    const m = mesa();
    for (const i of [1, 2, 3]) m.darALaPersona(9, persona(i));
    const lim = conBolsa(9);
    const dice = (i: number, ahora: number) => m.evento(ahora, persona(i), lim)?.lugar;
    let noes = 0;
    for (let k = 0; k < 18; k++) {
      const i = [1, 2, 3, 2, 3, 3][k % 6] as number;
      const ahora = T0 + k * MIN;
      const antes = dice(i, ahora);
      expect(m.c.bolsaLlena({ cuenta: "", titular: persona(i) }, ahora, lim)).toBe(!antes);
      const r = m.conLlave(ahora, { persona: persona(i), lim });
      expect(r.ok, `sello ${k}`).toBe(antes);
      if (!r.ok) noes++;
    }
    expect(noes).toBeGreaterThan(0);
    // Con la regla apagada nadie aparta, y es lo de siempre: lo gastado contra el tope.
    const antes = { ...HOY, topeGeneral: 9 * TANDA };
    expect(m.c.bolsaLlena({ cuenta: "", titular: persona(1) }, T0 + H, { ...antes, topeGeneral: antes.topeGeneral + 1 })).toBe(false);
    expect(m.c.bolsaLlena({ cuenta: "", titular: persona(1) }, T0 + H, { ...antes, topeGeneral: 1 })).toBe(true);
  });

  it("por el proveedor también lo dice antes", () => {
    const m = mesa();
    const [g, otra] = [cuentaG(), cuentaG()];
    for (const x of [g, otra]) m.darALaCuenta(x, 5);
    const lim = conBolsa(2);
    m.conCuenta(g, T0, { lim });
    expect(m.c.eventoDe({ cuenta: otra, titular: null }, T0, lim)?.lugar).toBe(false);
    expect(m.conCuenta(otra, T0, { lim })).toEqual({ ok: false, motivo: "fondo" });
    expect(m.c.eventoDe({ cuenta: g, titular: null }, T0, lim)?.lugar).toBe(true);
    expect(m.conCuenta(g, T0, { lim }).ok).toBe(true);
  });

  it("lo apartado se suelta cuando el evento termina", () => {
    const m = mesa();
    for (const i of [1, 2]) m.darALaPersona(5, persona(i));
    m.conLlave(T0, { persona: persona(1), lim: conBolsa(2) });
    expect(m.conLlave(T0 + EVENTO_MS - 1, { persona: persona(2), lim: conBolsa(2) }).ok).toBe(false);
    expect(m.conLlave(T0 + EVENTO_MS, { persona: persona(2), lim: conBolsa(2) }).ok).toBe(true);
  });

  it("con lugar para un solo sello, el evento se abre igual y no aparta lo que no hay", () => {
    const m = mesa();
    m.darALaPersona(5);
    expect(m.conLlave(T0, { lim: conBolsa(1) }).ok).toBe(true);
    expect(m.c.eventos.apartado(true, T0)).toBe(0);
  });

  it("las dos bolsas no se mezclan, y por el proveedor aparta la única que le queda", () => {
    const m = mesa();
    const g = cuentaG();
    m.darALaCuenta(g, 5);
    m.darALaPersona(5);
    m.conCuenta(g, T0);
    expect([m.c.eventos.apartado(false, T0), m.c.eventos.apartado(true, T0)]).toEqual([TANDA, 0]);
    m.conLlave(T0);
    expect([m.c.eventos.apartado(false, T0), m.c.eventos.apartado(true, T0)]).toEqual([TANDA, TANDA]);
  });

  it("un sorteo ya sellado se puede sortear aunque lo demás esté apartado", () => {
    const m = mesa();
    const lim = conBolsa(2);
    for (const i of [1, 2]) m.darALaPersona(5, persona(i));
    const h = hash();
    m.conLlave(T0, { persona: persona(1), lim, hash: h });
    expect(m.c.reservar({ hash: hash(), cuenta: "C".padEnd(56, "A"), metodo: "draw", estimado: 3 * CON.reservaSorteo, vence: 1, titular: persona(1), selloHash: h }, T0, lim).ok).toBe(true);
  });
});

describe("prenderla y apagarla con gente en el medio", () => {
  it("apagada, y sin haberla prendido nunca, no escribe nada nuevo ni dice nada del evento", () => {
    const m = mesa();
    m.darALaPersona(5);
    for (let i = 0; i < 3; i++) m.conLlave(T0 + i * MIN, { lim: HOY });
    expect(m.dePersona(T0 + H)).toBe(2);
    expect([m.filas("eventos"), m.filas("eventos_tandas")]).toEqual([0, 0]);
    expect(m.evento(T0 + H, ANA, HOY)).toBeNull();
    expect(Object.keys(m.c.exportar(true, true))).not.toContain("eventos");
  });

  it("al prenderla, lo ya sellado queda pagado como estaba y el sello siguiente abre el evento", () => {
    const m = mesa();
    m.darALaPersona(5);
    const vieja = hash();
    m.conLlave(T0, { lim: HOY, hash: vieja });
    m.conLlave(T0 + MIN);
    m.conLlave(T0 + 2 * MIN);
    expect(m.dePersona(T0 + H)).toBe(3);
    // Devolver el de antes le devuelve el suyo, sin tocar el evento.
    m.c.devolver(vieja, T0 + H);
    expect(m.dePersona(T0 + H)).toBe(4);
    expect(m.evento(T0 + H)?.abierto?.lleva).toBe(2);
  });

  it("al apagarla, el evento que ya se pagó sigue hasta su hora 12, y lo nuevo gasta como antes", () => {
    const m = mesa();
    m.darALaPersona(5);
    m.conLlave(T0);
    m.conLlave(T0 + MIN, { lim: HOY });
    expect(m.dePersona(T0 + MIN)).toBe(4);
    // El sitio sabe que ya no se cuentan eventos: mientras este termina, habla de sorteos, como Precios.
    expect(m.evento(T0 + MIN, ANA, HOY)).toMatchObject({ prendida: false, abierto: { lleva: 2, quedan: 6 }, cortesia: 0 });
    expect(m.evento(T0 + MIN)?.prendida).toBe(true);
    m.conLlave(T0 + EVENTO_MS, { lim: HOY });
    m.conLlave(T0 + EVENTO_MS + MIN, { lim: HOY });
    expect(m.dePersona(T0 + EVENTO_MS + MIN)).toBe(2);
    expect(m.filas("eventos")).toBe(1);
  });

  it("al apagarla, un sello de un evento se devuelve con la cuenta del evento", () => {
    const m = mesa();
    m.darALaPersona(5);
    const [uno, dos] = [hash(), hash()];
    m.conLlave(T0, { hash: uno });
    m.conLlave(T0 + MIN, { hash: dos });
    m.c.devolver(uno, T0 + H);
    expect(m.dePersona(T0 + H)).toBe(4);
    m.c.devolver(dos, T0 + H);
    expect(m.dePersona(T0 + H)).toBe(5);
  });

  it("sin poder crear sus tablas, vale la regla de antes y el objeto sigue", () => {
    const sql = sqlQueFallaEn(/CREATE TABLE IF NOT EXISTS eventos /);
    const c = new Cupos(sql);
    expect(c.eventos.listos()).toBe(false);
    c.otorgar({ usuario: ANA, cuenta: null, origen: "gratis", ref: "r", sorteos: 3, dias: 9, pagador: "portero" }, T0);
    const h = hash();
    for (const x of [h, hash()]) expect(c.reservar({ hash: x, cuenta: "C", metodo: "seal", estimado: 1, vence: 1, ganadores: 1, titular: ANA }, T0, CON).ok).toBe(true);
    expect(c.quedanDeLaBolsa(ANA, T0).quedan).toBe(1);
    c.devolver(h, T0);
    expect(c.quedanDeLaBolsa(ANA, T0).quedan).toBe(2);
    expect(c.eventoDe({ cuenta: "", titular: ANA }, T0, CON)).toBeNull();
    c.cerrar(h, "fallo", 1);
    c.topeDeDevoluciones(ANA, T0, { tope: 1 });
    c.purgar(T0);
  });

  it("el exporte trae los eventos cuando hubo uno, y la limpieza se lleva los viejos", () => {
    const m = mesa();
    m.darALaPersona(1);
    m.conLlave(T0);
    expect(m.c.exportar(true, true)).toMatchObject({ eventos: [{ usuario: ANA, inicio: T0 }], eventos_tandas: [{ evento: 1, premios: 1 }] });
    m.c.purgar(T0 + 36 * 24 * H);
    expect([m.filas("eventos"), m.filas("eventos_tandas")]).toEqual([0, 0]);
  });
});
