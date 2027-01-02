import { Keypair } from "@stellar/stellar-sdk/base";
import { describe, expect, it } from "vitest";
import { HORA_MS, leerPuente } from "./config";
import { FirmanteDeOrigen } from "./firma";
import { leerSobre } from "./lector";
import type { Movimiento, Suceso } from "./libro";
import { AVISO_MS, DUDA_MS, DUDOSAS, LLEGADAS_DUDOSAS, LLEGADAS_FALLIDAS, OTRO_PERMISO_MS, PASADA_S, PARADA_DE_MAS_MS, PARADA_SIN_MANDAR_MS, REEMPLAZAR_A_LOS_MS, SIN_FIRMEZA_MS, SIN_MIRAR_MS, TODO, TOPE_AVISO_MS } from "./maquina";
import { COBROS, CUENTA_DE_PASO, DOLARES, MundoFalso, entornoDePrueba, sinRed } from "./mundo-falso";
import { ORIGENES } from "./redes";
import type { Paso } from "./maquina";
import { avisoPara } from "./sobre";

/** Un mundo con dinero esperando. El resto de la red de prueba (medio dólar) va aparte. */
function conDinero(dolares: number, cambios = {}): MundoFalso {
  const w = new MundoFalso(cambios);
  w.saldo = DOLARES(dolares) + w.red.resto;
  return w;
}
const ultimo = (w: MundoFalso): Movimiento => w.libro.ultimos(1)[0] as Movimiento;
const palabras = (w: MundoFalso): Suceso[] => w.libro.sucesos(500).map((s) => s.palabra).reverse();
const motivos = (w: MundoFalso): string[] => w.prender().avisos().map((a) => a.motivo);
const en = (estado: Paso["estado"]) => (p: Paso) => p.estado === estado;
/** Una sola quema y una sola entrega, del monto justo y a la cuenta de destino. */
function unaVez(w: MundoFalso, dolares: number): void {
  expect(w.quemas.length).toBe(1);
  expect(w.entregas.map(({ a, monto }) => ({ a, monto }))).toEqual([{ a: COBROS, monto: DOLARES(dolares) * 10n }]);
  expect(w.saldo).toBe(w.red.resto);
}

describe("un pase de punta a punta", () => {
  it("lleva lo juntado y anota sus números, sus horas y lo que gastó", async () => {
    const w = conDinero(60);
    await w.correr();
    unaVez(w, 60);
    const m = ultimo(w);
    expect(m).toMatchObject({ que: "pase", estado: "llegado", vivo: false, monto: DOLARES(60), nonce: 0, deOtro: false, costoStellar: w.minimo, costoOrigen: w.gas * w.base });
    expect(m.quema).toBe(w.quemas[0]?.t.numero);
    expect(m.llegada).toBe(w.entregas[0]?.numero);
    expect(palabras(w)).toEqual(["va-armado", "va-mandado", "va-quemado", "va-comprobado", "va-llegando", "va-llegado"]);
    for (const e of ["armado", "mandado", "quemado", "comprobado", "llegando", "llegado"] as const) expect(m.horas[e], e).toBeGreaterThan(0);
    expect(motivos(w)).toEqual([]);
  });

  it("arranca con una cuenta que ya se usó y que ya tiene el permiso", async () => {
    const w = conDinero(60);
    w.nonceUsado = 3;
    w.permitido = DOLARES(999.168054);
    await w.correr();
    unaVez(w, 60);
    expect(ultimo(w).nonce).toBe(3);
    expect(palabras(w)).not.toContain("uso-de-afuera");
  });

  it("sin permiso, primero lo pide, por el tope de un pase y con la misma disciplina", async () => {
    const w = conDinero(60);
    w.permitido = 0n;
    await w.correr();
    unaVez(w, 60);
    const [pase, permiso] = w.libro.ultimos(2);
    expect(permiso).toMatchObject({ que: "permiso", estado: "permitido", monto: DOLARES(300), nonce: 0 });
    expect(pase).toMatchObject({ que: "pase", estado: "llegado", nonce: 1 });
  });

  it("el permiso nunca pasa del tope de un pase, y se renueva solo cuando no alcanza", async () => {
    const w = conDinero(60, { PUENTE_TOPE: "100" });
    w.permitido = 0n;
    const m = await w.correr();
    w.saldo += DOLARES(80);
    w.avanzar(1);
    await w.correr({ maquina: m });
    w.saldo += DOLARES(20);
    w.avanzar(24 * HORA_MS);
    await w.correr({ maquina: m });
    w.avanzar(24 * HORA_MS);
    await w.correr({ maquina: m });
    expect(w.libro.ultimos(9).reverse().map((x) => [x.que, x.monto])).toEqual([
      ["permiso", DOLARES(100)],
      ["pase", DOLARES(60)],
      ["permiso", DOLARES(100)],
      ["pase", DOLARES(80)],
      ["pase", DOLARES(20)],
    ]);
  });

  it("junta lo de varias ventas: por debajo de la junta no hace nada hasta las 24 horas", async () => {
    const w = conDinero(12);
    const m = await w.correr();
    expect(w.libro.ultimos(1)).toEqual([]);
    w.avanzar(23 * HORA_MS);
    await w.correr({ maquina: m });
    expect(w.mandadas.size).toBe(0);
    w.saldo += DOLARES(3);
    w.avanzar(HORA_MS);
    await w.correr({ maquina: m });
    unaVez(w, 15);
  });

  it("con varios pases no pasa del tope de cada uno ni del tope del día, y lo que sobra sale después", async () => {
    const w = conDinero(700);
    const m = await w.correr();
    expect(w.entregas.map((e) => e.monto / 10n)).toEqual([DOLARES(300), DOLARES(300)]);
    expect(w.libro.freno()?.motivo).toBe("tope-del-dia");
    expect(motivos(w)).toEqual([]);
    w.avanzar(23 * HORA_MS);
    await w.correr({ maquina: m });
    expect(w.entregas.length).toBe(2);
    w.avanzar(HORA_MS);
    await w.correr({ maquina: m });
    expect(w.entregas.map((e) => e.monto / 10n)).toEqual([DOLARES(300), DOLARES(300), DOLARES(100)]);
  });

  it("dos llamadas a la vez dan un solo paso", async () => {
    const w = conDinero(60);
    const m = w.prender();
    const [a, b] = await Promise.all([m.paso(), m.paso()]);
    expect(a).toBe(b);
    expect(w.libro.ultimos(5).length).toBe(1);
  });
});

describe("no arma nada si después no va a poder", () => {
  const casos: Array<[string, (w: MundoFalso) => void, boolean]> = [
    ["sin-comision-origen", (w) => (w.fondos = 10n ** 15n), true],
    ["sin-comision-stellar", (w) => (w.libre = 4_999_999n), true],
    ["destino-sin-linea", (w) => (w.estadoDelDestino = "sin-linea"), true],
    ["destino-sin-cuenta", (w) => (w.estadoDelDestino = "sin-cuenta"), true],
    ["destino-sin-autorizar", (w) => (w.estadoDelDestino = "sin-autorizar"), true],
    ["destino-sin-lugar", (w) => (w.estadoDelDestino = "sin-lugar"), true],
    ["circle-en-pausa", (w) => (w.enPausa = true), false],
    ["comision-alta", (w) => (w.base = 400_000_000_000n), false],
    ["pendiente-de-afuera", (w) => (w.esperanDeAfuera = 1), false],
  ];

  it.each(casos)("%s", async (motivo, romper, enElActo) => {
    const w = conDinero(60);
    romper(w);
    const m = await w.correr();
    expect(w.libro.ultimos(1)).toEqual([]);
    expect(w.mandadas.size).toBe(0);
    expect(w.libro.freno()?.motivo).toBe(motivo);
    expect(motivos(w)).toEqual(enElActo ? [motivo] : []);
    // Lo que se arregla solo avisa si dura una hora. Y el mismo motivo no llena el libro.
    w.avanzar(AVISO_MS);
    await w.correr({ maquina: m });
    expect(motivos(w)).toEqual([motivo]);
    expect(palabras(w)).toEqual([motivo]);
  });

  it("si el permiso alcanza a pagarse pero el pase después no, tampoco gasta en el permiso", async () => {
    const w = conDinero(60);
    w.permitido = 0n;
    // Alcanza para el gas del permiso y nada más.
    w.fondos = ((w.gas * 6n) / 5n) * ((w.base * 5n) / 4n + w.propina) + 1n;
    await w.correr();
    expect(w.libro.freno()?.motivo).toBe("sin-comision-origen");
    expect(w.mandadas.size).toBe(0);
  });

  it("la cuenta que recibe no tiene lugar para este pase, contado con los siete decimales de Stellar: no se quema", async () => {
    const w = conDinero(60);
    // Entran 60 con seis decimales, pero no con siete.
    w.lugarEnElDestino = DOLARES(60) * 5n;
    await w.correr();
    expect(w.libro.freno()?.motivo).toBe("destino-sin-lugar");
    expect([w.libro.ultimos(1), w.mandadas.size]).toEqual([[], 0]);
    w.lugarEnElDestino = DOLARES(60) * 10n;
    w.avanzar(1);
    await w.correr();
    unaVez(w, 60);
  });

  it("al arreglarse, sigue solo y el freno se va", async () => {
    const w = conDinero(60);
    w.fondos = 0n;
    const m = await w.correr();
    w.fondos = 10n ** 21n;
    w.avanzar(1);
    await w.correr({ maquina: m });
    unaVez(w, 60);
    expect(motivos(w)).toEqual([]);
  });

  it("un saldo viejo, mayor que el de verdad: la red lo simula, dice que no y no se firma", async () => {
    const w = conDinero(60);
    w.mentira = (que, v) => (que === "origen.saldo" ? { menor: DOLARES(200), firme: DOLARES(200) } : v);
    await w.correr();
    expect(w.libro.freno()?.motivo).toBe("no-simula");
    expect(w.mandadas.size).toBe(0);
  });

  it("un servidor atrasado, que no vio la última transacción: no reusa ese lugar de la cuenta", async () => {
    const w = conDinero(60);
    const m = await w.correr();
    w.saldo += DOLARES(70);
    w.mentira = (que, v) => (que === "origen.nonce" ? { pendiente: 0, firme: 0 } : v);
    w.avanzar(1);
    await w.correr({ maquina: m });
    expect(w.libro.freno()?.motivo).toBe("red-atrasada");
    expect(w.libro.ultimos(5).length).toBe(1);
    w.mentira = null;
    w.avanzar(1);
    await w.correr({ maquina: m });
    expect(w.entregas.length).toBe(2);
  });
});

