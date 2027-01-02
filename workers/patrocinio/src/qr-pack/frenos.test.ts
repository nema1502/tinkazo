import { describe, expect, it } from "vitest";
import type { PorFirmar } from "../../../../src/cuenta-para-pagar/contrato";
import { CAJA, DOLAR } from "../../../../src/cuenta-para-pagar/red";
import { AJUSTE_PACKS_QR_CERRADO } from "../config";
import { guardadoDe } from "./guardado";
import { IP, MIN, type Montaje, SEG, cuerpoDe, montarPacks, sesionDe } from "./montaje-prueba";

/** Lo que cierra la venta, lo que espera su turno, lo que alguien se manda, y qué pasa si el proveedor se corta. */

const DIA = 24 * 60 * MIN;
const AFUERA = "0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed";
const qr = async (m: Montaje, quien: string | null = null) => (await m.esta.venta.oferta(quien && sesionDe(quien), IP)).qr;
const uno = (env = {}, o: Parameters<typeof montarPacks>[1] = {}) => {
  const m = montarPacks(env, o);
  m.persona("ana");
  return m;
};
const avisos = (m: Montaje) => m.correos.map((c) => c.que);

describe("lo que cierra la venta", () => {
  it.each([
    ["el ajuste en caliente", (m: Montaje) => m.cupos.fijarAjuste(AJUSTE_PACKS_QR_CERRADO, "1", m.hora()), "apagado"],
    ["la venta pausada", (m: Montaje) => m.cupos.fijarAjuste("venta_pausada", "1", m.hora()), "venta-pausada"],
    ["pocos créditos", (m: Montaje) => void (m.mundo.creditos = 99), "credito"],
    ["sin saber los créditos", (m: Montaje) => void (m.mundo.creditos = null), "credito"],
    ["la cuenta que cobra sin comisión", (m: Montaje) => void (m.red.fondos = 10n ** 17n), "proveedor"],
    ["el puente, si dice que no", (m: Montaje) => void (m.mundo.puente = { cobrar: false }), "proveedor"],
    ["sin XLM para cumplir lo vendido", (m: Montaje) => void (m.mundo.xlm = 31), "guardado"],
  ])("%s", async (_que, romper, motivo) => {
    const m = uno();
    romper(m);
    expect(await qr(m, "ana")).toEqual({ abierto: false, motivo });
    const r = await m.preparar("ana");
    expect([r.estado, r.cuerpo.motivo]).toEqual([503, motivo]);
    expect([m.proveedor.cuantos("crear"), m.sql.exec("SELECT COUNT(*) AS n FROM qr_compras").toArray()]).toEqual([0, [{ n: 0 }]]);
  });

  it("si el puente no contesta, se vende igual", async () => {
    const m = uno();
    m.mundo.puente = "cualquier cosa";
    expect(await qr(m, "ana")).toEqual({ abierto: true });
  });

  it("solo con la cuenta de Tinkazo, y solo para quien está en el piloto", async () => {
    const m = uno({ PACKS_QR_PILOTO: `v1:${"a".repeat(64)}` });
    expect(await qr(m, "ana")).toEqual({ abierto: false, motivo: "fuera-del-piloto" });
    expect(await qr(m)).toEqual({ abierto: false, motivo: "fuera-del-piloto" });
    const todos = uno();
    const { token } = todos.persona("ana2") ? todos : todos;
    void token;
    expect((await todos.esta.venta.oferta("otra.sesion", IP)).qr.abierto).toBe(true);
  });

  it("cerrar en caliente no corta a quien tiene su QR: lo paga y recibe lo suyo", async () => {
    const m = uno();
    await m.comprar("ana");
    m.cupos.fijarAjuste(AJUSTE_PACKS_QR_CERRADO, "1", m.hora());
    m.pagar();
    await m.pasan(MIN);
    expect(m.tiene("ana")).toBe(10);
  });

  it("lo que el proveedor no quiere descansa solo: lo demás se sigue vendiendo", async () => {
    const m = uno();
    m.proveedor.llegan = "3.000000";
    expect((await m.preparar("ana")).cuerpo.motivo).toBe("cambio");
    m.proveedor.llegan = null;
    expect((await m.preparar("ana")).cuerpo.motivo).toBe("cambio");
    expect((await m.preparar("ana", "eventos4")).estado).toBe(200);
    const o = await m.esta.venta.oferta(sesionDe("ana"), IP);
    expect([o.qr, Object.keys(o.bs).includes("eventos10"), Object.keys(o.bs).includes("eventos4")]).toEqual([{ abierto: true }, false, true]);
    m.mover(6 * MIN);
    expect((await m.preparar("ana")).estado).toBe(200);
  });
});

