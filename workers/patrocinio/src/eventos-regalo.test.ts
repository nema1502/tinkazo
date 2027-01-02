import { Keypair } from "@stellar/stellar-sdk/base";
import { describe, expect, it } from "vitest";
import { leerEvento, loDeEstaTanda, puedeSellar } from "../../../src/evento-cuenta";
import type { EstadoDelPatrocinio } from "../../../src/stellar/patrocinador";
import { lineaDeHoy, loDelEstado } from "../../../src/ui/evento-de-hoy";
import { Cupos, type Limites, type OrigenDerecho } from "./cupos";
import { EVENTO_MS, PARTE_DEL_REGALO, SELLOS_DE_REGALO, SELLOS_POR_DIA, TANDAS_CON_LLAVE, TANDAS_DE_CORTESIA, sinLaHoraJusta } from "./eventos";
import { TOPES_LLAVE, parteDelRegalo } from "./llave/topes-llave";
import { TABLAS_DE_UNIONES } from "./llave/uniones";
import { sqlDePrueba } from "./sqlite-prueba";

/**
 * La bolsa del día alcanza para todos: quien solo tiene sorteos de regalo tiene siempre lo de un evento entero, 8 sellos en 24 horas, y
 * llega a los 12 de cualquiera si queda lugar para los demás. Con la bolsa de la llave que trae el código.
 */

const H = 3_600_000;
const MIN = 60_000;
const T0 = Date.UTC(2026, 11, 26, 23, 0, 0);
/** Lo que reservan en estas pruebas un sello de la llave y su sorteo, en stroops: números redondos, no los de la red. */
const SELLO = 1_250_000;
const SORTEO = 1_200_000;
const TANDA = SELLO + SORTEO;
const BOLSA = TOPES_LLAVE.llave_bolsa_sello.porDefecto;
const DE_ANTES: Limites = { maxSellos: 60, maxSorteos: 100, topeGeneral: BOLSA, reservaSorteo: SORTEO, porSorteos: true, evento: { porDia: SELLOS_POR_DIA } };
const HOY: Limites = { ...DE_ANTES, evento: { porDia: SELLOS_POR_DIA, parteDelRegalo: PARTE_DEL_REGALO } };
const persona = (i: number): string => `v1:${i.toString(16).padStart(64, "0")}`;

let n = 0;
const hash = (): string => (++n).toString(16).padStart(64, "0");

function mesa(lim: Limites = HOY, sql = sqlDePrueba()) {
  const c = new Cupos(sql);
  for (const [, q] of TABLAS_DE_UNIONES) sql.exec(q);
  const dar = (i: number, sorteos = 5, origen: OrigenDerecho = "gratis") => c.otorgar({ usuario: persona(i), cuenta: null, origen, ref: `r:${hash()}`, sorteos, dias: 60, pagador: "portero" }, T0 - 48 * H);
  const darALaCuenta = (g: string, sorteos: number, origen: OrigenDerecho = "gratis") => c.otorgar({ usuario: `cuenta:${g}`, cuenta: g, origen, ref: `r:${hash()}`, sorteos, dias: 60 }, T0 - 48 * H);
  const sella = (i: number, ahora: number, ganadores = 1, estimado = SELLO, h = hash()) =>
    c.reservar({ hash: h, cuenta: "C".padEnd(56, "A"), metodo: "seal", estimado, vence: Math.floor(ahora / 1000) + 60, ganadores, titular: persona(i) }, ahora, lim);
  /** Uno que la red cobró y el contrato rechazó. `tarde`: por llegar tarde, y se devuelve solo. */
  const falla = (i: number, ahora: number, tarde = false) => {
    const h = hash();
    const r = sella(i, ahora, 1, SELLO, h);
    if (r.ok) c.cerrar(h, "fallo", 5_000);
    if (r.ok && tarde) c.devolverSelloTardio(h, ahora, { ronda: 1, huellaLista: h, faltaban: 20, tope: 9 });
    return r;
  };
  const sellaLaCuenta = (g: string, ahora: number, ganadores = 1) => c.reservar({ hash: hash(), cuenta: g, metodo: "seal", estimado: SELLO, vence: Math.floor(ahora / 1000) + 60, ganadores }, ahora, lim);
  const evento = (i: number, ahora: number) => c.eventoDe({ cuenta: "", titular: persona(i) }, ahora, lim);
  /** Lo que dice el sitio antes del toque, con lo mismo que le contesta el servicio. */
  const dice = (i: number, ahora: number, ganadores: number) => loDeEstaTanda(leerEvento(evento(i, ahora), ahora), c.quedanDeLaBolsa(persona(i), ahora).quedan, ganadores, ahora, 0).que;
  /** Otras personas con su evento recién abierto: `cuantas`, desde la número `desde`. */
  const llegan = (cuantas: number, ahora: number, sellos = 1, desde = 50) => {
    for (let i = desde; i < desde + cuantas; i++) {
      dar(i);
      for (let k = 0; k < sellos; k++) expect(sella(i, ahora + k).ok).toBe(true);
    }
  };
  const unir = (g: string, i: number) => sql.exec("INSERT INTO uniones (usuario, persona, cuenta, via, creado) VALUES (?, ?, ?, 'correo', ?)", `cuenta:${g}`, persona(i), g, T0 - 48 * H);
  return { sql, c, dar, darALaCuenta, sella, falla, sellaLaCuenta, evento, dice, llegan, unir };
}

