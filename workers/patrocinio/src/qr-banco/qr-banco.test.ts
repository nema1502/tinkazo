/** El cobro con el QR de un banco (#775), contra el servicio falso: ningún pago se pierde, ninguno entrega dos veces. */
import { describe, expect, it } from "vitest";
import { ServicioFalso } from "./falso";
import { MIN, cuerpoDe, montarQr } from "./montaje-prueba";
import { AJUSTE_FACTURA_QR, QR_POR_PERSONA_HORA } from "./qr-banco";
import { POR_PERSONA } from "./servicio-qr";

const HORA = 60 * MIN;
const DIA = 24 * HORA;

/** Una compra abierta con su QR a la vista. */
async function conQr(env: Parameters<typeof montarQr>[0] = {}) {
  const m = montarQr(env);
  const ana = m.persona("usr_ana");
  const r = await m.empezar(ana);
  expect(r.estado, JSON.stringify(r.cuerpo)).toBe(200);
  const { orden } = cuerpoDe(r);
  return { m, ana, orden, r };
}

describe("empezar", () => {
  it("da el QR con el monto del servidor y cuándo vence, y pide la alarma para el minuto", async () => {
    const { m, orden, r } = await conQr();
    expect(r.cuerpo).toMatchObject({ estado: "esperando", producto: "sorteo", bs: "6", vence: m.hora() + 5 * MIN });
    expect(cuerpoDe(r).qr).toMatch(/^data:image\/png;base64,/u);
    expect(m.servicio.dePedido(`${orden}-1`)).toMatchObject({ monto: 6, moneda: "BOB" });
    expect(m.banco.proxima()).toBe(m.hora() + MIN);
    expect(m.tiene("usr_ana")).toBe(0);
  });

  it("sin sesión no hay QR, y un producto sin precio en bolivianos o que no se vende tampoco", async () => {
    const m = montarQr({ QR_BANCO_PRECIOS: "sorteo:6,treinta:60" });
    const ana = m.persona("usr_ana");
    expect((await m.empezar(null)).estado).toBe(401);
    expect(await m.empezar(ana, "treinta")).toMatchObject({ estado: 400, cuerpo: { motivo: "producto" } });
    expect(await m.empezar(ana, "p10")).toMatchObject({ estado: 400 });
    expect(m.servicio.pedidos).toEqual([]);
    expect((await m.banco.atender({ accion: "precios" })).cuerpo).toEqual({ abierto: true, productos: [{ id: "sorteo", bs: "6", sorteos: 1, dias: 365 }] });
  });

  it("dos toques a la vez, y volver a entrar, dan el mismo QR", async () => {
    // Sin esperas distintas en la sesión: los dos llegan juntos hasta el final.
    const m = montarQr({}, { quien: async () => ({ ok: true, usuario: "usr_ana", freno: async () => ({ ok: true, mirar: () => null }) }) });
    const ana = m.persona("usr_ana");
    const [a, b] = await Promise.all([m.empezar(ana), m.empezar(ana)]);
    expect(a.cuerpo).toEqual(b.cuerpo);
    m.mover(2 * MIN);
    expect((await m.empezar(ana)).cuerpo).toEqual(a.cuerpo);
    expect(m.servicio.cobros.size).toBe(1);
    expect(m.servicio.llamadas("crear")).toBe(1);
  });

  it("el monto queda fijo al crear la compra, aunque cambie el precio", async () => {
    const { m, ana, orden } = await conQr();
    m.mover(7 * MIN);
    const caro = m.armar({ QR_BANCO_PRECIOS: "sorteo:9" });
    const otro = cuerpoDe(await caro.atender({ accion: "empezar", token: ana, ip: "1.1.1.1", producto: "sorteo", orden: undefined }));
    expect(otro).toMatchObject({ orden, bs: "6" });
    expect(m.servicio.dePedido(`${orden}-2`)?.monto).toBe(6);
  });

  it("la compra en dólares de la misma persona no toca la del QR, ni al revés", async () => {
    const { m, ana, orden } = await conQr();
    const usdc = (await m.ordenPorUnidad(ana, 1)).cuerpo as { orden: { id: string } };
    expect(usdc.orden.id).not.toBe(orden);
    await m.ordenPorUnidad(ana, 3);
    m.servicio.pagar(`${orden}-1`);
    expect(cuerpoDe(await (m.mover(MIN), m.ver(ana, orden))).estado).toBe("listo");
    expect(m.tiene("usr_ana")).toBe(1);
  });

  it("con la venta o las altas en pausa no sale un QR nuevo", async () => {
    for (const ajuste of ["venta_pausada", "altas_pausadas"]) {
      const m = montarQr();
      m.cupos.fijarAjuste(ajuste, "1", m.hora());
      expect((await m.empezar(m.persona("usr_ana"))).estado, ajuste).toBe(503);
      expect((await m.banco.atender({ accion: "precios" })).cuerpo).toEqual({ abierto: false, productos: [] });
      expect(m.servicio.pedidos).toEqual([]);
    }
  });
});

