import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type PedidoSellar, problemaDeRespuesta } from "../../../../src/llave/contrato-portero";
import { FrenoDeSellar } from "./freno-por-hora";
import { atenderLlaveEnElObjeto } from "./index-llave";
import { ANA, BETO, T, montarSello } from "./sellar-montaje-prueba";
import { horaDeLaRonda } from "../sello-tarde";
import { passkeyDePrueba } from "./sellar-prueba";
import { reiniciarFrenosDeSellar } from "./sellar";
import { sellarPorHora } from "./topes-llave";

/**
 * Lo barato primero al sellar: lo que se decide con la base (la intención viva y los topes de la persona) va antes de cualquier
 * llamada a la red, y un freno en la memoria del objeto, por persona y por conexión, acota lo que un mismo pedido repetido o una
 * cuenta que firma sin parar le puede costar a la red.
 */

const ANA_PASSKEY = passkeyDePrueba("freno-ana");
const BETO_PASSKEY = passkeyDePrueba("freno-beto");
const HORA = 3_600_000;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: T });
  reiniciarFrenosDeSellar();
});
afterEach(() => {
  vi.useRealTimers();
});

type Montaje = Awaited<ReturnType<typeof montarSello>>;

/** Cuenta cada llamada a la red del montaje, sin cambiar lo que contesta. */
function contarRed(m: Montaje): () => number {
  const espias = (["ultimoLedger", "leerEntradas", "leerEnTodos", "simular", "secuencia", "enviar", "consultar"] as const).map((k) => vi.spyOn(m.red, k));
  return () => espias.reduce((n, e) => n + e.mock.calls.length, 0);
}

/** Un pedido de sellar desde la conexión `ip`. */
async function desde(m: Montaje, ip: string, pedido: PedidoSellar) {
  const r = await atenderLlaveEnElObjeto({ ruta: "sellar", pedido, sesion: null, anfitrion: "127.0.0.1", ip }, m.contexto);
  expect(problemaDeRespuesta("sellar", r.estado, r.cuerpo), `${r.estado} ${JSON.stringify(r.cuerpo)}`).toBeNull();
  return r;
}

describe("sellar mira los topes de la persona antes de llamar a la red", () => {
  it("sin sorteos, con el cupo del mes lleno o con la bolsa llena, no sale ninguna llamada", async () => {
    const m = await montarSello();
    const cuenta = m.cuentaDe(ANA_PASSKEY, ANA);
    const llamadas = contarRed(m);
    expect(await m.llamar(m.cuerpo(m.pedido(ANA_PASSKEY, cuenta)))).toMatchObject({ estado: 402, cuerpo: { motivo: "sin-sorteos" } });
    m.darSorteos(ANA);
    m.cupos.fijarAjuste("llave_sellos_mes", "1", T);
    m.sql.exec("INSERT INTO cuentas (cuenta, mes, sellos, sorteos) VALUES (?, '2026-12', 1, 0)", ANA);
    expect(await m.llamar(m.cuerpo(m.pedido(ANA_PASSKEY, cuenta)))).toMatchObject({ estado: 429, cuerpo: { motivo: "cupo-mes" } });
    m.cupos.fijarAjuste("llave_sellos_mes", "0", T);
    m.cupos.reservarGasto({ hash: "f".repeat(64), cuenta, titular: ANA, metodo: "crear", estimado: 1, vence: 1 }, T, 10);
    m.sql.exec("UPDATE uso SET metodo = 'seal', estado = 'ok', real = 900000000 WHERE hash = ?", "f".repeat(64));
    expect(await m.llamar(m.cuerpo(m.pedido(ANA_PASSKEY, cuenta)))).toEqual({ estado: 503, cuerpo: { motivo: "bolsa" } });
    expect(llamadas()).toBe(0);
    expect(m.filas()).toHaveLength(0);
  });

  it("la misma lista con otra firma contesta en-curso sin llamar a la red, aunque ya no queden sorteos", async () => {
    const m = await montarSello();
    const cuenta = m.cuentaDe(ANA_PASSKEY, ANA);
    m.darSorteos(ANA, 1);
    expect((await m.llamar(m.cuerpo(m.pedido(ANA_PASSKEY, cuenta)))).estado).toBe(200);
    await m.libres();
    expect(m.quedan(ANA)).toBe(0);
    const llamadas = contarRed(m);
    expect(await m.llamar(m.cuerpo(m.pedido(ANA_PASSKEY, cuenta, { nonce: 43n })))).toMatchObject({ estado: 409, cuerpo: { motivo: "en-curso", nonce: "42" } });
    expect(llamadas()).toBe(0);
  });

  it("con todo en orden el sello sale igual, y lo que cambió mientras esperaba a la red se vuelve a mirar al reservar", async () => {
    const m = await montarSello();
    const cuenta = m.cuentaDe(ANA_PASSKEY, ANA);
    m.darSorteos(ANA, 1);
    // Otro pedido de la persona gasta su último sorteo mientras este simula.
    m.red.antesDeSimular = () => {
      m.sql.exec("UPDATE derechos SET usados = sorteos WHERE usuario = ?", ANA);
    };
    expect(await m.llamar(m.cuerpo(m.pedido(ANA_PASSKEY, cuenta)))).toMatchObject({ estado: 402, cuerpo: { motivo: "sin-sorteos" } });
    expect(m.red.enviados).toHaveLength(0);
    expect(m.filas()).toHaveLength(0);
  });
});

