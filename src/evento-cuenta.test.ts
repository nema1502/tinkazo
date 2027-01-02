import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type EventoDeHoy, MARGEN_DEL_CIERRE_MS, cuandoPreguntar, despuesDeSellar, hablaDeEventos, leerEvento, leerNumerosDelEvento, loDeEstaTanda, proximoCambio, puedeSellar } from "./evento-cuenta";
import { LINEAS_DEL_EVENTO, PALABRAS_DEL_EVENTO, PALABRAS_SIN_VENTA, hablarDeEventos, teclaDelMes } from "./evento-textos";
import { T } from "./i18n";
import { decidirAcceso, sorteosDelSello } from "./stellar/acceso-oficial";
import type { EstadoDelPatrocinio } from "./stellar/patrocinador";
import { pintarLaTecla } from "./ingreso/tecla";
import { CON_EVENTOS, TEXTOS_DEL_INGRESO, textoDelIngreso } from "./ingreso/textos";
import { SUMAR_CON_EVENTOS, TEXTOS_SUMAR, textoDeSumar } from "./sumar-textos";
import { CON_EVENTOS_LLAVE, TEXTOS_LLAVE } from "./llave/textos";
import { conCuandoVuelve, cuandoVuelve } from "./evento-cuando";
import { lineaDeHoy, lineaDelSiguiente, loDelEstado } from "./ui/evento-de-hoy";

/** Si la compra está a la vista: con ella apagada, ningún texto ofrece sumar. */
const pago = vi.hoisted(() => ({ prendido: true }));
vi.mock("./stellar/alta-config", async (orig) => ({ ...(await orig<typeof import("./stellar/alta-config")>()), altaPagoActivo: () => pago.prendido }));
beforeEach(() => void (pago.prendido = true));

const H = 3_600_000;
const AHORA = new Date(2026, 11, 19, 19, 0, 0).getTime();
/** Lo que manda el servicio con un evento de una hora que ya lleva una tanda de 10 premios. */
const DEL_SERVICIO = {
  prendida: true,
  horas: 12,
  tandas: 8,
  premios: 50,
  abierto: { faltaMs: 11 * H, lleva: 1, quedan: 7 },
  usa: [
    { hasta: 40, usa: 0 },
    { hasta: 290, usa: 1 },
    { hasta: 300, usa: 2 },
  ],
  cortesia: 2,
  tope: { quedan: 11, max: 12, faltaMs: null },
};
const leido = (x: Partial<typeof DEL_SERVICIO> | Record<string, unknown> = {}): EventoDeHoy => {
  const e = leerEvento({ ...DEL_SERVICIO, ...x }, AHORA);
  if (!e) throw new Error("no se leyó");
  return e;
};
const SIN_ABIERTO = { abierto: null, usa: [{ hasta: 50, usa: 1 }, { hasta: 300, usa: 2 }], cortesia: 0, tope: { quedan: 12, max: 12, faltaMs: null } };

describe("lo que dijo el servicio del evento de hoy", () => {
  it("se lee con las horas en el reloj de este aparato", () => {
    expect(leido()).toMatchObject({ abierto: { termina: AHORA + 11 * H, lleva: 1, quedan: 7 }, tope: { vuelve: null } });
    expect(leido({ tope: { quedan: 0, max: 12, faltaMs: H } }).tope.vuelve).toBe(AHORA + H);
  });

  it("lo que falta o no se entiende es null, y vale la regla de antes", () => {
    for (const x of [undefined, null, "1", {}, { ...DEL_SERVICIO, usa: [] }, { ...DEL_SERVICIO, usa: [{ hasta: 50, usa: 1 }, { hasta: 50, usa: 2 }] }, { ...DEL_SERVICIO, usa: [null] }, { ...DEL_SERVICIO, abierto: { faltaMs: -1, lleva: 1, quedan: 1 } }, { ...DEL_SERVICIO, tope: null }, { ...DEL_SERVICIO, cortesia: 1.5 }, { ...DEL_SERVICIO, abierto: undefined }]) {
      expect(leerEvento(x, AHORA), JSON.stringify(x)).toBeNull();
    }
  });
});

