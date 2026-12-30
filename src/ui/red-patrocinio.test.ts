import { describe, expect, it } from "vitest";
import { LINEAS_DEL_EVENTO } from "../evento-textos";
import { T } from "../i18n";
import { type DetalleDelPatrocinio, type Diagnostico } from "../stellar/chequeo-red";
import { ErrorPortero, textoDelCupo } from "../stellar/patrocinador";
import { type ContextoDelPanel, panelDe, respuestaDelBoton } from "./red-acciones";

/**
 * El caso 6, `sin-patrocinio`: la red está bien y lo que paga la comisión por la persona no puede. Una sola
 * acción principal en cada situación, y ninguna palabra de saldo, XLM, comisión de red en XLM ni "patrocinio" para
 * quien entró con Google.
 */

const diag = (patrocinio: DetalleDelPatrocinio): Diagnostico => ({
  nivel: "rojo",
  caso: "sin-patrocinio",
  casos: [{ caso: "sin-patrocinio", nivel: "rojo" }],
  red: "mainnet",
  rpc: null,
  pagador: "patrocinado",
  costoXlm: 0.2,
  rojoXlm: 1,
  ms: 300,
  ledger: 1,
  protocolo: 29,
  inclusionP90: 100,
  saldoXlm: null,
  restaurar: false,
  sinInternet: false,
  sinChequeo: false,
  motivo: "x",
  hora: 0,
  patrocinio,
});
const ctx = (o: Partial<ContextoDelPanel> = {}): ContextoDelPanel => ({ red: "mainnet", grifo: false, saldoXlm: null, costoXlm: 0.2, ...o });
const LIBERA = Date.UTC(2026, 11, 1);

describe("sin-patrocinio: una sola acción principal", () => {
  it("se acabó el cupo de la cuenta: seguir sin sello, con el día en que vuelve", () => {
    const p = panelDe(diag({ motivo: "cupo-cuenta", que: "sellos", liberaEn: LIBERA }), ctx());
    expect(p).toMatchObject({ nivel: "rojo", caso: "sin-patrocinio", frase: "errAnchor.porteroCupoSellos", principal: "seguir-sin-sello", bloquea: true, liberaEn: LIBERA });
  });
  it("el servicio no contesta o no puede pagar, sin saldo: volver a probar, y seguir sin sello en chiquito", () => {
    for (const motivo of ["cerrado", "fondo"] as const) {
      const p = panelDe(diag({ motivo }), ctx());
      expect(p).toMatchObject({ frase: "errAnchor.porteroFondo", principal: "reintentar", secundarias: ["seguir-sin-sello"], bloquea: true });
      expect(p.reintentaSola).toBe(false);
    }
  });
  it("el servicio no contesta o no puede pagar, con saldo: volver a probar es la principal y sellar con la propia queda en chiquito", () => {
    for (const motivo of ["cerrado", "fondo"] as const) {
      const p = panelDe(diag({ motivo }), ctx({ saldoXlm: 50 }));
      expect(p).toMatchObject({ frase: "errAnchor.porteroFondo", principal: "reintentar", secundarias: ["sellar-con-mi-cuenta", "seguir-sin-sello"], bloquea: true, cargaPrevia: false });
    }
  });
  it("la cuenta no es de las que se cubren: seguir sin sello, y sellar con la propia si puede", () => {
    expect(panelDe(diag({ motivo: "ajena" }), ctx())).toMatchObject({ frase: "errAnchor.porteroAjena", principal: "seguir-sin-sello" });
    expect(panelDe(diag({ motivo: "ajena" }), ctx({ saldoXlm: 50 }))).toMatchObject({ frase: "errAnchor.porteroAjenaPropia", principal: "sellar-con-mi-cuenta", secundarias: ["seguir-sin-sello"] });
    expect(panelDe(diag({ motivo: "ajena" }), ctx({ red: "testnet", grifo: true }))).toMatchObject({ frase: "errAnchor.porteroAjenaPropia", principal: "sellar-con-mi-cuenta", secundarias: ["seguir-sin-sello"], cargaPrevia: true });
  });
  it("motivo de la cuenta con saldo o grifo: sellar con la propia sigue siendo la principal, como hasta ahora", () => {
    expect(panelDe(diag({ motivo: "cupo-cuenta", que: "sellos", liberaEn: LIBERA }), ctx({ saldoXlm: 50 })).principal).toBe("sellar-con-mi-cuenta");
    expect(panelDe(diag({ motivo: "cupo-cuenta", que: "sellos", liberaEn: LIBERA }), ctx({ red: "testnet", grifo: true }))).toMatchObject({ principal: "sellar-con-mi-cuenta", secundarias: ["seguir-sin-sello"], cargaPrevia: true });
  });
  it("en testnet, con el grifo y el servicio caído: volver a probar es la principal y cargar saldo de prueba queda en chiquito", () => {
    expect(panelDe(diag({ motivo: "cerrado" }), ctx({ red: "testnet", grifo: true }))).toMatchObject({ principal: "reintentar", secundarias: ["sellar-con-mi-cuenta", "seguir-sin-sello"], cargaPrevia: true });
    expect(panelDe(diag({ motivo: "fondo" }), ctx({ red: "testnet", grifo: true, saldoXlm: 50 }))).toMatchObject({ principal: "reintentar", secundarias: ["sellar-con-mi-cuenta", "seguir-sin-sello"], cargaPrevia: false });
  });
  it("el botón de la red no repite 'Hoy no se puede sellar' delante de estas frases", () => {
    const d = diag({ motivo: "fondo" });
    expect(respuestaDelBoton(d, panelDe(d, ctx()))).toEqual({ clave: "errAnchor.porteroFondo", nivel: "rojo" });
  });
});

