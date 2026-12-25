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

it.each(["sumarlo desde el evento", "sumarlo desde su tarjeta", "sacarlo"])("%s manda a su página los sorteos que tiene ahora", async (que) => {
  vi.stubGlobal("CompressionStream", undefined);
  const { proofUrl } = await import("../protocol/proof"), { loAnotado } = await import("../evento-ahora/anotado"), h = await import("./history");
  const sealedAt = Math.floor(Date.now() / 1000) - 3600, proof = await proofUrl({ v: 1, names: ["Ana", "Nora"], round: 107, sealedAt, prize: "Bici" } as never);
  h.remember({ organizer: WHO, listHash: "h7", count: 2, numWinners: 1, round: 107, sealedAt, prize: "Bici", names: ["Ana", "Nora"], winners: ["Ana"], id: "7", proof });
  if (que === "sacarlo") localStorage.setItem("tinkazo.eventos.testnet", JSON.stringify([{ id: "e1", nombre: "Feria", organizer: WHO, sorteos: [{ enlace: proof, ganadores: ["Ana"] }] }]));
  h.renderHistory(WHO);
  expect([loAnotado().ahora?.falta, pedidos]).toEqual([undefined, []]);
  const tarjeta = document.querySelector<HTMLSelectElement>("select[data-sumar]");
  if (que === "sumarlo desde su tarjeta") {
    if (tarjeta) tarjeta.value = "e1";
    tarjeta?.dispatchEvent(new Event("change", { bubbles: true }));
  } else document.querySelector<HTMLButtonElement>(que === "sacarlo" ? "[data-evento-quitar]" : "[data-evento-sumar]")?.click();
  // Si se cierra la página antes de que llegue, queda anotado que falta.
  expect(loAnotado().ahora?.falta).toBe(true);
  await pronto(() => expect(pedidos).toContain("POST"));
});

it("dónde se va a ver un sorteo se lee antes de sumarlo, en el renglón del evento y al elegirlo desde su tarjeta", async () => {
  vi.stubGlobal("CompressionStream", undefined);
  const { proofUrl } = await import("../protocol/proof"), h = await import("./history"), { setLang } = await import("../i18n");
  const sealedAt = Math.floor(Date.now() / 1000) - 3600, proof = await proofUrl({ v: 1, names: ["Ana", "Nora"], round: 107, sealedAt, prize: "Bici" } as never);
  localStorage.setItem("tinkazo.eventos.testnet", JSON.stringify([{ id: "e1", nombre: "Feria", organizer: WHO, sorteos: [] }, { id: "e2", nombre: "Cena", organizer: WHO, sorteos: [] }]));
  h.remember({ organizer: WHO, listHash: "h7", count: 2, numWinners: 1, round: 107, sealedAt, prize: "Bici", names: ["Ana", "Nora"], winners: ["Ana"], id: "7", proof });
  const lee = (): Array<string | null | undefined> => {
    h.renderHistory(WHO);
    const sumar = document.querySelector("#evn-c-e1 [data-evento-sumar]");
    return [document.getElementById(sumar?.getAttribute("aria-describedby") ?? "")?.textContent, ...[...document.querySelectorAll("select[data-sumar] option")].slice(1).map((o) => o.textContent)];
  };
  expect(lee()).toEqual([`0 sorteos. Lo que sumes se va a ver en ${location.host}/feria.`, `Feria, se va a ver en ${location.host}/feria`, "Cena"]);
  setLang("en");
  expect(lee()).toEqual([`0 draws. What you add will show at ${location.host}/feria.`, `Feria, it will show at ${location.host}/feria`, "Cena"]);
  setLang("es");
});

/** Un sorteo suelto, que se puede sumar. */
async function unoSuelto(): Promise<typeof import("./history")> {
  vi.stubGlobal("CompressionStream", undefined);
  const { proofUrl } = await import("../protocol/proof"), h = await import("./history");
  const sealedAt = Math.floor(Date.now() / 1000) - 3600, proof = await proofUrl({ v: 1, names: ["Ana", "Nora"], round: 107, sealedAt, prize: "Bici" } as never);
  h.remember({ organizer: WHO, listHash: "h7", count: 2, numWinners: 1, round: 107, sealedAt, prize: "Bici", names: ["Ana", "Nora"], winners: ["Ana"], id: "7", proof });
  return h;
}
const dondeDice = (): Array<string | null | undefined> => [document.getElementById("evn-ve-e1")?.textContent, document.querySelector('select[data-sumar] option[value="e1"]')?.textContent];

it("una dirección pedida que todavía no abre no se nombra: puede ser de otra persona", async () => {
  localStorage.setItem("tinkazo.nombres", "{}");
  localStorage.setItem("tinkazo.evento-de-ahora.testnet", JSON.stringify({ ahora: { id: "e1", nombre: "Feria", cuenta: WHO, t: Date.now(), pide: "feria" } }));
  (await unoSuelto()).renderHistory(WHO);
  expect(dondeDice()).toEqual(["0 sorteos", "Feria"]);
});

