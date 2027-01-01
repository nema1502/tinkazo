// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Un show que tira la pestaña se cuenta, y desde el segundo la página del evento no lo arranca sola. Recargar con el show andando, irse a
 * otra aplicación o cerrarlo no es un show que se cayó.
 */
let ahora = 0, tapada = false;
const oyen: [EventTarget, string, EventListenerOrEventListenerObject][] = [], dejarDeOir = (): void => oyen.splice(0).forEach(([de, que, f]) => de.removeEventListener(que, f));
/** Otra carga de la página en la misma pestaña, sin que la de antes haya avisado nada. Esa ya no oye. */
const cargar = async () => (dejarDeOir(), vi.resetModules(), import("./shows-sin-final"));
const tapar = (si: boolean): void => {
  tapada = si;
  document.dispatchEvent(new Event("visibilitychange"));
};
const irse = (): void => void (window.dispatchEvent(new Event("pagehide")), tapar(true));
/** La pestaña se cayó dos veces con ese show. */
async function dosCaidas(clave = "1:aa:1") {
  (await cargar()).empiezaElShow(clave);
  (await cargar()).empiezaElShow(clave);
  return cargar();
}

beforeEach(() => {
  sessionStorage.clear();
  [ahora, tapada] = [1000, false];
  for (const de of [window, document]) {
    const oir = de.addEventListener.bind(de) as EventTarget["addEventListener"];
    vi.spyOn(de as EventTarget, "addEventListener").mockImplementation((que, f, como) => {
      if (f) oyen.push([de, que, f]);
      oir(que, f, como);
    });
  }
  vi.spyOn(performance, "now").mockImplementation(() => ahora);
  vi.spyOn(document, "hidden", "get").mockImplementation(() => tapada);
});
afterEach(() => {
  dejarDeOir();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

describe("los shows que se fueron con la pestaña", () => {
  it("uno solo le pasa a cualquiera, desde el segundo no arranca solo, y solo ese", async () => {
    const m = await cargar();
    expect(m.seCayoSiempre("1:aa:1")).toBe(false);
    m.empiezaElShow("1:aa:1");
    expect((await cargar()).seCayoSiempre("1:aa:1")).toBe(false);
    const otra = await dosCaidas("2:bb:1");
    expect([otra.seCayoSiempre("2:bb:1"), otra.seCayoSiempre("1:aa:1")]).toEqual([true, false]);
  });

  it("sigue anotado al recargar, aunque se lo pida y se lo cierre, hasta que alguno corona", async () => {
    let m = await dosCaidas();
    irse();
    tapar(false);
    m = await cargar();
    expect(m.seCayoSiempre("1:aa:1")).toBe(true);
    m.empiezaElShow("1:aa:1");
    m.terminaElShow("1:aa:1", false);
    expect(m.seCayoSiempre("1:aa:1")).toBe(true);
    m.empiezaElShow("1:aa:1");
    m.terminaElShow("1:aa:1", true);
    expect([m.seCayoSiempre("1:aa:1"), (await cargar()).seCayoSiempre("1:aa:1")]).toEqual([false, false]);
    expect(sessionStorage.getItem("tinkazo.shows-sin-final")).toBeNull();
  });

  it("recargar con el show andando no cuenta, las veces que sea: también mucho después de empezar, o con su tarjeta a la vista", async () => {
    for (let van = 0; van < 4; van++) {
      const m = await cargar();
      expect(m.seCayoSiempre("1:aa:1")).toBe(false);
      m.empiezaElShow("1:aa:1");
      ahora += 60_000;
      if (van % 2) m.avanzaElShow();
      else document.body.innerHTML = `<div class="game-card"></div>`;
      irse();
      tapada = false;
      document.body.replaceChildren();
    }
  });

  it("recargar uno que se trabó o que nunca llegó sí cuenta", async () => {
    for (const avanza of [true, false]) {
      const m = await cargar();
      m.empiezaElShow("1:aa:1");
      if (avanza) m.avanzaElShow();
      ahora += 20_000;
      irse();
      tapada = false;
    }
    expect((await cargar()).seCayoSiempre("1:aa:1")).toBe(true);
  });

  it("si el teléfono cierra la pestaña mientras la persona está en otra aplicación, no es del show. Al volver se lo sigue mirando", async () => {
    for (let van = 0; van < 3; van++) {
      const m = await cargar();
      m.empiezaElShow("1:aa:1");
      tapar(true);
    }
    expect((await cargar()).seCayoSiempre("1:aa:1")).toBe(false);
    // Uno que empezó con la pestaña tapada se anota recién cuando alguien lo mira.
    (await cargar()).empiezaElShow("3:cc:1");
    expect(sessionStorage.getItem("tinkazo.shows-sin-final") ?? "").not.toContain("3:cc:1");
    tapar(false);
    expect(sessionStorage.getItem("tinkazo.shows-sin-final")).toContain("3:cc:1");
  });

  it("sin dónde anotarlo, o con lo anotado roto, todo sigue como siempre", async () => {
    sessionStorage.setItem("tinkazo.shows-sin-final", `{"no":"es una lista"}`);
    expect((await cargar()).seCayoSiempre("1:aa:1")).toBe(false);
    const falla = (): never => { throw new Error("sin permiso"); };
    vi.stubGlobal("sessionStorage", { getItem: falla, setItem: falla, removeItem: falla });
    const m = await dosCaidas();
    irse();
    m.terminaElShow("1:aa:1", true);
    expect(m.seCayoSiempre("1:aa:1")).toBe(false);
  });
});
