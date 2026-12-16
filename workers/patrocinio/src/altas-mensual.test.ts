/**
 * El gratis por mes (`GRATIS_MES=1`, issue 358): cada persona puede recibir sus sorteos oficiales gratis una vez por mes de
 * Bolivia (UTC-4). Los de la primera vez valen `BIENVENIDA_DIAS` días, como siempre; los de cada renovación, hasta el último
 * instante de su mes, y no pasan al siguiente. Se piden con `/v1/alta/gratis`, igual que el regalo de siempre. Sin red ni reloj real: el portero de mainnet de `altas-prueba.ts`, con el reloj de la prueba.
 */
import { Keypair } from "@stellar/stellar-sdk/base";
import { describe, expect, it } from "vitest";
import { hastaDelGratisMes } from "../../../src/plazo-del-gratis-mes";
import { AltasPorPremio } from "./altas-premio";
import { T0, montarAltas } from "./altas-prueba";
import { DIA_MS } from "./config";
import type { Red } from "./red";
import { Portero, firmanteDe } from "./servicio";

/** El 1 de diciembre a las 00:00 de La Paz, que son las 04:00 UTC. */
const DICIEMBRE = Date.parse("2026-12-01T04:00:00.000Z");
/** El último instante en que vale el gratis de noviembre. */
const FIN_DE_NOVIEMBRE = DICIEMBRE - 1;
/** El 1 de enero a las 00:00 de La Paz, y el último instante en que vale el gratis de diciembre. */
const ENERO = Date.parse("2027-01-01T04:00:00.000Z");
const FIN_DE_DICIEMBRE = ENERO - 1;
/** El último instante en que vale el gratis de enero. */
const FIN_DE_ENERO = Date.parse("2027-02-01T04:00:00.000Z") - 1;
/** El 30 de noviembre a las 00:00 de La Paz: le quedan 24 horas justas a noviembre, que todavía es noviembre. */
const ULTIMO_DIA = DICIEMBRE - DIA_MS;
/** Lo que vale la primera vez: `BIENVENIDA_DIAS` (60) desde que se da. */
const SESENTA = 60 * DIA_MS;
/** Prendido y con 5 sorteos por mes, como quedará en mainnet. */
const MENSUAL = { GRATIS_MES: "1", BIENVENIDA_SORTEOS: "5" };

type Montaje = ReturnType<typeof montarAltas>;
/** Lleva el reloj de la prueba hasta `ms`. */
const irA = (m: Montaje, ms: number) => m.mover(ms - m.hora());
/** Los derechos del gratis de una persona, por su referencia, en el orden en que se dieron. */
const gratisDe = (m: Montaje, usuario: string) =>
  m.sql
    .exec("SELECT ref, sorteos, vence FROM derechos WHERE origen = 'gratis' AND (ref = ? OR ref LIKE ?) ORDER BY id", `gratis:${usuario}`, `mes:%:${usuario}`)
    .toArray()
    .map((f) => ({ ref: String(f.ref), sorteos: Number(f.sorteos), vence: Number(f.vence) }));
const regaloDe = (r: { cuerpo: Record<string, unknown> }) => r.cuerpo.regalo;

