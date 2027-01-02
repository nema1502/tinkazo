import { describe, expect, it } from "vitest";
import type { PorFirmar } from "../../../../src/cuenta-para-pagar/contrato";
import { CAJA } from "../../../../src/cuenta-para-pagar/red";
import { AJUSTE_PACKS_QR_CERRADO } from "../config";
import { usuarioDe } from "./cuenta";
import { ENV_PACKS, IP, MIN, type Montaje, cuerpoDe, montarPacks, personaDe, sesionDe } from "./montaje-prueba";

/** Los bordes de la compra con QR: un QR abandonado, un monto que no es justo, una autorización que envejece, dos pestañas, otro aparato. */

const DIA = 24 * 60 * MIN;
const AFUERA = "0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed";
const DIEZ = 4_159_730;
const caja = (m: Montaje) => Number(m.red.saldo(CAJA));
const con = (forma: "antes" | "despues", env = {}, o: Parameters<typeof montarPacks>[1] = {}) => {
  const m = montarPacks(env, { ...o, vieja: forma === "despues" });
  m.persona("ana");
  return m;
};
const pide = async (m: Montaje, producto = "eventos10", mas = {}, quien = "ana") => (await m.preparar(quien, producto, mas)).cuerpo as unknown as PorFirmar;
const firma = (m: Montaje, p: PorFirmar, aparato = 0, quien = "ana") => m.firmar(quien, m.huella(quien, p, aparato));
const mandar = async (m: Montaje, p: PorFirmar) => m.sacarFirmar("ana", { ...m.huella("ana", p), id: p.orden });
/** Lo que le falta confirmar, y confirmarlo. */
const confirmar = async (m: Montaje) => {
  const t = cuerpoDe(await m.ver("ana"));
  expect(t.estado).toBe("toque");
  return cuerpoDe(await firma(m, t as unknown as PorFirmar));
};
/** Con la plata adentro y la huella pendiente. */
const enToque = async (env = {}) => {
  const m = con("despues", env);
  const c = await m.comprar("ana");
  m.pagar();
  await m.pasan(MIN);
  return { m, orden: c.orden };
};
/** Ya compró una vez y le quedó esto en su cuenta. */
const conSaldo = async (monto: number, forma: "antes" | "despues" = "antes") => {
  const m = con(forma);
  await m.comprar("ana", "eventos4");
  m.pagar();
  await m.pasan(MIN);
  if (forma === "despues") await confirmar(m);
  m.red.entrar(m.suCuenta("ana"), monto);
  await m.pasan(12 * MIN);
  expect((await m.cuenta("ana")).cuerpo).toMatchObject({ saldo: monto });
  return m;
};

describe("un monto que no es justo", () => {
  it("unos centavos de más, con otro QR abandonado: el pack llega y lo demás queda suyo", async () => {
    const m = con("antes");
    await m.comprar("ana", "eventos25");
    await m.pasan(20 * MIN);
    await m.comprar("ana");
    m.pagar(undefined, DIEZ + 30_000);
    await m.pasan(3 * MIN);
    expect([m.tiene("ana"), caja(m)]).toEqual([10, DIEZ]);
    expect((await m.cuenta("ana")).cuerpo).toMatchObject({ saldo: 30_000 });
  });

  it("de más, y nadie pagó ninguno: es saldo suyo", async () => {
    const m = con("antes");
    await m.comprar("ana", "eventos4");
    await m.comprar("ana");
    m.red.entrar(m.suCuenta("ana"), 9_000_000);
    await m.pasan(15 * MIN);
    expect([m.tiene("ana"), caja(m)]).toEqual([0, 0]);
    expect((await m.cuenta("ana")).cuerpo).toMatchObject({ saldo: 9_000_000 });
  });

  it("si con esos bolivianos llegarían muchos más dólares que el precio, no hay QR: la página no lo firmaría", async () => {
    const m = con("despues");
    m.proveedor.llegan = "5.700000";
    expect((await m.preparar("ana")).cuerpo.motivo).toBe("cambio");
    expect(m.proveedor.cuantos("crear")).toBe(0);
  });
});