describe("el aviso no se cree", () => {
  it("se pregunta el estado, y entrega una sola vez con dos avisos a la vez y uno repetido", async () => {
    const { m, ana, orden } = await conQr();
    const c = m.servicio.pagar(`${orden}-1`);
    const dos = await Promise.all([m.avisar(c), m.avisar(c)]);
    expect(dos.map((x) => x.estado)).toEqual([200, 200]);
    expect(await m.avisar(c)).toMatchObject({ estado: 200, cuerpo: { repetido: true } });
    expect(m.tiene("usr_ana")).toBe(1);
    expect(m.filas()).toMatchObject([{ checkout: c.checkout, como: "bien", recibido: 600 }]);
    expect(cuerpoDe(await m.ver(ana, orden)).estado).toBe("listo");
  });

  it("uno que dice pagado cuando el servicio dice que no, no entrega nada", async () => {
    const { m, orden } = await conQr();
    const c = m.servicio.dePedido(`${orden}-1`) as NonNullable<ReturnType<ServicioFalso["dePedido"]>>;
    for (const estado of ["pending", "processing", "failed", "cancelled", "expired", "inventado"]) {
      c.estado = estado;
      expect(await m.avisar(c), estado).toMatchObject({ estado: 503, cuerpo: { motivo: "sin-confirmar" } });
    }
    expect(m.tiene("usr_ana")).toBe(0);
  });

  it("el cobro de otra compra, o uno que no existe, no entrega nada", async () => {
    const { m, orden } = await conQr();
    const beto = m.persona("usr_beto");
    const suya = cuerpoDe(await m.empezar(beto)).orden;
    const deBeto = m.servicio.pagar(`${suya}-1`);
    expect((await m.avisar({ checkout: deBeto.checkout, pedido: `${orden}-1` })).estado).toBe(409);
    expect((await m.avisar({ checkout: "chk-9999", pedido: "NOEXISTE-1" })).estado).toBe(404);
    // Y si el estado contesta por otra compra, tampoco.
    m.servicio.cambiaEstado = { order_id: `${suya}-1`, status: "completed" };
    expect((await m.avisar({ checkout: null, pedido: `${orden}-1` })).estado).toBe(503);
    expect(m.tiene("usr_ana")).toBe(0);
    expect(m.tiene("usr_beto")).toBe(0);
  });

  it("llega cuando la página ya había preguntado y la respuesta vieja viene en camino: se pregunta otra vez", async () => {
    const { m, ana, orden } = await conQr();
    let soltar = () => {};
    m.servicio.retener = new Promise((s) => (soltar = s));
    const pagina = m.ver(ana, orden);
    await new Promise((s) => setTimeout(s, 0));
    const aviso = m.avisar(m.servicio.pagar(`${orden}-1`));
    m.servicio.retener = null;
    soltar();
    await pagina;
    expect((await aviso).estado).toBe(200);
    expect(m.tiene("usr_ana")).toBe(1);
  });

  it("se perdió la respuesta al crear y el aviso llega igual: se recupera el mismo cobro", async () => {
    const m = montarQr();
    const ana = m.persona("usr_ana");
    m.servicio.pierdeLaRespuesta = true;
    expect(await m.empezar(ana)).toMatchObject({ estado: 502, cuerpo: { motivo: "servicio" } });
    m.servicio.pierdeLaRespuesta = false;
    const [c] = [...m.servicio.cobros.values()];
    if (!c) throw new Error("sin cobro");
    expect((await m.avisar(m.servicio.pagar(c.pedido))).estado).toBe(200);
    expect(m.servicio.cobros.size).toBe(1);
    expect(m.tiene("usr_ana")).toBe(1);
  });
});

describe("otro monto", () => {
  it("5,99 en vez de 6 no entrega, queda anotado y a la vista, y le avisa a quien opera", async () => {
    const { m, ana, orden } = await conQr();
    const c = m.servicio.pagar(`${orden}-1`, 5.99);
    expect((await m.avisar(c)).estado).toBe(200);
    expect(m.tiene("usr_ana")).toBe(0);
    expect(cuerpoDe(await m.ver(ana, orden)).estado).toBe("otro-monto");
    // Mientras no se resuelva, no se le da otro QR.
    expect(cuerpoDe(await m.empezar(ana)).estado).toBe("otro-monto");
    expect(m.servicio.cobros.size).toBe(1);
    const lista = (await m.banco.atender({ accion: "lista" })).cuerpo;
    expect(lista.pagos).toMatchObject([{ pago: c.checkout, orden, como: "otro-monto", esperado: "6", recibido: "5.99" }]);
    await m.banco.vuelta();
    await m.banco.vuelta();
    expect(m.correos).toEqual([{ que: "resolver", cuantos: 1 }]);
  });

  it("otra moneda, o un pagado sin monto o sin moneda, tampoco entrega ni se pierde", async () => {
    for (const cambia of [{ currency: "USD" }, { amount: undefined }, { currency: undefined }, { amount: "seis" }, { order_id: undefined, checkout_id: undefined }]) {
      const { m, orden } = await conQr();
      m.servicio.cambiaEstado = cambia;
      await m.avisar(m.servicio.pagar(`${orden}-1`));
      expect(m.tiene("usr_ana"), JSON.stringify(cambia)).toBe(0);
      expect(m.filas(), JSON.stringify(cambia)).toMatchObject([{ como: "otro-monto" }]);
    }
  });

  it("quien opera puede darle su evento o devolverle, una sola vez", async () => {
    const uno = await conQr();
    await uno.m.avisar(uno.m.servicio.pagar(`${uno.orden}-1`, 7));
    const datos = { pago: "chk-0001", ref: "ajuste-0001" };
    expect(await uno.m.banco.atender({ accion: "dar", datos })).toMatchObject({ estado: 200, cuerpo: { repetido: false, orden: uno.orden } });
    expect(await uno.m.banco.atender({ accion: "dar", datos })).toMatchObject({ estado: 200, cuerpo: { repetido: true } });
    expect((await uno.m.banco.atender({ accion: "devolver", datos })).estado).toBe(409);
    expect(uno.m.tiene("usr_ana")).toBe(1);

    const dos = await conQr();
    await dos.m.avisar(dos.m.servicio.pagar(`${dos.orden}-1`, 5.99));
    expect(await dos.m.banco.atender({ accion: "devolver", datos })).toMatchObject({ estado: 200, cuerpo: { repetido: false, devolver: "5.99", moneda: "BOB" } });
    expect((await dos.m.banco.atender({ accion: "dar", datos })).estado).toBe(409);
    expect(dos.m.tiene("usr_ana")).toBe(0);
    // Resuelto, puede volver a comprar.
    dos.m.mover(6 * MIN);
    expect(cuerpoDe(await dos.m.empezar(dos.ana))).toMatchObject({ estado: "esperando", bs: "6" });
  });
});

