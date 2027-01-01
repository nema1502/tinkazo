import { Keypair } from "@stellar/stellar-sdk/base";
import { describe, expect, it } from "vitest";
import { HORA_MS } from "./config";
import { leerSobre } from "./lector";
import type { Movimiento, Suceso } from "./libro";
import { AVISO_MS, DUDA_MS, REEMPLAZAR_A_LOS_MS } from "./maquina";
import { COBROS, DOLARES, MundoFalso, sinRed } from "./mundo-falso";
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

  it("sin permiso, primero lo pide, por mil y con la misma disciplina", async () => {
    const w = conDinero(60);
    w.permitido = 0n;
    await w.correr();
    unaVez(w, 60);
    const [pase, permiso] = w.libro.ultimos(2);
    expect(permiso).toMatchObject({ que: "permiso", estado: "permitido", monto: DOLARES(1_000), nonce: 0 });
    expect(pase).toMatchObject({ que: "pase", estado: "llegado", nonce: 1 });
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
    w.mentira = (que, v) => (que === "origen.saldo" ? DOLARES(200) : v);
    await w.correr();
    expect(w.libro.freno()?.motivo).toBe("no-simula");
    expect(w.mandadas.size).toBe(0);
  });

  it("un servidor atrasado, que no vio la última transacción: no reusa ese lugar de la cuenta", async () => {
    const w = conDinero(60);
    const m = await w.correr();
    w.saldo += DOLARES(70);
    w.mentira = (que, v) => (que === "origen.nonce" ? { usado: 0, pendiente: 0 } : v);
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

  it("si el lugar de la cuenta se usó por afuera, queda para una persona y no sale otro pase", async () => {
    const w = conDinero(60);
    w.atascada = true;
    const m = await w.correr({ hasta: en("mandado") });
    w.usarPorAfuera();
    w.fila.clear();
    await w.correr({ maquina: m });
    expect(ultimo(w)).toMatchObject({ estado: "a-mano", motivo: "usada-por-afuera", antes: "mandado", vivo: true });
    expect(motivos(w)).toEqual(["usada-por-afuera"]);
    w.atascada = false;
    w.avanzar(48 * HORA_MS);
    await w.correr({ maquina: m });
    expect(w.quemas.length).toBe(0);
    expect(w.libro.ultimos(5).length).toBe(1);
    // Una persona lo mira y lo cierra: recién ahí el dinero, que sigue en la cuenta, sale en otro pase.
    expect(m.cerrarAMano()).toBe(true);
    w.avanzar(1);
    await w.correr({ maquina: m });
    unaVez(w, 60);
  });

  it("un servidor que dice por un rato que el lugar ya se usó no alcanza para frenarlo", async () => {
    const w = conDinero(60);
    w.atascada = true;
    const m = await w.correr({ hasta: en("mandado") });
    w.mentira = (que, v) => (que === "origen.nonce" ? { usado: 1, pendiente: 1 } : v);
    w.avanzar(5_000);
    await m.paso();
    expect(ultimo(w).duda).toBe("usada-por-afuera");
    w.avanzar(DUDA_MS / 2);
    await m.paso();
    w.mentira = null;
    w.atascada = false;
    await w.correr({ maquina: m });
    unaVez(w, 60);
  });

  it("un nonce más alto que el de verdad deja un hueco: no se inventa otro pase", async () => {
    const w = conDinero(60);
    w.mentira = (que, v) => (que === "origen.nonce" ? { usado: 7, pendiente: 7 } : v);
    const m = await w.correr({ hasta: en("armado") });
    w.mentira = null;
    await w.correr({ maquina: m });
    expect(ultimo(w)).toMatchObject({ estado: "a-mano", motivo: "nonce-con-hueco" });
    expect(w.quemas.length).toBe(0);
  });
});

describe("lo que la red deshace", () => {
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
    w.mentira = (que, v) => (que === "origen.recibos" && (v as unknown[]).length ? [{ bueno: false, bloque: 1, costo: 1n, registros: [] }] : v);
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
    w.mentira = (que, v) => (que === "origen.recibos" ? (v as Array<{ registros: unknown[] }>).map((r) => ({ ...r, registros: [] })) : v);
    await w.correr();
    expect(ultimo(w)).toMatchObject({ estado: "a-mano", motivo: "quema-distinta", detalle: "sin-quema" });
    // Era el servidor: al retomarlo, termina.
    w.mentira = null;
    const m = w.prender();
    expect(m.retomar()).toBe(true);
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

describe("la llegada", () => {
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

  it("la mandó otro y Circle no dice cuál fue: se cierra igual, sin ese dato", async () => {
    const w = conDinero(60);
    const m = await w.correr({ hasta: en("comprobado") });
    w.llegaPorOtro();
    w.mentira = (que, v) => (que === "circle.comprobante" ? { ...(v as object), llegada: null } : v);
    await w.correr({ maquina: m });
    expect(ultimo(w)).toMatchObject({ estado: "llegado", deOtro: true, llegada: null });
  });

  it("si se dice usado y el transmisor lo niega, no se da por llegada", async () => {
    const w = conDinero(60);
    const m = await w.correr({ hasta: en("comprobado") });
    w.mentira = (que, v) => (que === "stellar.simular" ? { como: "usado" } : v);
    await w.correr({ maquina: m, tope: 5 });
    expect(ultimo(w).estado).toBe("comprobado");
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
    expect(p).toEqual({ estado: "quieto", enMs: 60_000 });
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