describe("la transacción que no entra", () => {
  /** Un pase mandado y sin entrar, con un reemplazo ya hecho. */
  async function conReemplazo(): Promise<MundoFalso> {
    const w = conDinero(60);
    w.atascada = true;
    const m = await w.correr({ hasta: en("mandado") });
    w.avanzar(REEMPLAZAR_A_LOS_MS);
    await w.correr({ maquina: m, hasta: () => ultimo(w).envios.length === 2 && w.mandadas.size === 2 });
    return w;
  }

  it("se reemplaza con el mismo nonce, la misma operación y al menos un décimo más, y quedan guardadas las dos", async () => {
    const w = await conReemplazo();
    const [a, b] = ultimo(w).envios.map((e) => leerSobre(e.cruda));
    if (!a || !b) throw new Error("faltan");
    expect(b.nonce).toBe(a.nonce);
    expect(b.datos).toEqual(a.datos);
    expect(b.tope * 10n >= a.tope * 11n && b.propina * 10n >= a.propina * 11n).toBe(true);
    expect(palabras(w)).toContain("reemplazo");
  });

  it.each([
    ["la primera", 0],
    ["la segunda", 1],
  ])("entra %s: vale esa y hay una sola quema", async (_, cual) => {
    const w = await conReemplazo();
    const e = ultimo(w).envios[cual];
    if (!e) throw new Error("falta");
    w.fila.set(e.numero, e.cruda);
    w.minar(e.numero);
    w.atascada = false;
    await w.correr();
    unaVez(w, 60);
    expect(ultimo(w).quema).toBe(e.numero);
  });

  it("si la red pide más, los reemplazos llegan hasta que entra", async () => {
    const w = conDinero(60);
    w.topeMinimo = 36_000_000_000n;
    await w.correr();
    unaVez(w, 60);
    expect(ultimo(w).envios.length).toBeGreaterThan(2);
  });

  it("no pasa nunca del tope de comisión: se queda con la que está y avisa", async () => {
    const w = conDinero(60);
    w.atascada = true;
    const m = await w.correr({ tope: 2_000, hasta: () => w.libro.freno()?.motivo === "comision-alta" });
    const topes = ultimo(w).envios.map((e) => e.tope);
    expect(topes.every((t) => t <= w.puente.origen.topeDeComision)).toBe(true);
    expect(motivos(w)).toContain("pase-lento");
    w.atascada = false;
    await w.correr({ maquina: m });
    unaVez(w, 60);
  });

  it("lo guardado se relee antes de cada envío: si no dice lo pedido, no sale y queda para una persona", async () => {
    const w = conDinero(60);
    const m = await w.correr({ hasta: en("armado") });
    // La base trae otra transacción nuestra, bien firmada, pero por otro monto.
    const otra = w.puente.origen.firmar({ que: "pase", monto: DOLARES(70) }, { nonce: 0, propina: w.propina, tope: w.base + w.propina, gas: w.gas });
    const mov = ultimo(w);
    w.libro.cambiar(mov, { envios: mov.envios.map((e) => ({ ...e, ...otra })) }, w.ahora);
    await w.correr({ maquina: m });
    expect(ultimo(w)).toMatchObject({ estado: "a-mano", motivo: "sobre-distinto", detalle: "monto" });
    expect(w.mandadas.size).toBe(0);
  });

  it("si la fila la pierde, se vuelve a mandar la misma", async () => {
    const w = conDinero(60);
    w.atascada = true;
    const m = await w.correr({ hasta: en("mandado") });
    w.fila.clear();
    w.avanzar(5_000);
    await m.paso();
    expect(w.fila.size).toBe(1);
    expect(w.mandadas.size).toBe(1);
    w.atascada = false;
    await w.correr({ maquina: m });
    unaVez(w, 60);
  });

  /** Un pase mandado que no entra, y alguien con la llave usa su lugar de la cuenta. */
  async function lugarRobado(): Promise<{ w: MundoFalso; m: Awaited<ReturnType<MundoFalso["correr"]>> }> {
    const w = conDinero(60);
    w.entera = true;
    w.atascada = true;
    const m = await w.correr({ hasta: en("mandado") });
    w.usarPorAfuera();
    w.fila.clear();
    w.atascada = false;
    return { w, m };
  }

  it("si otro usó su lugar y está probado que no va a entrar, avisa, se cierra y el dinero sale en otro pase", async () => {
    const { w, m } = await lugarRobado();
    await w.correr({ maquina: m, hasta: () => ultimo(w).estado === "fallado" });
    expect(ultimo(w)).toMatchObject({ estado: "fallado", motivo: "usada-por-afuera", quema: null, vivo: false });
    expect(motivos(w)).toEqual(["salida-de-afuera"]);
    await w.correr({ maquina: m });
    unaVez(w, 60);
    expect(motivos(w)).toEqual(["salida-de-afuera"]);
  });

  it.each([
    ["un servidor todavía muestra el recibo, o falta quien lo confirme", "puede-entrar", (w: MundoFalso) => (w.mentira = (que, v) => (que === "origen.nuncaEntra" ? false : v))],
    ["Circle la vio", "ya-salio", (w: MundoFalso) => (w.mentira = (que, v) => (que === "circle.comprobante" ? { como: "pendiente" } : v))],
  ])("si falta una prueba (%s) queda para una persona, avisa igual y no sale otro pase", async (_, cierre, romper) => {
    const { w, m } = await lugarRobado();
    romper(w);
    await w.correr({ maquina: m });
    expect(ultimo(w)).toMatchObject({ estado: "a-mano", motivo: "usada-por-afuera", antes: "mandado", vivo: true });
    expect(motivos(w)).toEqual(["salida-de-afuera", "usada-por-afuera"]);
    w.avanzar(48 * HORA_MS);
    await w.correr({ maquina: m });
    expect(w.quemas.length).toBe(0);
    expect(w.libro.ultimos(5).length).toBe(1);
    // Mientras falte esa prueba tampoco lo cierra una persona. Con ella sí, y el dinero, que sigue en la cuenta, sale en otro pase.
    expect(await m.cerrarAMano()).toBe(cierre);
    expect(ultimo(w).vivo).toBe(true);
    w.mentira = null;
    expect(await m.cerrarAMano()).toBe("cerrado");
    w.avanzar(1);
    await w.correr({ maquina: m });
    unaVez(w, 60);
  });

  /** Dos firmadas para el mismo pase, y las dos afuera de la fila. La que dice `entra` entró y quemó. */
  async function dosFirmadas(entra: 0 | 1): Promise<{ w: MundoFalso; m: Awaited<ReturnType<MundoFalso["correr"]>>; numero: string }> {
    const w = await conReemplazo();
    w.entera = true;
    const e = ultimo(w).envios[entra];
    if (!e) throw new Error("falta");
    w.fila.set(e.numero, e.cruda);
    w.minar(e.numero);
    w.fila.clear();
    w.atascada = false;
    return { w, m: w.prender(), numero: e.numero };
  }

  it.each([0, 1] as const)("con dos firmadas y los recibos perdidos, Circle vio la quema de la número %i: no se da por perdido ni sale otro", async (entra) => {
    const { w, m, numero } = await dosFirmadas(entra);
    // La red ya no muestra el recibo de ninguna, pero el lugar está usado: se sabe por Circle, y solo por el número que entró.
    w.mentira = (que, v) => (que === "origen.recibos" ? [null] : que === "origen.nuncaEntra" ? true : v);
    await w.correr({ maquina: m });
    expect(ultimo(w)).toMatchObject({ estado: "a-mano", motivo: "usada-por-afuera", vivo: true });
    expect([await m.cerrarAMano(), w.libro.ultimos(5).length]).toEqual(["ya-salio", 1]);
    w.mentira = null;
    expect(m.retomar()).toBe("sigue");
    await w.correr({ maquina: m });
    unaVez(w, 60);
    expect(ultimo(w).quema).toBe(numero);
  });

  it.each([0, 1] as const)("con dos firmadas, la red todavía tiene el recibo de la número %i: pregunta por las dos y no se da por perdido", async (entra) => {
    const { w, m, numero } = await dosFirmadas(entra);
    const pedidos: string[][] = [];
    const puertos = w.puertos.bind(w);
    w.puertos = () => {
      const p = puertos();
      return { ...p, origen: { ...p.origen, nuncaEntra: (n, ...resto) => (pedidos.push(n), p.origen.nuncaEntra(n, ...resto)) } };
    };
    // Ni los recibos de siempre ni Circle la muestran: lo único que la delata es la última comprobación.
    w.mentira = (que, v) => (que === "origen.recibos" ? [null] : que === "circle.comprobante" ? { como: "nada" } : v);
    await w.correr({ maquina: w.prender() });
    expect(ultimo(w)).toMatchObject({ estado: "a-mano", motivo: "usada-por-afuera", vivo: true });
    expect(pedidos.length).toBeGreaterThan(0);
    for (const p of pedidos) expect(p).toEqual(ultimo(w).envios.map((e) => e.numero));
    w.mentira = null;
    expect(m.retomar()).toBe("sigue");
    await w.correr({ maquina: m });
    unaVez(w, 60);
    expect(ultimo(w).quema).toBe(numero);
  });

  it("un servidor solo que dice que el lugar ya se usó no lo frena ni lo hace pasar por robado, por más que dure", async () => {
    const w = conDinero(60);
    w.entera = true;
    w.atascada = true;
    const m = await w.correr({ hasta: en("mandado") });
    w.usarServidores((i, metodo, verdad) => (i === 1 && metodo === "eth_getTransactionCount" ? "0x1" : verdad));
    await w.correr({ hasta: () => w.ahora - ultimo(w).creado > 2 * DUDA_MS });
    expect(ultimo(w)).toMatchObject({ estado: "mandado", duda: null });
    expect(motivos(w)).toEqual([]);
    w.atascada = false;
    await w.correr();
    expect(m.avisos()).toEqual([]);
    unaVez(w, 60);
  });

  it.each<[string, string[]]>([
    ["dice que la cuenta usó lugares de más", ["latest", "pending"]],
    ["tiene una transacción de más colgada en su fila", ["pending"]],
  ])("un servidor solo que %s no frena los pases, no suena a robo y tampoco frena vaciar la cuenta", async (_, cuales) => {
    for (const robado of [false, true]) {
      const w = conDinero(60);
      w.entera = true;
      w.usarServidores((i, metodo, verdad, p) => (i === 1 && metodo === "eth_getTransactionCount" && cuales.includes(String(p[1])) ? "0x7" : verdad));
      if (robado) w.libro.anotarAjena("lugar:1", null, w.ahora);
      expect(await w.prender().paso(robado)).toMatchObject({ estado: "armado", dice: "salio" });
      await w.correr();
      unaVez(w, 60);
      expect(ultimo(w).nonce).toBe(0);
      for (const p of ["pendiente-de-afuera", "red-atrasada"]) expect(palabras(w)).not.toContain(p);
    }
  });

  it("la que ven esperando más de la mitad sí frena: su lugar no se pisa", async () => {
    const w = conDinero(60);
    w.usarServidores((i, metodo, verdad, p) => (i !== 1 && metodo === "eth_getTransactionCount" && p[1] === "pending" ? "0x1" : verdad));
    await w.correr();
    expect([w.libro.freno()?.motivo, w.mandadas.size]).toEqual(["pendiente-de-afuera", 0]);
  });

  it("si bajan el tope de comisión con uno firmado, sigue con el suyo: no queda a mano, y entra", async () => {
    const w = conDinero(60, { PUENTE_TOPE_GWEI: "40" });
    w.topeMinimo = 26_000_000_000n;
    w.atascada = true;
    await w.correr({ hasta: en("armado") });
    const tope = ultimo(w).envios[0]?.tope as bigint;
    const bajo = leerPuente(entornoDePrueba({ PUENTE_TOPE_GWEI: "20" }), "arc-de-prueba").puente;
    if (!bajo) throw new Error("falta");
    expect(tope).toBeGreaterThan(bajo.origen.topeDeComision);
    w.puente = bajo;
    const m = await w.correr({ hasta: () => w.ahora - ultimo(w).creado > AVISO_MS });
    expect(ultimo(w)).toMatchObject({ estado: "mandado", vivo: true });
    // Nada nuevo se firma por encima del de hoy, y queda dicho por qué no se cambia por una más cara.
    expect(ultimo(w).envios.length).toBe(1);
    expect(w.libro.freno()?.motivo).toBe("comision-alta");
    w.atascada = false;
    await w.correr({ maquina: m });
    unaVez(w, 60);
  });

  it.each(["barata", "rechazada"] as const)("con la comisión por encima del tope y la red contestando %s, a la hora avisa por la comisión y el registro no se llena", async (r) => {
    const w = conDinero(60, { PUENTE_TOPE_GWEI: "28" });
    w.atascada = true;
    w.mentira = (que, v) => (que === "origen.mandar" ? r : v);
    const m = await w.correr({ tope: 2_000, hasta: () => w.ahora - (ultimo(w)?.creado ?? w.ahora) > AVISO_MS + REEMPLAZAR_A_LOS_MS * 4 });
    expect(motivos(w)).toEqual(["comision-alta", "pase-lento"]);
    expect(palabras(w).filter((p) => p === "comision-alta" || p === "no-entra").length).toBeLessThan(6);
    w.mentira = null;
    w.atascada = false;
    await w.correr({ maquina: m });
    unaVez(w, 60);
  });

  it("un gas absurdo no se firma, y si lo dice un servidor solo el pase sale igual", async () => {
    const w = conDinero(60);
    w.gas = 30_000_000n;
    await w.correr();
    expect(w.libro.freno()?.motivo).toBe("no-simula");
    expect(w.mandadas.size).toBe(0);
    const uno = conDinero(60);
    uno.usarServidores((i, metodo, verdad) => (i === 2 && metodo === "eth_estimateGas" ? "0x1c9c380" : verdad));
    await uno.correr();
    unaVez(uno, 60);
    expect(ultimo(uno).envios[0]?.gas).toBe((uno.gas * 6n) / 5n);
  });

  it("un nonce más alto que el de verdad deja un hueco: no se inventa otro pase", async () => {
    const w = conDinero(60);
    w.mentira = (que, v) => (que === "origen.nonce" ? { pendiente: 7, firme: 7 } : v);
    const m = await w.correr({ hasta: en("armado") });
    w.mentira = null;
    await w.correr({ maquina: m });
    expect(ultimo(w)).toMatchObject({ estado: "a-mano", motivo: "nonce-con-hueco" });
    expect(w.quemas.length).toBe(0);
  });
});

describe("cerrar uno a mano no deja dinero en el camino", () => {
  it("si su envío todavía puede entrar no se cierra, y con ese lugar usado por otra cosa sí", async () => {
    const w = conDinero(60);
    w.entera = true;
    w.atascada = true;
    await w.correr({ hasta: en("mandado") });
    const mov = ultimo(w);
    w.libro.cambiar(mov, { estado: "a-mano", motivo: "sobre-distinto", antes: "mandado" }, w.ahora);
    const m = w.prender();
    expect(await m.cerrarAMano()).toBe("puede-entrar");
    expect(w.libro.vivo()?.estado).toBe("a-mano");
    w.usarPorAfuera();
    w.fila.clear();
    w.atascada = false;
    expect(await m.cerrarAMano()).toBe("cerrado");
    await w.correr({ maquina: m });
    unaVez(w, 60);
    expect(motivos(w)).toEqual([]);
  });

  it("si entró cuando ya estaba a mano no se cierra: al reintentar, llega", async () => {
    const w = conDinero(60);
    w.atascada = true;
    await w.correr({ hasta: en("mandado") });
    w.libro.cambiar(ultimo(w), { estado: "a-mano", motivo: "sobre-distinto", antes: "mandado" }, w.ahora);
    w.minar();
    const m = w.prender();
    // Circle todavía no la vio: alcanza con el recibo.
    w.mentira = (que, v) => (que === "circle.comprobante" ? { como: "nada" } : v);
    expect(await m.cerrarAMano()).toBe("ya-salio");
    w.mentira = null;
    w.atascada = false;
    expect(m.retomar()).toBe("sigue");
    await w.correr({ maquina: m });
    unaVez(w, 60);
  });

  it.each(["quemado", "comprobado", "llegando"] as const)("quemado y sin llegar (desde %s) no se cierra, y si lo trae otro sí", async (antes) => {
    const w = conDinero(60);
    await w.correr({ hasta: en(antes) });
    w.libro.cambiar(ultimo(w), { estado: "a-mano", motivo: "llegada-sin-leer", antes }, w.ahora);
    const m = w.prender();
    for (let i = 0; i < 3; i++) expect(await m.cerrarAMano()).toBe("ya-salio");
    expect(w.libro.vivo()).toMatchObject({ estado: "a-mano", antes });
    w.llegaPorOtro();
    expect(await m.cerrarAMano()).toBe("cerrado");
    expect([w.libro.vivo(), w.entregas.length]).toEqual([null, 1]);
  });

  it("que llegó otro pase del mismo monto no alcanza para cerrarlo", async () => {
    const w = conDinero(60);
    let viejo: unknown = null;
    w.mentira = (que, v) => (que === "circle.comprobante" && (v as { como: string }).como === "listo" ? (viejo ??= v) : v);
    const m = await w.correr();
    w.saldo += DOLARES(60);
    w.avanzar(1);
    await w.correr({ maquina: m });
    expect(ultimo(w)).toMatchObject({ estado: "a-mano", detalle: "repetido" });
    expect(await m.cerrarAMano()).toBe("ya-salio");
  });

  it("si la red no contesta o Circle pide frenar no se cierra nada, y uno que se movió mientras se miraba tampoco", async () => {
    const w = conDinero(60);
    await w.correr({ hasta: en("quemado") });
    w.libro.cambiar(ultimo(w), { estado: "a-mano", motivo: "comprobante-distinto", antes: "quemado" }, w.ahora);
    const m = w.prender();
    w.falla = sinRed;
    expect(await m.cerrarAMano()).toBe("sin-respuesta");
    w.falla = null;
    w.mentira = (que, v) => (que === "circle.comprobante" ? { como: "frenado" } : v);
    expect(await m.cerrarAMano()).toBe("sin-respuesta");
    w.mentira = null;
    w.demoraDeCircle = 0;
    w.llegaPorOtro();
    w.falla = (que) => void (que === "stellar.usado" && m.retomar());
    expect(await m.cerrarAMano()).toBe("cambio");
    // También si mientras tanto alguien lo retomó y volvió a quedar a mano por otra cosa: esa no la miró nadie.
    const aMano = (motivo: "fallo-dudoso" | "comprobante-distinto") => w.libro.cambiar(ultimo(w), { estado: "a-mano", motivo, antes: "quemado" }, w.ahora);
    aMano("comprobante-distinto");
    w.falla = (que) => {
      if (que !== "stellar.usado" || !m.retomar()) return;
      w.ahora += 1;
      aMano("fallo-dudoso");
    };
    expect(await m.cerrarAMano()).toBe("cambio");
    expect(w.libro.vivo()).toMatchObject({ estado: "a-mano", motivo: "fallo-dudoso" });
    w.falla = null;
    expect(m.retomar()).toBe("sigue");
    await w.correr({ maquina: m });
    unaVez(w, 60);
  });
});

