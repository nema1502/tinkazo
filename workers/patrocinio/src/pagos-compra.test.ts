/**
 * La compra: pagar una orden de la venta con un toque, desde la cuenta de dólares, con la comisión de la red a cargo del portero.
 * Entera y sin red: el SQLite de prueba, las órdenes y el lector de verdad, un Horizon y unos RPC de mentira y el reloj a mano.
 */
import { Asset, Keypair, Memo, Networks, Operation, TransactionBuilder } from "@stellar/stellar-sdk/base";
import { describe, expect, it } from "vitest";
import { Administracion } from "./admin";
import { Altas } from "./altas";
import { AHORA_DE_PRUEBA, type VariantePago, armarPago, comoFeeBump, comoVersionVieja, pagoUsdc } from "./armar-pago";
import { Cobros, HORIZON_CADA_MS, LectorDeCobros, ORDEN_VIVE_MS, PAGINAS, PAGINAS_POR_MINUTO, POR_PAGINA, memoIdDe } from "./cobros";
import { COBROS, IDS, horizonDeCobros } from "./cobros-prueba";
import { DIA_MS, type Env, type Producto, leerConfig } from "./config";
import { Cupos } from "./cupos";
import { type ReglasDePago, leerPago, ordenDelPago } from "./pagos-lista";
import { atenderPagoClasico } from "./pagos-ruta";
import { PorteroDePagos, pagosPrendidos } from "./pagos-servicio";
import { AJUSTE_PAUSA_COMPRA, AJUSTE_TOPE_PAGOS, COMPRAS_POR_CUENTA_DIA, COMPRAS_SIN_ENTRAR_POR_ORDEN_DIA, UsoDePagos } from "./pagos-uso";
import { PorIp } from "./por-ip";
import { type Consulta, type CuentaEnRed, type Envio, ErrorDeRed, type Red, type Simulacion } from "./red";
import { type Respuesta, firmanteDe } from "./servicio";
import { haciaHorizon } from "./servidores";
import { sqlDePrueba, sqlQueFallaEn } from "./sqlite-prueba";

const T0 = AHORA_DE_PRUEBA * 1000;
const patrocinadora = Keypair.random();
const llave = Keypair.random();
const ORDEN = IDS[0] as string;
/** Un ejemplo: diez unidades por 5 USDC. */
const PRODUCTO: Producto = { id: "p10", usdc: "5", monto: 50_000_000, sorteos: 10, dias: 365 };

const BASE: Partial<Env> = {
  RED: "mainnet",
  ALTAS: "1",
  POLLAR_APP_ID: "app_x",
  CUENTA_COBROS: COBROS,
  CUENTA_PATROCINADORA: patrocinadora.publicKey(),
};

// ---------- la forma del sobre ----------

const REGLAS: ReglasDePago = { passphrase: Networks.PUBLIC, forma: "compra", cuentaCobros: COBROS, costo: null, cuentasDelPortero: [patrocinadora.publicKey(), COBROS] };
const compra = (de: Keypair, o: Partial<VariantePago> = {}) => armarPago({ firmante: de, forma: "compra", cobros: COBROS, orden: ORDEN, monto: "5.0000000", ...o });

describe("la forma de una compra", () => {
  it("un solo pago de USDC a la cuenta de cobros con la nota de la orden se lee, con su orden", () => {
    const ana = Keypair.random();
    const t = compra(ana);
    expect(leerPago(t.xdr, REGLAS)).toMatchObject({
      ok: true,
      pago: { forma: "compra", hash: t.hash, cuenta: ana.publicKey(), orden: ORDEN, salidas: [{ destino: COBROS, monto: 50_000_000n }], premio: null },
    });
  });

  const otra = Keypair.random().publicKey();
  const mala = (o: Partial<VariantePago>) => () => compra(Keypair.random(), o).xdr;
  const conOrigen = () => {
    const op = Operation.payment({ destination: COBROS, asset: new Asset("USDC", "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN"), amount: "5.0000000", source: otra });
    return compra(Keypair.random(), { operaciones: [op] }).xdr;
  };
  const tabla: Array<[caso: string, sobre: () => string, razon: string, detalle: string]> = [
    ["sin nota", mala({ nota: null }), "nota", "compra"],
    ["otra nota", mala({ nota: Memo.text("gracias") }), "nota", "compra"],
    ["la nota de un premio", mala({ nota: Memo.text("tk:premio:5:0") }), "nota", "compra"],
    ["la nota de la orden en minúsculas", mala({ nota: Memo.text(`tk:o:${ORDEN.toLowerCase()}`) }), "nota", "compra"],
    ["la nota de la orden con algo más", mala({ nota: Memo.text(`tk:o:${ORDEN} `) }), "nota", "compra"],
    ["la nota numérica de la orden", mala({ nota: Memo.id(memoIdDe(ORDEN)) }), "nota", "numerica"],
    ["una nota de tipo hash", mala({ nota: Memo.hash(Buffer.alloc(32, 1)) }), "nota", "tipo"],
    ["otro destino", mala({ operaciones: [pagoUsdc(otra, "5.0000000")] }), "destino-cobros", "otro"],
    ["a la cuenta que paga las comisiones", mala({ operaciones: [pagoUsdc(patrocinadora.publicKey(), "5.0000000")] }), "destino-del-portero", "portero"],
    ["dos pagos", mala({ operaciones: [pagoUsdc(COBROS, "5.0000000"), pagoUsdc(COBROS, "0.5000000")] }), "operaciones", "2"],
    ["en XLM", mala({ operaciones: [pagoUsdc(COBROS, "5.0000000", Asset.native())] }), "activo", "nativo"],
    ["un USDC de otro emisor", mala({ operaciones: [pagoUsdc(COBROS, "5.0000000", new Asset("USDC", otra))] }), "activo", "otro"],
    ["una operación con origen propio", conOrigen, "origen-de-operacion", "propio"],
    ["un sobre envuelto", () => comoFeeBump(compra(Keypair.random()).xdr, Keypair.random()), "sobre", "fee-bump"],
    ["un sobre de la versión vieja", () => comoVersionVieja(compra(Keypair.random()).xdr), "sobre", "version"],
    ["una comisión declarada alta", mala({ fee: 1001 }), "fee-alta", "inclusion"],
    ["sin firmas", mala({ firmas: [] }), "firma", "sin-firma-valida"],
    ["sin límite de tiempo", mala({ venceS: 0 }), "ventana", "sin-limite"],
    ["un monto en cero", mala({ montoCrudo: 0n }), "monto", "no-positivo"],
  ];
  it.each(tabla)("(ataque) %s no entra", (_caso, sobre, razon, detalle) => {
    expect(leerPago(sobre(), REGLAS)).toMatchObject({ ok: false, razon, detalle });
  });

  it("(ataque) desde la cuenta de cobros o la que paga las comisiones no entra", () => {
    expect(leerPago(compra(patrocinadora).xdr, REGLAS)).toMatchObject({ ok: false, razon: "origen-del-portero" });
  });

  it("un pago solo mandado como premio o como retiro sigue dando sin-costo", () => {
    const t = compra(Keypair.random());
    for (const forma of ["premio", "retiro"] as const) {
      expect(leerPago(t.xdr, { ...REGLAS, forma, costo: 5_000_000 })).toMatchObject({ ok: false, razon: "sin-costo", detalle: forma });
    }
  });

  it("contra su orden: solo una viva y por lo que le falta, exacto", () => {
    const l = leerPago(compra(Keypair.random()).xdr, REGLAS);
    if (!l.ok) throw new Error("no se leyó");
    expect(ordenDelPago(l.pago, { estado: "viva", falta: 50_000_000 })).toEqual({ ok: true });
    expect(ordenDelPago(l.pago, { estado: "viva", falta: 50_000_001 })).toMatchObject({ ok: false, razon: "monto", detalle: "orden" });
    expect(ordenDelPago(l.pago, { estado: "viva", falta: 49_999_999 })).toMatchObject({ ok: false, razon: "monto", detalle: "orden" });
    expect(ordenDelPago(l.pago, { estado: "viva", falta: Number.NaN })).toMatchObject({ ok: false, razon: "monto" });
    expect(ordenDelPago(l.pago, null)).toMatchObject({ ok: false, razon: "orden", detalle: "no-existe" });
    for (const estado of ["vencida", "cerrada", "pagada"] as const) {
      expect(ordenDelPago(l.pago, { estado, falta: 50_000_000 })).toMatchObject({ ok: false, razon: "orden", detalle: estado });
    }
  });
});

