import { describe, expect, it } from "vitest";
import { AHORA, CONTRATO, CUENTA, planear, salDeMentira, sellar } from "../evento-v3/ayuda-de-pruebas";
import { leerCuadro, noEsta, nuevoEvento, programaDe, salioElNumero, seCerro, tandaSellada, type EventoV3 } from "../evento-v3/estado";
import { planDelCierre, planDeApertura, type PlanDeLaTanda } from "../evento-v3/plan";
import { armarRecibo } from "./armar";
import { RedDeMentira, WASM, aHex, firmaDeMentira } from "./ayuda-de-pruebas";
import { escribirRecibo, leerRecibo } from "./recibo";
import { revisarRecibo } from "./revisar";
import { sha256 } from "@noble/hashes/sha2.js";
import { hexToBytes } from "@noble/hashes/utils.js";

/** Del evento que lleva el aparato al recibo: una noche armada con el plan de la aplicación tiene que dar verde. */

const SECRETO = "cd".repeat(32);
const nuevo = (): EventoV3 => nuevoEvento({ red: "testnet", cuenta: CUENTA, contrato: CONTRATO, ahora: AHORA, programa: programaDe(["Bici", "Parlante", "Taza"], "es"), clave: "11".repeat(32), secreto: SECRETO });

/** La noche en el aparato y en la red a la vez. */
class LaNoche {
  readonly red = new RedDeMentira(100_001n, CONTRATO);
  e = nuevo();
  private hora = BigInt(AHORA / 1000);

  sellar(nombres: readonly string[], premio: number): this {
    this.e = leerCuadro(this.e, nombres.join("\n")).evento;
    const plan = planear(this.e, { premios: [premio], suplentes: 1 });
    const cuando = { time: this.hora, validUntil: this.hora + 240n };
    if (plan.tanda === 1) this.red.abrir({ ...planDeApertura(this.e, Number(this.hora)), ...cuando, first: plan.sello }, { etiquetas: plan.etiquetas });
    else this.red.sellar({ ...plan.sello, ...cuando, batch: plan.tanda, by: CUENTA, prevSignature: null }, plan.etiquetas, null);
    this.anotar(plan);
    this.sale(plan.tanda);
    return this;
  }

  private anotar(plan: PlanDeLaTanda): void {
    const tx = plan.tanda === 1 ? this.red.apertura : this.red.tandas[plan.tanda - 1]?.sello;
    const b = this.red.red.batches[plan.tanda - 1];
    if (!tx || !b) throw new Error("no entró");
    const { hash, sobre, bloque } = tx;
    const deLaApertura = plan.tanda === 1 ? { sala: this.red.sala, abiertoA: this.hora, terminaA: Number(this.hora) + 43_200 } : {};
    this.e = tandaSellada(this.e, plan, { hash, sobre, bloque, hora: Number(this.hora), ronda: b.round, ...deLaApertura });
    this.hora += 90n;
  }

  private sale(tanda: number): void {
    const firma = firmaDeMentira(tanda);
    this.red.sale(tanda, firma);
    this.e = salioElNumero(this.e, tanda, aHex(sha256(hexToBytes(firma))), firma);
  }

  cerrar(): this {
    const plan = planDelCierre(this.e);
    if (!plan.ok) throw new Error(plan.freno);
    this.red.cerrar({ by: CUENTA, time: this.hora, openedAt: BigInt(this.e.apertura?.abiertoA ?? 0), batches: this.e.tandas.length, absent: plan.cierre.absent });
    const { hash, sobre, bloque } = this.red.cierre ?? { hash: "" };
    this.e = seCerro(this.e, plan.cierre.absent, { hash, ...(sobre === undefined ? {} : { sobre }), ...(bloque === undefined ? {} : { bloque }), hora: Number(this.hora) });
    return this;
  }

  resultados(): Map<string, string> {
    const todas = [this.red.apertura, ...this.red.tandas.map((t) => t.sello), this.red.cierre];
    return new Map(todas.flatMap((t) => (t?.resultado === undefined ? [] : [[t.hash, t.resultado] as const])));
  }
}

const NOMBRES = ["Ana Quispe", "Beto Salas", "Nora Rojas", "Lía Condori", "Iván Choque"];
const oficial = { red: "testnet", contrato: CONTRATO, wasm: WASM, frase: "Red de mentira para probar recibos" };

describe("el recibo de un evento guardado en el aparato", () => {
  it("de punta a punta: el plan se sella, llega gente, alguien no estaba, se cierra, y el recibo da verde", () => {
    const n = new LaNoche().sellar(NOMBRES, 3);
    n.e = noEsta(n.e, 0) ?? n.e;
    n.sellar([...NOMBRES, "Zoe Aguilar"], 2).cerrar();
    const armado = armarRecibo(n.e, { salDe: salDeMentira, wasm: WASM, resultados: n.resultados() });
    if (!armado.ok) throw new Error(armado.porque);
    // La tanda 1 se selló al abrir, y no repite su transacción. La sal va solo donde llegó gente.
    expect(armado.recibo.tandas.map((t) => [t.sello === null, t.sal])).toEqual([
      [true, null],
      [false, salDeMentira(2)],
    ]);
    const leido = leerRecibo(JSON.parse(JSON.stringify(escribirRecibo(armado.recibo))));
    expect(leido).toEqual(armado);
    const r = revisarRecibo(armado.recibo, n.red.testigos({ oficiales: [oficial] }));
    expect(r).toMatchObject({ color: "verde", problemas: [], faltas: [], evento: { sala: 100_001n, salaProbada: true } });
    expect(r.avisos).toMatchObject([{ tipo: "ausencia", tanda: 1, motivo: "no-estaba" }]);
    expect(r.tandas.map((t) => t.premios.map((p) => p.nombre))).toEqual([["Taza"], ["Parlante"]]);
  });

  it("el secreto del evento no va nunca", () => {
    const n = new LaNoche().sellar(NOMBRES, 3).sellar([...NOMBRES, "Zoe Aguilar"], 2);
    const armado = armarRecibo(n.e, { salDe: salDeMentira });
    expect(armado.ok && JSON.stringify(escribirRecibo(armado.recibo))).not.toContain(SECRETO);
  });

  it("con otra sal no se arma: daría rojo", () => {
    const n = new LaNoche().sellar(NOMBRES, 3).sellar([...NOMBRES, "Zoe Aguilar"], 2);
    expect(armarRecibo(n.e, { salDe: () => "5b".repeat(32) })).toEqual({ ok: false, porque: "sal-distinta", tanda: 2 });
  });

  it("sin nada sellado no hay recibo, y con lo que falta se arma igual", () => {
    expect(armarRecibo(nuevo(), { salDe: salDeMentira })).toEqual({ ok: false, porque: "sin-sellar" });
    const e = leerCuadro(nuevo(), NOMBRES.join("\n")).evento;
    const armado = armarRecibo(sellar(e, planear(e, { premios: [3] })), { salDe: salDeMentira });
    expect(armado).toMatchObject({ ok: true, recibo: { sala: 100_001n, cierre: null, tandas: [{ sello: null, firma: null, etiquetas: ["3. Taza"], sal: null }] } });
  });
});