/** Un azar escrito, sin `Math.random`: siempre las mismas cuentas. */
function azarDe(semilla: number) {
  let s = semilla;
  return (hasta: number): number => (s = (s * 48_271) % 2_147_483_647) % hasta;
}

describe("varias personas con solo sorteos de regalo", () => {
  /** Sellan todo lo que entra, en cualquier orden y con cualquier cantidad de premios. */
  function noche(lim: Limites, semilla: number) {
    const m = mesa(lim);
    const azar = azarDe(semilla);
    for (const i of [1, 2, 3, 4]) m.dar(i, 12);
    const sellos = [0, 0, 0];
    let ahora = T0;
    for (let seguidas = 0; seguidas < 24; ) {
      const i = azar(3);
      const premios = [1, 1, 11, 40, 50, 60][azar(6)] as number;
      const r = m.sella(i + 1, (ahora += MIN), premios);
      if (r.ok) sellos[i] = (sellos[i] as number) + 1;
      // Antes de los 8, nada de esto frena a nadie.
      else if (r.motivo !== "sin-sorteos") expect(sellos[i], `semilla ${semilla}: ${r.motivo}`).toBeGreaterThanOrEqual(SELLOS_DE_REGALO);
      seguidas = r.ok ? 0 : seguidas + 1;
    }
    return { m, sellos, ahora };
  }

  it("sellen como sellen, cada una llega a sus 8, ninguna los pasa si no hay lugar, y quien llega después abre su evento y sella otra vez", () => {
    for (let vuelta = 1; vuelta <= 25; vuelta++) {
      const { m, sellos, ahora } = noche(HOY, vuelta * 7_919);
      expect(sellos.reduce((a, b) => a + b, 0), `vuelta ${vuelta}`).toBeLessThanOrEqual(SELLOS_POR_DIA + 2 * SELLOS_DE_REGALO + TANDAS_DE_CORTESIA);
      expect(m.evento(4, ahora)?.lugar, `vuelta ${vuelta}`).toBe(true);
      for (let k = 1; k <= 2; k++) expect(m.sella(4, ahora + k * MIN).ok, `vuelta ${vuelta}, sello ${k}`).toBe(true);
    }
  });

  it("aunque sellen todo lo que pueden, quien llega después tiene lugar para su evento", () => {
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

  it("también si se quedan sin sorteos y usan las de cortesía: quien llega después abre el suyo y sella otra vez", () => {
    const m = mesa();
    for (const [i, sorteos] of [[1, 5], [2, 1], [3, 1], [4, 5]] as const) m.dar(i, sorteos);
    let ahora = T0;
    const todos = (i: number): number => {
      let si = 0;
      while (m.sella(i, (ahora += MIN)).ok) si++;
      return si;
    };
    expect([1, 2, 3, 4].map(todos)).toEqual([12, 10, 8, 2]);
  });

  it("de a una por vez y con el segundo evento abierto enseguida, tampoco: lo que una ya tiene dado se cuenta", () => {
    const m = mesa();
    const sellos = new Map([[1, 0], [2, 0], [3, 0]]);
    for (const i of sellos.keys()) m.dar(i);
    for (let k = 0; k < 14; k++) for (const [i, van] of sellos) if (m.sella(i, T0 + k * MIN, k === 0 ? 50 : 1).ok) sellos.set(i, van + 1);
    expect([...sellos.values()]).toEqual([12, 8, 8]);
  });
});

describe("un evento de verdad no se frena", () => {
  it("con un ensayo del día anterior y tres personas más con su evento abierto, entra el evento entero", () => {
    const m = mesa();
    m.dar(1);
    expect(m.sella(1, T0 - 18 * H).ok).toBe(true);
    m.llegan(3, T0);
    expect(m.dice(1, T0 + MIN, 1)).toBe("gasta");
    for (let k = 1; k <= TANDAS_CON_LLAVE; k++) expect(m.sella(1, T0 + k * MIN).ok, `lista ${k}`).toBe(true);
  });

  it("con la bolsa casi llena, quien ensayó abre igual su evento, y antes de abrirlo sabe cuántos le entran", () => {
    const m = mesa();
    m.dar(1);
    m.sella(1, T0 - 18 * H);
    m.llegan(3, T0, 7);
    const ahora = T0 + H;
    expect(m.evento(1, ahora)).toMatchObject({ lugar: true, tope: { quedan: 7, max: 8, faltaMs: null } });
    for (let k = 1; k <= 7; k++) expect(m.sella(1, ahora + k * MIN).ok, `lista ${k}`).toBe(true);
    // El que sigue vuelve cuando el del ensayo cumple 24 horas, con su hora.
    expect(m.dice(1, ahora + 8 * MIN, 1)).toBe("tope");
    expect(m.sella(1, ahora + 8 * MIN)).toEqual({ ok: false, motivo: "cupo-cuenta", que: "sellos", max: 8, liberaEn: T0 + 6 * H });
    expect(m.sella(1, T0 + 6 * H).ok).toBe(true);
  });

  it("con cualquier cantidad de sellos hasta 7 y la bolsa pasada de su parte, abrir otro nunca espera", () => {
    for (let usados = 1; usados < SELLOS_DE_REGALO; usados++) {
      const m = mesa();
      m.dar(1);
      m.llegan(10, T0);
      // El último de antes llenó su evento de premios: el que sigue abre otro, a mitad de la noche.
      for (let k = 1; k <= usados; k++) m.sella(1, T0 + k * MIN, k === usados ? 51 - usados : 1);
      expect(m.dice(1, T0 + H, 1), `con ${usados}`).toBe("gasta");
      expect(m.sella(1, T0 + H).ok, `con ${usados}`).toBe(true);
    }
  });

  it("con la bolsa tranquila, un evento por la noche y otro al día siguiente, cada uno con todo lo suyo", () => {
    const m = mesa();
    m.dar(1);
    for (let k = 0; k < 4; k++) expect(m.sella(1, T0 + k * 10 * MIN).ok).toBe(true);
    const otroDia = T0 + 15 * H;
    for (let k = 0; k < 8; k++) expect(m.sella(1, otroDia + k * 10 * MIN).ok, `lista ${k + 1}`).toBe(true);
  });

  it("el que abrió su segundo evento con lugar lo termina aunque después lleguen los demás", () => {
    const m = mesa();
    m.dar(1);
    for (let k = 0; k < 4; k++) m.sella(1, T0 + k * MIN);
    const otroDia = T0 + 15 * H;
    expect(m.sella(1, otroDia).ok).toBe(true);
    m.llegan(4, otroDia + MIN, 5);
    expect(m.evento(1, otroDia + 2 * H)?.tope).toEqual({ quedan: 7, max: 12, faltaMs: null });
    for (let k = 1; k < TANDAS_CON_LLAVE; k++) expect(m.sella(1, otroDia + 2 * H + k * MIN).ok, `lista ${k + 1}`).toBe(true);
  });
});

describe("lo que se le dijo no se achica a mitad del evento", () => {
  it("el que se abre con otro que ya lo tenía dado también lo tiene, y sigue al terminar el primero", () => {
    const m = mesa();
    m.dar(1);
    m.sella(1, T0 - 10 * H);
    // Este llena su evento de premios, con la bolsa tranquila: pasar de 8 queda dado.
    m.sella(1, T0, 50);
    m.llegan(4, T0 + H, 5);
    expect(m.sella(1, T0 + 6 * H).ok).toBe(true);
    const ahora = T0 + EVENTO_MS + 10 * MIN;
    expect(m.evento(1, ahora)).toMatchObject({ abierto: { lleva: 1, quedan: 7 }, tope: { quedan: 9, max: 12 } });
    for (let k = 1; k < TANDAS_CON_LLAVE; k++) expect(m.sella(1, ahora + k * MIN).ok, `lista ${k + 1}`).toBe(true);
  });

  it.each([["que la red rechazó", false], ["que entró tarde", true]])("un sello %s no le saca ninguno de los 8 de su evento", (_que, tarde) => {
    const m = mesa();
    m.dar(1);
    m.llegan(9, T0);
    for (let k = 1; k <= 3; k++) expect(m.sella(1, T0 + k * MIN).ok).toBe(true);
    expect(m.falla(1, T0 + 4 * MIN, tarde).ok).toBe(true);
    expect(m.evento(1, T0 + 5 * MIN)?.tope).toMatchObject({ quedan: 5 });
    for (let k = 5; k <= 9; k++) expect(m.sella(1, T0 + k * MIN).ok, `sello ${k}`).toBe(true);
    expect(m.sella(1, T0 + 10 * MIN)).toMatchObject({ ok: false, motivo: "cupo-cuenta", max: 8, liberaEn: T0 + MIN + 24 * H });
  });

  it("los que fallan sí cuentan para los 12: nadie se paga fallas sin fin", () => {
    const m = mesa();
    m.dar(1);
    m.llegan(5, T0);
    for (let k = 1; k <= SELLOS_POR_DIA; k++) expect(m.falla(1, T0 + k * MIN).ok).toBe(true);
    expect(m.sella(1, T0 + H)).toMatchObject({ ok: false, motivo: "cupo-cuenta", max: 12 });
  });

  it("antes de abrir otro se dicen solo los seguros: entran todos aunque después lleguen los demás, y al abrirlo puede crecer", () => {
    for (const lleganAntes of [true, false]) {
      const m = mesa();
      m.dar(1);
      for (let k = 0; k < 4; k++) m.sella(1, T0 + k * MIN);
      const ahora = T0 + 15 * H;
      const dicho = m.evento(1, ahora)?.tope;
      expect(dicho).toEqual({ quedan: 4, max: 8, faltaMs: null, crece: true });
      if (lleganAntes) m.llegan(5, ahora, 3);
      for (let k = 1; k <= 4; k++) expect(m.sella(1, ahora + k * MIN).ok, `lista ${k}`).toBe(true);
      expect(m.evento(1, ahora + H)?.tope).toEqual(lleganAntes ? { quedan: 0, max: 8, faltaMs: 8 * H, deRegalo: true } : { quedan: 4, max: 12, faltaMs: null });
    }
  });

  it("el que llega a sus 8 con lugar ya tiene dados los 4 que siguen, aunque enseguida lleguen los demás", () => {
    const m = mesa();
    m.dar(1);
    for (let k = 1; k <= 8; k++) expect(m.sella(1, T0 + k * MIN).ok).toBe(true);
    expect(m.evento(1, T0 + 9 * MIN)?.tope).toEqual({ quedan: 4, max: 12, faltaMs: null });
    m.llegan(4, T0 + 10 * MIN, 4);
    expect(m.evento(1, T0 + H)?.tope).toEqual({ quedan: 4, max: 12, faltaMs: null });
    for (let k = 1; k <= 4; k++) expect(m.sella(1, T0 + H + k * MIN).ok, `lista ${8 + k}`).toBe(true);
  });

  it("si el lugar aparece después de sus 8, dice uno solo y que puede crecer, y con ese quedan dados los demás", () => {
    const lim = { ...HOY };
    const m = mesa(lim);
    m.dar(1);
    m.llegan(5, T0, 3);
    for (let k = 1; k <= 8; k++) m.sella(1, T0 + k * MIN);
    expect(m.evento(1, T0 + H)?.tope).toMatchObject({ quedan: 0, max: 8, deRegalo: true });
    // Quien opera sube la bolsa.
    lim.topeGeneral = 50 * TANDA;
    expect(m.evento(1, T0 + H)?.tope).toEqual({ quedan: 1, max: 12, faltaMs: null, deRegalo: true, crece: true });
    // Mientras no selle se lo puede llevar otro, y entonces vuelve a decir su hora.
    lim.topeGeneral = BOLSA;
    expect(m.evento(1, T0 + H)?.tope).toMatchObject({ quedan: 0, max: 8, deRegalo: true });
    lim.topeGeneral = 50 * TANDA;
    expect(m.sella(1, T0 + H).ok).toBe(true);
    lim.topeGeneral = BOLSA;
    expect(m.evento(1, T0 + H)?.tope).toEqual({ quedan: 3, max: 12, faltaMs: null });
  });

  it("de las de cortesía dice solo las que entran: selle las que selle, las que le dijeron pasan", () => {
    const dichas = new Set<number>();
    for (let tandas = 10; tandas <= 40; tandas++) {
      const m = mesa({ ...HOY, topeGeneral: tandas * TANDA });
      m.dar(1, 1);
      m.llegan(3, T0, 3);
      let ahora = T0 + H;
      for (let k = 1; k <= 8; k++) m.sella(1, (ahora += MIN));
      const quedan = m.evento(1, ahora)?.tope.quedan ?? 0;
      if (m.dice(1, ahora, 1) !== "cortesia") continue;
      dichas.add(quedan);
      for (let k = 1; k <= Math.min(2, quedan); k++) expect(m.sella(1, (ahora += MIN)).ok, `con ${tandas}, la ${k} de ${quedan}`).toBe(true);
    }
    expect([...dichas]).toEqual(expect.arrayContaining([1, 2]));
  });

  it("los que estaban abiertos cuando llegó la regla siguen con los 12 que se les habían dicho, y el que se abre después no", () => {
    const antes = mesa(DE_ANTES);
    for (const i of [1, 2]) antes.dar(i);
    for (let k = 0; k < 4; k++) for (const i of [1, 2]) antes.sella(i, T0 - 15 * H + k * MIN);
    antes.sella(1, T0);
    antes.sql.exec("DROP TABLE eventos_pases");
    const m = mesa(HOY, antes.sql);
    m.llegan(5, T0 + MIN, 2);
    expect(m.evento(1, T0 + H)?.tope).toEqual({ quedan: 7, max: 12, faltaMs: null });
    expect(m.evento(2, T0 + H)?.tope).toEqual({ quedan: 4, max: 8, faltaMs: null });
    // Lo tienen por los dos caminos: el que abrió con la llave puede seguir con su cuenta.
    expect(m.sql.exec("SELECT llave FROM eventos_pases WHERE evento = (SELECT MIN(evento) FROM eventos_pases) ORDER BY llave").toArray()).toEqual([{ llave: 0 }, { llave: 1 }]);
    // Volver a arrancar no se lo da a nadie más.
    const pases = () => m.sql.exec("SELECT COUNT(*) AS n FROM eventos_pases").toArray()[0]?.n;
    m.sella(2, T0 + H);
    const habia = pases();
    mesa(HOY, m.sql);
    expect(pases()).toBe(habia);
  });
});

describe("cuántos caben hoy, para no prometer el evento entero", () => {
  const promete = (m: ReturnType<typeof mesa>, i: number, ahora: number) => {
    const caben = m.evento(i, ahora)?.caben;
    return lineaDeHoy(loDelEstado({ rige: "pollar", configurado: true, oficial: { acceso: true, sorteos: { quedan: 5, proximoVence: null }, evento: leerEvento(m.evento(i, ahora), ahora) } } as EstadoDelPatrocinio, 1, ahora), 1, "es", ahora)?.caben ?? `nada, con ${caben}`;
  };

  it("a quien llega con la bolsa casi llena se le dicen los que quedan y no 8, y son justo los que entran", () => {
    const m = mesa();
    for (const i of [1, 2, 3, 4]) m.dar(i);
    let ahora = T0;
    for (const i of [1, 2, 3]) while (m.sella(i, (ahora += MIN)).ok);
    for (let quedan = 4; quedan >= 1; quedan--) {
      expect(m.evento(4, ahora)).toMatchObject({ lugar: true, caben: quedan });
      if (quedan === 4) expect(promete(m, 4, ahora)).toBe("Entran hasta 4 sorteos en 12 horas");
      if (quedan === 1) expect(promete(m, 4, ahora)).toBe("Es el último que podés sellar por ahora");
      expect(m.sella(4, (ahora += MIN)).ok, `quedaban ${quedan}`).toBe(true);
    }
    expect(m.evento(4, ahora)?.lugar).toBe(false);
    expect(m.evento(4, ahora)).not.toHaveProperty("caben");
  });

  it("si depende de que los demás usen lo que apartaron, no se dice cuántos, y con la bolsa tranquila se dicen los 8", () => {
    const m = mesa();
    m.dar(1);
    expect(promete(m, 1, T0)).toBe("Entran hasta 8 sorteos en 12 horas");
    expect(m.evento(1, T0)).not.toHaveProperty("caben");
    m.llegan(14, T0);
    expect(m.evento(1, T0 + H)).toMatchObject({ lugar: true, caben: null });
    expect(promete(m, 1, T0 + H)).toBe("nada, con null");
  });

  it("por el proveedor, donde entran 2 por evento, no se dice nada si caben los 2", () => {
    const m = mesa({ ...HOY, topeGeneral: 5 * TANDA });
    const g = Keypair.random().publicKey();
    m.darALaCuenta(g, 3);
    expect(m.c.eventoDe({ cuenta: g, titular: null }, T0, { ...HOY, topeGeneral: 5 * TANDA })).not.toHaveProperty("caben");
    expect(m.c.eventoDe({ cuenta: g, titular: null }, T0, { ...HOY, topeGeneral: SORTEO })).toMatchObject({ caben: 1 });
  });
});

describe("a quién no le cambia nada", () => {
  it("lo que le falta a quien pagó no se cuenta como dado, tampoco si su evento estaba abierto al llegar la regla", () => {
    const con = (origen: OrigenDerecho): number | undefined => {
      const antes = mesa(DE_ANTES);
      for (const i of [1, 2, 3]) antes.dar(i, 5, origen);
      antes.dar(4);
      for (const i of [1, 2, 3]) antes.sella(i, T0);
      antes.sql.exec("DROP TABLE eventos_pases");
      const m = mesa(HOY, antes.sql);
      for (let k = 1; k <= 8; k++) m.sella(4, T0 + k * MIN);
      return m.evento(4, T0 + H)?.tope.max;
    };
    expect([con("paquete"), con("gratis")]).toEqual([12, 8]);
  });

  const cuantos = (m: ReturnType<typeof mesa>, i: number): number => Array.from({ length: 14 }, (_, k) => m.sella(i, T0 + (k + 1) * MIN).ok).filter(Boolean).length;

  it.each(["paquete", "campana", "cupon", "admin", "alta"] as const)("quien tuvo un sorteo de otro origen (%s) llega a los 12, aunque ya lo haya usado", (origen) => {
    const m = mesa();
    m.llegan(5, T0);
    m.dar(1);
    m.dar(2);
    m.dar(2, 1, origen);
    expect([cuantos(m, 1), cuantos(m, 2)]).toEqual([8, 12]);
  });

  it("una cuenta verificada, y con la regla del evento apagada, tampoco", () => {
    for (const lim of [{ ...HOY, evento: { porDia: null, parteDelRegalo: 1 } }, { ...HOY, evento: undefined }] as Limites[]) {
      const m = mesa(lim);
      m.dar(1, 20);
      expect(cuantos(m, 1)).toBe(14);
    }
  });

  it("al que compra después de esperar se le abre en el acto", () => {
    const m = mesa();
    m.llegan(5, T0);
    m.dar(1);
    expect(cuantos(m, 1)).toBe(8);
    expect(m.c.sinLugarParaVender(persona(1), T0 + H, HOY)).toBe(false);
    m.dar(1, 1, "paquete");
    expect(m.dice(1, T0 + H, 1)).toBe("gasta");
    expect(m.sella(1, T0 + H).ok).toBe(true);
  });
});

describe("se sabe antes del toque", () => {
  it("lo que dice el sitio es lo que después contesta el servicio, con cualquier cantidad de premios", () => {
    let esperaron = 0;
    let siguieron = 0;
    for (let vuelta = 1; vuelta <= 15; vuelta++) {
      const azar = azarDe(vuelta * 104_729);
      const m = mesa({ ...HOY, topeGeneral: (12 + azar(24)) * TANDA });
      for (const i of [1, 2, 3, 4]) m.dar(i, 1 + azar(9));
      for (let k = 0; k < 60; k++) {
        const i = 1 + azar(4);
        const ganadores = [1, 1, 10, 30, 45, 60, 200][azar(7)] as number;
        const ahora = T0 + k * 13 * MIN;
        const dijo = m.dice(i, ahora, ganadores);
        const r = m.sella(i, ahora, ganadores);
        expect(puedeSellar(dijo), `vuelta ${vuelta}, sello ${k}: ${dijo}`).toBe(r.ok);
        if (dijo === "tope" && !r.ok && r.motivo === "cupo-cuenta" && r.max === SELLOS_DE_REGALO) esperaron++;
        if (r.ok) siguieron++;
      }
    }
    expect(esperaron).toBeGreaterThan(20);
    expect(siguieron).toBeGreaterThan(200);
  });

  it("también si este sello cuesta más que los del día: la cuenta es la misma antes y después", () => {
    const m = mesa();
    m.llegan(3, T0);
    m.dar(1);
    for (let k = 1; k <= 8; k++) m.sella(1, T0 + k * MIN);
    expect(m.dice(1, T0 + H, 1)).toBe("gasta");
    expect(m.sella(1, T0 + H, 1, 2 * SELLO).ok).toBe(true);
  });

  it("las dos de cortesía pasan a mitad del evento aunque la bolsa esté pasada de su parte, y después dice que no quedan", () => {
    const m = mesa();
    m.llegan(10, T0);
    m.dar(1, 1);
    m.sella(1, T0, 50);
    expect(m.evento(1, T0 + MIN)).toMatchObject({ cortesia: 2, lugar: true });
    expect([1, 2, 3].map((k) => m.sella(1, T0 + k * MIN).ok)).toEqual([true, true, false]);
    expect(m.sella(1, T0 + 4 * MIN)).toMatchObject({ ok: false, motivo: "sin-sorteos" });
  });

  it("con un solo sorteo y la bolsa pasada de su parte, después de las 8 pasan las dos de cortesía, y se dice antes", () => {
    const m = mesa();
    m.dar(1, 1);
    m.llegan(7, T0);
    for (let k = 1; k <= 8; k++) expect(m.sella(1, T0 + k * MIN).ok, `lista ${k}`).toBe(true);
    for (const quedan of [2, 1]) {
      const ahora = T0 + (20 - quedan) * MIN;
      expect(m.evento(1, ahora)).toMatchObject({ cortesia: quedan, tope: { quedan } });
      expect(m.dice(1, ahora, 1)).toBe("cortesia");
      expect(m.c.topeDelDia({ cuenta: "", titular: persona(1) }, ahora, HOY)).toBeNull();
      expect(m.sella(1, ahora).ok).toBe(true);
    }
    // Ya no queda nada: lo que falta es un sorteo, y no esperar.
    expect(m.dice(1, T0 + H, 1)).toBe("no-alcanza");
    expect(m.sella(1, T0 + H)).toMatchObject({ ok: false, motivo: "sin-sorteos" });
  });

  it("si la cortesía le sacaría a otra persona el lugar para abrir su evento, espera con su hora", () => {
    const m = mesa();
    m.dar(1, 1);
    m.dar(2);
    m.llegan(3, T0, 7);
    m.llegan(1, T0, 1, 60);
    for (let k = 1; k <= 8; k++) expect(m.sella(1, T0 + k * MIN).ok, `lista ${k}`).toBe(true);
    expect(m.dice(1, T0 + H, 1)).toBe("tope");
    expect(m.sella(1, T0 + H)).toEqual({ ok: false, motivo: "cupo-cuenta", que: "sellos", max: 8, liberaEn: T0 + MIN + 24 * H });
    for (let k = 1; k <= 2; k++) expect(m.sella(2, T0 + H + k * MIN).ok, `la otra, ${k}`).toBe(true);
  });

  it("con la bolsa tranquila, un solo sorteo alcanza para 8 y las dos de cortesía", () => {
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

  it("lo que le dio una bolsa a una persona no le sirve en la otra", () => {
    const m = mesa();
    const g = Keypair.random().publicKey();
    m.dar(1);
    m.darALaCuenta(g, 5);
    m.unir(g, 1);
    // La general, pasada de su parte. La de la llave, vacía.
    for (let i = 0; i < 9; i++) {
      const otra = Keypair.random().publicKey();
      m.darALaCuenta(otra, 1);
      for (let k = 0; k < 2; k++) expect(m.sellaLaCuenta(otra, T0 + k).ok).toBe(true);
    }
    for (let k = 1; k <= 9; k++) expect(m.sella(1, T0 + k * MIN).ok, `sello ${k}`).toBe(true);
    expect(m.sellaLaCuenta(g, T0 + H)).toMatchObject({ ok: false, motivo: "cupo-cuenta", max: 8 });
    expect(m.sella(1, T0 + H).ok).toBe(true);
  });
});

describe("el ajuste en caliente", () => {
  it("va de 1 a 100, y lo que no se entiende es el de siempre", () => {
    const con = (v?: string) => parteDelRegalo(() => v);
    expect([con(), con("0"), con("101"), con("abc"), con("1"), con("100")]).toEqual([60, 60, 60, 60, 1, 100]);
  });

  it("en 100 puede llenar la bolsa entera, y en 1 nadie pasa de 8", () => {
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

describe("a cuántos les pasa ahora, para el estado", () => {
  const esperan = (m: ReturnType<typeof mesa>, ahora: number) => m.c.esperanPorRegalo(ahora, () => HOY);

  it("cuenta a quien llegó a 8 con su evento a medias, en su bolsa, y deja de contarlo si compra", () => {
    const m = mesa();
    m.dar(1);
    // Con un ensayo de antes, a su evento le queda un lugar.
    m.sella(1, T0 - 14 * H);
    m.llegan(5, T0, 3);
    for (let k = 1; k <= 6; k++) m.sella(1, T0 + k * MIN);
    expect(esperan(m, T0 + H)).toEqual({ esperanLlave: 0, esperanCuentas: 0 });
    m.sella(1, T0 + H);
    expect(esperan(m, T0 + H)).toEqual({ esperanLlave: 1, esperanCuentas: 0 });
    m.dar(1, 1, "paquete");
    expect(esperan(m, T0 + H)).toEqual({ esperanLlave: 0, esperanCuentas: 0 });
  });

  it("quien llenó su evento con los 8 también espera mientras dure: su lista que sigue no entra", () => {
    const m = mesa();
    m.dar(1);
    m.llegan(5, T0, 3);
    for (let k = 1; k <= 8; k++) expect(m.sella(1, T0 + k * MIN).ok).toBe(true);
    expect(m.dice(1, T0 + H, 1)).toBe("tope");
    expect(esperan(m, T0 + H)).toEqual({ esperanLlave: 1, esperanCuentas: 0 });
    expect(esperan(m, T0 + EVENTO_MS + H)).toEqual({ esperanLlave: 0, esperanCuentas: 0 });
  });

  it("con la cuenta de Google, de a dos listas por evento, también se la cuenta", () => {
    const m = mesa({ ...HOY, topeGeneral: 12 * TANDA });
    const g = Keypair.random().publicKey();
    m.darALaCuenta(g, 9);
    for (let k = 1; k <= 8; k++) expect(m.sellaLaCuenta(g, T0 + k * MIN).ok).toBe(true);
    expect(m.c.esperanPorRegalo(T0 + H, () => ({ ...HOY, topeGeneral: 12 * TANDA }))).toEqual({ esperanLlave: 0, esperanCuentas: 1 });
  });

  it("a quien repartió sus 8 entre la llave y su cuenta de Google la cuenta, y una sola vez", () => {
    const m = mesa();
    const g = Keypair.random().publicKey();
    m.dar(1);
    m.unir(g, 1);
    m.llegan(10, T0);
    for (let k = 1; k <= 3; k++) expect(m.sellaLaCuenta(g, T0 + k * MIN).ok).toBe(true);
    for (let k = 4; k <= 8; k++) expect(m.sella(1, T0 + k * MIN).ok).toBe(true);
    expect(m.sella(1, T0 + H)).toMatchObject({ ok: false, motivo: "cupo-cuenta", max: 8 });
    expect(esperan(m, T0 + H)).toEqual({ esperanLlave: 1, esperanCuentas: 0 });
  });

  it("con la bolsa tranquila o sin la regla no cuenta a nadie", () => {
    const m = mesa();
    m.dar(1);
    for (let k = 1; k <= 8; k++) m.sella(1, T0 + k * MIN);
    for (const lim of [HOY, { ...HOY, evento: undefined } as unknown as Limites]) expect(m.c.esperanPorRegalo(T0 + H, () => lim)).toEqual({ esperanLlave: 0, esperanCuentas: 0 });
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

  it("el final cae siempre en un cuarto de hora del reloj, pregunte cuando pregunte, y nunca después del de verdad", () => {
    const finales = new Set([0, 1, 1_000, 59_999, 5 * MIN, 3 * H, 11 * H].map((d) => inicio + d + falta(inicio + d)));
    expect(finales.size).toBe(1);
    const [final] = finales;
    expect((final as number) % CUARTO).toBe(0);
    expect(inicio + EVENTO_MS - (final as number)).toBeGreaterThanOrEqual(0);
    expect(inicio + EVENTO_MS - (final as number)).toBeLessThan(CUARTO);
  });

  it("con el evento ya terminado, un sitio que preguntó una sola vez no dice que entra", () => {
    const m = mesa();
    m.dar(1);
    m.sella(1, inicio);
    const e = m.evento(1, inicio + H);
    if (!e) throw new Error("sin evento");
    const leido = leerEvento(sinLaHoraJusta(e, inicio + H), inicio + H);
    expect(loDeEstaTanda(leido, 4, 1, inicio + EVENTO_MS - 30 * MIN).que).toBe("entra");
    for (const despues of [0, MIN, 12 * MIN]) expect(loDeEstaTanda(leido, 4, 1, inicio + EVENTO_MS + despues).que).toBe("gasta");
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