// ---------- el portero armado ----------

class RedFalsa implements Red {
  envio: Envio = { status: "PENDING" };
  consultas = new Map<string, Consulta>();
  corta = false;
  enviados: string[] = [];
  async simular(): Promise<Simulacion> {
    throw new Error("una compra no simula nada");
  }
  async leerCuenta(): Promise<CuentaEnRed | null> {
    return null;
  }
  async enviar(x: string): Promise<Envio> {
    this.enviados.push(x);
    if (this.corta) throw new ErrorDeRed("corte");
    return this.envio;
  }
  async consultar(hash: string): Promise<Consulta> {
    return this.consultas.get(hash) ?? { status: "NOT_FOUND" };
  }
}

const respuesta = (cuerpo: unknown, status = 200) => new Response(JSON.stringify(cuerpo), { status, headers: { "Content-Type": "application/json" } });
const lineaDeUsdc = (balance: string) => ({
  asset_type: "credit_alphanum4",
  asset_code: "USDC",
  asset_issuer: "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN",
  balance,
  limit: "922337203685.4775807",
  buying_liabilities: "0.0000000",
  selling_liabilities: "0.0000000",
  is_authorized: true,
});

async function montar(env: Partial<Env> = { PAGOS_COMPRA: "1" }, sql = sqlDePrueba(), cadaMs = 0) {
  const cupos = new Cupos(sql);
  const registros: string[] = [];
  const registrar = (evento: string, datos?: Record<string, string | number>) => void registros.push(JSON.stringify([evento, datos]));
  const uso = new UsoDePagos(sql, registrar);
  const cfg = leerConfig({ ...BASE, ...env });
  const red = new RedFalsa();
  const estado = { ahora: T0, saldo: "100.0000000", pausas: [] as number[] };
  const reloj = () => estado.ahora;
  const h = horizonDeCobros(COBROS);
  const pedirHorizon = haciaHorizon(async (url: string) => {
    const u = new URL(url);
    if (/^\/accounts\/[^/]+$/.test(u.pathname)) return respuesta({ id: "G", balances: [lineaDeUsdc(estado.saldo)], data: {} });
    return respuesta({}, 404);
  });
  let i = 0;
  const cobros = new Cobros(sql, cupos, { idAlAzar: () => IDS[i++] ?? "QQQQ9999", costos: uso });
  const lector = new LectorDeCobros({ cobros, cuenta: COBROS, fetch: h.fetch, reloj, registrar, cadaMs, pausa: async (ms) => void ((estado.ahora += ms), estado.pausas.push(ms)) });
  const p = new PorteroDePagos({
    cfg,
    uso,
    cupos,
    red,
    redesSueltas: [red],
    pedirHorizon,
    firmante: await firmanteDe(llave.secret()),
    cuentaPatrocinadora: patrocinadora.publicKey(),
    modo: () => "portero",
    reloj,
    registrar,
    ordenes: () => ({ leer: (desde) => lector.leerDesde(desde), ver: (id, ahora) => cobros.ordenDeCompra(id, ahora) }),
  });
  /** Una orden nueva de esa persona: la primera es `ORDEN`. */
  const orden = (usuario = "usr_ana") => {
    const o = cobros.crearOrden({ usuario, producto: PRODUCTO }, estado.ahora);
    if (!o.ok) throw new Error(o.motivo);
    return o.orden.id;
  };
  /** El pago entra a la red: el RPC lo dice y Horizon lo muestra en la cuenta de cobros, envuelto por el portero. */
  const entra = (t: { hash: string }, de: Keypair, o: { monto?: string; id?: string } = {}) => {
    red.consultas.set(t.hash, { status: "SUCCESS", feeCharged: 200 });
    h.sumar({ monto: o.monto ?? "5.0000000", nota: `tk:o:${o.id ?? ORDEN}`, tx: "e".repeat(64), interna: t.hash, de: de.publicKey(), ms: estado.ahora });
  };
  const sorteosDe = (usuario: string) => Number(sql.exec("SELECT COALESCE(SUM(sorteos), 0) AS n FROM derechos WHERE usuario = ?", usuario).toArray()[0]?.n ?? 0);
  return { sql, cupos, uso, cfg, red, h, cobros, lector, p, estado, registros, orden, entra, sorteosDe };
}
type Montaje = Awaited<ReturnType<typeof montar>>;

