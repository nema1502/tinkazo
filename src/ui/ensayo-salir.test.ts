// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Salir del ejemplo recarga la página, y al irse la herramienta guarda la lista que hay en el cuadro. Acá es la del ejemplo: lo que
 * tiene que quedar guardado es la que la persona estaba armando, también si sale antes de sellar.
 *
 * El HTML y la lista son los de verdad. La cuenta, el sello, el show y la barra de pasos van de mentira.
 */

vi.mock("./wallet-ui", () => ({
  MARCA_INGRESAR: "tinkazo.abrir",
  currentSession: () => null,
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
const cuadro = (): HTMLTextAreaElement => document.getElementById("ta") as HTMLTextAreaElement;
const guardada = (): string | undefined => (JSON.parse(sessionStorage.getItem("tinkazo.borrador") ?? "{}") as { texto?: string }).texto;

/** Lo que cada carga de la página deja oyendo la salida: se suelta al terminar, así una prueba no le escribe a la otra. */
const oyen: EventListenerOrEventListenerObject[] = [];

beforeEach(() => {
  const poner = globalThis.addEventListener.bind(globalThis);
  vi.spyOn(globalThis, "addEventListener").mockImplementation((tipo: string, fn: EventListenerOrEventListenerObject | null, op?: boolean | AddEventListenerOptions) => {
    if (tipo === "pagehide" && fn) oyen.push(fn);
    if (fn) poner(tipo, fn, op);
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  for (const fn of oyen.splice(0)) globalThis.removeEventListener("pagehide", fn);
  vi.unstubAllGlobals();
  sessionStorage.clear();
  document.body.removeAttribute("data-ensayo");
  document.body.innerHTML = "";
});

async function enElEjemplo(lista: string) {
  vi.resetModules();
  document.body.innerHTML = new DOMParser().parseFromString(html, "text/html").body.innerHTML;
  const reload = vi.fn();
  vi.stubGlobal("location", { search: "", pathname: "/", hash: "#sortear", reload });
  vi.stubGlobal("scrollTo", () => undefined);
  const [p, ensayo, modo, i18n] = await Promise.all([import("./participants"), import("./ensayo"), import("../ensayo-modo"), import("../i18n")]);
  i18n.setLang("es");
  p.bindParticipants();
  cuadro().value = lista;
  p.renderNames();
  ensayo.entrarAlEnsayo();
  expect(modo.enEnsayo()).toBe(true);
  expect(cuadro().value).toBe(modo.LISTA_ENSAYO.join("\n"));
  return { ensayo, reload };
}

describe("salir del ejemplo", () => {
  it.each([
    ["Salir del ejemplo", {}],
    ["Sortear con mi lista", { conMiLista: true }],
  ])("con %s vuelve la lista de la persona, y no la del ejemplo", async (_, como) => {
    const { ensayo, reload } = await enElEjemplo("Ana\nBeto\nCarla");
    ensayo.salirDelEnsayo(como);
    expect(reload).toHaveBeenCalledTimes(1);
    dispatchEvent(new Event("pagehide"));
    expect(guardada()).toBe("Ana\nBeto\nCarla");
  });

  it("sin ninguna lista armada, no deja la del ejemplo", async () => {
    const { ensayo } = await enElEjemplo("");
    ensayo.salirDelEnsayo({ conMiLista: true });
    dispatchEvent(new Event("pagehide"));
    expect(guardada()).toBeUndefined();
  });
});