describe("los topes", () => {
  it("cuarenta personas piden el QR más caro y no pagan: la venta sigue abierta", async () => {
    const m = montarPacks({ PACKS_QR_SEMANA: "300" });
    for (let i = 0; i < 40; i++) {
      m.persona(`x${i}`);
      expect((await m.comprar(`x${i}`, "eventos60")).estado).toBe("esperando");
    }
    m.persona("ana");
    expect(await qr(m, "ana")).toEqual({ abierto: true });
  });

  it("lo pagado cuenta entero, termine o no en un pack, con un correo al 60 % y otro al 85 %", async () => {
    const m = montarPacks({ PACKS_QR_SEMANA: "40" });
    for (let i = 0; i < 5; i++) {
      m.persona(`y${i}`);
      await m.comprar(`y${i}`, "eventos25");
      m.pagar();
      await m.pasan(MIN);
    }
    expect(avisos(m).filter((a) => a === "semana")).toHaveLength(2);
    m.persona("ana");
    expect((await m.preparar("ana", "eventos25")).cuerpo.motivo).toBe("tope-semanal");
    expect((await m.preparar("ana", "eventos4")).cuerpo.motivo).toBe("tope-semanal");
    await m.pasan(7 * DIA);
    expect((await m.preparar("ana", "eventos4")).estado).toBe(200);
  });

  it("una persona tiene su tope de la semana, y se le dice desde cuándo puede", async () => {
    const m = uno({ PACKS_QR_PERSONA_SEMANA: "10" });
    await m.comprar("ana");
    m.pagar();
    await m.pasan(MIN);
    const pagada = m.hora();
    const no = await m.preparar("ana", "eventos25");
    expect([no.estado, no.cuerpo.motivo]).toEqual([409, "semana"]);
    expect(Math.abs(cuerpoDe(no).desde - pagada - 7 * DIA)).toBeLessThan(2 * MIN);
    expect((await m.preparar("ana", "eventos4")).estado).toBe(200);
  });

  it("seis QR por hora y por persona", async () => {
    const m = uno();
    const packs = ["eventos10", "eventos4"];
    for (let i = 0; i < 6; i++) expect((await m.comprar("ana", packs[i % 2])).estado).toBe("esperando");
    const no = await m.preparar("ana", packs[0]);
    expect([no.estado, no.cuerpo.motivo]).toEqual([429, "intentos"]);
    m.mover(61 * MIN);
    expect((await m.preparar("ana", packs[0])).estado).toBe(200);
  });

  it("pedir el QR de otro pack cierra el que estaba abierto. Si ya se había pagado, se sigue con ese", async () => {
    const m = uno();
    const diez = await m.comprar("ana");
    await m.comprar("ana", "eventos4");
    expect(m.proveedor.cuantos("cancelar")).toBe(1);
    expect(cuerpoDe(await m.ver("ana", diez.orden)).estado).toBe("vencida");
    m.proveedor.pagar();
    const otra = await m.comprar("ana");
    expect(otra).toMatchObject({ producto: "eventos4", estado: "visto" });
    expect(m.proveedor.cuantos("crear")).toBe(2);
  });

  it("cincuenta personas firman en un minuto con diez órdenes por minuto: todas reciben su QR, en orden y una sola vez", async () => {
    const m = montarPacks({ PACKS_QR_SEMANA: "5000" });
    const gente = Array.from({ length: 50 }, (_, i) => `z${i}`);
    const pedidos: PorFirmar[] = [];
    for (const g of gente) {
      m.persona(g);
      pedidos.push((await m.preparar(g, "eventos4")).cuerpo as unknown as PorFirmar);
    }
    m.proveedor.ordenesPorMinuto = 10;
    for (const [i, g] of gente.entries()) {
      m.mover(SEG);
      const c = cuerpoDe(await m.firmar(g, m.huella(g, pedidos[i] as PorFirmar)));
      expect(["esperando", "preparando"]).toContain(c.estado);
    }
    const llegaron = () => gente.filter((g) => m.sql.exec("SELECT 1 AS n FROM qr_ordenes o JOIN qr_compras c ON c.orden = o.compra WHERE c.orden = ? AND o.mostrado IS NOT NULL", pedidos[gente.indexOf(g)]?.orden).toArray().length > 0);
    await m.pasan(90 * SEG);
    const primeras = llegaron();
    expect(primeras.length).toBeGreaterThanOrEqual(20);
    expect(primeras).toEqual(gente.slice(0, primeras.length));
    await m.pasan(8 * MIN);
    expect(llegaron()).toHaveLength(50);
    expect(m.proveedor.ordenes.size).toBe(50);
  });
});