describe("una compra con varios QR", () => {
  /** El primero venció y ya hay otro a la vista. */
  async function conDos() {
    const { m, ana, orden } = await conQr();
    m.mover(5 * MIN + 1);
    const r = cuerpoDe(await m.empezar(ana));
    expect(r).toMatchObject({ estado: "esperando", orden });
    expect(m.servicio.cobros.size).toBe(2);
    return { m, ana, orden };
  }

  it("el pago en el último segundo del primero, con otro ya puesto, da su evento", async () => {
    const { m, ana, orden } = await conDos();
    m.servicio.pagar(`${orden}-1`);
    // Sin aviso: lo encuentra el repaso, que sigue mirando el QR viejo.
    await m.correrAlarmaHasta(m.hora() + 12 * MIN);
    expect(m.tiene("usr_ana")).toBe(1);
    expect(cuerpoDe(await m.ver(ana, orden)).estado).toBe("listo");
    // La página que tenía el segundo a la vista pide otro: su compra está lista, y no se abre una nueva sin querer.
    expect(cuerpoDe(await m.empezar(ana, "sorteo", orden)).estado).toBe("listo");
    expect(m.servicio.cobros.size).toBe(2);
  });

  it("los dos pagados: uno da su evento, el otro queda como repetido para dar otro o devolver", async () => {
    const { m, ana, orden } = await conDos();
    const a = m.servicio.pagar(`${orden}-1`);
    const b = m.servicio.pagar(`${orden}-2`);
    await Promise.all([m.avisar(b), m.avisar(a)]);
    expect(m.tiene("usr_ana")).toBe(1);
    expect(m.filas().map((f) => f.como).sort()).toEqual(["bien", "repetido"]);
    expect(cuerpoDe(await m.ver(ana, orden)).estado).toBe("listo");
    const pagos = (await m.banco.atender({ accion: "lista" })).cuerpo.pagos as Array<{ pago: string }>;
    expect(pagos).toHaveLength(1);
    const dado = await m.banco.atender({ accion: "dar", datos: { pago: pagos[0]?.pago, ref: "otro-0001" } });
    expect(dado).toMatchObject({ estado: 200, cuerpo: { repetido: false } });
    expect(dado.cuerpo.orden).not.toBe(orden);
    expect(m.tiene("usr_ana")).toBe(2);
    expect((await m.banco.atender({ accion: "lista" })).cuerpo.pagos).toEqual([]);
  });

  it("no hay otro QR mientras el anterior está en camino, no se pudo leer o recién vence", async () => {
    const { m, ana, orden } = await conQr();
    const c = m.servicio.dePedido(`${orden}-1`) as { estado: string };
    c.estado = "processing";
    m.mover(6 * MIN);
    expect(cuerpoDe(await m.empezar(ana)).estado).toBe("mirando");
    for (const falla of ["corte", 429, 500, 503] as const) {
      m.mover(2 * MIN);
      m.servicio.fallaAlLeer = falla;
      expect(cuerpoDe(await m.empezar(ana)).estado, String(falla)).toBe("mirando");
      expect(cuerpoDe(await m.ver(ana, orden)).estado, String(falla)).toBe("mirando");
    }
    expect(m.servicio.cobros.size).toBe(1);
    // Se pudo leer y había terminado sin pagarse: recién ahí, otro.
    m.servicio.fallaAlLeer = null;
    c.estado = "expired";
    m.mover(6 * MIN);
    expect(cuerpoDe(await m.empezar(ana))).toMatchObject({ estado: "esperando", orden });
    expect(m.servicio.cobros.size).toBe(2);
  });

  it("si el anterior ya se pagó, contesta que está listo en lugar de dar otro", async () => {
    const { m, ana, orden } = await conQr();
    m.servicio.pagar(`${orden}-1`);
    m.mover(6 * MIN);
    expect(cuerpoDe(await m.empezar(ana)).estado).toBe("listo");
    expect(m.servicio.cobros.size).toBe(1);
    expect(m.tiene("usr_ana")).toBe(1);
  });
});

