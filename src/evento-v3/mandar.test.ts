import { TransactionBuilder } from "@stellar/stellar-sdk";
import { afterEach, describe, expect, it, vi } from "vitest";
import { onDemandRound, roundTimeOf } from "../protocol/v3";
import type { Llamada } from "../stellar/v3/argumentos";
import { Aparato, eventoDe } from "./aparato-de-mentira";
import { Cuaderno } from "./cuaderno";
import { leerCuadro, noEsta, numeroDelEvento, type EventoV3, type PedidoEnCurso } from "./estado";
import { Fila } from "./fila";
import type { Firmante } from "./firmantes";
import { releerEvento } from "./guardado";
import { cerrarEvento, grabarTanda, seguirPedido, sellarTanda, type Paso } from "./mandar";
import { firmaDe } from "./numeros-de-mentira";
import { HORA_LIMITE_S, type PlanDeLaTanda } from "./plan";
import { RedDeMentira, TRANQUILA, firmanteDeMentira, type Caracter } from "./red-de-mentira";
import { Vista, leerSobre, resolver } from "./resolver";

/** La lista de cortes, de a uno. Mezclados al azar están en `mandar-al-azar.test.ts`. */

vi.mock("../protocol/v3/firma", async (original) => {
  const { esLaFirma } = await import("./numeros-de-mentira");
  return { ...(await original<object>()), checkSignature: esLaFirma };
});
afterEach(() => vi.unstubAllGlobals());

const GENTE = ["Ana", "Beto", "Carla", "Dani", "Eva", "Fede", "Gabi", "Hugo"];

interface Puesta {
  readonly red: RedDeMentira;
  readonly a: Aparato;
  /** Hace pasar el tiempo hasta que termina. */
  readonly corre: <T>(que: Promise<T>) => Promise<T>;
}

async function poner(o: { caracter?: Partial<Caracter>; quien?: Firmante; aparatos?: Firmante[] } = {}): Promise<Puesta> {
  const red = new RedDeMentira({ ...TRANQUILA, ...o.caracter });
  vi.stubGlobal("fetch", red.fetch);
  const quien = o.quien ?? firmanteDeMentira("organizadora");
  const aparatos = o.aparatos ?? [];
  for (const f of [quien, ...aparatos]) red.crearCuenta(f.cuenta);
  const a = new Aparato(red, "compu", quien, eventoDe(quien, ["Tele", "Taza", "Gorra", "Libro"], aparatos));
  await a.escribir(GENTE);
  return { red, a, corre: (que) => red.reloj.correr(que) };
}

/** Con la tanda 1 ya sellada, su número afuera y la red en un bloque que ya lo toma. */
async function conUnaTanda(o: Parameters<typeof poner>[0] = {}, premios = [2]): Promise<Puesta> {
  const p = await poner(o);
  expect((await p.corre(p.a.sellar({ premios }))).estado).toBe("entro");
  await p.corre(p.a.sale());
  const nacio = Number(roundTimeOf(BigInt(p.a.e.tandas[0]?.ronda ?? 0)));
  while (p.red.hora() < nacio) await p.corre(p.red.reloj.dormir(500));
  return p;
}

const firmadas = (a: Aparato): number => (a.quien as ReturnType<typeof firmanteDeMentira>).firmadas.length;
const mandadas = (red: RedDeMentira): number => red.pedidos.filter((p) => p.metodo === "sendTransaction").length;
const metodos = (red: RedDeMentira): string[] => [...red.txs.values()].filter((t) => t.bien).map((t) => t.llamada.metodo);
const tandasEnLaRed = (a: Aparato): number => a.enLaRed?.batches.length ?? 0;

async function conTiempo<T>(red: RedDeMentira, que: Promise<T>): Promise<{ r: T; s: number }> {
  const desde = red.reloj.ahora();
  const r = await red.reloj.correr(que);
  return { r, s: (red.reloj.ahora() - desde) / 1000 };
}

/** El primer envío sale, su respuesta no vuelve y desde ahí no hay más red. */
function cortarDespuesDeMandar(red: RedDeMentira): void {
  let salio = false;
  red.desvio = (metodo) => {
    if (salio) return "corte";
    if (metodo !== "sendTransaction") return undefined;
    salio = true;
    return "sin-respuesta";
  };
}
const conRed = (red: RedDeMentira): void => void (red.desvio = () => undefined);

/** Un sello con ese plan, hecho desde otro lado. */
const selloDeAfuera = (a: Aparato, plan: PlanDeLaTanda, horaLimite: number, cambio: { retire?: number[] } = {}): Llamada => ({
  metodo: "seal",
  id: numeroDelEvento(a.e),
  args: { ...plan.sello, ...cambio, by: a.quien.cuenta, batch: plan.tanda, validUntil: BigInt(horaLimite), prevSignature: firmaDe(a.enLaRed?.batches[plan.tanda - 2]?.round ?? 0n).entera },
});
const cierreDeAfuera = (a: Aparato, absent: number[]): Llamada => ({
  metodo: "close",
  id: numeroDelEvento(a.e),
  args: { by: a.quien.cuenta, openedAt: BigInt(a.e.apertura?.abiertoA ?? 0), batches: tandasEnLaRed(a), absent },
});

describe("sin cortes", () => {
  it("abre, sella otra que graba la anterior, y cierra", async () => {
    const { red, a, corre } = await poner();
    const uno = await corre(a.sellar({ premios: [2, 3] }));
    if (uno.estado !== "entro") throw new Error(uno.estado);
    expect(a.enLaRed?.batches.map((t) => t.round)).toEqual([uno.ronda]);
    expect(uno).toMatchObject({ tanda: 1, sala: 100_001n, guardado: true });
    // El hash, el sobre, el bloque y la hora son los de la transacción que entró, y la ronda sale de esa hora.
    const tx = red.txs.get(uno.transaccion.hash);
    expect(uno.transaccion).toEqual({ hash: tx?.hash, sobre: tx?.sobre, bloque: tx?.bloque, hora: tx?.hora });
    expect(uno.ronda).toBe(onDemandRound(BigInt(tx?.hora ?? 0), 30));
    expect(uno.evento.apertura).toMatchObject({ sala: "100001", abiertoA: String(tx?.hora) });
    expect(uno.evento.pedido).toBeNull();
    expect(firmadas(a)).toBe(1);

    await corre(a.sale());
    await a.cuaderno.cambiar((e) => noEsta(e, 0));
    await a.escribir([...GENTE, "Irma"]);
    expect(await corre(a.sellar({ premios: [1] }))).toMatchObject({ estado: "entro", tanda: 2 });
    expect(a.enLaRed?.batches[0]).toMatchObject({ selected: a.e.tandas[0]?.elegidas, absent: [0] });
    expect(a.e.tandas[0]).toMatchObject({ grabada: true, declaradas: [0] });

    await corre(a.sale());
    expect(await corre(a.grabar())).toMatchObject({ estado: "entro", elegidas: a.e.tandas[1]?.elegidas });
    expect(a.e.tandas[1]).toMatchObject({ grabada: true, grabacion: { hash: [...red.txs.keys()].pop() } });
    expect(await corre(a.cerrar())).toMatchObject({ estado: "entro", guardado: true });
    expect(a.enLaRed?.isClosed).toBe(true);
    expect(metodos(red)).toEqual(["open", "seal", "draw", "close"]);
    expect(a.e.cierre?.hash).toBe([...red.txs.keys()].pop());
    expect(releerEvento(a.e, a.almacen)).toEqual(a.e);
  });

  it("lo que se manda ya estaba guardado, con su firma y con la hora límite contada desde la hora de la red", async () => {
    const { red, a, corre } = await poner();
    const guardados: (EventoV3 | null)[] = [];
    red.desvio = (metodo, params) => {
      if (metodo === "sendTransaction") {
        guardados.push(releerEvento(a.e, a.almacen));
        expect(guardados[0]?.pedido?.sobre).toBe(params.transaction);
      }
      return undefined;
    };
    const horaLimite = red.hora() + HORA_LIMITE_S;
    await corre(a.sellar({ premios: [1] }));
    expect(guardados.length).toBeGreaterThan(0);
    expect(guardados[0]?.pedido).toMatchObject({ tipo: "abrir", tanda: 1, horaLimite });
    // La transacción vence con el pedido: después de esa hora nadie paga por un sello que el contrato no toma.
    const tx = TransactionBuilder.fromXDR(guardados[0]?.pedido?.sobre ?? "", a.medios.red.passphrase);
    expect("timeBounds" in tx && tx.timeBounds?.maxTime).toBe(String(horaLimite));
  });

  it("si el evento de este aparato no es el de la red, no se firma nada", async () => {
    const { red, a, corre } = await conUnaTanda();
    // A este aparato le falta un nombre que la red sí tiene en la lista.
    const b = a.otro("vieja", a.quien);
    await corre(a.sellar({ premios: [1] }));
    await corre(b.sale());
    const { r, s } = await conTiempo(red, b.sellar({ premios: [3] }));
    expect(r).toMatchObject({ estado: "otro-aparato" });
    expect(s).toBeLessThan(5);
    expect(firmadas(b)).toBe(2);
    expect(b.e.pedido).toBeNull();
    // Y con la misma cantidad de tandas pero otro contenido.
    const c = a.otro("rara", a.quien);
    await corre(c.sale());
    await c.cuaderno.anotar((e) => ({ ...e, tandas: e.tandas.map((t) => (t.tanda === 2 ? { ...t, huella: "ab".repeat(32) } : t)) }));
    expect(await corre(c.sellar({ premios: [3] }))).toMatchObject({ estado: "no-cuadra", sellada: false });
    expect(firmadas(c)).toBe(2);
  });
});