describe("lo que hace el sorteo que se está armando", () => {
  it("sin la cuenta por evento, cada uno gasta lo de siempre", () => {
    for (let premios = 1; premios <= 300; premios++) {
      const usa = sorteosDelSello(premios);
      expect(loDeEstaTanda(null, usa, premios, AHORA)).toEqual({ que: "gasta", usa });
      expect(loDeEstaTanda(null, usa - 1, premios, AHORA)).toEqual({ que: "no-alcanza", usa });
    }
  });

  it("entra en el de hoy aunque no quede ninguno, y si no entra gasta lo que dijo el servicio", () => {
    expect(loDeEstaTanda(leido(), 0, 40, AHORA)).toEqual({ que: "entra", usa: 0 });
    expect(loDeEstaTanda(leido(), 1, 41, AHORA)).toEqual({ que: "gasta", usa: 1 });
    expect(loDeEstaTanda(leido(), 3, 300, AHORA)).toEqual({ que: "gasta", usa: 2 });
    expect(loDeEstaTanda(leido(), 0, 41, AHORA)).toEqual({ que: "cortesia", usa: 0 });
    expect(loDeEstaTanda(leido({ cortesia: 0 }), 0, 41, AHORA)).toEqual({ que: "no-alcanza", usa: 1 });
    expect(loDeEstaTanda(leido(SIN_ABIERTO), 0, 1, AHORA)).toEqual({ que: "no-alcanza", usa: 1 });
  });

  it("unos minutos antes de que termine ya dice que abre otro: nunca promete uno que se cierra", () => {
    const e = leido();
    const cierre = AHORA + 11 * H - MARGEN_DEL_CIERRE_MS;
    expect(loDeEstaTanda(e, 2, 1, cierre - 1).que).toBe("entra");
    expect(loDeEstaTanda(e, 2, 1, cierre)).toEqual({ que: "gasta", usa: 1 });
    // En el que ya terminó no entra nada.
    expect(loDeEstaTanda(e, 0, 1, cierre + MARGEN_DEL_CIERRE_MS).que).toBe("no-alcanza");
  });

  it("en esos minutos, sin ninguno que alcance para otro, dice que entra si sella ahora: lo mismo que hace el toque", () => {
    const e = leido({ cortesia: 0 });
    const cierre = AHORA + 11 * H - MARGEN_DEL_CIERRE_MS;
    const l = (quedan: number, premios: number, cuando = cierre) => ({ quedan, porEvento: true, ...loDeEstaTanda(e, quedan, premios, cuando), abierto: e.abierto, tope: e.tope });
    expect(loDeEstaTanda(e, 0, 1, cierre)).toEqual({ que: "entra", usa: 0, porCerrar: true });
    expect(lineaDeHoy(l(0, 1), 1, "es", cierre)).toEqual({ entera: "Tu evento de hoy está por terminar. Este sorteo entra solo si sellás ahora.", corta: "Entra solo si sellás ahora" });
    expect(lineaDeHoy(l(0, 1), 1, "en", cierre)?.corta).toBe("Fits only if you seal now");
    // Del premio que sigue no promete nada, y con el evento cerrado la página se entera.
    expect(lineaDelSiguiente(l(0, 1), "es")).toBeNull();
    expect(proximoCambio(l(0, 1), cierre)).toBe(cierre + MARGEN_DEL_CIERRE_MS);
    // Con uno, más de 50 premios entra en el de hoy y gasta ese: se dicen las dos cosas.
    expect(loDeEstaTanda(e, 1, 60, cierre)).toEqual({ que: "gasta", usa: 1, porCerrar: true });
    expect(lineaDeHoy(l(1, 60), 60, "es", cierre)).toEqual({ entera: "Tu evento de hoy está por terminar. Este sorteo entra solo si sellás ahora, y usa el último que te queda.", corta: "Usa tu último evento" });
    // El que no entra ni así, y el que se frena por otra cosa, quedan igual.
    expect(loDeEstaTanda(e, 0, 41, cierre)).toEqual({ que: "no-alcanza", usa: 1 });
    expect(loDeEstaTanda({ ...e, lugar: false }, 0, 1, cierre).que).toBe("sin-lugar");
  });

  it("con el tope de la persona lleno no sella, hasta la hora en que vuelve", () => {
    const e = leido({ tope: { quedan: 0, max: 12, faltaMs: H } });
    expect(loDeEstaTanda(e, 5, 1, AHORA).que).toBe("tope");
    expect(puedeSellar("tope")).toBe(false);
    expect(loDeEstaTanda(e, 5, 1, AHORA + H).que).toBe("entra");
  });

  it("la compuerta del toque no usa ese margen: un sello que el servicio deja pasar, sale", () => {
    const e = leido({ abierto: { faltaMs: MARGEN_DEL_CIERRE_MS / 2, lleva: 1, quedan: 7 }, cortesia: 0 });
    expect(loDeEstaTanda(e, 5, 1, AHORA)).toEqual({ que: "gasta", usa: 1 });
    expect(loDeEstaTanda(e, 5, 1, AHORA, 0).que).toBe("entra");
    expect(loDeEstaTanda(e, 0, 1, AHORA, 0)).toEqual({ que: "entra", usa: 0 });
    expect(loDeEstaTanda(e, 0, 1, AHORA + MARGEN_DEL_CIERRE_MS / 2, 0).que).toBe("no-alcanza");
    const estado = (evento: EventoDeHoy) => ({ rige: "portero", oficial: { acceso: true, sorteos: { quedan: 0, proximoVence: null }, evento } }) as unknown as EstadoDelPatrocinio;
    const ya = Date.now();
    expect(decidirAcceso(estado({ ...e, abierto: { termina: ya + 60_000, lleva: 1, quedan: 7 } }), "sello", 1)).toEqual({ que: "sigue" });
    expect(decidirAcceso(estado({ ...e, abierto: { termina: ya - 1, lleva: 1, quedan: 7 } }), "sello", 1)).toMatchObject({ que: "sin-sorteos" });
  });

  it("la cortesía es solo para un sello de hasta 50 premios, como en el servicio", () => {
    const lleno = leido({ usa: [{ hasta: 250, usa: 1 }, { hasta: 300, usa: 2 }] });
    expect(loDeEstaTanda(lleno, 0, 50, AHORA)).toEqual({ que: "cortesia", usa: 0 });
    expect(loDeEstaTanda(lleno, 0, 51, AHORA)).toEqual({ que: "no-alcanza", usa: 1 });
    expect(loDeEstaTanda(lleno, 1, 300, AHORA)).toEqual({ que: "no-alcanza", usa: 2 });
  });

  it("lee si el tope que se llenó es el de los sorteos gratis, y un servicio que no lo dice no lo cambia", () => {
    const con = (tope: Record<string, unknown>) => leerEvento({ prendida: true, horas: 12, tandas: 8, premios: 50, abierto: null, usa: [{ hasta: 300, usa: 1 }], cortesia: 0, lugar: true, tope: { quedan: 0, max: 8, faltaMs: 60_000, ...tope } }, AHORA)?.tope;
    expect(con({ deRegalo: true })).toEqual({ quedan: 0, max: 8, vuelve: AHORA + 60_000, deRegalo: true });
    expect(con({})).toEqual({ quedan: 0, max: 8, vuelve: AHORA + 60_000 });
  });

  it("vuelve a preguntar un cuarto de hora antes del final que le dijeron, también si esa hora pasó sin haber leído de nuevo", () => {
    const abierto = leido().abierto;
    const cuando = AHORA + 11 * H - 15 * 60_000;
    expect([cuandoPreguntar(abierto, AHORA), cuandoPreguntar(abierto, cuando - 1)]).toEqual([cuando, cuando]);
    expect([cuandoPreguntar(abierto, cuando), cuandoPreguntar(null, AHORA)]).toEqual([null, null]);
  });

  it("sin lugar hoy en el servicio se dice antes del toque, se frena antes de la firma y no manda a sumar", () => {
    const e = leido({ lugar: false });
    expect(loDeEstaTanda(e, 5, 1, AHORA).que).toBe("sin-lugar");
    expect(puedeSellar("sin-lugar")).toBe(false);
    // El que no lo manda no frena, y el tope de la persona, que tiene hora, se dice primero.
    expect([leido().lugar, leido({ lugar: true }).lugar]).toEqual([true, true]);
    expect(loDeEstaTanda(leido({ lugar: false, tope: { quedan: 0, max: 12, faltaMs: H } }), 5, 1, AHORA).que).toBe("tope");
    const estado = { rige: "portero", oficial: { acceso: true, sorteos: { quedan: 5, proximoVence: null }, evento: { ...e, abierto: null } } } as unknown as EstadoDelPatrocinio;
    expect(decidirAcceso(estado, "sello", 1)).toEqual({ que: "cerrado", motivo: "sin-lugar" });
    expect(decidirAcceso(estado, "sorteo")).toEqual({ que: "sigue" });
    const l = { quedan: 5, porEvento: true, ...loDeEstaTanda(e, 5, 1, AHORA), abierto: e.abierto, tope: e.tope };
    expect(lineaDeHoy(l, 1, "es", AHORA)).toEqual({ entera: "Hoy ya hubo muchos sorteos y ahora no entra otro. Probá más tarde o sorteá en Prueba.", corta: "Ahora no entra, probá más tarde" });
    expect(lineaDelSiguiente(l, "es")).toBeNull();
  });

  it("dice cuándo cambia solo: al cerrarse el evento de hoy o al volver el tope", () => {
    const de = (e: EventoDeHoy, quedan = 5) => proximoCambio({ ...loDeEstaTanda(e, quedan, 1, AHORA), abierto: e.abierto, tope: e.tope }, AHORA);
    expect(de(leido())).toBe(AHORA + 11 * H - MARGEN_DEL_CIERRE_MS);
    expect(de(leido({ tope: { quedan: 0, max: 12, faltaMs: H } }))).toBe(AHORA + H);
    expect(de(leido(SIN_ABIERTO))).toBeNull();
    expect(proximoCambio(null, AHORA)).toBeNull();
  });

  it("con la regla recién apagada, el evento que ya estaba abierto sigue sin gastar y lo demás se cuenta en sorteos", () => {
    const e = leido({ prendida: false, usa: [{ hasta: 40, usa: 0 }, { hasta: 50, usa: 1 }, { hasta: 300, usa: 2 }], cortesia: 0 });
    expect(loDeEstaTanda(e, 0, 10, AHORA)).toEqual({ que: "entra", usa: 0 });
    expect(despuesDeSellar(e, 3, 45, AHORA)).toMatchObject({ quedan: 2, evento: { abierto: e.abierto, usa: e.usa, tope: { quedan: 10 } } });
    const l = (premios: number) => ({ quedan: 3, porEvento: e.prendida, ...loDeEstaTanda(e, 3, premios, AHORA), abierto: e.abierto, tope: e.tope });
    expect(lineaDeHoy(l(10), 10, "es", AHORA)?.corta).toBe("Entra en tu evento de hoy");
    expect(lineaDeHoy(l(45), 45, "es", AHORA)).toBeNull();
    expect(lineaDelSiguiente(l(1), "es")).toBe("El premio que sigue entra en tu evento de hoy. No gasta otro.");
    expect(lineaDelSiguiente(l(45), "es")).toBeNull();
  });

  it("los números de la regla se leen de una sola forma: a medias no valen", () => {
    const regla = { horas: 12, tandas: 8, tandasSinLlave: 2, premios: 50 };
    expect(leerNumerosDelEvento({ ...regla, otra: 1 })).toEqual(regla);
    for (const x of [undefined, null, {}, true, { ...regla, tandas: 0 }, { ...regla, premios: 301 }, { ...regla, horas: "12" }]) expect(leerNumerosDelEvento(x), JSON.stringify(x)).toBeNull();
  });

  it("después de un sello, lo leído queda como lo va a decir el servicio", () => {
    const { evento: primero, quedan } = despuesDeSellar(leido(SIN_ABIERTO), 5, 10, AHORA);
    expect(quedan).toBe(4);
    expect(primero).toMatchObject({ abierto: { termina: AHORA + 12 * H, lleva: 1, quedan: 7 }, usa: [{ hasta: 40, usa: 0 }, { hasta: 50, usa: 1 }, { hasta: 300, usa: 2 }], tope: { quedan: 11 } });
    const segundo = despuesDeSellar(primero, 4, 40, AHORA + H);
    expect(segundo.quedan).toBe(4);
    expect(segundo.evento).toMatchObject({ abierto: { termina: AHORA + 12 * H, lleva: 2, quedan: 6 }, usa: [{ hasta: 50, usa: 1 }, { hasta: 300, usa: 2 }] });
    const grande = despuesDeSellar(leido(SIN_ABIERTO), 5, 60, AHORA);
    expect([grande.quedan, grande.evento.usa]).toEqual([3, [{ hasta: 240, usa: 0 }, { hasta: 300, usa: 2 }]]);
  });

  it("el que pasa de 50 premios sigue siendo el mismo evento: gasta uno más y no abre otro de 12 horas", () => {
    const r = despuesDeSellar(leido(), 3, 60, AHORA);
    expect(r).toMatchObject({ quedan: 2, evento: { abierto: { termina: AHORA + 11 * H, lleva: 2, quedan: 6 } } });
    // De los 300, van 10 y 60.
    expect(r.evento.usa).toEqual([{ hasta: 230, usa: 0 }, { hasta: 300, usa: 2 }]);
  });

  it("el de cortesía no gasta, no abre ningún evento y deja una menos", () => {
    const e = leido();
    const r = despuesDeSellar(e, 0, 41, AHORA);
    expect(r).toEqual({ quedan: 0, evento: { ...e, abierto: { termina: AHORA + 11 * H, lleva: 2, quedan: 7 }, cortesia: 1, tope: { ...e.tope, quedan: 10 } } });
    const segundo = despuesDeSellar(r.evento, 0, 41, AHORA + H);
    expect(loDeEstaTanda(segundo.evento, 0, 41, AHORA + H).que).toBe("no-alcanza");
    expect(loDeEstaTanda(segundo.evento, 0, 5, AHORA + H).que).toBe("entra");
  });

  it("en los últimos minutos entró en el de hoy, y recién cerrado no inventa uno nuevo", () => {
    const e = leido();
    const cierre = AHORA + 11 * H;
    expect(despuesDeSellar(e, 2, 5, cierre - 60_000)).toMatchObject({ quedan: 2, evento: { abierto: { termina: cierre, lleva: 2 } } });
    expect(despuesDeSellar(e, 2, 5, cierre + 1000)).toEqual({ quedan: 2, evento: { ...e, tope: { ...e.tope, quedan: 10 } } });
    expect(despuesDeSellar(e, 2, 5, cierre + MARGEN_DEL_CIERRE_MS)).toMatchObject({ quedan: 1, evento: { abierto: { termina: cierre + MARGEN_DEL_CIERRE_MS + 12 * H, lleva: 1 } } });
  });
});

