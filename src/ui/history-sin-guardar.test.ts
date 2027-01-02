// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { lineaDePrueba } from "../campana/cuentas-de-prueba";
import { T } from "../i18n";
import { listHash } from "../protocol/canonical";
import { bytesToHex } from "../protocol/quicknet";

/**
 * Mis sorteos con una lista que no quedó guardada en Stellar (docs/ux.md, principio 12): no se retoma ni se termina. Si quedó a medias, un
 * toque la devuelve al cuadro, con su premio y cuántos ganan, y se sortea de nuevo. Los que quedaron guardados siguen como siempre.
 */
const h = vi.hoisted(() => ({ dice: vi.fn() }));
vi.mock("./wallet-ui", async (orig) => ({ ...(await orig<object>()), decirEnUnaLinea: h.dice }));

const WHO = "GBZQHWXF4I4ERXBLLHLQOENNXIJMHDGIYMFDYZVNX5KZM4OXTY4BDSQY", VERIFICAR = "https://tinkazo.app/verificar.html#rX";
const GENTE = ["Ana Quispe", "Beto Mamani", "Carla Choque", "Dani Flores"];
const $ = <E extends HTMLElement = HTMLElement>(id: string): E => document.getElementById(id) as E;
const cuadro = (): string => $<HTMLTextAreaElement>("ta").value;
const aviso = (): string | null => ($("pendiente").style.display === "none" ? null : ($("pendiente").textContent ?? ""));
const tarjeta = (): HTMLElement => document.querySelector("#hist-list .hist-card, #hist-list li, #hist-list article") ?? $("hist-list");
const botones = (): (string | undefined)[] => [...$("hist-list").querySelectorAll("button, a")].map((b) => b.textContent?.trim());
const deNuevo = (): HTMLElement | null => $("hist-list").querySelector("[data-retomar]");

/** La página con la mesa armada, sin nada en el cuadro, y una fila en Mis sorteos. */
async function conUnaFila(mas: Record<string, unknown> = {}): Promise<typeof import("../state").app> {
  const participants = await import("./participants");
  participants.bindParticipants();
  (await import("./premios")).montarPremios();
  (await import("./ganadores")).montarGanadores();
  const hist = await import("./history"), names = (mas.names as string[] | undefined) ?? GENTE;
  const fila = { organizer: WHO, listHash: bytesToHex(listHash(names)), count: names.length, numWinners: 2, round: 4242, sealedAt: Math.floor(Date.now() / 1000) - 600, prize: "1.er premio: Bici, 2.º premio: Termo", names, ...mas };
  hist.remember(fila);
  hist.renderHistory(WHO);
  return (await import("../state")).app;
}

beforeEach(async () => {
  vi.resetModules();
  h.dice.mockReset();
  localStorage.clear();
  sessionStorage.clear();
  localStorage.setItem("tinkazo.lang", "es");
  history.replaceState(null, "", "/#sorteos");
  document.body.innerHTML = new DOMParser().parseFromString(readFileSync(resolve("index.html"), "utf8"), "text/html").body.innerHTML;
  HTMLElement.prototype.scrollTo ??= () => undefined;
  Element.prototype.scrollIntoView ??= () => undefined;
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: false, media: q, addEventListener: () => undefined, removeEventListener: () => undefined, addListener: () => undefined, removeListener: () => undefined }));
  // La cadena no contesta: lo que se mira es lo de este navegador.
  vi.stubGlobal("fetch", () => new Promise(() => undefined));
});
afterEach(async () => {
  await vi.dynamicImportSettled();
  vi.unstubAllGlobals();
});

