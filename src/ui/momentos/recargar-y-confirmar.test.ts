// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Lo que la mesa por momentos tiene que recordar al recargar (#626):
 *
 * - Recargar en el ensayo sigue en el ensayo aunque la dirección diga un momento (`#mesa`, `#lista`).
 * - Volver a cargar desde el paso de la cuenta no saca a la persona del momento en que estaba.
 * - La barra pegada de la hoja publica su alto, así lo que recibe el foco no queda debajo de ella.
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
  textoDeLasBasesPre: () => null,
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
async function cargar(o: { nombres?: readonly string[]; antesDeLaMesa?: () => Promise<void> } = {}) {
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
  await o.antesDeLaMesa?.();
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
  it("con la bandera, la dirección pasa a la mesa y recargar sigue en el ensayo, en la mesa", async () => {
    const primera = await cargar();
    primera.ensayo.entrarAlEnsayo();
    expect(primera.modo.enEnsayo()).toBe(true);
    expect(aLaVista()).toEqual(["mesa"]);
    expect(location.hash).toBe("#mesa");
    const segunda = await cargar();
    expect(segunda.modo.enEnsayo()).toBe(true);
    expect(document.body.dataset.ensayo).toBe("1");
    expect($<HTMLTextAreaElement>("ta").value).toBe(segunda.modo.LISTA_ENSAYO.join("\n"));
    expect(aLaVista()).toEqual(["mesa"]);
  });

  it("también desde la hoja, si se volvió a ella en el ensayo", async () => {
    const primera = await cargar();
    primera.ensayo.entrarAlEnsayo();
    primera.momentos.irAlMomento("lista");
    expect(location.hash).toBe("#lista");
    const segunda = await cargar();
    expect(segunda.modo.enEnsayo()).toBe(true);
    expect(aLaVista()).toEqual(["lista"]);
  });

  it("una dirección de antes (#listo) es la mesa, y sigue en el ensayo", async () => {
    const primera = await cargar();
    primera.ensayo.entrarAlEnsayo();
    history.replaceState(null, "", "/#listo");
    const segunda = await cargar();
    expect(segunda.modo.enEnsayo()).toBe(true);
    expect(aLaVista()).toEqual(["mesa"]);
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
    for (const hash of ["#lista", "#mesa", "#premios", "#listo"]) {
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
    dejar("#mesa");
    recargarElPaso(() => undefined);
    expect(location.hash).toBe("#sortear");
  });

  it("al volver, el momento sigue siendo el de antes: la hoja o la mesa", async () => {
    const primera = await cargar({ nombres: DIEZ });
    primera.momentos.irAlMomento("lista");
    expect(aLaVista()).toEqual(["lista"]);
    await cargar({ nombres: DIEZ });
    expect(aLaVista()).toEqual(["lista"]);
    momentos?.irAlMomento("mesa");
    await cargar({ nombres: DIEZ });
    expect(aLaVista()).toEqual(["mesa"]);
  });

  it("llevar a la mesa (al volver de entrar) llega con dos nombres o más, y sin ellos se queda en la hoja", async () => {
    const primera = await cargar({ nombres: DIEZ });
    primera.momentos.irAlMomento("lista");
    expect(primera.momentos.llevarATodoListo()).toBe(true);
    expect(aLaVista()).toEqual(["mesa"]);
    escribirLista(["Ana Rojas"]);
    expect(primera.momentos.llevarATodoListo()).toBe(false);
    expect(aLaVista()).toEqual(["lista"]);
  });
});

