import { readdirSync, readFileSync } from "node:fs";
import { expect, it } from "vitest";

/**
 * Todo camino que llega a un juego avisa antes quiénes son (`vieneUnShow`), para que salgan con su muñeco: durante el juego no se
 * dibuja ninguno. Un camino nuevo que se olvide de avisar muestra las figuras de antes, y acá falla.
 */
const FUENTES = (readdirSync("src", { recursive: true }) as string[])
  .map((f) => f.replaceAll("\\", "/"))
  .filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts") && !f.split("/").pop()?.startsWith("muestra-"))
  .map((f) => [f, readFileSync(`src/${f}`, "utf8")] as const);
const con = (que: RegExp): string[] => FUENTES.filter(([, codigo]) => que.test(codigo)).map(([f]) => f).sort();
const AVISA = /\b(?:vieneUnShow|esperarALaGente)\((?!nombres: )/;

it("quien pone un sorteo en la página o pide su show, avisa entre quiénes es", () => {
  const caminos = [...new Set([...con(/\bapp\.frozen = \{/), ...con(/(?<!function )\b(?:showDelEspectador|showALaPar)\(/)])].sort();
  // El celular de quien mira, solo y con todo el evento, la herramienta (sellar, retomar, el ensayo), el ejemplo y volver a ver el show desde un enlace.
  expect(caminos).toEqual(["juntos/celular.ts", "main.ts", "ui/espectador.ts", "ui/freeze.ts", "ui/reproducir-show.ts"]);
  const avisan = con(AVISA);
  for (const f of caminos) expect(avisan, f).toContain(f);
});

it("la herramienta avisa en el único lugar por el que pasa toda lista sellada: recién hecha, con la llave o retomada", () => {
  const freeze = FUENTES.find(([f]) => f === "ui/freeze.ts")?.[1] ?? "", muestra = freeze.slice(freeze.indexOf("\nfunction showFrozen("));
  expect(muestra.slice(0, muestra.indexOf("\n}"))).toContain("vieneUnShow(names);");
  expect((freeze.match(/\bapp\.frozen = \{/g) ?? []).length).toBe((freeze.match(/(?<!function )\bshowFrozen\(/g) ?? []).length);
});

it("el ejemplo se sella solo, y la escena fija también empieza sola: antes esperan a que la gente tenga su muñeco", () => {
  const main = FUENTES.find(([f]) => f === "main.ts")?.[1] ?? "", demo = main.slice(main.indexOf("async function autoDemo("), main.indexOf("async function poseScene("));
  const espera = demo.indexOf("await aLoSumo(esperarALaGente(parseNames()), ESPERA_DE_LA_GENTE_MS)");
  expect(espera).toBeGreaterThan(demo.lastIndexOf("setList("));
  expect(espera).toBeLessThan(demo.indexOf("await freeze()"));
  // Mientras espera, la tecla dice que se prepara y no ofrece entrar.
  expect(demo.indexOf("laTeclaSePrepara()")).toBeGreaterThan(demo.lastIndexOf("setList("));
  expect(demo.indexOf("laTeclaSePrepara()")).toBeLessThan(espera);
  expect(demo.indexOf("soltarLaTecla(")).toBeGreaterThan(demo.indexOf("await freeze()"));
  // Y la escena fija, que es la de las capturas.
  const fija = main.slice(main.indexOf("async function poseScene("));
  expect(fija.indexOf("await esperarALaGente(L)")).toBeGreaterThan(0);
  expect(fija.indexOf("await esperarALaGente(L)")).toBeLessThan(fija.indexOf("playPixi("));
});