describe("una lista que no se llegó a guardar y quedó a medias", () => {
  it("lo dice, y ofrece sortearla de nuevo en vez de terminarla, en la tarjeta y en el aviso, en los dos idiomas", async () => {
    await conUnaFila({ sinSello: true });
    expect(tarjeta().textContent).toContain("Esta lista no se llegó a guardar.");
    expect([deNuevo()?.textContent, aviso()]).toEqual(["Sortear de nuevo", "Esta lista no se llegó a guardar.Sortear de nuevo"]);
    for (const no of [T.es.histResume, T.es.histSeeProof, T.es.pendienteBtn]) expect(botones()).not.toContain(no);
    (await import("../i18n")).setLang("en");
    (await import("./history")).renderHistory(WHO);
    expect([deNuevo()?.textContent, aviso()]).toEqual(["Draw it again", "This list was never saved.Draw it again"]);
  });

  it.each(["la tarjeta", "el aviso"])("desde %s, la lista vuelve al cuadro con sus premios y cuántos ganan, y no queda ningún sorteo a medias en la pantalla", async (desde) => {
    const app = await conUnaFila();
    (desde === "el aviso" ? $("pendiente").querySelector<HTMLElement>("[data-retomar-pendiente]") : deNuevo())?.click();
    await vi.waitFor(() => expect(cuadro()).toBe(GENTE.join("\n")), { timeout: 20_000 });
    await vi.waitFor(() => expect(aviso()).toBeNull());
    expect([$<HTMLInputElement>("prize").value, document.querySelector<HTMLInputElement>('input[data-lugar="2"]')?.value, $<HTMLInputElement>("nw").value]).toEqual(["Bici", "Termo", "2"]);
    expect([app.frozen, app.drawn, location.hash, $("btn-recuperar").style.display]).toEqual([null, null, "#sortear", "none"]);
    expect(h.dice).not.toHaveBeenCalled();
  });

  it("si había otra lista escrita, no se pierde: queda a un toque", async () => {
    await conUnaFila();
    const { setList, recuperarLaPisada } = await import("./participants");
    setList("Eva Rojas\nFede Paz");
    deNuevo()?.click();
    await vi.waitFor(() => expect(cuadro()).toBe(GENTE.join("\n")), { timeout: 20_000 });
    expect($("btn-recuperar").style.display).toBe("");
    expect([recuperarLaPisada(), cuadro()]).toEqual([true, "Eva Rojas\nFede Paz"]);
  });

  it("con otro sorteo cerrado en la pantalla, primero ese: lo dice y no toca nada", async () => {
    await conUnaFila();
    $("sec-frozen").style.display = "block";
    deNuevo()?.click();
    await vi.waitFor(() => expect(h.dice).toHaveBeenCalledWith(T.es.histPrimeroEste), { timeout: 20_000 });
    expect([cuadro(), location.hash]).toEqual(["", "#sortear"]);
  });

  it.each([["Turnos de limpieza", false], ["Amigo secreto", true]])("%s vuelve con su modo", async (prize, amigo) => {
    await conUnaFila({ prize, numWinners: GENTE.length });
    deNuevo()?.click();
    await vi.waitFor(() => expect(cuadro()).toBe(GENTE.join("\n")), { timeout: 20_000 });
    const { modoAmigoActivo, modoTurnosActivo } = await import("./turnos");
    await vi.waitFor(() => expect([modoTurnosActivo(), modoAmigoActivo()]).toEqual([true, amigo]));
  });

  it("la lista de una campaña no va al cuadro, que sus líneas son códigos: lo dice, sin ofrecer nada", async () => {
    await conUnaFila({ names: [lineaDePrueba(1), lineaDePrueba(2), lineaDePrueba(3)], numWinners: 1, prize: "Termo" });
    expect(tarjeta().textContent).toContain("No quedó guardado. No se puede comprobar.");
    expect(deNuevo()).toBeNull();
  });
});

describe("una lista sin guardar que se cortó con un premio ya mostrado", () => {
  const TRES = { numWinners: 3, prize: "1.er premio: Bici, 2.º premio: Termo, 3.er premio: Taza", winners: ["Ana Quispe", "Beto Mamani", "Carla Choque"], vistos: 1, sinSello: true, jugadoAt: Math.floor(Date.now() / 1000) - 60 };

  it("ofrece Ver el show, que sigue por el que falta, y no sortear de nuevo el que la sala ya festejó, en la tarjeta y en el aviso", async () => {
    await conUnaFila(TRES);
    expect([deNuevo()?.textContent, botones().includes(String(T.es.histDeNuevo))]).toEqual([T.es.histVerShow, false]);
    expect(tarjeta().textContent).toContain("No quedó guardado. No se puede comprobar.");
    expect(aviso()).toMatch(/^No quedó guardado\. No se puede comprobar\.Ver el show/);
    // De los que faltan no se dice quién ganó.
    for (const n of ["Ana Quispe", "Beto Mamani"]) expect(aviso()).not.toContain(n);
  });

  it("el toque retoma ese sorteo, con su número y por el premio que falta: la lista no vuelve al cuadro para empezar otro", async () => {
    const app = await conUnaFila(TRES);
    deNuevo()?.click();
    await vi.waitFor(() => expect(app.frozen).toMatchObject({ round: 4242, numWinners: 3, sinSello: true, deAntes: { vistos: 1 } }), { timeout: 20_000 });
  });

  it("si no llegó a mostrar a nadie, se sortea de nuevo", async () => {
    await conUnaFila({ ...TRES, vistos: 0 });
    expect(deNuevo()?.textContent).toBe(T.es.histDeNuevo);
  });
});

