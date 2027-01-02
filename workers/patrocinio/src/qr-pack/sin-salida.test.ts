import { describe, expect, it } from "vitest";
import type { PorFirmar } from "../../../../src/cuenta-para-pagar/contrato";
import { CAJA } from "../../../../src/cuenta-para-pagar/red";
import { IP, MIN, type Montaje, cuerpoDe, montarPacks, personaDe, sesionDe } from "./montaje-prueba";

/** Nadie que pagó queda sin salida, y nadie recibe un QR que después no puede confirmar: lo que vuelve tarde, el aparato perdido y la plata ya usada. */

const DIA = 24 * 60 * MIN;
const AFUERA = "0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed";
const DIEZ = 4_159_730;
const CUATRO = 1_830_281;
const caja = (m: Montaje) => Number(m.red.saldo(CAJA));
const con = (forma: "antes" | "despues", env = {}) => {
  const m = montarPacks(env, { vieja: forma === "despues" });
  m.persona("ana");
  return m;
};
const pide = async (m: Montaje, producto = "eventos10", mas = {}) => (await m.preparar("ana", producto, mas)).cuerpo as unknown as PorFirmar;
const firma = (m: Montaje, p: PorFirmar, aparato = 0) => m.firmar("ana", m.huella("ana", p, aparato));
const confirmar = async (m: Montaje, aparato = 0) => {
  const t = cuerpoDe(await m.ver("ana"));
  expect(t.estado).toBe("toque");
  return cuerpoDe(await firma(m, t as unknown as PorFirmar, aparato));
};
/** Lo que hace quien opera cuando esa persona escribe que perdió el aparato. */
const cambiarla = async (m: Montaje) => expect((await m.admin("cambiar-cuenta", { correo: "ana@example.org", ref: "carta-0" })).cuerpo).toEqual({ ok: true });
/** Compra un pack de punta a punta. */
const entera = async (m: Montaje, producto: string, aparato = 0) => {
  const p = await pide(m, producto);
  if (p.estado === "firmar") await firma(m, p, aparato);
  m.pagar();
  await m.pasan(MIN);
  if (cuerpoDe(await m.ver("ana")).estado === "toque") await confirmar(m, aparato);
  await m.pasan(MIN);
};
const perder = (m: Montaje, cual: number) => m.sql.exec("UPDATE cuentas_llave SET estado = 'perdida' WHERE credencial = ?", m.misHuellas("ana")[cual]);
const mandar = async (m: Montaje, aparato = 0) => {
  const p = (await m.sacar("ana", AFUERA)).cuerpo as unknown as PorFirmar;
  return m.sacarFirmar("ana", { ...m.huella("ana", p, aparato), id: p.orden });
};

describe("dos compras iguales, una que mira una persona", () => {
  /** El proveedor vio la primera y sus dólares no llegan: la mira una persona, y Ana pide otra. */
  const dos = async (forma: "antes" | "despues") => {
    const m = con(forma);
    const vieja = await m.comprar("ana");
    const primera = m.proveedor.ultima();
    m.proveedor.cambiar(primera, { status: "HELD" });
    await m.pasan(3 * 60 * MIN);
    expect(m.compra(vieja.orden)?.estado).toBe("mirando");
    const nueva = await m.comprar("ana");
    expect([nueva.estado, nueva.orden === vieja.orden]).toEqual(["esperando", false]);
    return { m, vieja, nueva, primera };
  };

  it.each(["antes", "despues"] as const)("llegan los dólares de la vieja y se paga la nueva, con la huella %s: recibe las dos", async (forma) => {
    const { m, primera, nueva } = await dos(forma);
    const segunda = m.proveedor.ultima();
    m.pagar(primera);
    await m.pasan(3 * MIN);
    if (forma === "despues") await confirmar(m);
    await m.pasan(MIN);
    expect(m.tiene("ana")).toBe(10);
    m.pagar(segunda);
    await m.pasan(3 * MIN);
    if (forma === "despues") await confirmar(m);
    await m.pasan(MIN);
    expect([m.tiene("ana"), caja(m), m.compra(nueva.orden)?.estado]).toEqual([20, 2 * DIEZ, "listo"]);
  });

  it("si el proveedor devuelve la vieja, la nueva sigue como si nada", async () => {
    const { m, vieja, primera } = await dos("antes");
    const segunda = m.proveedor.ultima();
    m.proveedor.devolver(primera);
    expect((await m.ruta(await m.proveedor.aviso(primera)))?.status).toBe(200);
    expect(m.compra(vieja.orden)).toMatchObject({ estado: "vencida", motivo: "devuelta", dejada: true });
    m.pagar(segunda);
    await m.pasan(3 * MIN);
    expect([m.tiene("ana"), m.anotado.filter(([e]) => e === "error-interno")]).toEqual([10, []]);
  });

  it("un pago que no se puede decidir no traba a los que llegaron después", async () => {
    const m = con("antes");
    await m.comprar("ana", "eventos4");
    await m.comprar("ana");
    const { libro } = m.esta.venta;
    const decidir = libro.decidirEntrada.bind(libro);
    let mala = "";
    libro.decidirEntrada = (e, compra, quedo) => {
      if (e.tx === mala) throw new Error("no se puede");
      decidir(e, compra, quedo);
    };
    mala = m.red.entrar(m.suCuenta("ana"), CUATRO);
    m.pagar();
    await m.pasan(3 * MIN);
    expect(m.tiene("ana")).toBe(10);
  });
});

