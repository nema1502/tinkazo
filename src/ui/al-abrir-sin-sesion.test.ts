// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

/**
 * Una compu compartida (#744): los nombres de una campaña o de equipos con un sorteo sin terminar quedan hasta un día en el aparato, y se
 * van al volver a abrir la herramienta aunque no entre nadie. Sin sesión, Mis sorteos no baja: lo tiene que hacer lo que baja siempre
 * (`en-este-aparato.ts`), que llega con la página ya abierta.
 */
const pagina = readFileSync(join(process.cwd(), "index.html"), "utf8");
async function abrir(): Promise<HTMLTextAreaElement> {
  document.body.innerHTML = new DOMParser().parseFromString(pagina, "text/html").body.innerHTML;
  (await import("./lo-de-este-aparato")).conQueSeTrae(() => import("./en-este-aparato"));
  (await import("./participants")).bindParticipants();
  return document.getElementById("ta") as HTMLTextAreaElement;
}
const CLAVE = "tinkazo.nombres-por-ver", HORA = 3_600_000;
const guardar = (hace: number): void => localStorage.setItem(CLAVE, JSON.stringify([{ k: "ab:1", de: "cuenta-de-ana", t: Date.now() - hace, nombres: ["Nora", "Beto"] }]));

beforeEach(() => {
  vi.resetModules();
  localStorage.clear();
  sessionStorage.clear();
});
afterEach(() => {
  document.body.replaceChildren();
  localStorage.clear();
});

it.each([[25 * HORA, false], [23 * HORA, true]])("con los nombres guardados hace %i ms, al abrir sin sesión quedan: %s", async (hace, quedan) => {
  guardar(hace);
  await abrir();
  await vi.dynamicImportSettled();
  expect((localStorage.getItem(CLAVE) ?? "").includes("Nora")).toBe(quedan);
});

it("si no bajó al abrir y llega recién con el toque de Salir, igual borra la lista guardada y la del cuadro", async () => {
  localStorage.setItem("tinkazo.lista-un-dia", JSON.stringify({ cuenta: "ana", t: Date.now() - HORA, borrador: JSON.stringify({ texto: "Nora\nBeto", premio: "" }), con: {} }));
  document.body.innerHTML = new DOMParser().parseFromString(pagina, "text/html").body.innerHTML;
  const { conQueSeTrae, loDeEsteAparato, enEsteAparato } = await import("./lo-de-este-aparato");
  let hayRed = false;
  conQueSeTrae(() => (hayRed ? import("./en-este-aparato") : Promise.reject(new TypeError("sin red"))));
  (await import("./participants")).bindParticipants();
  document.dispatchEvent(new CustomEvent("tinkazo:sesion", { detail: "ana" }));
  await new Promise((r) => setTimeout(r));
  expect(enEsteAparato()).toBeNull();
  hayRed = true;
  // Dos que la piden a la vez: arranca una sola vez.
  await Promise.all([loDeEsteAparato(), loDeEsteAparato()]);
  const ta = document.getElementById("ta") as HTMLTextAreaElement;
  expect(ta.value).toBe("Nora\nBeto");
  (await import("./noche-guardada")).alSalirDeLaCuenta("ana");
  expect([ta.value, localStorage.getItem("tinkazo.lista-un-dia")]).toEqual(["", null]);
});

it("la cuenta entra antes de que baje lo que guarda este aparato: la lista de ayer vuelve igual, y no pisa lo ya escrito", async () => {
  const deAyer = JSON.stringify({ cuenta: "ana", t: Date.now() - HORA, borrador: JSON.stringify({ texto: "Nora\nBeto", premio: "" }), con: {} });
  for (const [escrito, queda] of [["", "Nora\nBeto"], ["Carla\nDiego", "Carla\nDiego"]] as const) {
    vi.resetModules();
    sessionStorage.clear();
    localStorage.setItem("tinkazo.lista-un-dia", deAyer);
    const ta = await abrir();
    ta.value = escrito;
    document.dispatchEvent(new CustomEvent("tinkazo:sesion", { detail: "ana" }));
    expect(ta.value).toBe(escrito);
    await vi.dynamicImportSettled();
    expect(ta.value).toBe(queda);
  }
});
