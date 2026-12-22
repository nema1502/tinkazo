import { Keypair } from "@stellar/stellar-sdk/base";
import { describe, expect, it } from "vitest";
import { Cupos, type Limites } from "./cupos";
import { EVENTO_MS, SELLOS_POR_DIA } from "./eventos";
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
    expect(m.c.eventoDe({ cuenta: g, titular: null }, T0, CON)?.tandas).toBe(2);
    m.darALaCuenta(g, 3, "campana", 10);
    expect(m.c.eventoDe({ cuenta: g, titular: null }, T0, CON)?.tandas).toBe(8);
    for (let i = 0; i < 8; i++) expect(m.conCuenta(g, T0 + i * MIN).ok).toBe(true);
    expect(m.sql.exec("SELECT origen, usados FROM derechos ORDER BY id").toArray()).toEqual([
      { origen: "admin", usados: 0 },
      { origen: "campana", usados: 1 },
    ]);
    m.conCuenta(g, T0 + H);
    expect(m.deCuenta(g, T0 + H)).toBe(2);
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
    expect(m.c.devueltoEste(ANA, gratis)).toBe(true);
    // El que pagó vuelve solo el mismo día, y ese sí llena el tope.
    m.conLlave(T0 + 13 * H, { hash: otraNoche });
    expect(m.dePersona(T0 + 13 * H)).toBe(1);
    expect(tarde(otraNoche, T0 + 14 * H)).toEqual({ que: "devuelto", sorteos: 1 });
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

  it("el primer sello aparta lo de tres tandas más, y nadie más lo puede gastar", () => {
    const m = mesa();
    const lim = conBolsa(6);
    for (const i of [1, 2]) m.darALaPersona(5, persona(i));
    expect(m.conLlave(T0, { persona: persona(1), lim }).ok).toBe(true);
    // Quedan dos lugares libres de los seis: uno para quien abre y uno que aparta.
    expect(m.conLlave(T0 + MIN, { persona: persona(2), lim }).ok).toBe(true);
    expect(m.conLlave(T0 + 2 * MIN, { persona: persona(2), lim }).ok).toBe(true);
    expect(m.conLlave(T0 + 3 * MIN, { persona: persona(2), lim })).toEqual({ ok: false, motivo: "fondo" });
    // Y quien abrió primero hace su noche entera.
    for (let i = 0; i < 3; i++) expect(m.conLlave(T0 + (4 + i) * MIN, { persona: persona(1), lim }).ok).toBe(true);
    expect(m.conLlave(T0 + 9 * MIN, { persona: persona(1), lim })).toEqual({ ok: false, motivo: "fondo" });
  });

  it("lo apartado se suelta cuando el evento termina", () => {
    const m = mesa();
    for (const i of [1, 2]) m.darALaPersona(5, persona(i));
    m.conLlave(T0, { persona: persona(1), lim: conBolsa(4) });
    expect(m.conLlave(T0 + EVENTO_MS - 1, { persona: persona(2), lim: conBolsa(4) }).ok).toBe(false);
    expect(m.conLlave(T0 + EVENTO_MS, { persona: persona(2), lim: conBolsa(4) }).ok).toBe(true);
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
    expect([m.c.eventos.apartado(false, T0), m.c.eventos.apartado(true, T0)]).toEqual([TANDA, 3 * TANDA]);
  });

  it("un sorteo ya sellado se puede sortear aunque lo demás esté apartado", () => {
    const m = mesa();
    const lim = conBolsa(4);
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