const PROHIBIDAS = /saldo|balance|XLM|\bfee\b|patrocin|sponsor|lumens?|stroop/i;

describe("los textos nuevos", () => {
  const claves = ["errAnchor.porteroCupoSellos", "errAnchor.porteroCupoSorteos", "errAnchor.porteroFondo", "errAnchor.porteroFondoSorteo", "errAnchor.porteroAjena", "errAnchor.porteroAjenaPropia", "errAnchor.cupoPronto", "cupoQuedan", "cupoQueda1", "cupoCero", "sortearPropio", "sorteoMasTarde", "tmPatrocinio", "prPatrocinioNota", "txCubriendo"];

  it("están en español y en inglés", () => {
    for (const k of claves) {
      expect(typeof T.es[k], `es ${k}`).toBe("string");
      expect(typeof T.en[k], `en ${k}`).toBe("string");
    }
  });
  it("no dicen saldo, XLM, fee ni patrocinio, ni llevan el punto medio", () => {
    for (const k of claves) for (const l of ["es", "en"] as const) {
      const v = String(T[l][k]);
      expect(v, `${l} ${k}`).not.toMatch(PROHIBIDAS);
      expect(v, `${l} ${k}`).not.toContain("·");
    }
  });
  it("la frase del servicio caído dice que se puede volver a probar en un momento", () => {
    expect(String(T.es["errAnchor.porteroFondo"])).toContain("Probá en unos minutos");
    expect(String(T.en["errAnchor.porteroFondo"])).toContain("Try again in a while");
  });
  it("las frases con día llevan el hueco {fecha} y nunca culpan a la persona", () => {
    for (const l of ["es", "en"] as const) {
      expect(String(T[l]["errAnchor.porteroCupoSellos"])).toContain("{fecha}");
      expect(String(T[l]["errAnchor.porteroCupoSorteos"])).toContain("{fecha}");
      expect(String(T[l]["cupoCero"])).toContain("{fecha}");
    }
  });
  it("con una cuenta de Google en mainnet, ninguna respuesta del portero muestra saldo ni XLM", async () => {
    const { errorKey } = await import("../stellar/errores");
    const respuestas = [
      new ErrorPortero("cupo-cuenta", 429, { que: "sellos", liberaEn: LIBERA, max: 20 }),
      new ErrorPortero("cupo-cuenta", 429, { que: "sorteos", liberaEn: LIBERA, max: 40 }),
      new ErrorPortero("fondo", 503, { detalle: "txInsufficientBalance" }),
      new ErrorPortero("apagado", 503),
      new ErrorPortero("no-permitida", 400, { razon: "firma" }),
      new ErrorPortero("cuenta-ajena", 403),
      new ErrorPortero("cerrado", 0),
    ];
    for (const e of respuestas) for (const l of ["es", "en"] as const) {
      const clave = errorKey(e);
      expect(clave).toMatch(/^portero/);
      expect(String(T[l]["errAnchor." + clave]), `${l} ${clave}`).not.toMatch(PROHIBIDAS);
    }
  });
});