describe("el aparato que se perdió", () => {
  it("era el único: no hay QR hasta que prepare otro y quien opera le cambie la cuenta", async () => {
    const m = con("despues");
    await entera(m, "eventos4");
    const [vieja, ordenes] = [m.suCuenta("ana"), m.proveedor.ordenes.size];
    perder(m, 0);
    expect(await m.preparar("ana")).toEqual({ estado: 409, cuerpo: { motivo: "sin-huella" } });
    expect(m.proveedor.ordenes.size).toBe(ordenes);
    m.persona("ana");
    expect((await m.preparar("ana")).cuerpo.motivo).toBe("aparato-perdido");
    await cambiarla(m);
    expect((await pide(m)).cuenta).not.toBe(vieja);
    await entera(m, "eventos10", 1);
    expect(m.tiene("ana")).toBe(14);
  });

  it("era el único y quedó plata adentro: tampoco hay QR hacia esa cuenta, con otro aparato preparado o sin él", async () => {
    const m = con("despues");
    await entera(m, "eventos4");
    m.red.entrar(m.suCuenta("ana"), 1_000_000);
    await m.pasan(12 * MIN);
    perder(m, 0);
    const ordenes = m.proveedor.ordenes.size;
    expect((await m.preparar("ana")).cuerpo).toEqual({ motivo: "sin-huella" });
    m.persona("ana");
    expect((await m.preparar("ana")).cuerpo).toEqual({ motivo: "aparato-perdido" });
    expect(m.proveedor.ordenes.size).toBe(ordenes);
  });

  it("con unos centavos sueltos no hay nada que mandar, y tampoco sale un QR hacia la cuenta que ese aparato abre", async () => {
    const m = con("despues");
    m.persona("ana", "compu");
    await entera(m, "eventos4");
    m.red.entrar(m.suCuenta("ana"), 20_000);
    await m.pasan(12 * MIN);
    const vieja = m.suCuenta("ana");
    perder(m, 0);
    const ordenes = m.proveedor.ordenes.size;
    expect(await m.preparar("ana")).toEqual({ estado: 409, cuerpo: { motivo: "aparato-perdido" } });
    expect([m.suCuenta("ana"), m.proveedor.ordenes.size]).toEqual([vieja, ordenes]);
  });

  it("con más que eso, primero manda lo que quedó desde el otro, y quien opera la cambia", async () => {
    const m = con("despues");
    m.persona("ana", "compu");
    await entera(m, "eventos4");
    m.red.entrar(m.suCuenta("ana"), 1_000_000);
    await m.pasan(12 * MIN);
    const [vieja, ordenes] = [m.suCuenta("ana"), m.proveedor.ordenes.size];
    perder(m, 0);
    expect(await m.preparar("ana")).toEqual({ estado: 409, cuerpo: { motivo: "aparato-perdido", manda: true } });
    expect(m.proveedor.ordenes.size).toBe(ordenes);
    expect((await mandar(m, 1)).estado).toBe(200);
    await m.pasan(MIN);
    expect((await m.preparar("ana")).cuerpo).toEqual({ motivo: "aparato-perdido" });
    await cambiarla(m);
    expect((await pide(m)).cuenta).not.toBe(vieja);
  });

  it("volver a las huellas de antes trae la misma cuenta, con su usuario, y se puede dejar otra vez", async () => {
    const m = con("antes");
    await entera(m, "eventos4");
    const [primera, usuario] = [m.suCuenta("ana"), m.proveedor.ultima().usuario];
    const cambiar = () => m.admin("cambiar-cuenta", { correo: "ana@example.org", ref: "carta-1" });
    m.persona("ana", "compu");
    expect((await cambiar()).cuerpo).toEqual({ ok: true });
    await entera(m, "eventos4");
    const segunda = m.suCuenta("ana");
    perder(m, 1);
    expect((await cambiar()).cuerpo).toEqual({ ok: true });
    await entera(m, "eventos4");
    expect([m.suCuenta("ana"), segunda === primera, m.proveedor.ultima().usuario]).toEqual([primera, false, usuario]);
    m.persona("ana");
    expect((await cambiar()).cuerpo).toEqual({ ok: true });
    await entera(m, "eventos10", 2);
    expect([m.tiene("ana"), new Set([primera, segunda, m.suCuenta("ana")]).size, caja(m)]).toEqual([22, 3, 3 * CUATRO + DIEZ]);
  });

  it("con un pago que esperaba la huella de ese aparato: se cambia la cuenta, quien opera lo da, y vuelve a comprar", async () => {
    const m = con("despues");
    const { orden } = await m.comprar("ana");
    m.pagar();
    await m.pasan(MIN);
    m.persona("ana", "compu");
    perder(m, 0);
    const cambiar = (mas = {}) => m.admin("cambiar-cuenta", { orden, ref: "carta-3", ...mas });
    expect((await cambiar()).cuerpo).toEqual({ motivo: "tiene-saldo", usd: "4.15973" });
    expect((await cambiar({ dejar: true })).cuerpo).toEqual({ ok: true, porResolver: [orden] });
    expect(m.compra(orden)).toMatchObject({ estado: "mirando", motivo: "cuenta-distinta" });
    expect((await m.admin("dar", { orden, ref: "carta-3" })).estado).toBe(200);
    expect(m.tiene("ana")).toBe(10);
    const p = await pide(m, "eventos4");
    expect(p).toMatchObject({ que: "pago", duenos: [{ aparato: "compu" }] });
    await entera(m, "eventos4", 1);
    expect(m.tiene("ana")).toBe(14);
  });

  it("si ese pack ya se había entregado por adelantado, queda entregado y nada más lo espera", async () => {
    const m = con("antes");
    const { orden } = await m.comprar("ana");
    m.proveedor.completar();
    await m.pasan(15 * MIN);
    m.red.entrar(m.suCuenta("ana"), DIEZ - 1);
    await m.pasan(5 * MIN);
    m.persona("ana", "compu");
    perder(m, 0);
    expect((await m.admin("cambiar-cuenta", { orden, ref: "carta-4", dejar: true })).cuerpo).toEqual({ ok: true });
    expect(cuerpoDe(await m.ver("ana", orden)).estado).toBe("listo");
    expect([m.tiene("ana"), (await pide(m, "eventos4")).estado]).toEqual([10, "firmar"]);
  });
});