const guardados = (m: Montaje) => m.sql.exec("SELECT hash, estado FROM pagos_portero").toArray();
const rechazo = (razon: string, detalle: string) => ({ estado: 400, cuerpo: { motivo: "no-permitida", razon, detalle, pudoSalir: false } });

describe("una compra pagada", () => {
  it("sale con la comisión a cargo del portero y, cuando la cuenta de cobros la lee, da lo de la orden a quien la pidió", async () => {
    const m = await montar();
    m.orden();
    const quienPaga = Keypair.random();
    const t = compra(quienPaga);
    const r = await m.p.procesar("compra", t.xdr);
    expect(r).toEqual({ estado: 200, cuerpo: { hash: t.hash, forma: "compra", vence: AHORA_DE_PRUEBA + 240, status: "PENDING", estado: "en-camino" } });
    const bump = TransactionBuilder.fromXDR(m.red.enviados[0] as string, Networks.PUBLIC) as unknown as { feeSource: string; fee: string };
    expect([bump.feeSource, bump.fee]).toEqual([patrocinadora.publicKey(), String(2 * m.cfg.inclusionBump)]);
    // No es un costo: si quedara anotada como uno, la cuenta de cobros no le daría nada a nadie.
    expect(m.sql.exec("SELECT COUNT(*) AS n FROM retiros_cobrados").toArray()).toEqual([{ n: 0 }]);
    m.entra(t, quienPaga);
    await m.p.reconciliar();
    m.estado.ahora += 60_000;
    await m.p.reconciliar();
    await m.lector.leer();
    expect(m.cobros.orden(ORDEN)).toMatchObject({ metodo: "usdc" });
    expect(m.sorteosDe("usr_ana")).toBe(PRODUCTO.sorteos);
    expect(m.uso.resumenDeCompra(m.estado.ahora)).toEqual({ enElAire: 0, ok24h: 1, fallo24h: 0 });
  });

  it("completa una orden que ya recibió una parte: vale solo lo que falta, exacto", async () => {
    const m = await montar();
    m.orden();
    m.h.sumar({ monto: "2.0000000", nota: `tk:o:${ORDEN}`, ms: T0 });
    const beto = Keypair.random();
    expect(await m.p.procesar("compra", compra(beto).xdr)).toEqual(rechazo("monto", "orden"));
    expect(await m.p.procesar("compra", compra(beto, { monto: "3.0000000" }).xdr)).toMatchObject({ estado: 200 });
  });

  it("ninguna respuesta ni registro dice de quién es la orden, y otra persona que la paga no ve quién la está pagando", async () => {
    const m = await montar();
    m.orden("usr_ana");
    const uno = Keypair.random();
    const dos = Keypair.random();
    const vistas: Respuesta[] = [];
    vistas.push(await m.p.procesar("compra", compra(uno, { monto: "4.0000000" }).xdr));
    const pagada = compra(uno);
    vistas.push(await m.p.procesar("compra", pagada.xdr));
    const segunda = await m.p.procesar("compra", compra(dos).xdr);
    expect(segunda).toEqual({ estado: 409, cuerpo: { motivo: "orden-usada", estado: "en-camino", pudoSalir: false } });
    vistas.push(segunda, await m.p.procesar("compra", compra(dos, { orden: "ZZZZ0000" }).xdr));
    const todo = JSON.stringify(vistas) + m.registros.join("");
    for (const dato of ["usr_ana", uno.publicKey(), dos.publicKey(), ORDEN]) expect(todo).not.toContain(dato);
  });
});