describe("el servicio no tiene lugar hoy para otro sorteo", () => {
  const evento = { prendida: true, horas: 12, tandas: 2, premios: 50, abierto: null, usa: [{ hasta: 50, usa: 1 }, { hasta: 300, usa: 2 }], cortesia: 0, lugar: false, tope: { quedan: 9, max: 12, vuelve: null as number | null } };
  const estado = (e: typeof evento | null, acceso = true) => ({
    rige: "portero" as const,
    cupo: { sellos: { usados: 0, max: 100, quedan: 9 }, sorteos: { usados: 0, max: 100, quedan: 100 }, liberaEn: LIBERA },
    oficial: { acceso, sorteos: { quedan: 5, proximoVence: null }, ...(e ? { evento: e } : {}) },
  });

  it("se sabe antes del toque, y dice eso y no que el servicio no contesta", async () => {
    const { patrocinioQueFrena } = await import("./red-acciones");
    expect(patrocinioQueFrena(estado(evento), true)).toEqual({ motivo: "sin-lugar" });
    // Con lugar, sin la cuenta por evento, sin acceso o sin el cobro por uso, como siempre. El tope de la persona, que tiene hora, lo dice la compuerta.
    for (const e of [estado({ ...evento, lugar: true }), estado(null), estado(evento, false), estado({ ...evento, tope: { quedan: 0, max: 12, vuelve: Date.now() + 3_600_000 } })]) expect(patrocinioQueFrena(e, true)).toBeNull();
    expect(patrocinioQueFrena(estado(evento))).toBeNull();
    // Si uno con otros premios todavía entra en el de hoy, la caja no frena a todos: el que no entra lo frena su propia línea.
    const enElDeHoy = { ...evento, lugar: true, abierto: { termina: Date.now() + 3_600_000, lleva: 1, quedan: 1 }, usa: [{ hasta: 10, usa: 0 }, { hasta: 50, usa: 1, espera: true as const }, { hasta: 300, usa: 2, espera: true as const }] };
    expect(patrocinioQueFrena(estado(enElDeHoy as never), true)).toBeNull();
  });

  it("con el tope del día lleno, la caja dice a qué hora vuelve y su botón lleva a Prueba: nunca solo Seguir sin sello", async () => {
    const { patrocinioQueFrena } = await import("./red-acciones");
    const vuelve = Date.now() + 3_600_000;
    // Así lo manda el servicio: sin ningún sello, con la hora en que vuelve y eventos de sobra.
    const lleno = estado({ ...evento, lugar: true, tope: { quedan: 0, max: 12, vuelve } });
    lleno.cupo = { ...lleno.cupo, sellos: { usados: 12, max: 12, quedan: 0 }, liberaEn: vuelve };
    const frena = patrocinioQueFrena(lleno, true);
    expect(frena).toEqual({ motivo: "cupo-cuenta", que: "sellos", liberaEn: vuelve, porEvento: true });
    expect(panelDe(diag(frena as DetalleDelPatrocinio), ctx({ cobroPorUso: true, sinPagoPropio: true }))).toMatchObject({ frase: "errAnchor.porteroCupoSellos", principal: "en-prueba", secundarias: [], bloquea: true, liberaEn: vuelve });
    // Con un servicio que cuenta sorteos, como siempre.
    const { evento: _sin, ...oficial } = lleno.oficial as { acceso: boolean; sorteos: { quedan: number; proximoVence: null }; evento?: unknown };
    const deAntes = patrocinioQueFrena({ ...lleno, oficial }, true);
    expect(deAntes).toEqual({ motivo: "cupo-cuenta", que: "sellos", liberaEn: vuelve });
    expect(panelDe(diag(deAntes as DetalleDelPatrocinio), ctx({ cobroPorUso: true, sinPagoPropio: true }))).toMatchObject({ principal: "seguir-sin-sello" });
  });

  it("la tecla lleva a Prueba, y volver a probar queda al lado", () => {
    const d = diag({ motivo: "sin-lugar" });
    const p = panelDe(d, ctx({ red: "mainnet", cobroPorUso: true, sinPagoPropio: true }));
    expect(p).toMatchObject({ frase: "errAnchor.porteroSinLugar", principal: "en-prueba", secundarias: ["reintentar"], bloquea: true });
    expect(respuestaDelBoton(d, p)).toEqual({ clave: "errAnchor.porteroSinLugar", nivel: "rojo" });
    expect([T.es, T.en].map((x) => x["errAnchor.porteroSinLugar"])).toEqual([LINEAS_DEL_EVENTO.es.sinLugar, LINEAS_DEL_EVENTO.en.sinLugar]);
  });
});