describe("la plata que ya se usó", () => {
  it("lo cobrado deja de contarse en el acto, aunque después no se pueda leer la red", async () => {
    const m = con("antes");
    await m.comprar("ana", "eventos4");
    m.pagar();
    // Los dólares entran y se leen. Desde ahí ningún servidor da los avisos.
    await m.esta.venta.mirarCuentas([personaDe("ana")], true);
    m.red.romper(4, { cambia: (metodo, _p, x) => (metodo === "eth_getLogs" ? "nada" : x) });
    await m.pasan(2 * MIN);
    expect([m.tiene("ana"), (await m.cuenta("ana")).cuerpo.saldo]).toEqual([4, 0]);
  });

  it("dos packs con la misma plata, uno cobrado antes de confirmar el otro: el segundo no se toma y no queda castigada", async () => {
    const m = con("antes");
    await entera(m, "eventos4");
    m.red.entrar(m.suCuenta("ana"), 5_000_000);
    await m.pasan(12 * MIN);
    // Ya nadie mira sola esa cuenta.
    await m.pasan(9 * DIA);
    const [diez, cuatro] = [await pide(m, "eventos10", { con: "saldo" }), await pide(m, "eventos4", { con: "saldo" })];
    expect((await firma(m, diez)).estado).toBe(200);
    await m.pasan(2 * MIN);
    const r = await firma(m, cuatro);
    expect([r.estado, r.cuerpo.motivo]).toEqual([409, "saldo"]);
    await m.pasan(5 * MIN);
    expect([m.tiene("ana"), m.esta.venta.libro.mando(personaDe("ana"))]).toEqual([14, null]);
  });

  it("la que se fue por otro lado entre ver el precio y confirmar no se acepta", async () => {
    const m = con("antes");
    await entera(m, "eventos4");
    m.red.entrar(m.suCuenta("ana"), 5_000_000);
    await m.pasan(12 * MIN);
    const p = await pide(m, "eventos10", { con: "saldo" });
    m.red.vaciar(m.suCuenta("ana"));
    expect((await firma(m, p)).cuerpo.motivo).toBe("saldo");
    m.red.romper(4, "mudo");
    expect((await firma(m, p)).cuerpo.motivo).toBe("red");
  });

  it("sin ver la salida no se dice que la mandó: vuelve a donde estaba y puede seguir", async () => {
    const m = con("antes");
    await entera(m, "eventos4");
    m.red.entrar(m.suCuenta("ana"), 5_000_000);
    await m.pasan(12 * MIN);
    const p = await pide(m, "eventos10", { con: "saldo" });
    expect((await firma(m, p)).estado).toBe(200);
    m.red.vaciar(m.suCuenta("ana"));
    m.red.romper(4, { cambia: (metodo, _p, x) => (metodo === "eth_getLogs" ? [] : x) });
    await m.pasan(5 * MIN);
    expect([m.compra(p.orden)?.estado, m.esta.venta.libro.mando(personaDe("ana"))]).toEqual(["preparada", null]);
    m.red.arreglar();
    expect((await pide(m, "eventos10")).conSaldo).toBe(false);
  });

  it("un servidor atrasado no devuelve al saldo lo que ya salió", async () => {
    const m = con("antes");
    await m.comprar("ana", "eventos4");
    m.pagar();
    await m.esta.venta.mirarCuentas([personaDe("ana")], true);
    const { red } = m.esta.venta;
    const antes = await red.saldos([m.suCuenta("ana")]);
    await m.pasan(2 * MIN);
    red.saldos = async () => antes;
    expect([m.tiene("ana"), await m.esta.venta.mirarCuentas([personaDe("ana")], true)]).toEqual([4, false]);
    expect(m.esta.venta.libro.cuenta(personaDe("ana"))?.saldo).toBe(0);
  });
});

