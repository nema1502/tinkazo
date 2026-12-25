import { afterEach, beforeEach, expect, it } from "vitest";
import { demo, waitingList } from "./demo.mjs";
import { mesa } from "./pruebas/asistente";

/** La demo entera, con la red de mentira: el mismo recorrido que se corre a mano contra la red de prueba. */

let m;
beforeEach(async () => {
  m = await mesa();
});
afterEach(() => m.borrar());

it("sortea 20 lugares entre 130 en espera, no lo repite y lo comprueba", async () => {
  const a = await m.abrir();
  const dicho = [];
  const r = await demo(a.client, { file: "espera.csv", what: 'The "big" workshop', winners: 20, alternates: 10, only: "waitlist" }, (x) => dicho.push(x));
  expect(r.first.value).toMatchObject({ count: 130, what: 'The "big" workshop' });
  expect(r.same).toBe(true);
  expect(r.checked).toMatchObject({ holds: true, sameListSealed: 1 });
  expect(m.red.sorteos).toHaveLength(1);
  expect(dicho.join("\n")).toContain("It answers with the same people. Nothing new was sealed.");
  expect(dicho.filter((x) => /^ +\d+\. /.test(x))).toHaveLength(30);
});

it("si la lista tiene algo que mirar, lo muestra y no sella hasta que se lo digan", async () => {
  await m.escribir("g.txt", "Sorteo de Navidad\nAna Quispe\nBeto Rojas\nNora Paz\n");
  const a = await m.abrir();
  const dicho = [];
  const correr = (sigue) => demo(a.client, { file: "g.txt", what: "A mug", winners: 1, alternates: 0 }, (x) => dicho.push(x), undefined, sigue);
  await expect(correr()).rejects.toThrow("Nothing was sealed. Fix the file");
  expect(dicho.join("\n")).toContain("look at line 1 of the file before sealing");
  expect(m.red.sorteos).toHaveLength(0);
  const b = await m.abrir();
  let preguntas = 0;
  const r = await demo(b.client, { file: "g.txt", what: "A mug", winners: 1, alternates: 0 }, () => undefined, undefined, async () => ++preguntas === 1);
  expect([r.same, preguntas]).toEqual([true, 1]);
});

it("la planilla inventada trae 130 personas distintas en espera y 60 aprobadas, y cambia con el número", () => {
  const filas = waitingList(7).trim().split("\n").slice(1);
  expect(new Set(filas.map((f) => f.split(",")[0])).size).toBe(190);
  expect(filas.filter((f) => f.endsWith(",waitlist"))).toHaveLength(130);
  expect(waitingList(7)).toBe(waitingList(7));
  expect(waitingList(8)).not.toBe(waitingList(7));
});