describe("lo entregado por adelantado se cobra igual", () => {
  const adelantado = async () => {
    const m = con("antes");
    await m.comprar("ana");
    m.proveedor.completar();
    await m.pasan(15 * MIN);
    expect(m.tiene("ana")).toBe(10);
    return m;
  };

  it("llega una millonésima menos: esa plata queda apartada, y con otro toque se cobra sin dar otro pack", async () => {
    const m = await adelantado();
    m.red.entrar(m.suCuenta("ana"), DIEZ - 1);
    await m.pasan(5 * MIN);
    expect((await m.cuenta("ana")).cuerpo).toMatchObject({ hay: false, saldo: 0 });
    expect((await m.sacar("ana", AFUERA)).cuerpo.motivo).toBe("nada");
    expect(cuerpoDe(await m.preparar("ana", "eventos4"))).toMatchObject({ estado: "toque", producto: "eventos10", monto: DIEZ - 1 });
    await confirmar(m);
    await m.pasan(MIN);
    expect([m.tiene("ana"), caja(m), m.esta.venta.libro.adelantadas().length]).toEqual([10, DIEZ - 1, 0]);
    expect(cuerpoDe(await m.ver("ana")).estado).toBe("listo");
  });

  it("llega mucho menos: tampoco se la lleva", async () => {
    const m = await adelantado();
    m.red.entrar(m.suCuenta("ana"), 2_000_000);
    await m.pasan(15 * MIN);
    expect((await m.sacar("ana", AFUERA)).cuerpo.motivo).toBe("nada");
    await confirmar(m);
    await m.pasan(MIN);
    expect([m.tiene("ana"), caja(m)]).toEqual([10, 2_000_000]);
  });
});

describe("una autorización que envejece", () => {
  it("confirmar al día nueve: la fecha es nueva, y el pack llega con ese toque", async () => {
    const { m } = await enToque();
    await m.pasan(9 * DIA);
    const t = cuerpoDe(await m.ver("ana"));
    expect(t.hasta * 1_000 - m.hora()).toBeGreaterThan(7 * DIA);
    expect((await firma(m, t as unknown as PorFirmar)).estado).toBe(200);
    await m.pasan(MIN);
    expect([m.tiene("ana"), caja(m)]).toEqual([10, DIEZ]);
  });

  it("la que tenía en la mano desde hace nueve días no se toma: se pide otra", async () => {
    const { m } = await enToque();
    const vieja = cuerpoDe(await m.ver("ana")) as unknown as PorFirmar;
    await m.pasan(9 * DIA);
    expect((await firma(m, vieja)).cuerpo.motivo).toBe("otra-vez");
    await confirmar(m);
    await m.pasan(MIN);
    expect(m.tiene("ana")).toBe(10);
  });

  it("con la huella antes, si venció sin poder cobrarse, otro toque la termina", async () => {
    const m = con("antes");
    await m.comprar("ana");
    const tope = m.esta.venta.frenos.topeDeComision;
    m.esta.venta.frenos.topeDeComision = 0n;
    m.pagar();
    await m.pasan(MIN);
    m.mover(9 * DIA);
    m.esta.venta.frenos.topeDeComision = tope;
    await m.pasan(MIN);
    expect(m.tiene("ana")).toBe(0);
    await confirmar(m);
    await m.pasan(MIN);
    expect([m.tiene("ana"), caja(m)]).toEqual([10, DIEZ]);
  });
});