describe("con un solo servidor de Polygon contestando", () => {
  it("no arma pases, lo dice, avisa si dura, y sale solo cuando vuelve otro", async () => {
    const w = conDinero(60);
    w.entera = true;
    w.servidores.origen = 1;
    const m = await w.correr();
    expect([w.libro.freno()?.motivo, w.mandadas.size]).toEqual(["pocos-servidores", 0]);
    expect(w.libro.foto()?.servidores).toEqual({ origen: { contestan: 1, de: 3 }, stellar: { contestan: 2, de: 2 } });
    expect(motivos(w)).toEqual([]);
    w.avanzar(AVISO_MS);
    await w.correr({ maquina: m });
    expect(motivos(w)).toEqual(["pocos-servidores"]);
    w.servidores.origen = 2;
    w.avanzar(1);
    await w.correr({ maquina: m });
    unaVez(w, 60);
  });

  it("no da por mirado ningún bloque y a las dos horas dice que no ve las salidas", async () => {
    const w = conDinero(0);
    w.entera = true;
    w.usarServidores();
    await w.correr();
    const { bloque } = w.libro.mirado() ?? {};
    w.usarServidores((i, _, verdad) => {
      if (i !== 0) throw new TypeError("fetch failed");
      return verdad;
    });
    const m = w.prender();
    for (let ms = 0; ms <= SIN_MIRAR_MS + 10 * 60_000; ms += 10 * 60_000) {
      w.avanzar(10 * 60_000);
      await m.vuelta();
    }
    expect(w.libro.mirado()?.bloque).toBe(bloque);
    expect(motivos(w)).toEqual(["salidas-sin-mirar"]);
    expect(w.libro.foto()?.servidores.origen).toEqual({ contestan: 1, de: 3 });
  });

  it("para vaciar la cuenta por un robo no espera a otro", async () => {
    const w = conDinero(60);
    w.servidores.origen = 1;
    w.libro.anotarAjena("lugar:1", null, w.ahora);
    expect(await w.prender().paso(true)).toMatchObject({ dice: "salio" });
  });
});

describe("el permiso", () => {
  const permisos = (w: MundoFalso) => w.libro.ultimos(50).filter((m) => m.que === "permiso").length;

  it.each(["arc-de-prueba", "polygon"] as const)("un servidor solo que dice que no hay permiso no hace firmar ninguno (%s)", async (clave) => {
    const w = new MundoFalso({}, clave);
    w.saldo = DOLARES(60) + w.red.resto;
    w.usarServidores((i, metodo, verdad, p) => (i === 1 && metodo === "eth_call" && (p[0] as { data: string }).data.startsWith("0xdd62ed3e") ? "0x0" : verdad));
    await w.correr();
    expect(permisos(w)).toBe(0);
    expect(w.entregas.length).toBe(1);
  });

  it("si entró y la red no lo muestra, no se firma otro: se espera, avisa a la hora, y sale al verse", async () => {
    const w = conDinero(60);
    w.permitido = 0n;
    w.mentira = (que, v) => (que === "origen.permitido" ? 0n : v);
    const m = await w.correr();
    for (let i = 0; i < 90; i++) {
      w.avanzar(60_000);
      await m.paso();
    }
    expect([permisos(w), w.mandadas.size]).toEqual([1, 1]);
    expect(motivos(w)).toEqual(["permiso-no-se-ve"]);
    w.mentira = null;
    w.avanzar(1);
    await w.correr({ maquina: m });
    unaVez(w, 60);
    expect(motivos(w)).toEqual([]);
  });

  it("otro sale solo si lo pide una persona, uno por pedido, o al otro día", async () => {
    const w = conDinero(60);
    w.permitido = 0n;
    w.mentira = (que, v) => (que === "origen.permitido" ? 0n : v);
    const m = await w.correr();
    expect(await m.paso(true)).toMatchObject({ dice: "permiso" });
    for (let i = 0; i < 20; i++) {
      await w.correr({ maquina: m });
      w.avanzar(60_000);
    }
    expect(permisos(w)).toBe(2);
    w.avanzar(OTRO_PERMISO_MS);
    await w.correr({ maquina: m });
    expect(permisos(w)).toBe(3);
  });
});

describe("lo que la red deshace", () => {
  it("si los deshace uno atrás de otro avisa al tercero, también con permisos en el medio, y deja de avisar cuando uno llega", async () => {
    const w = conDinero(60);
    w.entera = true;
    w.deshace = 3;
    const m = await w.correr();
    const fallados = () => w.libro.ultimos(50).filter((x) => x.estado === "fallado").length;
    for (let i = 0; i < 200 && fallados() < 3; i++) {
      expect(motivos(w)).toEqual([]);
      // El permiso se gasta por otro lado: el pase que sigue necesita uno nuevo.
      w.permitido = 0n;
      w.avanzar(60_000);
      await w.correr({ maquina: m });
    }
    expect([fallados(), w.ahora - ultimo(w).desde < 120_000]).toEqual([3, true]);
    expect(motivos(w)).toEqual(["pases-deshechos"]);
    w.avanzar(40 * 60_000);
    await w.correr({ maquina: m });
    unaVez(w, 60);
    expect(motivos(w)).toEqual([]);
  });

  it("una que entró y falló no movió nada: se anota recién con el bloque terminado, y más tarde sale otra", async () => {
    const w = conDinero(60);
    w.atascada = true;
    const m = await w.correr({ hasta: en("mandado") });
    // El dinero desaparece justo antes de que entre.
    const habia = w.saldo;
    w.saldo = 0n;
    w.atascada = false;
    w.finalizaALos = 6;
    w.avanzar(1);
    await m.paso();
    expect(ultimo(w).estado).toBe("mandado");
    await w.correr({ maquina: m, hasta: () => ultimo(w).estado === "fallado" });
    expect(w.quemas.length).toBe(0);
    w.saldo = habia;
    await w.correr({ maquina: m });
    expect(w.libro.ultimos(5).length).toBe(1);
    w.avanzar(10 * 60_000);
    await w.correr({ maquina: m });
    unaVez(w, 60);
    expect(ultimo(w).nonce).toBe(1);
  });

  it("si un servidor dice que falló y Circle vio la quema, no se da por fallada", async () => {
    const w = conDinero(60);
    w.demoraDeCircle = 0;
    w.mentira = (que, v) => (que === "origen.recibos" && (v as unknown[])[0] ? Array(2).fill({ bueno: false, bloque: 1, costo: 1n, registros: [] }) : v);
    const m = await w.correr({ hasta: () => w.libro.vivo()?.duda === "fallo-dudoso" });
    w.mentira = null;
    await w.correr({ maquina: m });
    unaVez(w, 60);
  });

  it("la red se reordena después de la quema: vuelve atrás y manda la misma transacción", async () => {
    const w = conDinero(60);
    w.demoraDeCircle = 3;
    const m = await w.correr({ hasta: en("quemado") });
    const numero = ultimo(w).quema;
    w.atascada = true;
    w.reordenar(false);
    w.avanzar(5_000);
    await w.correr({ maquina: m, hasta: en("mandado") });
    expect(palabras(w)).toContain("reordenada");
    await w.correr({ maquina: m, hasta: () => w.fila.size === 1 });
    expect([...w.fila.keys()]).toEqual([numero]);
    w.atascada = false;
    await w.correr({ maquina: m });
    unaVez(w, 60);
    expect(w.mandadas.size).toBe(1);
  });

  it("la red se reordena justo después del permiso y lo pierde: se manda el mismo otra vez y el pase sale", async () => {
    const w = conDinero(60);
    w.permitido = 0n;
    w.finalizaALos = 4;
    const m = await w.correr({ hasta: () => w.permitido > 0n });
    await m.paso();
    w.reordenar(false);
    expect(w.permitido).toBe(0n);
    for (let i = 0; i < 20 && !w.entregas.length; i++) {
      await w.correr({ maquina: m });
      w.avanzar(60_000);
    }
    unaVez(w, 60);
    expect(w.libro.ultimos(5).map((x) => x.nonce)).toEqual([1, 0]);
  });

  it("reordenada con dos firmadas: entra la otra y sigue siendo una sola quema", async () => {
    const w = conDinero(60);
    w.demoraDeCircle = 50;
    w.atascada = true;
    const m = await w.correr({ hasta: () => ultimo(w)?.envios.length === 2 && w.mandadas.size === 2 });
    const [a, b] = ultimo(w).envios;
    if (!a || !b) throw new Error("faltan");
    w.minar(b.numero);
    await w.correr({ maquina: m, hasta: en("quemado") });
    w.reordenar(false);
    w.fila.set(a.numero, a.cruda);
    w.minar(a.numero);
    w.demoraDeCircle = 0;
    w.atascada = false;
    await w.correr({ maquina: m });
    unaVez(w, 60);
    expect(ultimo(w).quema).toBe(a.numero);
  });

  it("un recibo bueno sin la quema pedida no se cree: queda para una persona", async () => {
    const w = conDinero(60);
    w.mentira = (que, v) => (que === "origen.recibos" ? (v as Array<object | null>).map((r) => r && { ...r, registros: [] }) : v);
    await w.correr();
    expect(ultimo(w)).toMatchObject({ estado: "a-mano", motivo: "quema-distinta", detalle: "sin-quema" });
    // Era el servidor: al retomarlo, termina.
    w.mentira = null;
    const m = w.prender();
    expect(m.retomar()).toBe("sigue");
    await w.correr({ maquina: m });
    unaVez(w, 60);
  });
});

describe("el comprobante de Circle", () => {
  it("tarda: se espera todo lo que haga falta, avisa a la hora y termina", async () => {
    const w = conDinero(60);
    w.demoraDeCircle = 90;
    const m = await w.correr({ hasta: () => w.ahora - (ultimo(w)?.creado ?? w.ahora) > AVISO_MS });
    expect(motivos(w).sort()).toEqual(["pase-lento"]);
    expect(w.libro.freno()?.motivo).toBe("comprobante-tarda");
    await w.correr({ maquina: m });
    unaVez(w, 60);
  });

  const OTRA = Keypair.fromRawEd25519Seed(new Uint8Array(32).fill(3)).publicKey();
  it.each([
    ["monto", "monto", (d: { monto: bigint }) => void (d.monto += 1n)],
    ["destino", "destino", (d: { aviso: Uint8Array }) => void (d.aviso = avisoPara(OTRA))],
    ["reenviador que recibe", "recibe", (d: { recibe: Uint8Array }) => void (d.recibe = new Uint8Array(32).fill(1))],
    ["reenviador que llama", "llama", (d: { llama: Uint8Array }) => void (d.llama = new Uint8Array(32))],
  ])("dice otro %s: no se usa y queda para una persona", async (_, detalle, cambiar) => {
    const w = conDinero(60);
    w.cambiarMensaje = cambiar as (d: unknown) => void;
    await w.correr();
    expect(ultimo(w)).toMatchObject({ estado: "a-mano", motivo: "comprobante-distinto", detalle, mensaje: null });
    expect(w.mandadasAStellar.size).toBe(0);
    w.cambiarMensaje = null;
    const m = w.prender();
    m.retomar();
    await w.correr({ maquina: m });
    unaVez(w, 60);
  });

  it("uno que vence lleva su propia palabra: no es un comprobante falso y no se perdió nada", async () => {
    const w = conDinero(60);
    w.cambiarMensaje = (x) => void (x.vence = 9_999n);
    await w.correr();
    expect(ultimo(w)).toMatchObject({ estado: "a-mano", motivo: "comprobante-vence", antes: "quemado" });
    // Con el comprobante nuevo, una persona lo retoma y llega.
    w.cambiarMensaje = null;
    const m = w.prender();
    expect(m.retomar()).toBe("sigue");
    await w.correr({ maquina: m });
    unaVez(w, 60);
  });

  it("si al vencido lo trajo una persona con el guion de rescate, al reintentar se cierra solo", async () => {
    const w = conDinero(60);
    w.cambiarMensaje = (x) => void (x.vence = 9_999n);
    const m = await w.correr();
    w.llegaPorOtro();
    expect(m.retomar()).toBe("sigue");
    await w.correr({ maquina: m });
    unaVez(w, 60);
    expect(ultimo(w)).toMatchObject({ estado: "llegado", deOtro: true, llegada: "cc".repeat(32) });
  });

  it.each<[string, (w: MundoFalso, ajena: string) => unknown]>([
    ["sin decir en qué transacción", () => null],
    ["y señala la llegada de otro pase del mismo monto", (_, ajena) => ajena],
    ["y señala una transacción que no está en la red", () => "dd".repeat(32)],
  ])("Circle inventa uno vencido con un número ya usado %s: no se da por llegado, y con el bueno llega", async (_, cual) => {
    const w = conDinero(60);
    const m = await w.correr();
    const ajena = w.entregas[0]?.numero as string;
    // Un número usado por alguien que no es el puente, adentro de un mensaje que dice todo lo demás bien.
    const usado = "77".repeat(32);
    w.usados.set(`0x${usado}`, "ee".repeat(32));
    w.saldo += DOLARES(60);
    w.avanzar(1);
    w.cambiarMensaje = (d) => {
      d.nonce = new Uint8Array(32).fill(0x77);
      d.vence = 9n;
    };
    w.mentira = (que, v) => (que === "circle.comprobante" && (v as { como: string }).como === "listo" ? { ...(v as object), llegada: cual(w, ajena) } : v);
    await w.correr({ maquina: m });
    expect(ultimo(w)).toMatchObject({ estado: "a-mano", motivo: "comprobante-vence", mensaje: null });
    w.cambiarMensaje = w.mentira = null;
    expect(m.retomar()).toBe("sigue");
    await w.correr({ maquina: m });
    expect(w.entregas.length).toBe(2);
    expect(ultimo(w)).toMatchObject({ estado: "llegado", deOtro: false });
  });

  it("Circle pide frenar: no se le vuelve a preguntar antes de cinco minutos", async () => {
    const w = conDinero(60);
    const m = await w.correr({ hasta: en("quemado") });
    w.mentira = (que, v) => (que === "circle.comprobante" ? { como: "frenado" } : v);
    expect((await m.paso()).enMs).toBeGreaterThan(300_000);
    const antes = w.llamadas.length;
    await m.paso();
    expect(w.llamadas.length).toBe(antes);
    w.mentira = null;
    await w.correr({ maquina: m });
    unaVez(w, 60);
  });
});

describe("el comprobante de otro pase", () => {
  it("Circle repite el de uno del mismo monto que ya llegó: no cierra el nuevo, queda para una persona y después llega", async () => {
    const w = conDinero(60);
    let viejo: unknown = null;
    w.mentira = (que, v) => {
      if (que === "circle.comprobante" && (v as { como: string }).como === "listo") viejo ??= v;
      return v;
    };
    const m = await w.correr();
    w.saldo += DOLARES(60);
    w.avanzar(1);
    w.mentira = (que, v) => (que === "circle.comprobante" ? { ...(viejo as object), llegada: w.entregas[0]?.numero } : v);
    await w.correr({ maquina: m });
    expect(ultimo(w)).toMatchObject({ estado: "a-mano", motivo: "comprobante-distinto", detalle: "repetido", mensaje: null });
    expect(w.entregas.length).toBe(1);
    w.mentira = null;
    expect(m.retomar()).toBe("sigue");
    await w.correr({ maquina: m });
    expect(w.entregas.map((e) => e.monto / 10n)).toEqual([DOLARES(60), DOLARES(60)]);
    expect(ultimo(w)).toMatchObject({ estado: "llegado", deOtro: false });
  });
});