describe("se corta antes de mandar", () => {
  it("un minuto sin red: sigue solo, sin otro toque, y firma una sola vez", async () => {
    const { red, a, corre } = await poner();
    const vuelve = red.reloj.ahora() + 60_000;
    red.desvio = () => (red.reloj.ahora() < vuelve ? "corte" : undefined);
    expect(await corre(a.sellar({ premios: [1] }))).toMatchObject({ estado: "entro" });
    expect(firmadas(a)).toBe(1);
    expect(tandasEnLaRed(a)).toBe(1);
  });

  it("más de cuatro minutos sin red: no se mandó nada, y se puede tocar de nuevo", async () => {
    const { red, a, corre } = await poner();
    red.desvio = () => "corte";
    expect(await corre(a.sellar({ premios: [1] }))).toMatchObject({ estado: "no-entro", motivo: "sin-red" });
    expect(firmadas(a)).toBe(0);
    conRed(red);
    expect(await corre(a.sellar({ premios: [1] }))).toMatchObject({ estado: "entro" });
  });

  it("si el navegador no deja guardar, no se manda", async () => {
    const { red, a, corre } = await poner();
    a.cuaderno = new Cuaderno(leerCuadro(a.e, GENTE.join("\n")).evento, () => Promise.resolve({ ok: false, motivo: "sin-lugar" }));
    expect(await corre(a.sellar({ premios: [1] }))).toMatchObject({ estado: "no-entro", motivo: "sin-guardar" });
    expect(mandadas(red)).toBe(0);
  });

  it("la persona dice que no, o la billetera firma otra cosa: no se manda y queda como antes", async () => {
    const { red, a, corre } = await poner();
    const con = (firmar: Firmante["firmar"]) => corre(sellarTanda(a.cuaderno, a.planear({ premios: [1] }), { ...a.medios, quien: { ...a.quien, firmar } }));
    expect(await con(() => Promise.reject(new Error("wallet-rejected")))).toMatchObject({ estado: "no-entro", motivo: "sin-firma" });
    const conOtraComision: Firmante["firmar"] = (sobre, pase) => {
      const tx = TransactionBuilder.fromXDR(sobre, pase);
      if ("innerTransaction" in tx) throw new Error("la transacción vino envuelta");
      return a.quien.firmar(TransactionBuilder.cloneFrom(tx, { fee: "7" }).build().toXDR(), pase);
    };
    expect(await con(conOtraComision)).toMatchObject({ estado: "no-entro", motivo: "sin-firma" });
    expect(mandadas(red)).toBe(0);
    expect(a.e.pedido).toBeNull();
  });

  it("una cuenta que no es de este evento, o que no existe en la red, no firma nada", async () => {
    const { red, a, corre } = await poner();
    const ajena = firmanteDeMentira("ajena");
    expect(await corre(sellarTanda(a.cuaderno, a.planear({ premios: [1] }), { ...a.medios, quien: ajena }))).toMatchObject({ motivo: "sin-permiso" });
    const nueva = firmanteDeMentira("sin saldo");
    const b = new Aparato(red, "otra", nueva, eventoDe(nueva, ["Taza"]));
    await b.escribir(GENTE);
    const { r, s } = await conTiempo(red, b.sellar({ premios: [1] }));
    expect(r).toMatchObject({ estado: "no-entro", motivo: "sin-cuenta" });
    expect(s).toBeLessThan(10);
    expect([ajena.firmadas, nueva.firmadas]).toEqual([[], []]);
  });
});

describe("se corta después de mandar", () => {
  it("la respuesta del envío se pierde y el pedido entró: es ese, sin otra firma", async () => {
    const { red, a, corre } = await poner();
    red.desvio = (metodo) => (metodo === "sendTransaction" ? "sin-respuesta" : undefined);
    expect(await corre(a.sellar({ premios: [1] }))).toMatchObject({ estado: "entro" });
    expect(firmadas(a)).toBe(1);
    expect(tandasEnLaRed(a)).toBe(1);
  });

  it("el envío no llegó: se reenvía el mismo", async () => {
    const { red, a, corre } = await poner();
    let veces = 0;
    red.desvio = (metodo) => (metodo === "sendTransaction" && ++veces <= 3 ? "corte" : undefined);
    expect(await corre(a.sellar({ premios: [1] }))).toMatchObject({ estado: "entro" });
    expect(firmadas(a)).toBe(1);
    expect(veces).toBeGreaterThan(3);
  });

  it("la red dice que lo tomó y lo pierde: se reenvía el mismo", async () => {
    let pierde = 2;
    const { a, corre } = await poner({ caracter: { laPierde: () => pierde-- > 0 } });
    expect(await corre(a.sellar({ premios: [1] }))).toMatchObject({ estado: "entro" });
    expect(firmadas(a)).toBe(1);
  });

  it("más de cuatro minutos sin red con el sello adentro: no se sabe, y al volver arranca ese sin firmar de nuevo", async () => {
    const { red, a, corre } = await poner();
    cortarDespuesDeMandar(red);
    const { r, s } = await conTiempo(red, a.sellar({ premios: [1] }));
    expect(r.estado).toBe("no-se-sabe");
    expect(s).toBeGreaterThan(HORA_LIMITE_S);
    expect(a.e.tandas).toHaveLength(0);
    expect(a.e.pedido?.hash).toBeDefined();
    // Sin red sigue sin saberse, y no se pierde el pedido.
    expect(await corre(a.seguir())).toMatchObject({ fin: { estado: "no-se-sabe" } });
    conRed(red);
    a.recargar();
    const vuelta = await conTiempo(red, a.seguir());
    expect(vuelta.r).toMatchObject({ tipo: "abrir", fin: { estado: "entro", tanda: 1, ronda: a.enLaRed?.batches[0]?.round } });
    expect(vuelta.s).toBeLessThan(5);
    expect(firmadas(a)).toBe(1);
    expect(await corre(a.seguir())).toBeNull();
  });

  it("más de cuatro minutos sin red con el sello afuera: al volver se sabe que no entró, y se toca de nuevo", async () => {
    const { red, a, corre } = await poner();
    let salio = false;
    red.desvio = (metodo) => (salio || metodo === "sendTransaction" ? ((salio = true), "corte") : undefined);
    expect((await corre(a.sellar({ premios: [1] }))).estado).toBe("no-se-sabe");
    conRed(red);
    expect(await corre(a.seguir())).toMatchObject({ fin: { estado: "no-entro", motivo: "vencida" } });
    expect(a.e.pedido).toBeNull();
    expect(await corre(a.sellar({ premios: [1] }))).toMatchObject({ estado: "entro" });
    expect(tandasEnLaRed(a)).toBe(1);
  });

  it("tocar Sortear con uno sin confirmar averigua primero ese, y no manda otro", async () => {
    const { red, a, corre } = await poner();
    const plan = a.planear({ premios: [1] });
    cortarDespuesDeMandar(red);
    expect((await corre(sellarTanda(a.cuaderno, plan, a.medios))).estado).toBe("no-se-sabe");
    conRed(red);
    expect(await corre(sellarTanda(a.cuaderno, plan, a.medios))).toMatchObject({ estado: "entro", tanda: 1 });
    expect(firmadas(a)).toBe(1);
  });
});

