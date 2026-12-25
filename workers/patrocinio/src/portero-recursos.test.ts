// El portero paga lo que dice la simulación: lo que declara la transacción se compara antes de reservar. Y cada sorteo tiene un tope de `draw` fallidos.
import { Keypair, SorobanDataBuilder, nativeToScVal, xdr } from "@stellar/stellar-sdk/base";
import { beforeEach, describe, expect, it } from "vitest";
import deployments from "../../../src/stellar/deployments.json";
import { type Variante, armar, conRecursos } from "./armar";
import { leerConfig } from "./config";
import { Cupos } from "./cupos";
import { claveDeDato } from "./llave/crear-prueba";
import type { Consulta, CuentaEnRed, Envio, Red, Simulacion } from "./red";
import { ESPERA_RECONCILIAR_MS, Portero, VENTANA_DE_FALLOS_MS, firmanteDe } from "./servicio";
import { sqlDePrueba } from "./sqlite-prueba";

const CONTRATO = deployments.testnet.contractId;
const dato = (nombre: string, id: bigint): xdr.LedgerKey => claveDeDato(CONTRATO, xdr.ScVal.scvVec([nativeToScVal(nombre, { type: "symbol" }), nativeToScVal(id, { type: "u64" })]));
const INSTANCIA = claveDeDato(CONTRATO);
const sorteo = (id: bigint) => dato("Raffle", id);
/** Lo que usa un `draw`, como lo contesta la red: el sorteo y su resultado, y la instancia del contrato para leer. */
const LEE = [INSTANCIA];
const escribeElDraw = (id = 1n) => [sorteo(id), dato("Draw", id)];
const RECURSOS: [number, number, number] = [20_000_000, 400, 1_000];
const MINIMO = 40_000;

const datosDe = (o: { lee?: xdr.LedgerKey[]; escribe?: xdr.LedgerKey[]; recursos?: [number, number, number]; archivadas?: number[] } = {}): string => {
  const d = new SorobanDataBuilder().setResourceFee(MINIMO).setReadOnly(o.lee ?? LEE).setReadWrite(o.escribe ?? escribeElDraw()).setResources(...(o.recursos ?? RECURSOS)).build();
  if (!o.archivadas) return d.toXDR("base64");
  const ext = xdr.SorobanTransactionDataExt.resourceExt(new xdr.SorobanResourcesExtV0({ archivedSorobanEntries: o.archivadas }));
  return new xdr.SorobanTransactionData({ ext, resources: d.resources, resourceFee: d.resourceFee }).toXDR("base64");
};

class RedFalsa implements Red {
  /** Lo que contesta cada simulación, en orden. La última se repite. */
  simulaciones: Simulacion[] = [{ ok: true, minResourceFee: MINIMO, datos: datosDe() }];
  simuladas = 0;
  enviadas = 0;
  consultas = new Map<string, Consulta>();
  async simular(): Promise<Simulacion> {
    return this.simulaciones[Math.min(this.simuladas++, this.simulaciones.length - 1)] as Simulacion;
  }
  async leerCuenta(): Promise<CuentaEnRed | null> {
    return null;
  }
  async enviar(): Promise<Envio> {
    this.enviadas++;
    return { status: "PENDING" };
  }
  async consultar(hash: string): Promise<Consulta> {
    return this.consultas.get(hash) ?? { status: "NOT_FOUND" };
  }
}

let ahora: number;
let red: RedFalsa;
let cupos: Cupos;
let portero: Portero;
let esperas: number[];
let anotado: unknown[][];
let secuencia = 100;
const ana = Keypair.random();
const nora = Keypair.random();

beforeEach(async () => {
  ahora = Date.now();
  red = new RedFalsa();
  cupos = new Cupos(sqlDePrueba());
  esperas = [];
  anotado = [];
  const cfg = leerConfig({ RED: "testnet", CUENTAS_PRUEBA: `${ana.publicKey()},${nora.publicKey()}` });
  portero = new Portero(cfg, cupos, red, await firmanteDe(Keypair.random().secret()), Keypair.random().publicKey(), () => ahora, undefined, (...a) => void anotado.push(a), null, null, undefined, undefined, undefined, undefined, async (ms) => void esperas.push(ms));
});

