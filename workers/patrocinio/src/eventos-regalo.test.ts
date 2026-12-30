import { Keypair } from "@stellar/stellar-sdk/base";
import { describe, expect, it } from "vitest";
import { leerEvento, loDeEstaTanda, puedeSellar } from "../../../src/evento-cuenta";
import { Cupos, type Limites, type OrigenDerecho } from "./cupos";
import { EVENTO_MS, PARTE_DEL_REGALO, SELLOS_POR_DIA, TANDAS_CON_LLAVE, sinLaHoraJusta } from "./eventos";
import { TOPES_LLAVE, parteDelRegalo } from "./llave/topes-llave";
import { TABLAS_DE_UNIONES } from "./llave/uniones";
import { sqlDePrueba } from "./sqlite-prueba";

/**
 * La bolsa del día alcanza para todos: quien solo tiene sorteos de regalo tiene siempre lo de un evento entero, y abre otro que pase de
 * eso mientras quede lugar para los demás. Con los números de la red principal: la bolsa de la llave y lo que reserva un sello.
 */

const H = 3_600_000;
const MIN = 60_000;
const T0 = Date.UTC(2026, 11, 26, 23, 0, 0);
/** Lo que se reserva hoy por un sello de la llave y por su sorteo, en stroops: 0,2436 XLM entre los dos. */
const SELLO = 1_200_000;
const SORTEO = 1_236_000;
const TANDA = SELLO + SORTEO;
const BOLSA = TOPES_LLAVE.llave_bolsa_sello.porDefecto;
const DE_ANTES: Limites = { maxSellos: 60, maxSorteos: 100, topeGeneral: BOLSA, reservaSorteo: SORTEO, porSorteos: true, evento: { porDia: SELLOS_POR_DIA } };
const HOY: Limites = { ...DE_ANTES, evento: { porDia: SELLOS_POR_DIA, parteDelRegalo: PARTE_DEL_REGALO } };
const persona = (i: number): string => `v1:${i.toString(16).padStart(64, "0")}`;

let n = 0;
const hash = (): string => (++n).toString(16).padStart(64, "0");

function mesa(lim: Limites = HOY) {
  const sql = sqlDePrueba();
  const c = new Cupos(sql);
  for (const [, q] of TABLAS_DE_UNIONES) sql.exec(q);
  const dar = (i: number, sorteos = 5, origen: OrigenDerecho = "gratis") => c.otorgar({ usuario: persona(i), cuenta: null, origen, ref: `r:${hash()}`, sorteos, dias: 60, pagador: "portero" }, T0 - 48 * H);
  const darALaCuenta = (g: string, sorteos: number, origen: OrigenDerecho = "gratis") => c.otorgar({ usuario: `cuenta:${g}`, cuenta: g, origen, ref: `r:${hash()}`, sorteos, dias: 60 }, T0 - 48 * H);
  const sella = (i: number, ahora: number, ganadores = 1) =>
    c.reservar({ hash: hash(), cuenta: "C".padEnd(56, "A"), metodo: "seal", estimado: SELLO, vence: Math.floor(ahora / 1000) + 60, ganadores, titular: persona(i) }, ahora, lim);
  const sellaLaCuenta = (g: string, ahora: number, ganadores = 1) => c.reservar({ hash: hash(), cuenta: g, metodo: "seal", estimado: SELLO, vence: Math.floor(ahora / 1000) + 60, ganadores }, ahora, lim);
  const evento = (i: number, ahora: number) => c.eventoDe({ cuenta: "", titular: persona(i) }, ahora, lim);
  /** Lo que dice el sitio antes del toque, con lo mismo que le contesta el servicio. */
  const dice = (i: number, ahora: number, ganadores: number) => loDeEstaTanda(leerEvento(evento(i, ahora), ahora), c.quedanDeLaBolsa(persona(i), ahora).quedan, ganadores, ahora, 0).que;
  return { c, dar, darALaCuenta, sella, sellaLaCuenta, evento, dice };
}

/** Un azar escrito, sin `Math.random`: siempre las mismas cuentas. */
function azarDe(semilla: number) {
  let s = semilla;
  return (hasta: number): number => (s = (s * 48_271) % 2_147_483_647) % hasta;
}

