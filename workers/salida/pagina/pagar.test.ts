import { Keypair, TransactionBuilder } from "@stellar/stellar-sdk/base";
import { beforeEach, describe, expect, it } from "vitest";
import type { Llamada } from "../../../src/dolares/armar";
import { comunDe, Mundo } from "../../../src/dolares/ayuda-de-pruebas";
import { type Fuentes, quePaso } from "../../../src/dolares/leer";
import { Aparato, billeteraDeMentira, comoLaCuenta, fuentesDe, GratisDeMentira, LUGAR, nacer, ORIGEN } from "./ayuda-de-pruebas";
import { type Firmada, ponerFirma, prepararFirma } from "./firmar";
import { crearGratis, type Gratis, hayBilletera, pagarConOtra, vaASalir } from "./pagar";

const NORA = comunDe("nora"), VARIAL = Keypair.fromRawEd25519Seed(new Uint8Array(32).fill(5));
let mundo: Mundo, servicio: GratisDeMentira, f: Fuentes, gratis: Gratis, celular: Aparato, firmada: Firmada;

beforeEach(async () => {
  mundo = new Mundo(LUGAR.dolares, LUGAR.circle);
  mundo.valeLaFirma = comoLaCuenta(mundo);
  mundo.comunes.set(NORA, { numero: 1n, linea: { saldo: 0n, limite: 1n << 62n } });
  mundo.comunes.set(VARIAL.publicKey(), { numero: 40n });
  servicio = new GratisDeMentira(mundo);
  f = fuentesDe(mundo, servicio);
  gratis = crearGratis(f, LUGAR.gratis, 1);
  celular = new Aparato("celular");
  const quien = { cuenta: nacer(mundo, celular, 200_000_000n), llave: celular.llave, credencial: celular.credencial, regla: 0 };
  const l: Llamada = { que: "mandar", cuenta: quien.cuenta, a: NORA, monto: 200_000_000n };
  const p = prepararFirma(LUGAR, quien, l, { desde: mundo.bloque, vence: mundo.bloque + 60 });
  firmada = await ponerFirma(LUGAR, quien, p, celular.firmar(p.desafio), ORIGEN);
});
const llego = (): bigint | undefined => mundo.comunes.get(NORA)?.linea?.saldo;

describe("el servicio gratis", () => {
  it("lo manda, da su comprobante y no pide otra llave para el que sigue", async () => {
    const r = await gratis.mandar(firmada);
    expect(r).toEqual({ estado: "mandado", comprobante: mundo.movimientos[0]?.hash });
    expect(llego()).toBe(200_000_000n);
    await gratis.mandar(firmada);
    expect(servicio.llaves.size).toBe(1);
  });

  it("le llega solo lo firmado, y nada de quién es la persona", async () => {
    await gratis.mandar(firmada);
    expect(Object.keys(JSON.parse(servicio.recibio[0] ?? "{}"))).toEqual(["params"]);
    expect(Object.keys((JSON.parse(servicio.recibio[0] ?? "{}") as { params: object }).params)).toEqual(["func", "auth"]);
  });

  it("si la llave llegó a su tope o ya no vale, pide otra una sola vez", async () => {
    servicio.tope = 0;
    expect(await gratis.mandar(firmada)).toEqual({ estado: "no-pudo" });
    expect(servicio.llaves.size).toBe(2);
    servicio.tope = 1;
    servicio.llaves.clear();
    expect(await gratis.mandar(firmada)).toMatchObject({ estado: "mandado" });
    expect(llego()).toBe(200_000_000n);
  });

  it("caído, lleno o que dice que no, no pudo", async () => {
    for (const estado of ["caido", "lleno", "dice-que-no"] as const) {
      servicio.estado = estado;
      expect(await gratis.mandar(firmada), estado).toEqual({ estado: "no-pudo" });
    }
    expect(llego()).toBe(0n);
  });

  it("si se corta después de mandarlo, lo que dijo no importa: la red muestra que salió, y salió una sola vez", async () => {
    mundo.saldos.set(celular.cuenta, 900_000_000n);
    servicio.estado = "cortado";
    await gratis.mandar(firmada);
    expect(await quePaso(f, firmada)).toEqual({ estado: "salio", segun: 2 });
    expect(llego()).toBe(200_000_000n);
    expect(mundo.saldos.get(celular.cuenta)).toBe(700_000_000n);
  });
});