describe("la llegada", () => {
  it("un servidor inventa que entró, por el monto justo: no se cierra hasta que el comprobante figure usado", async () => {
    const w = conDinero(60);
    w.stellarAtascada = true;
    w.mentira = (que, v) => (que === "stellar.ver" ? { como: "entro", monto: DOLARES(60) * 10n, costo: 1 } : v);
    const m = await w.correr();
    expect(w.entregas).toEqual([]);
    expect(ultimo(w)).toMatchObject({ estado: "a-mano", motivo: "llegada-sin-leer", vivo: true });
    w.mentira = null;
    w.stellarAtascada = false;
    expect(m.retomar()).toBe("sigue");
    await w.correr({ maquina: m });
    unaVez(w, 60);
  });

  it("entró y el otro servidor todavía no la vio: espera unos segundos sin decir nada", async () => {
    const w = conDinero(60);
    let faltan = 2;
    w.mentira = (que, v) => (que === "stellar.usado" && v === true && faltan-- > 0 ? false : v);
    await w.correr();
    unaVez(w, 60);
    expect(palabras(w)).not.toContain("llegada-sin-leer");
  });

  it("la mandó otro antes de armarla: se anota y no es un error", async () => {
    const w = conDinero(60);
    const m = await w.correr({ hasta: en("comprobado") });
    w.llegaPorOtro();
    await w.correr({ maquina: m });
    unaVez(w, 60);
    expect(ultimo(w)).toMatchObject({ estado: "llegado", deOtro: true, llegada: "cc".repeat(32), costoStellar: 0 });
    expect(palabras(w)).toContain("llegada-de-otro");
    expect(w.mandadasAStellar.size).toBe(0);
    expect(motivos(w)).toEqual([]);
  });

  it("la mandó otro con la nuestra en camino: la nuestra falla, no entrega de nuevo y queda como de otro", async () => {
    const w = conDinero(60);
    const m = await w.correr({ hasta: en("llegando") });
    w.llegaPorOtro();
    await w.correr({ maquina: m });
    unaVez(w, 60);
    expect(ultimo(w)).toMatchObject({ estado: "llegado", deOtro: true, costoStellar: 1_000 });
  });

  it("la mandó otro y Circle no dice cuál fue: no se da por llegado sin verlo, y al decirlo se cierra", async () => {
    const w = conDinero(60);
    const m = await w.correr({ hasta: en("comprobado") });
    w.llegaPorOtro();
    w.mentira = (que, v) => (que === "circle.comprobante" ? { ...(v as object), llegada: null } : v);
    await w.correr({ maquina: m });
    expect(ultimo(w)).toMatchObject({ estado: "a-mano", motivo: "llegada-sin-leer", vivo: true });
    w.mentira = null;
    expect(m.retomar()).toBe("sigue");
    await w.correr({ maquina: m });
    expect(ultimo(w)).toMatchObject({ estado: "llegado", deOtro: true, llegada: "cc".repeat(32) });
    unaVez(w, 60);
  });

  it("la mandó otro y entregó otro monto: queda para una persona", async () => {
    const w = conDinero(60);
    const m = await w.correr({ hasta: en("comprobado") });
    w.llegaPorOtro();
    w.mentira = (que, v) => (que === "stellar.ver" && (v as { como: string }).como === "entro" ? { ...(v as object), monto: DOLARES(59) * 10n } : v);
    await w.correr({ maquina: m });
    expect(ultimo(w)).toMatchObject({ estado: "a-mano", motivo: "llegada-distinta", vivo: true });
  });

  it("entró la nuestra cuando ya se la daba por vencida, y Circle no dice cuál fue: se cierra con su número", async () => {
    const w = conDinero(60);
    w.stellarAtascada = true;
    const m = await w.correr({ hasta: () => ultimo(w)?.llegadas.length === 2 });
    const [primera] = ultimo(w).llegadas;
    // Entra la primera. La segunda ya no puede, y lo único que la muestra es la red.
    w.entregas.push({ numero: primera?.numero as string, a: COBROS, monto: DOLARES(60) * 10n, deOtro: false });
    w.mentira = (que, v) => (que === "stellar.usado" ? true : que === "circle.comprobante" ? { ...(v as object), llegada: null } : v);
    w.avanzar(200_000);
    await w.correr({ maquina: m });
    expect(ultimo(w)).toMatchObject({ estado: "llegado", deOtro: false, llegada: primera?.numero });
  });

  it("un servidor solo que dice cualquier cosa de la llegada no la deja a mano ni la da por hecha", async () => {
    for (const raro of [{ como: "entro", monto: null, costo: 1 }, { como: "entro", monto: 1n, costo: 1 }, { como: "fallo", costo: 1 }, { como: "no-esta", hora: 1 }]) {
      const w = conDinero(60);
      w.stellarAtascada = true;
      w.mentira = (que, v) => (que === "stellar.ver" ? [raro, v] : v);
      const m = await w.correr({ hasta: () => w.ahora - (ultimo(w)?.creado ?? w.ahora) > 2 * DUDA_MS });
      expect(ultimo(w).estado, JSON.stringify(raro.como)).not.toBe("a-mano");
      expect(w.entregas).toEqual([]);
      w.stellarAtascada = false;
      await w.correr({ maquina: m });
      unaVez(w, 60);
      expect(ultimo(w)).toMatchObject({ estado: "llegado", deOtro: false });
    }
  });

  it("entró la nuestra, un servidor solo muestra otro monto y los demás no la ven todavía: se espera, no queda a mano", async () => {
    const w = conDinero(60);
    const m = await w.correr({ hasta: en("llegando") });
    w.mentira = (que, v) => (que === "stellar.ver" && w.entregas.length ? [{ como: "entro", monto: 1n, costo: 1 }, { como: "no-esta", hora: Math.floor(w.ahora / 1000) }] : v);
    await w.correr({ maquina: m, tope: 6 });
    expect(w.entregas.length).toBe(1);
    expect(ultimo(w).estado).toBe("llegando");
    w.mentira = null;
    await w.correr({ maquina: m });
    unaVez(w, 60);
    expect(ultimo(w)).toMatchObject({ estado: "llegado", deOtro: false });
  });

  it("si se dice usado y el transmisor lo niega, no se da por llegada", async () => {
    const w = conDinero(60);
    const m = await w.correr({ hasta: en("comprobado") });
    w.mentira = (que, v) => (que === "stellar.simular" ? { como: "usado" } : v);
    // Más que de sobra para que se sostenga la duda de una llegada que no se ve.
    await w.correr({ maquina: m, tope: 40 });
    expect(ultimo(w)).toMatchObject({ estado: "comprobado", duda: null });
    expect(w.entregas).toEqual([]);
    w.mentira = null;
    await w.correr({ maquina: m });
    unaVez(w, 60);
  });

  it("vence sin entrar: se arma otra y se entrega una vez", async () => {
    const w = conDinero(60);
    w.stellarAtascada = true;
    const m = await w.correr({ hasta: () => ultimo(w)?.llegadas.length === 3 });
    expect(palabras(w)).toContain("llegada-vencida");
    w.stellarAtascada = false;
    await w.correr({ maquina: m });
    unaVez(w, 60);
  });

  it("si el servidor que simula hace fallar las llegadas, la que sigue le pregunta a otro y llega", async () => {
    const w = conDinero(60);
    const turnos: Array<number | undefined> = [];
    const puertos = w.puertos.bind(w);
    w.puertos = () => {
      const p = puertos();
      return { ...p, stellar: { ...p.stellar, simular: (s, turno) => (turnos.push(turno), p.stellar.simular(s, turno)), pagadora: (turno) => (turnos.push(turno), p.stellar.pagadora(turno)) } };
    };
    w.stellarAtascada = true;
    await w.correr({ hasta: () => ultimo(w)?.llegadas.length === 3 });
    expect(turnos.slice(-6)).toEqual([0, 0, 1, 1, 2, 2]);
  });

  it("si un servidor dice que ya se usó y no es cierto, la vuelta que sigue le pregunta a otro y llega", async () => {
    const w = conDinero(60);
    const puertos = w.puertos.bind(w);
    w.puertos = () => {
      const p = puertos();
      return { ...p, stellar: { ...p.stellar, simular: async (s, turno = 0) => (turno % 2 === 0 ? { como: "usado" } : p.stellar.simular(s, turno)) } };
    };
    await w.correr({ tope: 60 });
    unaVez(w, 60);
    expect(motivos(w)).toEqual([]);
  });

  it("si un servidor las da por fallidas y el otro no las tiene nunca, tampoco gasta sin fin", async () => {
    const w = conDinero(60);
    w.stellarAtascada = true;
    const entran = { ya: false };
    w.mentira = (que, v) => (que === "stellar.ver" && !entran.ya ? [{ como: "fallo", costo: 250_000 }, v] : v);
    const m = await w.correr({ tope: 3_000 });
    expect(ultimo(w)).toMatchObject({ estado: "a-mano", motivo: "llegada-falla", antes: "comprobado", costoStellar: LLEGADAS_DUDOSAS * 250_000 });
    expect(ultimo(w).llegadas.length).toBe(LLEGADAS_DUDOSAS);
    // Al reintentar empieza a contar de nuevo.
    expect(m.retomar()).toBe("sigue");
    await w.correr({ maquina: m, hasta: () => ultimo(w).llegadas.length === LLEGADAS_DUDOSAS + 2 });
    expect(ultimo(w).estado).toBe("llegando");
    entran.ya = true;
    w.stellarAtascada = false;
    await w.correr({ maquina: m });
    unaVez(w, 60);
  });

  /** Un servidor que contesta siempre que no la tiene, con una hora vieja, al lado del que dice la verdad. */
  const conUnoViejo = (w: MundoFalso) => (w.mentira = (que, v) => (que === "stellar.ver" && (v as { como: string }).como !== "entro" ? [v, { como: "no-esta", hora: Math.floor(w.ahora / 1_000) - 400 * 86_400 }] : v));

  it("falló y un servidor solo contesta siempre una hora vieja: pasada su hora no se manda más, se arma otra y llega", async () => {
    const w = conDinero(60);
    w.fallanAlEntrar = 1;
    conUnoViejo(w);
    await w.correr({ tope: 120 });
    unaVez(w, 60);
    expect(ultimo(w)).toMatchObject({ estado: "llegado" });
    expect(ultimo(w).llegadas.length).toBe(2);
  });

  it("la entregó otro, la nuestra falló y un servidor solo contesta siempre una hora vieja: se cierra igual, y antes de esa hora se sigue mandando la misma", async () => {
    const w = conDinero(60);
    w.stellarAtascada = true;
    conUnoViejo(w);
    const m = await w.correr({ hasta: en("llegando") });
    const vence = ultimo(w).llegadas[0]?.vence as number;
    w.llegaPorOtro();
    w.stellarAtascada = false;
    await w.correr({ maquina: m, hasta: () => w.ahora / 1_000 > vence + PASADA_S - 20 });
    expect(ultimo(w)).toMatchObject({ estado: "llegando", llegadas: [{ vence }] });
    await w.correr({ maquina: m, tope: 30 });
    expect(ultimo(w)).toMatchObject({ estado: "llegado", deOtro: true });
    expect(w.entregas.length).toBe(1);
  });

  it("si fallan varias en Stellar deja de gastar y queda para una persona, que al reintentar le da otras tantas", async () => {
    const w = conDinero(60);
    const entran = { ya: false };
    w.mentira = (que, v) => (que === "stellar.ver" && !entran.ya ? { como: "fallo", costo: 4_000_000 } : que === "stellar.usado" && !entran.ya ? false : v);
    w.stellarAtascada = true;
    const m = await w.correr({ tope: 2_000 });
    expect(ultimo(w)).toMatchObject({ estado: "a-mano", motivo: "llegada-falla", antes: "comprobado", fallidas: 0, costoStellar: LLEGADAS_FALLIDAS * 4_000_000 });
    expect(ultimo(w).llegadas.length).toBe(LLEGADAS_FALLIDAS);
    expect(motivos(w)).toContain("llegada-falla");
    expect(await m.cerrarAMano()).toBe("ya-salio");
    w.avanzar(24 * HORA_MS);
    await w.correr({ maquina: m });
    expect(ultimo(w).llegadas.length).toBe(LLEGADAS_FALLIDAS);
    entran.ya = true;
    w.filaStellar.clear();
    w.stellarAtascada = false;
    expect(m.retomar()).toBe("sigue");
    await w.correr({ maquina: m });
    unaVez(w, 60);
  });

  it("una llegada que Stellar ya no guarda no se da por buena sin verla: queda a mano, y como el comprobante se usó se puede cerrar", async () => {
    const w = conDinero(60);
    const m = await w.correr({ hasta: () => w.mandadasAStellar.size > 0 });
    w.modo = { empieza: false, sigue: false, ensayo: false };
    w.avanzar(1);
    expect(w.entregas.length).toBe(1);
    w.avanzar(8 * 24 * HORA_MS);
    w.modo = TODO;
    await w.correr({ maquina: m });
    expect(ultimo(w)).toMatchObject({ estado: "a-mano", motivo: "llegada-sin-leer" });
    // Reintentar no alcanza nunca. Cerrar sí, y el puente sigue con lo que venga.
    expect(m.retomar()).toBe("sigue");
    await w.correr({ maquina: m });
    expect(ultimo(w)).toMatchObject({ estado: "a-mano", motivo: "llegada-sin-leer" });
    expect(await m.cerrarAMano()).toBe("cerrado");
    w.saldo += DOLARES(70);
    await w.correr({ maquina: m });
    expect(w.entregas.map((e) => e.monto / 10n)).toEqual([DOLARES(60), DOLARES(70)]);
  });

  it("el destino pierde la línea con el pase en camino: reintenta, avisa en el acto y al volver llega", async () => {
    const w = conDinero(60);
    const m = await w.correr({ hasta: en("quemado") });
    w.estadoDelDestino = "sin-linea";
    await w.correr({ maquina: m, tope: 12 });
    expect(ultimo(w).estado).toBe("comprobado");
    expect(motivos(w)).toContain("destino-sin-linea");
    w.avanzar(40 * 24 * HORA_MS);
    w.estadoDelDestino = "lista";
    await w.correr({ maquina: m });
    unaVez(w, 60);
  });

  it("la pagadora se queda sin comisión en el camino: espera y avisa, y el dinero no corre peligro", async () => {
    const w = conDinero(60);
    const m = await w.correr({ hasta: en("quemado") });
    w.libre = 0n;
    await w.correr({ maquina: m, tope: 12 });
    expect(motivos(w)).toContain("sin-comision-stellar");
    w.libre = 10_000_000n;
    await w.correr({ maquina: m });
    unaVez(w, 60);
  });

  it("Circle se pausa con el pase en camino: espera, dice por qué y termina cuando se levanta", async () => {
    const w = conDinero(60);
    const m = await w.correr({ hasta: en("comprobado") });
    w.enPausa = true;
    await w.correr({ maquina: m, tope: 6 });
    expect(ultimo(w).estado).toBe("comprobado");
    expect(w.libro.freno()?.motivo).toBe("circle-en-pausa");
    w.enPausa = false;
    await w.correr({ maquina: m });
    unaVez(w, 60);
  });

  it("si el comprobante guardado no le sirve a Stellar, se le pide otra vez a Circle", async () => {
    const w = conDinero(60);
    w.comprobanteQueDa = `0x${"cd".repeat(130)}`;
    const m = await w.correr({ hasta: () => w.libro.freno()?.motivo === "llegada-no-pasa" });
    expect(w.mandadasAStellar.size).toBe(0);
    w.comprobanteQueDa = w.comprobanteBueno;
    await w.correr({ maquina: m });
    unaVez(w, 60);
  });

  it("si el otro comprobante es de un mensaje que dice otra cosa, se queda con el que tenía", async () => {
    const w = conDinero(60);
    const m = await w.correr({ hasta: en("comprobado") });
    const { mensaje, comprobante } = ultimo(w);
    w.cambiarMensaje = (d) => void (d.monto += 1n);
    w.comprobanteQueDa = `0x${"cd".repeat(130)}`;
    w.mentira = (que, v) => (que === "stellar.simular" ? { como: "no-pasa" } : v);
    await w.correr({ maquina: m, tope: 5 });
    expect(ultimo(w)).toMatchObject({ estado: "comprobado", mensaje, comprobante });
    w.cambiarMensaje = w.mentira = null;
    await w.correr({ maquina: m });
    unaVez(w, 60);
  });

  it("una llegada carísima no se firma", async () => {
    const w = conDinero(60);
    w.minimo = 6_000_000;
    const m = await w.correr({ hasta: () => w.libro.freno()?.motivo === "llegada-cara" });
    expect(w.mandadasAStellar.size).toBe(0);
    w.minimo = 90_000;
    await w.correr({ maquina: m });
    unaVez(w, 60);
  });

  it("si llegó otro monto, o no se puede leer, queda para una persona", async () => {
    for (const [monto, motivo] of [[1n, "llegada-distinta"], [null, "llegada-sin-leer"]] as const) {
      const w = conDinero(60);
      w.mentira = (que, v) => (que === "stellar.ver" && (v as { como: string }).como === "entro" ? { como: "entro", monto, costo: 1 } : v);
      await w.correr();
      expect(ultimo(w)).toMatchObject({ estado: "a-mano", motivo });
    }
  });
});

