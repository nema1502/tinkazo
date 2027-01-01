// @vitest-environment jsdom
import { existsSync, readFileSync } from "node:fs";
import { afterEach, expect, it, vi } from "vitest";
import { cortarLaCuenta, seCuenta, tresDosUno } from "./tres-dos-uno";

afterEach(() => {
  cortarLaCuenta();
  vi.useRealTimers();
  Reflect.deleteProperty(document, "visibilityState");
});
const pagina = (estado: "hidden" | "visible"): void => {
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => estado });
  document.dispatchEvent(new Event("visibilitychange"));
};

it("con la página escondida no cuenta: empieza al volver, y si se va a la mitad empieza de nuevo (#955)", async () => {
  vi.useFakeTimers();
  const dice = (): string | undefined => document.querySelector(".jv-tres")?.textContent ?? undefined;
  let entera: boolean | null = null;
  pagina("hidden");
  void tresDosUno(document.body).then((si) => (entera = si));
  await vi.advanceTimersByTimeAsync(60_000);
  expect([seCuenta(), entera, dice()]).toEqual([true, null, ""]);
  pagina("visible");
  expect(dice()).toBe("3");
  await vi.advanceTimersByTimeAsync(1_000);
  expect(dice()).toBe("2");
  pagina("hidden");
  await vi.advanceTimersByTimeAsync(60_000);
  expect(entera).toBeNull();
  pagina("visible");
  expect(dice()).toBe("3");
  await vi.advanceTimersByTimeAsync(3_000);
  expect([entera, dice(), seCuenta()]).toEqual([true, undefined, false]);
  // Una que se corta mientras espera no vuelve a aparecer.
  pagina("hidden");
  void tresDosUno(document.body).then((si) => (entera = si));
  cortarLaCuenta();
  pagina("visible");
  await vi.advanceTimersByTimeAsync(10);
  expect([entera, dice()]).toEqual([false, undefined]);
});

/** El 3, 2, 1 lo usan el en vivo y el QR de un sorteo suelto, que no baja la hoja del en vivo: la suya viene con su código (#955). */
it("trae su propia hoja, y lo que la hoja anima está en ella", () => {
  expect(readFileSync("src/juntos/tres-dos-uno.ts", "utf8")).toContain('import "./tres-dos-uno.css";');
  expect(existsSync("src/juntos/tres-dos-uno.css")).toBe(true);
  const css = readFileSync("src/juntos/tres-dos-uno.css", "utf8");
  expect(css).toMatch(/\.jv-tres \{[^}]*position: fixed; inset: 0;/u);
  for (const [, anima] of css.matchAll(/animation: (jv-[a-z]+)/gu)) expect(css).toContain(`@keyframes ${anima} `);
  // Y no quedó otra copia, que se despareja.
  expect(readFileSync("src/juntos/juntos.css", "utf8")).not.toContain("jv-tres");
});
