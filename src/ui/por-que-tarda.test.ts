// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Internet } from "../stellar/como-esta-internet";

const h = vi.hoisted(() => ({ como: "bien" as Internet }));
vi.mock("../stellar/como-esta-internet", async (orig) => ({ ...(await orig<typeof import("../stellar/como-esta-internet")>()), comoEstaInternet: async () => h.como }));

import { OTRA_MIRADA_MS, contarPorQueTarda } from "./por-que-tarda";

/** El número tarda: se dice por qué mientras no llega, y volver a probar se ofrece recién con internet. */

const arrancar = (visto?: Internet) => {
  let sigue = true;
  const dice: string[] = [], cuenta = contarPorQueTarda({ sigue: () => sigue, decir: (que) => dice.push(que === "sin" ? "sin internet" : que), ofrecer: () => dice.push("reintentar") }, visto);
  return { dice, cuenta, yaNoHaceFalta: () => (sigue = false) };
};
const vueltas = (n: number) => vi.advanceTimersByTimeAsync(OTRA_MIRADA_MS * n);

beforeEach(() => {
  h.como = "bien";
  vi.useFakeTimers();
});
afterEach(() => void vi.useRealTimers());

describe("por qué tarda el número", () => {
  it("lo dice ya, y solo cuando cambia: sin internet, y otra vez que tarda cuando vuelve", async () => {
    const { dice } = arrancar();
    expect(dice).toEqual(["tarda"]);
    await vueltas(3);
    h.como = "sin";
    await vueltas(3);
    h.como = "mudo";
    await vueltas(3);
    h.como = "lento";
    await vueltas(3);
    // Que nadie conteste puede ser una conexión muy lenta: no se dice que no hay internet.
    expect(dice).toEqual(["tarda", "sin internet", "mudo", "tarda"]);
  });

  it("si quien llama ya miró, arranca diciendo eso", async () => {
    h.como = "mudo";
    const { dice } = arrancar("mudo");
    await vueltas(3);
    expect(dice).toEqual(["mudo"]);
  });

  it("pasado demasiado y con internet, ofrece volver a probar en el momento, una vez, y no dice más nada", async () => {
    const { dice, cuenta } = arrancar();
    await vueltas(2);
    cuenta.demasiado();
    await vi.advanceTimersByTimeAsync(0);
    expect(dice).toEqual(["tarda", "reintentar"]);
    h.como = "sin";
    await vueltas(20);
    expect(dice).toEqual(["tarda", "reintentar"]);
  });

  it("pasado demasiado y sin internet sigue diciendo eso, y al volver le da al número tiempo de llegar solo", async () => {
    h.como = "sin";
    const { dice, cuenta } = arrancar();
    await vueltas(1);
    cuenta.demasiado();
    await vueltas(20);
    expect(dice).toEqual(["tarda", "sin internet"]);
    h.como = "bien";
    await vueltas(2);
    expect(dice).toEqual(["tarda", "sin internet", "tarda"]);
    await vueltas(5);
    expect(dice).toEqual(["tarda", "sin internet", "tarda", "reintentar"]);
  });

  it("si vuelve internet y se sabe qué hacer con lo dicho, que tarda se dice recién si el número sigue sin llegar", async () => {
    h.como = "sin";
    const dice: string[] = [], cuenta = contarPorQueTarda({ sigue: () => true, decir: (que) => dice.push(que), volvio: () => dice.push("volvió"), ofrecer: () => dice.push("reintentar") }, "sin");
    await vueltas(2);
    h.como = "bien";
    await vueltas(3);
    // Lo de antes ya no es verdad y se va. El número suele llegar en este rato.
    expect(dice).toEqual(["sin", "volvió"]);
    // Se cortó otra vez, y volvió: lo mismo, desde cero.
    h.como = "mudo";
    await vueltas(1);
    h.como = "bien";
    await vueltas(4);
    expect(dice).toEqual(["sin", "volvió", "mudo", "volvió"]);
    await vueltas(4);
    expect(dice).toEqual(["sin", "volvió", "mudo", "volvió", "tarda"]);
    cuenta.soltar();
  });

  it.each(["llegó el número", "ya no hace falta"])("%s: no se dice más nada", async (como) => {
    const { dice, cuenta, yaNoHaceFalta } = arrancar();
    if (como === "llegó el número") cuenta.soltar();
    else yaNoHaceFalta();
    h.como = "sin";
    await vueltas(5);
    expect(dice).toEqual(["tarda"]);
  });
});
