// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, expect, it, vi } from "vitest";

/**
 * Irse a otra página con un resultado a la vista (verificar la cuenta, #849). Lo sellado ya no era un borrador, y al volver la herramienta
 * quedaba vacía. Con el markup de verdad y los módulos montados como en `main.ts`.
 */

const pagina = readFileSync(join(process.cwd(), "index.html"), "utf8");
const cuadro = (): HTMLTextAreaElement => document.getElementById("ta") as HTMLTextAreaElement;

async function cargar(): Promise<{ participants: typeof import("./participants"); app: typeof import("../state").app }> {
  vi.resetModules();
  document.body.innerHTML = new DOMParser().parseFromString(pagina, "text/html").body.innerHTML;
  const participants = await import("./participants"), { app } = await import("../state");
  participants.bindParticipants();
  (await import("./ganadores")).montarGanadores();
  (await import("./premios")).montarPremios();
  return { participants, app };
}
function escribir(id: string, texto: string): void {
  const x = document.getElementById(id) as HTMLInputElement;
  x.value = texto;
  x.dispatchEvent(new Event("input", { bubbles: true }));
}

beforeEach(() => {
  sessionStorage.clear();
  history.replaceState(null, "", "/");
});

it("al volver está la lista sin quienes ganaron y cuántos ganan, y el premio que ya se entregó no vuelve", async () => {
  const { app } = await cargar();
  escribir("ta", "Ana\nBeto\nNora\nCarla\nMesa 5");
  escribir("nw", "2");
  escribir("prize", "Una pizza");
  const { premiosDeLaReserva } = await import("./premios"), segundo = document.querySelector<HTMLInputElement>("#prize-lugares input");
  if (segundo) {
    segundo.value = "Un termo";
    segundo.dispatchEvent(new Event("input", { bubbles: true }));
  }
  expect(premiosDeLaReserva()).toContain("Un termo");
  Object.assign(app, { frozen: { names: ["Ana", "Beto", "Nora", "Carla", "Mesa 5"], prize: "Una pizza" }, drawn: { winners: [1, 4], beacon: { round: 1, randomness: "00", signature: "00" } } });
  // Lo de siempre no lo guarda: ya está sellada.
  (await import("./participants")).guardarBorrador();
  expect(sessionStorage.getItem("tinkazo.borrador")).toBeNull();
  (await import("./draw")).guardarAntesDeIrse();
  const vuelta = await cargar();
  vuelta.participants.reponerBorrador();
  expect(cuadro().value.split("\n")).toEqual(["Ana", "Nora", "Carla"]);
  expect((document.getElementById("prize") as HTMLInputElement).value).toBe("");
  expect((await import("./premios")).premiosDeLaReserva().filter((p) => p.trim())).toEqual([]);
  expect((document.getElementById("nw") as HTMLInputElement).value).toBe("2");
});

it("armando la lista guarda el borrador de siempre, y con el resultado en duda no guarda nada", async () => {
  const { app } = await cargar();
  escribir("ta", "Ana\nBeto");
  const { guardarAntesDeIrse } = await import("./draw");
  guardarAntesDeIrse();
  expect(JSON.parse(sessionStorage.getItem("tinkazo.borrador") ?? "null")).toMatchObject({ texto: "Ana\nBeto" });
  sessionStorage.clear();
  Object.assign(app, { frozen: { names: ["Ana", "Beto"], prize: "" }, drawn: { winners: [1], noCoincide: true, beacon: { round: 1, randomness: "00", signature: "00" } } });
  guardarAntesDeIrse();
  expect(sessionStorage.getItem("tinkazo.borrador")).toBeNull();
});