describe("los frenos valen también al confirmar", () => {
  it.each([
    ["cerrada en caliente", (m: Montaje) => m.cupos.fijarAjuste(AJUSTE_PACKS_QR_CERRADO, "1", m.hora()), 503, "apagado"],
    ["pausada", (m: Montaje) => m.cupos.fijarAjuste("venta_pausada", "1", m.hora()), 503, "venta-pausada"],
    ["sin XLM guardado", (m: Montaje) => (m.mover(2 * MIN), void (m.mundo.xlm = 31)), 503, "guardado"],
    ["sin créditos", (m: Montaje) => (m.mover(2 * MIN), void (m.mundo.creditos = 5)), 503, "credito"],
    ["con otro precio, rato después", (m: Montaje) => (m.mover(10 * MIN), m.reiniciar({ PACKS_QR_PRECIOS: "eventos10:60:4.00" })), 409, "precio"],
  ] as const)("%s: no sale ningún QR", async (_que, pasa, estado, motivo) => {
    const m = con("antes");
    const p = await pide(m);
    pasa(m);
    const r = await firma(m, p);
    expect([r.estado, r.cuerpo.motivo, m.proveedor.cuantos("crear")]).toEqual([estado, motivo, 0]);
  });

  it("cerrada con la plata ya adentro: ese toque anda", async () => {
    const { m } = await enToque();
    m.cupos.fijarAjuste(AJUSTE_PACKS_QR_CERRADO, "1", m.hora());
    await confirmar(m);
    await m.pasan(MIN);
    expect(m.tiene("ana")).toBe(10);
  });

  it("dejar dos packs por confirmar no pasa el tope de la semana", async () => {
    const m = con("antes", { PACKS_QR_PERSONA_SEMANA: "10" });
    const [diez, veinticinco] = [await pide(m), await pide(m, "eventos25")];
    await firma(m, diez);
    m.pagar();
    await m.pasan(MIN);
    const r = await firma(m, veinticinco);
    expect([r.estado, r.cuerpo.motivo, m.proveedor.cuantos("crear")]).toEqual([409, "semana", 1]);
  });

  it("ni la espera de quien mandó afuera lo de una compra", async () => {
    const m = con("antes");
    const [diez, cuatro] = [await pide(m), await pide(m, "eventos4")];
    await firma(m, diez);
    m.pagar();
    m.red.vaciar(m.suCuenta("ana"));
    await m.pasan(30 * MIN);
    expect((await firma(m, cuatro)).cuerpo.motivo).toBe("mandado");
  });

  it("quien espera su turno tampoco recibe un QR si la venta se cerró", async () => {
    const m = con("antes");
    const p = await pide(m);
    m.proveedor.falla = { crear: 429 };
    expect(cuerpoDe(await firma(m, p)).estado).toBe("preparando");
    m.cupos.fijarAjuste(AJUSTE_PACKS_QR_CERRADO, "1", m.hora());
    m.proveedor.falla = {};
    await m.pasan(10 * MIN);
    expect(m.proveedor.ordenes.size).toBe(0);
    expect(cuerpoDe(await m.ver("ana", p.orden)).estado).toBe("vencida");
  });

  it("pero si solo no se pudo leer algo de afuera, sigue esperando y lo recibe", async () => {
    const m = con("antes");
    const p = await pide(m);
    m.proveedor.falla = { crear: 429 };
    await firma(m, p);
    m.reiniciar();
    m.proveedor.falla = {};
    m.mundo.creditos = null;
    await m.pasan(3 * MIN);
    expect(m.proveedor.ordenes.size).toBe(0);
    m.mundo.creditos = 5_000;
    await m.pasan(3 * MIN);
    expect(cuerpoDe(await m.ver("ana", p.orden)).estado).toBe("esperando");
  });
});