/** Una transacción como la arma el sitio: con lo que dijo su simulación. */
const tx = (v: Partial<Variante> = {}) => armar({ contrato: CONTRATO, firmante: ana, metodo: "draw", resourceFee: MINIMO, lee: LEE, escribe: escribeElDraw(v.raffleId), recursos: RECURSOS, secuencia: String(++secuencia), ventanaS: Math.round((ahora - Date.now()) / 1000) + 240, ...v });
const usados = (k = ana) => cupos.consultar(k.publicKey(), ahora, { maxSellos: 20, maxSorteos: 40 });
const rechaza = async (v: Partial<Variante>, detalle: string) => {
  expect(await portero.procesar(tx(v).xdr), detalle).toEqual({ estado: 400, cuerpo: { motivo: "recursos", detalle } });
  expect([red.enviadas, usados().sorteos, usados().sellos, cupos.gastoDeLaVentana(ahora)]).toEqual([0, 0, 0, 0]);
};

describe("lo que declara un draw contra lo que dice la simulación", () => {
  it("el del sitio pasa, también si entre las dos simulaciones cambiaron un poco los números", async () => {
    expect((await portero.procesar(tx().xdr)).estado).toBe(200);
    for (const [recursos, resourceFee] of [[[19_600_000, 400, 1_000], 39_200], [[25_000_000, 500, 1_250], 50_000]] as const) {
      expect((await portero.procesar(tx({ recursos: [...recursos], resourceFee }).xdr)).estado, String(resourceFee)).toBe(200);
    }
    expect(red.enviadas).toBe(3);
  });

  it("si le falta una entrada que la simulación usó, de lectura o de escritura, no se paga", async () => {
    await rechaza({ lee: [] }, "huella");
    await rechaza({ escribe: [sorteo(1n)] }, "huella");
    await rechaza({ escribe: escribeElDraw(2n) }, "huella");
    // Una que se escribe y se declaró solo de lectura falta igual.
    await rechaza({ lee: [...LEE, sorteo(1n)], escribe: [dato("Draw", 1n)] }, "huella");
  });

  it("con una sola entrada de más tampoco se paga: la red la cuenta aunque el contrato no la toque", async () => {
    const cuenta = xdr.LedgerKey.account(new xdr.LedgerKeyAccount({ accountId: ana.xdrAccountId() }));
    await rechaza({ lee: [...LEE, cuenta] }, "huella");
    await rechaza({ lee: [...LEE, sorteo(7n)] }, "huella");
    await rechaza({ escribe: [...escribeElDraw(), sorteo(7n)] }, "huella");
    // Una que solo se lee, declarada para escribir, suma sus bytes a lo escrito.
    await rechaza({ lee: [], escribe: [...escribeElDraw(), INSTANCIA] }, "huella");
    // En otro orden son las mismas.
    expect((await portero.procesar(tx({ escribe: escribeElDraw().reverse() }).xdr)).estado).toBe(200);
  });

  it("instrucciones, bytes o monto por encima del margen no se pagan", async () => {
    await rechaza({ recursos: [25_000_001, 400, 1_000] }, "instrucciones");
    await rechaza({ recursos: [20_000_000, 501, 1_000] }, "bytes");
    await rechaza({ recursos: [20_000_000, 400, 1_251] }, "bytes");
    await rechaza({ resourceFee: 50_001 }, "monto");
  });

  it("lo que declara tiene que alcanzar: un 2 % menos en instrucciones y monto, y ni un byte menos", async () => {
    await rechaza({ recursos: [19_599_999, 400, 1_000] }, "instrucciones");
    await rechaza({ recursos: [18_000_000, 400, 1_000] }, "instrucciones");
    await rechaza({ recursos: [20_000_000, 399, 1_000] }, "bytes");
    await rechaza({ recursos: [20_000_000, 400, 999] }, "bytes");
    await rechaza({ resourceFee: 39_199 }, "monto");
  });

  it("cada no queda anotado con su motivo y su detalle, sin la cuenta ni el sorteo", async () => {
    await rechaza({ recursos: [20_000_000, 400, 999] }, "bytes");
    red.simulaciones = [{ ok: true, minResourceFee: MINIMO, datos: datosDe({ archivadas: [0] }) }];
    await portero.procesar(tx().xdr);
    expect(anotado).toEqual([
      ["no-se-paga", { motivo: "recursos", detalle: "bytes", metodo: "draw" }],
      ["no-se-paga", { motivo: "no-permitida", detalle: "entradas-archivadas", metodo: "draw" }],
    ]);
  });

  it("con algo archivado que la transacción no restaura, no se paga", async () => {
    red.simulaciones = [{ ok: true, minResourceFee: MINIMO, datos: datosDe({ archivadas: [0] }) }];
    expect(await portero.procesar(tx().xdr)).toEqual({ estado: 400, cuerpo: { motivo: "no-permitida", razon: "restaurar", detalle: "entradas-archivadas" } });
    expect(red.enviadas).toBe(0);
  });

  it("una simulación sin los recursos, o que no se entienden, es la red que no contestó: 502 y nada reservado", async () => {
    for (const datos of [undefined, "no-es-xdr"]) {
      red.simulaciones = [{ ok: true, minResourceFee: MINIMO, ...(datos ? { datos } : {}) }];
      expect(await portero.procesar(tx().xdr)).toEqual({ estado: 502, cuerpo: { motivo: "red", detalle: "simulacion" } });
    }
    expect([red.enviadas, usados().sorteos]).toEqual([0, 0]);
  });
});