describe("el gratis por mes: dar, ya y renovar", () => {
  it("lo da la primera vez con gratis:<persona>, y vale 60 días, como siempre", async () => {
    const m = montarAltas(MENSUAL);
    const ana = m.persona("usr_ana");
    expect(await m.estado(ana.token)).toMatchObject({ cuerpo: { bienvenida: { estado: "lista", sorteos: 5 } } });
    expect(await m.gratis(ana.token)).toMatchObject({
      estado: 200,
      cuerpo: { regalo: "dado", sorteosSumados: 5, sorteos: { quedan: 5, proximoVence: { fecha: T0 + SESENTA, cuantos: 5 } } },
    });
    expect(gratisDe(m, "usr_ana")).toEqual([{ ref: "gratis:usr_ana", sorteos: 5, vence: T0 + SESENTA }]);
    expect(m.anotado).toContainEqual(["alta-bienvenida", { altaNueva: 1, sorteos: 5, renovado: 0 }]);
  });

  it("el cambio de mes durante la lectura de créditos no cambia la hora del regalo", async () => {
    const m = montarAltas(MENSUAL);
    const ana = m.persona("usr_ana");
    irA(m, ULTIMO_DIA - 1);
    const antes = m.hora();
    m.pm.alLeerCreditos = () => void m.mover(2);
    const res = await m.gratis(ana.token);
    expect(regaloDe(res)).toBe("dado");
    expect(m.pm.alLeerCreditos).toBeNull();
    expect(gratisDe(m, "usr_ana")).toEqual([{ ref: "gratis:usr_ana", sorteos: 5, vence: antes + SESENTA }]);
  });

  it("la primera vez vale 60 días aunque se reciba el 30 a las 00:00, que todavía es noviembre, y desde el 1 se puede pedir la renovación", async () => {
    const m = montarAltas(MENSUAL);
    const ana = m.persona("usr_ana");
    const tarde = ULTIMO_DIA;
    irA(m, tarde);
    expect(regaloDe(await m.gratis(ana.token))).toBe("dado");
    expect(gratisDe(m, "usr_ana")).toEqual([{ ref: "gratis:usr_ana", sorteos: 5, vence: tarde + SESENTA }]);
    irA(m, DICIEMBRE);
    expect(await m.estado(ana.token)).toMatchObject({ cuerpo: { bienvenida: { estado: "lista", sorteos: 5 } } });
    expect(await m.gratis(ana.token)).toMatchObject({ cuerpo: { regalo: "dado", sorteosSumados: 5, sorteos: { quedan: 10 } } });
  });

  it("en las últimas 24 horas del mes la renovación ya es la del mes que empieza, y vence al final de ese", async () => {
    const m = montarAltas(MENSUAL);
    const ana = m.persona("usr_ana");
    await m.gratis(ana.token);
    // Ana recibió su primera vez en noviembre. Con 24 horas justas por delante todavía es noviembre.
    irA(m, ULTIMO_DIA);
    expect(await m.estado(ana.token)).toMatchObject({ cuerpo: { bienvenida: null } });
    expect(regaloDe(await m.gratis(ana.token))).toBe("ya");
    // Un milisegundo después ya se le ofrece la de diciembre.
    irA(m, ULTIMO_DIA + 1);
    expect(await m.estado(ana.token)).toMatchObject({ cuerpo: { bienvenida: { estado: "lista", sorteos: 5, renovacion: true } } });
    expect(await m.gratis(ana.token)).toMatchObject({ estado: 200, cuerpo: { regalo: "dado", sorteosSumados: 5 } });
    expect(gratisDe(m, "usr_ana")[1]).toEqual({ ref: "mes:2026-12:usr_ana", sorteos: 5, vence: FIN_DE_DICIEMBRE });
    irA(m, DICIEMBRE);
    expect(regaloDe(await m.gratis(ana.token))).toBe("ya");
    expect(await m.puerta.resumen()).toMatchObject({ gratisMes: { mes: "2026-12", dados: 1 } });
  });

  it("dentro de noviembre dice ya, y el 1 de diciembre a las 00:00 de La Paz lo da otra vez con mes:2026-12:<persona>", async () => {
    const m = montarAltas(MENSUAL);
    const ana = m.persona("usr_ana");
    await m.gratis(ana.token);
    expect(await m.gratis(ana.token)).toMatchObject({ cuerpo: { regalo: "ya", repetido: true, sorteosSumados: 0 } });
    expect(await m.estado(ana.token)).toMatchObject({ cuerpo: { bienvenida: null } });
    // El 30 a las 00:00 de La Paz, con 24 horas justas por delante, todavía es noviembre.
    irA(m, ULTIMO_DIA);
    expect(await m.estado(ana.token)).toMatchObject({ cuerpo: { bienvenida: null } });
    expect(regaloDe(await m.gratis(ana.token))).toBe("ya");
    irA(m, DICIEMBRE);
    expect(await m.estado(ana.token)).toMatchObject({ cuerpo: { bienvenida: { estado: "lista", sorteos: 5 } } });
    // Los 5 de diciembre más los 5 de la primera vez, que siguen hasta sus 60 días.
    expect(await m.gratis(ana.token)).toMatchObject({ cuerpo: { regalo: "dado", sorteosSumados: 5, sorteos: { quedan: 10 } } });
    expect(gratisDe(m, "usr_ana").map((d) => d.ref)).toEqual(["gratis:usr_ana", "mes:2026-12:usr_ana"]);
    expect(gratisDe(m, "usr_ana")[1]?.vence).toBe(FIN_DE_DICIEMBRE);
    expect(m.anotado).toContainEqual(["alta-bienvenida", { altaNueva: 0, sorteos: 5, renovado: 1 }]);
    // Y en diciembre, otra vez ya.
    expect(regaloDe(await m.gratis(ana.token))).toBe("ya");
  });

  it("los de una renovación que no se usan no pasan al mes siguiente, y los de la primera vez siguen hasta sus 60 días", async () => {
    const m = montarAltas(MENSUAL);
    const ana = m.persona("usr_ana");
    await m.gratis(ana.token);
    irA(m, DICIEMBRE);
    await m.gratis(ana.token);
    irA(m, FIN_DE_DICIEMBRE - 1);
    expect(m.cupos.quedan({ usuario: "usr_ana" }, m.hora()).quedan).toBe(10);
    irA(m, FIN_DE_DICIEMBRE);
    expect(m.cupos.quedan({ usuario: "usr_ana" }, m.hora()).quedan).toBe(5);
    irA(m, ENERO);
    await m.gratis(ana.token);
    expect(m.cupos.quedan({ usuario: "usr_ana" }, m.hora()).quedan).toBe(10);
    irA(m, T0 + SESENTA);
    expect(m.cupos.quedan({ usuario: "usr_ana" }, m.hora()).quedan).toBe(5);
  });

  it("dos pedidos a la vez en el mes siguiente dan uno solo", async () => {
    const m = montarAltas(MENSUAL);
    const ana = m.persona("usr_ana");
    await m.gratis(ana.token);
    irA(m, DICIEMBRE);
    const res = await Promise.all([m.gratis(ana.token), m.gratis(ana.token)]);
    expect(res.map(regaloDe).sort()).toEqual(["dado", "ya"]);
    expect(gratisDe(m, "usr_ana").filter((d) => d.ref === "mes:2026-12:usr_ana")).toHaveLength(1);
    // Los 5 de diciembre, una sola vez, más los 5 de la primera vez.
    expect(m.cupos.quedan({ usuario: "usr_ana" }, m.hora()).quedan).toBe(10);
  });

  it("quien recibió el regalo de antes en noviembre: cuenta como el de noviembre, y lo que le queda sigue hasta su fecha", async () => {
    // El regalo de siempre: 3 sorteos por 60 días, dado con el gratis por mes apagado.
    const antes = montarAltas();
    const ana = antes.persona("usr_ana");
    expect(regaloDe(await antes.gratis(ana.token))).toBe("dado");
    const sesenta = T0 + 60 * DIA_MS;
    // El mismo SQLite con el portero nuevo, prendido.
    const m = montarAltas(MENSUAL, { sql: antes.sql });
    const otra = m.persona("usr_ana", ana.cuenta);
    expect(await m.estado(otra.token)).toMatchObject({ cuerpo: { bienvenida: null } });
    expect(regaloDe(await m.gratis(otra.token))).toBe("ya");
    irA(m, DICIEMBRE);
    expect(await m.gratis(otra.token)).toMatchObject({ cuerpo: { regalo: "dado", sorteosSumados: 5 } });
    // Los 3 de antes, que vencen a los 60 días, más los 5 de diciembre.
    expect(m.cupos.quedan({ usuario: "usr_ana" }, m.hora())).toMatchObject({ quedan: 8, proximoVence: { fecha: FIN_DE_DICIEMBRE, cuantos: 5 } });
    expect(gratisDe(m, "usr_ana")).toEqual([
      { ref: "gratis:usr_ana", sorteos: 3, vence: sesenta },
      { ref: "mes:2026-12:usr_ana", sorteos: 5, vence: FIN_DE_DICIEMBRE },
    ]);
  });

  it("con GRATIS_MES en 0 o vacía todo da igual que hoy: una sola vez por persona, 3 sorteos por 60 días", async () => {
    for (const GRATIS_MES of ["0", ""]) {
      const m = montarAltas({ GRATIS_MES, GRATIS_MES_TOPE: "1" });
      const [ana, beto] = [m.persona("usr_ana"), m.persona("usr_beto")];
      expect(await m.gratis(ana.token)).toMatchObject({
        estado: 200,
        cuerpo: { regalo: "dado", sorteosSumados: 3, sorteos: { quedan: 3, proximoVence: { fecha: T0 + 60 * DIA_MS, cuantos: 3 } } },
      });
      // El tope del mes no cuenta: Beto lo recibe aunque el tope sea 1.
      expect(regaloDe(await m.gratis(beto.token)), GRATIS_MES).toBe("dado");
      // Lo que se anota es lo de siempre, sin el campo nuevo.
      expect(m.anotado).toContainEqual(["alta-bienvenida", { altaNueva: 1, sorteos: 3 }]);
      irA(m, DICIEMBRE);
      expect(await m.estado(ana.token)).toMatchObject({ cuerpo: { bienvenida: null } });
      expect(regaloDe(await m.gratis(ana.token)), GRATIS_MES).toBe("ya");
      expect(gratisDe(m, "usr_ana").map((d) => d.ref)).toEqual(["gratis:usr_ana"]);
      expect(await m.puerta.resumen()).not.toHaveProperty("gratisMes");
    }
  });
});

