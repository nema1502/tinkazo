// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";

/** El cupón del enlace en la dirección de verdad: al entrar se saca, y Atrás no lleva a la portada a quien está en la herramienta (#854). */

vi.mock("./wallet-ui", () => ({ currentSession: () => null, enNavegadorDeApp: () => false, entrar: () => undefined, estadoDeLaCuenta: () => ({ estado: "fuera" }) }));
vi.mock("./copiar-texto", () => ({ copiarTexto: async () => true }));

import { iniciarCuponDelEnlace } from "./cupon-enlace";
import { entornoDelCupon } from "./cupon-enlace-entorno";

const CON_CUPON = "/?red=oficial#cupon=K7M29QXA4HTR";
let soltar = (): void => undefined;

beforeEach(() => {
  document.body.innerHTML = "<header></header><main></main>";
  document.body.dataset.vista = "portada";
  sessionStorage.clear();
});
afterEach(() => {
  soltar();
  delete document.body.dataset.vista;
});

/** Entra con el cupón: la página pasa a la herramienta antes de que el cupón mire la sesión, como en `main.ts`. */
function entrar(aLaHerramienta: boolean): void {
  let adentro = false;
  const alEntrar = (): void => void (document.body.dataset.vista = aLaHerramienta ? "app" : "portada");
  document.addEventListener("tinkazo:sesion", alEntrar);
  const cupon = iniciarCuponDelEnlace({ ...entornoDelCupon(), activo: true, sesion: () => (adentro ? { pollar: true } : null) });
  soltar = () => {
    cupon.detener();
    document.removeEventListener("tinkazo:sesion", alEntrar);
  };
  expect(location.hash).toContain("cupon");
  adentro = true;
  document.dispatchEvent(new CustomEvent("tinkazo:sesion", { detail: "GAAA" }));
}

it("en la herramienta la dirección lo dice, y el paso de la ventana abierta sigue siendo el suyo", () => {
  history.replaceState({ encima: true }, "", CON_CUPON);
  entrar(true);
  expect(`${location.search}${location.hash}`).toBe("?red=oficial#sortear");
  expect(history.state).toEqual({ encima: true });
});

it("en la portada queda sola, como siempre", () => {
  history.replaceState(null, "", CON_CUPON);
  entrar(false);
  expect(`${location.search}${location.hash}`).toBe("?red=oficial");
});
