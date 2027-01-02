// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { T } from "../i18n";
import { paginaNueva } from "../sitio/en-el-build";
import { TEXTOS_SITIO } from "../sitio/textos";

/**
 * La página para anotar a un equipo ya tiene su Entrar con Google, que deja a la persona en su equipo. El de la cabecera la llevaba a la
 * herramienta de sortear, y Mi cuenta también. Se mira la página como sale armada, con la cara nueva y con la de siempre.
 */
const abrir = async (archivo: string, caraNueva: boolean, conSesion: boolean): Promise<void> => {
  const original = readFileSync(archivo, "utf8");
  const html = caraNueva ? (paginaNueva(archivo, original, { VITE_SITIO_NUEVO: "1" }, { ...T.es, ...TEXTOS_SITIO.es }) ?? "") : original;
  const leida = new DOMParser().parseFromString(html, "text/html");
  leida.querySelectorAll("script").forEach((s) => s.remove());
  document.body.replaceChildren(...leida.body.childNodes);
  document.body.className = leida.body.className;
  if (conSesion) (await import("../stellar/session-store")).saveSessionKind("freighter", (await import("../stellar/config")).network.name);
  await import("../pagina");
};
const deLaCuenta = (): string[] => [...document.querySelectorAll<HTMLAnchorElement>("header .cuenta-chip")].map((a) => a.getAttribute("href") ?? "");

beforeEach(() => {
  vi.resetModules();
  localStorage.clear();
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: false, media: q, addEventListener: () => undefined, removeEventListener: () => undefined }));
});
afterEach(() => {
  vi.unstubAllGlobals();
  document.body.replaceChildren();
  document.body.className = "";
  localStorage.clear();
});

it.each([[true, false], [true, true], [false, false], [false, true]])("arriba no hay nada que saque a la persona de su equipo (cara nueva: %s, con sesión: %s)", async (caraNueva, conSesion) => {
  await abrir("equipos.html", caraNueva, conSesion);
  expect(document.querySelector(".eqp #eqp-google")).not.toBeNull();
  // El idioma sigue a mano.
  expect(document.querySelector("header .langs button")).not.toBeNull();
  expect(deLaCuenta()).toEqual([]);
  // Cambiar de idioma vuelve a pintar la cabecera: tampoco ahí aparece.
  (await import("../idioma")).setLang("en");
  expect(deLaCuenta()).toEqual([]);
});

it.each([[false, "/#sortear"], [true, "/#mis-sorteos"]])("en las demás páginas sigue como siempre (con sesión: %s)", async (conSesion, lleva) => {
  await abrir("seguridad.html", true, conSesion);
  expect(deLaCuenta()).toEqual([lleva]);
});