describe("el aviso nunca llega", () => {
  it("la página se entera sola, y no pregunta más de una vez cada 20 segundos", async () => {
    const { m, ana, orden } = await conQr();
    for (let i = 0; i < 20; i++) {
      expect(cuerpoDe(await m.ver(ana, orden)).estado).toBe("esperando");
      m.mover(1_000);
    }
    expect(m.servicio.llamadas("estado")).toBe(1);
    for (let i = 0; i < 4; i++) {
      m.mover(10_000);
      await m.ver(ana, orden);
    }
    expect(m.servicio.llamadas("estado")).toBe(3);
    m.servicio.pagar(`${orden}-1`);
    m.mover(10_000);
    expect(cuerpoDe(await m.ver(ana, orden)).estado).toBe("listo");
  });

  it("con la página cerrada: al minuto, a los 5, a los 15, a la hora y una vez por día, y ahí se deja", async () => {
    const { m } = await conQr();
    const t0 = m.hora();
    await m.correrAlarmaHasta(t0 + 40 * DIA);
    const cuando = m.servicio.pedidos.filter((p) => p.que === "estado").map((p) => (p.ms - t0) / MIN);
    expect(cuando).toEqual([1, 5, 15, 60, 24 * 60]);
    expect(m.banco.proxima()).toBeNull();
  });

  it("uno que queda en camino se mira todos los días, y se le avisa a quien opera", async () => {
    const { m, ana, orden } = await conQr();
    (m.servicio.dePedido(`${orden}-1`) as { estado: string }).estado = "processing";
    await m.correrAlarmaHasta(m.hora() + 3 * DIA + HORA);
    expect(m.correos).toEqual([{ que: "resolver", cuantos: 1 }]);
    expect((await m.banco.atender({ accion: "lista" })).cuerpo.sinSaber).toMatchObject([{ orden, como: "sin-saber" }]);
    m.servicio.pagar(`${orden}-1`);
    await m.correrAlarmaHasta(m.hora() + DIA);
    expect(m.tiene("usr_ana")).toBe(1);
    expect(cuerpoDe(await m.ver(ana, orden)).estado).toBe("listo");
  });

  it("uno ya avisado como sin saber vuelve a avisar cuando resulta un pago que no dio su evento", async () => {
    const { m, orden } = await conQr();
    (m.servicio.dePedido(`${orden}-1`) as { estado: string }).estado = "processing";
    await m.correrAlarmaHasta(m.hora() + 2 * DIA + HORA);
    expect(m.correos).toHaveLength(1);
    m.servicio.pagar(`${orden}-1`, 5.99);
    await m.correrAlarmaHasta(m.hora() + 2 * DIA);
    expect(m.filas()).toMatchObject([{ como: "otro-monto" }]);
    expect(m.correos).toEqual([{ que: "resolver", cuantos: 1 }, { que: "resolver", cuantos: 1 }]);
  });

  it("si el pago se confirma mientras sale el correo de sin saber, tampoco se pierde su aviso", async () => {
    let alSalir = async () => {};
    const correos: unknown[] = [];
    const m = montarQr({}, { escribir: async (a) => (correos.push(a), await alSalir(), true) });
    const { orden } = cuerpoDe(await m.empezar(m.persona("usr_ana")));
    const c = m.servicio.dePedido(`${orden}-1`) as { estado: string };
    c.estado = "processing";
    alSalir = async () => {
      alSalir = async () => {};
      await m.avisar(m.servicio.pagar(`${orden}-1`, 5.99));
    };
    await m.correrAlarmaHasta(m.hora() + 2 * DIA);
    expect(m.filas()).toMatchObject([{ como: "otro-monto" }]);
    expect(correos).toHaveLength(2);
  });

  it("el servicio se cae justo después de cobrar y vuelve horas más tarde: el evento llega igual", async () => {
    const { m, ana, orden } = await conQr();
    m.servicio.pagar(`${orden}-1`);
    m.servicio.fallaAlLeer = "corte";
    await m.correrAlarmaHasta(m.hora() + 5 * HORA);
    expect(cuerpoDe(await m.ver(ana, orden)).estado).toBe("mirando");
    expect(m.servicio.llamadas("estado")).toBeLessThan(15);
    m.servicio.fallaAlLeer = null;
    await m.correrAlarmaHasta(m.hora() + 6 * HORA);
    expect(m.tiene("usr_ana")).toBe(1);
  });

  it("la página preguntando sin parar mientras el servicio no contesta no atrasa el repaso", async () => {
    const { m, ana, orden } = await conQr();
    m.servicio.pagar(`${orden}-1`);
    m.servicio.fallaAlLeer = 503;
    for (let i = 0; i < 60; i++) {
      await m.ver(ana, orden);
      await m.correrAlarmaHasta(m.hora() + 10_000);
    }
    m.servicio.fallaAlLeer = null;
    await m.correrAlarmaHasta(m.hora() + 6 * MIN);
    expect(m.tiene("usr_ana")).toBe(1);
  });

  it("un QR que se mostró recién al reintentar, horas después, se repasa desde que se mostró", async () => {
    const m = montarQr();
    const ana = m.persona("usr_ana");
    m.servicio.fallaAlCrear = 503;
    expect((await m.empezar(ana)).estado).toBe(502);
    m.mover(26 * HORA);
    m.servicio.fallaAlCrear = null;
    const { orden, estado } = cuerpoDe(await m.empezar(ana));
    expect(estado).toBe("esperando");
    // Recién mostrado no es un pago perdido, y cuenta como pedido en esta hora.
    expect((await m.banco.atender({ accion: "lista" })).cuerpo.sinSaber).toEqual([]);
    expect(m.banco.libro.pedidosDe("usr_ana", m.hora() - HORA).cuantos).toBe(1);
    await m.correrAlarmaHasta(m.hora() + MIN + 1_000);
    m.servicio.pagar(`${orden}-1`);
    await m.correrAlarmaHasta(m.hora() + 4 * MIN);
    expect(m.tiene("usr_ana")).toBe(1);
    expect(m.correos).toEqual([]);
  });

  it("si nadie pudo preguntar desde que venció, no dice que venció: quizá se pagó en el último segundo", async () => {
    const { m, ana, orden } = await conQr();
    await m.ver(ana, orden);
    m.servicio.pagar(`${orden}-1`);
    m.mover(6 * MIN + 1_000);
    const url = String(m.filas()[0]?.estado_url);
    for (const clase of ["pagina", "previa", "crear", "fondo"] as const) while ((await m.banco.servicio.leer(url, clase)).ok);
    expect(cuerpoDe(await m.ver(ana, orden)).estado).toBe("mirando");
    m.mover(61_000);
    expect(cuerpoDe(await m.ver(ana, orden)).estado).toBe("listo");
  });

  it("apagado con un QR a la vista, el pago se encuentra igual", async () => {
    const { m, orden } = await conQr();
    m.servicio.pagar(`${orden}-1`);
    const apagado = m.armar({ QR_BANCO: "0" });
    m.mover(MIN);
    await apagado.vuelta();
    expect(m.tiene("usr_ana")).toBe(1);
  });
});

