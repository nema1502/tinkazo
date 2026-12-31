// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, expect, it, vi } from "vitest";

const { openPicker, alApretarSellar, freeze, controlesListos } = vi.hoisted(() => ({
  openPicker: vi.fn(),
  alApretarSellar: vi.fn(() => false),
  freeze: vi.fn(),
  controlesListos: new Error("Controles listos"),
}));
vi.mock("./wallet-ui", () => ({ MARCA_INGRESAR: "entrar", openPicker }));
vi.mock("./red", () => ({ alApretarSellar }));
vi.mock("./freeze", () => ({ freeze }));
vi.mock("./draw", () => ({}));
vi.mock("./stand", () => ({}));
// main registra los controles antes de armar los juegos. Cortamos ahí, sin arrancar el resto de la página.
vi.mock("./botones-kit", () => ({ crearBotonesDelKit: () => { throw controlesListos; } }));

const pagina = readFileSync(join(process.cwd(), "index.html"), "utf8");
const $ = (id: string): HTMLElement => document.getElementById(id) as HTMLElement;

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.clearAllMocks();
  sessionStorage.clear();
  document.body.innerHTML = "";
});

it.each([true, false])("Sellar pregunta por las comas y avisa quién ya ganó antes de avanzar (requiere ingreso: %s) #644", async (requiereIngreso) => {
  vi.resetModules();
  vi.useFakeTimers();
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("Sin red")));
  document.body.innerHTML = new DOMParser().parseFromString(pagina, "text/html").body.innerHTML;
  await expect(import("../main")).rejects.toBe(controlesListos);
  const { anotarQuienesGanaron } = await import("./ya-ganaron");
  anotarQuienesGanaron([["Ana Rojas", "Ana Rojas"]]);
  const lista = $("ta") as HTMLTextAreaElement;
  const sellar = $("btn-freeze");
  sellar.setAttribute("aria-disabled", String(requiereIngreso));
  const pregunta = vi.fn();
  lista.addEventListener("tinkazo:comas", pregunta);
  const noAvanzo = (): void => {
    expect(openPicker).not.toHaveBeenCalled();
    expect(alApretarSellar).not.toHaveBeenCalled();
    expect(freeze).not.toHaveBeenCalled();
  };

  lista.value = "Ana Rojas\nMamani, Juan\nMamani, Rosa";
  sellar.click();
  expect(pregunta).toHaveBeenCalledOnce();
  expect($("ya-ganaron").style.display).toBe("none");
  noAvanzo();

  // Se corrigen las comas y se toca Sellar antes de que se pinte el aviso.
  lista.value = "Ana Rojas\nMamani Juan\nMamani Rosa";
  sellar.click();
  noAvanzo();
  expect($("ya-ganaron").style.display).not.toBe("none");
  expect($("ya-ganaron-texto").textContent).toBe("Ana Rojas ganó en un sorteo anterior y está en la lista.");

  sellar.click();
  expect(openPicker).toHaveBeenCalledTimes(requiereIngreso ? 1 : 0);
  expect(alApretarSellar).toHaveBeenCalledTimes(requiereIngreso ? 0 : 1);
  expect(freeze).toHaveBeenCalledTimes(requiereIngreso ? 0 : 1);
});