describe("lo que se armó vuelve igual al recargar: pasar de Oficial a Prueba no cambia lo que se sella", () => {
  type Juego = import("../juego-del-borrador").JuegoDelBorrador;
  /** El juego vive en `freeze.ts`, que acá va de mentira: esta es su memoria. */
  async function conJuego(inicial: Juego): Promise<{ leer: () => Juego }> {
    let j = inicial;
    (await import("../juego-del-borrador")).conectarJuegoDelBorrador({ leer: () => j, poner: (x) => (j = x) });
    return { leer: () => j };
  }
  /** Recarga con la lista vacía y repone el borrador, como `main.ts`. */
  async function recargar(inicial: Juego, o: { bandera?: boolean } = {}): Promise<{ leer: () => Juego }> {
    let juego: { leer: () => Juego } = { leer: () => inicial };
    // Al recargar de verdad la página de antes ya no está. Acá su guardado de fondo (400 ms) sigue vivo y, en una máquina lenta,
    // escribe la página nueva todavía vacía: lo que vale es lo que quedó guardado al irse.
    const alIrse = sessionStorage.getItem("tinkazo.borrador") ?? "";
    // Antes de armar la mesa, como en la página: después, el guardado de fondo ya podría haber escrito la lista vacía encima.
    await cargar({
      antesDeLaMesa: async () => {
        if (o.bandera === false) delete document.body.dataset.ficha;
        (await import("../turnos")).montarTurnos();
        juego = await conJuego(inicial);
        const { reponerBorrador } = await import("../participants");
        sessionStorage.setItem("tinkazo.borrador", alIrse);
        reponerBorrador();
      },
    });
    return juego;
  }

  it("el juego elegido a mano vuelve, con su marca", async () => {
    await cargar({ nombres: DIEZ });
    await conJuego({ juego: "pinata", aMano: true, anterior: null });
    (await import("../participants")).guardarBorrador();
    const despues = await recargar({ juego: "race", aMano: false, anterior: null });
    expect(despues.leer()).toEqual({ juego: "pinata", aMano: true, anterior: null });
    expect($<HTMLTextAreaElement>("ta").value).toBe(DIEZ.join("\n"));
  });

  it("después de un premio, el que sigue en la rotación también; y si nadie eligió ni hubo premio, no se guarda ningún juego", async () => {
    await cargar({ nombres: DIEZ });
    await conJuego({ juego: "sapo", aMano: false, anterior: "sapo" });
    (await import("../participants")).guardarBorrador();
    expect((await recargar({ juego: "race", aMano: false, anterior: null })).leer()).toEqual({ juego: "sapo", aMano: false, anterior: "sapo" });
    await conJuego({ juego: "race", aMano: false, anterior: null });
    (await import("../participants")).guardarBorrador();
    expect(sessionStorage.getItem("tinkazo.borrador")).not.toContain("juego");
  });

  it("el Amigo secreto vuelve como Amigo secreto, no como un orden de turnos", async () => {
    await cargar({ nombres: DIEZ });
    const tu = await import("../turnos");
    tu.montarTurnos();
    tu.ponerModoAmigo(true);
    (await import("../participants")).guardarBorrador();
    await recargar({ juego: "race", aMano: false, anterior: null });
    expect((await import("../turnos")).modoAmigoActivo()).toBe(true);
    expect($("modo-botones").dataset.modo).toBe("amigo");
    expect($("mesa-modo").textContent).toBe("Amigo secreto");
  });

  it("escrito con la bandera y repuesto sin ella, sigue siendo un Amigo secreto: nunca se sella con otra regla", async () => {
    await cargar({ nombres: DIEZ });
    const tu = await import("../turnos");
    tu.montarTurnos();
    tu.ponerModoAmigo(true);
    // Con otro nombre, lo único que dice que es un Amigo secreto es la marca del borrador.
    $<HTMLInputElement>("prize").value = "Fiesta de la oficina";
    (await import("../participants")).guardarBorrador();
    const despues = await recargar({ juego: "race", aMano: false, anterior: null }, { bandera: false });
    expect(document.querySelector("section.momento")).toBeNull();
    expect((await import("../turnos")).modoAmigoActivo()).toBe(true);
    expect(despues.leer().aMano).toBe(false);
  });

  it("sin la bandera el borrador es el de siempre: ni el juego ni la marca del Amigo secreto", async () => {
    await cargar({ nombres: DIEZ });
    await conJuego({ juego: "pinata", aMano: true, anterior: null });
    const tu = await import("../turnos");
    tu.montarTurnos();
    tu.ponerModoAmigo(true);
    delete document.body.dataset.ficha;
    (await import("../participants")).guardarBorrador();
    expect(Object.keys(JSON.parse(sessionStorage.getItem("tinkazo.borrador") ?? "{}") as object).sort()).toEqual(["modo", "nw", "premio", "texto"]);
  });

  it("los premios que se recortaron porque la lista se achicó vuelven también después de recargar, sin sellar de más mientras tanto", async () => {
    await cargar({ nombres: DIEZ });
    momentos?.irAlMomento("mesa");
    const fila = (n: number): HTMLInputElement => $<HTMLInputElement>(`momento-premio-${n}`);
    const escribir = (n: number, texto: string): void => {
      fila(n).value = texto;
      fila(n).dispatchEvent(new Event("input", { bubbles: true }));
    };
    escribir(1, "Termo");
    $("momento-otro-premio").click();
    escribir(2, "Bici");
    $("momento-otro-premio").click();
    escribir(3, "Gorra");
    momentos?.irAlMomento("lista");
    escribirLista(DIEZ.slice(0, 2));
    momentos?.irAlMomento("mesa");
    expect($<HTMLInputElement>("nw").value).toBe("2");
    (await import("../participants")).guardarBorrador();
    expect(JSON.parse(sessionStorage.getItem("tinkazo.borrador") ?? "{}")).toMatchObject({ nw: 2, ganaban: 3 });
    await recargar({ juego: "race", aMano: false, anterior: null });
    momentos?.irAlMomento("mesa");
    const premios = (): string[] => [...document.querySelectorAll<HTMLInputElement>("#momento-premios-filas input")].map((i) => i.value);
    expect([premios(), $<HTMLInputElement>("nw").value]).toEqual([["Termo", "Bici"], "2"]);
    momentos?.irAlMomento("lista");
    escribirLista(DIEZ);
    momentos?.irAlMomento("mesa");
    expect([premios(), $<HTMLInputElement>("nw").value]).toEqual([["Termo", "Bici", "Gorra"], "3"]);
    // Ya volvieron: el borrador es el de siempre.
    (await import("../participants")).guardarBorrador();
    expect(sessionStorage.getItem("tinkazo.borrador")).not.toContain("ganaban");
  });

  it("un recorte torcido en el borrador no cambia cuántos ganan", async () => {
    for (const ganaban of ["muchos", 1, 2.5, 100000, null]) {
      sessionStorage.setItem("tinkazo.borrador", JSON.stringify({ texto: DIEZ.join("\n"), premio: "Termo", nw: 2, ganaban }));
      await recargar({ juego: "race", aMano: false, anterior: null });
      momentos?.irAlMomento("mesa");
      expect($<HTMLInputElement>("nw").value, String(ganaban)).toBe("2");
    }
  });

  it("un borrador torcido no pone ningún juego", async () => {
    await cargar();
    const juego = await conJuego({ juego: "race", aMano: false, anterior: null });
    const { reponerJuego } = await import("../juego-del-borrador");
    for (const torcido of [null, undefined, "pinata", 3, {}, { juego: 4 }]) reponerJuego(torcido);
    expect(juego.leer().juego).toBe("race");
  });
});

describe("la barra pegada de la hoja no tapa lo que recibe el foco", () => {
  it("publica su alto de verdad, y el margen de abajo lo usa", async () => {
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
    primera.momentos.irAlMomento("lista");
    const accion = $("momento-lista-seguir").parentElement as HTMLElement;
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