describe("preguntar si va a salir", () => {
  it("con uno que diga que sí alcanza. Si los dos dicen que no, da el motivo. Callados, no se sabe", async () => {
    expect((await vaASalir(f, firmada)).estado).toBe("si");
    mundo.servidores = [{ caido: true }, {}];
    expect((await vaASalir(f, firmada)).estado).toBe("si");
    mundo.saldos.set(celular.cuenta, 1n);
    expect(await vaASalir(f, firmada)).toEqual({ estado: "no", error: "HostError: Error(Contract, #10)" });
    mundo.servidores = [{ caido: true }, { caido: true }];
    expect(await vaASalir(f, firmada)).toEqual({ estado: "no-se-sabe" });
  });
});

describe("otra billetera", () => {
  it("lo paga, y de esa cuenta no sale nada más", async () => {
    const b = billeteraDeMentira({ cuenta: VARIAL });
    const r = await pagarConOtra(f, b, firmada);
    expect(r).toMatchObject({ estado: "mandado" });
    expect(llego()).toBe(200_000_000n);
    const t = TransactionBuilder.fromXDR(b.vio[0] ?? "", LUGAR.dolares.passphrase);
    expect("operations" in t && t.operations.map((o) => o.type)).toEqual(["invokeHostFunction"]);
  });

  it("si dijo que no, está en otra red o no tiene con qué, no se mueve nada", async () => {
    expect(await pagarConOtra(f, billeteraDeMentira({ cuenta: VARIAL, dice: "no" }), firmada)).toEqual({ estado: "no-pudo", porque: "no-quiso" });
    expect(await pagarConOtra(f, billeteraDeMentira({ cuenta: VARIAL, red: "otra" }), firmada)).toEqual({ estado: "no-pudo", porque: "otra-red" });
    expect(await pagarConOtra(f, billeteraDeMentira({ cuenta: Keypair.random() }), firmada)).toEqual({ estado: "no-pudo", porque: "sin-fondos" });
    mundo.servidores = [{ caido: true }, { caido: true }];
    expect(await pagarConOtra(f, billeteraDeMentira({ cuenta: VARIAL }), firmada)).toEqual({ estado: "no-pudo", porque: "no-se-sabe" });
    expect(llego()).toBe(0n);
  });

  it("con el reloj del aparato corrido el sobre no nace vencido: usa la hora de la red", async () => {
    const b = billeteraDeMentira({ cuenta: VARIAL });
    expect(await pagarConOtra(f, b, firmada, () => 0)).toMatchObject({ estado: "mandado" });
    const t = TransactionBuilder.fromXDR(b.vio[0] ?? "", LUGAR.dolares.passphrase);
    expect("timeBounds" in t && Number(t.timeBounds?.maxTime)).toBeGreaterThan(Date.now() / 1000);
  });

  it("si firma con otra cuenta o devuelve otra cosa, no se manda", async () => {
    expect(await pagarConOtra(f, billeteraDeMentira({ cuenta: VARIAL, firmaCon: Keypair.random() }), firmada)).toEqual({ estado: "no-pudo", porque: "no-quiso" });
    const cambia = (s: string): string => {
      const t = TransactionBuilder.fromXDR(s, LUGAR.dolares.passphrase);
      return TransactionBuilder.cloneFrom(t as never, { fee: "999999" } as never).build().toXDR();
    };
    expect(await pagarConOtra(f, billeteraDeMentira({ cuenta: VARIAL, cambia }), firmada)).toEqual({ estado: "no-pudo", porque: "no-quiso" });
    expect(mundo.pedidos.filter((p) => p.endsWith("#sendTransaction"))).toEqual([]);
  });

  it("se sabe si hay una sin molestar a nadie", async () => {
    expect(await hayBilletera(billeteraDeMentira())).toBe(true);
    expect(await hayBilletera(billeteraDeMentira({ dice: "no-esta" }))).toBe(false);
    expect(await hayBilletera({ ...billeteraDeMentira(), isConnected: () => Promise.reject(new Error("no")) })).toBe(false);
  });
});