describe("la página se cierra a mitad", () => {
  it("con el pedido firmado y mandado: al volver se sigue ese", async () => {
    const { red, a, corre } = await poner();
    const mandado = new Promise<void>((listo) => {
      red.desvio = (metodo) => {
        if (metodo === "sendTransaction") red.reloj.en(150, listo);
        return undefined;
      };
    });
    void a.sellar({ premios: [1] });
    await corre(mandado);
    a.recargar();
    expect(await corre(a.seguir())).toMatchObject({ tipo: "abrir", fin: { estado: "entro", tanda: 1 } });
    expect(firmadas(a)).toBe(1);
    expect(tandasEnLaRed(a)).toBe(1);
  });

  it("antes de firmar: no salió nada, y se sabe en el acto", async () => {
    const { red, a, corre } = await poner({ quien: firmanteDeMentira("organizadora", { aMano: true, antes: () => new Promise(() => undefined) }) });
    void a.sellar({ premios: [1] });
    await corre(red.reloj.dormir(5_000));
    a.recargar();
    expect(a.e.pedido).toMatchObject({ tipo: "abrir" });
    const { r, s } = await conTiempo(red, a.seguir());
    // Con internet andando no se puede decir que falta la red.
    expect(r).toMatchObject({ fin: { estado: "no-entro", motivo: "no-salio" } });
    expect(s).toBe(0);
  });

  it("dos pestañas siguen el mismo pedido a la vez: un sello, y las dos lo ven", async () => {
    const { red, a, corre } = await poner();
    cortarDespuesDeMandar(red);
    void a.sellar({ premios: [1] });
    await corre(red.reloj.dormir(3_000));
    conRed(red);
    a.recargar();
    const b = new Aparato(red, "pestana", a.quien, a.e, a.almacen);
    const [x, y] = await corre(Promise.all([a.seguir(), b.seguir()]));
    expect([x?.fin.estado, y?.fin.estado]).toEqual(["entro", "entro"]);
    expect(b.e.tandas).toEqual(a.e.tandas);
    expect(tandasEnLaRed(a)).toBe(1);
  });
});

describe("dos pestañas vivas, con lo mismo guardado", () => {
  /** La compu manda y su transacción falla en un bloque. La otra pestaña abrió el mismo evento con ese pedido en camino. */
  async function dosPestanas() {
    let fallas = 1;
    const { red, a, corre } = await poner({ caracter: { falla: () => fallas-- > 0 } });
    const sello = a.sellar({ premios: [1] });
    await corre(red.reloj.dormir(1_500));
    const b = new Aparato(red, "pestana", a.quien, a.e, a.almacen);
    const primero = a.e.pedido?.hash;
    expect(primero).toBeDefined();
    return { red, a, b, corre, sello, primero, guardado: () => releerEvento(a.e, a.almacen)?.pedido?.hash };
  }

  it("una averigua tarde que el primero falló: no borra el que la otra ya armó y mandó", async () => {
    const { red, a, b, corre, sello, primero, guardado } = await dosPestanas();
    void sello;
    // La segunda transacción no entra todavía, y la pestaña vieja se queda sin red hasta que ya está guardada.
    red.olvidaEn = Infinity;
    red.desvio = (_metodo, _params, aparato) => (aparato === "pestana" && guardado() === primero ? "corte" : undefined);
    const vieja = b.seguir();
    while (guardado() === primero) await corre(red.reloj.dormir(200));
    red.caracter.entra = () => false;
    const segundo = guardado();
    expect(segundo).toBeDefined();
    // De la primera se sabe que falló, y no alcanza para decir que no quedó nada en camino.
    expect(await corre(vieja)).toMatchObject({ tipo: "abrir", fin: { estado: "no-se-sabe" } });
    expect(guardado()).toBe(segundo);
    // Se cierra la que lo mandó. Lo guardado alcanza para seguirlo, sin otra firma.
    a.recargar();
    red.caracter.entra = () => true;
    expect(await corre(a.seguir())).toMatchObject({ tipo: "abrir", fin: { estado: "entro", transaccion: { hash: segundo } } });
    expect(firmadas(a)).toBe(2);
    expect(tandasEnLaRed(a)).toBe(1);
  });

  it("una se entera primero y suelta el que falló: la otra manda el suyo igual", async () => {
    const { red, a, b, corre, sello, primero, guardado } = await dosPestanas();
    red.desvio = (_metodo, _params, aparato) => (aparato === "compu" && guardado() === primero ? "corte" : undefined);
    expect(await corre(b.seguir())).toMatchObject({ tipo: "abrir", fin: { estado: "no-entro", motivo: "rechazado" } });
    expect(guardado()).toBeUndefined();
    expect(await corre(sello)).toMatchObject({ estado: "entro", tanda: 1 });
    expect(firmadas(a)).toBe(2);
    expect(tandasEnLaRed(a)).toBe(1);
  });

  it("tocar Sortear en una con el de la otra en camino no dice que no quedó nada", async () => {
    const { red, a, corre } = await poner({ caracter: { entra: () => false } });
    const b = new Aparato(red, "pestana", a.quien, a.e, a.almacen);
    const plan = b.planear({ premios: [1] });
    void a.sellar({ premios: [1] });
    await corre(red.reloj.dormir(2_000));
    expect(a.e.pedido?.hash).toBeDefined();
    expect(await corre(sellarTanda(b.cuaderno, plan, b.medios))).toMatchObject({ estado: "no-se-sabe" });
    red.caracter.entra = () => true;
    expect(await corre(b.seguir())).toMatchObject({ tipo: "abrir", fin: { estado: "entro", tanda: 1 } });
    expect(firmadas(a)).toBe(1);
  });
});

describe("lo que rechaza la red al volver", () => {
  /** Queda un pedido que no llegó a la red, y se recarga la página. */
  async function alVolver() {
    const p = await poner();
    p.red.desvio = (metodo) => (metodo === "sendTransaction" ? "corte" : undefined);
    void p.a.sellar({ premios: [1] });
    await p.corre(p.red.reloj.dormir(2_000));
    p.a.recargar();
    conRed(p.red);
    return p;
  }

  it("un no que no va a cambiar se dice en segundos, con su motivo", async () => {
    const { red, a } = await alVolver();
    red.rechazo = "txInsufficientBalance";
    const { r, s } = await conTiempo(red, a.seguir());
    expect(r).toMatchObject({ fin: { estado: "no-entro", motivo: "rechazado", error: new Error("tx-REJECTED txInsufficientBalance") } });
    expect(s).toBeLessThan(20);
    expect(a.e.pedido).toBeNull();
  });

  it("uno solo no alcanza: si después lo toma, entra ese", async () => {
    const { red, a, corre } = await alVolver();
    let veces = 0;
    red.desvio = (metodo) => {
      if (metodo === "sendTransaction") red.rechazo = ++veces <= 2 ? "txInsufficientBalance" : null;
      return undefined;
    };
    expect(await corre(a.seguir())).toMatchObject({ fin: { estado: "entro", tanda: 1 } });
    expect(firmadas(a)).toBe(1);
  });

  it("el número usado no prueba nada: puede ser porque entró, y se espera a verlo", async () => {
    const { red, a } = await alVolver();
    red.rechazo = "txBadSeq";
    const { r, s } = await conTiempo(red, a.seguir());
    expect(r).toMatchObject({ fin: { estado: "no-entro", motivo: "vencida" } });
    expect(s).toBeGreaterThan(200);
  });
});