describe("pagar con lo que ya tiene", () => {
  it("mirar Usarlos y no confirmar no esconde un QR que después se paga", async () => {
    const m = con("antes");
    const { orden } = await m.comprar("ana");
    const vieja = m.proveedor.ultima();
    await m.pasan(20 * MIN);
    m.red.entrar(m.suCuenta("ana"), 5_000_000);
    await m.pasan(12 * MIN);
    expect(await pide(m, "eventos10", { con: "saldo" })).toMatchObject({ conSaldo: true });
    m.proveedor.completar(vieja);
    await m.pasan(3 * 60 * MIN);
    // El proveedor lo vio y los dólares no llegan: lo ve una persona, como cualquiera.
    expect(m.compra(orden)).toMatchObject({ estado: "mirando", motivo: "demorada" });
    expect((await m.lista()).cuerpo.pagadosSinRecibir).toMatchObject([{ orden }]);
    m.red.entrar(m.suCuenta("ana"), DIEZ);
    await m.pasan(60 * MIN);
    expect(m.tiene("ana")).toBe(10);
  });

  it("dos packs con la misma plata: el segundo no se toma, y nadie queda sin poder pedir un QR", async () => {
    const m = await conSaldo(5_000_000);
    const [diez, cuatro] = [await pide(m, "eventos10", { con: "saldo" }), await pide(m, "eventos4", { con: "saldo" })];
    expect((await firma(m, diez)).estado).toBe(200);
    const r = await firma(m, cuatro);
    expect([r.estado, r.cuerpo.motivo]).toEqual([409, "saldo"]);
    await m.pasan(5 * MIN);
    expect([m.tiene("ana"), m.esta.venta.libro.mando(personaDe("ana"))]).toEqual([14, null]);
  });
});

describe("mandarse la plata", () => {
  it("dice de qué compra es, antes de confirmar", async () => {
    const { m } = await enToque();
    expect((await m.cuenta("ana")).cuerpo).toMatchObject({ espera: "eventos10" });
    expect((await m.sacar("ana", AFUERA)).cuerpo).toMatchObject({ que: "salida", producto: "eventos10" });
    const otro = await conSaldo(1_000_000);
    expect((await otro.cuenta("ana")).cuerpo).toMatchObject({ espera: null });
    expect((await otro.sacar("ana", AFUERA)).cuerpo).toMatchObject({ producto: "" });
  });

  it("mientras va, la compra espera. Si no sale, sigue donde estaba y el pack se puede terminar", async () => {
    const { m, orden } = await enToque();
    const s = (await m.sacar("ana", AFUERA)).cuerpo as unknown as PorFirmar;
    const t = cuerpoDe(await m.ver("ana")) as unknown as PorFirmar;
    expect((await mandar(m, s)).cuerpo.salida).toMatchObject({ estado: "cobrando" });
    expect([m.compra(orden)?.resuelto, cuerpoDe(await m.ver("ana", orden)).motivo]).toEqual([null, "mandando"]);
    expect([(await m.preparar("ana")).cuerpo.motivo, (await firma(m, t)).cuerpo.motivo]).toEqual(["mandando", "mandando"]);
    m.red.cancelar(m.suCuenta("ana"), s.numero);
    await m.pasan(30 * MIN);
    expect((await m.cuenta("ana")).cuerpo).toMatchObject({ hay: true, salida: { estado: "caida" } });
    expect(m.esta.venta.resumen()).toMatchObject({ salidasCaidas: 1, salidasLentas: 0 });
    await confirmar(m);
    await m.pasan(MIN);
    expect([m.tiene("ana"), caja(m), m.esta.venta.libro.mando(personaDe("ana"))]).toEqual([10, DIEZ, null]);
  });

  it("una que lleva rato en camino se cuenta", async () => {
    const { m } = await enToque();
    const s = (await m.sacar("ana", AFUERA)).cuerpo as unknown as PorFirmar;
    m.red.noEntran = 500;
    await mandar(m, s);
    await m.pasan(5 * MIN);
    expect(m.esta.venta.resumen()).toMatchObject({ salidasLentas: 0 });
    await m.pasan(7 * MIN);
    expect(m.esta.venta.resumen()).toMatchObject({ salidasLentas: 1 });
  });

  it("confirmar una de antes, con el pago de una compra recién llegado, no se lleva esa compra", async () => {
    const m = await conSaldo(1_000_000, "despues");
    const s = (await m.sacar("ana", AFUERA)).cuerpo as unknown as PorFirmar;
    expect(s.monto).toBe(1_000_000);
    await m.comprar("ana");
    m.pagar();
    await m.pasan(MIN);
    expect((await mandar(m, s)).cuerpo.motivo).toBe("otra-vez");
    await confirmar(m);
    await m.pasan(MIN);
    expect(m.tiene("ana")).toBe(14);
  });
});

