import { describe, expect, it } from "vitest";
import type { PorFirmar } from "../../../../src/cuenta-para-pagar/contrato";
import { CAJA } from "../../../../src/cuenta-para-pagar/red";
import { conMayusculas } from "../../../../src/cuenta-para-pagar/direccion";
import { IP, MIN, type Montaje, cuerpoDe, montarPacks, personaDe } from "./montaje-prueba";
import { ESPERA_ESTADO_MS } from "./venta";

/** Lo que se resuelve a mano sin que nadie cobre dos veces, la plata devuelta, una sola cuenta por persona, el techo de la semana y el servidor lento. */

const DIA = 24 * 60 * MIN;
const DIEZ = 4_159_730;
const caja = (m: Montaje) => Number(m.red.saldo(CAJA));
const con = (env = {}, o: Parameters<typeof montarPacks>[1] = {}) => {
  const m = montarPacks(env, o);
  m.persona("ana");
  return m;
};
const pide = async (m: Montaje, producto = "eventos10", mas = {}) => (await m.preparar("ana", producto, mas)).cuerpo as unknown as PorFirmar;
const firma = (m: Montaje, p: PorFirmar, aparato = 0) => m.firmar("ana", m.huella("ana", p, aparato));
const perder = (m: Montaje, cual = 0) => m.sql.exec("UPDATE cuentas_llave SET estado = 'perdida' WHERE credencial = ?", m.misHuellas("ana")[cual]);
/** Un pack comprado, y más plata en su cuenta. */
const conPlata = async (monto: number) => {
  const m = con();
  await m.comprar("ana", "eventos4");
  m.pagar();
  await m.pasan(MIN);
  m.red.entrar(m.suCuenta("ana"), monto);
  await m.pasan(12 * MIN);
  return m;
};

describe("una compra rara con la plata todavía en la cuenta de quien compró", () => {
  /** Pagó, y canceló el número antes de que se cobre: la plata sigue en su cuenta. */
  const rara = async () => {
    const m = con();
    const p = await pide(m);
    await firma(m, p);
    m.red.cancelar(p.cuenta, p.numero);
    m.pagar();
    await m.pasan(5 * MIN);
    expect(m.compra(p.orden)).toMatchObject({ estado: "mirando", motivo: "cobro-raro", llego: DIEZ, cobrado: null });
    return { m, orden: p.orden, hacer: (accion: "dar" | "devolver", mas = {}) => m.admin(accion, { orden: p.orden, ref: "caso-1", ...mas }) };
  };

  it.each(["dar", "devolver"] as const)("%s no hace nada y dice cuánto hay adentro", async (accion) => {
    const { m, orden, hacer } = await rara();
    expect(await hacer(accion)).toEqual({ estado: 409, cuerpo: { motivo: "en-su-cuenta", usd: "4.15973" } });
    expect([m.compra(orden)?.estado, m.compra(orden)?.resuelto, m.tiene("ana")]).toEqual(["mirando", null, 0]);
    // Sin la red no se sabe, y tampoco se hace.
    m.red.romper(4, "mudo");
    expect(await hacer(accion)).toEqual({ estado: 503, cuerpo: { motivo: "red" } });
    expect((await hacer(accion, { cobrar: true, dejar: true })).estado).toBe(400);
  });

  it.each(["dar", "devolver"] as const)("%s con cobrar: le pide otra vez su toque, con otro número, y se cobra una sola vez", async (accion) => {
    const { m, orden, hacer } = await rara();
    const numero = m.compra(orden)?.numero;
    expect((await hacer(accion, { cobrar: true })).cuerpo).toEqual({ ok: true, cobrar: true });
    const t = cuerpoDe(await m.ver("ana", orden)) as unknown as PorFirmar;
    expect([t.estado, t.monto, t.numero === numero]).toEqual(["toque", DIEZ, false]);
    await firma(m, t);
    await m.pasan(2 * MIN);
    expect([m.tiene("ana"), caja(m), m.compra(orden)?.cobrado !== null]).toEqual([10, DIEZ, true]);
  });

  it("devolver con dejar: la plata queda suya, no se devuelve ningún boliviano, y no se le dice que volvió a su banco", async () => {
    const { m, orden, hacer } = await rara();
    expect((await hacer("devolver", { dejar: true })).cuerpo).toEqual({ ok: true, repetido: false, devolver: null, motivo: "en-su-cuenta", quedaEnSuCuenta: "4.15973" });
    expect((await hacer("devolver")).cuerpo).toEqual({ ok: true, repetido: true, devolver: null, motivo: "en-su-cuenta" });
    expect((await m.cuenta("ana")).cuerpo).toMatchObject({ saldo: DIEZ });
    expect(cuerpoDe(await m.ver("ana", orden))).toEqual({ estado: "ninguna" });
    expect(m.tiene("ana")).toBe(0);
  });

  it("dar con dejar: se le da el pack y se dice lo que le quedó", async () => {
    const { m, hacer } = await rara();
    expect((await hacer("dar", { dejar: true })).cuerpo).toEqual({ ok: true, repetido: false, quedaEnSuCuenta: "4.15973" });
    expect(m.tiene("ana")).toBe(10);
  });

  it("si ya no está ahí, sigue como siempre: se devuelven los bolivianos, y no hay nada que cobrar", async () => {
    const { m, hacer } = await rara();
    m.red.vaciar(m.suCuenta("ana"));
    expect((await hacer("devolver", { cobrar: true })).cuerpo).toEqual({ motivo: "nada-que-cobrar" });
    expect((await hacer("devolver")).cuerpo).toEqual({ ok: true, repetido: false, devolver: "50", moneda: "BOB" });
  });
});