describe("la hora límite", () => {
  it("con el bloque que cierra justo en la hora límite no se decide: el siguiente, del mismo segundo, lo puede traer", async () => {
    const { red, a, corre } = await poner({ caracter: { entra: () => false } });
    const limite = red.hora() + HORA_LIMITE_S;
    red.olvidaEn = Infinity;
    red.caracter.bloqueMs = () => {
      const falta = limite * 1000 - red.reloj.ahora();
      return falta > 5_000 ? 5_000 : falta > 0 ? falta : red.hora() === limite ? 900 : 5_000;
    };
    let enElLimite = 0;
    red.alCerrar = (_, hora) => {
      if (hora === limite) enElLimite++;
      red.caracter.entra = () => enElLimite === 2;
    };
    const r = await corre(a.sellar({ premios: [1] }));
    expect(enElLimite).toBe(2);
    expect(r).toMatchObject({ estado: "entro", transaccion: { hora: limite } });
  });

  it("al volver justo en la hora límite tampoco se decide: puede entrar en el bloque siguiente", async () => {
    const { red, a, corre } = await poner({ caracter: { entra: () => false } });
    red.olvidaEn = Infinity;
    void a.sellar({ premios: [1] });
    await corre(red.reloj.dormir(2_000));
    a.recargar();
    const limite = a.e.pedido?.horaLimite ?? 0;
    // Un bloque cierra en la hora límite y el siguiente, en el mismo segundo.
    red.caracter.bloqueMs = () => {
      const falta = limite * 1000 - red.reloj.ahora();
      return falta > 5_000 ? 5_000 : falta > 0 ? falta : red.hora() === limite ? 900 : 5_000;
    };
    while (red.hora() < limite) await corre(red.reloj.dormir(100));
    red.caracter.entra = () => true;
    expect(await corre(a.seguir())).toMatchObject({ tipo: "abrir", fin: { estado: "entro", transaccion: { hora: limite } } });
    expect(firmadas(a)).toBe(1);
  });

  it("si nunca entra, se sabe con el primer bloque posterior", async () => {
    const { red, a } = await poner({ caracter: { entra: () => false } });
    const { r, s } = await conTiempo(red, a.sellar({ premios: [1] }));
    expect(r).toMatchObject({ estado: "no-entro", motivo: "vencida" });
    expect(s).toBeGreaterThanOrEqual(HORA_LIMITE_S);
    expect(s).toBeLessThan(HORA_LIMITE_S + 15);
    expect(firmadas(a)).toBe(1);
  });
});

describe("lo que ya no puede entrar no se espera", () => {
  it("la cuenta usó ese número en otra cosa: se arma otro igual, con la misma hora límite", async () => {
    let pierde = true;
    const { red, a } = await poner({ caracter: { laPierde: () => pierde } });
    const horas: number[] = [];
    red.desvio = (metodo) => {
      if (metodo !== "sendTransaction") return undefined;
      if (horas.length === 0) {
        red.reloj.en(6_000, () => {
          red.gastarSecuencia(a.quien.cuenta);
          pierde = false;
        });
      }
      horas.push(a.e.pedido?.horaLimite ?? 0);
      return undefined;
    };
    const { r, s } = await conTiempo(red, a.sellar({ premios: [1] }));
    expect(r.estado).toBe("entro");
    expect(s).toBeLessThan(25);
    expect(firmadas(a)).toBe(2);
    expect(new Set(horas).size).toBe(1);
    expect(tandasEnLaRed(a)).toBe(1);
  });

  it("un nodo rechaza el número porque está atrasado: se manda por el otro, con la misma firma", async () => {
    const { red, a } = await poner({ quien: firmanteDeMentira("organizadora", { aMano: true }) });
    let veces = 0;
    red.desvio = (metodo) => {
      red.rechazo = metodo === "sendTransaction" && ++veces === 1 ? "txBadSeq" : null;
      return undefined;
    };
    const { r, s } = await conTiempo(red, a.sellar({ premios: [1] }));
    expect(r.estado).toBe("entro");
    expect(veces).toBeGreaterThan(1);
    expect(firmadas(a)).toBe(1);
    expect(s).toBeLessThan(20);
  });

  it("falla por un límite de la red: se prueba de nuevo y se manda otro enseguida", async () => {
    let falla = 1;
    const { red, a } = await poner({ caracter: { falla: () => falla-- > 0 } });
    const { r, s } = await conTiempo(red, a.sellar({ premios: [1] }));
    expect(r.estado).toBe("entro");
    expect(s).toBeLessThan(20);
    expect(firmadas(a)).toBe(2);
  });

  it.each([
    [true, 1],
    [false, 6],
  ])("si falla siempre se deja de insistir (aprobando a mano: %s, firmas: %i)", async (aMano, veces) => {
    const { red, a } = await poner({ quien: firmanteDeMentira("organizadora", { aMano }), caracter: { falla: () => true } });
    const { r, s } = await conTiempo(red, a.sellar({ premios: [1] }));
    expect(r).toMatchObject({ estado: "no-entro", motivo: "rechazado" });
    expect(firmadas(a)).toBe(veces);
    expect(s).toBeLessThan(60);
    expect(a.e.pedido).toBeNull();
  });

  it("sin saldo para la comisión se dice en el acto", async () => {
    const { red, a } = await poner();
    red.rechazo = "txInsufficientBalance";
    const { r, s } = await conTiempo(red, a.sellar({ premios: [1] }));
    expect(r).toMatchObject({ estado: "no-entro", motivo: "rechazado", error: new Error("tx-REJECTED txInsufficientBalance") });
    expect(s).toBeLessThan(5);
    expect(firmadas(a)).toBe(1);
  });

  it("el contrato dice que no: se dice con su error, sin firmar", async () => {
    const { red, a } = await conUnaTanda();
    expect(red.ejecutar(cierreDeAfuera(a, []), "de-afuera")).toBeNull();
    const { r, s } = await conTiempo(red, a.sellar({ premios: [1] }));
    expect(r).toMatchObject({ estado: "no-entro", motivo: "rechazado" });
    expect("error" in r && String(r.error)).toContain("Error(Contract, #12)");
    expect(s).toBeLessThan(10);
    expect(firmadas(a)).toBe(1);
  });
});