describe("lo que se rechaza contra la orden, sin mandar ni reservar nada", () => {
  type Preparar = (m: Montaje) => void;
  const tabla: Array<[caso: string, preparar: Preparar, sobre: Partial<VariantePago>, razon: string, detalle: string]> = [
    ["una orden que no existe", () => {}, {}, "orden", "no-existe"],
    ["de más", (m) => void m.orden(), { monto: "5.0000001" }, "monto", "orden"],
    ["de menos", (m) => void m.orden(), { monto: "4.9999999" }, "monto", "orden"],
    ["una vencida", (m) => { m.orden(); m.sql.exec("UPDATE ordenes SET vence = ?", T0); }, {}, "orden", "vencida"],
    ["una reemplazada", (m) => { m.orden(); m.cobros.reemplazar(ORDEN, "orden:X", T0); }, {}, "orden", "cerrada"],
    ["una cerrada para devolver", (m) => { m.orden(); m.sql.exec("UPDATE ordenes SET metodo = 'devuelta'"); }, {}, "orden", "cerrada"],
    ["una que se paga con el QR de un banco", (m) => { m.orden(); m.sql.exec("UPDATE ordenes SET metodo = 'qr-bs'"); }, {}, "orden", "cerrada"],
    [
      "una pagada a mano",
      (m) => { m.orden(); m.cobros.marcarPagadaAMano({ orden: ORDEN, metodo: "a-mano", ref: "r1", techoAltas: 50, techoSorteos: 500 }, T0); },
      {},
      "orden",
      "pagada",
    ],
    ["una que ya se pagó por fuera y todavía no se había leído", (m) => { m.orden(); m.h.sumar({ monto: "5.0000000", nota: `tk:o:${ORDEN}`, ms: T0 }); }, {}, "orden", "pagada"],
  ];
  it.each(tabla)("%s", async (_caso, preparar, sobre, razon, detalle) => {
    const m = await montar();
    preparar(m);
    expect(await m.p.procesar("compra", compra(Keypair.random(), sobre).xdr)).toEqual(rechazo(razon, detalle));
    expect(m.red.enviados).toEqual([]);
    expect(guardados(m)).toEqual([]);
  });

  it("(ataque) el mismo sobre con el monto mal, repetido, no fuerza ninguna lectura de la cuenta de cobros", async () => {
    const m = await montar();
    m.orden();
    const t = compra(Keypair.random(), { monto: "4.0000000" });
    for (let i = 0; i < 5; i++) expect(await m.p.procesar("compra", t.xdr)).toEqual(rechazo("monto", "orden"));
    expect(m.h.estado.pedidos).toEqual([]);
  });

  it("la lectura que hace falta para pagar espera la pausa entre dos, y varios pedidos a la vez comparten una", async () => {
    const m = await montar({ PAGOS_COMPRA: "1" }, sqlDePrueba(), HORIZON_CADA_MS);
    await m.lector.leer();
    m.estado.ahora += 1_000;
    const antes = m.h.estado.pedidos.length;
    expect(await m.lector.leerDesde(m.estado.ahora)).toBe(true);
    expect(m.estado.pausas).toEqual([HORIZON_CADA_MS - 1_000]);
    m.estado.ahora += HORIZON_CADA_MS;
    expect(await Promise.all([1, 2, 3].map(() => m.lector.leerDesde(m.estado.ahora)))).toEqual([true, true, true]);
    expect(m.h.estado.pedidos.length - antes).toBe(2);
  });

  it("y nunca pasa el tope de páginas por minuto: sin lugar contesta que no, sin leer", async () => {
    const m = await montar();
    m.orden();
    let leidas = 0;
    for (let i = 0; i < 40; i++) {
      m.estado.ahora += 10;
      if (await m.lector.leerDesde(m.estado.ahora)) leidas++;
    }
    expect(leidas).toBeLessThan(40);
    expect(m.h.estado.pedidos.length).toBe(leidas);
    expect(leidas).toBeLessThanOrEqual(PAGINAS_POR_MINUTO);
    m.estado.ahora += 10;
    expect(await m.p.procesar("compra", compra(Keypair.random()).xdr)).toEqual({ estado: 502, cuerpo: { motivo: "red", detalle: "cobros", pudoSalir: false } });
    m.estado.ahora += 61_000;
    expect(await m.lector.leerDesde(m.estado.ahora)).toBe(true);
  });

  it.each([
    ["inventada", () => undefined, "no-existe"],
    ["cerrada", (m: Montaje) => void m.cobros.reemplazar(ORDEN, "orden:X", T0), "cerrada"],
    ["ya pagada", (m: Montaje) => void m.cobros.marcarPagadaAMano({ orden: ORDEN, metodo: "a-mano", ref: "r1", techoAltas: 50, techoSorteos: 500 }, T0), "pagada"],
  ] as const)("(ataque) una orden %s no fuerza ninguna lectura de la cuenta de cobros", async (caso, preparar, detalle) => {
    const m = await montar();
    if (caso !== "inventada") m.orden();
    preparar(m);
    for (let i = 0; i < 3; i++) expect(await m.p.procesar("compra", compra(Keypair.random()).xdr)).toEqual(rechazo("orden", detalle));
    expect(m.h.estado.pedidos).toEqual([]);
  });

  it("si no se pueden leer los pagos que ya llegaron, no se paga: 502, y al volver sí", async () => {
    const m = await montar();
    m.orden();
    m.h.estado.caido = true;
    const t = compra(Keypair.random());
    expect(await m.p.procesar("compra", t.xdr)).toEqual({ estado: 502, cuerpo: { motivo: "red", detalle: "cobros", pudoSalir: false } });
    m.h.estado.caido = false;
    m.estado.ahora += 6_000;
    expect(await m.p.procesar("compra", t.xdr)).toMatchObject({ estado: 200 });
  });

  it("lo leído hace un instante no alcanza: la orden que se pagó por fuera en el medio no se paga otra vez", async () => {
    const m = await montar({ PAGOS_COMPRA: "1" }, sqlDePrueba(), HORIZON_CADA_MS);
    m.orden();
    expect(await m.lector.leer()).toEqual({ ok: true });
    m.estado.ahora += 1_000;
    m.h.sumar({ monto: "5.0000000", nota: `tk:o:${ORDEN}`, ms: T0 });
    expect(await m.p.procesar("compra", compra(Keypair.random()).xdr)).toEqual(rechazo("orden", "pagada"));
    expect(m.red.enviados).toEqual([]);
  });

  it("una lectura que ya estaba en curso cuando llegó el pedido tampoco alcanza: se la espera y se lee otra", async () => {
    const m = await montar({ PAGOS_COMPRA: "1" }, sqlDePrueba(), HORIZON_CADA_MS);
    m.orden();
    let soltar: () => void = () => undefined;
    m.h.estado.retener = new Promise((r) => (soltar = r));
    const enCurso = m.lector.leer();
    await Promise.resolve();
    m.estado.ahora += 1_000;
    m.h.sumar({ monto: "5.0000000", nota: `tk:o:${ORDEN}`, ms: T0 });
    const pedido = m.p.procesar("compra", compra(Keypair.random()).xdr);
    m.h.estado.retener = null;
    soltar();
    await enCurso;
    expect(await pedido).toEqual(rechazo("orden", "pagada"));
  });

  it("si quedan pagos por leer no se paga: 502, y cuando se terminan de leer se ve que ya estaba pagada", async () => {
    const m = await montar();
    m.orden();
    m.h.sumar(...Array.from({ length: PAGINAS * POR_PAGINA }, () => ({ monto: "0.0000001", ms: T0 })));
    m.h.sumar({ monto: "5.0000000", nota: `tk:o:${ORDEN}`, ms: T0 });
    const t = compra(Keypair.random());
    expect(await m.p.procesar("compra", t.xdr)).toEqual({ estado: 502, cuerpo: { motivo: "red", detalle: "cobros", pudoSalir: false } });
    m.estado.ahora += 1;
    expect(await m.p.procesar("compra", t.xdr)).toEqual(rechazo("orden", "pagada"));
    expect(m.red.enviados).toEqual([]);
  });

  it("(ataque) una firma que no es de la cuenta, un sobre vencido o una cuenta sin saldo", async () => {
    const m = await montar();
    m.orden();
    expect(await m.p.procesar("compra", compra(Keypair.random(), { firmas: [Keypair.random()] }).xdr)).toEqual(rechazo("firma", "sin-firma-valida"));
    expect(await m.p.procesar("compra", compra(Keypair.random(), { venceS: AHORA_DE_PRUEBA - 1 }).xdr)).toEqual(rechazo("ventana", "vencida"));
    m.estado.saldo = "4.9999999";
    expect(await m.p.procesar("compra", compra(Keypair.random()).xdr)).toMatchObject({ estado: 400, cuerpo: { motivo: "fallaria", detalle: "origen-sin-saldo" } });
    expect(guardados(m)).toEqual([]);
  });
});