describe("lo que el portero dice antes de apretar, con el cobro por uso del modo Oficial", () => {
  // Con el bloque `oficial`, los sellos que quedan son lo menor entre el mes y los sorteos oficiales (servicio.ts): cero no
  // siempre es el tope del mes.
  const conOficial = (sellos: number, oficial: { acceso: boolean; quedan: number | null }) => ({
    rige: "portero" as const,
    cupo: { sellos: { usados: 0, max: 100, quedan: sellos }, sorteos: { usados: 0, max: 100, quedan: 100 }, liberaEn: LIBERA },
    oficial: { acceso: oficial.acceso, sorteos: oficial.quedan === null ? null : { quedan: oficial.quedan, proximoVence: null } },
  });

  it("sin acceso al modo Oficial no es el tope del mes: no frena, lo resuelve la compuerta del sello (la caja del cupón)", async () => {
    const { patrocinioQueFrena } = await import("./red-acciones");
    expect(patrocinioQueFrena(conOficial(0, { acceso: false, quedan: 0 }), true)).toBeNull();
    expect(patrocinioQueFrena(conOficial(0, { acceso: false, quedan: null }), true)).toBeNull();
  });
  it("con acceso y sin sorteos oficiales tampoco: lo resuelve «Se te acabaron»", async () => {
    const { patrocinioQueFrena } = await import("./red-acciones");
    expect(patrocinioQueFrena(conOficial(0, { acceso: true, quedan: 0 }), true)).toBeNull();
    expect(patrocinioQueFrena(conOficial(0, { acceso: true, quedan: null }), true)).toBeNull();
  });
  it("con sorteos de sobra, cero sellos sí es el tope del mes", async () => {
    const { patrocinioQueFrena } = await import("./red-acciones");
    expect(patrocinioQueFrena(conOficial(0, { acceso: true, quedan: 5 }), true)).toEqual({ motivo: "cupo-cuenta", que: "sellos", liberaEn: LIBERA });
    expect(patrocinioQueFrena(conOficial(3, { acceso: true, quedan: 5 }), true)).toBeNull();
  });
  it("con el cobro por uso apagado (VITE_ALTA sin prender), una cuenta sin acceso o sin sorteos sigue frenada como antes", async () => {
    // Sin el cobro por uso no corre la compuerta del acceso: si esto no frena, la cuenta firma un sello que el portero
    // rechaza, y esa firma cuesta igual.
    const { patrocinioQueFrena } = await import("./red-acciones");
    const tope = { motivo: "cupo-cuenta", que: "sellos", liberaEn: LIBERA };
    for (const o of [{ acceso: false, quedan: 0 }, { acceso: false, quedan: null }, { acceso: true, quedan: 0 }, { acceso: true, quedan: null }, { acceso: true, quedan: 5 }]) {
      expect(patrocinioQueFrena(conOficial(0, o), false), JSON.stringify(o)).toEqual(tope);
      expect(patrocinioQueFrena(conOficial(0, o)), `${JSON.stringify(o)} sin decir`).toEqual(tope);
    }
    expect(patrocinioQueFrena(conOficial(3, { acceso: true, quedan: 5 }), false)).toBeNull();
  });
  it("sin el bloque oficial (Prueba, o sin cobro por uso), como siempre", async () => {
    const { patrocinioQueFrena } = await import("./red-acciones");
    const { oficial: _o, ...sinOficial } = conOficial(0, { acceso: false, quedan: 0 });
    expect(patrocinioQueFrena(sinOficial)).toEqual({ motivo: "cupo-cuenta", que: "sellos", liberaEn: LIBERA });
    expect(patrocinioQueFrena({ ...sinOficial, cupo: { ...sinOficial.cupo, sellos: { usados: 2, max: 20, quedan: 18 } } })).toBeNull();
    expect(patrocinioQueFrena({ rige: "cerrado", motivo: "sin-respuesta" })).toEqual({ motivo: "cerrado" });
    expect(patrocinioQueFrena({ rige: "pollar", configurado: true })).toBeNull();
  });
});