describe("el servicio caído al crear", () => {
  it("con 503, 429, 500 o un corte dice que no se pudo, no lo toma como deuda, y el que sigue usa el mismo pedido", async () => {
    const m = montarQr();
    const ana = m.persona("usr_ana");
    for (const falla of [503, 500, "corte", 400, 429] as const) {
      m.servicio.fallaAlCrear = falla;
      const r = await m.empezar(ana);
      expect(r.estado, String(falla)).toBe(falla === 429 ? 503 : 502);
    }
    expect(m.cupos.ajuste(AJUSTE_FACTURA_QR)).toBeUndefined();
    m.servicio.fallaAlCrear = null;
    // El 429 pidió silencio: hasta que pase, ni se pregunta.
    expect(cuerpoDe(await m.empezar(ana)).motivo).toBe("ocupado");
    m.mover(61_000);
    const r = cuerpoDe(await m.empezar(ana));
    expect(r.estado).toBe("esperando");
    expect(new Set(m.servicio.pedidos.map((p) => p.pedido))).toEqual(new Set([`${r.orden}-1`]));
  });

  it("si creó el cobro y se perdió la respuesta, se recupera el mismo, y si ya venció se pide otro", async () => {
    const m = montarQr();
    const ana = m.persona("usr_ana");
    m.servicio.pierdeLaRespuesta = true;
    expect((await m.empezar(ana)).estado).toBe(502);
    m.servicio.pierdeLaRespuesta = false;
    expect(cuerpoDe(await m.empezar(ana)).estado).toBe("esperando");
    expect(m.servicio.cobros.size).toBe(1);

    const beto = m.persona("usr_beto");
    m.servicio.pierdeLaRespuesta = true;
    await m.empezar(beto);
    m.servicio.pierdeLaRespuesta = false;
    m.mover(20 * MIN);
    const r = cuerpoDe(await m.empezar(beto));
    expect(r.estado).toBe("esperando");
    expect(r.vence).toBeGreaterThan(m.hora());
  });

  it("sin la imagen todavía, contesta mirando y el pedido que sigue trae el mismo cobro", async () => {
    const m = montarQr();
    const ana = m.persona("usr_ana");
    m.servicio.sinImagen = true;
    expect(cuerpoDe(await m.empezar(ana)).estado).toBe("mirando");
    m.servicio.sinImagen = false;
    expect(cuerpoDe(await m.empezar(ana)).estado).toBe("esperando");
    expect(m.servicio.cobros.size).toBe(1);
  });

  it("una respuesta de otro servidor, de otra compra o por otro monto no se le muestra a nadie", async () => {
    for (const cambia of [{ status_url: "https://otro.example.org/estado/chk-0001" }, { status_url: undefined }, { order_id: "OTRA-1" }, { amount: 5 }, { currency: "USD" }, { checkout_id: "con espacio" }]) {
      const m = montarQr();
      m.servicio.cambiaCrear = cambia;
      expect((await m.empezar(m.persona("usr_ana"))).estado, JSON.stringify(cambia)).toBe(502);
      expect(m.filas()).toMatchObject([{ estado: "creando", qr: null }]);
    }
  });
});

describe("la factura sin pagar", () => {
  it("con 402 no se ofrece más, lo abierto se sigue mirando y sale un correo por día hasta reabrir", async () => {
    const { m, ana, orden } = await conQr();
    const beto = m.persona("usr_beto");
    m.servicio.fallaAlCrear = 402;
    expect(cuerpoDe(await m.empezar(beto)).motivo).toBe("factura");
    m.servicio.fallaAlCrear = null;
    const creados = m.servicio.llamadas("crear");
    expect(cuerpoDe(await m.empezar(beto)).motivo).toBe("factura");
    expect(m.servicio.llamadas("crear")).toBe(creados);
    expect((await m.banco.atender({ accion: "precios" })).cuerpo).toEqual({ abierto: false, productos: [] });
    m.servicio.pagar(`${orden}-1`);
    await m.correrAlarmaHasta(m.hora() + 30 * MIN);
    expect(cuerpoDe(await m.ver(ana, orden)).estado).toBe("listo");
    expect(m.correos).toEqual([{ que: "factura" }]);
    await m.correrAlarmaHasta(m.hora() + DIA);
    expect(m.correos).toHaveLength(2);
    expect((await m.banco.atender({ accion: "reabrir" })).cuerpo).toMatchObject({ ok: true, repetido: false });
    expect(cuerpoDe(await m.empezar(beto)).estado).toBe("esperando");
  });

  it("si el correo no sale, se intenta de nuevo a la hora y no antes", async () => {
    const m = montarQr();
    m.servicio.fallaAlCrear = 402;
    m.estadoDelMontaje.correoFalla = true;
    await m.empezar(m.persona("usr_ana"));
    expect(await m.banco.vuelta()).toBe(m.hora() + HORA);
    expect(m.banco.proxima()).toBe(m.hora() + HORA);
    m.estadoDelMontaje.correoFalla = false;
    await m.correrAlarmaHasta(m.hora() + 2 * HORA);
    expect(m.correos).toEqual([{ que: "factura" }]);
  });
});