describe("un servidor que miente o se quedó atrás no decide", () => {
  /** Un pase que la red deshace, con el dinero de vuelta para el siguiente. */
  async function deshacer(w: MundoFalso): Promise<void> {
    w.atascada = true;
    const m = await w.correr({ hasta: en("mandado") });
    w.saldo = 0n;
    w.atascada = false;
    await w.correr({ maquina: m, tope: 40, hasta: () => w.cadena.length > 0 });
    w.saldo = DOLARES(60) + w.red.resto;
    await w.correr({ maquina: m, tope: 40, hasta: () => ultimo(w).estado === "fallado" });
    expect(ultimo(w).estado).toBe("fallado");
    w.avanzar(10 * 60_000);
    await w.correr({ maquina: m });
    unaVez(w, 60);
  }

  it("por sus tres servidores, un pase de punta a punta", async () => {
    const w = conDinero(60);
    w.permitido = 0n;
    w.usarServidores();
    await w.correr();
    unaVez(w, 60);
    expect(motivos(w)).toEqual([]);
  });

  it("uno con su último bloque terminado clavado hace 50 minutos: lo deshecho se cierra igual y sale el siguiente", async () => {
    const w = conDinero(60);
    const clavado = { number: "0x1", timestamp: `0x${Math.floor((w.ahora - 50 * 60_000) / 1000).toString(16)}` };
    w.usarServidores((i, metodo, verdad, p) => (i === 2 && metodo === "eth_getBlockByNumber" && p[0] === "finalized" ? clavado : verdad));
    await deshacer(w);
  });

  it("uno que dice un bloque terminado viejo con la hora de ahora no traba lo deshecho ni el permiso", async () => {
    const w = conDinero(60);
    const miente = (i: number, metodo: string, verdad: unknown, p: unknown[]) => (i === 2 && metodo === "eth_getBlockByNumber" && p[0] === "finalized" ? { ...(verdad as object), number: "0x1" } : verdad);
    w.usarServidores(miente);
    await deshacer(w);
    const x = conDinero(60);
    x.permitido = 0n;
    x.usarServidores(miente);
    await x.correr({ tope: 60 });
    unaVez(x, 60);
  });

  it("uno que infla el bloque del recibo no traba el permiso", async () => {
    const w = conDinero(60);
    w.permitido = 0n;
    w.usarServidores((i, metodo, verdad) => (i === 1 && metodo === "eth_getTransactionReceipt" && verdad ? { ...(verdad as object), blockNumber: "0xffffffffff" } : verdad));
    await w.correr({ tope: 60 });
    unaVez(w, 60);
  });

  it("si el bloque que no se deshace no llega nunca queda dicho qué lo traba, avisa si dura, y al llegar sigue", async () => {
    const w = conDinero(60);
    w.permitido = 0n;
    w.mentira = (que, v) => (que === "origen.bloqueFinal" ? 1 : v);
    const m = await w.correr({ hasta: () => w.cadena.length > 0 });
    await w.correr({ maquina: m, tope: 3 });
    // Unos segundos son lo normal.
    expect(w.libro.freno()).toBeNull();
    w.avanzar(SIN_FIRMEZA_MS);
    await w.correr({ maquina: m, tope: 2 });
    expect([ultimo(w).estado, w.libro.freno()?.motivo]).toEqual(["mandado", "red-atrasada"]);
    w.avanzar(AVISO_MS);
    await w.correr({ maquina: m, tope: 2 });
    expect(motivos(w)).toContain("red-atrasada");
    w.mentira = null;
    await w.correr({ maquina: m });
    unaVez(w, 60);
    expect(motivos(w)).toEqual([]);
  });

  it("uno clavado entero, de cuando la cuenta estaba vacía: no esconde el dinero que llegó", async () => {
    const w = conDinero(60);
    const hora = `0x${Math.floor((w.ahora - 50 * 60_000) / 1000).toString(16)}`;
    w.usarServidores((i, metodo, verdad) => (i !== 2 || metodo === "eth_chainId" ? verdad : metodo === "eth_getBlockByNumber" ? { number: "0x1", timestamp: hora, baseFeePerGas: "0x1" } : metodo === "eth_getTransactionReceipt" ? null : "0x0"));
    await w.correr();
    unaVez(w, 60);
  });

  it("uno solo que dice que falló, y los otros no la tienen: no se le cree, se manda y no sale otro pase", async () => {
    const w = conDinero(60);
    w.usarServidores((i, metodo, verdad, p) => (i === 1 && metodo === "eth_getTransactionReceipt" && verdad === null ? { status: "0x0", transactionHash: p[0], blockNumber: "0x1", gasUsed: "0x1", effectiveGasPrice: "0x1", logs: [] } : verdad));
    w.atascada = true;
    const m = await w.correr({ tope: 30 });
    expect(ultimo(w)).toMatchObject({ estado: "mandado", duda: null });
    w.atascada = false;
    await w.correr({ maquina: m });
    unaVez(w, 60);
    expect(w.libro.ultimos(5).length).toBe(1);
  });

  it("uno solo que inventa la quema, y los otros no la tienen: no se le cree y se manda de verdad", async () => {
    const igual = conDinero(60);
    await igual.correr();
    const inventados = igual.quemas[0]?.registros;
    const w = conDinero(60);
    w.usarServidores((i, metodo, verdad, p) => (i === 1 && metodo === "eth_getTransactionReceipt" && verdad === null ? { status: "0x1", transactionHash: p[0], blockNumber: "0x1", gasUsed: "0x1", effectiveGasPrice: "0x1", logs: inventados } : verdad));
    w.atascada = true;
    const m = await w.correr({ tope: 30 });
    expect(ultimo(w).estado).toBe("mandado");
    w.atascada = false;
    await w.correr({ maquina: m });
    unaVez(w, 60);
  });

  it("la red se reordena y uno sigue mostrando la quema: al rato no se le cree y se manda la misma otra vez", async () => {
    const w = conDinero(60);
    let viejo: unknown = null;
    w.usarServidores((i, metodo, verdad) => {
      if (i !== 1 || metodo !== "eth_getTransactionReceipt") return verdad;
      viejo = verdad ?? viejo;
      return viejo;
    });
    w.demoraDeCircle = 3;
    const m = await w.correr({ hasta: en("quemado") });
    await m.paso();
    w.reordenar(false);
    await w.correr({ maquina: m });
    unaVez(w, 60);
    expect(palabras(w)).toContain("reordenada");
    expect(w.mandadas.size).toBe(1);
  });
});

describe("de Polygon a la red principal, con sus números y sus cuatro servidores", () => {
  function principal(dolares: number, cambios = {}): MundoFalso {
    const w = new MundoFalso(cambios, "polygon");
    w.saldo = DOLARES(dolares);
    w.entera = true;
    return w;
  }

  it("un pase de punta a punta, con su permiso: pasa todo el saldo y llega a la cuenta de cobros", async () => {
    const w = principal(60);
    w.permitido = 0n;
    w.usarServidores();
    await w.correr();
    expect(w.puente.origen.red.nombre).toBe("Polygon");
    expect(w.entregas.map(({ a, monto }) => ({ a, monto }))).toEqual([{ a: w.llegada.destinoFijo, monto: DOLARES(60) * 10n }]);
    expect([w.quemas.length, w.saldo]).toEqual([1, 0n]);
    expect(w.libro.ultimos(5).map((m) => [m.que, m.estado, m.costoOrigen])).toEqual([["pase", "llegado", w.gas * w.base], ["permiso", "permitido", w.gasDelPermiso * w.base]]);
    expect(motivos(w)).toEqual([]);
    expect(palabras(w)).not.toContain("saldo-mas-bajo");
  });

  it("la comisión sale de la moneda de la red y no de los dólares: justo alcanza, y con un pelo menos no sale nada", async () => {
    const tope = (w: MundoFalso) => (w.base * 5n) / 4n + w.propina;
    const justo = principal(300);
    justo.fondos = ((justo.gas * 6n) / 5n) * tope(justo);
    await justo.correr();
    expect(justo.entregas.length).toBe(1);
    const falta = principal(300);
    falta.fondos = ((falta.gas * 6n) / 5n) * tope(falta) - 1n;
    await falta.correr();
    expect([falta.mandadas.size, falta.libro.freno()?.motivo]).toEqual([0, "sin-comision-origen"]);
    expect(motivos(falta)).toEqual(["sin-comision-origen"]);
  });

  it("uno solo que infla la base no suena a que se llevaron la comisión: el pase sale y la foto cuenta bien", async () => {
    const w = principal(60);
    w.entera = true;
    // Alcanza con la base de verdad, 250 gwei, y no con la inflada.
    w.fondos = 17n * 10n ** 16n;
    w.usarServidores((i, metodo, verdad) => (i === 1 && metodo === "eth_getBlockByNumber" ? { ...(verdad as object), baseFeePerGas: `0x${(750n * 10n ** 9n).toString(16)}` } : verdad));
    await w.correr();
    expect([w.quemas.length, w.entregas.length]).toEqual([1, 1]);
    expect(palabras(w)).not.toContain("sin-comision-origen");
    expect(w.libro.foto()?.pasesOrigen).toBeGreaterThan(0);
  });

  it("la foto cuenta los pases con toda la moneda que hay", async () => {
    const w = principal(0);
    w.fondos = 35n * 10n ** 18n;
    await w.correr();
    expect(w.libro.foto()?.pasesOrigen).toBeGreaterThan(600);
  });

  /** Los servidores de `cuales` dicen que la red deshizo lo que nadie vio entrar. Los de `callados` no contestan. */
  async function diceDeshecho(cuales: number[], callados: number[]): Promise<void> {
    const w = principal(60);
    w.atascada = true;
    w.usarServidores();
    await w.correr({ hasta: en("mandado") });
    w.usarServidores((i, metodo, verdad, p) => {
      if (callados.includes(i)) throw new TypeError("fetch failed");
      return cuales.includes(i) && metodo === "eth_getTransactionReceipt" && verdad === null ? { status: "0x0", transactionHash: p[0], blockNumber: "0x1", gasUsed: "0x1", effectiveGasPrice: "0x1", logs: [] } : verdad;
    });
    await w.correr({ maquina: w.prender(), tope: 30 });
    expect(ultimo(w)).toMatchObject({ estado: "mandado", vivo: true });
    expect(w.libro.salidoEnElDia(w.ahora)).toBe(DOLARES(60));
    w.usarServidores();
    w.atascada = false;
    await w.correr({ maquina: w.prender() });
    expect([w.quemas.length, w.entregas.length, w.libro.ultimos(5).length]).toEqual([1, 1, 1]);
  }

  it("con tres servidores callados, el que queda no alcanza para dar un pase por deshecho", async () => {
    await diceDeshecho([0], [1, 2, 3]);
  });

  it("que dos de los cuatro lo den por deshecho tampoco alcanza: es la mitad justa", async () => {
    await diceDeshecho([0, 1], []);
  });

  it("con uno solo contestando tampoco se da por dado un permiso ni se cierra a mano un pase", async () => {
    const w = principal(60);
    w.permitido = 0n;
    await w.correr({ hasta: (p) => p.estado === "mandado" });
    w.servidores.origen = 1;
    await w.correr({ tope: 20 });
    expect(ultimo(w)).toMatchObject({ que: "permiso", estado: "mandado" });
    expect(w.libro.freno()?.motivo).toBe("pocos-servidores");
    w.servidores.origen = 3;
    await w.correr();
    expect([w.quemas.length, w.entregas.length]).toEqual([1, 1]);

    const x = principal(60);
    x.atascada = true;
    await x.correr({ hasta: (p) => p.estado === "mandado" });
    x.libro.cambiar(ultimo(x), { estado: "a-mano", motivo: "nonce-con-hueco", antes: "mandado" }, x.ahora);
    x.mentira = (que, v) => (que === "origen.recibos" ? [{ bueno: false, bloque: 1, costo: 1n, registros: [] }] : v);
    expect(await x.prender().cerrarAMano()).toBe("puede-entrar");
  });

  it("con un servidor clavado y otro que miente en todo, llega una sola vez", async () => {
    const w = principal(60);
    const viejo = `0x${Math.floor((w.ahora - 50 * 60_000) / 1000).toString(16)}`;
    w.usarServidores((i, metodo, verdad) => {
      if (i === 3 && metodo === "eth_getBlockByNumber") return { number: "0x1", timestamp: viejo, baseFeePerGas: "0x1" };
      if (i === 2 && (metodo === "eth_estimateGas" || metodo === "eth_blockNumber")) return "0x1";
      if (i === 2 && metodo === "eth_getTransactionReceipt") return null;
      return verdad;
    });
    await w.correr();
    expect([w.quemas.length, w.entregas.length]).toEqual([1, 1]);
  });
});