describe("las últimas 24 horas del mes, con un solo reloj", () => {
  it("con 24 horas justas por delante la renovación es la del mes que termina, un milisegundo después la del siguiente, y no se pierde ninguna", async () => {
    const m = montarAltas(MENSUAL);
    const ana = m.persona("usr_ana");
    await m.gratis(ana.token);
    // El 31 de diciembre a las 00:00 de La Paz: la de diciembre, que vale un día menos un milisegundo.
    irA(m, ENERO - DIA_MS);
    expect(regaloDe(await m.gratis(ana.token))).toBe("dado");
    expect(gratisDe(m, "usr_ana")[1]).toEqual({ ref: "mes:2026-12:usr_ana", sorteos: 5, vence: FIN_DE_DICIEMBRE });
    expect(FIN_DE_DICIEMBRE - m.hora()).toBe(DIA_MS - 1);
    expect(regaloDe(await m.gratis(ana.token))).toBe("ya");
    // Un milisegundo después ya es la de enero, que vence al final de enero: ni minutos de vida ni un mes perdido.
    irA(m, ENERO - DIA_MS + 1);
    expect(await m.estado(ana.token)).toMatchObject({ cuerpo: { bienvenida: { estado: "lista", sorteos: 5, renovacion: true } } });
    expect(await m.gratis(ana.token)).toMatchObject({ cuerpo: { regalo: "dado", sorteosSumados: 5 } });
    expect(gratisDe(m, "usr_ana")[2]).toEqual({ ref: "mes:2027-01:usr_ana", sorteos: 5, vence: FIN_DE_ENERO });
    // Dos pedidos más, en el último día y ya en enero: ya, sin sumar nada.
    expect(regaloDe(await m.gratis(ana.token))).toBe("ya");
    irA(m, ENERO);
    expect(regaloDe(await m.gratis(ana.token))).toBe("ya");
    expect(gratisDe(m, "usr_ana").map((d) => d.ref)).toEqual(["gratis:usr_ana", "mes:2026-12:usr_ana", "mes:2027-01:usr_ana"]);
    expect(await m.puerta.resumen()).toMatchObject({ gratisMes: { mes: "2027-01", dados: 1 } });
  });

  it("un primer regalo en las últimas 24 horas del mes es del mes que empieza: no hay otro de ese mes, y vale sus 60 días", async () => {
    const m = montarAltas(MENSUAL);
    const ana = m.persona("usr_ana");
    const tarde = FIN_DE_NOVIEMBRE - 3_600_000;
    irA(m, tarde);
    expect(regaloDe(await m.gratis(ana.token))).toBe("dado");
    expect(gratisDe(m, "usr_ana")).toEqual([{ ref: "gratis:usr_ana", sorteos: 5, vence: tarde + SESENTA }]);
    // En el mismo rato, el segundo pedido no es una renovación de diciembre.
    expect(regaloDe(await m.gratis(ana.token))).toBe("ya");
    expect(await m.estado(ana.token)).toMatchObject({ cuerpo: { bienvenida: null } });
    irA(m, DICIEMBRE);
    expect(regaloDe(await m.gratis(ana.token))).toBe("ya");
    expect(gratisDe(m, "usr_ana").map((d) => d.ref)).toEqual(["gratis:usr_ana"]);
    // El primer regalo no cuenta en el tope de ningún mes.
    expect(await m.puerta.resumen()).toMatchObject({ gratisMes: { mes: "2026-12", dados: 0 } });
    // Al final de diciembre ya puede pedir la de enero.
    irA(m, ENERO - DIA_MS + 1);
    expect(await m.estado(ana.token)).toMatchObject({ cuerpo: { bienvenida: { estado: "lista", renovacion: true } } });
  });

  it("con el tope de diciembre lleno en el último día de noviembre, la renovación no entra y una persona nueva sí", async () => {
    const m = montarAltas({ ...MENSUAL, GRATIS_MES_TOPE: "1" });
    const [ana, beto, carla] = [m.persona("usr_ana"), m.persona("usr_beto"), m.persona("usr_carla")];
    await m.gratis(ana.token);
    await m.gratis(beto.token);
    irA(m, FIN_DE_NOVIEMBRE - 3_600_000);
    expect(regaloDe(await m.gratis(ana.token))).toBe("dado");
    expect(gratisDe(m, "usr_ana")[1]).toEqual({ ref: "mes:2026-12:usr_ana", sorteos: 5, vence: FIN_DE_DICIEMBRE });
    expect(await m.gratis(beto.token)).toMatchObject({ cuerpo: { regalo: "lleno", sorteosSumados: 0 } });
    expect(m.anotado).toContainEqual(["alta-bienvenida-llena", { causa: "mes" }]);
    expect(regaloDe(await m.gratis(carla.token))).toBe("dado");
    expect(await m.puerta.resumen()).toMatchObject({ gratisMes: { mes: "2026-12", dados: 1, tope: 1 } });
    irA(m, DICIEMBRE);
    expect(await m.gratis(beto.token)).toMatchObject({ cuerpo: { regalo: "lleno" } });
  });
});