describe("una compra con lo que ya tenía en su cuenta", () => {
  const conSaldo = async () => {
    const m = await conPlata(5_000_000);
    const p = await pide(m, "eventos10", { con: "saldo" });
    return { m, p };
  };

  it("lo que se firma es el precio del pack, y dice todo lo que tiene", async () => {
    const { p } = await conSaldo();
    expect(p).toMatchObject({ conSaldo: true, monto: 4_490_000, tiene: 5_000_000 });
  });

  it("quitar el pack dice devolver los dólares que se cobraron, y a qué cuenta. Con el QR, los bolivianos", async () => {
    const { m, p } = await conSaldo();
    await firma(m, p);
    await m.pasan(2 * MIN);
    expect(m.tiene("ana")).toBe(14);
    expect((await m.administrar("packs-quitar", { orden: p.orden, ref: "dev-1" })).cuerpo).toEqual({ ok: true, repetido: false, devolver: "4.49", moneda: "USDC", a: conMayusculas(p.cuenta) });
    expect(cuerpoDe(await m.ver("ana", p.orden)).estado).toBe("ninguna");
    const conQr = m.esta.venta.libro.comprasDe(personaDe("ana"))[0]?.orden;
    expect((await m.administrar("packs-quitar", { orden: conQr, ref: "dev-2" })).cuerpo).toEqual({ ok: true, repetido: false, devolver: "22", moneda: "BOB" });
  });

  it("devolver una que nunca se cobró dice que no hay nada que devolver, y la lista lo muestra", async () => {
    const { m, p } = await conSaldo();
    m.red.cancelar(p.cuenta, p.numero);
    await firma(m, p);
    await m.pasan(5 * MIN);
    expect((await m.lista()).cuerpo.compras).toMatchObject([{ orden: p.orden, motivo: "cobro-raro", conSaldo: true }]);
    const devolver = () => m.admin("devolver", { orden: p.orden, ref: "dev-3" });
    expect((await devolver()).cuerpo).toEqual({ ok: true, repetido: false, devolver: null, motivo: "pago-con-saldo" });
    expect((await devolver()).cuerpo).toEqual({ ok: true, repetido: true, devolver: null, motivo: "pago-con-saldo" });
    expect((await m.cuenta("ana")).cuerpo).toMatchObject({ saldo: 5_000_000 });
  });

  it("devolver una que se cobró y no se pudo dar: los dólares, a su cuenta", async () => {
    const { m, p } = await conSaldo();
    m.esta.venta.libro.cambiarCompra(p.orden, { estado: "mirando", motivo: "cobro-raro", monto: p.monto, llego: p.monto, cobrado: m.hora() });
    expect((await m.admin("devolver", { orden: p.orden, ref: "dev-4" })).cuerpo).toEqual({ ok: true, repetido: false, devolver: "4.49", moneda: "USDC", a: conMayusculas(p.cuenta) });
  });
});

