// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * Con el ingreso propio, la tecla puede decir otra cosa que Sellar (Preparar esta compu, Sumar sorteos): lo que va a hacer su toque
 * (#656). Escribir un nombre en el cuadro no la pisa con Sellar los N nombres. Sin esa otra cosa, la tecla sigue a la lista como
 * siempre.
 *
 * El HTML y la lista son los de verdad. La cuenta, el sello y el show van de mentira.
 */

vi.mock("../campana/en-curso", () => ({ hayCampanaActiva: () => false }));
vi.mock("./wallet-ui", () => ({
  MARCA_INGRESAR: "tinkazo.abrir",
  currentSession: () => ({ address: `tk:${"a".repeat(64)}`, label: "Tinkazo" }),
  refrescarPuerta: vi.fn(),
}));
vi.mock("./freeze", () => ({
  GUARDA_DESPUES_DE_SOLTAR_MS: 700,
  refreshFreezeLabel: vi.fn(),
  rotarJuego: vi.fn(),
  unfreeze: vi.fn(),
}));
vi.mock("./draw", () => ({ newDraw: vi.fn(), elegirOtroJuegoParaVer: vi.fn() }));
vi.mock("./siguiente", () => ({ actualizarPaso: vi.fn() }));

const html = readFileSync(join(process.cwd(), "index.html"), "utf8");
const tecla = (): HTMLButtonElement => document.getElementById("btn-freeze") as HTMLButtonElement;
const cuadro = (): HTMLTextAreaElement => document.getElementById("ta") as HTMLTextAreaElement;

async function cargar(): Promise<typeof import("./participants")> {
  vi.resetModules();
  document.body.innerHTML = new DOMParser().parseFromString(html, "text/html").body.innerHTML;
  vi.stubGlobal("location", { search: "", pathname: "/", hash: "#sortear", reload: vi.fn() });
  vi.stubGlobal("scrollTo", () => undefined);
  const [p, i18n] = await Promise.all([import("./participants"), import("../i18n")]);
  i18n.setLang("es");
  p.bindParticipants();
  cuadro().value = "Ana\nBeto\nCarla";
  p.renderNames();
  return p;
}

/** Lo que deja la tecla del ingreso propio (`pintarLaTecla` de `src/ingreso/tecla.ts`): la clave de siempre y su propio momento. */
function teclaDelIngreso(texto: string): void {
  const b = tecla();
  b.dataset.i = "freeze";
  b.dataset.momento = "preparar";
  b.textContent = texto;
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  sessionStorage.clear();
  document.body.innerHTML = "";
});

describe("escribir un nombre no pisa la tecla cuando dice otra cosa", () => {
  it("con la tecla en Preparar esta compu, sumar un nombre la deja como estaba", async () => {
    vi.stubEnv("VITE_INGRESO_PROPIO", "1");
    const p = await cargar();
    teclaDelIngreso("Preparar esta compu");
    cuadro().value = "Ana\nBeto\nCarla\nDora";
    p.renderNames();
    expect(tecla().textContent).toBe("Preparar esta compu");
  });

  it("sin otra cosa escrita, la tecla sigue a la lista y dice cuántos", async () => {
    vi.stubEnv("VITE_INGRESO_PROPIO", "1");
    const p = await cargar();
    cuadro().value = "Ana\nBeto\nCarla\nDora";
    p.renderNames();
    expect(tecla().textContent).toMatch(/4/u);
  });

  it("si faltan nombres, la tecla dice qué falta, también desde Preparar esta compu", async () => {
    vi.stubEnv("VITE_INGRESO_PROPIO", "1");
    const p = await cargar();
    teclaDelIngreso("Preparar esta compu");
    cuadro().value = "Ana";
    p.renderNames();
    expect(tecla().dataset.i).toMatch(/^freezeHint/u);
  });
});