describe("los aparatos de quien compra", () => {
  const perder = (m: Montaje, cual: number) => m.sql.exec("UPDATE cuentas_llave SET estado = 'perdida' WHERE credencial = ?", m.misHuellas("ana")[cual]);

  it("uno que se prepara antes de que el proveedor la enlace también la abre, con el mismo usuario. Desde ahí queda fija", async () => {
    const m = con("antes");
    m.proveedor.falla = { enlazar: 429 };
    expect((await m.preparar("ana")).estado).toBe(503);
    const antes = m.suCuenta("ana");
    m.proveedor.falla = {};
    m.mover(MIN);
    m.persona("ana", "compu");
    const q = await pide(m);
    expect(q.cuenta).not.toBe(antes);
    expect(q.duenos).toHaveLength(2);
    m.persona("ana");
    expect(await pide(m)).toMatchObject({ cuenta: q.cuenta, duenos: q.duenos });
    expect(cuerpoDe(await firma(m, q, 1)).estado).toBe("esperando");
    m.pagar();
    await m.pasan(MIN);
    expect([m.tiene("ana"), caja(m)]).toEqual([10, DIEZ]);
    expect([...m.proveedor.enlazadas.keys()]).toEqual([await usuarioDe(ENV_PACKS.PACKS_QR_NOMBRE, personaDe("ana"))]);
  });

  it("perdió el que la abría y lo dijo en Tu cuenta: quien opera se la cambia, con el nuevo vuelve a comprar, y lo de antes sigue suyo", async () => {
    const m = con("antes");
    await m.comprar("ana", "eventos4");
    m.pagar();
    await m.pasan(MIN);
    const vieja = m.suCuenta("ana");
    m.persona("ana");
    perder(m, 0);
    // No se cambia sola: lo confirma quien opera.
    expect(await m.preparar("ana")).toEqual({ estado: 409, cuerpo: { motivo: "aparato-perdido" } });
    expect(m.suCuenta("ana")).toBe(vieja);
    expect((await m.admin("cambiar-cuenta", { correo: "ana@example.org", ref: "carta-9" })).cuerpo).toEqual({ ok: true });
    const p = await pide(m);
    expect([p.cuenta === vieja, p.duenos.map((d) => d.credencial)]).toEqual([false, [m.misHuellas("ana")[1]]]);
    await firma(m, p, 1);
    m.pagar();
    await m.pasan(MIN);
    expect([m.tiene("ana"), caja(m)]).toEqual([14, 1_830_281 + DIEZ]);
  });

  it("desde uno que no la abre no llega a pagar: lo dice antes del QR", async () => {
    const m = con("despues");
    await m.comprar("ana", "eventos4");
    m.pagar();
    await m.pasan(MIN);
    await confirmar(m);
    await m.pasan(MIN);
    m.persona("ana", "compu");
    const desde = (aca: unknown) => m.esta.venta.atender({ accion: "preparar", token: sesionDe("ana"), ip: IP, producto: "eventos10", con: undefined, para: undefined, correo: undefined, aca });
    const ordenes = m.proveedor.ordenes.size;
    expect(await desde([m.misHuellas("ana")[1]])).toEqual({ estado: 409, cuerpo: { motivo: "otro-aparato", aparato: "celular" } });
    expect(m.proveedor.ordenes.size).toBe(ordenes);
    expect(cuerpoDe(await desde([m.misHuellas("ana")[0]])).estado).toBe("firmar");
  });

  it("uno marcado perdido no autoriza nada más. El otro sí", async () => {
    const m = con("despues");
    m.persona("ana", "compu");
    const p = await pide(m);
    await firma(m, p);
    m.pagar();
    await m.pasan(MIN);
    perder(m, 0);
    const t = cuerpoDe(await m.ver("ana")) as unknown as PorFirmar;
    expect((await firma(m, t)).cuerpo.motivo).toBe("otro-aparato");
    const s = (await m.sacar("ana", AFUERA)).cuerpo as unknown as PorFirmar;
    expect((await mandar(m, s)).cuerpo.motivo).toBe("otro-aparato");
    expect((await firma(m, t, 1)).estado).toBe(200);
    await m.pasan(MIN);
    expect(m.tiene("ana")).toBe(10);
  });

  it("quien opera la cambia: con un pago a medias, un QR reciente o las mismas huellas, no. Con saldo, solo si lo dice", async () => {
    const m = con("antes");
    const cambiar = (datos: object) => m.admin("cambiar-cuenta", { orden, ref: "carta-1", ...datos });
    const { orden } = await m.comprar("ana");
    expect((await cambiar({})).cuerpo.motivo).toBe("en-curso");
    await m.pasan(20 * MIN);
    expect((await cambiar({})).cuerpo).toMatchObject({ motivo: "qr-reciente", desde: expect.any(Number) });
    m.pagar(undefined, DIEZ + 1_000_000);
    await m.pasan(3 * MIN);
    expect((await cambiar({})).cuerpo.motivo).toBe("mismas-huellas");
    const vieja = m.suCuenta("ana");
    m.persona("ana", "compu");
    expect((await cambiar({})).cuerpo).toEqual({ motivo: "tiene-saldo", usd: "1" });
    expect((await m.admin("cambiar-cuenta", { correo: "ana@example.org", ref: "carta-1", dejar: true })).cuerpo).toEqual({ ok: true });
    expect((await cambiar({})).cuerpo.motivo).toBe("sin-cuenta");
    const p = await pide(m);
    expect([p.cuenta === vieja, p.duenos.length, p.conSaldo]).toEqual([false, 2, false]);
    await firma(m, p, 1);
    m.pagar();
    await m.pasan(MIN);
    expect([m.tiene("ana"), Number(m.red.saldo(vieja))]).toEqual([20, 1_000_000]);
    // La de antes queda guardada, con lo que tiene.
    const { exportarPacksConQr } = await import("./libro");
    expect(exportarPacksConQr(m.sql).qr_cuentas_viejas).toMatchObject([{ cuenta: vieja, ref: "carta-1", saldo: 1_000_000 }]);
  });

  it("un aviso tarde de un QR de la cuenta de antes se lee con el usuario de antes", async () => {
    const m = con("antes");
    const una = await m.comprar("ana");
    const vieja = m.proveedor.ultima();
    await m.pasan(9 * DIA);
    m.persona("ana", "compu");
    expect((await m.admin("cambiar-cuenta", { orden: una.orden, ref: "carta-2" })).cuerpo).toEqual({ ok: true });
    const p = await pide(m);
    m.proveedor.pagar(vieja);
    expect((await m.ruta(await m.proveedor.aviso(vieja)))?.status).toBe(200);
    expect(m.compra(una.orden)).toMatchObject({ estado: "mirando", motivo: "cuenta-distinta" });
    // Y el pago de la compra nueva es de la nueva, aunque valgan lo mismo.
    await firma(m, p, 1);
    m.pagar();
    await m.pasan(3 * MIN);
    expect([m.compra(p.orden)?.estado, m.tiene("ana"), m.compra(una.orden)?.estado]).toEqual(["listo", 10, "mirando"]);
  });
});