describe("la plata que volvió al banco", () => {
  it("si la devolvió el proveedor, lo dice, se cuenta, y puede pedir otro QR", async () => {
    const m = con();
    const { orden } = await m.comprar("ana");
    const o = m.proveedor.ultima();
    m.proveedor.pagar(o);
    await m.ruta(await m.proveedor.aviso(o));
    m.proveedor.devolver(o);
    await m.ruta(await m.proveedor.aviso(o));
    expect(cuerpoDe(await m.ver("ana", orden))).toMatchObject({ estado: "vencida", devuelta: true });
    expect(m.esta.venta.resumen()).toMatchObject({ devueltasHoy: 1 });
    // Lo que había autorizado no se usó, y sirve para el que sigue.
    expect(cuerpoDe(await m.preparar("ana")).estado).toBe("esperando");
  });

  it("si la devolvió quien opera, o se quitó el pack, también", async () => {
    const m = con();
    m.esta.venta.frenos.adelantosPorDia = 0;
    const { orden } = await m.comprar("ana");
    m.proveedor.completar();
    await m.pasan(3 * 60 * MIN);
    expect((await m.admin("devolver", { orden, ref: "dev-1" })).cuerpo).toMatchObject({ devolver: "50", moneda: "BOB", enCamino: true });
    expect(cuerpoDe(await m.ver("ana", orden))).toMatchObject({ estado: "vencida", devuelta: true });
    const dos = con();
    const c = await dos.comprar("ana");
    dos.pagar();
    await dos.pasan(MIN);
    await dos.administrar("packs-quitar", { orden: c.orden, ref: "dev-2" });
    expect(cuerpoDe(await dos.ver("ana", c.orden))).toMatchObject({ estado: "vencida", devuelta: true });
  });

  it("un QR que venció sin que nadie lo pague no dice eso", async () => {
    const m = con();
    await m.comprar("ana");
    await m.pasan(20 * MIN);
    expect(cuerpoDe(await m.ver("ana")).devuelta).toBeUndefined();
    expect(m.esta.venta.resumen()).toMatchObject({ devueltasHoy: 0 });
  });
});

it("un adelanto cuya plata entró y salió por fuera sigue contado como adelanto, avisa a los 8 días, y no cuenta como pago sin pack", async () => {
  const m = con();
  const { orden } = await m.comprar("ana");
  m.proveedor.completar();
  await m.pasan(15 * MIN);
  expect(m.tiene("ana")).toBe(10);
  m.red.entrar(m.suCuenta("ana"), DIEZ);
  await m.esta.venta.mirarCuentas([personaDe("ana")], true);
  m.red.vaciar(m.suCuenta("ana"));
  await m.pasan(10 * MIN);
  expect(m.compra(orden)).toMatchObject({ resuelto: "mandada", cobrado: null });
  expect(m.esta.venta.resumen()).toMatchObject({ adelantadas: 1, sinPackHoy: 0 });
  expect(m.correos.filter((c) => c.que === "adelanto")).toEqual([]);
  m.mover(8 * DIA);
  await m.esta.venta.vuelta();
  await m.esta.venta.vuelta();
  expect(m.correos.filter((c) => c.que === "adelanto")).toEqual([{ que: "adelanto", cuantos: 1 }]);
});

