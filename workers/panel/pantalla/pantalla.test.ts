// @vitest-environment jsdom
import { expect, it, vi } from "vitest";
import { mountPanel } from "./pantalla";
import { end, example, mountDemo } from "./ejemplo";
import { csv } from "./csv";
import * as files from "./csv";

it("abre en Oficial y actualiza las tablas y el CSV al cambiar red y período", () => {
  const root = document.createElement("div");
  mountDemo(root);
  const [network, days] = root.querySelectorAll("select");
  expect(network!.labels![0]?.textContent).toContain("Red");
  expect(days!.labels![0]?.textContent).toContain("Período");
  expect(network!.value).toBe("mainnet");
  expect(root.querySelectorAll("article")).toHaveLength(6);
  expect(root.textContent).toContain("Cuenta oficial");
  expect(root.textContent).toContain("General");
  expect(root.querySelectorAll("svg")).toHaveLength(3);
  network!.value = "testnet";
  network!.dispatchEvent(new Event("change"));
  days!.value = "90";
  days!.dispatchEvent(new Event("change"));
  expect(root.textContent).not.toContain("Cuenta oficial");
  expect(root.querySelectorAll("article")[1]?.textContent).toContain("360");
  expect(root.querySelector("details details tbody")?.children).toHaveLength(90);
  const save = vi.spyOn(files, "download").mockImplementation(() => {});
  root.querySelector("button")!.click();
  const [rows, name] = save.mock.calls[0]!;
  save.mockRestore();
  expect(name).toContain("testnet");
  expect(rows).toContainEqual(expect.arrayContaining(["Prueba", "Cuentas conectadas", "Total", 360]));
  expect(rows).toContainEqual(expect.arrayContaining([end, "General", "Visitas", "Por día"]));
  expect(rows.every(row => row.length === 9 && !row.includes("Oficial"))).toBe(true);
});

it("identifica el ejemplo incluso al montar directamente y al bajar el CSV", () => {
  const root = document.createElement("div");
  mountPanel(root, example(), end, "en");
  expect(root.querySelector("h1")?.textContent).toContain("Example");
  const save = vi.spyOn(files, "download").mockImplementation(() => {});
  root.querySelector("button")!.click();
  const [, name] = save.mock.calls[0]!;
  save.mockRestore();
  expect(name).toContain("example");
  mountPanel(root, { counter: null, gate: null, chain: null, room: null }, end, "en");
  expect(root.querySelector("h1")?.textContent).toBe("Metrics");
  expect(root.querySelector("article")?.textContent).toContain("No data");
});

it("en inglés deja un hueco en el gráfico y no interpreta los datos como HTML", () => {
  const data = example();
  data.gate = null;
  data.counter!.days.splice(-3, 1);
  const root = document.createElement("div");
  mountPanel(root, data, end, "en");
  expect(root.querySelector("article")?.textContent).toContain("No data");
  expect(root.querySelector("svg path")?.getAttribute("d")?.match(/M/g)).toHaveLength(2);
  expect(root.querySelectorAll("article")[2]?.textContent).toContain("No data");
  expect(root.textContent).not.toMatch(/NaN|Infinity/);
  data.counter!.days.push("2026-12-18");
  data.counter!.rows.push({ e: "draw_failed", p: { network: "mainnet", error: "<img src=x>" }, n: 1, dia: end });
  mountPanel(root, data, end, "en");
  expect(root.querySelector("img")).toBeNull();
});

it("un período vacío deja los gráficos sin dato y un anterior en cero no inventa porcentajes", () => {
  const root = document.createElement("div");
  mountPanel(root, { counter: null, gate: null, chain: null, room: null }, end);
  for (const chart of root.querySelectorAll("figure")) expect(chart.textContent).toContain("Sin dato");
  const data = example();
  data.counter!.rows = data.counter!.rows.filter(row => row.dia === end);
  mountPanel(root, data, end);
  expect(root.querySelector("article")?.textContent).toContain("Anterior: 0 · Cambio: Sin dato");
});

it("redondea igual la caída de 16 a 15 sorteos en la pantalla y en el CSV", () => {
  const data = example();
  const days = data.gate!.mainnet!.paid!.days;
  days[end] = 3;
  days["2026-12-13"] = 4;
  const root = document.createElement("div");
  mountPanel(root, data, end);
  expect(root.querySelectorAll("article")[3]?.textContent).toMatch(/Anterior: 16 · Cambio: -6,3\s*%/);
  const save = vi.spyOn(files, "download").mockImplementation(() => {});
  root.querySelector("button")!.click();
  const [rows] = save.mock.calls[0]!;
  save.mockRestore();
  const paid = rows.filter(row => row[2] === "Sorteos pagados por el portero" && row[3] === "Total");
  expect(csv(paid)).toContain('"16","-6.3"');
});

it("protege fórmulas y conserva comillas, ceros y saltos de línea en CSV", () => {
  expect(csv([[" =1", "+1", "-2", "@x", 'a,"b"\nc', 0, -2]])).toBe(
    `"' =1","'+1","'-2","'@x","a,""b""\nc","0","-2"\r\n`,
  );
});