describe("lo mismo en un sello", () => {
  const sello = (id: bigint, v: Partial<Variante> = {}) => tx({ metodo: "seal", lee: [], escribe: [INSTANCIA, sorteo(id)], ...v });
  const simula = (id: bigint): Simulacion => ({ ok: true, minResourceFee: MINIMO, datos: datosDe({ lee: [], escribe: [INSTANCIA, sorteo(id)] }) });

  it("el del sitio pasa, y con los recursos inflados no", async () => {
    red.simulaciones = [simula(5n)];
    expect((await portero.procesar(sello(5n).xdr)).estado).toBe(200);
    // El sitio simula antes de poner el permiso de la cuenta, y esa simulación puede sumar lo que cuesta comprobar una firma.
    expect((await portero.procesar(sello(5n, { recursos: [25_400_000, 400, 1_000] }).xdr)).estado).toBe(200);
    // Lo que suma el permiso es para arriba: para abajo, lo mismo que en un draw.
    for (const recursos of [[25_400_001, 400, 1_000], [19_599_999, 400, 1_000]] as [number, number, number][]) {
      expect(await portero.procesar(sello(5n, { recursos }).xdr)).toEqual({ estado: 400, cuerpo: { motivo: "recursos", detalle: "instrucciones" } });
    }
    expect(red.enviadas).toBe(2);
    expect(esperas).toEqual([]);
  });

  it("si el nodo venía atrasado y otro sello corrió el número, se simula otra vez antes de decir que no", async () => {
    red.simulaciones = [simula(5n), simula(6n)];
    expect((await portero.procesar(sello(6n).xdr)).estado).toBe(200);
    expect([red.simuladas, esperas.length]).toEqual([2, 1]);
  });

  it("si sigue sin coincidir, no se paga: habría fallado en la red", async () => {
    red.simulaciones = [simula(6n)];
    expect(await portero.procesar(sello(5n).xdr)).toEqual({ estado: 400, cuerpo: { motivo: "recursos", detalle: "huella" } });
    expect([red.simuladas, red.enviadas, usados().sellos]).toEqual([2, 0, 0]);
  });

  it("el mismo sello pedido dos veces a la vez es uno solo: el segundo no dice que no a uno que se está pagando", async () => {
    // El nodo que contesta al segundo ya vio otro sello, y el del primero todavía no.
    red.simulaciones = [simula(5n), simula(6n)];
    const { xdr: pedido } = sello(5n);
    const [uno, dos] = await Promise.all([portero.procesar(pedido), portero.procesar(pedido)]);
    expect([uno.estado, dos]).toEqual([200, uno]);
    expect([red.simuladas, red.enviadas, usados().sellos]).toEqual([1, 1, 1]);
    // Pedido después, sigue siendo el que se pagó, aunque la simulación ya no cuadre.
    expect((await portero.procesar(pedido)).estado).toBe(200);
    expect([red.simuladas, usados().sellos]).toEqual([1, 1]);
  });

  it("sin el permiso de la cuenta no se paga, y ni se simula", async () => {
    red.simulaciones = [simula(5n)];
    expect(await portero.procesar(sello(5n, { sinAutorizacion: true }).xdr)).toEqual({ estado: 400, cuerpo: { motivo: "no-permitida", razon: "no-permitida", detalle: "sin-autorizacion" } });
    expect(red.simuladas).toBe(0);
  });
});