describe("donde la comisión sale de los mismos dólares", () => {
  it("lo que tiene que quedar descuenta la comisión: ni el permiso, ni el pase ni uno deshecho parecen una salida", async () => {
    const w = conDinero(60);
    w.entera = true;
    w.gasEnDolares = true;
    w.base = 20_000_000_007n;
    w.permitido = 0n;
    w.deshace = 1;
    const m = await w.correr();
    for (let i = 0; i < 30; i++) {
      w.avanzar(60_000);
      await w.correr({ maquina: m });
    }
    expect(w.libro.ultimos(9).map((x) => `${x.que} ${x.estado}`)).toEqual(["pase llegado", "pase fallado", "permiso permitido"]);
    expect(w.saldo).toBeLessThan(w.red.resto);
    expect(palabras(w).filter((p) => p === "saldo-mas-bajo" || p === "salida-de-afuera")).toEqual([]);
  });
});

describe("un servidor solo que dice que no hay dinero", () => {
  const vacia = (i: number, metodo: string, verdad: unknown, p: unknown[]) => (i === 1 && metodo === "eth_call" && (p[0] as { data: string }).data.startsWith("0x70a08231") ? "0x0" : verdad);

  it("no sale nada, pero queda dicho, avisa si dura y el estado muestra lo que ven los demás", async () => {
    const w = conDinero(60);
    w.entera = true;
    w.usarServidores(vacia);
    const m = await w.correr();
    expect(w.mandadas.size).toBe(0);
    expect(w.libro.freno()?.motivo).toBe("red-atrasada");
    expect(w.libro.foto()?.saldo).toBe(DOLARES(60) + w.red.resto);
    for (let i = 0; i < 7; i++) {
      w.avanzar(10 * 60_000);
      await m.vuelta();
    }
    expect(motivos(w)).toEqual(["red-atrasada"]);
    w.usarServidores();
    await w.correr();
    unaVez(w, 60);
  });

  it("no borra las horas que lleva esperando lo que no llega a la junta", async () => {
    const w = conDinero(12);
    w.usarServidores(vacia);
    await w.correr();
    w.avanzar(24 * HORA_MS);
    w.usarServidores();
    await w.correr();
    unaVez(w, 12);
  });
});

describe("si sale dinero que no sacó el puente", () => {
  const FUERA = "salida-de-afuera";
  const SUBE = "saldo-mas-bajo";

  it("un movimiento de cero, que puede mandar cualquiera sin la llave, no avisa ni se anota", async () => {
    const { w, m } = await mirada();
    w.robar(0n);
    w.avanzar(60_000);
    await m.vuelta();
    expect(motivos(w)).toEqual([]);
    expect(w.libro.salida()).toBeNull();
    expect(palabras(w)).not.toContain(FUERA);
  });

  it("un servidor con el último bloque clavado no apaga la vigilancia: el robo se ve igual", async () => {
    const { w } = await mirada();
    w.usarServidores((i, metodo, verdad) => (i === 1 && metodo === "eth_blockNumber" ? "0x1" : verdad));
    const m = w.prender();
    w.avanzar(60_000);
    await m.vuelta();
    expect(w.libro.mirado()?.bloque).toBe(w.altura);
    w.saldo += DOLARES(4);
    const numero = w.robar(DOLARES(4));
    w.avanzar(60_000);
    await m.vuelta();
    expect(w.libro.salida()).toMatchObject({ numero });
  });

  it("si todos contestan y ninguno avanza, a las dos horas dice que no puede mirar", async () => {
    const { w } = await mirada();
    const clavado = `0x${w.altura.toString(16)}`;
    w.usarServidores((_, metodo, verdad) => (metodo === "eth_blockNumber" ? clavado : verdad));
    const m = w.prender();
    for (let ms = 0; ms < SIN_MIRAR_MS + 20 * 60_000; ms += 10 * 60_000) {
      w.avanzar(10 * 60_000);
      await m.vuelta();
    }
    expect(motivos(w)).toEqual(["salidas-sin-mirar"]);
  });
  /** Una cuenta con doce dólares esperando, ya mirada una vez por el servicio. */
  async function mirada(cambios = {}): Promise<{ w: MundoFalso; m: Awaited<ReturnType<MundoFalso["correr"]>> }> {
    const w = conDinero(12, cambios);
    w.entera = true;
    w.nonceUsado = 3;
    const m = await w.correr();
    expect(motivos(w)).toEqual([]);
    // Lo del bloque donde empezó a mirar es de antes del puente.
    w.avanzar(1);
    return { w, m };
  }

  it("lo que entra y sale entero entre dos vueltas se ve igual, las treinta veces, y cada una avisa de nuevo si ya se dio por vista", async () => {
    const { w, m } = await mirada();
    for (let i = 1; i <= 30; i++) {
      w.avanzar(5 * 60_000);
      w.saldo += DOLARES(6);
      const numero = w.robar(DOLARES(6));
      w.avanzar(5 * 60_000);
      await m.vuelta();
      expect(w.libro.salida(), String(i)).toMatchObject({ cuantas: 1, numero });
      expect(motivos(w)).toEqual([FUERA]);
      expect(m.darPorVista()).toBe(true);
      expect(motivos(w)).toEqual([]);
    }
    w.avanzar(10 * 60_000);
    await m.vuelta();
    expect(motivos(w)).toEqual([]);
  });

  it.each([
    ["con una transacción de la cuenta", { gastaLugar: true }],
    ["con una autorización que mandó otro, sin gastar ningún lugar", {}],
    ["con una quema hacia otra cuenta de Stellar", { gastaLugar: true, a: ORIGENES["arc-de-prueba"].acunador }],
  ])("%s: avisa en la vuelta que sigue, con el número, y no frena los pases", async (_, como) => {
    const { w, m } = await mirada();
    const numero = w.robar(DOLARES(9), como);
    w.avanzar(60_000);
    await m.vuelta();
    expect(m.avisos()).toMatchObject([{ motivo: FUERA, salida: { cuantas: 1, numero } }]);
    w.saldo = DOLARES(60) + w.red.resto;
    w.avanzar(60_000);
    await w.correr({ maquina: m });
    unaVez(w, 60);
    expect(motivos(w)).toEqual([FUERA]);
    expect(m.darPorVista()).toBe(true);
    expect(m.darPorVista()).toBe(false);
    w.avanzar(20 * 60_000);
    await w.correr({ maquina: m });
    expect(motivos(w)).toEqual([]);
  });

  it("dos salidas juntas son dos, y el aviso lleva el número de la última", async () => {
    const { w, m } = await mirada();
    w.robar(DOLARES(1));
    w.avanzar(1);
    const numero = w.robar(DOLARES(1));
    w.avanzar(60_000);
    await m.vuelta();
    expect(w.libro.salida()).toMatchObject({ cuantas: 2, numero });
  });

  it("con un pase nuestro en camino avisa igual, y el pase termina", async () => {
    const w = conDinero(700, { PUENTE_TOPE: "100", PUENTE_TOPE_DIA: "100" });
    w.entera = true;
    w.demoraDeCircle = 200;
    const m = await w.correr({ hasta: en("quemado") });
    w.avanzar(60_000);
    w.robar(DOLARES(50));
    await w.correr({ maquina: m, hasta: () => motivos(w).includes(FUERA) });
    expect(ultimo(w).estado).toBe("quemado");
    w.demoraDeCircle = 1;
    await w.correr({ maquina: m });
    expect(w.entregas.length).toBe(1);
    w.avanzar(HORA_MS);
    await w.correr({ maquina: m });
    // Una sola vez: la baja del saldo ya está explicada.
    expect(palabras(w).filter((p) => p === FUERA || p === SUBE)).toEqual([FUERA]);
  });

  it("si se llevan la moneda de la comisión no hay aviso del dólar, pero el lugar de la cuenta lo delata", async () => {
    const { w, m } = await mirada();
    w.usarPorAfuera();
    w.avanzar(60_000);
    await m.vuelta();
    expect(m.avisos()).toMatchObject([{ motivo: FUERA, salida: { numero: null } }]);
  });

  it("los pases propios, un reemplazo, los permisos y los ingresos no avisan, y lo de antes de la primera mirada tampoco", async () => {
    const w = conDinero(700);
    w.entera = true;
    w.robar(DOLARES(1));
    w.avanzar(1);
    w.permitido = 0n;
    w.nonceUsado = 3;
    w.topeMinimo = 28_000_000_000n;
    const m = await w.correr();
    w.saldo += DOLARES(5);
    w.avanzar(24 * HORA_MS);
    await w.correr({ maquina: m });
    expect(w.entregas.length).toBe(3);
    expect(palabras(w)).toContain("reemplazo");
    expect(palabras(w)).not.toContain(FUERA);
    expect(palabras(w)).not.toContain(SUBE);
  });

  it("un servidor tres minutos atrás en dos miradas seguidas no avisa nada", async () => {
    const { w, m: antes } = await mirada();
    let atras = false;
    w.usarServidores((i, metodo, verdad, p) => (atras && i === 1 && metodo === "eth_call" && (p[0] as { data: string }).data.startsWith("0x70a08231") ? "0x0" : verdad));
    await w.correr({ maquina: antes });
    const m = w.prender();
    atras = true;
    for (let i = 0; i < 2; i++) {
      w.avanzar(10 * 60_000);
      await m.vuelta();
      expect(motivos(w)).toEqual([]);
    }
  });

  it("si la mayoría ve menos dinero y nadie dice por qué: espera un minuto, lo dice, y a los doce lo da por una salida", async () => {
    const { w, m } = await mirada();
    w.saldo -= DOLARES(2);
    w.avanzar(60_000);
    expect(await m.vuelta()).toMatchObject({ estado: "quieto", enMs: 60_000, dice: SUBE });
    expect(motivos(w)).toEqual([]);
    w.avanzar(60_000);
    await m.vuelta();
    expect(motivos(w)).toEqual([SUBE]);
    expect(w.libro.salida()).toBeNull();
    w.avanzar(11 * 60_000);
    await m.vuelta();
    expect(motivos(w)).toEqual([FUERA]);
  });

  it("si el saldo vuelve a lo anotado era un servidor atrasado, y no queda nada", async () => {
    const { w, m } = await mirada();
    w.saldo -= DOLARES(2);
    for (const _ of [1, 2]) {
      w.avanzar(60_000);
      await m.vuelta();
    }
    w.saldo += DOLARES(2);
    w.avanzar(60_000);
    await m.vuelta();
    w.avanzar(20 * 60_000);
    await m.vuelta();
    expect(motivos(w)).toEqual([]);
    expect(palabras(w)).not.toContain(FUERA);
  });

  it("si nadie contesta las salidas por una hora y en el medio hay un robo, avisa cuando vuelven", async () => {
    const { w, m } = await mirada();
    w.falla = (que) => {
      if (que === "origen.salidas") sinRed();
    };
    w.saldo += DOLARES(6);
    w.avanzar(1);
    const numero = w.robar(DOLARES(6));
    for (let i = 0; i < 6; i++) {
      w.avanzar(10 * 60_000);
      await m.vuelta();
    }
    expect(motivos(w)).toEqual([]);
    // Si sigue, se dice: mientras tanto un robo no se vería. Lo demás sigue andando.
    w.avanzar(HORA_MS);
    await m.vuelta();
    expect(motivos(w)).toEqual(["salidas-sin-mirar"]);
    w.falla = null;
    w.avanzar(60_000);
    await m.vuelta();
    expect(w.libro.salida()).toMatchObject({ numero });
    expect(motivos(w)).toEqual([FUERA]);
  });

  it("cerrar a mano uno que sí había entrado no se confunde con una salida de afuera", async () => {
    const w = conDinero(60);
    w.entera = true;
    w.mentira = (que, v) => (que === "origen.recibos" ? (v as Array<{ registros: unknown[] } | null>).map((r) => r && { ...r, registros: [] }) : v);
    const m = await w.correr();
    expect(ultimo(w)).toMatchObject({ estado: "a-mano", motivo: "quema-distinta" });
    w.mentira = null;
    w.demoraDeCircle = 0;
    w.llegaPorOtro();
    expect(await m.cerrarAMano()).toBe("cerrado");
    for (let i = 0; i < 3; i++) {
      w.avanzar(10 * 60_000);
      await m.vuelta();
    }
    expect(motivos(w)).toEqual([]);
  });

  const robada = (w: MundoFalso, numero: string, bloque: number) => ({ address: w.red.dolar, topics: ["0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef", `0x${CUENTA_DE_PASO.slice(2).padStart(64, "0")}`, `0x${"0".repeat(64)}`], data: "0x01", transactionHash: numero, blockNumber: `0x${bloque.toString(16)}` });

  it("uno solo que en cada mirada inventa muchas, siempre distintas, no deja ciega la vigilancia: el robo de después se ve", async () => {
    const { w } = await mirada();
    let n = 0;
    let recibos = 0;
    w.usarServidores((i, metodo, verdad, p) => {
      if (metodo === "eth_getTransactionReceipt") recibos++;
      if (i !== 1 || metodo !== "eth_getLogs") return verdad;
      const desde = Number((p[0] as { fromBlock: string }).fromBlock);
      return [...(verdad as object[]), ...Array.from({ length: 200 }, () => robada(w, `0x${(++n).toString(16).padStart(64, "0")}`, desde))];
    });
    const m = w.prender();
    for (let i = 0; i < 40; i++) {
      w.avanzar(60_000);
      w.altura += 30;
      await m.vuelta();
    }
    expect(w.libro.mirado()?.bloque).toBe(w.altura);
    expect(motivos(w)).toEqual([]);
    w.avanzar(1);
    w.saldo += DOLARES(4);
    const numero = w.robar(DOLARES(4));
    w.avanzar(60_000);
    recibos = 0;
    await m.vuelta();
    expect(w.libro.salida()).toMatchObject({ numero, cuantas: 1 });
    expect(recibos).toBeLessThanOrEqual(3 * DUDOSAS);
  });

  it("una de verdad que al principio muestra uno solo no se pierde aunque la lectura siga de largo", async () => {
    const { w } = await mirada();
    let atrasados = true;
    w.usarServidores((i, metodo, verdad) => (atrasados && i !== 1 ? (metodo === "eth_getLogs" ? [] : metodo === "eth_getTransactionReceipt" ? null : verdad) : verdad));
    const m = w.prender();
    w.saldo += DOLARES(4);
    const numero = w.robar(DOLARES(4));
    w.avanzar(60_000);
    await m.vuelta();
    expect(w.libro.salida()).toBeNull();
    w.altura += 1_000;
    w.avanzar(60_000);
    await m.vuelta();
    expect(w.libro.mirado()?.bloque).toBe(w.altura);
    atrasados = false;
    w.altura += 1_000;
    w.avanzar(60_000);
    await m.vuelta();
    expect(w.libro.salida()).toMatchObject({ numero, cuantas: 1 });
  });

  it("una que se descartó porque la decía uno solo se cree cuando la muestran los demás", async () => {
    const { w } = await mirada();
    const numero = `0x${"b".repeat(64)}`;
    let todos = false;
    const log = robada(w, numero, 0);
    w.usarServidores((i, metodo, verdad, p) => {
      if (i !== 1 && !todos) return verdad;
      if (metodo === "eth_getLogs") return [{ ...log, blockNumber: (p[0] as { toBlock: string }).toBlock }];
      if (metodo === "eth_getTransactionReceipt" && p[0] === numero) return { status: "0x1", transactionHash: numero, blockNumber: "0x1", gasUsed: "0x1", effectiveGasPrice: "0x1", logs: [log] };
      return verdad;
    });
    const m = w.prender();
    for (let i = 0; i < 20; i++) {
      w.avanzar(60_000);
      await m.vuelta();
    }
    expect([w.libro.descartada(numero), w.libro.salida()]).toEqual([true, null]);
    todos = true;
    w.avanzar(60_000);
    await m.vuelta();
    expect(w.libro.salida()).toMatchObject({ numero, cuantas: 1 });
  });

  it("una salida que inventa un servidor solo no se cree, no frena la lectura y al rato se descarta", async () => {
    const { w } = await mirada();
    const inventada = robada(w, `0x${"e".repeat(64)}`, w.altura + 1);
    w.usarServidores((i, metodo, verdad, p) => (i === 1 && metodo === "eth_getLogs" && Number((p[0] as { toBlock: string }).toBlock) >= Number(inventada.blockNumber) ? [inventada] : verdad));
    const m = w.prender();
    w.avanzar(60_000);
    expect((await m.vuelta()).enMs).toBe(60_000);
    expect(w.libro.mirado()?.bloque).toBe(w.altura);
    expect(w.libro.sospechas().length).toBe(1);
    for (let i = 0; i < 20; i++) {
      w.avanzar(60_000);
      await m.vuelta();
    }
    expect(w.libro.mirado()?.bloque).toBe(w.altura);
    expect([w.libro.sospechas(), w.libro.descartada(inventada.transactionHash)]).toEqual([[], true]);
    expect(motivos(w)).toEqual([]);
    expect(palabras(w)).not.toContain(FUERA);
  });

  it("apagado o en pausa también mira", async () => {
    const { w, m } = await mirada();
    w.modo = { ...TODO, empieza: false };
    w.robar(DOLARES(2));
    w.avanzar(60_000);
    expect(await m.vuelta(true)).toMatchObject({ dice: "no-empieza" });
    expect(motivos(w)).toEqual([FUERA]);
  });
});