describe("una lista que la red guardó con la página cerrada", () => {
  const deLaRed = (mas: object = {}) => ({ id: "31", contract: "C1", organizer: WHO, listHash: bytesToHex(listHash(GENTE)), count: GENTE.length, numWinners: 2, round: 4242, sealedAt: 1_798_000_005, prize: "Termo", meta: "Termo", drawn: false, ...mas });
  const deAca = (mas: object = {}) => ({ organizer: WHO, listHash: bytesToHex(listHash(GENTE)), count: GENTE.length, numWinners: 2, round: 4242, sealedAt: 1_798_000_000, prize: "Termo", names: GENTE, sinSello: true as const, ...mas });

  it("es la misma: queda una sola fila, con su número y su lista, y deja de decir que no se guardó", async () => {
    const { mergeWithChain } = await import("./history"), juntas = mergeWithChain([deAca()], [deLaRed()] as never);
    expect(juntas).toEqual([expect.objectContaining({ id: "31", contract: "C1", names: GENTE })]);
    expect(juntas[0]).not.toHaveProperty("sinSello");
    expect(juntas[0]).not.toHaveProperty("fromChain");
  });

  it("si acá ya había salido, pierde el comprobante de antes, que no lleva su número, y falta guardarlo solo si en la red no se sorteó", async () => {
    const { falteGrabar, mergeWithChain } = await import("./history"), { network } = await import("../stellar/config");
    const salio = deAca({ winners: ["Ana Quispe", "Beto Mamani"], proof: VERIFICAR }), una = (mas: object) => mergeWithChain([salio], [deLaRed({ contract: network.contractId, ...mas })] as never)[0];
    const sellado = una({}), sorteado = una({ drawn: true, winners: [0, 1] });
    for (const e of [sellado, sorteado]) {
      expect(e).toMatchObject({ id: "31", winners: ["Ana Quispe", "Beto Mamani"] });
      expect(e).not.toHaveProperty("proof");
    }
    expect([sellado, sorteado].map((e) => !!e && falteGrabar(e))).toEqual([true, false]);
  });

  it("al anotarse con su número, el comprobante de antes tampoco vuelve: la tarjeta ofrece rearmarlo y no compartir el viejo", async () => {
    await conUnaFila({ sinSello: true, winners: ["Ana Quispe", "Beto Mamani"], proof: VERIFICAR });
    const { remember, renderHistory } = await import("./history");
    remember({ ...deAca(), sealedAt: Math.floor(Date.now() / 1000) - 600, id: "31", winners: ["Ana Quispe", "Beto Mamani"], sinSello: false });
    renderHistory(WHO);
    expect(botones()).toContain(T.es.histRebuild);
    for (const no of [T.es.histSeeProof, T.es.cmpBtn]) expect(botones()).not.toContain(no);
  });

  it.each([["otra cuenta", { organizer: "GOTRA" }], ["otro número público", { round: 4243 }], ["otra cantidad de premios", { numWinners: 1 }], ["otra lista", { listHash: "ab".repeat(32) }]])("con %s no es la misma", async (_, mas) => {
    const { mergeWithChain } = await import("./history");
    expect(mergeWithChain([deAca()], [deLaRed(mas)] as never)).toHaveLength(2);
  });

  it("dos guardados de esa lista no se juntan en una fila", async () => {
    const { mergeWithChain } = await import("./history");
    expect(mergeWithChain([deAca()], [deLaRed(), deLaRed({ id: "32" })] as never).map((e) => e.id).sort()).toEqual(["31", "32"]);
  });
});

describe("los demás", () => {
  it("uno sin guardar que ya salió dice que no se puede comprobar y guarda su enlace: no hay nada que terminar", async () => {
    await conUnaFila({ winners: ["Ana Quispe", "Beto Mamani"], proof: VERIFICAR });
    expect(tarjeta().textContent).toContain("No quedó guardado. No se puede comprobar.");
    // Antes del nombre: arriba dice Sin guardar y no Sorteado, y el dibujo no corona a nadie.
    expect(tarjeta().querySelector(".hc-estado")?.textContent).toBe("Sin guardar");
    const todo = tarjeta().textContent ?? "";
    expect(todo.indexOf("Ana Quispe")).toBeGreaterThan(todo.indexOf("No quedó guardado."));
    expect([deNuevo(), aviso(), botones().includes(String(T.es.histSeeProof))]).toEqual([null, null, true]);
  });

  it("uno guardado que quedó a medias se retoma como siempre", async () => {
    await conUnaFila({ id: "7" });
    expect(deNuevo()?.textContent).toBe(T.es.histResume);
    expect(aviso()).toContain(T.es.pendienteBtn);
    expect(tarjeta().textContent).not.toMatch(/no se llegó a guardar|No quedó guardado/);
  });
});