describe("lo que se dice junto a la tecla", () => {
  const dice = (e: EventoDeHoy, quedan: number, premios: number, l: "es" | "en" = "es") => lineaDeHoy({ quedan, porEvento: true, ...loDeEstaTanda(e, quedan, premios, AHORA), abierto: e.abierto, tope: e.tope }, premios, l, AHORA);

  it("el primero dice cuántos usa, el que entra dice que no gasta y el que no entra dice que abre otro", () => {
    expect(dice(leido(SIN_ABIERTO), 5, 1)).toEqual({ entera: "Este evento usa 1 de los 5 que te quedan.", corta: "Usa 1 de 5 eventos" });
    expect(dice(leido(SIN_ABIERTO), 1, 1)).toEqual({ entera: "Este evento usa el último que te queda.", corta: "Usa tu último evento" });
    expect(dice(leido(SIN_ABIERTO), 5, 60)).toEqual({ entera: "Con más de 50 premios, este evento usa 2 de los 5 que te quedan.", corta: "Usa 2 de 5 eventos" });
    expect(dice(leido(), 0, 5)).toEqual({ entera: "Este sorteo entra en tu evento de hoy. No gasta otro.", corta: "Entra en tu evento de hoy" });
    expect(dice(leido(), 4, 45)).toEqual({ entera: "Este sorteo abre otro evento. Usa 1 de los 4 que te quedan.", corta: "Abre otro evento, quedan 3" });
    expect(dice(leido(), 2, 45)?.corta).toBe("Abre otro evento, queda 1");
    expect(dice(leido(), 1, 45)?.entera).toBe("Este sorteo abre otro evento. Usa el último que te queda.");
    expect(dice(leido(), 4, 60)?.entera).toBe("Tu evento de hoy pasa de 50 premios. Usa 1 más de los 4 que te quedan.");
    expect(dice(leido(), 1, 60)?.entera).toBe("Tu evento de hoy pasa de 50 premios. Usa el último que te queda.");
    expect(dice(leido(), 0, 45)?.corta).toBe("Pasa sin gastar");
    // Si no alcanza, dice por qué antes del toque: no queda ninguno, o queda uno y este pide dos.
    expect(dice(leido(SIN_ABIERTO), 0, 1)).toEqual({ entera: "No te quedan eventos para este sorteo.", corta: "Sin eventos" });
    expect(dice(leido(SIN_ABIERTO), 1, 60)).toEqual({ entera: "Con más de 50 premios, este sorteo usa 2 eventos y te queda 1.", corta: "Usa 2 eventos y te queda 1" });
    expect(dice(leido(SIN_ABIERTO), 1, 60, "en")?.corta).toBe("Uses 2 events and you have 1");
    expect(dice(leido(), 0, 5, "en")?.entera).toBe("This draw is part of today's event. It does not use another one.");
  });

  it("el que abre un evento dice antes del toque cuántos entran y en cuántas horas, y el último que entra lo dice", () => {
    const con = (e: EventoDeHoy, quedan: number, premios: number, l: "es" | "en" = "es") => lineaDeHoy({ quedan, porEvento: true, ...loDeEstaTanda(e, quedan, premios, AHORA), abierto: e.abierto, tope: e.tope, nuevo: { tandas: e.tandas, horas: e.horas, ...(e.deCampana ? { deCampana: true } : {}) } }, premios, l, AHORA)?.caben;
    // Sin la llave entran 2, y con ella 8: el número es el del servicio.
    expect(con(leido({ ...SIN_ABIERTO, tandas: 2 }), 1, 1)).toBe("Entran hasta 2 sorteos en 12 horas");
    expect(con(leido({ ...SIN_ABIERTO, tandas: 2 }), 5, 60, "en")).toBe("It fits up to 2 draws in 12 hours");
    expect(con(leido(SIN_ABIERTO), 5, 1)).toBe("Entran hasta 8 sorteos en 12 horas");
    expect(con(leido({ tandas: 2 }), 4, 45)).toBe("Entran hasta 2 sorteos en 12 horas");
    // Los premios también ocupan lugar: con muchos entran menos, y con 50 (o con 300) este solo lo llena.
    expect([44, 45, 49].map((n) => con(leido(SIN_ABIERTO), 5, n))).toEqual([7, 6, 2].map((n) => `Entran hasta ${n} sorteos en 12 horas`));
    expect(con(leido(SIN_ABIERTO), 5, 50)).toBe("Con estos premios, el evento queda completo");
    expect(con(leido(SIN_ABIERTO), 5, 50, "en")).toBe("With these prizes, the event is full");
    expect(con(leido(SIN_ABIERTO), 5, 51)).toBe("Entran hasta 8 sorteos en 12 horas");
    expect(con(leido({ ...SIN_ABIERTO, tandas: 2 }), 5, 300)).toBe("Con estos premios, el evento queda completo");
    // El que estrena lo de una campaña lo dice, sea o no el de la campaña: quien ensaya se entera antes del toque.
    expect(con(leido({ ...SIN_ABIERTO, deCampana: true }), 3, 1)).toBe("Usa los 8 lugares de tu campaña. Para ensayar, pasá a Prueba. Entran hasta 8 sorteos en 12 horas");
    expect(con(leido({ ...SIN_ABIERTO, deCampana: true }), 3, 1, "en")).toBe("It uses your campaign's 8 spots. To rehearse, switch to Test mode. It fits up to 8 draws in 12 hours");
    expect(leido({ ...SIN_ABIERTO, deCampana: "si" }).deCampana).toBeUndefined();
    // En el de hoy: solo si es el último lugar, también si lo pasa de 50 premios.
    const ultimo = leido({ tandas: 2, abierto: { faltaMs: 11 * H, lleva: 1, quedan: 1 } });
    expect(con(ultimo, 0, 5)).toBe("Es el último que entra");
    expect(con(ultimo, 0, 5, "en")).toBe("It is the last one that fits");
    expect(con(ultimo, 4, 60)).toBe("Es el último que entra");
    expect(con(leido(), 0, 5)).toBeUndefined();
    // El que no puede salir no promete nada.
    expect(con(leido({ ...SIN_ABIERTO, tandas: 2 }), 0, 1)).toBeUndefined();
    expect(con(leido({ ...SIN_ABIERTO, lugar: false }), 5, 1)).toBeUndefined();
    // Junto a Siguiente premio, lo mismo: se sabe antes de armarlo.
    const sigue = (e: EventoDeHoy) => lineaDelSiguiente({ quedan: 0, porEvento: true, ...loDeEstaTanda(e, 0, 1, AHORA), abierto: e.abierto, tope: e.tope }, "es");
    expect(sigue(ultimo)).toBe("El premio que sigue entra en tu evento de hoy. No gasta otro. Es el último que entra.");
    expect(sigue(leido())).toBe("El premio que sigue entra en tu evento de hoy. No gasta otro.");
  });

  /** Lo mismo que arma la página con lo que contestó el servicio. */
  const deHoy = (e: EventoDeHoy, quedan: number, premios: number) => loDelEstado({ rige: "abierto", oficial: { acceso: true, sorteos: { quedan }, evento: e } } as unknown as EstadoDelPatrocinio, premios, AHORA);
  const caben = (e: EventoDeHoy, quedan: number, premios: number, l: "es" | "en" = "es") => lineaDeHoy(deHoy(e, quedan, premios), premios, l, AHORA)?.caben;

  it("también dice que el evento queda completo si lo llenan los premios y no los sorteos", () => {
    // Quedan 40 premios y 7 lugares: con 40 no entra ninguno más, y con 39 todavía sí.
    expect(caben(leido(), 0, 40)).toBe("Con estos premios, el evento queda completo");
    expect(caben(leido(), 0, 40, "en")).toBe("With these prizes, the event is full");
    expect(caben(leido(), 0, 39)).toBeUndefined();
    // El que pasa a contar 2 se llena en los 300.
    expect(caben(leido(), 4, 290)).toBe("Con estos premios, el evento queda completo");
    expect(caben(leido(), 4, 289)).toBeUndefined();
    // Junto a Siguiente premio: queda lugar para uno solo.
    const deUno = leido({ usa: [{ hasta: 1, usa: 0 }, { hasta: 50, usa: 1 }, { hasta: 300, usa: 2 }] });
    expect(lineaDelSiguiente(deHoy(deUno, 0, 1), "es")).toBe("El premio que sigue entra en tu evento de hoy. No gasta otro. Es el último que entra.");
    expect(lineaDelSiguiente(deHoy(leido(), 0, 1), "es")).toBe("El premio que sigue entra en tu evento de hoy. No gasta otro.");
  });

  it("nunca promete más sorteos de los que deja el tope de la persona", () => {
    const conTope = (quedan: number, x: object = SIN_ABIERTO) => leido({ ...x, tope: { quedan, max: 12, faltaMs: null } });
    expect(caben(conTope(3), 5, 1)).toBe("Entran hasta 3 sorteos en 12 horas");
    expect(caben(conTope(8), 5, 1)).toBe("Entran hasta 8 sorteos en 12 horas");
    expect(caben(conTope(3), 5, 49)).toBe("Entran hasta 2 sorteos en 12 horas");
    // El último que deja el tope no es un evento completo: se dice lo que es, al abrir uno y en el de hoy.
    expect(caben(conTope(1), 5, 1)).toBe("Es el último que podés sellar por ahora");
    expect(caben(conTope(1), 5, 1, "en")).toBe("It is the last one you can seal for now");
    expect(caben(conTope(1, {}), 0, 5)).toBe("Es el último que podés sellar por ahora");
    expect(caben(conTope(1, { ...SIN_ABIERTO, deCampana: true }), 3, 1)).toBe("Usa los 8 lugares de tu campaña. Para ensayar, pasá a Prueba. Es el último que podés sellar por ahora");
    expect(lineaDelSiguiente(deHoy(conTope(1, {}), 0, 1), "es")).toBe("El premio que sigue entra en tu evento de hoy. No gasta otro. Es el último que podés sellar por ahora.");
    // El tope que ya volvió no dice cuántos deja: vale lo que entra en el evento.
    const volvio: EventoDeHoy = { ...leido(SIN_ABIERTO), tope: { quedan: 0, max: 12, vuelve: AHORA - 1 } };
    expect(caben(volvio, 5, 1)).toBe("Entran hasta 8 sorteos en 12 horas");
  });

  it("si el tope puede crecer al sellar, no dice que es el último ni hasta cuántos, salvo que el evento entero ya entre", () => {
    const conTope = (quedan: number, x: object = SIN_ABIERTO) => leido({ ...x, tope: { quedan, max: 8, faltaMs: null, crece: true } });
    expect(conTope(4).tope).toEqual({ quedan: 4, max: 8, vuelve: null, crece: true });
    expect([caben(conTope(4), 5, 1), caben(conTope(1), 5, 1), caben(conTope(1, {}), 0, 5)]).toEqual([undefined, undefined, undefined]);
    expect(lineaDelSiguiente(deHoy(conTope(1, {}), 0, 1), "es")).toBe("El premio que sigue entra en tu evento de hoy. No gasta otro.");
    expect(caben(conTope(8), 5, 1)).toBe("Entran hasta 8 sorteos en 12 horas");
    expect(caben(conTope(4), 5, 48)).toBe("Entran hasta 3 sorteos en 12 horas");
    expect(caben(conTope(1), 5, 50)).toBe("Con estos premios, el evento queda completo");
    expect(caben(conTope(4, { ...SIN_ABIERTO, deCampana: true }), 3, 1)).toBe("Usa los 8 lugares de tu campaña. Para ensayar, pasá a Prueba");
  });

  it("si en el servicio caben menos que los de un evento dice cuántos, y si no se sabe no promete ninguno", () => {
    const con = (n: unknown, x: object = SIN_ABIERTO) => leido({ ...x, caben: n });
    expect(caben(con(4), 5, 1)).toBe("Entran hasta 4 sorteos en 12 horas");
    expect(caben(con(4), 5, 1, "en")).toBe("It fits up to 4 draws in 12 hours");
    expect(caben(con(4), 5, 49)).toBe("Entran hasta 2 sorteos en 12 horas");
    expect([caben(con(1), 5, 1), caben(con(1, {}), 0, 5)]).toEqual(["Es el último que podés sellar por ahora", "Es el último que podés sellar por ahora"]);
    expect([caben(con(null), 5, 1), caben(con(null, {}), 0, 5)]).toEqual([undefined, undefined]);
    expect(caben(con(null), 5, 50)).toBe("Con estos premios, el evento queda completo");
    // Lo que no se entiende no dice nada: vale lo de siempre.
    for (const raro of [0, -1, "4", 2.5]) expect(caben(con(raro), 5, 1), String(raro)).toBe("Entran hasta 8 sorteos en 12 horas");
  });

  it("después de sellar, un tope que puede crecer no se da por lleno, y caben uno menos", () => {
    const tras = (x: object) => despuesDeSellar(leido(x), 3, 1, AHORA).evento;
    const crece = tras({ tope: { quedan: 1, max: 8, faltaMs: null, crece: true } });
    expect(crece.tope).toMatchObject({ quedan: 1 });
    expect(loDeEstaTanda(crece, 3, 1, AHORA).que).toBe("entra");
    expect(loDeEstaTanda(tras({ tope: { quedan: 1, max: 8, faltaMs: null } }), 3, 1, AHORA).que).toBe("tope");
    expect([tras({ caben: 4 }).caben, tras({ caben: null }).caben]).toEqual([3, null]);
    expect(tras({ caben: 1 })).not.toHaveProperty("caben");
  });

  it("avisa lo de la campaña solo en el sorteo que la estrena: uno de hasta 50 premios, uno de más o el que agranda el de hoy", () => {
    const AVISO = "Usa los 8 lugares de tu campaña. Para ensayar, pasá a Prueba";
    const conDos = leido({ ...SIN_ABIERTO, deCampanaConDos: true });
    expect(caben(conDos, 4, 1)).toBe("Entran hasta 8 sorteos en 12 horas");
    expect(caben(conDos, 4, 60)).toBe(`${AVISO}. Entran hasta 8 sorteos en 12 horas`);
    expect(caben(leido({ ...SIN_ABIERTO, deCampana: true }), 4, 60)).toBe("Entran hasta 8 sorteos en 12 horas");
    // El que agranda el de hoy: por el proveedor quedaba un lugar, y con la campaña pasan a ser 8.
    const sumar = (x: object = {}) => leido({ abierto: { faltaMs: 11 * H, lleva: 1, quedan: 1 }, deCampana: true, deCampanaAlAgrandar: true, ...x });
    expect(caben(sumar(), 3, 60)).toBe(AVISO);
    expect(caben(sumar(), 3, 290)).toBe(`${AVISO}. Con estos premios, el evento queda completo`);
    expect(caben(sumar({ abierto: { faltaMs: 11 * H, lleva: 7, quedan: 1 } }), 3, 60)).toBe(`${AVISO}. Es el último que entra`);
    expect(caben(sumar({ tope: { quedan: 1, max: 12, faltaMs: null } }), 3, 60, "en")).toBe("It uses your campaign's 8 spots. To rehearse, switch to Test mode. It is the last one you can seal for now");
    // El que entra sin gastar no la toca.
    expect(caben(sumar(), 3, 5)).toBe("Es el último que entra");
    for (const k of ["deCampanaConDos", "deCampanaAlAgrandar"]) expect(leido({ [k]: "si" })).not.toHaveProperty(k);
  });

  it("después del sello que estrenó la campaña, el que abre otro ya no lo repite", () => {
    const marcas = ({ deCampana, deCampanaConDos, deCampanaAlAgrandar }: EventoDeHoy) => [deCampana, deCampanaConDos, deCampanaAlAgrandar];
    const todas = { deCampana: true, deCampanaConDos: true, deCampanaAlAgrandar: true };
    const abrio = despuesDeSellar(leido({ ...SIN_ABIERTO, ...todas }), 3, 1, AHORA);
    expect(marcas(abrio.evento)).toEqual([undefined, undefined, undefined]);
    expect(caben(abrio.evento, abrio.quedan, 50)).toBe("Con estos premios, el evento queda completo");
    expect(marcas(despuesDeSellar(leido({ ...SIN_ABIERTO, deCampanaConDos: true }), 4, 60, AHORA).evento)).toEqual([undefined, undefined, undefined]);
    expect(marcas(despuesDeSellar(leido(todas), 3, 60, AHORA).evento)).toEqual([undefined, undefined, undefined]);
    // El que no la gastó la deja como estaba. Si era el segundo que se gastaba, ahora es el primero.
    expect(marcas(despuesDeSellar(leido(todas), 3, 5, AHORA).evento)).toEqual([true, true, true]);
    expect(marcas(despuesDeSellar(leido({ deCampana: true, deCampanaConDos: true }), 4, 60, AHORA).evento)).toEqual([true, true, undefined]);
    expect(marcas(despuesDeSellar(leido({ ...SIN_ABIERTO, deCampanaConDos: true }), 4, 1, AHORA).evento)).toEqual([true, true, undefined]);
  });

  it("el tope dice cuándo vuelve, como lo diría una persona", () => {
    const en = (faltaMs: number) => dice(leido({ tope: { quedan: 0, max: 12, faltaMs } }), 5, 1)?.entera;
    expect(en(2 * H)).toBe("Llegaste al tope de 12 sorteos. Podés volver a sellar hoy a las 21:00.");
    expect(en(23.5 * H)).toBe("Llegaste al tope de 12 sorteos. Podés volver a sellar mañana a las 18:30.");
    expect(cuandoVuelve(new Date(2027, 0, 1).getTime(), "es", AHORA)).toBe("el 1 de enero");
    expect(cuandoVuelve(AHORA + 2 * H, "en", AHORA)).toBe("today at 9:00 PM");
  });

  it("una frase con la fecha dice la hora si vuelve pronto, y el día si es el mes que viene", () => {
    const es = "Podés volver a sellar el {fecha}. Escribinos.";
    const ingles = "You can seal again on {fecha}.";
    expect(conCuandoVuelve(es, AHORA + 2 * H, "es", "el mes que viene", AHORA)).toBe("Podés volver a sellar hoy a las 21:00. Escribinos.");
    expect(conCuandoVuelve(es, AHORA + 23.5 * H, "es", "x", AHORA)).toBe("Podés volver a sellar mañana a las 18:30. Escribinos.");
    expect(conCuandoVuelve(ingles, AHORA + 2 * H, "en", "x", AHORA)).toBe("You can seal again today at 9:00 PM.");
    // El mes nuevo, aunque falten horas, y lo que falta más: el día, como siempre.
    const enero = Date.UTC(2027, 0, 1);
    expect(conCuandoVuelve(es, enero, "es", "x", enero - 5 * H)).toBe("Podés volver a sellar el 1 de enero. Escribinos.");
    expect(conCuandoVuelve(es, enero, "es", "x", AHORA)).toBe("Podés volver a sellar el 1 de enero. Escribinos.");
    for (const malo of [undefined, 0, Number.NaN, "1"]) expect(conCuandoVuelve(es, malo, "es", "mes que viene", AHORA)).toBe("Podés volver a sellar el mes que viene. Escribinos.");
  });

  it("sin la cuenta por evento no dice nada", () => {
    expect(lineaDeHoy({ quedan: 3, porEvento: false, que: "gasta", usa: 1, abierto: null, tope: null }, 1, "es")).toBeNull();
    expect(lineaDeHoy(null, 1, "es")).toBeNull();
  });
});