describe("nunca un sello que no se puede grabar: sin sorteos del mes, frena antes de apretar (#625)", () => {
  const porSorteos = (sellos: number, sorteos: { max: number; quedan: number }) => ({
    rige: "portero" as const,
    cupo: { sellos: { usados: 20 - sellos, max: 20, quedan: sellos }, sorteos: { usados: sorteos.max - sorteos.quedan, max: sorteos.max, quedan: sorteos.quedan }, liberaEn: LIBERA },
  });

  it("con sellos y sin sorteos frena, en Prueba y en Oficial, con o sin el cobro por uso", async () => {
    const { patrocinioQueFrena } = await import("./red-acciones");
    const tope = { motivo: "cupo-cuenta", que: "sorteos", liberaEn: LIBERA };
    expect(patrocinioQueFrena(porSorteos(3, { max: 40, quedan: 0 }))).toEqual(tope);
    expect(patrocinioQueFrena(porSorteos(3, { max: 40, quedan: 0 }), true)).toEqual(tope);
    const conOficial = { ...porSorteos(3, { max: 20, quedan: 0 }), oficial: { acceso: true, sorteos: { quedan: 3, proximoVence: null } } };
    expect(patrocinioQueFrena(conOficial, true)).toEqual(tope);
  });
  it("con sorteos que alcanzan no frena", async () => {
    const { patrocinioQueFrena } = await import("./red-acciones");
    expect(patrocinioQueFrena(porSorteos(3, { max: 40, quedan: 1 }))).toBeNull();
  });
  it("un cupo de sorteos que el portero no mandó (max en cero) no es un cupo de cero", async () => {
    const { patrocinioQueFrena } = await import("./red-acciones");
    expect(patrocinioQueFrena(porSorteos(3, { max: 0, quedan: 0 }))).toBeNull();
  });
  it("la caja dice que se usaron los sorteos del mes, con el día en que vuelven, y no ofrece sellar igual", () => {
    const p = panelDe(diag({ motivo: "cupo-cuenta", que: "sorteos", liberaEn: LIBERA }), ctx());
    expect(p).toMatchObject({ nivel: "rojo", frase: "errAnchor.porteroCupoSellos", principal: "seguir-sin-sello", bloquea: true, liberaEn: LIBERA });
  });
});

describe("la línea del cupo", () => {
  const portero = (quedan: number) => ({ rige: "portero" as const, cupo: { sellos: { usados: 20 - quedan, max: 20, quedan }, sorteos: { usados: 0, max: 40, quedan: 40 }, liberaEn: LIBERA } });
  const decir = (l: "es" | "en") => (k: string): string => String(T[l][k]);

  it("cuenta los que quedan, en singular y en plural", () => {
    expect(textoDelCupo(portero(18), "es", decir("es"))).toBe("Te quedan 18 sorteos gratis este mes.");
    expect(textoDelCupo(portero(1), "es", decir("es"))).toBe("Te queda 1 sorteo gratis este mes.");
    expect(textoDelCupo(portero(18), "en", decir("en"))).toBe("You have 18 free draws left this month.");
    expect(textoDelCupo(portero(1), "en", decir("en"))).toBe("You have 1 free draw left this month.");
  });
  it("con 0 dice cuándo vuelve", () => {
    expect(textoDelCupo(portero(0), "es", decir("es"))).toBe("Ya usaste los sorteos gratis de este mes. Vuelven el 1 de diciembre.");
    expect(textoDelCupo(portero(0), "en", decir("en"))).toBe("You've used this month's free draws. They're back on December 1.");
  });
  it("no dice nada si no paga el portero", () => {
    expect(textoDelCupo(null, "es", decir("es"))).toBeNull();
    expect(textoDelCupo({ rige: "pollar", configurado: true }, "es", decir("es"))).toBeNull();
    expect(textoDelCupo({ rige: "cerrado", motivo: "apagado" }, "es", decir("es"))).toBeNull();
  });
});
