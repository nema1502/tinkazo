// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Quien toca Entrar o Probar con un ejemplo antes de que baje el código: el vigía deja el toque guardado en el botón
 * (`scripts/lib/vigia-de-carga.test.mjs`), y acá la página ya bajó y lo cumple. El HTML, el ejemplo y la lista son los de verdad.
 */
const cuenta = vi.hoisted(() => ({ estado: "afuera" }));
vi.mock("./wallet-ui", () => ({
  MARCA_INGRESAR: "tinkazo.abrir",
  currentSession: () => null,
  refrescarPuerta: vi.fn(),
  estadoDeLaCuenta: () => ({ estado: cuenta.estado }),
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
async function llegaElCodigo({ tocado = true, direccion = "/", vista = "portada", cual = "[data-entrar-ensayo]", arriba = 300 } = {}) {
  history.replaceState(null, "", direccion);
  document.body.innerHTML = new DOMParser().parseFromString(html, "text/html").body.innerHTML;
  const boton = document.querySelector<HTMLElement>(cual) as HTMLElement;
  const voz = document.getElementById("toque-aviso") as HTMLElement;
  // Lo que deja el vigía, y dónde está el botón en una pantalla de 768 de alto.
  if (tocado) boton.setAttribute("data-tocado", "");
  if (tocado) voz.textContent = "Cargando...";
  boton.getBoundingClientRect = () => new DOMRect(20, arriba, 200, 60);
  const [ensayo, modo, estado, p] = await Promise.all([import("./ensayo"), import("../ensayo-modo"), import("../state"), import("./participants")]);
  p.bindParticipants();
  document.body.dataset.vista = vista;
  const entro = vi.fn();
  document.addEventListener(modo.EVENTO_PRACTICA, entro);
  ensayo.initEnsayo();
  return { boton, modo, app: estado.app, entro, voz, marcado: () => boton.hasAttribute("data-tocado") };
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

  // Un toque normal tampoco la espera: el ejemplo no usa la cuenta ni guarda nada.
  it("con la cuenta guardada volviendo, abre igual", async () => {
    cuenta.estado = "retomando";
    const { modo, marcado } = await llegaElCodigo();
    await decide(marcado);
    expect(modo.enEnsayo()).toBe(true);
  });

  it("al decidir se calla lo que oye quien usa un lector de pantalla, abra o no", async () => {
    const uno = await llegaElCodigo();
    await decide(uno.marcado);
    expect(uno.voz.textContent).toBe("");
    const otro = await llegaElCodigo({ vista: "app" });
    await decide(otro.marcado);
    expect(otro.voz.textContent).toBe("");
  });

  it.each([
    ["quedó más arriba", -61],
    ["quedó más abajo", 768],
  ])("si siguió leyendo y el botón %s, abre igual: deslizar no es arrepentirse", async (_, arriba) => {
    const { modo, marcado } = await llegaElCodigo({ arriba });
    await decide(marcado);
    expect(modo.enEnsayo()).toBe(true);
  });

  it("un botón que ya no está a la vista de nadie no abre", async () => {
    const { boton, modo, marcado } = await llegaElCodigo();
    boton.getBoundingClientRect = () => new DOMRect(0, 0, 0, 0);
    await decide(marcado);
    expect(modo.enEnsayo()).toBe(false);
  });

  it("si del botón se ve una parte, abre", async () => {
    const { modo, marcado } = await llegaElCodigo({ arriba: -40 });
    await decide(marcado);
    expect(modo.enEnsayo()).toBe(true);
  });

  it("el toque en Entrar se cumple una sola vez, como si lo tocara en ese momento, y no abre el ejemplo", async () => {
    const { boton, modo, marcado } = await llegaElCodigo({ cual: "[data-cta-entrar]" });
    // Lo que hace el botón lo escucha `main.ts`: sin cuenta no se va, y abre la ventana de entrar.
    const entrar = vi.fn((e: Event) => e.preventDefault());
    boton.addEventListener("click", entrar);
    expect(entrar).not.toHaveBeenCalled();
    await decide(marcado);
    await new Promise((r) => setTimeout(r));
    expect(entrar).toHaveBeenCalledTimes(1);
    expect(modo.enEnsayo()).toBe(false);
    expect(location.hash).toBe("");
  });

  // El toque llega a `main.ts` solo si sus botones ya escuchan cuando el ejemplo se arma.
  it("los botones de Entrar escuchan antes de que se cumpla el toque", () => {
    const main = readFileSync(join(process.cwd(), "src/main.ts"), "utf8");
    expect(main.indexOf("\ninitVistas();")).toBeGreaterThan(0);
    expect(main.indexOf("\ninitEnsayo();")).toBeGreaterThan(main.indexOf("\ninitVistas();"));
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

  // Lo que trae el enlace lo lee, un momento después, lo que baja aparte: el ejemplo cambia la dirección y se lo borraba.
  it.each(["#espectador=AbCd", "#participante=AbCd.clave", "#juntos=AbCd.clave", "#cobrar=AbCdEfGhIjKlMnOpQrStUv"])("si llegó con un enlace que trae lo suyo (%s), no abre y el enlace queda entero", async (datos) => {
    const { modo, marcado } = await llegaElCodigo({ direccion: `/${datos}` });
    await decide(marcado);
    // El botón se puede soltar antes de decidir: se le da el turno en que abriría.
    await new Promise((r) => setTimeout(r));
    await Promise.resolve();
    expect(modo.enEnsayo()).toBe(false);
    expect(location.hash).toBe(datos);
  });

  // El cupón ya se guardó cuando esto corre: como con un toque normal, no lo frena.
  it.each(["#confiar", "#cupon=K7M29QXA4HTR"])("con %s en la dirección, abre igual", async (parte) => {
    const { modo, marcado } = await llegaElCodigo({ direccion: `/${parte}` });
    await decide(marcado);
    expect(modo.enEnsayo()).toBe(true);
  });
});