describe("lo que se le permite hacer", () => {
  it("en pausa o apagado no empieza nada y termina el que estaba a la mitad", async () => {
    const w = conDinero(60);
    w.modo = { ...TODO, empieza: false };
    const m = await w.correr();
    expect(w.libro.ultimos(1)).toEqual([]);
    w.modo = TODO;
    await w.correr({ maquina: m, hasta: en("quemado") });
    w.modo = { ...TODO, empieza: false };
    w.saldo += DOLARES(70);
    await w.correr({ maquina: m });
    expect(w.entregas.length).toBe(1);
    expect(w.quemas.length).toBe(1);
  });

  it.each(["armado", "quemado", "comprobado", "llegando"] as const)("con el corte total no manda nada desde %s, y al levantarlo termina", async (estado) => {
    const w = conDinero(60);
    const m = await w.correr({ hasta: en(estado) });
    const antes = [w.mandadas.size, w.mandadasAStellar.size, w.llamadas.length];
    w.modo = { empieza: false, sigue: false, ensayo: false };
    for (let i = 0; i < 5; i++) {
      w.avanzar(10 * 60_000);
      expect((await m.paso()).estado).toBe(estado);
    }
    expect([w.mandadas.size, w.mandadasAStellar.size, w.llamadas.length]).toEqual(antes);
    expect(motivos(w)).toEqual([]);
    w.avanzar(20 * 60_000);
    expect(motivos(w)).toEqual(["pase-lento"]);
    w.modo = TODO;
    await w.correr({ maquina: m });
    unaVez(w, 60);
  });

  it("si cortan mientras mira si el envío ya entró, no lo manda", async () => {
    const w = conDinero(60);
    const m = await w.correr({ hasta: en("armado") });
    w.falla = (que) => {
      if (que === "origen.recibos") w.modo = { empieza: false, sigue: false, ensayo: false };
    };
    expect((await m.paso()).estado).toBe("armado");
    expect(w.mandadas.size).toBe(0);
    w.falla = null;
    w.modo = TODO;
    await w.correr({ maquina: m });
    unaVez(w, 60);
  });

  it("si cortan mientras mira si la llegada ya entró, no la manda", async () => {
    const w = conDinero(60);
    const m = await w.correr({ hasta: en("llegando") });
    w.falla = (que) => {
      if (que === "stellar.ver") w.modo = { empieza: false, sigue: false, ensayo: false };
    };
    expect((await m.paso()).estado).toBe("llegando");
    expect(w.mandadasAStellar.size).toBe(0);
    w.falla = null;
    w.modo = TODO;
    await w.correr({ maquina: m });
    unaVez(w, 60);
  });

  it("si lo pausan justo cuando iba a firmar, no abre nada", async () => {
    const w = conDinero(60);
    w.falla = (que) => {
      if (que === "origen.fondos") w.modo = { ...TODO, empieza: false };
    };
    expect(await w.prender().paso()).toMatchObject({ estado: "quieto", dice: "no-empieza" });
    expect(w.libro.ultimos(1)).toEqual([]);
  });

  it.each([
    [1_000n * 1_000_000n, { que: "pase", monto: DOLARES(60), despues: null }],
    [0n, { que: "permiso", monto: DOLARES(300), despues: DOLARES(60) }],
  ])("el ensayo dice lo que haría y no deja nada abierto ni guarda lo firmado", async (permitido, haria) => {
    const w = conDinero(60);
    w.entera = true;
    w.permitido = permitido;
    w.modo = { ...TODO, ensayo: true };
    const m = w.prender();
    expect(await m.vuelta()).toMatchObject({ estado: "quieto", dice: "ensayo" });
    await m.vuelta(true);
    expect(w.libro.ensayo()).toMatchObject({ ...haria, destino: COBROS });
    expect(palabras(w)).toEqual(["ensayo"]);
    expect(w.libro.ultimos(1)).toEqual([]);
    expect(w.mandadas.size).toBe(0);
    const todo = JSON.stringify(["movimientos", "notas", "firmados", "sucesos"].map((t) => w.sql.exec(`SELECT * FROM ${t}`).toArray()));
    expect(todo).not.toMatch(/0x02f8|cruda/);
    // Apagarlo no manda nada viejo.
    w.modo = { ...TODO, empieza: false };
    await w.correr({ maquina: m });
    expect(w.mandadas.size).toBe(0);
  });

  it("en ensayo, sin el permiso, igual arma, firma y relee el pase que saldría", async () => {
    const w = conDinero(60);
    w.permitido = 0n;
    w.modo = { ...TODO, ensayo: true };
    const firmadas: unknown[] = [];
    const { origen } = w.puente;
    const firmar = origen.firmar.bind(origen);
    origen.firmar = (i, c) => (firmadas.push([i.que, i.monto, c.nonce]), firmar(i, c));
    await w.prender().paso();
    expect(firmadas).toEqual([["permiso", DOLARES(300), 0], ["pase", DOLARES(60), 1]]);
    expect([w.libro.ultimos(1), w.mandadas.size]).toEqual([[], 0]);
  });

  it("en ensayo tampoco manda lo que había quedado a la mitad", async () => {
    const w = conDinero(60);
    const m = await w.correr({ hasta: en("armado") });
    w.modo = { ...TODO, ensayo: true };
    await m.paso();
    expect(w.mandadas.size).toBe(0);
    w.modo = TODO;
    await w.correr({ maquina: m });
    unaVez(w, 60);
  });

  it("pasar ahora no junta ni espera, respeta los topes y dice qué pasó", async () => {
    const w = conDinero(12, { PUENTE_TOPE: "10", PUENTE_TOPE_DIA: "15", PUENTE_JUNTA: "10" });
    const m = w.prender();
    expect(await m.paso(true)).toMatchObject({ dice: "salio", estado: "armado" });
    expect(ultimo(w).monto).toBe(DOLARES(10));
    expect(await m.paso(true)).toMatchObject({ dice: "ya-hay-uno" });
    // Lo pedido con uno en camino sale solo al terminar ese, como dice la frase, y no deja el pedido abierto.
    await w.correr({ maquina: m });
    expect(w.entregas.map((e) => e.monto / 10n)).toEqual([DOLARES(10), DOLARES(2)]);
    expect(w.libro.pedido()).toBeNull();
    await w.correr({ maquina: m });
    expect(await m.paso(true)).toMatchObject({ dice: "no-hay" });
    w.saldo += DOLARES(30);
    w.avanzar(1);
    expect(await m.paso(true)).toMatchObject({ dice: "salio" });
    expect(ultimo(w).monto).toBe(DOLARES(3));
    await w.correr({ maquina: m });
    expect(await m.paso(true)).toMatchObject({ dice: "tope-del-dia" });
  });

  it("uno cerrado a mano sigue contando en el tope del día: cerrar no lo reinicia", async () => {
    const w = conDinero(60, { PUENTE_TOPE: "60", PUENTE_TOPE_DIA: "60" });
    await w.correr({ hasta: en("llegando") });
    w.libro.cambiar(ultimo(w), { estado: "a-mano", motivo: "llegada-sin-leer", antes: "llegando" }, w.ahora);
    w.llegaPorOtro();
    const m = w.prender();
    expect(await m.cerrarAMano()).toBe("cerrado");
    w.saldo += DOLARES(60);
    w.avanzar(1);
    expect(await m.paso(true)).toMatchObject({ dice: "tope-del-dia" });
    expect(w.quemas.length).toBe(1);
  });

  it("pasar ahora sin nada para pasar no queda pendiente: lo que entra después junta como siempre", async () => {
    const w = conDinero(0);
    const m = w.prender();
    expect(await m.paso(true)).toMatchObject({ dice: "no-hay" });
    w.saldo += DOLARES(12);
    w.avanzar(1);
    expect(await m.paso()).toMatchObject({ dice: "junta-poco" });
  });

  it("pasar ahora sin permiso: sale primero el permiso y el pase lo sigue solo, sin que se lo pidan otra vez", async () => {
    const w = conDinero(12);
    w.permitido = 0n;
    const m = w.prender();
    expect(await m.paso(true)).toMatchObject({ dice: "permiso" });
    await w.correr({ maquina: w.prender() });
    unaVez(w, 12);
    expect(w.libro.pedido()).toBeNull();
    // El pedido ya se cumplió: lo que entra después vuelve a juntar.
    w.saldo += DOLARES(12);
    w.avanzar(1);
    expect(await m.paso()).toMatchObject({ dice: "junta-poco" });
  });

  it.each<[string, Partial<typeof TODO>, string]>([
    ["en pausa", { empieza: false }, "termina-y-para"],
    ["cortado", { empieza: false, sigue: false }, "no-se-mueve"],
    ["en ensayo", { ensayo: true }, "no-se-mueve"],
  ])("pasar ahora con uno en camino y %s no promete otro, y el pedido no queda para después", async (_, modo, dice) => {
    const w = conDinero(60);
    const m = await w.correr({ hasta: en("quemado") });
    w.modo = { ...TODO, ...modo };
    expect(await m.paso(true)).toMatchObject({ dice });
    expect(w.libro.pedido()).toBeNull();
  });

  it("pasar ahora con uno a mano dice que espera a una persona, y al resolverlo sale lo que falta", async () => {
    const w = conDinero(60);
    w.cambiarMensaje = (x) => void (x.vence = 9n);
    const m = await w.correr();
    w.saldo += DOLARES(5);
    expect(await m.paso(true)).toMatchObject({ dice: "espera-a-una-persona" });
    w.cambiarMensaje = null;
    expect(m.retomar()).toBe("sigue");
    await w.correr({ maquina: m });
    expect(w.entregas.map((e) => e.monto / 10n)).toEqual([DOLARES(60), DOLARES(5)]);
  });

  it("pasar ahora mientras la máquina da un paso: espera al otro y no abre dos", async () => {
    const w = conDinero(60);
    const m = w.prender();
    const [a, b, c] = await Promise.all([m.paso(), m.paso(true), m.paso()]);
    expect([a.estado, b.dice, c.dice]).toEqual(["armado", "ya-hay-uno", "ya-hay-uno"]);
    expect(w.libro.ultimos(5).length).toBe(1);
  });
});

