import { describe, expect, it } from "vitest";
import signatures from "../../../docs/firmas-v3.json";
import committed from "../../../docs/vectors-v3-azar.jsonl?raw";
import { QUICKNET, verifyRound } from "../drand";
import { caseLine, randomCase, readBeacons, type RandomStep, type Tally } from "./azar";
import { ERRORS } from "./constantes";

/**
 * Los eventos al azar (azar.ts). Acá se mira que el generador sea el de siempre y que llegue a todos los errores: que el
 * contrato dé lo mismo que la referencia lo comprueba `contracts/raffle-v3/src/test_azar.rs` con el mismo archivo.
 */

/** La semilla y la cantidad de docs/vectors-v3-azar.jsonl. Si cambian, el archivo se rehace con el comando de abajo. */
const SEED = "383";
const EVENTS = 34;
const REMAKE = `node scripts/azar-v3.mjs --chicos --semilla ${SEED} --eventos ${EVENTS} --salida docs/vectors-v3-azar.jsonl`;

const beacons = readBeacons(signatures);
const timeOf = (s: RandomStep): bigint => (s.open ?? s.seal ?? s.draw ?? s.close)?.time ?? 0n;

describe("protocolo v3: los eventos al azar", () => {
  it("el archivo es el de su semilla, y llega a todos los errores y a todas las comprobaciones vecinas", () => {
    const tally: Tally = new Map();
    const lines = committed.split(/\r?\n/).filter((x) => x !== "");
    expect(lines.length, REMAKE).toBe(EVENTS);
    for (let i = 0; i < EVENTS; i++) {
      const c = randomCase(SEED, i, beacons, { small: true, tally });
      // Una sola comparación con sí o no: una línea entera en el mensaje no ayuda a nadie.
      expect(caseLine(c) === lines[i], `${c.name}: si la referencia o el generador cambiaron a propósito, rehacelo con ${REMAKE}`).toBe(true);
      c.steps.reduce((before, s) => {
        expect(timeOf(s) >= before, `${c.name}: las horas no retroceden`).toBe(true);
        return timeOf(s);
      }, 0n);
    }
    for (const name of Object.keys(ERRORS)) expect([...tally.keys()].some((k) => k.endsWith(`: ${name}`)), name).toBe(true);
    // Las comprobaciones vecinas del sello, fallando las dos: si el contrato las da vuelta, da otro error.
    for (const pair of ["2 y 3", "3 y 4", "4 y 5", "5 y 6", "7 y 8", "8 y 9", "9 y 10", "10 y 11", "11 y 12", "14 y 15", "15 y 16", "16 y 17", "18 y 19"]) {
      expect(tally.has(`orden del sello: ${pair}`), pair).toBe(true);
    }
    expect(tally.has("orden del cierre: 0 y 1")).toBe(true);
    expect(tally.has("orden del cierre: 1 y 2")).toBe(true);
  });

  it("la misma semilla da el mismo evento, y otra da otro", () => {
    const [a, again, other] = [randomCase("una", 3, beacons), randomCase("una", 3, beacons), randomCase("otra", 3, beacons)].map(caseLine);
    expect(again).toBe(a);
    expect(other).not.toBe(a);
  });

  it("las firmas del archivo son de quicknet, van en orden y son de rondas distintas", () => {
    expect(signatures.chain).toBe(QUICKNET.chainHash);
    const rounds = signatures.beacons.map(([round]) => Number(round));
    expect(rounds.every((r, i) => i === 0 || r > (rounds[i - 1] as number))).toBe(true);
    // Cada evento que graba verifica las suyas. Acá, una muestra de todo el archivo.
    for (const [round, signature] of signatures.beacons.filter((_, i) => i % 24 === 0)) expect(verifyRound(Number(round), String(signature)), String(round)).toBe(true);
  });
});