describe("la firma que tarda, o que no llega", () => {
  /** Un firmante que contesta cuando la prueba lo dice. `suelta` contesta la ventana que quedó abierta. */
  function ventana(aMano = true) {
    const abiertas: (() => void)[] = [];
    const estado = { cuelga: false, tardaMs: 0 };
    let dormir = (_: number): Promise<void> => Promise.resolve();
    const quien = firmanteDeMentira("organizadora", { aMano, antes: () => (estado.cuelga ? new Promise<void>((listo) => abiertas.push(listo)) : dormir(estado.tardaMs)) });
    return { quien, estado, suelta: () => abiertas.forEach((listo) => listo()), con: (red: RedDeMentira) => void (dormir = red.reloj.dormir) };
  }
  const distintas = (red: RedDeMentira): number => red.mandadas.get("compu")?.size ?? 0;

  it("la ventana de una grabación quedó abierta: Sortear no la espera, y lo que se firme después no se manda", async () => {
    const v = ventana();
    const { red, a, corre } = await conUnaTanda({ quien: v.quien });
    v.estado.cuelga = true;
    const grabacion = a.grabar();
    await corre(red.reloj.dormir(5_000));
    v.estado.cuelga = false;
    const { r, s } = await conTiempo(red, a.sellar({ premios: [1] }));
    expect(r).toMatchObject({ estado: "entro", tanda: 2 });
    expect(s).toBeLessThan(10);
    expect((await corre(grabacion)).estado).toBe("cortada");
    v.suelta();
    await corre(red.reloj.dormir(30_000));
    expect(distintas(red)).toBe(2);
    expect(metodos(red)).toEqual(["open", "seal"]);
    expect(a.e.pedido).toBeNull();
  });

  it("la billetera no contesta nunca: se dice a los dos minutos, y otro toque que esperaba detrás sigue", async () => {
    const v = ventana();
    const { red, a, corre } = await poner({ quien: v.quien });
    v.estado.cuelga = true;
    const plan = a.planear({ premios: [1] });
    const primero = sellarTanda(a.cuaderno, plan, a.medios);
    await corre(red.reloj.dormir(5_000));
    v.estado.cuelga = false;
    const { r, s } = await conTiempo(red, sellarTanda(a.cuaderno, plan, a.medios));
    expect(await corre(primero)).toMatchObject({ estado: "no-entro", motivo: "sin-firma" });
    expect(r).toMatchObject({ estado: "entro", tanda: 1 });
    expect(s).toBeLessThan(130);
    v.suelta();
    await corre(red.reloj.dormir(30_000));
    expect(distintas(red)).toBe(1);
    expect(tandasEnLaRed(a)).toBe(1);
  });

  it("se firmó cuando ya no quedaba tiempo: no se manda", async () => {
    const v = ventana(false);
    const { red, a, corre } = await poner({ quien: v.quien, caracter: { entra: () => false } });
    v.con(red);
    red.olvidaEn = Infinity;
    // La primera falla a los 200 segundos, y la firma de la segunda tarda más de lo que queda.
    let fallas = 1;
    red.caracter.falla = () => fallas-- > 0;
    red.reloj.en(200_000, () => {
      red.caracter.entra = () => true;
      v.estado.tardaMs = 60_000;
    });
    expect(await corre(a.sellar({ premios: [1] }))).toMatchObject({ estado: "no-entro", motivo: "vencida" });
    expect(firmadas(a)).toBe(2);
    expect(distintas(red)).toBe(1);
    expect(a.e.pedido).toBeNull();
  });

  it("una grabación que se firmó tarde se arma otra vez, con otra hora", async () => {
    const v = ventana(false);
    const { red, a, corre } = await conUnaTanda({ quien: v.quien });
    v.con(red);
    v.estado.tardaMs = 70_000;
    red.reloj.en(60_000, () => (v.estado.tardaMs = 0));
    expect(await corre(a.grabar())).toMatchObject({ estado: "entro" });
    expect(firmadas(a)).toBe(3);
    expect(distintas(red)).toBe(2);
  });

  it("si queda poco para la hora límite no se pide la firma", async () => {
    const { red, a, corre } = await poner();
    const limite = red.hora() + HORA_LIMITE_S;
    // Se alcanza a anotar el pedido, y la red vuelve cuando quedan unos segundos.
    red.desvio = (metodo) => (metodo === "simulateTransaction" && red.hora() < limite - 5 ? "corte" : undefined);
    expect(await corre(a.sellar({ premios: [1] }))).toMatchObject({ estado: "no-entro", motivo: "vencida" });
    expect(firmadas(a)).toBe(0);
  });

  it.each([
    ["diez segundos, la ventana se abre", 10_000, "entro", 1],
    ["medio minuto, se dice que no hay red y no se abre", 30_000, "no-entro", 0],
  ] as const)("aprobando a mano, con la red cortada %s", async (_, corte, estado, firmas) => {
    const { red, a } = await poner({ quien: firmanteDeMentira("organizadora", { aMano: true }) });
    const vuelve = red.reloj.ahora() + corte;
    red.desvio = () => (red.reloj.ahora() < vuelve ? "corte" : undefined);
    const { r, s } = await conTiempo(red, a.sellar({ premios: [1] }));
    expect(r).toMatchObject(estado === "entro" ? { estado } : { estado, motivo: "sin-red" });
    expect(firmadas(a)).toBe(firmas);
    expect(s).toBeLessThan(30);
  });

  it("aprobando a mano, con una red que contesta muy lento tampoco se abre tarde", async () => {
    const { red, a, corre } = await poner({ quien: firmanteDeMentira("organizadora", { aMano: true }), caracter: { viajeMs: () => 6_000 } });
    expect(await corre(a.sellar({ premios: [1] }))).toMatchObject({ estado: "no-entro", motivo: "sin-red" });
    expect(firmadas(a)).toBe(0);
    expect(a.e.pedido).toBeNull();
  });

  it("la grabación que nadie pidió con un toque no abre la billetera, y si otra cuenta la grabó se anota", async () => {
    const { red, a, corre } = await conUnaTanda({ quien: firmanteDeMentira("organizadora", { aMano: true }) });
    expect(await corre(grabarTanda(a.cuaderno, 1, a.medios))).toMatchObject({ estado: "no-entro", motivo: "pide-aprobar" });
    expect(firmadas(a)).toBe(1);
    expect(a.e.pedido).toBeNull();
    red.ejecutar({ metodo: "draw", id: numeroDelEvento(a.e), args: { batch: 1, signature: firmaDe(BigInt(a.e.tandas[0]?.ronda ?? 0)).entera } }, "de-otra");
    expect(await corre(grabarTanda(a.cuaderno, 1, a.medios))).toMatchObject({ estado: "entro", transaccion: null });
    expect(firmadas(a)).toBe(1);
  });
});

describe("lo que se ofrece y lo que se rearma", () => {
  /** Las comisiones que se ofrecen, sin lo de los recursos. */
  function ofrecidas(red: RedDeMentira, a: Aparato): number[] {
    const comisiones: number[] = [];
    red.desvio = (metodo, params) => {
      if (metodo === "sendTransaction") comisiones.push(Number(TransactionBuilder.fromXDR(String(params.transaction), a.medios.red.passphrase).fee) - 1_000);
      return undefined;
    };
    return comisiones;
  }

  it("si la red pide más comisión se ofrece más, con un tope", async () => {
    const { red, a, corre } = await poner();
    red.rechazo = "txInsufficientFee";
    const comisiones = ofrecidas(red, a);
    expect(await corre(a.sellar({ premios: [1] }))).toMatchObject({ estado: "no-entro", motivo: "rechazado", error: new Error("tx-REJECTED txInsufficientFee") });
    expect(comisiones).toEqual([10_000, 100_000, 1_000_000]);
  });

  it("aprobando a mano se ofrece poco, y más solo si la red lo pidió y con otro toque", async () => {
    const { red, a, corre } = await poner({ quien: firmanteDeMentira("organizadora", { aMano: true }) });
    red.rechazo = "txInsufficientFee";
    const comisiones = ofrecidas(red, a);
    expect(await corre(a.sellar({ premios: [1] }))).toMatchObject({ estado: "no-entro", motivo: "red-llena" });
    expect(comisiones).toEqual([10_000]);
    expect(await corre(a.sellar({ premios: [1] }))).toMatchObject({ estado: "no-entro", motivo: "rechazado" });
    expect(comisiones).toEqual([10_000, 1_000_000]);
    red.rechazo = null;
    expect((await corre(a.sellar({ premios: [1] }))).estado).toBe("entro");
    await corre(a.sale());
    // Entró: la red ya no pide más, y se vuelve a ofrecer lo de siempre.
    expect((await corre(a.sellar({ premios: [2] }))).estado).toBe("entro");
    expect(comisiones.slice(2)).toEqual([1_000_000, 10_000]);
  });

  it.each<[string, number, (a: Aparato) => Promise<{ readonly estado: string }>, number]>([
    ["una grabación", 70_000, (a) => a.grabar(), 90],
    ["un cierre", 250_000, (a) => a.cerrar(), 280],
  ])("%s que venció sin entrar se arma otra vez, con otra hora", async (_, corte, hacer, tope) => {
    const { red, a } = await conUnaTanda();
    let sinEntrar = true;
    red.caracter.laPierde = () => sinEntrar;
    red.reloj.en(corte - 10_000, () => (sinEntrar = false));
    red.caracter.entra = () => !sinEntrar;
    // Lo que se manda de la primera después de ese rato tampoco llega: vence.
    const primera = new Set<string>();
    red.desvio = (metodo, params) => {
      if (metodo !== "sendTransaction") return undefined;
      if (primera.size === 0) primera.add(String(params.transaction));
      return primera.has(String(params.transaction)) ? "corte" : undefined;
    };
    const { r, s } = await conTiempo(red, hacer(a));
    expect(r).toMatchObject({ estado: "entro" });
    expect(firmadas(a)).toBe(3);
    expect(s).toBeLessThan(tope);
  });

  it("aprobando a mano, un cierre que venció no abre otra ventana sola", async () => {
    const { red, a } = await conUnaTanda({ quien: firmanteDeMentira("organizadora", { aMano: true }) });
    red.caracter.laPierde = () => true;
    expect((await conTiempo(red, a.cerrar())).r).toMatchObject({ estado: "no-entro", motivo: "vencida" });
    expect(firmadas(a)).toBe(2);
  });

  it("si nunca entra, el cierre no se arma para siempre", async () => {
    const { red, a } = await conUnaTanda();
    red.caracter.laPierde = () => true;
    const { r, s } = await conTiempo(red, a.cerrar());
    expect(r).toMatchObject({ estado: "no-entro", motivo: "vencida" });
    expect(s).toBeLessThan(2 * HORA_LIMITE_S + 30);
    expect(firmadas(a)).toBe(3);
    expect(a.e.pedido).toBeNull();
  });

  it("un cierre que falla cerca del final de su transacción se arma otra vez: no tiene hora límite", async () => {
    const { red, a, corre } = await conUnaTanda();
    red.olvidaEn = Infinity;
    let fallas = 1;
    red.caracter.falla = () => fallas-- > 0;
    red.caracter.entra = () => false;
    red.reloj.en(231_000, () => (red.caracter.entra = () => true));
    expect(await corre(a.cerrar())).toMatchObject({ estado: "entro" });
    expect(fallas).toBeLessThan(1);
    expect(firmadas(a)).toBe(3);
  });

  it("un bloque que cierra entre dos lecturas que salieron juntas no hace cambiar de nodo", async () => {
    const { red, a, corre } = await poner();
    // Lo que tarda el pedido de la hora alcanza para que cierre un bloque después de leer el evento.
    let lento = false;
    red.caracter.viajeMs = () => (lento ? ((lento = false), 3_000) : 100);
    let veces = 0;
    red.desvio = (metodo) => {
      if (metodo === "getLatestLedger" && ++veces === 1) lento = true;
      return undefined;
    };
    const cierra = 5_000 - (red.reloj.ahora() % 5_000);
    await corre(red.reloj.dormir(cierra + 3_000));
    const { r, s } = await conTiempo(red, a.sellar({ premios: [1] }));
    expect(r.estado).toBe("entro");
    expect(a.medios.red.rpc.ultimoCambio()).toBeNull();
    expect(veces).toBe(1);
    expect(s).toBeLessThan(10);
  });
});