describe("el estado dice si es una renovación", () => {
  it("la primera vez sin el campo, y a quien ya recibió su primer regalo, renovacion en true, lista o llena", async () => {
    const m = montarAltas(MENSUAL);
    const ana = m.persona("usr_ana");
    const primera = await m.estado(ana.token);
    expect(primera).toMatchObject({ cuerpo: { bienvenida: { estado: "lista", sorteos: 5 } } });
    expect((primera.cuerpo as Record<string, unknown>).bienvenida).not.toHaveProperty("renovacion");
    await m.gratis(ana.token);
    irA(m, DICIEMBRE);
    expect(await m.estado(ana.token)).toMatchObject({ cuerpo: { acceso: "admin", bienvenida: { estado: "lista", sorteos: 5, renovacion: true } } });
    m.cupos.fijarAjuste("bienvenida_cerrada", "1", m.hora());
    expect(await m.estado(ana.token)).toMatchObject({ cuerpo: { bienvenida: { estado: "llena", sorteos: 5, renovacion: true } } });
  });

  it("con GRATIS_MES en 0 nunca lo dice", async () => {
    const m = montarAltas({ GRATIS_MES: "0" });
    const ana = m.persona("usr_ana");
    const r = await m.estado(ana.token);
    expect(r).toMatchObject({ cuerpo: { bienvenida: { estado: "lista", sorteos: 3 } } });
    expect((r.cuerpo as Record<string, unknown>).bienvenida).not.toHaveProperty("renovacion");
    expect(r.cuerpo).not.toHaveProperty("gratisMes");
  });

  it("dice el mes del regalo con el reloj del portero y cuánto le falta, también a quien ya lo recibió", async () => {
    const m = montarAltas(MENSUAL);
    const ana = m.persona("usr_ana");
    irA(m, ULTIMO_DIA - 60_000);
    expect(await m.estado(ana.token)).toMatchObject({ cuerpo: { gratisMes: { mes: "2026-11", faltaMs: 60_000 } } });
    await m.gratis(ana.token);
    expect(await m.estado(ana.token)).toMatchObject({ cuerpo: { bienvenida: null, gratisMes: { mes: "2026-11" } } });
    // En las últimas 24 horas ya es diciembre: falta hasta el cambio del portero a enero, 24 horas antes del 1 de enero.
    irA(m, ULTIMO_DIA + 1);
    const resp = await m.estado(ana.token);
    expect(resp).toMatchObject({
      cuerpo: { bienvenida: { estado: "lista", renovacion: true }, gratisMes: { mes: "2026-12", faltaMs: 31 * DIA_MS - 1 } },
    });
    const faltaMs = (resp.cuerpo as { gratisMes: { faltaMs: number } }).gratisMes.faltaMs;
    expect(faltaMs).toBe(31 * DIA_MS - 1);
    // Nunca más de lo que el sitio acepta (32 días).
    expect(faltaMs).toBeLessThan(32 * DIA_MS);
  });

  it("el cambio de mes durante la lectura de créditos no cambia la hora del estado: el regalo y su mes son del mismo mes", async () => {
    const m = montarAltas(MENSUAL);
    const ana = m.persona("usr_ana");
    irA(m, ULTIMO_DIA - 1);
    m.pm.alLeerCreditos = () => void m.mover(2);
    const res = await m.estado(ana.token);
    expect(m.pm.alLeerCreditos).toBeNull();
    expect(res).toMatchObject({ estado: 200, cuerpo: { bienvenida: { estado: "lista", sorteos: 5 }, gratisMes: { mes: "2026-11", faltaMs: 1 } } });
    expect((res.cuerpo as Record<string, unknown>).bienvenida).not.toHaveProperty("renovacion");
  });

  it("el plazo de respaldo del sitio vence en el mismo instante que el plazo que dice el portero", async () => {
    const m = montarAltas(MENSUAL);
    const ana = m.persona("usr_ana");
    const instantes = [ULTIMO_DIA - 60_000, ULTIMO_DIA - 1, ULTIMO_DIA, ULTIMO_DIA + 1, FIN_DE_NOVIEMBRE - 60_000, DICIEMBRE, DICIEMBRE + 60_000];
    for (const t of [...instantes, ENERO - DIA_MS - 1, ENERO - DIA_MS, ENERO - DIA_MS + 1, ENERO - 60_000, ENERO, FIN_DE_ENERO - DIA_MS + 1]) {
      irA(m, t);
      const r = await m.estado(ana.token);
      const { faltaMs } = (r.cuerpo as { gratisMes: { faltaMs: number } }).gratisMes;
      expect(hastaDelGratisMes(t), new Date(t).toISOString()).toBe(t + faltaMs + 1);
    }
  });

  it("faltaMs cae a cero justo cuando el mes del portero cambia", async () => {
    const m = montarAltas(MENSUAL);
    const ana = m.persona("usr_ana");
    irA(m, ULTIMO_DIA - 1);
    expect(await m.estado(ana.token)).toMatchObject({ cuerpo: { gratisMes: { mes: "2026-11", faltaMs: 1 } } });
    irA(m, ULTIMO_DIA);
    expect(await m.estado(ana.token)).toMatchObject({ cuerpo: { gratisMes: { mes: "2026-11", faltaMs: 0 } } });
    irA(m, ULTIMO_DIA + 1);
    expect(await m.estado(ana.token)).toMatchObject({ cuerpo: { gratisMes: { mes: "2026-12", faltaMs: 31 * DIA_MS - 1 } } });
  });
});

