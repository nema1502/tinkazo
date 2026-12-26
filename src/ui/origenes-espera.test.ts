// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { beforeEach, expect, it, vi } from "vitest";

const ruta = "../../scripts/lib/origenes-espera.mjs";
const { comprobarOrigenes }: { comprobarOrigenes: (ensayo: boolean) => boolean } = await import(/* @vite-ignore */ ruta);

const el = (id: string): HTMLButtonElement => document.getElementById(id) as HTMLButtonElement;
beforeEach(() => {
  const html = new DOMParser().parseFromString(readFileSync("index.html", "utf8"), "text/html");
  document.body.replaceChildren(html.getElementById("origenes")!, html.getElementById("mas-formas")!);
  el("btn-mas-formas").onclick = () => { el("mas-formas").hidden = !el("mas-formas").hidden; };
  el("luma-q").onclick = () => { el("luma-ayuda").hidden = false; };
  el("luma-cerrar").onclick = () => { el("luma-ayuda").hidden = true; };
  vi.spyOn(HTMLElement.prototype, "getClientRects").mockImplementation(function (this: HTMLElement) {
    return { length: this.closest("[hidden]") ? 0 : 1 } as DOMRectList;
  });
});

function ensayo(): void {
  el("origenes").hidden = true;
  el("csv").disabled = el("csv-luma").disabled = true;
}

it("sin ensayo comprueba las dos formas y deja todo cerrado", () => {
  expect(comprobarOrigenes(false)).toBe(true);
  expect(el("mas-formas").hidden && el("luma-ayuda").hidden).toBe(true);
  el("luma-chip").hidden = true;
  expect(comprobarOrigenes(false)).toBe(false);
});

it.each(["csv", "csv-luma"])("comprueba que %s se habilita solo fuera del ensayo", (id) => {
  el(id).disabled = true;
  expect(comprobarOrigenes(false)).toBe(false);
  ensayo();
  expect(comprobarOrigenes(true)).toBe(true);
  el(id).disabled = false;
  expect(comprobarOrigenes(true)).toBe(false);
  el(id).remove();
  expect(comprobarOrigenes(true)).toBe(false);
});

it.each(["btn-mas-formas", "csv-op", "luma-q", "luma-chip"])("no da por bueno que %s falte o se vea en el ensayo", (id) => {
  ensayo();
  document.body.append(el(id));
  expect(comprobarOrigenes(true)).toBe(false);
  el(id).remove();
  expect(comprobarOrigenes(true)).toBe(false);
});