describe("confirmar un pack que quedó de antes", () => {
  const conUnoDeAntes = async () => {
    const m = con("despues");
    const viejo = await pide(m, "eventos4");
    await entera(m, "eventos10");
    return { m, viejo };
  };

  it("con la plata de otra compra adentro, o yéndose, no sale ningún QR", async () => {
    const m = con("despues");
    const viejo = await pide(m, "eventos4");
    await m.comprar("ana");
    m.pagar();
    await m.pasan(MIN);
    const ordenes = m.proveedor.ordenes.size;
    expect(cuerpoDe(await firma(m, viejo))).toMatchObject({ estado: "toque", producto: "eventos10" });
    expect((await mandar(m)).estado).toBe(200);
    expect((await firma(m, viejo)).cuerpo.motivo).toBe("mandando");
    expect(m.proveedor.ordenes.size).toBe(ordenes);
  });

  it("si terminó la otra, sigue como siempre", async () => {
    const { m, viejo } = await conUnoDeAntes();
    expect(cuerpoDe(await firma(m, viejo)).estado).toBe("esperando");
  });
});

describe("quien espera su turno", () => {
  const enFila = async (env = {}) => {
    const m = con("antes", env);
    const p = await pide(m);
    m.proveedor.falla = { crear: 429 };
    expect(cuerpoDe(await firma(m, p)).estado).toBe("preparando");
    return { m, p };
  };

  it("no recibe un QR si mientras tanto el proveedor dejó de entregar", async () => {
    const m = con("antes");
    for (const g of ["beto", "nora", "luz", "paz"]) {
      m.persona(g);
      await m.comprar(g, "eventos4");
      m.proveedor.pagar();
    }
    // Ana llega cuando todavía no se nota.
    m.esta.venta.frenos.adelantosPorDia = 0;
    await m.pasan(10 * MIN);
    const p = await pide(m);
    m.proveedor.falla = { crear: 429 };
    await firma(m, p);
    await m.pasan(8 * MIN);
    m.proveedor.falla = {};
    await m.pasan(3 * MIN);
    expect([m.proveedor.ordenes.size, cuerpoDe(await m.ver("ana", p.orden)).estado]).toEqual([4, "vencida"]);
  });

  it("ni si otro pago suyo ya llenó su semana", async () => {
    const m = con("antes", { PACKS_QR_PERSONA_SEMANA: "10" });
    await m.comprar("ana", "eventos25");
    const vieja = m.proveedor.ultima();
    await m.pasan(20 * MIN);
    const p = await pide(m);
    m.proveedor.falla = { crear: 429 };
    await firma(m, p);
    m.pagar(vieja);
    await m.pasan(30_000);
    m.proveedor.falla = {};
    await m.pasan(5 * MIN);
    expect([m.tiene("ana"), m.proveedor.ordenes.size]).toEqual([25, 1]);
    expect((await m.preparar("ana")).cuerpo.motivo).toBe("semana");
  });

  it("no espera para siempre: si pedirlo nunca contesta bien, a los minutos se le dice que no hubo QR, y puede pedir otro", async () => {
    for (const rota of [503, "corte"] as const) {
      const m = con("antes");
      const p = await pide(m);
      m.proveedor.falla = { crear: rota };
      expect(cuerpoDe(await firma(m, p)).estado).toBe("preparando");
      await m.pasan(4 * MIN);
      expect(cuerpoDe(await m.ver("ana", p.orden)).estado).toBe("preparando");
      await m.pasan(3 * MIN);
      expect(cuerpoDe(await m.ver("ana", p.orden))).toMatchObject({ estado: "vencida", sinQr: true });
      m.proveedor.falla = {};
      await m.pasan(15 * MIN);
      expect((await m.comprar("ana")).estado).toBe("esperando");
    }
  });

  it("y quien opera ve desde cuándo espera el que espera hace más", async () => {
    const { m } = await enFila();
    await m.pasan(2 * MIN);
    expect(Number(m.esta.venta.resumen().pidiendoSegundos)).toBeGreaterThanOrEqual(110);
  });

  it("una respuesta que no se entiende cuenta como que no anda", async () => {
    const m = con("antes");
    await m.comprar("ana");
    m.proveedor.cambiar(m.proveedor.ultima(), { status: "OTRA_COSA" });
    await m.pasan(3 * MIN);
    expect((await m.esta.venta.oferta(null, IP)).qr).toEqual({ abierto: false, motivo: "proveedor" });
  });
});