it("la dirección que se elige o se saca con Mis sorteos a la vista se lee antes de sumar, sin perder lo que se está escribiendo", async () => {
  localStorage.setItem("tinkazo.nombres", "{}");
  localStorage.removeItem("tinkazo.evento-de-ahora.testnet");
  (await unoSuelto()).renderHistory(WHO);
  expect(dondeDice()).toEqual(["0 sorteos", "Feria"]);
  const campo = document.querySelector<HTMLInputElement>("#evn-n-e1") as HTMLInputElement;
  campo.value = "Feria del li";
  // Como al compartirlo desde acá: la anota la pantalla de compartir.
  vi.stubGlobal("fetch", async (_: string, init: RequestInit = {}) => (init.method === "DELETE" ? new Response(null, { status: 204 }) : Response.json({ permiso: "P".repeat(22) }, { status: 201 })));
  const { ponerNombre, dejarNombre } = await import("../nombre/mio");
  expect(await ponerNombre("evento:testnet:e1", "la-feria", { id: "abcdefgh", clave: "K".repeat(22), permiso: "Q".repeat(22) })).toBe("listo");
  expect(dondeDice()).toEqual([`0 sorteos. Lo que sumes se va a ver en ${location.host}/la-feria.`, `Feria, se va a ver en ${location.host}/la-feria`]);
  expect(await dejarNombre("evento:testnet:e1")).toBe(true);
  expect([...dondeDice(), document.querySelector<HTMLInputElement>("#evn-n-e1")?.value]).toEqual(["0 sorteos", "Feria", "Feria del li"]);
});

it("sacarle un sorteo a uno con la dirección de antes no la deja suelta: borrarlo la nombra y la cierra", async () => {
  vi.stubGlobal("CompressionStream", undefined);
  const { proofUrl } = await import("../protocol/proof"), h = await import("./history");
  const sealedAt = Math.floor(Date.now() / 1000) - 3600, enlaces = await Promise.all([107, 108].map((round) => proofUrl({ v: 1, names: ["Ana", "Nora"], round, sealedAt, prize: "Bici" } as never)));
  localStorage.removeItem("tinkazo.evento-de-ahora.testnet");
  localStorage.setItem("tinkazo.eventos.testnet", JSON.stringify([{ id: "e2", nombre: "Cena", organizer: WHO, sorteos: enlaces.map((enlace) => ({ enlace, ganadores: ["Ana"] })) }]));
  localStorage.setItem("tinkazo.nombres", JSON.stringify({ "evento:Cena": { dir: "cena", permiso: "P".repeat(22), enlace: "abcdefgh", t: Date.now(), sorteos: [107, 108].map((r) => `${r}.${sealedAt}.2`) } }));
  h.renderHistory(WHO);
  document.querySelector<HTMLButtonElement>("[data-evento-quitar]")?.click();
  await pronto(() => expect(JSON.parse(localStorage.getItem("tinkazo.eventos.testnet") ?? "[]")[0].sorteos).toHaveLength(1));
  document.querySelector<HTMLButtonElement>("[data-evento-borrar]")?.click();
  await pronto(() => expect(dijo).toContain(`${location.host}/cena deja de abrir.`));
  await pronto(() => expect(pedidos).toContain("DELETE"));
});

it("un grupo del día que ya tenía dirección la conserva al ponerle nombre, y no publica nada hasta mandarlo", async () => {
  vi.stubGlobal("CompressionStream", undefined);
  const { proofUrl } = await import("../protocol/proof"), h = await import("./history");
  const sealedAt = Math.floor(Date.now() / 1000) - 3600, proof = await proofUrl({ v: 1, names: ["Ana", "Nora"], round: 107, sealedAt, prize: "Bici" } as never);
  localStorage.setItem("tinkazo.eventos.testnet", "[]");
  localStorage.setItem("tinkazo.nombres", JSON.stringify({ "evento:Los de hoy": { dir: "la-noche", permiso: "P".repeat(22), enlace: "abcdefgh", t: Date.now(), sorteos: [`107.${sealedAt}.2`] } }));
  h.remember({ organizer: WHO, listHash: "h7", count: 2, numWinners: 1, round: 107, sealedAt, prize: "Bici", names: ["Ana", "Nora"], winners: ["Ana"], id: "7", proof });
  h.renderHistory(WHO);
  document.querySelector<HTMLButtonElement>("[data-nombrar-ultimo]")?.click();
  await pronto(() => expect(localStorage.getItem("tinkazo.nombres")).toContain("evento:testnet:"));
  await pronto(() => expect(localStorage.getItem("tinkazo.eventos-por-llevar.testnet")).toBeNull());
  // Sigue llevando al enlace de antes.
  expect([Object.values(JSON.parse(localStorage.getItem("tinkazo.nombres") ?? "{}") as Record<string, { enlace: string }>).map((m) => m.enlace), pedidos.includes("PUT")]).toEqual([["abcdefgh"], false]);
  expect(Object.values(JSON.parse(localStorage.getItem("tinkazo.nombres") ?? "{}") as Record<string, { dir: string }>).map((m) => m.dir)).toEqual(["la-noche"]);
  expect(Object.keys(JSON.parse(localStorage.getItem("tinkazo.nombres") ?? "{}") as object)[0]).toMatch(/^evento:testnet:/);
});