describe("lo que alguien se manda", () => {
  const conSaldo = async (env = {}) => {
    const m = uno(env);
    await m.comprar("ana");
    m.pagar(undefined, 6_000_000);
    await m.pasan(2 * MIN);
    return m;
  };
  const mandar = async (m: Montaje, destino = AFUERA) => {
    const p = await m.sacar("ana", destino);
    return p.estado === 200 ? m.sacarFirmar("ana", { ...m.huella("ana", p.cuerpo as unknown as PorFirmar), id: p.cuerpo.orden }) : p;
  };

  it("manda todo lo que no está comprometido, también con la venta cerrada", async () => {
    const m = await conSaldo();
    m.cupos.fijarAjuste(AJUSTE_PACKS_QR_CERRADO, "1", m.hora());
    expect((await m.cuenta("ana")).cuerpo).toMatchObject({ hay: true, usd: "1.84", alcanza: [] });
    expect((await mandar(m)).cuerpo.salida).toMatchObject({ estado: "cobrando", destino: AFUERA, monto: 1_840_270 });
    await m.pasan(MIN);
    expect((await m.cuenta("ana")).cuerpo).toMatchObject({ hay: false, salida: { estado: "listo" } });
    expect([Number(m.red.saldo(AFUERA)), Number(m.red.saldo(m.suCuenta("ana")))]).toEqual([1_840_270, 0]);
  });

  it.each([
    ["el contrato del dólar", DOLAR],
    ["la caja", CAJA],
    ["la misma cuenta", null],
    ["una mal escrita", AFUERA.toLowerCase()],
    ["una con una letra cambiada", AFUERA.replace("5a", "6a")],
    ["cualquier cosa", 7],
  ])("no manda a %s", async (_que, destino) => {
    const { conMayusculas } = await import("../../../../src/cuenta-para-pagar/direccion");
    const m = await conSaldo();
    expect((await m.sacar("ana", destino ?? conMayusculas(m.suCuenta("ana")))).cuerpo).toEqual({ motivo: "destino" });
  });

  it("desde diez centavos, de a una, y dos veces por día", async () => {
    const m = await conSaldo();
    await mandar(m);
    expect((await m.sacar("ana", AFUERA)).cuerpo.motivo).toBe("en-curso");
    await m.pasan(MIN);
    expect((await m.sacar("ana", AFUERA)).cuerpo.motivo).toBe("nada");
    for (const quedan of [200_000, 99_999]) m.red.entrar(m.suCuenta("ana"), quedan);
    m.mover(MIN);
    expect((await mandar(m)).estado).toBe(200);
    await m.pasan(MIN);
    m.red.entrar(m.suCuenta("ana"), 500_000);
    m.mover(MIN);
    expect((await m.sacar("ana", AFUERA)).cuerpo.motivo).toBe("intentos");
  });

  it("lo que ya se autorizó para una compra no se manda", async () => {
    const m = uno();
    await m.comprar("ana");
    // El cobro salió y todavía no entró en ningún bloque: la plata sigue en su cuenta, y ya tiene destino.
    m.red.noEntran = 50;
    m.pagar();
    await m.pasan(8 * SEG);
    expect(m.red.saldo(m.suCuenta("ana"))).toBeGreaterThan(0n);
    expect((await m.sacar("ana", AFUERA)).cuerpo.motivo).toBe("nada");
  });
});