describe("la renovación nunca crea un alta", () => {
  const cuantasAltas = (m: Montaje) => Number(m.sql.exec("SELECT COUNT(*) AS n FROM altas").toArray()[0]?.n);
  /** Quien ganó un premio recibe su primer regalo en el alta de su cuenta (`cuenta:G…`), sin alta propia. */
  const conPrimerRegaloEnSuCuenta = async () => {
    const m = montarAltas({ ...MENSUAL, ALTAS_PREMIO: "1" });
    const gana = m.persona("usr_gana");
    const g = gana.cuenta as string;
    const premio = new AltasPorPremio(m.sql, m.cupos);
    const pedido = { contrato: "contrato-de-prueba", sorteo: "7", puesto: 0, cuenta: g, organizador: Keypair.random().publicKey(), ganadores: 3, sello: "a".repeat(64) };
    expect(premio.admitir(pedido, T0, { altasPremioDia: 100 }, () => null)).toMatchObject({ ok: true, estado: "admitida" });
    expect(regaloDe(await m.gratis(gana.token))).toBe("dado");
    expect(m.cupos.altaDe("usr_gana")).toBeNull();
    expect(cuantasAltas(m)).toBe(1);
    return { m, gana, g };
  };

  it("quien recibió su primer regalo en el alta de su cuenta y renueva sin cuenta: los recibe ahí, sin un alta nueva", async () => {
    const { m, gana, g } = await conPrimerRegaloEnSuCuenta();
    irA(m, DICIEMBRE);
    // Hoy la sesión llega sin cuenta.
    m.pm.billeteras.set("usr_gana", null);
    expect(await m.gratis(gana.token)).toMatchObject({ estado: 200, cuerpo: { regalo: "dado", sorteosSumados: 5 } });
    expect(cuantasAltas(m)).toBe(1);
    expect(m.cupos.altaDe("usr_gana")).toBeNull();
    const renovacion = m.sql
      .exec("SELECT usuario, cuenta, vence FROM derechos WHERE ref = ?", "mes:2026-12:usr_gana")
      .toArray()
      .map((f) => ({ usuario: String(f.usuario), cuenta: String(f.cuenta), vence: Number(f.vence) }));
    expect(renovacion).toEqual([{ usuario: `cuenta:${g}`, cuenta: g, vence: FIN_DE_DICIEMBRE }]);
    expect(m.anotado).toContainEqual(["alta-bienvenida", { altaNueva: 0, sorteos: 5, renovado: 1 }]);
  });

  it("si hoy llega con otra cuenta, no la pone en la del primer regalo: lleno con sin-alta, nada escrito, y el estado no la ofrece", async () => {
    const { m, gana } = await conPrimerRegaloEnSuCuenta();
    irA(m, DICIEMBRE);
    // Hoy la sesión llega con otra cuenta, que no tiene alta.
    m.pm.billeteras.set("usr_gana", Keypair.random().publicKey());
    expect(await m.estado(gana.token)).toMatchObject({ cuerpo: { bienvenida: { estado: "llena", sorteos: 5, renovacion: true } } });
    expect(await m.gratis(gana.token)).toMatchObject({ estado: 200, cuerpo: { regalo: "lleno", sorteosSumados: 0 } });
    expect(cuantasAltas(m)).toBe(1);
    expect(gratisDe(m, "usr_gana").map((d) => d.ref)).toEqual(["gratis:usr_gana"]);
    expect(m.anotado).toContainEqual(["alta-bienvenida-llena", { causa: "sin-alta" }]);
    expect(await m.puerta.resumen()).toMatchObject({ gratisMes: { mes: "2026-12", dados: 0 } });
  });

  it("si hoy llega con la misma cuenta del primer regalo, la renovación va ahí", async () => {
    const { m, gana, g } = await conPrimerRegaloEnSuCuenta();
    irA(m, DICIEMBRE);
    expect(await m.estado(gana.token)).toMatchObject({ cuerpo: { bienvenida: { estado: "lista", renovacion: true } } });
    expect(await m.gratis(gana.token)).toMatchObject({ estado: 200, cuerpo: { regalo: "dado", sorteosSumados: 5 } });
    expect(m.sql.exec("SELECT cuenta FROM derechos WHERE ref = ?", "mes:2026-12:usr_gana").toArray()).toEqual([{ cuenta: g }]);
  });

  it("sin ningún alta donde ponerla, lleno con la causa sin-alta y nada escrito", async () => {
    const { m, gana, g } = await conPrimerRegaloEnSuCuenta();
    irA(m, DICIEMBRE);
    m.pm.billeteras.set("usr_gana", null);
    m.sql.exec("DELETE FROM altas WHERE usuario = ?", `cuenta:${g}`);
    expect(await m.gratis(gana.token)).toMatchObject({ estado: 200, cuerpo: { regalo: "lleno", sorteosSumados: 0 } });
    expect(cuantasAltas(m)).toBe(0);
    expect(gratisDe(m, "usr_gana").map((d) => d.ref)).toEqual(["gratis:usr_gana"]);
    expect(m.anotado).toContainEqual(["alta-bienvenida-llena", { causa: "sin-alta" }]);
  });
});