describe("el freno de sellar, por persona y por conexión", () => {
  /** La red ya va 49 s antes de la ronda: un pedido con todo en orden pregunta el último ledger y se rechaza, sin mandar nada. */
  function conLaRondaCerca(m: Montaje): () => void {
    const antes = m.red.cierreS;
    m.red.cierreS = horaDeLaRonda(m.datos().ronda) - 49;
    return () => void (m.red.cierreS = antes);
  }

  it("pasado el tope de la persona, 429 con la hora en que se libera y sin llamar a la red; otra persona de la misma conexión sigue", async () => {
    const m = await montarSello();
    const ana = m.cuentaDe(ANA_PASSKEY, ANA);
    const beto = m.cuentaDe(BETO_PASSKEY, BETO);
    m.darSorteos(ANA);
    m.darSorteos(BETO);
    m.cupos.fijarAjuste("llave_sellar_persona_hora", "3", T);
    const volver = conLaRondaCerca(m);
    const llamadas = contarRed(m);
    // El mismo cuerpo, con la misma firma, una y otra vez.
    const repetido = m.cuerpo(m.pedido(ANA_PASSKEY, ana));
    for (let i = 0; i < 3; i++) expect((await desde(m, "10.0.0.1", repetido)).estado).toBe(409);
    expect(llamadas()).toBe(3);
    expect(await desde(m, "10.0.0.1", repetido)).toEqual({ estado: 429, cuerpo: { motivo: "ip", reintentarEn: T + HORA } });
    // Ni cambiando de conexión.
    expect((await desde(m, "10.9.9.9", repetido)).estado).toBe(429);
    expect(llamadas()).toBe(3);
    expect(m.eventos).toContainEqual(["llave-sellar", { resultado: "freno-persona" }]);
    volver();
    expect((await desde(m, "10.0.0.1", m.cuerpo(m.pedido(BETO_PASSKEY, beto)))).estado).toBe(200);
    await m.libres();
    // Pasada la hora, vuelve a poder: ya no es el freno quien contesta.
    m.correr(HORA);
    expect((await desde(m, "10.0.0.1", m.cuerpo(m.pedido(ANA_PASSKEY, ana)))).cuerpo).not.toMatchObject({ motivo: "ip" });
  });

  it("pasado el tope de la conexión, 429 para esa conexión, y lo que ya frenó a una persona no le gasta lugar a las demás", async () => {
    const m = await montarSello();
    const ana = m.cuentaDe(ANA_PASSKEY, ANA);
    const beto = m.cuentaDe(BETO_PASSKEY, BETO);
    m.darSorteos(ANA);
    m.darSorteos(BETO);
    m.cupos.fijarAjuste("llave_sellar_persona_hora", "2", T);
    m.cupos.fijarAjuste("llave_sellar_grupo_hora", "3", T);
    conLaRondaCerca(m);
    const deAna = m.cuerpo(m.pedido(ANA_PASSKEY, ana));
    const deBeto = m.cuerpo(m.pedido(BETO_PASSKEY, beto));
    // Ana insiste de más: solo sus dos primeros pedidos cuentan para la sala.
    for (const estado of [409, 409, 429, 429, 429]) expect((await desde(m, "10.0.0.1", deAna)).estado).toBe(estado);
    expect((await desde(m, "10.0.0.1", deBeto)).estado).toBe(409);
    expect(await desde(m, "10.0.0.1", deBeto)).toEqual({ estado: 429, cuerpo: { motivo: "ip", reintentarEn: T + HORA } });
    expect(m.eventos).toContainEqual(["llave-sellar", { resultado: "freno-conexion" }]);
  });

  it("un pedido que se rechaza sin costo no cuenta: ni para la persona ni para su conexión", async () => {
    const m = await montarSello();
    const ana = m.cuentaDe(ANA_PASSKEY, ANA);
    const beto = m.cuentaDe(BETO_PASSKEY, BETO);
    m.darSorteos(BETO);
    m.cupos.fijarAjuste("llave_sellar_persona_hora", "1", T);
    m.cupos.fijarAjuste("llave_sellar_grupo_hora", "1", T);
    // Ana no tiene sorteos: insiste, y siempre se le dice eso.
    for (let i = 0; i < 5; i++) expect(await desde(m, "10.0.0.1", m.cuerpo(m.pedido(ANA_PASSKEY, ana)))).toMatchObject({ estado: 402, cuerpo: { motivo: "sin-sorteos" } });
    // El único lugar de la conexión sigue libre para quien sí puede.
    expect((await desde(m, "10.0.0.1", m.cuerpo(m.pedido(BETO_PASSKEY, beto)))).estado).toBe(200);
    await m.libres();
  });

  it("un sello que ya salió se contesta siempre, también a quien llegó a su tope", async () => {
    const m = await montarSello();
    const cuenta = m.cuentaDe(ANA_PASSKEY, ANA);
    m.darSorteos(ANA);
    m.cupos.fijarAjuste("llave_sellar_persona_hora", "1", T);
    const p = m.pedido(ANA_PASSKEY, cuenta);
    expect((await m.llamar(m.cuerpo(p))).estado).toBe(200);
    await m.libres();
    for (let i = 0; i < 3; i++) expect((await m.llamar(m.cuerpo(p))).estado).toBe(200);
    expect((await m.consultar(cuenta, p.nonce)).cuerpo).toMatchObject({ estado: "ok" });
    // La misma lista con otra firma dice que ya está en curso: nunca un freno que haga creer que no salió.
    expect((await m.llamar(m.cuerpo(m.pedido(ANA_PASSKEY, cuenta, { nonce: 43n })))).estado).toBe(409);
    expect((await m.llamar(m.cuerpo(m.pedido(ANA_PASSKEY, cuenta, { nonce: 44n, datos: { meta: "Otro" } })))).estado).toBe(429);
  });

  it("una firma mala no cuenta: nadie le gasta el lugar a una persona sin su passkey", async () => {
    const m = await montarSello();
    const cuenta = m.cuentaDe(ANA_PASSKEY, ANA);
    m.darSorteos(ANA);
    m.cupos.fijarAjuste("llave_sellar_persona_hora", "1", T);
    for (let i = 0; i < 4; i++) expect((await m.llamar(m.cuerpo(m.pedido(ANA_PASSKEY, cuenta, { firma: { firmaCon: BETO_PASSKEY } })))).estado).toBe(400);
    expect((await m.llamar(m.cuerpo(m.pedido(ANA_PASSKEY, cuenta)))).estado).toBe(200);
    await m.libres();
  });

  it("los topes de siempre no molestan a un evento: cien premios seguidos de una persona, y veinte personas por la misma salida", () => {
    const topes = sellarPorHora(() => undefined);
    expect(topes).toEqual({ persona: 300, grupo: 3_000 });
    const freno = new FrenoDeSellar();
    for (let p = 0; p < 20; p++) for (let i = 0; i < 100; i++) expect(freno.toca({ persona: `v1:${p}`, ip: "10.0.0.1" }, topes, T)).toBeNull();
  });

  it("agrupa una conexión IPv6 por su bloque, y nunca mezcla a una persona con una dirección", () => {
    const freno = new FrenoDeSellar();
    const topes = { persona: 10, grupo: 1 };
    expect(freno.toca({ persona: "v1:a", ip: "2001:db8:1:2::1" }, topes, T)).toBeNull();
    expect(freno.toca({ persona: "v1:b", ip: "2001:db8:1:2:ffff::9" }, topes, T)).toEqual({ que: "conexion", hasta: T + HORA });
    expect(freno.toca({ persona: "v1:b", ip: "2001:db8:1:3::1" }, topes, T)).toBeNull();
  });
});