describe("los frenos", () => {
  it("una persona pide como mucho unos QR por hora", async () => {
    const m = montarQr();
    const ana = m.persona("usr_ana");
    let dados = 0;
    for (let i = 0; i < QR_POR_PERSONA_HORA + 1; i++) {
      // Cada uno se cancela enseguida, para que el que sigue sea otro.
      const r = await m.empezar(ana);
      if (r.estado === 200) dados++;
      else expect(r).toMatchObject({ estado: 429, cuerpo: { motivo: "intentos" } });
      const ultimo = [...m.servicio.cobros.values()].at(-1);
      if (ultimo) ultimo.estado = "cancelled";
      m.mover(21_000);
    }
    expect(dados).toBe(QR_POR_PERSONA_HORA);
    expect(m.servicio.cobros.size).toBe(QR_POR_PERSONA_HORA);
    m.mover(HORA);
    expect(cuerpoDe(await m.empezar(ana)).estado).toBe("esperando");
  });

  it("con el servicio caído, insistir no deja a la persona sin su QR cuando vuelve", async () => {
    const m = montarQr();
    const ana = m.persona("usr_ana");
    m.servicio.fallaAlCrear = 503;
    for (let i = 0; i < QR_POR_PERSONA_HORA + 3; i++) {
      expect((await m.empezar(ana)).estado).toBe(502);
      m.mover(10_000);
    }
    m.servicio.fallaAlCrear = null;
    expect(cuerpoDe(await m.empezar(ana)).estado).toBe("esperando");
  });

  it("los QR que nadie pagó no le cierran la venta a los demás, y los que están en camino sí cuentan", async () => {
    const m = montarQr({ QR_BANCO_DIA: "20" });
    const ordenes: string[] = [];
    for (let i = 0; i < 4; i++) ordenes.push(cuerpoDe(await m.empezar(m.persona(`usr_${i}`), "p10")).orden);
    const nora = m.persona("usr_nora");
    const suya = cuerpoDe(await m.empezar(nora, "p10"));
    expect(suya.estado).toBe("esperando");
    // Dos están pagando ahora: con lo de ellos se llena el día.
    for (const orden of ordenes.slice(0, 2)) {
      (m.servicio.dePedido(`${orden}-1`) as { estado: string }).estado = "processing";
      await m.avisar({ checkout: null, pedido: `${orden}-1` });
    }
    expect(cuerpoDe(await m.empezar(m.persona("usr_beto"))).motivo).toBe("tope-del-dia");
    // Uno que queda en camino para siempre no le ocupa el día a nadie más de una hora.
    m.mover(HORA + MIN);
    expect(cuerpoDe(await m.empezar(m.persona("usr_beto"))).estado).toBe("esperando");
  });

  it("quien ya tenía su QR y paga cuando se llenó el día recibe su evento igual, hasta el doble del tope", async () => {
    const m = montarQr({ QR_BANCO_DIA: "1" });
    const ordenes: string[] = [];
    for (const p of ["a", "b", "c"]) ordenes.push(cuerpoDe(await m.empezar(m.persona(`usr_${p}`))).orden);
    for (const orden of ordenes) await m.avisar(m.servicio.pagar(`${orden}-1`));
    expect(["a", "b", "c"].map((p) => m.tiene(`usr_${p}`))).toEqual([1, 1, 0]);
    expect(m.filas().map((f) => f.como)).toEqual(["bien", "bien", null]);
  });

  it("varias cuentas mirando sus QR no le sacan a otra persona el suyo nuevo", async () => {
    const m = montarQr({ QR_BANCO_DIA: "1000" });
    const ana = m.persona("usr_ana");
    const { orden } = cuerpoDe(await m.empezar(ana));
    m.mover(4 * MIN + 30_000);
    const otras: Array<{ token: string; orden: string }> = [];
    for (let i = 0; i < 8; i++) {
      const token = m.persona(`usr_${i}`);
      otras.push({ token, orden: cuerpoDe(await m.empezar(token)).orden });
    }
    // Miran y vuelven a pedir el suyo sin parar, hasta que vence el de Ana y pide otro.
    for (let v = 0; v < 9; v++) {
      m.mover(10_000);
      for (const x of otras) {
        await m.ver(x.token, x.orden);
        expect(cuerpoDe(await m.empezar(x.token)).estado).toBe("esperando");
      }
    }
    expect(cuerpoDe(await m.empezar(ana))).toMatchObject({ estado: "esperando", orden });
    expect(m.servicio.dePedido(`${orden}-2`)).toBeDefined();
  });

  it("con la página y el repaso al tope, todavía se puede cambiar un QR vencido por otro", async () => {
    const { m, ana, orden } = await conQr();
    m.mover(6 * MIN);
    const url = String(m.filas()[0]?.estado_url);
    for (const clase of ["pagina", "fondo"] as const) while ((await m.banco.servicio.leer(url, clase)).ok);
    expect(cuerpoDe(await m.empezar(ana))).toMatchObject({ estado: "esperando", orden });
    expect(m.servicio.dePedido(`${orden}-2`)).toBeDefined();
  });

  it("una sola persona no se lleva las preguntas de la página de todos", async () => {
    const m = montarQr();
    const ana = m.persona("usr_ana");
    const suyas = [cuerpoDe(await m.empezar(ana)).orden, cuerpoDe(await m.empezar(ana, "p10")).orden];
    for (let i = 0; i < 5; i++) {
      for (const o of suyas) await m.ver(ana, o);
      m.mover(10_000);
    }
    expect(m.servicio.llamadas("estado")).toBe(POR_PERSONA);
  });

  it("entre todos salen menos de 40 pedidos por minuto, y al aviso de quien pagó siempre le queda lugar", async () => {
    const m = montarQr({ QR_BANCO_DIA: "1000" });
    const compras: Array<{ token: string; orden: string }> = [];
    for (let i = 0; i < 40; i++) {
      const token = m.persona(`usr_${i}`);
      const r = cuerpoDe(await m.empezar(token));
      if (r.orden) compras.push({ token, orden: r.orden });
      else expect(r.motivo).toBe("ocupado");
    }
    expect(compras).toHaveLength(15);
    for (let v = 0; v < 5; v++) {
      m.mover(5_000);
      for (const c of compras) await m.ver(c.token, c.orden);
    }
    expect(m.servicio.pedidos.length).toBeLessThanOrEqual(34);
    const pagado = m.servicio.pagar(`${compras[14]?.orden}-1`);
    expect((await m.avisar(pagado)).estado).toBe(200);
    expect(m.tiene("usr_14")).toBe(1);
  });

  it("el tope del día es del QR: no mira ni gasta el de lo que se da a mano, y frena antes de mostrar el QR", async () => {
    const m = montarQr({ QR_BANCO_DIA: "2" });
    const dia = new Date(m.hora()).toISOString().slice(0, 10);
    m.cupos.fijarAjuste(`derechos_dia:${dia}`, "500", m.hora());
    m.cupos.fijarAjuste(`altas_dia:${dia}`, "50", m.hora());
    const a = cuerpoDe(await m.empezar(m.persona("usr_a")));
    await m.avisar(m.servicio.pagar(`${a.orden}-1`));
    expect(m.tiene("usr_a")).toBe(1);
    expect(m.cupos.ajuste(`derechos_dia:${dia}`)).toBe("500");
    const b = cuerpoDe(await m.empezar(m.persona("usr_b")));
    await m.avisar(m.servicio.pagar(`${b.orden}-1`));
    expect(cuerpoDe(await m.empezar(m.persona("usr_c"))).motivo).toBe("tope-del-dia");
  });

  it("si alguien pagó y ese día ya no hay lugar, queda por entregar, a la vista, y se entrega solo al otro día", async () => {
    const { m, ana, orden } = await conQr({ QR_BANCO_DIA: "1" });
    const dia = new Date(m.hora()).toISOString().slice(0, 10);
    m.cupos.fijarAjuste(`qr_derechos_dia:${dia}`, "2", m.hora());
    await m.avisar(m.servicio.pagar(`${orden}-1`));
    expect(m.tiene("usr_ana")).toBe(0);
    // Dice que el pago llegó y a más tardar cuándo se entrega, para no confundirlo con uno que se está comprobando.
    const manana = (Math.floor(m.hora() / DIA) + 1) * DIA + MIN;
    expect((await m.ver(ana, orden)).cuerpo).toMatchObject({ estado: "mirando", pagado: true, entrega: manana });
    expect(cuerpoDe(await m.empezar(ana)).estado).toBe("mirando");
    expect((await m.banco.atender({ accion: "lista" })).cuerpo.pagos).toMatchObject([{ como: "por-entregar", recibido: "6" }]);
    await m.correrAlarmaHasta(m.hora() + DIA);
    expect(m.tiene("usr_ana")).toBe(1);
    expect(cuerpoDe(await m.ver(ana, orden)).estado).toBe("listo");
  });

  it("un pago por entregar se entrega apenas hay lugar, solo o por quien opera", async () => {
    const lleno = async () => {
      const x = await conQr({ QR_BANCO_DIA: "1" });
      const clave = `qr_derechos_dia:${new Date(x.m.hora()).toISOString().slice(0, 10)}`;
      x.m.cupos.fijarAjuste(clave, "2", x.m.hora());
      await x.m.avisar(x.m.servicio.pagar(`${x.orden}-1`));
      return { ...x, hacerLugar: () => x.m.cupos.fijarAjuste(clave, "0", x.m.hora()) };
    };
    const solo = await lleno();
    solo.hacerLugar();
    await solo.m.correrAlarmaHasta(solo.m.hora() + 15 * MIN);
    expect(solo.m.tiene("usr_ana")).toBe(1);

    const { m, orden, hacerLugar } = await lleno();
    const dar = () => m.banco.atender({ accion: "dar", datos: { pago: "chk-0001", ref: "lugar-0001" } });
    expect(await dar()).toMatchObject({ estado: 409, cuerpo: { motivo: "por-entregar" } });
    hacerLugar();
    expect(await dar()).toMatchObject({ estado: 200, cuerpo: { repetido: false, orden } });
    expect(m.filas()).toMatchObject([{ como: "bien", resuelto: null }]);
    expect((await dar()).estado).toBe(409);
    expect(m.tiene("usr_ana")).toBe(1);
  });

  it("con el tope del día en 0 o mal escrito no se vende, y lo que ya se pagó se entrega igual", async () => {
    for (const mal of ["0", "1.000"]) {
      const { m, orden } = await conQr();
      m.servicio.pagar(`${orden}-1`);
      const otro = m.armar({ QR_BANCO_DIA: mal });
      m.mover(MIN);
      await otro.vuelta();
      expect(m.tiene("usr_ana"), mal).toBe(1);
    }
  });

  it("si la entrega lanza, el pago ya quedó anotado y la alarma lo entrega", async () => {
    const { m, orden } = await conQr();
    const marcar = m.cobros.marcarPagadaAMano.bind(m.cobros);
    m.cobros.marcarPagadaAMano = () => {
      throw new Error("SQLITE_FULL");
    };
    await m.avisar(m.servicio.pagar(`${orden}-1`));
    expect(m.filas()).toMatchObject([{ como: null, recibido: 600 }]);
    m.cobros.marcarPagadaAMano = marcar;
    await m.correrAlarmaHasta(m.hora() + 10 * MIN);
    expect(m.tiene("usr_ana")).toBe(1);
  });
});