describe("el tope del mes", () => {
  it("no cuenta ni frena los primeros regalos, tampoco los dados antes de prenderlo", async () => {
    // Con el gratis por mes apagado, dos personas reciben el regalo de siempre en noviembre.
    const antes = montarAltas();
    expect(regaloDe(await antes.gratis(antes.persona("usr_ana").token))).toBe("dado");
    expect(regaloDe(await antes.gratis(antes.persona("usr_beto").token))).toBe("dado");
    // Se prende a mitad de mes con un tope de 1: no hay renovaciones, y las personas nuevas lo reciben como siempre.
    const m = montarAltas({ ...MENSUAL, GRATIS_MES_TOPE: "1" }, { sql: antes.sql });
    expect(await m.puerta.resumen()).toMatchObject({ gratisMes: { mes: "2026-11", dados: 0, tope: 1 } });
    for (const u of ["usr_carla", "usr_dani", "usr_eli"]) {
      const p = m.persona(u);
      expect(await m.estado(p.token), u).toMatchObject({ cuerpo: { bienvenida: { estado: "lista", sorteos: 5 } } });
      expect(regaloDe(await m.gratis(p.token)), u).toBe("dado");
    }
    expect(m.anotado.some(([e, d]) => e === "alta-bienvenida-llena" && d?.causa === "mes")).toBe(false);
    expect(await m.puerta.resumen()).toMatchObject({ gratisMes: { mes: "2026-11", dados: 0, tope: 1, usados: 0 } });
  });

  it("con el tope en 0, nadie renueva y las personas nuevas lo reciben igual", async () => {
    const m = montarAltas({ ...MENSUAL, GRATIS_MES_TOPE: "0" });
    const ana = m.persona("usr_ana");
    expect(regaloDe(await m.gratis(ana.token))).toBe("dado");
    irA(m, DICIEMBRE);
    expect(await m.estado(ana.token)).toMatchObject({ cuerpo: { bienvenida: { estado: "llena", renovacion: true } } });
    expect(await m.gratis(ana.token)).toMatchObject({ cuerpo: { regalo: "lleno" } });
    expect(regaloDe(await m.gratis(m.persona("usr_beto").token))).toBe("dado");
  });

  it("mal escrito con el gratis por mes prendido: no se renueva a nadie, el primer regalo sigue y faltaAltas lo dice", async () => {
    const m = montarAltas({ ...MENSUAL, GRATIS_MES_TOPE: "cien" });
    const ana = m.persona("usr_ana");
    expect(await m.gratis(ana.token)).toMatchObject({ cuerpo: { regalo: "dado", sorteosSumados: 5 } });
    irA(m, DICIEMBRE);
    expect(await m.gratis(ana.token)).toMatchObject({ cuerpo: { regalo: "lleno" } });
    expect(m.anotado).toContainEqual(["alta-bienvenida-llena", { causa: "mes" }]);
    expect(regaloDe(await m.gratis(m.persona("usr_beto").token))).toBe("dado");
    const r = (await m.puerta.resumen()) as { faltaAltas?: string[] };
    expect(r.faltaAltas).toContain("gratis-mes");
  });

  it("las renovaciones del mes se leen por el índice de la referencia, no recorriendo toda la historia", () => {
    const m = montarAltas(MENSUAL);
    const plan = m.sql.db
      .prepare("EXPLAIN QUERY PLAN SELECT COUNT(*) AS n, COALESCE(SUM(usados), 0) AS u FROM derechos WHERE ref >= ? AND ref < ?")
      .all("mes:2026-11:", "mes:2026-11;") as Array<{ detail: string }>;
    expect(plan.map((p) => p.detail).join(" ")).toMatch(/USING (COVERING )?INDEX sqlite_autoindex_derechos/);
  });

  it("lleno, la renovación no entra, la cuenta sigue activa con lo que tenía y la causa es mes", async () => {
    const m = montarAltas({ ...MENSUAL, GRATIS_MES_TOPE: "1" });
    const [ana, beto] = [m.persona("usr_ana"), m.persona("usr_beto")];
    expect(regaloDe(await m.gratis(ana.token))).toBe("dado");
    expect(regaloDe(await m.gratis(beto.token))).toBe("dado");
    irA(m, DICIEMBRE);
    expect(regaloDe(await m.gratis(ana.token))).toBe("dado");
    expect(await m.estado(beto.token)).toMatchObject({ cuerpo: { bienvenida: { estado: "llena", sorteos: 5, renovacion: true } } });
    // Beto conserva los 5 de su primera vez, que siguen hasta sus 60 días.
    expect(await m.gratis(beto.token)).toMatchObject({ estado: 200, cuerpo: { regalo: "lleno", sorteosSumados: 0, sorteos: { quedan: 5 } } });
    expect(m.cupos.estaEnElLibro(beto.cuenta as string)).toBe(true);
    expect(m.anotado).toContainEqual(["alta-bienvenida-llena", { causa: "mes" }]);
    expect(gratisDe(m, "usr_beto").map((d) => d.ref)).toEqual(["gratis:usr_beto"]);
    expect(await m.puerta.resumen()).toMatchObject({ gratisMes: { mes: "2026-12", dados: 1, tope: 1, usados: 0 } });
  });

  it("cuenta las renovaciones y vuelve a empezar cada mes", async () => {
    const m = montarAltas({ ...MENSUAL, GRATIS_MES_TOPE: "1" });
    const [ana, beto, carla] = [m.persona("usr_ana"), m.persona("usr_beto"), m.persona("usr_carla")];
    await m.gratis(ana.token);
    await m.gratis(beto.token);
    irA(m, DICIEMBRE);
    expect(await m.puerta.resumen()).toMatchObject({ gratisMes: { mes: "2026-12", dados: 0, tope: 1 } });
    // Ana renueva y llena el tope de diciembre. Carla entra igual (es su primera vez), y Beto queda afuera este mes.
    expect(regaloDe(await m.gratis(ana.token))).toBe("dado");
    expect(regaloDe(await m.gratis(carla.token))).toBe("dado");
    expect(await m.gratis(beto.token)).toMatchObject({ cuerpo: { regalo: "lleno" } });
    expect(await m.puerta.resumen()).toMatchObject({ gratisMes: { mes: "2026-12", dados: 1, tope: 1 } });
    // En enero vuelve a empezar: Beto renueva.
    irA(m, ENERO);
    expect(await m.puerta.resumen()).toMatchObject({ gratisMes: { mes: "2027-01", dados: 0, tope: 1 } });
    expect(regaloDe(await m.gratis(beto.token))).toBe("dado");
    expect(await m.puerta.resumen()).toMatchObject({ gratisMes: { mes: "2027-01", dados: 1 } });
  });

  it("dos renovaciones a la vez con un solo lugar: entra una", async () => {
    const m = montarAltas({ ...MENSUAL, GRATIS_MES_TOPE: "1" });
    const [ana, beto] = [m.persona("usr_ana"), m.persona("usr_beto")];
    await m.gratis(ana.token);
    await m.gratis(beto.token);
    irA(m, DICIEMBRE);
    const res = await Promise.all([m.gratis(ana.token), m.gratis(beto.token)]);
    expect(res.map(regaloDe).sort()).toEqual(["dado", "lleno"]);
    expect(await m.puerta.resumen()).toMatchObject({ gratisMes: { mes: "2026-12", dados: 1 } });
  });

  it("el ajuste en caliente lo cambia sin desplegar, y en 0 vuelve al de la variable", async () => {
    const m = montarAltas({ ...MENSUAL, GRATIS_MES_TOPE: "100" });
    const [ana, beto, carla] = [m.persona("usr_ana"), m.persona("usr_beto"), m.persona("usr_carla")];
    await m.gratis(ana.token);
    await m.gratis(beto.token);
    irA(m, DICIEMBRE);
    expect(m.puerta.topeGratisMes()).toBe(100);
    m.cupos.fijarAjuste("gratis_mes_tope", "1", m.hora());
    expect(m.puerta.topeGratisMes()).toBe(1);
    expect(regaloDe(await m.gratis(ana.token))).toBe("dado");
    expect(regaloDe(await m.gratis(beto.token))).toBe("lleno");
    // El primer regalo no lo mira.
    expect(regaloDe(await m.gratis(carla.token))).toBe("dado");
    m.cupos.fijarAjuste("gratis_mes_tope", "0", m.hora());
    expect(m.puerta.topeGratisMes()).toBe(100);
    expect(regaloDe(await m.gratis(beto.token))).toBe("dado");
    m.cupos.fijarAjuste("gratis_mes_tope", "100001", m.hora());
    expect(m.puerta.topeGratisMes()).toBe(100);
  });

  it("la ruta de ajustes acepta el tope de 0 a 100.000, en enteros", async () => {
    const m = montarAltas(MENSUAL);
    const red: Red = {
      simular: async () => ({ ok: true, minResourceFee: 40_000 }),
      leerCuenta: async () => null,
      enviar: async () => ({ status: "PENDING" }),
      consultar: async () => ({ status: "NOT_FOUND" }),
    };
    const p = new Portero(m.cfg, m.cupos, red, await firmanteDe(Keypair.random().secret()), Keypair.random().publicKey(), m.hora);
    expect(p.ajustar("gratis_mes_tope", 300)).toBe(true);
    expect(m.cupos.ajuste("gratis_mes_tope")).toBe("300");
    expect(m.puerta.topeGratisMes()).toBe(300);
    expect(p.ajustar("gratis_mes_tope", 0)).toBe(true);
    expect(p.ajustar("gratis_mes_tope", 100_000)).toBe(true);
    expect(p.ajustar("gratis_mes_tope", 100_001)).toBe(false);
    expect(p.ajustar("gratis_mes_tope", 1.5)).toBe(false);
    expect(p.ajustar("gratis_mes_tope", -1)).toBe(false);
  });
});