describe("lo que se va diciendo", () => {
  const anotar = (a: Aparato) => {
    const pasos: Paso[] = [];
    const alPaso = (paso: Paso): void => void (pasos[pasos.length - 1] === paso || pasos.push(paso));
    return { pasos, medios: { ...a.medios, alPaso } };
  };

  it("desde el toque, también mientras espera su turno", async () => {
    const { red, a, corre } = await conUnaTanda();
    const grabacion = a.grabar();
    await corre(red.reloj.dormir(1_500));
    const { pasos, medios } = anotar(a);
    const sello = sellarTanda(a.cuaderno, a.planear({ premios: [1] }), medios);
    expect(pasos).toEqual(["en-fila", "soltando"]);
    expect((await corre(sello)).estado).toBe("entro");
    await corre(grabacion);
    expect(pasos).toEqual(["en-fila", "soltando", "armando", "firmando", "mandando", "confirmando"]);
  });

  it("si se corta la red lo dice, y al volver también", async () => {
    const { red, a, corre } = await poner();
    const { pasos, medios } = anotar(a);
    let vuelve = red.reloj.ahora() + 8_000;
    let mandado = false;
    red.desvio = (metodo) => {
      if (metodo === "sendTransaction" && !mandado) {
        mandado = true;
        vuelve = red.reloj.ahora() + 20_000;
        return "sin-respuesta";
      }
      return red.reloj.ahora() < vuelve ? "corte" : undefined;
    };
    red.caracter.entra = () => red.reloj.ahora() > vuelve + 6_000;
    red.olvidaEn = Infinity;
    expect((await corre(sellarTanda(a.cuaderno, a.planear({ premios: [1] }), medios))).estado).toBe("entro");
    expect(pasos).toEqual(["en-fila", "armando", "sin-red", "armando", "firmando", "mandando", "sin-red", "confirmando"]);
  });
});

