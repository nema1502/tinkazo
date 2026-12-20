// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Lo que la herramienta por momentos tiene que recordar al recargar (#626, vuelta 4):
 *
 * - Recargar en el ensayo sigue en el ensayo aunque la dirección diga un momento (`#listo`, `#premios`).
 * - Volver a cargar desde el paso de la cuenta no saca a la persona del momento en que estaba.
 * - Los premios confirmados valen para la lista y los premios que se confirmaron: si cambian, se vuelven a pedir.
 * - La barra pegada de Seguir publica su alto, así lo que recibe el foco no queda debajo de ella.
 *
 * Con la página de verdad (`index.html`), la lista, el premio y el contador de siempre. La cuenta, el sello y el show van
 * de mentira, y no hay red.
 */
vi.mock("../../campana/en-curso", () => ({ hayCampanaActiva: () => false }));
vi.mock("../wallet-ui", () => ({
  MARCA_INGRESAR: "tinkazo.abrir",
  currentSession: () => ({ address: "Cuenta de prueba" }),
  refrescarPuerta: vi.fn(),
}));
vi.mock("../freeze", () => ({
  GUARDA_DESPUES_DE_SOLTAR_MS: 700,
  refreshFreezeLabel: vi.fn(),
  rotarJuego: vi.fn(),
  unfreeze: vi.fn(),
}));
vi.mock("../draw", () => ({ newDraw: vi.fn(), elegirOtroJuegoParaVer: vi.fn() }));
vi.mock("../siguiente", () => ({ actualizarPaso: vi.fn() }));

const leer = (ruta: string): string => readFileSync(join(process.cwd(), ruta), "utf8");
const pagina = leer("index.html");
const $ = <E extends HTMLElement = HTMLElement>(id: string): E => document.getElementById(id) as E;
const aLaVista = (): string[] => [...document.querySelectorAll<HTMLElement>("section.momento")].filter((s) => !s.hidden).map((s) => s.dataset.momento ?? "");

const DIEZ = ["Ana Rojas", "Beto Mamani", "Carla Suarez", "Diego Flores", "Elena Condori", "Franco Ibanez", "Gina Vargas", "Hugo Apaza", "Ines Tapia", "Juan Choque"];

let momentos: typeof import("./momentos") | null = null;

/** Escribe la lista en el cuadro, como el teclado. */
function escribirLista(nombres: readonly string[]): void {
  const ta = $<HTMLTextAreaElement>("ta");
  ta.value = nombres.join("\n");
  ta.dispatchEvent(new Event("input", { bubbles: true }));
  momentos?.refrescarMomentos();
}

/**
 * Una carga de la página, como la arma `main.ts`: la lista, el premio y el contador, el ensayo si se recargó en él y, al final,
 * los momentos. El almacenamiento de la pestaña y la dirección quedan como estaban: así se recarga.
 */
async function cargar(o: { nombres?: readonly string[] } = {}) {
  momentos?.desmontarMomentos();
  momentos = null;
  vi.resetModules();
  delete document.body.dataset.ensayo;
  document.body.innerHTML = new DOMParser().parseFromString(pagina, "text/html").body.innerHTML;
  document.body.dataset.ficha = "momentos";
  (await import("../../i18n")).setLang("es");
  const p = await import("../participants");
  const pr = await import("../premios");
  const g = await import("../ganadores");
  const ensayo = await import("../ensayo");
  const modo = await import("../../ensayo-modo");
  p.bindParticipants();
  pr.montarPremios();
  g.montarGanadores();
  p.renderNames();
  if (o.nombres) escribirLista(o.nombres);
  ensayo.initEnsayo();
  momentos = await import("./momentos");
  momentos.montarMomentos();
  return { ensayo, modo, momentos };
}

beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
  history.replaceState(null, "", "/#sortear");
  vi.stubGlobal("scrollTo", () => undefined);
});
afterEach(() => {
  momentos?.desmontarMomentos();
  momentos = null;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  delete document.body.dataset.ficha;
  delete document.body.dataset.ensayo;
  delete document.body.dataset.vista;
  delete document.body.dataset.tab;
  document.documentElement.style.removeProperty("--accion-alto");
  sessionStorage.clear();
  document.body.innerHTML = "";
});

describe("recargar en el ensayo", () => {
  it("con la bandera, la dirección pasa a todo listo y recargar sigue en el ensayo, en todo listo", async () => {
    const primera = await cargar();
    primera.ensayo.entrarAlEnsayo();
    expect(primera.modo.enEnsayo()).toBe(true);
    expect(aLaVista()).toEqual(["listo"]);
    expect(location.hash).toBe("#listo");
    const segunda = await cargar();
    expect(segunda.modo.enEnsayo()).toBe(true);
    expect(document.body.dataset.ensayo).toBe("1");
    expect($<HTMLTextAreaElement>("ta").value).toBe(segunda.modo.LISTA_ENSAYO.join("\n"));
    expect(aLaVista()).toEqual(["listo"]);
  });

  it("también desde los premios, si se volvió a ellos en el ensayo", async () => {
    const primera = await cargar();
    primera.ensayo.entrarAlEnsayo();
    primera.momentos.irAlMomento("premios");
    expect(location.hash).toBe("#premios");
    const segunda = await cargar();
    expect(segunda.modo.enEnsayo()).toBe(true);
    expect(aLaVista()).toEqual(["premios"]);
  });

  it("otra dirección (la portada, Mis sorteos) termina el ensayo, como siempre", async () => {
    const primera = await cargar();
    primera.ensayo.entrarAlEnsayo();
    history.replaceState(null, "", "/#mis-sorteos");
    const segunda = await cargar();
    expect(segunda.modo.enEnsayo()).toBe(false);
  });
});

