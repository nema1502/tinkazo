import { expect, it } from "vitest";
import { calculate, periods, type Data } from "./calculos";
import { example, end } from "./ejemplo";

it("parte ambos períodos en consultas UTC inclusivas sin repetir días", () => {
  expect(periods("2024-03-01", 90).queries).toEqual([
    { desde: "2023-09-04", hasta: "2023-12-04" },
    { desde: "2023-12-05", hasta: "2024-03-01" },
  ]);
  expect(periods("2024-03-01", 7).current.at(-2)).toBe("2024-02-29");
  expect(() => periods("2025-02-29", 30)).toThrow();
});

it("un período sin cobertura no da ceros", () => {
  const blank: Data = { counter: null, gate: null, room: null, chain: null };
  const result = calculate(blank, end, 7);
  expect(result.metrics.visits.total).toBeNull();
  expect(result.groups.steps).toBeNull();
  expect(result.funnel.every(step => step.ratio === null)).toBe(true);
});

it("suma n por alcance, sin convertir navegadores diarios en únicos del período", () => {
  const data = example();
  const result = calculate(data, end, 7);
  const { metrics, groups } = result;
  const rows = data.counter!.rows.filter(r => result.current.includes(r.dia));
  const visits = rows.filter(r => r.e === "visita").reduce((s, r) => s + r.n, 0);
  expect(metrics.visits).toMatchObject({ total: visits, scope: "general" });
  expect(metrics.browserDays.total).toBe(visits - 7 * 5);
  expect(metrics.connected.total).toBe(70);
  expect(groups.accounts).toEqual({ google: 56, email: 14 });
  expect(groups.legacyAccounts).toEqual({ google: 7 });
  expect(groups.sources).toEqual({ aula: 56, unknown: 14 });
  expect(groups.sealSources).toEqual({ home: 35 });
  expect(groups.channels).toEqual({ qr: 14 });
  expect(groups.generalChannels).toEqual({ short: 21 });
  expect(groups.steps?.lista).toBe(42);
  expect(groups.sealErrors).toEqual({ offline: 14 });
  expect(groups.drawErrors).toEqual({ busy: 7 });
  expect(metrics.practice.total).toBe(35);
  expect(metrics.paid.total).toBe(14);
  expect(metrics.chain.total).toBe(21);
  expect(metrics.signups.total).toBe(49);
  expect(result.funnel.map(step => step.count)).toEqual([visits, 70, 105, 35, 21, 14]);
  expect(result.funnel[2]?.ratio).toBe(1.5);
  const test = calculate(data, end, 7, "testnet");
  expect(test.metrics.connected.total).toBe(28);
  expect(test.metrics.paid.total).toBeNull();
  expect(test.groups.steps).toBeNull();
  expect(test.groups.channels).toEqual({ video: 7 });
});

it("cuenta todas las primeras visitas diarias, pero no las repetidas", () => {
  const data = example();
  const counter = data.counter!;
  counter.rows = ["nuevo", "mes", "semana", "dia", "otra"].map(navegador => ({
    dia: end, e: "visita", n: 2, p: { pagina: "evento", navegador },
  }));
  const { metrics, funnel, groups } = calculate(data, end, 7);
  expect(metrics.visits.total).toBe(10);
  expect(metrics.browserDays.daily).toEqual([0, 0, 0, 0, 0, 0, 8]);
  expect(groups.accounts).toEqual({});
  expect(funnel[1]?.ratio).toBe(0);
  expect(funnel[2]?.ratio).toBeNull();
});

it("un tramo sin visitas no borra las conexiones ni inventa ceros", () => {
  const data = example();
  const counter = data.counter!;
  counter.visitDays = counter.days.slice(0, -1);
  counter.rows = counter.rows.filter(row => row.dia !== end || row.e !== "visita");
  const { metrics } = calculate(data, end, 7);
  expect(metrics.visits.daily.at(-1)).toBeNull();
  expect(metrics.visits.previous).toBe(280);
  expect(metrics.browserDays.total).toBeNull();
  expect(metrics.connected.total).toBe(70);
});

it("un hueco solo en el período anterior no invalida el actual", () => {
  const data = example();
  data.counter!.days.shift();
  const { metrics } = calculate(data, end, 90);
  expect(metrics.connected).toMatchObject({ total: 900, previous: null, change: null });
  expect(metrics.signups.change).toBeCloseTo(-0.3);
});

it("distingue días cubiertos sin actividad, huecos e inicio de cada medición", () => {
  const data = example();
  const counter = data.counter!;
  counter.rows = counter.rows.filter(r => r.dia === end);
  const { metrics } = calculate(data, end, 30);
  expect(metrics.visits.previous).toBe(0);
  expect(metrics.visits.change).toBeNull();
  expect(metrics.connected.daily[0]).toBe(0);
  counter.days.pop();
  const gap = calculate(data, end, 30);
  expect(gap.metrics.visits.daily.at(-1)).toBeNull();
  expect(gap.metrics.visits.total).toBeNull();
  expect(gap.groups.accounts).toBeNull();
  expect(gap.metrics.paid.total).toBe(60);
  counter.days.push(end);
  counter.since.networkAccounts = end;
  const late = calculate(data, end, 7);
  expect(late.metrics.connected.total).toBeNull();
  expect(late.metrics.legacyAccounts.total).toBe(1);
  expect(late.groups.sources).toBeNull();
  counter.since.visita = end;
  expect(calculate(data, end, 7).metrics.visits).toMatchObject({ since: end, total: null });
});

it("no completa sumas parciales ni pierde las otras fuentes si cae el portero", () => {
  const data = example();
  const gate = data.gate!.mainnet!;
  delete gate.draws!.days[end];
  const result = calculate(data, end, 90);
  expect(result.metrics.paid.total).toBeNull();
  expect(result.metrics.registered.change).toBe(0.5);
  data.gate = null;
  const { metrics } = calculate(data, end, 90);
  expect(metrics.registered.total).toBeNull();
  expect(metrics.connected.total).toBe(900);
});