describe("otro aparato, otra transacción", () => {
  it("el mismo pedido entró adentro de otra transacción: la propia falla, y el sello es ese", async () => {
    const { red, a, corre } = await conUnaTanda();
    let hecho = false;
    red.alCerrar = () => {
      const p = a.e.pedido;
      if (hecho || p?.hash === undefined) return;
      hecho = true;
      expect(red.ejecutar(selloDeAfuera(a, p.plan as PlanDeLaTanda, p.horaLimite), "de-otra")).toBeNull();
    };
    const r = await corre(a.sellar({ premios: [1] }));
    expect(hecho).toBe(true);
    expect(r).toMatchObject({ estado: "entro", tanda: 2, transaccion: { hash: "de-otra" } });
    expect(tandasEnLaRed(a)).toBe(2);
    expect([...red.txs.values()].map((t) => t.bien)).toEqual([true, false]);
    expect(firmadas(a)).toBe(2);
  });

  it.each([
    ["ausencias distintas", true, 1],
    ["programas distintos", false, 4],
  ])("dos aparatos sellan la misma tanda a la vez con %s: entra una, y el otro lo sabe", async (_, conAusencia, deB) => {
    const celular = firmanteDeMentira("celular");
    const { red, a, corre } = await conUnaTanda({ aparatos: [celular] }, [2, 3]);
    const b = a.otro("celular", celular);
    if (conAusencia) expect(await a.cuaderno.cambiar((e) => noEsta(e, 0))).toMatchObject({ ok: true });
    const [x, y] = await corre(Promise.all([a.sellar({ premios: [1] }), b.sellar({ premios: [deB] })]));
    expect([x.estado, y.estado].sort()).toEqual(["entro", "otro-aparato"]);
    const [gano, perdio] = x.estado === "entro" ? [a, b] : [b, a];
    const sellada = a.enLaRed?.batches[1];
    expect(sellada?.by).toBe(gano.quien.cuenta);
    expect(sellada?.absentOfPrevious).toEqual(gano.e.tandas[0]?.declaradas);
    expect(perdio.e.tandas).toHaveLength(1);
    expect(perdio.e.pedido).toBeNull();
    expect(red.txs.get(gano.e.tandas[1]?.sello.hash ?? "")?.bien).toBe(true);
    expect(tandasEnLaRed(a)).toBe(2);
  });

  describe("la red contesta que esa autorización ya se usó", () => {
    it.each(["Error(Auth, ExistingValue)", "Error(Auth, InvalidInput)"])("%s, y había entrado: se sabe leyendo el evento, sin otra firma", async (error) => {
      const { red, a, corre } = await conUnaTanda();
      red.desvio = (metodo) => {
        const p = a.e.pedido;
        if (metodo !== "simulateTransaction" || red.errorAlSimular !== null) return undefined;
        red.errorAlSimular = `HostError: ${error}`;
        expect(red.ejecutar(selloDeAfuera(a, p?.plan as PlanDeLaTanda, p?.horaLimite ?? 0), "de-otra")).toBeNull();
        return undefined;
      };
      expect(await corre(a.sellar({ premios: [1] }))).toMatchObject({ estado: "entro", tanda: 2, transaccion: { hash: "de-otra" } });
      expect(firmadas(a)).toBe(1);
      expect(tandasEnLaRed(a)).toBe(2);
    });

    it("y no había entrado: no se anuncia nada, y se dice enseguida", async () => {
      const { red, a } = await conUnaTanda();
      red.errorAlSimular = "HostError: Error(Auth, ExistingValue)";
      const { r, s } = await conTiempo(red, a.sellar({ premios: [1] }));
      expect(r).toMatchObject({ estado: "no-entro", motivo: "rechazado" });
      expect(s).toBeLessThan(10);
      expect(tandasEnLaRed(a)).toBe(1);
      expect(a.e.pedido).toBeNull();
    });
  });

  it("la tanda ya está y no se deja ver de quién es: no se anuncia, y tampoco se dice que no entró", async () => {
    const { red, a } = await conUnaTanda();
    expect(red.ejecutar(selloDeAfuera(a, a.planear({ premios: [1] }), red.hora() + HORA_LIMITE_S), "de-otra")).toBeNull();
    red.desvio = (metodo) => (metodo === "getEvents" ? "corte" : undefined);
    const { r } = await conTiempo(red, a.sellar({ premios: [1] }));
    expect(r).toMatchObject({ estado: "no-cuadra", sellada: false });
    expect(firmadas(a)).toBe(1);
    expect(a.e.tandas).toHaveLength(1);
    expect(a.e.pedido).toBeNull();
  });

  it("la tanda entró y su aviso ya salió de lo que guarda la red: no queda trabado en que no se sabe", async () => {
    const { red, a, corre } = await poner();
    cortarDespuesDeMandar(red);
    expect((await corre(a.sellar({ premios: [1] }))).estado).toBe("no-se-sabe");
    conRed(red);
    red.guarda = 20;
    a.recargar();
    expect(await corre(a.seguir())).toMatchObject({ tipo: "abrir", fin: { estado: "no-cuadra", sellada: false } });
    expect(a.e.pedido).toBeNull();
    const { r, s } = await conTiempo(red, a.sellar({ premios: [1] }));
    expect(r).toMatchObject({ estado: "no-cuadra", sellada: false });
    expect(s).toBeLessThan(5);
    expect(firmadas(a)).toBe(1);
    expect(tandasEnLaRed(a)).toBe(1);
  });

  it("con la red o el contrato de otro evento no se manda ni se da por perdido nada", async () => {
    const { red, a, corre } = await poner();
    const plan = a.planear({ premios: [1] });
    const { rpc } = a.medios.red;
    const otras = [{ ...a.medios, red: { ...a.medios.red, red: "mainnet" as const, rpc } }, { ...a.medios, red: { ...a.medios.red, contractId: numeroDelEvento(a.e) } }];
    for (const m of otras) {
      expect(await corre(sellarTanda(a.cuaderno, plan, m))).toMatchObject({ estado: "no-entro", motivo: "otra-red" });
      expect(await corre(grabarTanda(a.cuaderno, 1, m))).toMatchObject({ estado: "no-entro", motivo: "otra-red" });
      expect(await corre(cerrarEvento(a.cuaderno, m))).toMatchObject({ estado: "no-entro", motivo: "otra-red" });
    }
    expect(red.pedidos).toEqual([]);
    cortarDespuesDeMandar(red);
    expect((await corre(a.sellar({ premios: [1] }))).estado).toBe("no-se-sabe");
    conRed(red);
    const guardado = a.e.pedido;
    for (const m of otras) {
      expect(await corre(sellarTanda(a.cuaderno, plan, m))).toMatchObject({ estado: "no-se-sabe" });
      expect(await corre(seguirPedido(a.cuaderno, m))).toMatchObject({ tipo: "abrir", fin: { estado: "no-se-sabe" } });
    }
    expect(a.e.pedido).toEqual(guardado);
    expect(await corre(a.seguir())).toMatchObject({ fin: { estado: "entro" } });
  });

  it("para decir que no entró no alcanza un nodo más atrasado que lo que ya se vio", async () => {
    const { red, a, corre } = await conUnaTanda();
    red.caracter.laPierde = () => true;
    void a.sellar({ premios: [1] });
    await corre(red.reloj.dormir(1_500));
    a.apagar();
    const p = a.e.pedido as PedidoEnCurso;
    // En un bloque la cuenta usa ese número en otra cosa, y en el siguiente el mismo pedido entra en otra transacción.
    red.gastarSecuencia(a.quien.cuenta);
    const antes = red.ultimo;
    while (red.ultimo === antes) await corre(red.reloj.dormir(500));
    expect(red.ejecutar(selloDeAfuera(a, p.plan as PlanDeLaTanda, p.horaLimite), "de-otra")).toBeNull();
    red.atrasar("uno", 1);
    const conexion = red.red("otra", red.paginaNueva("otra"));
    const vista = new Vista(conexion, red.reloj);
    const como = () => corre(resolver(vista, numeroDelEvento(a.e), p, leerSobre(p.sobre ?? "", conexion.passphrase), { topeMs: 0 }));
    conexion.rpc.cambiar("al que está al día");
    await corre(vista.ultimoBloque());
    conexion.rpc.cambiar("al atrasado");
    expect((await como()).estado).toBe("no-se-sabe");
    expect(await como()).toMatchObject({ estado: "entro", tx: { hash: "de-otra" } });
  });

  it("con un nodo atrasado no se arma sobre lo viejo ni se da por perdido lo que entró", async () => {
    const { red, a } = await conUnaTanda();
    red.atrasar("uno", 9);
    const { r, s } = await conTiempo(red, a.sellar({ premios: [1] }));
    expect(r).toMatchObject({ estado: "entro", tanda: 2 });
    expect(s).toBeLessThan(120);
    expect(firmadas(a)).toBe(2);
    expect(tandasEnLaRed(a)).toBe(2);
  });

  it("si el nodo atrasado todavía no vio salir el número, se le pregunta al otro enseguida", async () => {
    const { red, a } = await conUnaTanda({ quien: firmanteDeMentira("organizadora", { aMano: true }) });
    const { bloque } = a.e.tandas[0]?.sello ?? {};
    // Está al día con el sello anterior, y nada más: por él solo habría que esperar medio minuto.
    red.atrasar("uno", red.ultimo - (bloque ?? 0));
    const { r, s } = await conTiempo(red, a.sellar({ premios: [1] }));
    expect(r).toMatchObject({ estado: "entro", tanda: 2 });
    expect(s).toBeLessThan(15);
    expect(tandasEnLaRed(a)).toBe(2);
  });

  it("lo que se escribe con el sello en camino queda para la próxima", async () => {
    const { red, a, corre } = await poner();
    const sello = a.sellar({ premios: [1] });
    await corre(red.reloj.dormir(700));
    expect(a.e.pedido).not.toBeNull();
    await a.escribir([...GENTE, "Irma"]);
    expect(await corre(sello)).toMatchObject({ estado: "entro", guardado: true });
    expect(a.e.lista.map((l) => l.nombre)).toEqual(GENTE);
    expect(a.e.llegadas).toEqual(["Irma"]);
  });
});

