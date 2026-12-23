// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../qr", () => ({ pintarQrDelComprobante: vi.fn(async () => true) }));
vi.mock("../../enlace-corto", async (de) => ({ ...(await de<object>()), acortar: vi.fn(async () => null) }));
import { app, type Beacon } from "../../state";
import { pantallaDelShow, type ShowQueEmpieza } from "./enganche";
import { montarElShow } from "./show";

/**
 * No está, con varios que ganaron arriba del escenario (#775): en el celular el de cada persona está escondido, así que abajo va uno que
 * pregunta quién. Nada se sortea de nuevo sin el Sí.
 */
const NOMBRES = ["Ana Paz", "Beto Ríos", "Carla Soto", "Diego Luna", "Eva Nina"];
const PREMIOS = "1.er premio: Bici, 2.º premio: Termo, 3.er premio: Taza";
const $ = <E extends HTMLElement>(q: string): E => document.querySelector<E>(q) as E;
const abre = (): HTMLButtonElement => $("#sg-falta-abre");
const nombres = (): string[] => [...document.querySelectorAll(".sg-falta-lista button")].map((b) => b.textContent ?? "");
const noEsta = vi.fn();

function ganaron(winners: number[], premio = PREMIOS, mas: Partial<ShowQueEmpieza> = {}, conNoEsta = true, enlace = Promise.resolve("")): void {
  app.frozen = { names: NOMBRES, listHash: "ab", ts: 0, at: "-", prize: premio, round: 7 } as unknown as typeof app.frozen;
  app.drawn = { beacon: { round: 7, randomness: "ab".repeat(32), signature: "" } as Beacon, winners } as typeof app.drawn;
  const s: ShowQueEmpieza = { nombres: NOMBRES, ganadores: winners, premio, vistos: [], total: winners.length, turnos: false, stand: false, ...mas };
  pantallaDelShow()?.resultado(s, { enlace, corto: false, volverA: $("#btn-proof"), vistos: winners.map((_, k) => k), recien: 0, verATodos: true, noEsta: conNoEsta ? noEsta : null });
}

beforeEach(() => {
  document.body.innerHTML = `<div id="stadium"></div><div id="winner-box"><div id="winner-cards"></div>
    <section id="again-row"><div class="row" id="again-acciones"><button class="primary" id="btn-again-sin">Otro sorteo</button><button class="ghost" id="btn-proof">Compartir</button></div></section>
    <details id="mas-resultado"><summary>Más</summary><div class="row"><button id="btn-copy">Copiar</button></div></details></div>`;
  document.body.dataset.mundo = "1";
  noEsta.mockClear();
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  montarElShow();
});
afterEach(() => {
  document.querySelector<HTMLButtonElement>(".sg-x")?.click();
  pantallaDelShow()?.noEstaba(null);
  vi.restoreAllMocks();
  app.frozen = app.drawn = null;
});