describe("tres personas con solo sorteos de regalo", () => {
  /** Las tres sellan todo lo que entra, en cualquier orden y con cualquier cantidad de premios. */
  function noche(lim: Limites, semilla: number) {
    const m = mesa(lim);
    const azar = azarDe(semilla);
    for (const i of [1, 2, 3, 4]) m.dar(i);
    const sellos = [0, 0, 0];
    let ahora = T0;
    for (let seguidas = 0; seguidas < 24; ) {
      const i = azar(3);
      const premios = [1, 1, 11, 40, 50, 60][azar(6)] as number;
      const r = m.sella(i + 1, (ahora += MIN), premios);
      if (r.ok) sellos[i] = (sellos[i] as number) + 1;
      seguidas = r.ok ? 0 : seguidas + 1;
    }
    return { m, sellos, ahora };
  }

  it("sin esta regla llenaban la bolsa y la cuarta no podía abrir el suyo", () => {
    const m = mesa(DE_ANTES);
    for (const i of [1, 2, 3, 4]) m.dar(i);
    let entraron = 0;
    for (let k = 0; k < SELLOS_POR_DIA; k++) for (const i of [1, 2, 3]) if (m.sella(i, T0 + k * MIN).ok) entraron++;
    expect(entraron).toBe(Math.floor(BOLSA / TANDA));
    expect(m.sella(4, T0 + H)).toEqual({ ok: false, motivo: "fondo" });
  });

  it("sellen como sellen, la cuarta abre su evento y sella otra vez, y cada una tuvo lo de un evento entero", () => {
    let masSellos = 0;
    for (let vuelta = 1; vuelta <= 25; vuelta++) {
      const { m, sellos, ahora } = noche(HOY, vuelta * 7_919);
      masSellos = Math.max(masSellos, sellos.reduce((a, b) => a + b, 0));
      expect(sellos.reduce((a, b) => a + b, 0), `vuelta ${vuelta}`).toBeLessThanOrEqual(SELLOS_POR_DIA + 2 * TANDAS_CON_LLAVE);
      expect(m.evento(4, ahora)?.lugar, `vuelta ${vuelta}`).toBe(true);
      for (let k = 1; k <= 2; k++) expect(m.sella(4, ahora + k * MIN).ok, `vuelta ${vuelta}, sello ${k}`).toBe(true);
    }
    expect(masSellos).toBeGreaterThanOrEqual(3 * TANDAS_CON_LLAVE);
  });

  it("el peor caso que dice la hoja de operación: 28 sellos entre las tres, y quedan lugares para 4", () => {
    const m = mesa();
    for (const i of [1, 2, 3, 4]) m.dar(i);
    let ahora = T0;
    const todos = (i: number): number => {
      let si = 0;
      while (m.sella(i, (ahora += MIN)).ok) si++;
      return si;
    };
    expect([todos(1), todos(2), todos(3)]).toEqual([12, 8, 8]);
    expect(Math.floor((BOLSA - m.c.gastoDeBolsa("sello", ahora)) / TANDA)).toBe(4);
    expect(todos(4)).toBe(4);
  });
});

describe("un evento de verdad no se frena", () => {
  it("con la bolsa tranquila, un evento por la noche y otro al día siguiente, cada uno con todo lo suyo", () => {
    const m = mesa();
    m.dar(1);
    for (let k = 0; k < 4; k++) expect(m.sella(1, T0 + k * 10 * MIN).ok).toBe(true);
    const otroDia = T0 + 15 * H;
    for (let k = 0; k < 8; k++) expect(m.sella(1, otroDia + k * 10 * MIN).ok, `lista ${k + 1}`).toBe(true);
    expect(m.c.quedanDeLaBolsa(persona(1), otroDia + 2 * H).quedan).toBe(3);
  });

  it("el que ya abrió su segundo evento lo termina aunque después lleguen los demás", () => {
    const m = mesa();
    m.dar(1);
    for (let k = 0; k < 3; k++) m.sella(1, T0 + k * MIN);
    const otroDia = T0 + 15 * H;
    expect(m.sella(1, otroDia).ok).toBe(true);
    for (const i of [2, 3, 4, 5]) {
      m.dar(i);
      for (let k = 0; k < 4; k++) expect(m.sella(i, otroDia + (i * 10 + k) * MIN).ok).toBe(true);
    }
    // Abrir otro ya no, y se sabe antes. Lo que entra en el que tiene abierto, sí.
    expect(m.dice(1, otroDia + 2 * H, 50)).toBe("sin-lugar");
    expect(m.sella(1, otroDia + 2 * H, 50)).toEqual({ ok: false, motivo: "fondo" });
    for (let k = 1; k < TANDAS_CON_LLAVE; k++) expect(m.sella(1, otroDia + 2 * H + k * MIN).ok, `lista ${k + 1}`).toBe(true);
  });

  it("el primer evento del día no espera nunca por esto, por llena que venga la bolsa", () => {
    const m = mesa();
    for (let i = 1; i <= 4; i++) {
      m.dar(i);
      for (let k = 0; k < 7; k++) m.sella(i, T0 + (i * 10 + k) * MIN);
    }
    m.dar(9);
    expect(m.evento(9, T0 + H)?.usa).toEqual([{ hasta: 50, usa: 1 }, { hasta: 300, usa: 2 }]);
    expect(m.sella(9, T0 + H).ok).toBe(true);
  });
});