describe("los textos", () => {
  afterEach(() => void hablarDeEventos(false));
  const grupos = [LINEAS_DEL_EVENTO, PALABRAS_DEL_EVENTO, CON_EVENTOS, CON_EVENTOS_LLAVE, SUMAR_CON_EVENTOS] as ReadonlyArray<Record<"es" | "en", Record<string, string>>>;

  it("un sello que llegó tarde nunca dice que el evento volvió a la cuenta: puede seguir pagando el de hoy", () => {
    for (const l of ["es", "en"] as const)
      for (const k of ["selloTardeSinSorteosDevuelto", "selloTardeSinSorteosDevueltoSinReintento", "selloTardeAvisoDevuelto"]) {
        expect(PALABRAS_DEL_EVENTO[l][k], `${l} ${k}`).toMatch(l === "es" ? /Este intento ya no cuenta/ : /This attempt no longer counts/);
        expect(PALABRAS_DEL_EVENTO[l][k], `${l} ${k}`).not.toMatch(/volvió|is back/);
      }
  });

  it("las mismas claves en los dos idiomas, sin signos prohibidos, y el inglés en ASCII", () => {
    for (const g of grupos) {
      expect(Object.keys(g.es)).toEqual(Object.keys(g.en));
      for (const [k, v] of [...Object.entries(g.es), ...Object.entries(g.en)]) expect(v, k).not.toMatch(/[;«»·—–→]|sorteos? oficial|\brifa|\braffle|\bticket|\blote/i);
      // eslint-disable-next-line no-control-regex
      for (const [k, v] of Object.entries(g.en)) expect(v, k).toMatch(/^[\x20-\x7e]+$/);
    }
  });

  it("cada clave que cambia existe, con los mismos datos adentro", () => {
    const datos = (s: unknown): string[] => [...new Set(String(s).match(/\{\w+\}/g) ?? [])].sort();
    for (const l of ["es", "en"] as const) {
      for (const [k, v] of Object.entries(PALABRAS_DEL_EVENTO[l])) {
        expect(typeof (T[l] as Record<string, unknown>)[k], k).toBe("string");
        expect(datos(v), `${l} ${k}`).toEqual(datos((T[l] as Record<string, unknown>)[k]));
      }
      for (const [k, v] of Object.entries(CON_EVENTOS[l])) expect(datos(v), k).toEqual(datos(TEXTOS_DEL_INGRESO[l][k as keyof typeof TEXTOS_DEL_INGRESO.es]));
      for (const [k, v] of Object.entries(CON_EVENTOS_LLAVE[l])) expect(datos(v), k).toEqual(datos(TEXTOS_LLAVE[l][k as keyof typeof TEXTOS_LLAVE.es]));
      for (const [k, v] of Object.entries(SUMAR_CON_EVENTOS[l])) expect(datos(v), k).toEqual(datos(TEXTOS_SUMAR[l][k as keyof typeof TEXTOS_SUMAR.es]));
    }
  });

  it("la tecla que pide los del mes dice cuántos son en los dos caminos, y sin ese número los dice sin contar", () => {
    const boton = { dataset: {}, textContent: "", setAttribute: () => undefined, removeAttribute: () => undefined } as unknown as HTMLElement;
    const conLaLlave = (l: "es" | "en"): string | null => {
      // Como la pinta la página (`freeze.ts`).
      pintarLaTecla(boton, "recibir-del-mes", l, teclaDelMes(l));
      return boton.textContent;
    };
    try {
      vi.stubEnv("VITE_GRATIS_MES", "1");
      vi.stubEnv("VITE_GRATIS_MES_SORTEOS", "5");
      hablarDeEventos(true);
      for (const [l, dice] of [["es", "Dame mis 5 eventos"], ["en", "Get my 5 events"]] as const) {
        expect(conLaLlave(l), l).toBe(dice);
        expect(T[l].momTeclaDelMes, l).toBe(dice);
        expect(textoDeSumar("sumarRegaloTecla", l, { n: 5 }), l).toBe(dice);
      }
      // Contando sorteos, la de siempre.
      hablarDeEventos(false);
      expect([conLaLlave("es"), T.es.momTeclaDelMes, textoDeSumar("sumarRegaloTecla", "es", { n: 5 })]).toEqual(["Recibir mis sorteos del mes", "Recibir mis sorteos del mes", "Dame mis 5 sorteos"]);
      // Un armado que no sabe cuántos son no inventa el número.
      vi.stubEnv("VITE_GRATIS_MES_SORTEOS", "");
      hablarDeEventos(true);
      expect([conLaLlave("es"), T.es.momTeclaDelMes]).toEqual(["Dame mis eventos del mes", "Dame mis eventos del mes"]);
      expect([conLaLlave("en"), T.en.momTeclaDelMes]).toEqual(["Get my events for this month", "Get my events for this month"]);
      // El número es solo de esa tecla: las demás dicen lo suyo.
      vi.stubEnv("VITE_GRATIS_MES_SORTEOS", "5");
      pintarLaTecla(boton, "en-prueba", "es", teclaDelMes("es"));
      expect(boton.textContent).toBe(textoDelIngreso("inTeclaPrueba", "es"));
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("la tecla no lee los textos del evento: con ellos, el ingreso propio viaja en un armado sin su bandera", () => {
    const deLaTecla = readFileSync(new URL("./ingreso/tecla.ts", import.meta.url), "utf8");
    expect(deLaTecla).not.toMatch(/^import (?!type ).*evento-(textos|cuenta)"/m);
    // Y la página se los pasa.
    expect(readFileSync(new URL("./ui/freeze.ts", import.meta.url), "utf8")).toMatch(/pintarLaTecla\(btn, .+, idioma, teclaDelMes\(idioma\)\)/);
  });

  it("con la compra apagada, ninguno ofrece sumar: queda el de siempre, o el suyo dicho en eventos", () => {
    const antes = T.es.altaYaActivada;
    pago.prendido = false;
    hablarDeEventos(true);
    expect(T.es.altaYaActivada).toBe(antes);
    expect([T.es.cupoOfVencidoTexto, T.en.cupoOfVencidoTexto]).toEqual(["Tus eventos vencieron el {fecha}. Usá otro cupón o seguí gratis en Prueba.", "Your events expired on {fecha}. Use another coupon or keep going for free in Test mode."]);
    hablarDeEventos(false);
    pago.prendido = true;
    hablarDeEventos(true);
    expect(T.es.altaYaActivada).toBe("Usá un cupón o sumá eventos.");
    for (const l of ["es", "en"] as const) {
      expect(Object.keys(PALABRAS_SIN_VENTA[l]).filter((k) => !(k in PALABRAS_DEL_EVENTO[l]))).toEqual([]);
      for (const v of Object.values(PALABRAS_SIN_VENTA[l])) expect(v ?? "").not.toMatch(/[;«»·—]|sum[áa]|\badd\b/i);
    }
  });

  it("un sello que llegó tarde se cuenta en eventos, y no promete devolver lo que otro sorteo todavía usa", () => {
    hablarDeEventos(true);
    for (const l of ["es", "en"] as const) {
      const d = T[l] as Record<string, unknown>;
      for (const k of Object.keys(d).filter((x) => x.startsWith("selloTarde"))) expect(d[k], `${l} ${k}`).not.toMatch(/sorteo oficial|Live draw/);
    }
    expect(T.es.selloTardeAviso).toContain("gastó un evento y no tiene otro sorteo");
  });

  it("se ponen y se sacan sin dejar rastro", () => {
    const antes = JSON.stringify([T.es, T.en]);
    expect(hablarDeEventos(true)).toBe(true);
    expect(hablarDeEventos(true)).toBe(false);
    expect([hablaDeEventos(), T.es.cupoOfSumar, T.en.cupoOfSumar]).toEqual([true, "Sumar eventos", "Add events"]);
    hablarDeEventos(false);
    expect(JSON.stringify([T.es, T.en])).toBe(antes);
  });
});