describe("el freno por dirección de las firmas que fallan", () => {
  it("obedece el ajuste en caliente, cuenta las firmas que fallan y vuelve a pasar pasada la hora", async () => {
    const m = await montarSello();
    const cuenta = m.cuentaDe(ANA_PASSKEY, ANA);
    m.cupos.fijarAjuste("llave_sellar_grupo_hora", "2", T);
    expect(sellarPorHora((k) => (k === "llave_sellar_grupo_hora" ? "2" : undefined)).grupo).toBe(2);
    const mala = m.cuerpo(m.pedido(ANA_PASSKEY, cuenta, { firma: { firmaCon: BETO_PASSKEY } }));
    for (let i = 0; i < 2; i++) expect((await desde(m, "10.1.0.1", mala)).estado).toBe(400);
    expect(await desde(m, "10.1.0.1", mala)).toEqual({ estado: 429, cuerpo: { motivo: "ip", reintentarEn: T + HORA } });
    expect(m.eventos).toContainEqual(["llave-sellar", { resultado: "freno-ip" }]);
    // Pasada la hora, la misma firma mala vuelve a contestar su motivo.
    m.correr(HORA);
    expect(await desde(m, "10.1.0.1", mala)).toMatchObject({ estado: 400, cuerpo: { motivo: "firma" } });
  });

  it("la firma buena no cuenta para ese freno, y un sello ya enviado recibe siempre su estado", async () => {
    const m = await montarSello();
    const cuenta = m.cuentaDe(ANA_PASSKEY, ANA);
    m.darSorteos(ANA);
    m.cupos.fijarAjuste("llave_sellar_grupo_hora", "3", T);
    m.cupos.fijarAjuste("llave_sellar_persona_hora", "50", T);
    const buena = m.cuerpo(m.pedido(ANA_PASSKEY, cuenta));
    expect((await desde(m, "10.2.0.1", buena)).estado).toBe(200);
    await m.libres();
    // Tres firmas malas llenan el tope de la dirección.
    const mala = m.cuerpo(m.pedido(ANA_PASSKEY, cuenta, { nonce: 50n, firma: { firmaCon: BETO_PASSKEY } }));
    for (let i = 0; i < 3; i++) expect((await desde(m, "10.2.0.1", mala)).estado).toBe(400);
    expect((await desde(m, "10.2.0.1", mala)).estado).toBe(429);
    // El sello que ya salió contesta su estado y no un freno.
    expect((await desde(m, "10.2.0.1", buena)).estado).toBe(200);
  });

  it("con el tope de firmas malas lleno en la conexión, una firma buena de la misma conexión sigue su curso", async () => {
    const m = await montarSello();
    const ana = m.cuentaDe(ANA_PASSKEY, ANA);
    const beto = m.cuentaDe(BETO_PASSKEY, BETO);
    m.darSorteos(BETO);
    m.cupos.fijarAjuste("llave_sellar_grupo_hora", "2", T);
    m.cupos.fijarAjuste("llave_sellar_persona_hora", "50", T);
    const mala = m.cuerpo(m.pedido(ANA_PASSKEY, ana, { firma: { firmaCon: BETO_PASSKEY } }));
    for (let i = 0; i < 2; i++) expect((await desde(m, "10.3.0.1", mala)).estado).toBe(400);
    // Las firmas malas de esa conexión ya llegaron al tope; la firma buena de Beto sella igual.
    expect((await desde(m, "10.3.0.1", m.cuerpo(m.pedido(BETO_PASSKEY, beto)))).estado).toBe(200);
    await m.libres();
  });

  it("con la conexión llena, una cuenta sin fallos recibe el motivo de su propia firma, y recién el pedido siguiente espera", async () => {
    const m = await montarSello();
    const ana = m.cuentaDe(ANA_PASSKEY, ANA);
    const beto = m.cuentaDe(BETO_PASSKEY, BETO);
    m.cupos.fijarAjuste("llave_sellar_grupo_hora", "2", T);
    const deAna = m.cuerpo(m.pedido(ANA_PASSKEY, ana, { firma: { firmaCon: BETO_PASSKEY } }));
    for (let i = 0; i < 2; i++) expect((await desde(m, "10.4.0.1", deAna)).estado).toBe(400);
    // Beto firma con otro aparato: se le dice el motivo de su firma, no que espere.
    const deBeto = m.cuerpo(m.pedido(BETO_PASSKEY, beto, { firma: { firmaCon: ANA_PASSKEY } }));
    expect(await desde(m, "10.4.0.1", deBeto)).toMatchObject({ estado: 400, cuerpo: { motivo: "firma" } });
    expect(await desde(m, "10.4.0.1", deBeto)).toEqual({ estado: 429, cuerpo: { motivo: "ip", reintentarEn: T + HORA } });
  });

  it("quien firma bien sella aunque su cuenta tenga firmas que fallaron desde la misma conexión, con el tope lleno", async () => {
    const m = await montarSello();
    const ana = m.cuentaDe(ANA_PASSKEY, ANA);
    m.darSorteos(ANA);
    m.cupos.fijarAjuste("llave_sellar_grupo_hora", "2", T);
    for (const nonce of [50n, 51n]) {
      expect((await desde(m, "10.6.0.1", m.cuerpo(m.pedido(ANA_PASSKEY, ana, { nonce, firma: { firmaCon: BETO_PASSKEY } })))).estado).toBe(400);
    }
    // Otra firma que falla ya recibe el freno, aunque sea un pedido distinto.
    const otra = m.cuerpo(m.pedido(ANA_PASSKEY, ana, { nonce: 52n, firma: { firmaCon: BETO_PASSKEY } }));
    expect(await desde(m, "10.6.0.1", otra)).toEqual({ estado: 429, cuerpo: { motivo: "ip", reintentarEn: T + HORA } });
    // La de Ana, con su passkey y para el mismo sorteo, sella.
    expect((await desde(m, "10.6.0.1", m.cuerpo(m.pedido(ANA_PASSKEY, ana, { nonce: 52n })))).estado).toBe(200);
    await m.libres();
  });

  it("con el tope lleno, el mismo pedido que ya falló no se comprueba otra vez, y uno distinto sí", async () => {
    const m = await montarSello();
    const ana = m.cuentaDe(ANA_PASSKEY, ANA);
    m.cupos.fijarAjuste("llave_sellar_grupo_hora", "1", T);
    const verificar = vi.spyOn(crypto.subtle, "verify");
    try {
      const mala = m.cuerpo(m.pedido(ANA_PASSKEY, ana, { firma: { firmaCon: BETO_PASSKEY } }));
      expect((await desde(m, "10.7.0.1", mala)).estado).toBe(400);
      expect(verificar).toHaveBeenCalledTimes(1);
      for (let i = 0; i < 5; i++) expect((await desde(m, "10.7.0.1", mala)).estado).toBe(429);
      expect(verificar).toHaveBeenCalledTimes(1);
      const otra = m.cuerpo(m.pedido(ANA_PASSKEY, ana, { nonce: 60n, firma: { firmaCon: BETO_PASSKEY } }));
      for (let i = 0; i < 3; i++) expect((await desde(m, "10.7.0.1", otra)).estado).toBe(429);
      expect(verificar).toHaveBeenCalledTimes(2);
      // Desde una conexión sin fallos, el mismo pedido recibe el motivo de su firma.
      expect(await desde(m, "10.8.0.1", mala)).toMatchObject({ estado: 400, cuerpo: { motivo: "firma" } });
    } finally {
      verificar.mockRestore();
    }
  });

  it("un pedido idéntico a uno que falló se frena antes de leer la cuenta y de comprobar la firma", async () => {
    const m = await montarSello();
    const ana = m.cuentaDe(ANA_PASSKEY, ANA);
    m.cupos.fijarAjuste("llave_sellar_grupo_hora", "1", T);
    const mala = m.cuerpo(m.pedido(ANA_PASSKEY, ana, { firma: { firmaCon: BETO_PASSKEY } }));
    expect((await desde(m, "10.5.0.1", mala)).estado).toBe(400);
    const exec = vi.spyOn(m.sql, "exec");
    expect(await desde(m, "10.5.0.1", mala)).toEqual({ estado: 429, cuerpo: { motivo: "ip", reintentarEn: T + HORA } });
    expect(exec.mock.calls.filter(([consulta]) => String(consulta).includes("cuentas_llave"))).toEqual([]);
  });
});