describe("No está, uno solo para todos", () => {
  it("pregunta quién con el nombre y el premio de cada uno, y sortea de nuevo recién con el Sí", () => {
    ganaron([1, 3, 4]);
    expect([abre().textContent, abre().getAttribute("aria-expanded")]).toEqual(["No está", "false"]);
    abre().click();
    expect(abre().getAttribute("aria-expanded")).toBe("true");
    expect($(".sg-falta-t").textContent).toBe("¿Quién no está?");
    expect(nombres()).toEqual(["Beto Ríos Bici", "Diego Luna Termo", "Eva Nina Taza"]);
    // El teclado y el lector siguen en la lista.
    expect(document.activeElement).toBe($(".sg-falta-lista button"));
    document.querySelectorAll<HTMLButtonElement>(".sg-falta-lista button")[1]?.click();
    expect($(".sg-falta-panel .ausente-q").textContent).toContain("¿No está Diego Luna?");
    // Dos Enter seguidos no borran a nadie: el foco queda en Cancelar.
    expect(document.activeElement).toBe($(".sg-falta-panel [data-ausente-no]"));
    expect(noEsta).not.toHaveBeenCalled();
    $("[data-ausente-si]").click();
    expect(noEsta.mock.calls).toEqual([[1]]);
    expect(document.querySelector(".sg")).toBeNull();
  });

  it("Cancelar cierra la lista y la pregunta, y el foco vuelve al botón", () => {
    ganaron([1, 3, 4]);
    for (const cerrar of [".sg-falta-no", "[data-ausente-no]"]) {
      abre().click();
      if (cerrar !== ".sg-falta-no") $(".sg-falta-lista button").click();
      $(cerrar).click();
      expect(document.querySelector(".sg-falta-panel"), cerrar).toBeNull();
      expect(document.activeElement, cerrar).toBe(abre());
    }
    expect(noEsta).not.toHaveBeenCalled();
  });

  it("Escape cierra de a una cosa: primero la lista, y quienes ganaron siguen a la vista", () => {
    ganaron([1, 3, 4]);
    abre().click();
    dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", cancelable: true }));
    expect([document.querySelector(".sg-falta-panel"), document.querySelector(".sg") !== null]).toEqual([null, true]);
  });

  it("lo que abre Más y esto no quedan uno encima del otro", () => {
    ganaron([1, 3, 4]);
    const mas = $<HTMLDetailsElement>("#mas-resultado");
    mas.open = true;
    abre().click();
    expect(mas.open).toBe(false);
    mas.querySelector("summary")?.click();
    expect(document.querySelector(".sg-falta-panel")).toBeNull();
  });

  it("quien ganó en un sorteo de antes no sale en la lista, y si queda uno solo se pregunta directo por él", () => {
    ganaron([1, 3, 4]);
    pantallaDelShow()?.noEstaba({ nombre: "Beto Ríos", premio: PREMIOS });
    ganaron([0], "Bici");
    abre().click();
    expect(document.querySelector(".sg-falta-lista")).toBeNull();
    expect($(".sg-falta-panel .ausente-q").textContent).toContain("¿No está Ana Paz?");
  });

  it("sin No está que ofrecer no hay botón, y tampoco con uno solo en su escena, que ya lo tiene", () => {
    ganaron([1, 3, 4], PREMIOS, {}, false);
    expect(abre()).toBeNull();
    $(".sg-x").click();
    ganaron([1], "Bici");
    expect(abre()).toBeNull();
    expect(document.querySelectorAll(".sg-abajo .ausente")).toHaveLength(1);
  });

  it("el QR ya tiene su lugar cuando llega, y la lista no se mueve. Si no va a haber, se acomoda otra vez con ese lugar", async () => {
    // Nada mide en jsdom: se cuenta cada vez que la tabla se acomoda.
    ganaron([1, 3, 4], PREMIOS, {}, true, Promise.resolve("https://example.org/verificar.html#r=1"));
    const llega = vi.spyOn($(".sg-tabla").style, "setProperty");
    await vi.waitFor(() => expect($(".sg-qr").hidden).toBe(false));
    expect(llega).not.toHaveBeenCalled();
    $(".sg-x").click();
    ganaron([1, 3, 4], PREMIOS, {}, true, Promise.resolve(""));
    const falta = vi.spyOn($(".sg-tabla").style, "setProperty");
    await vi.waitFor(() => expect($(".sg").classList.contains("sg-con-qr")).toBe(false));
    expect(falta).toHaveBeenCalled();
  });

  it("se ve justo cuando el de cada persona está escondido", () => {
    const hoja = (f: string): string => readFileSync(join(process.cwd(), "src/ui/show", f), "utf8");
    expect(hoja("ganaron.css")).toContain(".sg-varias-filas:not(.sg-en-lista) li:not(.sg-tocado, :focus-within) .sg-ausente { opacity: 0;");
    expect(hoja("quien-falta.css")).toContain(".sg-todos:has(.sg-varias-filas:not(.sg-en-lista)) .sg-falta { display: block; }");
    // En el celular va siempre, y la lista no repite uno por persona: así entran los diez.
    const celular = hoja("quien-falta.css").split("@media (max-width: 699px), (max-height: 520px) {")[1]?.split("\n}")[0] ?? "";
    expect(celular).toContain(".sg-todos .sg-falta { display: block; }");
    expect(celular).toMatch(/\.sg-ausente:not\(:has\(\.ausente-q\)\) \{ display: none; \}/);
  });
});