describe("a quién no le cambia nada", () => {
  /** Una bolsa donde a quien solo tiene regalo ya no se le abre otro: tres personas con su evento abierto. */
  const llena = (m: ReturnType<typeof mesa>) => {
    for (const i of [11, 12, 13]) {
      m.dar(i);
      m.sella(i, T0);
    }
  };

  it.each(["paquete", "campana", "cupon", "admin", "alta"] as const)("quien tuvo un sorteo de otro origen (%s) abre los que abría, aunque ya lo haya usado", (origen) => {
    const m = mesa();
    llena(m);
    m.dar(1);
    m.dar(2);
    m.dar(2, 1, origen);
    // Cada lista de 50 premios llena su evento: la que sigue abre otro.
    const abre = (i: number) => [1, 2, 3].map((k) => m.sella(i, T0 + k * MIN, 50).ok);
    expect(abre(1)).toEqual([true, false, false]);
    expect(abre(2)).toEqual([true, true, true]);
  });

  it("una cuenta verificada, y con la regla del evento apagada, tampoco", () => {
    for (const lim of [{ ...HOY, evento: { porDia: null, parteDelRegalo: 1 } }, { ...HOY, evento: undefined }] as Limites[]) {
      const m = mesa(lim);
      m.dar(1);
      for (let k = 0; k < 4; k++) expect(m.sella(1, T0 + k * MIN, 50).ok).toBe(true);
    }
  });

  it("al que compra después de esperar se le abre en el acto", () => {
    const m = mesa();
    llena(m);
    m.dar(1);
    m.sella(1, T0 + MIN, 50);
    expect(m.sella(1, T0 + 2 * MIN, 50).ok).toBe(false);
    expect(m.c.sinLugarParaVender(persona(1), T0 + 3 * MIN, HOY)).toBe(false);
    m.dar(1, 1, "paquete");
    expect(m.sella(1, T0 + 4 * MIN, 50).ok).toBe(true);
  });
});

describe("se sabe antes del toque", () => {
  it("lo que dice el sitio es lo que después contesta el servicio, con cualquier cantidad de premios", () => {
    let esperaron = 0;
    let siguieron = 0;
    for (let vuelta = 1; vuelta <= 15; vuelta++) {
      const azar = azarDe(vuelta * 104_729);
      const m = mesa({ ...HOY, topeGeneral: (12 + azar(24)) * TANDA });
      for (const i of [1, 2, 3, 4]) m.dar(i, 1 + azar(6));
      for (let k = 0; k < 50; k++) {
        const i = 1 + azar(4);
        const ganadores = [1, 1, 10, 30, 45, 60, 200][azar(7)] as number;
        const ahora = T0 + k * 13 * MIN;
        const dijo = m.dice(i, ahora, ganadores);
        const r = m.sella(i, ahora, ganadores);
        expect(puedeSellar(dijo), `vuelta ${vuelta}, sello ${k}: ${dijo}`).toBe(r.ok);
        if (dijo === "no-alcanza") expect(r).toMatchObject({ motivo: "sin-sorteos" });
        if (dijo === "sin-lugar") esperaron++;
        if (r.ok) siguieron++;
      }
    }
    expect(esperaron).toBeGreaterThan(20);
    expect(siguieron).toBeGreaterThan(200);
  });

  it("con lugar en el evento abierto entra el chico y espera el grande, y sin sorteos dice que no quedan", () => {
    const m = mesa();
    for (const i of [2, 3, 4]) {
      m.dar(i);
      m.sella(i, T0);
    }
    m.dar(1, 2);
    m.sella(1, T0, 40);
    expect(m.evento(1, T0 + MIN)).toMatchObject({ lugar: true, usa: [{ hasta: 10, usa: 0 }, { hasta: 50, usa: 1, espera: true }, { hasta: 260, usa: 1 }, { hasta: 300, usa: 2 }] });
    expect([10, 11, 60].map((p) => m.dice(1, T0 + MIN, p))).toEqual(["entra", "sin-lugar", "gasta"]);
    // Sin ninguno, y con las de cortesía esperando también, la salida es sumar un sorteo.
    m.sella(1, T0 + 2 * MIN, 60);
    for (let k = 0; k < 6; k++) expect(m.sella(1, T0 + (3 + k) * MIN).ok).toBe(true);
    expect(m.evento(1, T0 + H)).toMatchObject({ cortesia: 0, lugar: true });
    expect(m.dice(1, T0 + H, 1)).toBe("no-alcanza");
    expect(m.sella(1, T0 + H)).toMatchObject({ ok: false, motivo: "sin-sorteos" });
  });

  it("con la bolsa tranquila las dos de cortesía siguen pasando", () => {
    const m = mesa();
    m.dar(1, 1);
    expect(Array.from({ length: 11 }, (_, k) => m.sella(1, T0 + k * MIN).ok)).toEqual([...Array.from({ length: 10 }, () => true), false]);
  });
});