describe("si el proveedor se corta", () => {
  it("la venta se cierra sola, quien pagó queda en la lista con su prueba, y el botón entrega hasta lo aprobado", async () => {
    const m = montarPacks({ PACKS_QR_FIRMA: "despues", PACKS_QR_ENTREGA_MANO: "50" });
    const gente = Array.from({ length: 30 }, (_, i) => `w${i}`);
    for (const g of gente) {
      m.persona(g);
      await m.comprar(g, "eventos4");
      m.proveedor.pagar();
      await m.ruta(await m.proveedor.aviso(m.proveedor.ultima()));
    }
    m.proveedor.falla = { enlazar: "corte", precio: "corte", crear: "corte", leer: "corte" };
    await m.pasan(20 * MIN);
    m.persona("ana");
    expect(await qr(m, "ana")).toEqual({ abierto: false, motivo: "proveedor" });
    expect(avisos(m).filter((a) => a === "proveedor")).toHaveLength(1);
    const lista = (await m.lista()).cuerpo;
    expect(lista.pagadosSinRecibir).toHaveLength(30);
    expect((lista.pagadosSinRecibir as object[])[0]).toMatchObject({ producto: "eventos4", monto: "1.9", prueba: expect.any(Number) });
    const r = await m.entregarPagados();
    expect(r.cuerpo).toMatchObject({ entregados: 26, quedan: { tope: 4 }, usado: "49.4", tope: "50" });
    expect(gente.filter((g) => m.tiene(g) === 4)).toHaveLength(26);
    // Tocarlo otra vez no da dos veces.
    expect((await m.entregarPagados()).cuerpo).toMatchObject({ entregados: 0 });
    // Vuelve, y a los diez minutos de andar bien se abre sola.
    m.proveedor.falla = {};
    await m.pasan(60 * MIN);
    expect(gente.filter((g) => m.tiene(g) === 4)).toHaveLength(26);
  }, 60_000);

  it("sin un monto aprobado, no entrega nada", async () => {
    const m = uno();
    expect(await m.entregarPagados()).toEqual({ estado: 409, cuerpo: { motivo: "sin-aprobar" } });
  });

  it("no entrega a mano si a su cuenta entró algo, aunque ya no esté", async () => {
    const m = uno({ PACKS_QR_FIRMA: "despues", PACKS_QR_ENTREGA_MANO: "50" });
    await m.comprar("ana");
    m.proveedor.pagar();
    await m.pasan(MIN);
    m.red.entrar(m.suCuenta("ana"), 3_000_000);
    m.red.vaciar(m.suCuenta("ana"));
    expect((await m.entregarPagados()).cuerpo.entregados).toBe(0);
  });

  it("tres lecturas sin respuesta cierran la venta, y se abre sola cuando lleva diez minutos andando bien", async () => {
    const m = uno();
    await m.comprar("ana");
    m.proveedor.falla = { leer: 503 };
    await m.pasan(3 * MIN);
    expect(await qr(m, "ana")).toEqual({ abierto: false, motivo: "proveedor" });
    m.proveedor.falla = {};
    await m.pasan(MIN);
    expect(await qr(m, "ana")).toEqual({ abierto: false, motivo: "proveedor" });
    await m.pasan(11 * MIN);
    expect(await qr(m, "ana")).toEqual({ abierto: true });
  });
});