describe("al cambiar la cuenta de paso", () => {
  const OTRA_LLAVE = "0b".repeat(32);
  const otra = new FirmanteDeOrigen(OTRA_LLAVE, "arc-de-prueba", COBROS, 1n).cuenta;
  /** El mismo libro con una cuenta nueva, que nunca se usó y tiene sesenta dólares. */
  function cambiar(w: MundoFalso): void {
    const l = leerPuente(entornoDePrueba({ PUENTE_LLAVE_ORIGEN: OTRA_LLAVE, PUENTE_CUENTA: otra }), "arc-de-prueba");
    w.puente = l.puente as NonNullable<typeof l.puente>;
    w.nonceUsado = 0;
    w.saldo = DOLARES(60) + w.red.resto;
  }

  it("la nueva empieza de cero y mueve lo suyo en la primera vuelta", async () => {
    const w = conDinero(60);
    w.nonceUsado = 8;
    await w.correr();
    cambiar(w);
    await w.correr();
    expect(w.entregas.length).toBe(2);
    expect(ultimo(w)).toMatchObject({ estado: "llegado", nonce: 0 });
    expect(w.libro.ultimos(9).length).toBe(1);
    expect(motivos(w)).toEqual([]);
  });

  it("con un pase vivo en la vieja no arranca y dice por qué, y volviendo a la vieja termina", async () => {
    const w = conDinero(60);
    await w.correr({ hasta: en("armado") });
    const vieja = w.puente;
    cambiar(w);
    expect(await w.prender().paso()).toMatchObject({ estado: "quieto", dice: "cuenta-anterior" });
    expect(motivos(w)).toEqual(["cuenta-anterior"]);
    expect(await w.prender().cerrarAMano()).toBe("puede-entrar");
    w.puente = vieja;
    await w.correr();
    unaVez(w, 60);
  });

  it("sin ningún robo, lo que nunca salió de la vieja se cierra recién cuando no puede entrar, y la nueva arranca", async () => {
    const w = conDinero(60);
    await w.correr({ hasta: en("armado") });
    cambiar(w);
    const m = w.prender();
    expect(await m.paso()).toMatchObject({ dice: "cuenta-anterior" });
    expect(await m.cerrarAMano()).toBe("puede-entrar");
    w.lugaresDeAntes.set(CUENTA_DE_PASO, 1);
    // Circle vio la quema: ese dinero salió, aunque la red todavía no lo muestre.
    w.mentira = (que, v) => (que === "circle.comprobante" ? { como: "pendiente" } : v);
    expect(await m.cerrarAMano()).toBe("ya-salio");
    w.mentira = null;
    expect(await m.cerrarAMano()).toBe("cerrado");
    w.avanzar(1);
    await w.correr({ maquina: m });
    unaVez(w, 60);
    expect(motivos(w)).toEqual([]);
  });

  it("lo que la vieja ya había mandado termina solo con la cuenta nueva, sin volver a la de antes", async () => {
    const w = conDinero(60);
    await w.correr({ hasta: en("mandado") });
    w.avanzar(1);
    expect(w.quemas.length).toBe(1);
    cambiar(w);
    for (let i = 0; i < 60 && w.entregas.length < 2; i++) {
      await w.correr({ tope: 5 });
      w.avanzar(5_000);
    }
    expect(w.entregas.map((e) => e.monto / 10n)).toEqual([DOLARES(60), DOLARES(60)]);
    expect(w.libro.anteriores(5)).toMatchObject([{ estado: "llegado", quema: w.quemas[0]?.t.numero }]);
    expect(motivos(w)).toEqual([]);
  });

  /** Un robo con el pase ya quemado, y la cuenta cambiada. Circle tarda. */
  async function robadaYCambiada(): Promise<MundoFalso> {
    const w = conDinero(60);
    w.entera = true;
    w.demoraDeCircle = 200;
    const m = await w.correr({ hasta: en("quemado") });
    w.avanzar(60_000);
    w.robar(DOLARES(0.2));
    await w.correr({ maquina: m, hasta: () => motivos(w).includes("salida-de-afuera") });
    cambiar(w);
    return w;
  }

  it("con un robo anotado en la vieja arranca igual, y lo que ya se quemó no se puede cerrar: lo termina el puente", async () => {
    const w = await robadaYCambiada();
    const n = w.prender();
    await n.vuelta();
    // La nueva ya está moviendo lo suyo y lo viejo sigue esperando a Circle.
    expect(ultimo(w)).toMatchObject({ estado: "armado", monto: DOLARES(60) });
    expect([await n.cerrarAMano(), n.terminaLoAnterior()]).toEqual(["nada-a-mano", true]);
    expect(w.libro.anteriores(5)).toMatchObject([{ estado: "quemado", vivo: true }]);
    w.demoraDeCircle = 1;
    for (let i = 0; i < 300 && w.entregas.length < 2; i++) {
      await w.correr({ tope: 1 });
      w.avanzar(1_000);
    }
    expect(w.entregas.length).toBe(2);
    expect(motivos(w)).toEqual(["salida-de-afuera"]);
    expect(n.darPorVista()).toBe(true);
    expect(motivos(w)).toEqual([]);
  });

  it("lo que ya salió de la vieja lo termina solo: no avisa antes de la hora", async () => {
    const w = await robadaYCambiada();
    expect(w.libro.anteriores(1)[0]?.estado).toBe("quemado");
    expect(motivos(w)).not.toContain("cuenta-anterior");
  });

  it("si lo que quedó en la vieja tarda más de una hora, avisa con su número", async () => {
    const w = await robadaYCambiada();
    w.demoraDeCircle = 100_000;
    await w.correr({ tope: 30 });
    w.avanzar(AVISO_MS);
    await w.correr({ tope: 30 });
    expect(w.prender().avisos()).toContainEqual(expect.objectContaining({ motivo: "cuenta-anterior", numero: w.libro.anteriores(1)[0]?.quema }));
  });

  it("si lo que quedó en la vieja pide una persona, se reintenta o se cierra igual que uno de la nueva", async () => {
    const w = await robadaYCambiada();
    w.demoraDeCircle = 1;
    w.cambiarMensaje = (x) => void (x.cuenta === CUENTA_DE_PASO && (x.vence = 9n));
    const hasta = async (listo: () => boolean) => {
      for (let i = 0; i < 300 && !listo(); i++) {
        await w.correr({ tope: 1 });
        w.avanzar(10_000);
      }
    };
    const vieja = () => w.libro.anteriores(1)[0];
    await hasta(() => vieja()?.estado === "a-mano" && !w.libro.vivo());
    expect(vieja()).toMatchObject({ motivo: "comprobante-vence", antes: "quemado" });
    // Nadie lo mueve hasta que lo pidan: el aviso dice por qué y cuál es.
    for (const motivo of ["cuenta-anterior", "comprobante-vence"]) expect(w.prender().avisos()).toContainEqual(expect.objectContaining({ motivo, numero: vieja()?.quema }));
    w.cambiarMensaje = null;
    expect(w.prender().retomar()).toBe("sigue");
    await hasta(() => vieja()?.estado === "llegado");
    expect(w.entregas.length).toBe(2);
  });

  /** Pasos con la cuenta nueva hasta que se cumpla. */
  async function pasosHasta(w: MundoFalso, listo: () => boolean): Promise<void> {
    for (let i = 0; i < 300 && !listo(); i++) {
      await w.correr({ tope: 1 });
      w.avanzar(10_000);
    }
  }

  it("lo que traba la llegada de uno de la vieja se dice con su motivo y su número, y al arreglarlo termina solo", async () => {
    const w = conDinero(60);
    await w.correr({ hasta: en("quemado") });
    w.estadoDelDestino = "sin-lugar";
    cambiar(w);
    const deLaVieja = { motivo: "destino-sin-lugar", numero: w.quemas[0]?.t.numero };
    await pasosHasta(w, () => motivos(w).length > 0);
    // La nueva espera por la vieja y no llega a toparse con eso.
    expect(w.libro.freno()?.motivo).toBe("cuenta-anterior");
    expect(w.prender().avisos()).toEqual([expect.objectContaining(deLaVieja)]);
    w.estadoDelDestino = "lista";
    await pasosHasta(w, () => w.entregas.length === 2);
    await w.correr();
    expect(motivos(w)).toEqual([]);
  });

  it("lo de la vieja que quedó a mano sin saberse si salió también se retoma: si había salido, termina", async () => {
    const w = conDinero(60);
    await w.correr({ hasta: en("mandado") });
    w.avanzar(1);
    expect(w.quemas.length).toBe(1);
    w.libro.cambiar(ultimo(w), { estado: "a-mano", motivo: "usada-por-afuera", antes: "mandado" }, w.ahora);
    cambiar(w);
    expect(w.prender().retomar()).toBe("mira");
    expect(w.prender().retomar()).toBeNull();
    await pasosHasta(w, () => w.entregas.length === 2);
    expect(w.libro.anteriores(1)).toMatchObject([{ estado: "llegado", quema: w.quemas[0]?.t.numero }]);
  });

  it("si en la vieja robada quedó algo que no salió, no manda nada de ella, y se puede cerrar cuando ya no puede entrar", async () => {
    const w = conDinero(60);
    await w.correr({ hasta: en("armado") });
    w.libro.anotarAjena("lugar:1", null, w.ahora);
    cambiar(w);
    const n = await w.correr();
    expect(w.quemas.map((q) => q.t.firmante)).toEqual([w.puente.origen.cuenta]);
    expect(motivos(w)).toEqual(["salida-de-afuera", "cuenta-anterior"]);
    // Su lugar se mira en la cuenta de la que es, no en la nueva.
    expect(w.nonceUsado).toBeGreaterThan(0);
    expect(await n.cerrarAMano()).toBe("puede-entrar");
    w.lugaresDeAntes.set(CUENTA_DE_PASO, 1);
    expect(await n.cerrarAMano()).toBe("cerrado");
    expect(motivos(w)).toEqual(["salida-de-afuera"]);
  });
});

describe("cuánta comisión queda", () => {
  it("cuenta los pases desde donde la máquina se frena, y avisa con menos de cinco en cualquiera de las dos redes", async () => {
    const w = conDinero(0);
    w.entera = true;
    w.libre = 40_000_000n;
    const m = await w.correr();
    expect(w.libro.foto()).toMatchObject({ pasesStellar: 140, libre: 40_000_000n });
    expect(w.libro.foto()?.pasesOrigen).toBeGreaterThan(100);
    expect(motivos(w)).toEqual([]);
    w.libre = 5_900_000n;
    w.fondos = 10n ** 16n;
    w.avanzar(10 * 60_000);
    await w.correr({ maquina: m });
    expect(w.libro.foto()).toMatchObject({ pasesStellar: 3 });
    expect(motivos(w)).toEqual(["poca-comision-origen", "poca-comision-stellar"]);
    // Apagado no es un problema.
    w.modo = { ...TODO, empieza: false };
    expect(motivos(w)).toEqual([]);
  });
});

describe("cuando los servidores de Stellar no coinciden en cuánto tiene la cuenta que paga", () => {
  it("el aviso va con el menor, y uno solo que dice que no tiene no frena los pases", async () => {
    const w = conDinero(60);
    w.entera = true;
    w.mentira = (que, v) => (que === "stellar.libre" ? 100_000n : v);
    await w.correr();
    expect(w.entregas.length).toBe(1);
    expect(motivos(w)).toEqual(["poca-comision-stellar"]);
  });
});

describe("el dinero que se queda quieto", () => {
  it.each<[string, Partial<typeof TODO>, number]>([
    ["en pausa o apagado", { empieza: false }, PARADA_SIN_MANDAR_MS],
    ["cortado", { empieza: false, sigue: false }, PARADA_SIN_MANDAR_MS],
    ["en ensayo", { ensayo: true }, PARADA_SIN_MANDAR_MS],
  ])("%s avisa a las seis horas, y al salir el pase se va", async (_, modo, plazo) => {
    const w = conDinero(60);
    w.entera = true;
    w.modo = { ...TODO, ...modo };
    const m = await w.correr();
    w.avanzar(plazo - 60_000);
    await m.vuelta();
    expect(motivos(w)).toEqual([]);
    w.avanzar(60_000);
    await m.vuelta();
    expect(motivos(w)).toEqual(["plata-parada"]);
    w.modo = TODO;
    await w.correr({ maquina: m });
    expect(w.entregas.length).toBe(1);
    expect(motivos(w)).toEqual([]);
  });

  it("andando espera sus horas y un margen, y por debajo del mínimo no dice nada", async () => {
    const w = conDinero(12);
    w.entera = true;
    w.libro.anotarMirado(0, w.ahora);
    await w.correr();
    w.avanzar(24 * HORA_MS + PARADA_DE_MAS_MS - 60_000);
    expect(motivos(w)).not.toContain("plata-parada");
    w.avanzar(60_000);
    expect(motivos(w)).toContain("plata-parada");
    const poco = conDinero(0.5);
    poco.entera = true;
    poco.modo = { ...TODO, empieza: false };
    const m = await poco.correr();
    for (let i = 0; i < 3; i++) {
      poco.avanzar(HORA_MS * 40);
      await m.vuelta();
    }
    expect(motivos(poco)).toEqual([]);
  });

  it("el tope del día avisa a las doce horas, y enseguida si además salió plata que no sacó el puente", async () => {
    const w = conDinero(130, { PUENTE_TOPE: "100", PUENTE_TOPE_DIA: "100", PUENTE_JUNTA: "10" });
    w.entera = true;
    const m = await w.correr();
    expect(w.libro.freno()?.motivo).toBe("tope-del-dia");
    expect(motivos(w)).toEqual([]);
    w.avanzar(1);
    w.robar(DOLARES(3));
    w.avanzar(60_000);
    await m.vuelta();
    expect(motivos(w)).toEqual(["salida-de-afuera", "tope-del-dia"]);
    m.darPorVista();
    expect(motivos(w)).toEqual([]);
    w.avanzar(TOPE_AVISO_MS);
    await m.vuelta();
    expect(motivos(w)).toEqual(["tope-del-dia"]);
  });

  it("lo que lo trababa no se olvida por ponerlo en pausa: al seguir, el aviso conserva su hora", async () => {
    const w = conDinero(60);
    w.entera = true;
    w.libre = 0n;
    const m = await w.correr();
    const antes = w.libro.freno();
    expect(antes?.motivo).toBe("sin-comision-stellar");
    w.modo = { ...TODO, empieza: false };
    w.avanzar(600_000);
    await m.vuelta();
    w.modo = TODO;
    w.avanzar(600_000);
    await m.vuelta();
    expect(w.libro.freno()).toEqual(antes);
  });
});

describe("una red que no contesta", () => {
  it.each(["origen", "circle", "stellar"])("%s caída un rato: espera, avisa si dura y termina una sola vez", async (mundo) => {
    const w = conDinero(60);
    const m = await w.correr({ hasta: en(mundo === "origen" ? "armado" : mundo === "circle" ? "quemado" : "comprobado") });
    w.falla = (que) => (que.startsWith(mundo) ? sinRed() : undefined);
    await w.correr({ maquina: m, hasta: () => w.ahora - ultimo(w).creado > AVISO_MS + 60_000 });
    expect(motivos(w)).toEqual(expect.arrayContaining(["pase-lento"]));
    expect(w.libro.freno()?.motivo).toBe("sin-respuesta");
    w.falla = null;
    await w.correr({ maquina: m });
    unaVez(w, 60);
  });

  it("caída antes de arrancar: no arma nada", async () => {
    const w = conDinero(60);
    w.falla = sinRed;
    const p = await w.prender().paso();
    expect(p).toEqual({ estado: "quieto", enMs: 60_000, dice: "sin-respuesta" });
    expect(w.libro.ultimos(1)).toEqual([]);
  });

  it("la red tomó el envío y la respuesta se perdió: no manda otro", async () => {
    const w = conDinero(60);
    const m = await w.correr({ hasta: en("armado") });
    w.mentira = (que, v) => (que === "origen.mandar" ? sinRed() : v);
    await m.paso();
    expect(ultimo(w).estado).toBe("armado");
    w.mentira = null;
    await w.correr({ maquina: m });
    unaVez(w, 60);
    expect(w.mandadas.size).toBe(1);
  });

  it("se cae una de cada once preguntas, todo el camino", async () => {
    const w = conDinero(60);
    w.permitido = 0n;
    let n = 0;
    w.falla = () => (++n % 11 === 0 ? sinRed() : undefined);
    const m = w.prender();
    for (let i = 0; i < 40 && !w.entregas.length; i++) {
      await w.correr({ maquina: m });
      w.avanzar(60_000);
    }
    await w.correr({ maquina: m });
    unaVez(w, 60);
    expect(n).toBeGreaterThan(22);
  });
});