describe("una compra que alguien tocó a mano", () => {
  it("cerrada, el pago queda como tarde y se le puede dar un evento", async () => {
    const { m, ana, orden } = await conQr();
    m.sql.exec("UPDATE ordenes SET metodo = 'devuelta' WHERE id = ?", orden);
    await m.avisar(m.servicio.pagar(`${orden}-1`));
    expect(m.filas()).toMatchObject([{ como: "tarde", recibido: 600 }]);
    expect(m.tiene("usr_ana")).toBe(0);
    expect(cuerpoDe(await m.ver(ana, orden)).estado).toBe("mirando");
    expect((await m.banco.atender({ accion: "dar", datos: { pago: "chk-0001", ref: "tarde-0001" } })).estado).toBe(200);
    expect(m.tiene("usr_ana")).toBe(1);
  });

  it("marcada pagada con ese mismo pago no lo cuenta dos veces, y con otra referencia queda a la vista", async () => {
    for (const [ref, como] of [
      ["chk-0001", "bien"],
      ["comprobante-0001", "repetido"],
    ] as const) {
      const { m, orden } = await conQr();
      expect(m.cobros.marcarPagadaAMano({ orden, metodo: "qr-bs", ref, techoAltas: 50, techoSorteos: 500 }, m.hora())).toEqual({ ok: true, repetido: false });
      await m.avisar(m.servicio.pagar(`${orden}-1`));
      expect(m.filas(), ref).toMatchObject([{ como }]);
      expect(m.tiene("usr_ana"), ref).toBe(1);
    }
  });
});