describe("volver a cargar desde el paso de la cuenta", () => {
  const dejar = (hash: string): void => {
    document.body.dataset.vista = "app";
    document.body.dataset.tab = "nuevo";
    history.replaceState(null, "", `/${hash}`);
  };

  it("con la bandera, la dirección de un momento queda como estaba", async () => {
    const { recargarElPaso } = await import("../cuenta-lista-flujo");
    document.body.dataset.ficha = "momentos";
    for (const hash of ["#lista", "#premios", "#listo"]) {
      dejar(hash);
      const recargar = vi.fn();
      recargarElPaso(recargar);
      expect(location.hash).toBe(hash);
      expect(recargar).toHaveBeenCalledTimes(1);
    }
  });

  it("sin la bandera, esas direcciones no son de la herramienta y pasan a #sortear, como antes", async () => {
    const { recargarElPaso } = await import("../cuenta-lista-flujo");
    delete document.body.dataset.ficha;
    dejar("#premios");
    recargarElPaso(() => undefined);
    expect(location.hash).toBe("#sortear");
  });

  it("al volver, el momento sigue siendo el de antes, con los premios ya confirmados", async () => {
    const primera = await cargar({ nombres: DIEZ });
    primera.momentos.irAlMomento("premios");
    $("momento-premios-seguir").click();
    expect(aLaVista()).toEqual(["listo"]);
    await cargar({ nombres: DIEZ });
    expect(aLaVista()).toEqual(["listo"]);
  });
});

describe("los premios confirmados valen para lo que se confirmó", () => {
  it("si la lista cambia después de confirmar, llevar a todo listo vuelve a pedir los premios", async () => {
    const primera = await cargar({ nombres: DIEZ });
    primera.momentos.irAlMomento("premios");
    $("momento-premios-seguir").click();
    expect(aLaVista()).toEqual(["listo"]);
    primera.momentos.irAlMomento("lista");
    escribirLista([...DIEZ, "Karen Lima"]);
    expect(primera.momentos.llevarATodoListo()).toBe(false);
    expect(aLaVista()).toEqual(["premios"]);
    // Confirmados otra vez, valen.
    $("momento-premios-seguir").click();
    primera.momentos.irAlMomento("lista");
    expect(primera.momentos.llevarATodoListo()).toBe(true);
  });

  it("si los premios cambian, también", async () => {
    const primera = await cargar({ nombres: DIEZ });
    primera.momentos.irAlMomento("premios");
    $("momento-premios-seguir").click();
    primera.momentos.irAlMomento("premios");
    const fila = document.querySelector<HTMLInputElement>("#momento-premios-filas input");
    if (!fila) throw new Error("sin renglón");
    fila.value = "Termo";
    fila.dispatchEvent(new Event("input", { bubbles: true }));
    expect(primera.momentos.llevarATodoListo()).toBe(false);
    expect(aLaVista()).toEqual(["premios"]);
  });

  it("al recargar con otra lista (después de un sorteo salen quienes ganaron), no salta a todo listo", async () => {
    const primera = await cargar({ nombres: DIEZ });
    primera.momentos.irAlMomento("premios");
    $("momento-premios-seguir").click();
    expect(location.hash).toBe("#listo");
    await cargar({ nombres: DIEZ.slice(1) });
    expect(aLaVista()).toEqual(["premios"]);
  });
});

describe("la barra pegada de Seguir no tapa lo que recibe el foco", () => {
  it("publica su alto de verdad, con el motivo que frena incluido, y el margen de abajo lo usa", async () => {
    const vistos: Array<() => void> = [];
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(cb: () => void) {
          vistos.push(cb);
        }
        observe(): void {}
        unobserve(): void {}
        disconnect(): void {}
      },
    );
    const primera = await cargar({ nombres: DIEZ });
    primera.momentos.irAlMomento("premios");
    const accion = $("momento-premios-seguir").parentElement as HTMLElement;
    vi.spyOn(accion, "getBoundingClientRect").mockReturnValue({ height: 150.4 } as DOMRect);
    for (const cb of vistos) cb();
    expect(document.documentElement.style.getPropertyValue("--accion-alto")).toBe("151px");
    const css = leer("src/ficha.css");
    expect(css).toContain("scroll-padding-bottom: max(104px, calc(var(--accion-alto, 0px) + 12px))");
    // Al desmontar, la medida se va.
    primera.momentos.desmontarMomentos();
    expect(document.documentElement.style.getPropertyValue("--accion-alto")).toBe("");
  });
});