describe("el reenvío de una compra que la red nunca tomó", () => {
  /** La reserva queda y la red no la tiene: el sitio vuelve a mandar el mismo sobre. */
  async function enDuda() {
    const m = await montar();
    m.orden();
    const t = compra(Keypair.random());
    m.red.envio = { status: "TRY_AGAIN_LATER" };
    expect(await m.p.procesar("compra", t.xdr)).toMatchObject({ estado: 502, cuerpo: { pudoSalir: true } });
    m.red.envio = { status: "PENDING" };
    m.red.enviados = [];
    m.estado.ahora += 3_000;
    return { m, t };
  }

  it("sale si su orden sigue igual", async () => {
    const { m, t } = await enDuda();
    expect(await m.p.procesar("compra", t.xdr)).toMatchObject({ estado: 200, cuerpo: { status: "PENDING" } });
    expect(m.red.enviados).toHaveLength(1);
  });

  it.each([
    ["ya se pagó por otro lado", "5.0000000", "orden", "pagada"],
    ["le falta otro monto", "2.0000000", "monto", "orden"],
  ])("no sale si %s, y dice que todavía puede entrar", async (_caso, monto, razon, detalle) => {
    const { m, t } = await enDuda();
    m.h.sumar({ monto, nota: `tk:o:${ORDEN}`, ms: T0 });
    expect(await m.p.procesar("compra", t.xdr)).toEqual({ estado: 400, cuerpo: { motivo: "no-permitida", razon, detalle, pudoSalir: true } });
    expect(m.red.enviados).toEqual([]);
    expect(guardados(m)).toEqual([{ hash: t.hash, estado: "reservado" }]);
  });

  it.each([
    ["no se pudieron leer los cobros", (m: Awaited<ReturnType<typeof enDuda>>["m"], si: boolean) => void (m.h.estado.caido = si)],
    ["se cortó al mandarlo", (m: Awaited<ReturnType<typeof enDuda>>["m"], si: boolean) => void (m.red.corta = si)],
  ])("si %s, el sitio lo vuelve a mandar, y la vez siguiente sale", async (_caso, cortar) => {
    const { m, t } = await enDuda();
    cortar(m, true);
    // El detalle es uno de los que el sitio reenvía (`mandarElPago`). Con cualquier otro dejaría de mandarlo.
    expect(await m.p.procesar("compra", t.xdr)).toMatchObject({ estado: 502, cuerpo: { motivo: "red", detalle: "sin-confirmar", pudoSalir: true } });
    cortar(m, false);
    m.estado.ahora += 3_000;
    expect(await m.p.procesar("compra", t.xdr)).toMatchObject({ estado: 200, cuerpo: { status: "PENDING" } });
  });

  it("si es nueva y no se pudieron leer los cobros, no quedó nada que volver a mandar", async () => {
    const m = await montar();
    m.orden();
    m.h.estado.caido = true;
    expect(await m.p.procesar("compra", compra(Keypair.random()).xdr)).toMatchObject({ estado: 502, cuerpo: { motivo: "red", detalle: "cobros", pudoSalir: false } });
  });

  it("la que la red ya tomó se vuelve a mandar como siempre, sin mirar la orden", async () => {
    const m = await montar();
    m.orden();
    const t = compra(Keypair.random());
    await m.p.procesar("compra", t.xdr);
    const leidas = m.h.estado.pedidos.length;
    expect(await m.p.procesar("compra", t.xdr)).toMatchObject({ estado: 200 });
    expect(m.h.estado.pedidos).toHaveLength(leidas);
  });
});

describe("la misma compra dos veces a la vez se cobra una sola vez", () => {
  it("el mismo sobre: los dos contestan bien y hay una sola fila", async () => {
    const m = await montar();
    m.orden();
    const t = compra(Keypair.random());
    const [a, b] = await Promise.all([m.p.procesar("compra", t.xdr), m.p.procesar("compra", t.xdr)]);
    expect([a.estado, b.estado]).toEqual([200, 200]);
    expect([a.cuerpo.hash, b.cuerpo.hash]).toEqual([t.hash, t.hash]);
    expect(guardados(m)).toEqual([{ hash: t.hash, estado: "enviado" }]);
  });

  it("dos sobres distintos de la misma cuenta, o de dos cuentas: sale uno solo", async () => {
    const ana = Keypair.random();
    for (const [uno, dos] of [[compra(ana), compra(ana, { secuencia: "101" })], [compra(ana), compra(Keypair.random())]] as const) {
      const m = await montar();
      m.orden();
      const r = await Promise.all([m.p.procesar("compra", uno.xdr), m.p.procesar("compra", dos.xdr)]);
      expect(r.map((x) => x.estado).sort()).toEqual([200, 409]);
      expect(m.red.enviados).toHaveLength(1);
    }
  });

  it("entró y la cuenta de cobros todavía no la leyó: otro pago de la misma orden no sale", async () => {
    const m = await montar();
    m.orden();
    const t = compra(Keypair.random());
    await m.p.procesar("compra", t.xdr);
    m.red.consultas.set(t.hash, { status: "SUCCESS", feeCharged: 200 });
    expect(await m.p.procesar("compra", compra(Keypair.random()).xdr)).toEqual({ estado: 409, cuerpo: { motivo: "orden-usada", estado: "ok", pudoSalir: false } });
    expect(m.red.enviados).toHaveLength(1);
    // Y el mismo sobre otra vez contesta cómo terminó.
    expect(await m.p.procesar("compra", t.xdr)).toMatchObject({ estado: 200, cuerpo: { status: "DUPLICATE", estado: "ok" } });
  });

  it("una que se dio por devuelta y entró igual vuelve a ocupar su orden: la segunda no sale", async () => {
    const m = await montar();
    m.orden();
    const t = compra(Keypair.random());
    m.red.envio = { status: "ERROR", codigo: "txBadSeq" };
    expect(await m.p.procesar("compra", t.xdr)).toMatchObject({ estado: 400, cuerpo: { motivo: "rechazada", pudoSalir: false } });
    m.red.envio = { status: "PENDING" };
    m.red.consultas.set(t.hash, { status: "SUCCESS", feeCharged: 200 });
    expect(await m.p.procesar("compra", compra(Keypair.random()).xdr)).toEqual({ estado: 409, cuerpo: { motivo: "orden-usada", estado: "ok", pudoSalir: false } });
    expect(m.red.enviados).toHaveLength(1);
  });

  it("si las dos entraron, cerrar la segunda no lanza: se anota y la primera queda como estaba", async () => {
    const m = await montar();
    m.orden();
    const uno = compra(Keypair.random());
    m.red.envio = { status: "ERROR", codigo: "txBadSeq" };
    await m.p.procesar("compra", uno.xdr);
    m.red.envio = { status: "PENDING" };
    const dos = compra(Keypair.random());
    await m.p.procesar("compra", dos.xdr);
    m.uso.cerrar(uno.hash, "ok", 200);
    expect(m.uso.buscar(uno.hash)?.estado).toBe("devuelto");
    expect(m.uso.buscar(dos.hash)?.estado).toBe("enviado");
    expect(m.registros.join("")).toContain("pago-doble");
  });
});

