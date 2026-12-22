import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { arrivalsHash, drawHash, eventNumber, replay } from "./rehacer-v3.mjs";

const read = (path) => readFileSync(path, "utf8");
const vectors = JSON.parse(read("docs/vectors-v3.json"));
const FOLDER = "contracts/raffle-v3/noches";
const nights = readdirSync(FOLDER).flatMap((f) => JSON.parse(read(`${FOLDER}/${f}`)));
const random = read("docs/vectors-v3-azar.jsonl").split(/\r?\n/).filter((l) => l !== "").map((l) => JSON.parse(l));
const signatures = new Map(vectors.beacons.map((b) => [b.round, b.signature_uncompressed]));
const run = (events) => {
  const all = events.map((e) => replay(e, (round) => signatures.get(round)));
  return { problems: all.flatMap((r) => r.problems), compared: all.reduce((n, r) => n + r.compared, 0) };
};
const copy = (x) => JSON.parse(JSON.stringify(x));

describe("la tercera cuenta del protocolo v3", () => {
  it("no importa nada del proyecto ni de afuera, solo lo que trae Node", () => {
    const from = [...read("scripts/rehacer-v3.mjs").matchAll(/ from "([^"]+)"/g)].map((m) => m[1]);
    expect(from.length).toBeGreaterThan(2);
    expect(from.filter((x) => !x.startsWith("node:"))).toEqual([]);
  });

  it("da lo mismo que el contrato y la referencia en los casos, en las noches y en los eventos al azar", () => {
    for (const [events, least] of [[vectors.events, 80], [nights, 120], [random, 30]]) {
      const r = run(events);
      expect(r.problems).toEqual([]);
      expect(r.compared).toBeGreaterThanOrEqual(least);
    }
  });

  it("rehace el número de cada evento, la huella de quienes llegan y la huella con que se elige", () => {
    for (const c of vectors.arrivals) expect(arrivalsHash(c.names, c.salt).toString("hex")).toBe(c.add_hash);
    for (const c of vectors.draw_hash) {
      const id = eventNumber(c.organizer, c.key, c.durable ? 2 : 0);
      expect(id.toString("hex")).toBe(c.event_id);
      expect(drawHash(id, c.batch, Buffer.from(c.commitment, "hex")).toString("hex")).toBe(c.draw_hash);
    }
  });

  it("nota un elegido cambiado, otra clave y otra lista", () => {
    const night = nights.find((n) => n.name === "charla");
    const broken = [
      (n) => n.steps.find((s) => s.expect.selected).expect.selected.reverse(),
      (n) => (n.steps[0].open.key = "ab".repeat(32)),
      (n) => (n.steps.find((s) => s.seal).seal.add_hash = "ab".repeat(32)),
      (n) => n.final.batches[0].used.reverse(),
    ];
    for (const change of broken) {
      const n = copy(night);
      change(n);
      expect(run([n]).problems.length, String(change)).toBeGreaterThan(0);
    }
  });
});
