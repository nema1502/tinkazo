// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Quien toca Probar con un ejemplo antes de que baje el código: el vigía deja el toque guardado en el botón
 * (`scripts/lib/vigia-de-carga.test.mjs`), y acá la página ya bajó y lo cumple. El HTML, el ejemplo y la lista son los de verdad.
 */
const cuenta = vi.hoisted(() => ({ estado: "afuera", retoma: Promise.resolve() }));
vi.mock("./wallet-ui", () => ({
  MARCA_INGRESAR: "tinkazo.abrir",
  currentSession: () => null,
  refrescarPuerta: vi.fn(),
  estadoDeLaCuenta: () => ({ estado: cuenta.estado }),
  trasLaRetoma: () => cuenta.retoma,
}));
vi.mock("./freeze", () => ({ GUARDA_DESPUES_DE_SOLTAR_MS: 700, refreshFreezeLabel: vi.fn(), rotarJuego: vi.fn(), unfreeze: vi.fn() }));
vi.mock("./draw", () => ({ newDraw: vi.fn(), elegirOtroJuegoParaVer: vi.fn() }));
vi.mock("./siguiente", () => ({ actualizarPaso: vi.fn() }));
const campana = vi.hoisted(() => ({ viva: false }));
vi.mock("../campana/en-curso", () => ({ hayCampanaActiva: () => campana.viva }));

const html = readFileSync(join(process.cwd(), "index.html"), "utf8");

beforeEach(() => {
  vi.resetModules();
  vi.stubGlobal("scrollTo", () => undefined);
  cuenta.estado = "afuera";
  cuenta.retoma = Promise.resolve();
  campana.viva = false;
});
afterEach(() => {
  vi.unstubAllGlobals();
  sessionStorage.clear();
  history.replaceState(null, "", "/");
  for (const k of ["ensayo", "vista"]) document.body.removeAttribute(`data-${k}`);
  document.body.innerHTML = "";
});

/** La página que terminó de bajar, con el botón tocado antes o no, y todo lo de `main.ts` que va después de `initEnsayo`. */
async function llegaElCodigo({ tocado = true, direccion = "/", vista = "portada" } = {}) {
  history.replaceState(null, "", direccion);
  document.body.innerHTML = new DOMParser().parseFromString(html, "text/html").body.innerHTML;
  const boton = document.querySelector<HTMLElement>("[data-entrar-ensayo]") as HTMLElement;
  if (tocado) boton.setAttribute("aria-busy", "true");
  const [ensayo, modo, estado, p] = await Promise.all([import("./ensayo"), import("../ensayo-modo"), import("../state"), import("./participants")]);
  p.bindParticipants();
  document.body.dataset.vista = vista;
  const entro = vi.fn();
  document.addEventListener(modo.EVENTO_PRACTICA, entro);
  ensayo.initEnsayo();
  return { boton, modo, app: estado.app, entro, marcado: () => boton.getAttribute("aria-busy") === "true" };
}
/** Da los turnos que hagan falta para que se decida: el botón se suelta siempre, abra o no. */
const decide = (marcado: () => boolean) => vi.waitFor(() => expect(marcado()).toBe(false));

describe("el toque en Probar con un ejemplo que llegó antes que el código", () => {
  it("abre el ejemplo solo, una vez, recién con la página armada", async () => {
    const { modo, entro, marcado } = await llegaElCodigo();
    // En el mismo turno todavía falta armar el resto de la página.
    expect(modo.enEnsayo()).toBe(false);
    expect(marcado()).toBe(true);
    await decide(marcado);
    expect(modo.enEnsayo()).toBe(true);
    expect(entro).toHaveBeenCalledTimes(1);
    expect(location.hash).toBe("#sortear");
  });

  it("sin un toque guardado no abre nada, y el botón anda como siempre", async () => {
    const { boton, modo } = await llegaElCodigo({ tocado: false });
    await new Promise((r) => setTimeout(r));
    await Promise.resolve();
    expect(modo.enEnsayo()).toBe(false);
    boton.click();
    expect(modo.enEnsayo()).toBe(true);
  });

  it("si la cuenta guardada está volviendo, la espera con el botón marcado, y tocarlo de nuevo abre ya y una sola vez", async () => {
    let volvio = (): void => undefined;
    cuenta.retoma = new Promise((r) => (volvio = r));
    const { boton, modo, entro, marcado } = await llegaElCodigo();
    await new Promise((r) => setTimeout(r));
    expect(modo.enEnsayo()).toBe(false);
    expect(marcado()).toBe(true);
    boton.click();
    expect(modo.enEnsayo()).toBe(true);
    expect(marcado()).toBe(false);
    volvio();
    await new Promise((r) => setTimeout(r));
    expect(entro).toHaveBeenCalledTimes(1);
  });

  it("cuando la cuenta termina de volver, abre", async () => {
    let volvio = (): void => undefined;
    cuenta.retoma = new Promise((r) => (volvio = r));
    const { modo, marcado } = await llegaElCodigo();
    await new Promise((r) => setTimeout(r));
    expect(modo.enEnsayo()).toBe(false);
    volvio();
    await decide(marcado);
    expect(modo.enEnsayo()).toBe(true);
  });

  it.each([
    ["tocó Entrar", () => document.querySelector<HTMLElement>("[data-cta-entrar] .cta-t")?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }))],
    ["fue a otra parte", () => dispatchEvent(new Event("hashchange"))],
  ])("si mientras esperaba %s, se olvida", async (_, hacer) => {
    let volvio = (): void => undefined;
    cuenta.retoma = new Promise((r) => (volvio = r));
    const { modo, marcado } = await llegaElCodigo();
    await new Promise((r) => setTimeout(r));
    hacer();
    expect(marcado()).toBe(false);
    volvio();
    await new Promise((r) => setTimeout(r));
    expect(modo.enEnsayo()).toBe(false);
  });

  it.each<[string, { direccion?: string; vista?: string }, (app: { frozen: unknown }) => void]>([
    ["hay una lista sellada", {}, (app) => (app.frozen = { names: ["Ana", "Beto"] })],
    ["hay una campaña viva", {}, () => (campana.viva = true)],
    ["está entrando con su cuenta", {}, () => (cuenta.estado = "conectando")],
    ["la página abrió la herramienta", { vista: "app" }, () => undefined],
    ["llegó con ?demo=", { direccion: "/?demo=sapo" }, () => undefined],
    ["hay una ventana abierta", {}, () => document.body.append(Object.assign(document.createElement("div"), { className: "ent-velo" }))],
  ])("si %s, no abre y el botón queda suelto", async (_, op, antes) => {
    const { modo, app, marcado } = await llegaElCodigo(op);
    antes(app as { frozen: unknown });
    await decide(marcado);
    expect(modo.enEnsayo()).toBe(false);
  });
});
