// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from "vitest";
import { esperarHerramienta, necesitaHerramienta } from "./portada-carga";

beforeEach(() => {
  history.replaceState(null, "", "/");
  delete document.body.dataset.vista;
  document.body.innerHTML = '<a data-cta-entrar href="#sortear">Entrar</a>';
});

it.each(["/", "/?lang=en&theme=dark", "/?lang=pt#juegos", "/#confiar", "/#portada"])("%s se lee sin herramienta", (url) => {
  history.replaceState(null, "", url);
  expect(necesitaHerramienta()).toBe(false);
});

it.each(["/#sortear", "/?lang=en#mis-sorteos", "/#como-se-usa", "/?juego=wheel#sortear", "/?demo=race", "/?modo=turnos", "/#espectador=uno", "/#participante=dos", "/#juntos=tres", "/#cupon=cuatro", "/#premios"])("%s conserva el arranque directo", (url) => {
  history.replaceState(null, "", url);
  expect(necesitaHerramienta()).toBe(true);
});

it.each(["/?lang=en&nocontar=1", "/?lang=en#sortear"])("%s ya eligió una vista y escucha el toque cuando el vigía recibe load, aun sin idioma ni herramienta", async (url) => {
  history.replaceState(null, "", url);
  document.body.insertAdjacentHTML("beforeend", '<section class="app-only"></section>');
  const abrir = vi.fn(async () => {});
  esperarHerramienta(abrir, () => false, vi.fn());
  expect(document.documentElement.lang).toBe("en");
  expect(document.body.dataset.vista).toBe(location.hash ? "cargando" : "portada");
  expect(abrir).toHaveBeenCalledTimes(location.hash ? 1 : 0);
  document.querySelector("a")!.click();
  expect(document.querySelector("[data-tocado]")).not.toBeNull();
  expect(abrir).toHaveBeenCalledTimes(1);
  await Promise.resolve();
});

it.each([["es", "Cargando..."], ["en", "Loading..."]])("anuncia el toque en %s sin esperar a la herramienta y lo cancela al volver", async (lang, mensaje) => {
  history.replaceState(null, "", "/?lang=" + lang);
  document.body.insertAdjacentHTML("beforeend", '<span id="toque-aviso" role="status"></span>');
  esperarHerramienta(async () => {}, () => false, vi.fn());
  const aviso = document.getElementById("toque-aviso")!;
  document.querySelector("a")!.click();
  expect(aviso.textContent).toBe(mensaje);
  expect(aviso.lang).toBe(lang);
  dispatchEvent(new PopStateEvent("popstate"));
  expect(aviso.textContent).toBe("");
  await Promise.resolve();
});

it("si la herramienta no llega se puede recargar y el botón deja de esperar", async () => {
  history.replaceState(null, "", "/?lang=en#sortear");
  esperarHerramienta(() => Promise.reject(new Error("sin red")), () => false, vi.fn());
  await vi.waitFor(() => expect(document.querySelector('[role="alert"] button')?.textContent).toBe("Reload"), { timeout: 500 });
  expect(document.querySelector("[data-tocado], [aria-busy]")).toBeNull();
});

it("el toque guardado y un segundo toque adelantan la ventana una sola vez y dejan una sola acción al ensayo", async () => {
  const boton = document.querySelector("a")!;
  boton.dataset.tocado = "";
  const preparar = vi.fn();
  const abrir = vi.fn(async () => {});
  esperarHerramienta(abrir, () => false, preparar);
  boton.click();
  expect(location.hash).toBe("");
  await Promise.resolve();
  expect(preparar).toHaveBeenCalledTimes(1);
  expect(abrir).toHaveBeenCalledTimes(1);
  expect(document.querySelectorAll("[data-tocado]")).toHaveLength(1);
});

it("Atrás antes de que llegue la herramienta olvida el toque y conserva el idioma y el tema", async () => {
  history.replaceState(null, "", "/?lang=en&theme=dark");
  const abrir = vi.fn(async () => {});
  esperarHerramienta(abrir, () => false, vi.fn());
  document.querySelector("a")!.click();
  history.replaceState(null, "", "/?lang=en&theme=dark#portada");
  dispatchEvent(new PopStateEvent("popstate"));
  await Promise.resolve();
  expect(location.search + location.hash).toBe("?lang=en&theme=dark#portada");
  expect(document.querySelector("[data-tocado], [aria-busy]")).toBeNull();
  expect(abrir).toHaveBeenCalledTimes(1);
});