describe("una sola cuenta por persona", () => {
  it("sumar un aparato después del primer enlace no hace otra cuenta ni otro usuario, también si el enlace no llegó a contestar", async () => {
    for (const corte of [false, true]) {
      const m = con();
      if (corte) {
        m.proveedor.falla = { enlazar: "corte" };
        expect((await m.preparar("ana")).estado).toBe(503);
        m.proveedor.falla = {};
      } else await pide(m);
      const suya = m.suCuenta("ana");
      m.persona("ana", "compu");
      expect((await pide(m)).cuenta).toBe(suya);
      expect(new Set(m.proveedor.pedidos.map((p) => p.usuario)).size).toBe(1);
    }
  });

  it("con un aparato perdido y un QR sin pagar reciente no sale otro QR, y dice desde cuándo se puede cambiar", async () => {
    const m = con();
    m.persona("ana", "compu");
    await m.comprar("ana");
    await m.pasan(20 * MIN);
    perder(m);
    const ordenes = m.proveedor.ordenes.size;
    const r = await m.preparar("ana");
    expect(r).toEqual({ estado: 409, cuerpo: { motivo: "aparato-perdido", desde: expect.any(Number) } });
    expect([m.proveedor.ordenes.size, Math.round((Number(r.cuerpo.desde) - m.hora()) / DIA)]).toEqual([ordenes, 8]);
    m.mover(Number(r.cuerpo.desde) - m.hora() + MIN);
    expect((await m.admin("cambiar-cuenta", { correo: "ana@example.org", ref: "carta-1" })).cuerpo).toEqual({ ok: true });
    expect((await pide(m)).duenos.map((d) => d.credencial)).toEqual([m.misHuellas("ana")[1]]);
  });

  it("el aparato que se marca perdido entre ver el precio y confirmar, o esperando su turno, tampoco deja salir el QR", async () => {
    const m = con();
    m.persona("ana", "compu");
    const p = await pide(m);
    perder(m, 1);
    expect((await firma(m, p)).cuerpo.motivo).toBe("aparato-perdido");
    const otra = con();
    otra.persona("ana", "compu");
    otra.proveedor.falla = { crear: 429 };
    await otra.comprar("ana");
    perder(otra, 1);
    otra.proveedor.falla = {};
    await otra.pasan(5 * MIN);
    expect([m.proveedor.ordenes.size, otra.proveedor.ordenes.size]).toEqual([0, 0]);
  });
});

describe("con los servidores corridos entre sí, no se deja plata atrás", () => {
  /** El saldo sale de un bloque más nuevo que el que dicen los demás. */
  const atrasarLaPunta = (m: Montaje) => m.red.romper(4, { cambia: (metodo, _p, x) => (metodo === "eth_blockNumber" ? `0x${(Number(x) - 2).toString(16)}` : x) });
  /** El pago entra recién, y solo el saldo lo ve. */
  const entraRecien = (m: Montaje) => {
    m.mover(60_000);
    m.red.entrar(m.suCuenta("ana"), 1_000_000);
    atrasarLaPunta(m);
  };

  it("quien opera no cambia la cuenta sin haber guardado el saldo que leyó", async () => {
    const m = con();
    await m.comprar("ana", "eventos4");
    m.pagar();
    await m.pasan(MIN);
    await m.pasan(9 * DIA);
    const vieja = m.suCuenta("ana");
    m.persona("ana", "compu");
    entraRecien(m);
    const cambiar = () => m.admin("cambiar-cuenta", { correo: "ana@example.org", ref: "carta-1" });
    expect(await cambiar()).toEqual({ estado: 503, cuerpo: { motivo: "red" } });
    expect(m.suCuenta("ana")).toBe(vieja);
    m.red.arreglar();
    m.mover(60_000);
    expect((await cambiar()).cuerpo).toEqual({ motivo: "tiene-saldo", usd: "1" });
  });

  it("tampoco se cambia sola la que todavía no se enlazó", async () => {
    const m = con();
    m.proveedor.falla = { enlazar: 429 };
    await m.preparar("ana");
    m.proveedor.falla = {};
    const vieja = m.suCuenta("ana");
    m.persona("ana", "compu");
    entraRecien(m);
    expect(await m.preparar("ana")).toEqual({ estado: 503, cuerpo: { motivo: "red" } });
    expect(m.suCuenta("ana")).toBe(vieja);
    m.red.arreglar();
    m.mover(60_000);
    await m.preparar("ana");
    expect(m.suCuenta("ana")).toBe(vieja);
  });
});

