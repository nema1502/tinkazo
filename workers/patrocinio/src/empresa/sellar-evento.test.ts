/**
 * Cerrar la lista de un evento de empresa con la huella (`PedidoSellar.evento`): qué hace falta, qué no gasta, cuánto paga como mucho y
 * cómo se entera la sala. Con la red de mentira del sello y una sala que contesta lo que pide cada prueba.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ANA, BETO, DIA, T, montarSello } from "../llave/sellar-montaje-prueba";
import { passkeyDePrueba } from "../llave/sellar-prueba";
import { reiniciarFrenosDeSellar } from "../llave/sellar";
import { limitesDeTitular } from "../llave/topes-llave";
import { type ComoQuedo } from "./a-la-sala";
import { INTENTOS_POR_EVENTO, Permisos } from "./permisos";

const EVENTO = "cafe-central-ab12";
const HORA = 3_600_000;
const LA_PASSKEY = passkeyDePrueba("ana-empresa");

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(T);
  reiniciarFrenosDeSellar();
});
afterEach(() => vi.useRealTimers());

async function montar(o: { sorteo?: number; premios?: number; sala?: (lista: string) => ComoQuedo | null; permiso?: boolean } = {}) {
  const m = await montarSello();
  const cuenta = m.cuentaDe(LA_PASSKEY, ANA);
  const permisos = new Permisos(m.sql);
  const preguntas: string[] = [];
  let entraron = 0;
  const lista = Array.from(m.datos().huella, (b) => b.toString(16).padStart(2, "0")).join("");
  const estado = { sala: o.sala ?? ((l: string): ComoQuedo | null => ({ quedo: "abierto", lista: l, premios: 2 })) };
  m.contexto.empresa = {
    preguntar: async (evento) => {
      preguntas.push(evento);
      return estado.sala(lista);
    },
    alEntrar: () => {
      entraron++;
    },
  };
  if (o.permiso !== false) expect(permisos.dar({ persona: ANA, evento: EVENTO, sorteo: o.sorteo ?? T + 90_000, premios: o.premios ?? 2 }, T, { puede: true, pausa: false })).toBe("ok");
  const sellar = (x: { nonce?: bigint; evento?: string | null; ganadores?: number; ronda?: number } = {}) => {
    const p = m.pedido(LA_PASSKEY, cuenta, { nonce: x.nonce ?? 42n, datos: { ...(x.ganadores === undefined ? {} : { ganadores: x.ganadores }), ...(x.ronda === undefined ? {} : { ronda: x.ronda }) } });
    return m.llamar({ ...m.cuerpo(p), ...(x.evento === null ? {} : { evento: x.evento ?? EVENTO }) });
  };
  return { m, cuenta, permisos, preguntas, sellar, lista, estado, entraron: () => entraron };
}

describe("con el permiso de su evento", () => {
  it("sella sin ningún sorteo de la persona, le pregunta antes a la sala, y al entrar lo deja anotado", async () => {
    const x = await montar();
    const r = await x.sellar();
    expect(r).toMatchObject({ estado: 200, cuerpo: { estado: "enviado" } });
    expect(x.preguntas).toEqual([EVENTO]);
    await x.m.libres();
    expect(x.entraron()).toBe(1);
    x.permisos.anotarLosQueEntraron(x.m.ahora());
    expect(x.permisos.leer(EVENTO)).toMatchObject({ sello: (r.cuerpo as { hash: string }).hash, numero: "77", intentos: 1 });
    expect(x.permisos.porLlevar(x.m.ahora())).toEqual([{ evento: EVENTO, numero: "77", vueltas: 0 }]);
    // Lo que se guarda para grabar el sorteo queda como siempre.
    expect(x.m.cuantos("reserva")).toBe(1);
    expect(x.m.cuantos("sellos_portero")).toBe(1);
  });

  it("no gasta ningún sorteo de la persona, ni cuenta en su mes ni en su día", async () => {
    const x = await montar();
    x.m.darSorteos(ANA, 3);
    const lim = limitesDeTitular(x.m.cfg, () => undefined);
    const conRegla = { ...lim, evento: { porDia: 12 } };
    await x.sellar();
    await x.m.libres();
    expect(x.m.quedan(ANA)).toBe(3);
    expect(x.m.cuantos("consumos")).toBe(0);
    expect(x.m.cupos.consultar(ANA, x.m.ahora(), lim).sellos).toBe(0);
    expect(x.m.cupos.consultar(ANA, x.m.ahora(), conRegla).sellos).toBe(0);
    expect(x.m.cupos.topeDelDia({ cuenta: "", titular: ANA }, x.m.ahora(), { ...lim, evento: { porDia: 1 } })).toBeNull();
  });

  it("con el tope del mes lleno cierra igual, y el sorteo de ese sello también se paga", async () => {
    const x = await montar();
    const mes = new Date(T).toISOString().slice(0, 7);
    x.m.sql.exec("INSERT INTO cuentas (cuenta, mes, sellos, sorteos) VALUES (?, ?, 999, 999)", ANA, mes);
    const r = await x.sellar();
    expect(r.estado).toBe(200);
    await x.m.libres();
    const sello = (r.cuerpo as { hash: string }).hash;
    const lim = limitesDeTitular(x.m.cfg, () => undefined);
    const draw = { hash: "d".repeat(64), cuenta: x.cuenta, metodo: "draw" as const, estimado: 100_000, vence: Math.floor(T / 1000) + 60, selloHash: sello, titular: ANA };
    expect(x.m.cupos.reservar(draw, x.m.ahora(), lim)).toMatchObject({ ok: true });
    expect(x.m.sql.exec("SELECT sellos, sorteos FROM cuentas WHERE cuenta = ?", ANA).toArray()).toEqual([{ sellos: 999, sorteos: 999 }]);
    // Y si la red no lo toma, devolverlo tampoco le mueve el mes.
    x.m.cupos.devolver(draw.hash, x.m.ahora());
    expect(x.m.sql.exec("SELECT sellos, sorteos FROM cuentas WHERE cuenta = ?", ANA).toArray()).toEqual([{ sellos: 999, sorteos: 999 }]);
  });

  it("con la red cara paga hasta el tope de un evento, y sin el permiso sigue en el de siempre", async () => {
    const x = await montar();
    x.m.darSorteos(ANA, 3);
    x.m.red.recursos = 6_000_000;
    expect(await x.sellar({ evento: null })).toEqual({ estado: 400, cuerpo: { motivo: "no-permitida", razon: "recursos" } });
    expect((await x.sellar()).estado).toBe(200);
    const y = await montar();
    y.m.red.recursos = 9_500_000;
    expect(await y.sellar()).toEqual({ estado: 400, cuerpo: { motivo: "no-permitida", razon: "recursos" } });
  });
});

describe("lo que no deja cerrar", () => {
  const evento = (razon: string) => ({ estado: 409, cuerpo: { motivo: "evento", razon } });

  it("sin permiso, con el de otra persona o con otra cantidad de premios no se paga nada", async () => {
    const x = await montar({ permiso: false });
    expect(await x.sellar()).toEqual(evento("sin-permiso"));
    x.permisos.dar({ persona: BETO, evento: EVENTO, sorteo: T + 90_000, premios: 2 }, T, { puede: true, pausa: false });
    expect(await x.sellar()).toEqual(evento("sin-permiso"));
    const y = await montar({ premios: 3 });
    expect(await y.sellar()).toEqual(evento("premios"));
    expect(x.m.red.enviados).toHaveLength(0);
    expect(y.m.red.enviados).toHaveLength(0);
    expect(y.preguntas).toEqual([]);
  });

  it("si la lista no es la que la sala cerró, no se paga y no cuenta como intento", async () => {
    for (const sala of [
      (): ComoQuedo => ({ quedo: "abierto", lista: "0".repeat(64), premios: 2 }),
      (): ComoQuedo => ({ quedo: "abierto" }),
      (l: string): ComoQuedo => ({ quedo: "abierto", lista: l, premios: 1 }),
    ]) {
      const x = await montar({ sala });
      expect(await x.sellar()).toEqual(evento("lista"));
      expect(x.m.red.enviados).toHaveLength(0);
      expect(x.permisos.leer(EVENTO)?.intentos).toBe(0);
    }
    for (const quedo of ["sellado", "no-sellado", "sin-sala"] as const) {
      const x = await montar({ sala: () => ({ quedo }) });
      expect(await x.sellar()).toEqual(evento("usado"));
      expect(x.m.red.enviados).toHaveLength(0);
    }
  });

  it("si la sala no contesta se sella igual, de 12 horas antes a 24 después de la hora guardada", async () => {
    const callada = () => null;
    for (const sorteo of [T, T + 12 * HORA, T - 24 * HORA]) {
      const x = await montar({ sala: callada, sorteo });
      expect((await x.sellar()).estado, String(sorteo - T)).toBe(200);
    }
    for (const sorteo of [T + 12 * HORA + 60_000, T - 24 * HORA - 60_000]) {
      const x = await montar({ sala: callada, sorteo });
      expect(await x.sellar(), String(sorteo - T)).toEqual(evento("sala"));
      expect(x.m.red.enviados).toHaveLength(0);
    }
  });

  it("un viernes que se atrasa: el de las 19:00 cierra a las 21:30", async () => {
    const x = await montar({ sorteo: T - 2.5 * HORA });
    expect((await x.sellar()).estado).toBe(200);
  });

  it("con uno que entró no hay otro, aunque la ronda sea otra", async () => {
    const x = await montar();
    await x.sellar();
    await x.m.libres();
    expect(await x.sellar({ nonce: 43n, ronda: x.m.datos().ronda + 40 })).toEqual(evento("usado"));
    expect(x.m.red.enviados).toHaveLength(1);
    expect(x.permisos.dar({ persona: ANA, evento: EVENTO, sorteo: T + DIA, premios: 2 }, x.m.ahora(), { puede: true, pausa: false })).toBe("evento-usado");
  });

  it("con uno en camino, la misma lista con otra ronda no se da por ese sello: la ronda y la cuenta serían otras", async () => {
    const x = await montar();
    x.m.red.desenlace = "nada";
    const primero = await x.sellar();
    const hash = (primero.cuerpo as { hash: string }).hash;
    expect(await x.sellar({ nonce: 43n, ronda: x.m.datos().ronda + 40 })).toEqual(evento("usado"));
    // Con la misma ronda sí es el mismo sello, y se sigue por él.
    expect(await x.sellar({ nonce: 44n })).toEqual({ estado: 409, cuerpo: { motivo: "en-curso", nonce: "42", hash, estado: "enviado" } });
    expect(x.m.red.enviados).toHaveLength(1);
  });

  it("los que no entraron se reintentan, y el quinto no sale", async () => {
    const x = await montar();
    x.m.red.envio = { status: "TRY_AGAIN_LATER" };
    for (let i = 0; i < INTENTOS_POR_EVENTO; i++) {
      const r = await x.sellar({ nonce: BigInt(100 + i) });
      expect(r, `intento ${i + 1}`).toMatchObject({ estado: 502, cuerpo: { motivo: "red" } });
    }
    expect(x.permisos.leer(EVENTO)?.intentos).toBe(4);
    expect(await x.sellar({ nonce: 200n })).toEqual(evento("intentos"));
    expect(x.m.red.enviados).toHaveLength(4);
  });

  it("la bolsa de sellos del día se respeta", async () => {
    const x = await montar();
    x.m.cupos.fijarAjuste("llave_bolsa_sello", "1", T);
    expect(await x.sellar()).toEqual({ estado: 503, cuerpo: { motivo: "bolsa" } });
  });

  it("lo que apartaron los eventos abiertos de otras personas no frena a una empresa con su gente esperando", async () => {
    const x = await montar();
    const lim = { ...limitesDeTitular(x.m.cfg, () => undefined), evento: { porDia: 12 } };
    // Beto abre un evento suyo, que aparta lugar en la bolsa de la llave. Lo que queda alcanza para un cierre y no para los dos.
    x.m.darSorteos(BETO, 3);
    expect(x.m.cupos.reservar({ hash: "b".repeat(64), cuenta: x.cuenta, metodo: "seal", estimado: 100_000, vence: Math.floor(T / 1000) + 60, ganadores: 1, sello: { huellaLista: "1".repeat(64), ronda: 1 }, titular: BETO }, T, lim)).toMatchObject({ ok: true });
    const apartado = x.m.cupos.eventos.apartado(true, T, []);
    expect(apartado).toBeGreaterThan(0);
    const justo = { ...lim, topeGeneral: x.m.cupos.gastoDeBolsa("sello", T) + 100_000 + Math.max(100_000, lim.reservaSorteo) };
    expect(x.m.cupos.bolsaLlena({ cuenta: "", titular: ANA }, T, justo)).toBe(true);
    expect(x.m.cupos.bolsaLlena({ cuenta: "", titular: ANA, deEvento: true }, T, justo)).toBe(false);
  });

  it("la mirada de antes pide lo mismo que la reserva, y un cierre caro no infla lo que se les pide a los demás", async () => {
    const x = await montar();
    const lim = { ...limitesDeTitular(x.m.cfg, () => undefined), evento: { porDia: 12 } };
    const CARO = 6_000_000;
    const sello = (hash: string, estimado: number, deEvento: boolean, titular = ANA) => ({ hash: hash.repeat(64), cuenta: x.cuenta, metodo: "seal" as const, estimado, vence: Math.floor(T / 1000) + 60, ganadores: 1, sello: { huellaLista: hash.repeat(64), ronda: 1 }, titular, deEvento });
    x.m.darSorteos(BETO, 3);
    expect(x.m.cupos.reservar(sello("1", 100_000, false, BETO), T, lim)).toMatchObject({ ok: true });
    expect(x.m.cupos.reservar(sello("2", CARO, true), T, lim)).toMatchObject({ ok: true });
    const gastado = x.m.cupos.gastoDeBolsa("sello", T);
    const justo = { ...lim, topeGeneral: gastado + CARO + lim.reservaSorteo };
    expect(x.m.cupos.bolsaLlena({ cuenta: "", titular: ANA, deEvento: true }, T, justo)).toBe(false);
    expect(x.m.cupos.reservar(sello("3", CARO, true), T, justo)).toMatchObject({ ok: true });
    // Para quien sella lo suyo va el promedio de los sellos como el suyo.
    const apartado = x.m.cupos.eventos.apartado(true, T, []);
    const paraOtra = { ...lim, topeGeneral: x.m.cupos.gastoDeBolsa("sello", T) + apartado + 100_000 + lim.reservaSorteo };
    expect(x.m.cupos.sinLugarParaVender(null, T, paraOtra)).toBe(false);
    expect(x.m.cupos.sinLugarParaVender(null, T, { ...paraOtra, topeGeneral: paraOtra.topeGeneral - 1 })).toBe(true);
  });

  it("apagado, un pedido con evento no se paga, y uno sin evento es el de siempre", async () => {
    const x = await montar();
    delete x.m.contexto.empresa;
    expect(await x.sellar()).toEqual({ estado: 503, cuerpo: { motivo: "apagado", detalle: "config" } });
    expect(await x.sellar({ evento: null })).toMatchObject({ estado: 402, cuerpo: { motivo: "sin-sorteos" } });
  });
});
