// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";

/**
 * Una compu compartida (#744): los nombres de una campaña o de equipos con un sorteo sin terminar quedan hasta un día en el aparato, y se
 * van al volver a abrir la herramienta aunque no entre nadie. Sin sesión, Mis sorteos no baja: lo tiene que hacer lo que baja siempre.
 */
const CLAVE = "tinkazo.nombres-por-ver", HORA = 3_600_000;
const guardar = (hace: number): void => localStorage.setItem(CLAVE, JSON.stringify([{ k: "ab:1", de: "cuenta-de-ana", t: Date.now() - hace, nombres: ["Nora", "Beto"] }]));

beforeEach(() => {
  vi.resetModules();
  localStorage.clear();
});
afterEach(() => localStorage.clear());

it.each([[25 * HORA, false], [23 * HORA, true]])("con los nombres guardados hace %i ms, al abrir sin sesión quedan: %s", async (hace, quedan) => {
  guardar(hace);
  await import("./participants");
  expect((localStorage.getItem(CLAVE) ?? "").includes("Nora")).toBe(quedan);
});