describe("un pago que entró con el servicio caído", () => {
  it("se acredita igual cuando vuelve, una sola vez, leyendo la cuenta de cobros", async () => {
    const m = await montar();
    m.orden();
    const quienPaga = Keypair.random();
    const t = compra(quienPaga);
    // El envío se corta: no se sabe si llegó. El servicio se cae ahí.
    m.red.corta = true;
    expect(await m.p.procesar("compra", t.xdr)).toMatchObject({ estado: 502, cuerpo: { motivo: "red", pudoSalir: true } });
    m.entra(t, quienPaga);
    // Vuelve sobre el mismo SQLite, con otro objeto y dos horas después.
    const otra = await montar({ PAGOS_COMPRA: "1" }, m.sql);
    otra.red.consultas = m.red.consultas;
    otra.estado.ahora = T0 + 2 * 3_600_000;
    await otra.p.reconciliar();
    expect(otra.uso.buscar(t.hash)?.estado).toBe("ok");
    for (let i = 0; i < 2; i++) {
      await new LectorDeCobros({ cobros: otra.cobros, cuenta: COBROS, fetch: m.h.fetch, reloj: () => otra.estado.ahora, registrar: () => {}, cadaMs: 0 }).leer();
      expect(otra.sorteosDe("usr_ana")).toBe(PRODUCTO.sorteos);
    }
  });

  it("también si la compra se apagó mientras tanto", async () => {
    const m = await montar();
    m.orden();
    const quienPaga = Keypair.random();
    const t = compra(quienPaga);
    await m.p.procesar("compra", t.xdr);
    m.entra(t, quienPaga);
    const apagada = await montar({}, m.sql);
    await new LectorDeCobros({ cobros: apagada.cobros, cuenta: COBROS, fetch: m.h.fetch, reloj: () => T0, registrar: () => {}, cadaMs: 0 }).leer();
    expect(apagada.sorteosDe("usr_ana")).toBe(PRODUCTO.sorteos);
  });
});

describe("los topes", () => {
  it("por orden: los que costaron comisión y no entraron la frenan un día, desde cualquier cuenta, y otra orden sigue", async () => {
    const m = await montar();
    m.orden();
    const segunda = m.orden("usr_beto");
    for (let i = 0; i < COMPRAS_SIN_ENTRAR_POR_ORDEN_DIA; i++) {
      const t = compra(Keypair.random());
      expect(await m.p.procesar("compra", t.xdr)).toMatchObject({ estado: 200 });
      m.uso.cerrar(t.hash, "fallo", 200);
    }
    expect(await m.p.procesar("compra", compra(Keypair.random()).xdr)).toEqual({
      estado: 429,
      cuerpo: { motivo: "cupo-orden", liberaEn: T0 + DIA_MS, max: COMPRAS_SIN_ENTRAR_POR_ORDEN_DIA, pudoSalir: false },
    });
    expect(await m.p.procesar("compra", compra(Keypair.random(), { orden: segunda }).xdr)).toMatchObject({ estado: 200 });
    m.estado.ahora = T0 + DIA_MS + 1;
    expect(m.estado.ahora).toBeLessThan(T0 + ORDEN_VIVE_MS);
    expect(await m.p.procesar("compra", compra(Keypair.random(), { venceS: AHORA_DE_PRUEBA + 86_400 + 200 }).xdr)).toMatchObject({ estado: 200 });
  });

  it("(ataque) los que la red rechaza al recibirlos no cuestan nada: quien sabe el id de una orden no le frena el pago a su dueño", async () => {
    const m = await montar();
    m.orden();
    m.red.envio = { status: "ERROR", codigo: "txBadSeq" };
    for (let i = 0; i < COMPRAS_SIN_ENTRAR_POR_ORDEN_DIA + 2; i++) {
      expect(await m.p.procesar("compra", compra(Keypair.random()).xdr)).toMatchObject({ estado: 400, cuerpo: { motivo: "rechazada" } });
    }
    m.red.envio = { status: "PENDING" };
    expect(await m.p.procesar("compra", compra(Keypair.random()).xdr)).toMatchObject({ estado: 200 });
  });

  it("los que la red tuvo en el aire y no entraron sí cuentan para la orden", async () => {
    const m = await montar();
    m.orden();
    for (let i = 0; i < COMPRAS_SIN_ENTRAR_POR_ORDEN_DIA; i++) {
      const t = compra(Keypair.random());
      expect(await m.p.procesar("compra", t.xdr)).toMatchObject({ estado: 200 });
      m.uso.devolver(t.hash);
    }
    expect(await m.p.procesar("compra", compra(Keypair.random()).xdr)).toMatchObject({ estado: 429, cuerpo: { motivo: "cupo-orden" } });
  });

  it("dos compras que no entraron no le cierran a esa cuenta los premios ni los retiros, y al revés", async () => {
    const m = await montar();
    const lim = { topePagos: 100_000_000, rechazosPorDia: 20 };
    for (const [que, otra] of [["compra", "retiro"], ["retiro", "compra"]] as const) {
      const cuenta = Keypair.random().publicKey();
      const pedido = (n: number, forma: "compra" | "retiro") => {
        const suyo = forma === "compra" ? { costo: null, orden: `${cuenta}${n}` } : { costo: 5_000_000 };
        return { hash: (n + (que === "compra" ? 0 : 100)).toString(16).padStart(64, "0"), envuelta: null, forma, cuenta, delLibro: true, estimado: 20_000, vence: AHORA_DE_PRUEBA, premio: null, ...suyo };
      };
      for (const n of [1, 2]) {
        m.uso.reservar(pedido(n, que), T0, lim);
        m.uso.marcarEnviado(pedido(n, que).hash, T0);
        m.uso.devolver(pedido(n, que).hash);
      }
      expect(m.uso.reservar(pedido(3, que), T0, lim), que).toMatchObject({ ok: false, motivo: "cupo-cuenta", que: "intentos" });
      expect(m.uso.reservar(pedido(4, otra), T0, lim), otra).toEqual({ ok: true, yaContado: false });
    }
  });

  it("por cuenta y de gasto: los de los pagos, con el mismo presupuesto que las otras formas", async () => {
    const m = await montar();
    const lim = { topePagos: 100_000_000, rechazosPorDia: 20 };
    const cuenta = Keypair.random().publicKey();
    const pedido = (n: number) => ({ hash: n.toString(16).padStart(64, "0"), envuelta: null, forma: "compra" as const, cuenta, delLibro: true, estimado: 20_000, vence: AHORA_DE_PRUEBA, premio: null, costo: null, orden: `ORDEN${n}` });
    for (let i = 0; i < COMPRAS_POR_CUENTA_DIA; i++) {
      expect(m.uso.reservar(pedido(i), T0, lim)).toEqual({ ok: true, yaContado: false });
      m.uso.cerrar(pedido(i).hash, "ok", 200);
    }
    expect(m.uso.reservar(pedido(99), T0, lim)).toEqual({ ok: false, motivo: "cupo-cuenta", que: "compras", liberaEn: T0 + DIA_MS, max: COMPRAS_POR_CUENTA_DIA });
    expect(m.uso.gastoDeLaVentana(T0)).toBe(COMPRAS_POR_CUENTA_DIA * 200);
    const otra = { ...pedido(100), cuenta: Keypair.random().publicKey() };
    expect(m.uso.reservar(otra, T0, { ...lim, topePagos: 20_000 })).toMatchObject({ ok: false, motivo: "fondo", detalle: "presupuesto" });
  });

  it("una compra mal armada por el código lanza sin escribir: sin orden, con un costo o con un premio", async () => {
    const m = await montar();
    const lim = { topePagos: 100_000_000, rechazosPorDia: 20 };
    const bien = { hash: "a".repeat(64), envuelta: null, forma: "compra" as const, cuenta: "G", delLibro: false, estimado: 1, vence: 1, premio: null, costo: null, orden: ORDEN };
    const premio = { contrato: "C", sorteo: "1", puesto: 0, destino: "G", ganadores: 1 };
    for (const mal of [{ ...bien, orden: null }, { ...bien, costo: 5 }, { ...bien, premio }]) expect(() => m.uso.reservar(mal, T0, lim)).toThrow("pago-forma");
    expect(guardados(m)).toEqual([]);
  });
});

