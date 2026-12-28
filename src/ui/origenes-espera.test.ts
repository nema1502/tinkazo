// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { beforeEach, expect, it, vi } from "vitest";

const ruta = "../../scripts/lib/origenes-espera.mjs";
const { comprobarOrigenes }: { comprobarOrigenes: (ensayo: boolean) => boolean } = await import(/* @vite-ignore */ ruta);

const el = (id: string): HTMLButtonElement => document.getElementById(id) as HTMLButtonElement;
beforeEach(() => {
  delete document.body.dataset.ficha;
  delete document.body.dataset.mundoVivo;
  const html = new DOMParser().parseFromString(readFileSync("index.html", "utf8"), "text/html");
  document.body.replaceChildren(html.getElementById("origenes")!, html.getElementById("mas-formas")!);
  el("btn-mas-formas").onclick = () => { el("mas-formas").hidden = !el("mas-formas").hidden; };
  el("luma-q").onclick = () => { el("luma-ayuda").hidden = false; };
  el("luma-cerrar").onclick = () => { el("luma-ayuda").hidden = true; };
  vi.spyOn(HTMLElement.prototype, "getClientRects").mockImplementation(function (this: HTMLElement) {
    return { length: this.closest("[hidden]") ? 0 : 1 } as DOMRectList;
  });
});

function momentos(): void {
  document.body.dataset.ficha = "momentos";
  el("btn-mas-formas").hidden = true;
  el("origenes").insertAdjacentHTML("afterbegin", '<button id="momento-subir"></button><button id="momento-agregar" hidden></button>');
  document.body.insertAdjacentHTML("beforeend", `<div id="momento-agregar-menu" hidden>
    <button id="momento-agregar-subir"></button><button id="momento-agregar-cerrar"></button></div>`);
  const menu = el("momento-agregar-menu");
  menu.append(el("luma-q"), el("luma-ayuda"));
  el("momento-subir").onclick = () => { menu.hidden = false; };
  el("momento-agregar-cerrar").onclick = () => { menu.hidden = el("luma-ayuda").hidden = true; };
}

it("en momentos abre Luma o archivo y vuelve a cerrar el menú", () => {
  momentos();
  expect(comprobarOrigenes(false)).toBe(true);
  expect(el("momento-agregar-menu").hidden && el("luma-ayuda").hidden).toBe(true);
  el("momento-agregar-subir").disabled = true;
  expect(comprobarOrigenes(false)).toBe(false);
});

it.each(["momento-subir", "momento-agregar", "momento-agregar-subir"])("en el ensayo también detecta si se ve o falta %s", (id) => {
  momentos();
  ensayo();
  expect(comprobarOrigenes(true)).toBe(true);
  document.body.append(el(id));
  el(id).hidden = false;
  expect(comprobarOrigenes(true)).toBe(false);
  el(id).remove();
  expect(comprobarOrigenes(true)).toBe(false);
});

it("en el mundo mira el botón de la lista que abre el mismo menú", () => {
  momentos();
  document.body.dataset.mundoVivo = "";
  el("momento-subir").hidden = true;
  document.body.insertAdjacentHTML("beforeend", '<button id="mundo-archivo"></button>');
  el("mundo-archivo").onclick = () => el("momento-subir").click();
  expect(comprobarOrigenes(false)).toBe(true);
  ensayo();
  expect(comprobarOrigenes(true)).toBe(false);
  el("mundo-archivo").hidden = true;
  expect(comprobarOrigenes(true)).toBe(true);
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