describe("el tope de draw fallidos de un sorteo", () => {
  /** Manda uno y la red lo cierra como falla. */
  const falla = async (v: Partial<Variante> = {}) => {
    const t = tx(v);
    expect((await portero.procesar(t.xdr)).estado).toBe(200);
    red.consultas.set(t.hash, { status: "FAILED", feeCharged: 30_000 });
    ahora += ESPERA_RECONCILIAR_MS + 1_000;
    await portero.reconciliar();
  };

  it("después de tres que fallaron, el cuarto no se paga ni se cuenta. Otro sorteo sigue", async () => {
    for (let i = 0; i < 3; i++) await falla();
    const simuladas = red.simuladas;
    expect(await portero.procesar(tx().xdr)).toEqual({ estado: 429, cuerpo: { motivo: "muchos-fallos" } });
    expect([red.enviadas, red.simuladas, usados().sorteos]).toEqual([3, simuladas, 3]);
    red.simulaciones = [{ ok: true, minResourceFee: MINIMO, datos: datosDe({ escribe: escribeElDraw(2n) }) }];
    expect((await portero.procesar(tx({ raffleId: 2n }).xdr)).estado).toBe(200);
  });

  it("pasados unos minutos se puede volver a probar, como dice el aviso: ningún sorteo queda frenado", async () => {
    for (let i = 0; i < 3; i++) await falla();
    expect((await portero.procesar(tx().xdr)).estado).toBe(429);
    ahora += VENTANA_DE_FALLOS_MS;
    expect((await portero.procesar(tx().xdr)).estado).toBe(200);
  });

  it("muchos a la vez, sin saber todavía cómo terminan, tampoco pasan de tres", async () => {
    const todos = await Promise.all(Array.from({ length: 8 }, () => portero.procesar(tx().xdr)));
    expect(todos.map((x) => x.estado).sort()).toEqual([200, 200, 200, 429, 429, 429, 429, 429]);
    expect(red.enviadas).toBe(3);
  });

  it("los que nunca entraron y ya vencieron no cuentan, y reenviar el mismo tampoco", async () => {
    for (let i = 0; i < 3; i++) {
      const t = tx();
      expect((await portero.procesar(t.xdr)).estado).toBe(200);
      expect((await portero.procesar(t.xdr)).estado).toBe(200);
    }
    ahora += 300_000;
    expect((await portero.procesar(tx().xdr)).estado).toBe(200);
  });

  it("lo que falló otra cuenta no frena a nadie más: cada una se frena solo a sí misma", async () => {
    for (let i = 0; i < 3; i++) await falla({ firmante: nora });
    anotado = [];
    expect((await portero.procesar(tx({ firmante: nora }).xdr)).estado).toBe(429);
    expect(anotado).toEqual([["no-se-paga", { motivo: "muchos-fallos", metodo: "draw" }]]);
    expect((await portero.procesar(tx().xdr)).estado).toBe(200);
  });
});

it("la red de mentira de las demás pruebas contesta con los recursos de la misma transacción", () => {
  const t = tx();
  expect(conRecursos({ ok: true, minResourceFee: 1 } as Simulacion, t.xdr)).toMatchObject({ datos: datosDe() });
});
