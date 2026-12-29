// @vitest-environment jsdom
import { types } from "node:util";
import { expect, it, vi } from "vitest";
import { hastaQueTermine } from "./relojes-de-las-pruebas";

/** Lo que cada archivo de pruebas con una página de mentira deja armado no corre cuando esa página ya no está. */
const esperar = (ms: number): Promise<void> => new Promise((listo) => void setTimeout(listo, ms));

it("hasta que termina, el reloj es el de siempre, con sus datos", async () => {
  const hacer = vi.fn(), reloj = hastaQueTermine(setTimeout, { ya: false });
  reloj(hacer, 1, "Ana", 2);
  clearTimeout(reloj(() => hacer("cortado"), 1));
  await esperar(20);
  expect(hacer.mock.calls).toEqual([["Ana", 2]]);
});

it("lo que quedó armado no corre después de terminar, y lo que se arma tarde tampoco", async () => {
  const hacer = vi.fn(), terminado = { ya: false };
  hastaQueTermine(setTimeout, terminado)(hacer, 5);
  const vueltas = hastaQueTermine(setInterval, terminado)(hacer, 5);
  terminado.ya = true;
  hastaQueTermine(setTimeout, terminado)(hacer, 1);
  await esperar(30);
  clearInterval(vueltas);
  expect(hacer).not.toHaveBeenCalled();
});

it("las pruebas con página ya corren con esos relojes", () => {
  expect([setTimeout, setInterval].map((r) => types.isProxy(r))).toEqual([true, true]);
});