// ---------- apagada, prendida y en pausa ----------

describe("el interruptor", () => {
  it("solo el 1 exacto la prende, en la red principal, con el libro y la cuenta de cobros", () => {
    expect(leerConfig({ ...BASE, PAGOS_COMPRA: "1" })).toMatchObject({ pagosCompra: true, faltaAltas: [] });
    for (const v of [undefined, "", "0", "true", " 1", "01"]) {
      const cfg = leerConfig({ ...BASE, ...(v === undefined ? {} : { PAGOS_COMPRA: v }) });
      expect(cfg.pagosCompra, String(v)).toBe(false);
      expect(pagosPrendidos(cfg), String(v)).toBe(false);
    }
    expect(leerConfig({ ...BASE, RED: "testnet", PAGOS_COMPRA: "1" })).toMatchObject({ pagosCompra: false, faltaAltas: [] });
    expect(leerConfig({ ...BASE, ALTAS: "0", PAGOS_COMPRA: "1" })).toMatchObject({ pagosCompra: false, faltaAltas: ["pagos-compra"] });
    expect(leerConfig({ ...BASE, CUENTA_COBROS: "", PAGOS_COMPRA: "1" })).toMatchObject({ pagosCompra: false, faltaAltas: ["pagos-compra"] });
    expect(leerConfig({ ...BASE, PAGOS_COMPRA: "1", TOPE_PAGOS_STROOPS: "2 XLM" })).toMatchObject({ pagosCompra: false, faltaAltas: ["tope-pagos"] });
  });

  const OTRAS: Partial<Env> = { PAGOS_PREMIO: "1", RETIROS: "1", COSTO_RETIRO: "0.50" };

  it("apagada, el cupo y el estado no la nombran y el portero no la atiende", async () => {
    const m = await montar(OTRAS);
    m.orden();
    expect(Object.keys(m.p.cupoDe("G") ?? {})).toEqual(["premio", "retiro", "altaPremio", "costoRetiro", "costoPremio", "enCurso"]);
    expect(m.p.resumenDeEstado(T0, () => ({ cuantos: 0, monto: 0 }))).not.toHaveProperty("compra");
    expect(await m.p.procesar("compra", compra(Keypair.random()).xdr)).toEqual({ estado: 503, cuerpo: { motivo: "apagado", forma: "compra", detalle: "variable", pudoSalir: false } });
  });

  it("prendida, el cupo dice que la atiende; pausada, que no: frena lo nuevo y deja pasar el reenvío", async () => {
    const m = await montar({ ...OTRAS, PAGOS_COMPRA: "1" });
    m.orden();
    expect(m.p.cupoDe("G")).toMatchObject({ premio: true, retiro: true, compra: true });
    const quienPaga = Keypair.random();
    const t = compra(quienPaga);
    await m.p.procesar("compra", t.xdr);
    // Una página de antes solo conoce premio y retiro: con otra forma descartaría el bloque entero.
    expect(m.p.cupoDe(quienPaga.publicKey())).toMatchObject({ enCurso: { hash: t.hash, forma: "retiro" } });
    const admin = new Administracion({ cfg: m.cfg, cupos: m.cupos, altas: new Altas(m.sql, m.cupos), cuponSecreto: "c".repeat(32), red: m.red, registrar: () => {} });
    expect(await admin.atender("pagos-pausar", { forma: "compra" })).toEqual({ estado: 200, cuerpo: { pausadas: { premio: false, retiro: false, "alta-premio": false, compra: true } } });
    expect(m.p.cupoDe("G")).toMatchObject({ premio: true, retiro: true, compra: false });
    expect(m.p.resumenDeEstado(T0, () => ({ cuantos: 0, monto: 0 }))).toMatchObject({ compra: { prendido: true, pausado: true, enElAire: 1, ok24h: 0, fallo24h: 0 } });
    expect(await m.p.procesar("compra", compra(Keypair.random()).xdr)).toEqual({ estado: 503, cuerpo: { motivo: "apagado", forma: "compra", detalle: "pausado", pudoSalir: false } });
    expect(await m.p.procesar("compra", t.xdr)).toMatchObject({ estado: 200 });
    await admin.atender("pagos-reanudar", { forma: "todas" });
    expect(m.p.cupoDe("G")).toMatchObject({ compra: true });
    await admin.atender("pagos-pausar", { forma: "todas" });
    expect(m.p.cupoDe("G")).toMatchObject({ premio: false, retiro: false, compra: false });
  });

  it("con el tope de fallos del día o el presupuesto llenos, el cupo ya lo dice: nadie firma para terminar en un no", async () => {
    const m = await montar({ PAGOS_COMPRA: "1", PAGOS_RECHAZADOS_DIA: "2" });
    const nueva = Keypair.random().publicKey();
    const conocida = Keypair.random().publicKey();
    let n = 0;
    const pagar = (cuenta: string, como: "ok" | "fallo"): void => {
      const hash = (++n).toString(16).padStart(64, "0");
      const lim = { topePagos: 100_000_000, rechazosPorDia: 100 };
      expect(m.uso.reservar({ hash, envuelta: null, forma: "compra", cuenta, delLibro: false, estimado: 20_000, vence: AHORA_DE_PRUEBA, premio: null, costo: null, orden: `ORDEN${n}` }, T0, lim)).toMatchObject({ ok: true });
      m.uso.cerrar(hash, como, 200);
    };
    pagar(conocida, "ok");
    pagar(Keypair.random().publicKey(), "fallo");
    expect(m.p.cupoDe(nueva)).toMatchObject({ compra: true });
    pagar(Keypair.random().publicKey(), "fallo");
    // Lo mismo que contestaría al pagar: a la nueva la frena, y a quien ya compró bien no.
    expect(m.p.cupoDe(nueva)).toMatchObject({ compra: false });
    expect(m.p.cupoDe(conocida)).toMatchObject({ compra: true });
    m.orden();
    expect(await m.p.procesar("compra", compra(Keypair.random()).xdr)).toMatchObject({ estado: 503, cuerpo: { motivo: "fondo", detalle: "rechazos" } });
    pagar(conocida, "fallo");
    expect(m.p.cupoDe(conocida)).toMatchObject({ compra: false });
    m.estado.ahora = T0 + DIA_MS + 1;
    expect(m.p.cupoDe(nueva)).toMatchObject({ compra: true });
    m.cupos.fijarAjuste(AJUSTE_TOPE_PAGOS, "1", m.estado.ahora);
    expect(m.p.cupoDe(conocida)).toMatchObject({ compra: false });
  });

  it("se puede pausar antes de prenderla, y la respuesta lo dice", async () => {
    const m = await montar({});
    const admin = new Administracion({ cfg: m.cfg, cupos: m.cupos, altas: new Altas(m.sql, m.cupos), cuponSecreto: "c".repeat(32), red: m.red, registrar: () => {} });
    expect(await admin.atender("pagos-pausar", { forma: "compra" })).toMatchObject({ cuerpo: { pausadas: { compra: true } } });
    expect(m.cupos.ajuste(AJUSTE_PAUSA_COMPRA)).toBe("1");
    expect((await montar({ PAGOS_COMPRA: "1" }, m.sql)).p.cupoDe("G")).toMatchObject({ compra: false });
  });

  it("si su índice no se puede crear, queda apagada solo ella", async () => {
    const m = await montar({ ...OTRAS, PAGOS_COMPRA: "1" }, sqlQueFallaEn(/pagos_portero_orden/));
    expect(m.uso.disponible()).toBe(true);
    expect(m.p.cupoDe("G")).toMatchObject({ premio: true, retiro: true, compra: false });
    expect(await m.p.procesar("compra", compra(Keypair.random()).xdr)).toMatchObject({ estado: 503, cuerpo: { detalle: "config" } });
  });
});