describe("una sola fila por cuenta", () => {
  it("la grabación que no se mandó se suelta al tocar Sortear, y el sello la graba igual", async () => {
    const { red, a, corre } = await conUnaTanda();
    const grabacion = a.grabar();
    const { r, s } = await conTiempo(red, a.sellar({ premios: [1] }));
    expect(r.estado).toBe("entro");
    expect((await corre(grabacion)).estado).toBe("cortada");
    expect(s).toBeLessThan(15);
    expect(metodos(red)).toEqual(["open", "seal"]);
    expect(a.enLaRed?.batches.map((t) => t.selected !== null)).toEqual([true, false]);
    expect(a.e.tandas[0]?.grabada).toBe(true);
  });

  it("si ya se mandó, se espera cómo terminó y recién entonces va el sello", async () => {
    const { red, a, corre } = await conUnaTanda();
    const grabacion = a.grabar();
    await corre(red.reloj.dormir(1_500));
    const sello = await corre(a.sellar({ premios: [1] }));
    expect((await corre(grabacion)).estado).toBe("entro");
    expect(sello.estado).toBe("entro");
    expect(metodos(red)).toEqual(["open", "draw", "seal"]);
    expect(firmadas(a)).toBe(3);
  });

  it("si la grabación mandada se perdió, el sello no la espera un minuto", async () => {
    let pierde = false;
    const { red, a, corre } = await conUnaTanda({ caracter: { laPierde: () => pierde } });
    pierde = true;
    const grabacion = a.grabar();
    await corre(red.reloj.dormir(1_500));
    red.reloj.en(6_000, () => (pierde = false));
    const { r, s } = await conTiempo(red, a.sellar({ premios: [1] }));
    expect((await corre(grabacion)).estado).toBe("cortada");
    expect(r.estado).toBe("entro");
    expect(s).toBeLessThan(20);
    expect(metodos(red)).toEqual(["open", "seal"]);
  });

  /** Cuánto pasa desde el toque hasta que se arma el sello, con un pedido de la grabación que no contesta nunca. */
  async function hastaArmar({ red, a, corre }: Puesta, seguir: () => Promise<{ readonly estado: string }>) {
    const grabacion = seguir();
    await corre(red.reloj.dormir(1_500));
    const desde = red.reloj.ahora();
    let armo = Infinity;
    const alPaso = (paso: Paso): void => {
      if (paso === "armando") armo = Math.min(armo, (red.reloj.ahora() - desde) / 1000);
    };
    // El sello sí tiene red. Los pedidos que ya salieron siguen sin contestar.
    red.desvio = () => undefined;
    const r = await corre(sellarTanda(a.cuaderno, a.planear({ premios: [1] }), { ...a.medios, alPaso }));
    return { r, armo, grabacion: (await corre(grabacion)).estado };
  }

  it.each([
    ["getLedgerEntries", 0.1],
    ["simulateTransaction", 0.1],
    ["sendTransaction", 7.1],
  ] as const)("si la grabación quedó colgada en %s, Sortear arranca a los %s segundos como mucho", async (cual, tope) => {
    const p = await conUnaTanda();
    p.red.desvio = (metodo) => (metodo === cual ? "nada" : undefined);
    const { r, armo, grabacion } = await hastaArmar(p, () => p.a.grabar());
    expect(armo).toBeLessThanOrEqual(tope);
    expect(grabacion).toBe("cortada");
    expect(r).toMatchObject({ estado: "entro", tanda: 2 });
    expect(p.a.e.pedido).toBeNull();
    expect(tandasEnLaRed(p.a)).toBe(2);
  });

  it("tampoco se espera más por una grabación que se estaba averiguando al volver", async () => {
    const p = await conUnaTanda();
    cortarDespuesDeMandar(p.red);
    void p.a.grabar();
    await p.corre(p.red.reloj.dormir(1_500));
    p.a.recargar();
    p.red.desvio = () => "nada";
    const { r, armo } = await hastaArmar(p, async () => (await p.a.seguir())?.fin ?? { estado: "nada" });
    expect(armo).toBeLessThanOrEqual(7.1);
    expect(r).toMatchObject({ estado: "entro", tanda: 2 });
  });

  it.each([
    ["y había entrado", undefined, ["open", "draw", "seal"]],
    ["y no había llegado", "corte", ["open", "seal"]],
  ] as const)("si se corta internet con la grabación en camino %s, hay un solo sello y la anterior queda grabada", async (_, envio, entraron) => {
    const { red, a, corre } = await conUnaTanda();
    let vuelve = Infinity;
    red.desvio = (metodo) => {
      if (red.reloj.ahora() < vuelve && vuelve !== Infinity) return "corte";
      if (metodo !== "sendTransaction" || vuelve !== Infinity) return undefined;
      vuelve = red.reloj.ahora() + 30_000;
      return envio ?? "sin-respuesta";
    };
    const grabacion = a.grabar();
    await corre(red.reloj.dormir(1_500));
    const { r, s } = await conTiempo(red, a.sellar({ premios: [1] }));
    // No se llegó a saber cómo terminó, y el sello no la espera: si había entrado, lo ve al leer el evento.
    expect((await corre(grabacion)).estado).toBe("cortada");
    expect(r.estado).toBe("entro");
    expect(s).toBeLessThan(60);
    expect(metodos(red)).toEqual(entraron);
    expect(tandasEnLaRed(a)).toBe(2);
    expect(a.e.tandas[0]?.grabada).toBe(true);
  });

  it("si la grabación entra tarde y le gana el número al sello, el sello se arma otra vez", async () => {
    const { red, a, corre } = await conUnaTanda();
    red.caracter.entra = () => false;
    const grabacion = a.grabar();
    await corre(red.reloj.dormir(1_500));
    red.reloj.en(16_000, () => (red.caracter.entra = () => true));
    const { r, s } = await conTiempo(red, a.sellar({ premios: [1] }));
    await corre(grabacion);
    expect(r.estado).toBe("entro");
    expect(s).toBeLessThan(60);
    expect(metodos(red)).toEqual(["open", "draw", "seal"]);
  });

  it("si la grabó otra cuenta, queda grabada sin firmar nada", async () => {
    const { red, a, corre } = await conUnaTanda();
    const t = a.e.tandas[0];
    expect(red.ejecutar({ metodo: "draw", id: numeroDelEvento(a.e), args: { batch: 1, signature: firmaDe(BigInt(t?.ronda ?? 0)).entera } }, "de-otra")).toBeNull();
    expect(await corre(a.grabar())).toMatchObject({ estado: "entro", elegidas: t?.elegidas, transaccion: null });
    expect(firmadas(a)).toBe(1);
    expect(a.e.tandas[0]?.grabada).toBe(true);
  });

  it("los turnos entre pestañas se piden al navegador, y si otra no lo suelta se sigue igual", async () => {
    const pedidos: string[] = [];
    const libre = { request: (nombre: string, _: unknown, f: () => Promise<unknown>) => (pedidos.push(nombre), f()) };
    expect(await new Fila(libre as never).pasar("cuenta", false, async () => 7)).toBe(7);
    expect(pedidos).toEqual(["tinkazo.envios.cuenta"]);
    await expect(new Fila(libre as never).pasar("cuenta", false, () => Promise.reject(new Error("roto")))).rejects.toThrow("roto");
    let tarde: (() => unknown) | undefined;
    const ocupado = {
      request: (_n: string, o: { signal: AbortSignal }, f: () => unknown) => {
        tarde = f;
        return new Promise((_, mal) => o.signal.addEventListener("abort", () => mal(new DOMException("corte", "AbortError"))));
      },
    };
    let veces = 0;
    expect(await new Fila(ocupado as never, 5).pasar("cuenta", false, async () => ++veces)).toBe(1);
    // Si el turno llega después, no se hace dos veces.
    await tarde?.();
    expect(veces).toBe(1);
  });
});

describe("terminar la noche", () => {
  it("con ausencias y la última sin grabar, la graba primero", async () => {
    const { red, a, corre } = await conUnaTanda({}, [2, 3]);
    await a.cuaderno.cambiar((e) => noEsta(e, 1));
    expect(await corre(a.cerrar())).toMatchObject({ estado: "entro" });
    expect(metodos(red)).toEqual(["open", "draw", "close"]);
    expect(a.enLaRed?.batches[0]?.absent).toEqual([1]);
    expect(a.e.tandas[0]?.declaradas).toEqual([1]);
  });

  it("si no se anotó la hora de la apertura, antes se lee de la red", async () => {
    const { a, corre } = await conUnaTanda();
    await a.cuaderno.cambiar((e) => {
      const { abiertoA: _, ...apertura } = e.apertura as NonNullable<EventoV3["apertura"]>;
      return { ...e, apertura };
    });
    expect(await corre(a.cerrar())).toMatchObject({ estado: "entro" });
  });

  it.each([
    ["igual, está cerrado", [], "entro"],
    ["con otras ausencias, se dice", [1], "otro-aparato"],
  ] as const)("si ya se cerró desde otro lado %s", async (_, ausencias, estado) => {
    const { red, a, corre } = await conUnaTanda({}, [2, 3]);
    await corre(a.grabar());
    expect(red.ejecutar(cierreDeAfuera(a, [...ausencias]), "de-otra")).toBeNull();
    const antes = firmadas(a);
    expect((await corre(a.cerrar())).estado).toBe(estado);
    expect(firmadas(a)).toBe(antes);
  });

  it("la respuesta del cierre se pierde: no se cierra dos veces ni se pierde", async () => {
    const { red, a, corre } = await conUnaTanda();
    cortarDespuesDeMandar(red);
    expect((await corre(a.cerrar())).estado).toBe("no-se-sabe");
    conRed(red);
    a.recargar();
    expect(await corre(a.seguir())).toMatchObject({ tipo: "cerrar", fin: { estado: "entro" } });
    expect(a.e.cierre).not.toBeNull();
    expect(firmadas(a)).toBe(2);
  });
});