describe("los frenos con el gratis por mes", () => {
  it("los frenos por día, hora y conexión cuentan personas nuevas: frenan a una nueva y no a quien renueva", async () => {
    const m = montarAltas({ ...MENSUAL, BIENVENIDA_DIA: "1", BIENVENIDA_HORA: "1", BIENVENIDA_POR_IP: "1" });
    const [ana, beto, carla] = [m.persona("usr_ana"), m.persona("usr_beto"), m.persona("usr_carla")];
    expect(regaloDe(await m.gratis(ana.token))).toBe("dado");
    irA(m, DICIEMBRE);
    expect(regaloDe(await m.gratis(beto.token))).toBe("dado");
    // Una persona nueva más, por la misma conexión y en la misma hora: el freno la para.
    expect(regaloDe(await m.gratis(carla.token))).toBe("lleno");
    expect(m.anotado.some(([e, d]) => e === "alta-bienvenida-llena" && ["dia", "hora", "conexion"].includes(String(d?.causa)))).toBe(true);
    // Ana renueva por la misma conexión y en la misma hora: los frenos no la cuentan.
    expect(await m.estado(ana.token)).toMatchObject({ cuerpo: { bienvenida: { estado: "lista", sorteos: 5 } } });
    expect(await m.gratis(ana.token)).toMatchObject({ cuerpo: { regalo: "dado", sorteosSumados: 5 } });
    // Y su renovación no suma para los frenos de personas nuevas: en las últimas 24 horas sigue habiendo una sola, Beto.
    expect(m.altas.regalosDesde(m.hora() - DIA_MS)).toBe(1);
  });

  it("el margen del regalo sí frena una renovación, y la cuenta sigue activa", async () => {
    const m = montarAltas({ ...MENSUAL, CREDITOS_POR_SORTEO: "0", CREDITOS_POR_ALTA: "0" });
    const ana = m.persona("usr_ana");
    await m.gratis(ana.token);
    irA(m, DICIEMBRE);
    // Un crédito menos que la base del piso y el margen de 3.000: el regalo no pasa.
    m.pm.creditos = 300 + 3000 - 1;
    expect(await m.estado(ana.token)).toMatchObject({ cuerpo: { acceso: "admin", bienvenida: { estado: "llena", sorteos: 5 } } });
    expect(await m.gratis(ana.token)).toMatchObject({ estado: 200, cuerpo: { regalo: "lleno", sorteosSumados: 0 } });
    expect(m.anotado).toContainEqual(["alta-bienvenida-llena", { causa: "margen" }]);
    expect(gratisDe(m, "usr_ana").map((d) => d.ref)).toEqual(["gratis:usr_ana"]);
  });

  it("cerrado en caliente, no se renueva", async () => {
    const m = montarAltas(MENSUAL);
    const ana = m.persona("usr_ana");
    await m.gratis(ana.token);
    irA(m, DICIEMBRE);
    m.cupos.fijarAjuste("bienvenida_cerrada", "1", m.hora());
    expect(await m.gratis(ana.token)).toMatchObject({ cuerpo: { regalo: "lleno" } });
    expect(m.anotado).toContainEqual(["alta-bienvenida-llena", { causa: "cerrado" }]);
  });
});