describe("por el proveedor", () => {
  it("con dos listas por evento, hasta 8 en el día no espera nunca, y para pasarse mira la bolsa general", () => {
    for (const [tandas, pasa] of [[8 + 4, false], [60, true]] as const) {
      const m = mesa({ ...HOY, topeGeneral: tandas * TANDA });
      const g = Keypair.random().publicKey();
      m.darALaCuenta(g, 6);
      const res = Array.from({ length: 9 }, (_, k) => m.sellaLaCuenta(g, T0 + k * MIN).ok);
      expect(res).toEqual([...Array.from({ length: 8 }, () => true), pasa]);
    }
  });
});

describe("el ajuste en caliente", () => {
  it("va de 1 a 100, y lo que no se entiende es el de siempre", () => {
    const con = (v?: string) => parteDelRegalo(() => v);
    expect([con(), con("0"), con("101"), con("abc"), con("1"), con("100")]).toEqual([60, 60, 60, 60, 1, 100]);
  });

  it("en 100 puede llenar la bolsa entera, y en 1 el segundo evento espera siempre", () => {
    const cuantos = (parte: number): number => {
      const m = mesa({ ...HOY, evento: { porDia: SELLOS_POR_DIA, parteDelRegalo: parte } });
      m.dar(1);
      m.dar(2);
      let si = 0;
      for (const i of [1, 2]) for (let k = 0; k < SELLOS_POR_DIA; k++) if (m.sella(i, T0 + (i * 20 + k) * MIN).ok) si++;
      return si;
    };
    expect([cuantos(100), cuantos(PARTE_DEL_REGALO), cuantos(1)]).toEqual([24, 20, 16]);
  });
});

describe("la respuesta abierta no dice la hora justa del primer sello", () => {
  const CUARTO = 15 * MIN;
  /** El primer sello, a un segundo cualquiera. */
  const inicio = T0 + 7 * MIN + 23_456;
  const falta = (ahora: number): number => {
    const m = mesa();
    m.dar(1);
    m.sella(1, inicio);
    const e = m.evento(1, ahora);
    if (!e) throw new Error("sin evento");
    return sinLaHoraJusta(e, ahora).abierto?.faltaMs ?? Number.NaN;
  };

  it("el final cae siempre en un cuarto de hora del reloj, pregunte cuando pregunte, y nunca antes del de verdad", () => {
    const finales = new Set([0, 1, 1_000, 59_999, 5 * MIN, 3 * H, 11 * H].map((d) => inicio + d + falta(inicio + d)));
    expect(finales.size).toBe(1);
    const [final] = finales;
    expect((final as number) % CUARTO).toBe(0);
    expect((final as number) - (inicio + EVENTO_MS)).toBeGreaterThanOrEqual(0);
    expect((final as number) - (inicio + EVENTO_MS)).toBeLessThan(CUARTO);
  });

  it("en la última media hora va al minuto: el sitio dice bien si todavía entra, y el segundo no se ve", () => {
    for (const antes of [30 * MIN, 16 * MIN, 5 * MIN, 1]) {
      const ahora = inicio + EVENTO_MS - antes;
      const final = ahora + falta(ahora);
      expect(final % MIN).toBe(0);
      expect(final - (inicio + EVENTO_MS)).toBeGreaterThanOrEqual(0);
      expect(final - (inicio + EVENTO_MS)).toBeLessThan(MIN);
    }
  });

  it("cuándo vuelve el tope del día va al minuto, que es como lo dice el sitio", () => {
    const m = mesa({ ...HOY, topeGeneral: 100 * TANDA });
    m.dar(1);
    for (let k = 0; k < SELLOS_POR_DIA; k++) m.sella(1, inicio + k * MIN);
    const ahora = inicio + H;
    const e = m.evento(1, ahora);
    if (!e) throw new Error("sin evento");
    expect(e.tope.faltaMs).toBe(23 * H);
    const vuelve = ahora + (sinLaHoraJusta(e, ahora).tope.faltaMs as number);
    expect(vuelve).toBe(Math.ceil((inicio + 24 * H) / MIN) * MIN);
  });
});