describe("lo que se entrega sin cobrar", () => {
  it("el botón no le da el pack a la que el proveedor dejó retenida, fallada o que no es la que se pidió", async () => {
    const m = montarPacks({ PACKS_QR_ENTREGA_MANO: "50" }, { vieja: true });
    const rotas = { beto: { status: "HELD" }, nora: { status: "FAILED", paymentStatus: "not_requested" }, luz: { amountInPlanned: "99" }, ana: {} };
    for (const [g, tramo] of Object.entries(rotas)) {
      m.persona(g);
      await m.comprar(g, "eventos4");
      const o = m.proveedor.ultima();
      m.proveedor.pagar(o);
      await m.ruta(await m.proveedor.aviso(o));
      m.proveedor.cambiar(o, tramo);
    }
    await m.pasan(3 * 60 * MIN);
    expect((await m.lista()).cuerpo.pagadosSinRecibir).toHaveLength(1);
    expect((await m.entregarPagados()).cuerpo).toMatchObject({ entregados: 1 });
    expect(Object.keys(rotas).map((g) => m.tiene(g))).toEqual([0, 0, 0, 4]);
  });

  it("recién se cuenta como que no llega pasado un cuarto de hora", async () => {
    const m = con("despues");
    await m.comprar("ana");
    m.proveedor.pagar();
    await m.pasan(5 * MIN);
    expect(m.esta.venta.resumen()).toMatchObject({ sinRecibir: 1, sinRecibir15: 0 });
    await m.pasan(15 * MIN);
    expect(m.esta.venta.resumen()).toMatchObject({ sinRecibir15: 1 });
  });

  it("un pack dado por adelantado no se quita hasta cobrarlo: todavía no hay bolivianos que devolver", async () => {
    const m = con("antes");
    const { orden } = await m.comprar("ana");
    m.proveedor.completar();
    await m.pasan(15 * MIN);
    expect(m.tiene("ana")).toBe(10);
    expect(await m.administrar("packs-quitar", { orden, ref: "nota-1" })).toEqual({ estado: 409, cuerpo: { motivo: "sin-cobrar" } });
    expect(m.tiene("ana")).toBe(10);
    m.red.entrar(m.suCuenta("ana"), DIEZ);
    await m.pasan(10 * MIN);
    expect((await m.administrar("packs-quitar", { orden, ref: "nota-1" })).cuerpo).toMatchObject({ ok: true, devolver: "50", moneda: "BOB" });
  });
});