it("nunca hay más de 2.900 dólares entre lo pagado y los QR que se pueden pagar, aunque se pidan todos juntos", async () => {
  const m = montarPacks({ PACKS_QR_SEMANA: "2900", PACKS_XLM_GUARDAR: "eventos4:0.001,eventos10:0.001,eventos25:0.001,eventos60:0.001" });
  const gente = Array.from({ length: 130 }, (_, i) => `g${i}`);
  const pedidos: PorFirmar[] = [];
  for (const g of gente) {
    m.persona(g);
    pedidos.push((await m.preparar(g, "eventos60")).cuerpo as unknown as PorFirmar);
  }
  // Todos confirman a la vez y con el precio ya vencido: entre mirar si entra y pedir su QR se pide otro precio, y en ese rato salen los demás.
  m.mover(3 * MIN);
  let soltar = (): void => undefined;
  m.proveedor.retener = new Promise((listo) => (soltar = listo));
  const todos = Promise.all(gente.map((g, i) => m.firmar(g, m.huella(g, pedidos[i] as PorFirmar))));
  while (m.proveedor.cuantos("precio") < 2 * gente.length) await new Promise((listo) => setTimeout(listo, 10));
  soltar();
  const r = await todos;
  const vivos = Number(m.sql.exec("SELECT SUM(previsto) AS n FROM qr_ordenes WHERE pedida IS NOT NULL").toArray()[0]?.n);
  expect(vivos).toBeGreaterThan(2_850_000_000);
  expect(vivos).toBeLessThanOrEqual(2_900_000_000);
  expect(new Set(r.filter((x) => x.estado !== 200).map((x) => x.cuerpo.motivo))).toEqual(new Set(["tope-semanal"]));
  // El que todavía entra se ofrece, y este no.
  expect(Object.keys((await m.esta.venta.oferta(null, IP)).bs)).not.toContain("eventos60");
});

it("con un servidor colgado, cómo va la compra se contesta con lo guardado, sin esperarlo", async () => {
  const m = con();
  const { orden } = await m.comprar("ana");
  m.proveedor.pagar();
  await m.pasan(MIN);
  expect(m.compra(orden)?.estado).toBe("visto");
  m.mover(MIN);
  m.esta.venta.red.saldos = () => new Promise(() => undefined);
  const antes = performance.now();
  expect(cuerpoDe(await m.ver("ana"))).toMatchObject({ estado: "visto", orden });
  expect(performance.now() - antes).toBeLessThan(ESPERA_ESTADO_MS + 1_500);
});

it("quien opera encuentra una compra pagada con el correo de la cuenta", async () => {
  const m = con();
  const { orden } = await m.comprar("ana");
  const buscar = async (correo: unknown) => {
    const r = await m.ruta(new Request("https://pm.tinkazo.app/v1/admin/packs-qr/buscar", { method: "POST", headers: { Authorization: `Bearer ${m.clave}` }, body: JSON.stringify({ correo }) }));
    return { estado: r?.status, cuerpo: await r?.json() };
  };
  // Un QR que nadie pagó no es una compra que devolver.
  expect(await buscar("ana@example.org")).toEqual({ estado: 200, cuerpo: { compras: [] } });
  m.pagar();
  await m.pasan(MIN);
  expect(await buscar("ana@example.org")).toEqual({ estado: 200, cuerpo: { compras: [{ orden, producto: "eventos10", bs: "50", conSaldo: false, pagada: expect.any(Number), estado: "listo" }] } });
  expect((await buscar("nadie@example.org")).estado).toBe(404);
  expect((await buscar(7)).estado).toBe(400);
});