describe("la fila y los descansos", () => {
  it("dos packs de la misma persona esperando turno: sale un solo QR, el del último que pidió", async () => {
    const m = con("antes");
    const [diez, cuatro] = [await pide(m), await pide(m, "eventos4")];
    m.proveedor.falla = { crear: "corte" };
    await firma(m, diez);
    m.mover(1_000);
    await firma(m, cuatro);
    m.proveedor.falla = {};
    await m.pasan(3 * MIN);
    expect([m.proveedor.ordenes.size, cuerpoDe(await m.ver("ana", cuatro.orden)).estado]).toEqual([1, "esperando"]);
  });

  it("un no del proveedor a una persona no le saca el pack a los demás. A la segunda, sí", async () => {
    const m = con("antes");
    for (const g of ["beto", "nora"]) m.persona(g);
    m.proveedor.sinRuta = "LIMITE_DE_LA_PERSONA";
    expect((await m.preparar("ana")).cuerpo.motivo).toBe("proveedor");
    m.proveedor.sinRuta = null;
    expect((await m.preparar("ana")).cuerpo.motivo).toBe("proveedor");
    expect((await m.preparar("beto", "eventos4")).estado).toBe(200);
    expect((await m.preparar("nora")).estado).toBe(200);
    m.proveedor.sinRuta = "LIMITE_DE_LA_PERSONA";
    expect((await m.preparar("beto")).cuerpo.motivo).toBe("proveedor");
    m.proveedor.sinRuta = null;
    m.mover(3 * MIN);
    m.proveedor.cuantos("precio");
    const pedidos = m.proveedor.cuantos("precio");
    expect([(await m.preparar("nora")).cuerpo.motivo, m.proveedor.cuantos("precio")]).toEqual(["proveedor", pedidos]);
  });
});