describe("lo que se dice mientras tanto", () => {
  it("con el pago visto y los dólares en camino, dice que falta un toque. Si ya autorizó, no", async () => {
    for (const forma of ["antes", "despues"] as const) {
      const m = con(forma);
      await m.comprar("ana");
      m.proveedor.pagar();
      await m.pasan(MIN);
      expect(cuerpoDe(await m.ver("ana"))).toMatchObject({ estado: "visto", falta: forma === "despues" });
    }
  });

  it("el correo de quien retomó una compra vieja se queda: se cuenta desde que lo dejó", async () => {
    const m = con("despues");
    await m.preparar("ana", "eventos10", { correo: "ana@example.org" });
    m.mover(9 * DIA);
    const trabajo = m.mundo.trabajo;
    const p = await pide(m, "eventos10", { correo: "ana@example.org" });
    expect(m.mundo.trabajo).toBeGreaterThan(trabajo);
    await m.esta.venta.vuelta();
    await firma(m, p);
    m.pagar();
    await m.pasan(5 * MIN);
    expect(m.cartas).toHaveLength(1);
  });
});

describe("la lista de precios recién levantado el servicio", () => {
  const nunca = () => new Promise<never>(() => undefined);

  it("un servidor de la red que no contesta no la muestra cerrada", async () => {
    const m = con("antes");
    const de = m.esta.venta.d.fetch;
    const { rpc } = (await import("../../../puente/src/redes")).ORIGENES.polygon;
    m.esta.venta.d.fetch = (u, i) => (u === rpc[0] ? nunca() : de(u, i));
    const o = await m.esta.venta.oferta(sesionDe("ana"), IP);
    expect([o.qr, o.sinLeer]).toEqual([{ abierto: true }, undefined]);
  });

  it("si de verdad no se pudo leer nada, sale cerrada y nadie la guarda", async () => {
    const m = con("antes");
    m.esta.venta.d.xlm = nunca;
    expect(await m.esta.venta.oferta(null, IP)).toMatchObject({ qr: { abierto: false }, sinLeer: true });
  });

  it("con números de hace más de diez minutos no se vende", async () => {
    const m = con("antes");
    expect((await m.esta.venta.oferta(null, IP)).qr.abierto).toBe(true);
    m.mover(11 * MIN);
    m.esta.venta.d.creditos = nunca;
    expect(await m.esta.venta.oferta(null, IP)).toMatchObject({ qr: { abierto: false, motivo: "credito" }, sinLeer: true });
  });
});