describe("la compra de otra persona", () => {
  it("es lo mismo que una que no existe, para ver y para empezar, y no le cuesta un pedido al servicio", async () => {
    const { m, orden } = await conQr();
    const beto = m.persona("usr_beto");
    const antes = m.servicio.pedidos.length;
    expect(await m.ver(beto, orden)).toMatchObject({ estado: 404, cuerpo: { motivo: "orden" } });
    expect(await m.ver(beto, "ZZZZ9999")).toMatchObject({ estado: 404, cuerpo: { motivo: "orden" } });
    expect((await m.empezar(beto, "sorteo", orden)).estado).toBe(404);
    expect((await m.ver(null, orden)).estado).toBe(401);
    expect((await m.ver(beto, "'; DROP")).estado).toBe(400);
    expect(m.servicio.pedidos).toHaveLength(antes);
  });
});

describe("devolver un evento pagado", () => {
  async function pagado() {
    const x = await conQr();
    await x.m.avisar(x.m.servicio.pagar(`${x.orden}-1`));
    const devolver = (datos: unknown) => x.m.banco.atender({ accion: "devolver", datos });
    return { ...x, devolver };
  }

  it("sin usar: quita el evento y dice cuánto, una sola vez", async () => {
    const { m, ana, orden, devolver } = await pagado();
    expect(await devolver({ orden, ref: "dev-0001" })).toMatchObject({ estado: 200, cuerpo: { repetido: false, devolver: "6", moneda: "BOB" } });
    expect(m.tiene("usr_ana")).toBe(0);
    expect(await devolver({ orden, ref: "dev-0002" })).toMatchObject({ estado: 200, cuerpo: { repetido: true, ref: "dev-0001" } });
    expect(cuerpoDe(await m.ver(ana, orden)).estado).toBe("vencido");
    // Un aviso repetido después de devolver no vuelve a dar nada.
    await m.avisar(m.servicio.dePedido(`${orden}-1`) as never);
    expect(m.tiene("usr_ana")).toBe(0);
    const otra = cuerpoDe(await m.empezar(ana));
    expect(otra.estado).toBe("esperando");
    expect(otra.orden).not.toBe(orden);
  });

  it("usado, no se quita ni se devuelve", async () => {
    const { m, orden, devolver } = await pagado();
    m.sql.exec("UPDATE derechos SET usados = 1 WHERE usuario = 'usr_ana'");
    expect(await devolver({ orden, ref: "dev-0001" })).toMatchObject({ estado: 409, cuerpo: { motivo: "usado" } });
    expect(m.sql.exec("SELECT sorteos FROM derechos WHERE usuario = 'usr_ana'").toArray()).toEqual([{ sorteos: 1 }]);
    expect(m.filas()).toMatchObject([{ resuelto: null }]);
  });

  it("no toca los otros sorteos de la persona, y rechaza lo mal pedido", async () => {
    const { m, orden, devolver } = await pagado();
    m.cupos.otorgar({ usuario: "usr_ana", cuenta: null, origen: "cupon", ref: "cupon:x", sorteos: 3, dias: 30 }, m.hora());
    await devolver({ orden, ref: "dev-0001" });
    expect(m.tiene("usr_ana")).toBe(3);
    for (const malo of [{}, { orden }, { ref: "x" }, { orden, pago: "chk-0001", ref: "x" }, { orden, ref: "con espacio" }]) expect((await devolver(malo)).estado, JSON.stringify(malo)).toBe(400);
    expect((await devolver({ pago: "chk-9999", ref: "x" })).estado).toBe(404);
  });
});

describe("lo que se guarda y lo que se registra", () => {
  it("nada de quien paga, y en el registro ni la compra, ni el cobro, ni la persona", async () => {
    const { m, orden } = await conQr();
    m.servicio.cambiaEstado = { payer_name: "Ana Perez", payer_account: "1234567890", bank: "Banco X" };
    await m.avisar(m.servicio.pagar(`${orden}-1`));
    const guardado = JSON.stringify([m.filas(), m.sql.exec("SELECT * FROM ordenes").toArray()]);
    for (const dato of ["Ana Perez", "1234567890", "Banco X"]) expect(guardado).not.toContain(dato);
    const registro = JSON.stringify(m.anotado);
    for (const dato of [orden, "chk-0001", "usr_ana"]) expect(registro).not.toContain(dato);
  });
});
