// @vitest-environment jsdom
// Un evento con su dirección (#854), en Mis sorteos: borrarlo la cierra y se dice antes, y cambiarle el nombre llega a la herramienta.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const WHO = "GBZQHWXF4I4ERXBLLHLQOENNXIJMHDGIYMFDYZVNX5KZM4OXTY4BDSQY";
/** Con la batería entera corriendo a la vez, un segundo no siempre alcanza. */
const pronto = (f: () => unknown) => vi.waitFor(f, { timeout: 10_000 });
const pedidos: string[] = [];
let dijo = "";

beforeEach(() => {
  vi.resetModules();
  localStorage.clear();
  pedidos.length = 0;
  dijo = "";
  const html = readFileSync(resolve(process.cwd(), "index.html"), "utf8"), desde = html.indexOf('<section class="block app-only tab-hist" id="sec-history"');
  document.body.innerHTML = html.slice(desde, html.indexOf("</section>", desde) + "</section>".length);
  vi.stubEnv("VITE_NOMBRES", "1");
  vi.stubGlobal("fetch", async (_: string, init: RequestInit = {}) => {
    pedidos.push(init.method ?? "GET");
    return new Response(null, { status: 204 });
  });
  vi.stubGlobal("CSS", { escape: (x: string) => x });
  vi.stubGlobal("confirm", (x: string) => ((dijo = x), true));
  localStorage.setItem("tinkazo.eventos.testnet", JSON.stringify([{ id: "e1", nombre: "Feria", organizer: WHO, sorteos: [] }]));
  localStorage.setItem("tinkazo.evento-de-ahora.testnet", JSON.stringify({ ahora: { id: "e1", nombre: "Feria", cuenta: WHO, t: Date.now(), dir: "feria" } }));
  localStorage.setItem("tinkazo.nombres", JSON.stringify({ "evento:testnet:e1": { dir: "feria", permiso: "P".repeat(22), enlace: "abcdefgh", t: Date.now() } }));
});
afterEach(async () => {
  // Lo que quedó viajando termina acá, y no en la prueba que sigue.
  localStorage.clear();
  const { sacarLaDireccion } = await import("../evento-ahora/juntar");
  await sacarLaDireccion();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it("al borrarlo se dice que su dirección deja de abrir, deja de ser el de ahora y se le avisa al servicio", async () => {
  (await import("./history")).renderHistory(WHO);
  document.querySelector<HTMLButtonElement>("[data-evento-borrar]")?.click();
  await pronto(() => expect(pedidos).toContain("DELETE"));
  expect(dijo).toContain(`${location.host}/feria deja de abrir.`);
  expect((await import("../evento-ahora/anotado")).loAnotado()).toEqual({});
  expect([localStorage.getItem("tinkazo.eventos.testnet"), localStorage.getItem("tinkazo.nombres")]).toEqual(["[]", "{}"]);
});

it("al borrar el historial se dice qué direcciones dejan de abrir, y dejan de abrir", async () => {
  const h = await import("./history");
  expect(await h.queDejaDeAbrir("OTRA")).toBe("");
  expect(await h.queDejaDeAbrir(WHO)).toBe(`${location.host}/feria deja de abrir.`);
  h.forget(WHO);
  await pronto(() => expect(pedidos).toContain("DELETE"));
  expect([localStorage.getItem("tinkazo.eventos.testnet"), localStorage.getItem("tinkazo.nombres")]).toEqual(["[]", "{}"]);
});

it("con otro nombre, la herramienta dice el nuevo y la dirección queda", async () => {
  (await import("./history")).renderHistory(WHO);
  const campo = document.querySelector<HTMLInputElement>("#evn-n-e1") as HTMLInputElement;
  campo.value = "Feria del libro";
  campo.form?.requestSubmit();
  expect((await import("../evento-ahora/anotado")).loAnotado().ahora).toMatchObject({ nombre: "Feria del libro", dir: "feria" });
});