describe("la puerta", () => {
  const pedido = () =>
    new Request("https://pm.tinkazo.app/v1/patrocinio/pago", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "https://tinkazo.app" },
      body: JSON.stringify({ forma: "compra", xdr: "AAAA" }),
    });
  const correr = async (env: Partial<Env>, porIp = new PorIp()) => {
    const vistos: string[] = [];
    const r = await atenderPagoClasico(pedido(), leerConfig({ ...BASE, ...env }), porIp, async (forma) => {
      vistos.push(forma);
      return { estado: 200, cuerpo: {} };
    });
    return { estado: r?.status ?? null, cuerpo: r ? await r.json() : null, vistos };
  };

  it("apagada contesta lo de siempre: sin las otras formas no existe y con ellas es un cuerpo que no se entiende", async () => {
    expect(await correr({})).toEqual({ estado: null, cuerpo: null, vistos: [] });
    expect(await correr({ RETIROS: "1", COSTO_RETIRO: "0.50" })).toEqual({ estado: 400, cuerpo: { motivo: "cuerpo" }, vistos: [] });
  });

  it("prendida pasa, también sola, y cuenta en el tope por conexión de los pagos", async () => {
    const porIp = new PorIp();
    expect(await correr({ PAGOS_COMPRA: "1", POR_IP_POR_HORA: "1" }, porIp)).toEqual({ estado: 200, cuerpo: {}, vistos: ["compra"] });
    expect(await correr({ PAGOS_COMPRA: "1", POR_IP_POR_HORA: "1" }, porIp)).toEqual({ estado: 429, cuerpo: { motivo: "cupo-ip" }, vistos: [] });
  });
});