describe("la lista de precios no espera a nadie", () => {
  const nunca = () => new Promise<never>(() => undefined);

  it("con algo de afuera que no contesta, la primera vez espera poco, y después contesta con lo último que supo", async () => {
    const m = con("antes");
    expect((await m.esta.venta.oferta(null, IP)).qr).toEqual({ abierto: true });
    m.mover(3 * MIN);
    m.esta.venta.d.creditos = nunca;
    const antes = performance.now();
    expect((await m.esta.venta.oferta(sesionDe("ana"), IP)).qr).toEqual({ abierto: true });
    expect(performance.now() - antes).toBeLessThan(1_000);
    m.reiniciar();
    m.esta.venta.d.creditos = nunca;
    expect((await m.esta.venta.oferta(null, IP)).qr.abierto).toBe(false);
    expect(performance.now() - antes).toBeLessThan(5_000);
  });
});

describe("lo que se guarda y lo que se cuenta", () => {
  const correos = (m: Montaje) => m.sql.exec("SELECT correo FROM qr_compras ORDER BY creada").toArray().map((f) => f.correo);

  it("el correo de un QR que nadie pagó se borra cuando se lo deja de mirar", async () => {
    const m = con("despues");
    await m.comprar("ana", "eventos10", { correo: "ana@example.org" });
    await m.pasan(DIA);
    expect(correos(m)).toEqual(["ana@example.org"]);
    await m.pasan(8 * DIA);
    expect(correos(m)).toEqual([null]);
  });

  it("y el de quien no llegó a confirmar, también", async () => {
    const m = con("despues");
    await m.preparar("ana", "eventos10", { correo: "ana@example.org" });
    expect(correos(m)).toEqual(["ana@example.org"]);
    await m.pasan(9 * DIA);
    expect(correos(m)).toEqual([null]);
  });

  it("la que se devolvió, o a la que le llegó de menos, lo borra en el acto", async () => {
    const m = con("despues");
    await m.comprar("ana", "eventos10", { correo: "ana@example.org" });
    m.pagar(undefined, 2_000_000);
    await m.pasan(2 * MIN);
    expect(correos(m)).toEqual([null]);
  });

  it("un QR vencido dice si después de pagarlo falta un toque", async () => {
    for (const forma of ["antes", "despues"] as const) {
      const m = con(forma);
      await m.comprar("ana");
      await m.pasan(20 * MIN);
      expect(cuerpoDe(await m.ver("ana"))).toMatchObject({ estado: "vencida", falta: forma === "despues" });
    }
  });

  it("quien opera ve las que esperan un toque, y a cuáles no les salió un correo", async () => {
    const { m, orden } = await enToque();
    m.persona("beto");
    await m.comprar("beto", "eventos4", { correo: "beto@example.org" });
    m.pagar();
    await m.pasan(40 * MIN);
    expect(m.esta.venta.resumen()).toMatchObject({ enToque30: 2, enToqueSinCorreo: 1 });
    expect((await m.lista()).cuerpo.enToque).toEqual([
      { orden, producto: "eventos10", monto: "4.15973", desde: expect.any(Number), correo: false },
      { orden: expect.any(String), producto: "eventos4", monto: "1.830281", desde: expect.any(Number), correo: true },
    ]);
  });
});