describe("lo que ve quien opera", () => {
  it("lo que hay que mirar se avisa una vez, y darlo o devolverlo es una sola vez", async () => {
    const m = uno();
    const c = await m.comprar("ana");
    m.proveedor.cambiar(m.proveedor.ultima(), { status: "HELD" });
    await m.pasan(60 * MIN);
    expect(avisos(m)).toEqual(["resolver"]);
    expect((await m.lista()).cuerpo).toMatchObject({ porResolver: 1, compras: [{ orden: c.orden, motivo: "retenida", bs: "50" }] });
    expect((await m.admin("dar", { orden: c.orden, ref: "caso-1" })).cuerpo).toEqual({ ok: true, repetido: false, porCobrar: true });
    expect((await m.admin("dar", { orden: c.orden, ref: "caso-1" })).cuerpo).toEqual({ ok: true, repetido: true });
    expect((await m.admin("devolver", { orden: c.orden, ref: "caso-1" })).estado).toBe(409);
    expect(m.tiene("ana")).toBe(10);
    expect(cuerpoDe(await m.ver("ana", c.orden)).estado).toBe("listo");
  });

  it("una retenida que al final llega se cobra y se entrega sola", async () => {
    const m = uno();
    await m.comprar("ana");
    m.proveedor.cambiar(m.proveedor.ultima(), { status: "HELD" });
    await m.pasan(30 * MIN);
    m.pagar();
    await m.pasan(60 * MIN);
    expect([m.tiene("ana"), m.esta.venta.libro.porResolver().length]).toEqual([10, 0]);
  });

  it("los créditos y la comisión se avisan antes de cerrar, una vez", async () => {
    const m = uno();
    m.mundo.creditos = 400;
    m.red.fondos = 3n * 10n ** 18n;
    expect(await qr(m, "ana")).toEqual({ abierto: true });
    await m.pasan(60 * MIN);
    expect(avisos(m).sort()).toEqual(["comision", "creditos"]);
  });

  it("si el correo no sale se reintenta, y el estado lleva cifras y ninguna persona", async () => {
    const m = uno();
    m.mundo.correoFalla = true;
    await m.comprar("ana");
    m.proveedor.cambiar(m.proveedor.ultima(), { status: "HELD" });
    await m.pasan(5 * MIN);
    m.mundo.correoFalla = false;
    await m.pasan(70 * MIN);
    expect(avisos(m)).toEqual(["resolver"]);
    const estado = JSON.stringify(m.esta.venta.resumen());
    expect(estado).not.toMatch(/v1:|0x[0-9a-f]{40}/);
    expect(m.esta.venta.resumen()).toMatchObject({ vende: true, porResolver: 1, turnoEnVuelo: null, adelantadas: 0, guardado: { debe: "0" } });
  });
});

describe("el XLM de lo vendido", () => {
  it("se debe la parte que le queda a cada pack, y lo que está en camino", () => {
    const guardar = new Map([["a", 20], ["b", 100]]);
    expect(guardadoDe({ guardar, sinUsar: [{ producto: "a", parte: 0.5 }, { producto: "b", parte: 1 }, { producto: "viejo", parte: 1 }], enCamino: ["a"], saldo: 1_000, gratisPorDia: 100 })).toEqual({ debe: 230, hay: 800, packs: 5 });
  });

  it("lo vendido va sumando, y al llegar al tope la venta se cierra. Lo ya comprado se usa igual", async () => {
    const m = montarPacks({ PACKS_XLM_GUARDAR: "eventos4:10,eventos10:10,eventos25:10,eventos60:10" });
    m.mundo.xlm = 30 + 25;
    for (const g of ["ana", "beto"]) {
      m.persona(g);
      await m.comprar(g, "eventos4");
      m.pagar();
      await m.pasan(2 * MIN);
    }
    m.persona("nora");
    expect((await m.preparar("nora", "eventos4")).cuerpo.motivo).toBe("guardado");
    await m.pasan(2 * MIN);
    expect(avisos(m)).toContain("guardado");
    expect([m.tiene("ana"), m.tiene("beto")]).toEqual([4, 4]);
  });
});
