// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Consulta, Dictamen } from "./comprobar";
import { abrirPanel, RESPUESTA_MS, type ParaComprobar } from "./comprobar-panel";
import { TEXTOS_COMPROBAR } from "./textos-comprobar";

const BIEN: Dictamen = { estado: "bien", renglones: ["si", "si", "si"], personas: 120, lugar: 14, segundos: 45, puesto: null };
const SIN_LEER: Dictamen = { estado: "sin-leer", renglones: ["no-se-supo", "no-se-supo", "no-se-supo"], personas: 0, lugar: null, segundos: null, puesto: null };
const DATOS: Omit<Consulta, "signal"> = { red: "testnet", contrato: null, persona: "Ana", ganadoras: ["Beto"] };

let volverA: HTMLButtonElement;
beforeEach(() => {
  vi.useFakeTimers();
  document.body.innerHTML = `<button data-comprobar>Comprobar yo</button>`;
  volverA = document.querySelector("button") as HTMLButtonElement;
  volverA.focus();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const ventana = (): HTMLDialogElement | null => document.querySelector("dialog.cyo");
const titulo = (): string => ventana()?.querySelector("h2")?.textContent ?? "";
const renglones = (): string[] => [...(ventana()?.querySelectorAll("li") ?? [])].map((li) => `${li.dataset.r}: ${li.textContent}`);
const botones = (): string[] => [...(ventana()?.querySelectorAll(".cyo-acc > *") ?? [])].map((b) => b.textContent ?? "");
const tocar = (texto: string): void => [...(ventana()?.querySelectorAll<HTMLElement>(".cyo-acc > *") ?? [])].find((b) => b.textContent === texto)?.click();
const asentar = (): Promise<unknown> => vi.advanceTimersByTimeAsync(0);

/** Abre la ventana con una respuesta que llega cuando la prueba quiere. */
function abrir(cambio: Partial<ParaComprobar> = {}) {
  const respuestas: ((d: Dictamen) => void)[] = [];
  const comprobar = vi.fn((_: Consulta) => new Promise<Dictamen>((listo) => respuestas.push(listo)));
  const cerrar = abrirPanel({ idioma: "es", quien: "cuenta", detalles: "/verificar.html#abc", consulta: () => DATOS, comprobar, ...cambio }, volverA);
  return { comprobar, cerrar, contestar: async (d: Dictamen) => { respuestas.shift()?.(d); await asentar(); } };
}

describe("la ventana de Comprobar yo", () => {
  it("se abre enseguida diciendo qué mira, sin afirmar nada, y con el foco adentro", () => {
    abrir();
    expect(titulo()).toBe("Comprobando");
    expect(renglones()).toEqual([
      "leyendo: Si la lista se selló antes de que saliera el número", "leyendo: Si tu cuenta está en la lista", "leyendo: Si el resultado es el que quedó grabado",
    ]);
    expect(botones()).toEqual(["Cerrar"]);
    expect(document.activeElement).toBe(ventana());
    // Se lee sola al cambiar, y la ventana lleva su título.
    expect(ventana()?.querySelector("[role=status]")?.contains(ventana()?.querySelector("h2") ?? null)).toBe(true);
    expect(ventana()?.getAttribute("aria-labelledby")).toBe("cyo-t");
  });

  it("con todo bien dice las tres cosas y una sola acción principal", async () => {
    const m = abrir();
    await m.contestar(BIEN);
    expect(titulo()).toBe("Todo coincide");
    expect(renglones()).toEqual([
      "si: La lista se selló antes de que saliera el número El número salió 45 segundos después.",
      "si: Tu cuenta está en la lista Lugar 14 de 120.",
      "si: El resultado es el que quedó grabado",
    ]);
    expect(botones()).toEqual(["Listo", "Ver todos los detalles"]);
    expect(ventana()?.querySelectorAll(".primary")).toHaveLength(1);
    expect(ventana()?.querySelector("a")?.getAttribute("href")).toBe("/verificar.html#abc");
    tocar("Listo");
    expect(ventana()).toBeNull();
    expect(document.activeElement).toBe(volverA);
  });

  it("dice el puesto de quien salió, y si es suplente", async () => {
    const m = abrir({ quien: "nombre" });
    await m.contestar({ ...BIEN, puesto: { n: 2, suplente: true } });
    expect(renglones()[1]).toContain("Tu nombre está en la lista");
    expect(renglones()[2]).toContain("Saliste suplente, en el puesto 2.");
  });

  it("a quien salió primero se lo dice sin números, y el dibujo que no baja no frena nada", async () => {
    const m = abrir({ figura: () => Promise.reject(new Error("sin red")) });
    expect(ventana()?.querySelector(".cyo-figura")).not.toBeNull();
    await m.contestar({ ...BIEN, puesto: { n: 1, suplente: false } });
    expect(renglones()[2]).toContain("Saliste en primer lugar.");
    expect(ventana()?.querySelector(".cyo-figura")).toBeNull();
  });

  it("sin nombres a la vista habla de la lista, y a quien no dijo quién es le dice cómo saberlo", async () => {
    let m = abrir({ quien: "anonima" });
    await m.contestar({ ...BIEN, lugar: null });
    expect(renglones()[1]).toBe("si: La lista es la que se selló Son 120. Acá no se muestran los nombres.");
    m.cerrar();
    m = abrir({ quien: "sin-decir" });
    await m.contestar({ ...BIEN, lugar: null });
    expect(renglones()[1]).toContain("Buscate en la lista");
  });

  it("si no se pudo leer no habla de trampa ni de haber perdido, y deja probar de nuevo con datos nuevos", async () => {
    const consulta = vi.fn(() => DATOS);
    const m = abrir({ consulta });
    await m.contestar(SIN_LEER);
    expect(titulo()).toBe("No pudimos comprobarlo");
    expect(ventana()?.textContent).toContain("El resultado no cambia.");
    expect(renglones().every((r) => r.startsWith("no-se-supo: Si "))).toBe(true);
    expect(botones()).toEqual(["Probar de nuevo", "Cerrar"]);
    tocar("Probar de nuevo");
    expect(titulo()).toBe("Comprobando");
    expect(document.activeElement).toBe(ventana());
    await m.contestar(BIEN);
    expect(titulo()).toBe("Todo coincide");
    expect(consulta).toHaveBeenCalledTimes(2);
  });

  it("cuando algo no coincide dice cuál, y la acción es avisar a quien organiza", async () => {
    const abierto = vi.fn(() => ({ opener: {} }));
    vi.stubGlobal("open", abierto);
    const m = abrir();
    await m.contestar({ ...BIEN, estado: "distinto", renglones: ["si", "si", "no"] });
    expect(titulo()).toBe("Algo no coincide");
    expect(renglones()[2]).toBe("no: El resultado no es el que quedó grabado");
    expect(botones()).toEqual(["Avisar a quien organiza", "Ver todos los detalles", "Cerrar"]);
    tocar("Avisar a quien organiza");
    const [url] = abierto.mock.calls[0] as unknown as [string];
    expect(new URL(url).searchParams.get("text")).toContain("/verificar.html#abc");
  });

  it("quien no está en la lista lo lee en claro, con el resultado comprobado", async () => {
    const m = abrir();
    await m.contestar({ ...BIEN, estado: "fuera", renglones: ["si", "no-se-supo", "si"], lugar: null });
    expect(titulo()).toBe("No estás en esta lista");
    expect(renglones()[1]).toBe("no-se-supo: Tu cuenta no está en la lista");
    expect(renglones()[2]).toContain("si: ");
  });

  it("si el registro va lento corta a los 15 segundos, y lo que llegue después no pisa nada", async () => {
    const m = abrir();
    await vi.advanceTimersByTimeAsync(RESPUESTA_MS);
    expect(titulo()).toBe("No pudimos comprobarlo");
    expect(m.comprobar.mock.calls[0]?.[0].signal?.aborted).toBe(true);
    await m.contestar({ ...BIEN, estado: "distinto" });
    expect(titulo()).toBe("No pudimos comprobarlo");
  });

  it("una respuesta que llega después de cerrar no abre ni cambia nada", async () => {
    const m = abrir();
    tocar("Cerrar");
    expect(m.comprobar.mock.calls[0]?.[0].signal?.aborted).toBe(true);
    await m.contestar(BIEN);
    expect(ventana()).toBeNull();
    expect(document.body.textContent).not.toContain("Todo coincide");
  });

  it("se cierra con Escape y tocando afuera, y si la pantalla se repintó el foco va al botón nuevo", () => {
    abrir();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(ventana()).toBeNull();
    abrir();
    volverA.outerHTML = `<button data-comprobar id="nuevo">Comprobar yo</button>`;
    ventana()?.click();
    expect(ventana()).toBeNull();
    expect(document.activeElement?.id).toBe("nuevo");
  });

  it("sin datos para comprobar lo dice sin pedir nada, y en inglés habla en inglés", async () => {
    const m = abrir({ consulta: () => null, idioma: "en" });
    await asentar();
    expect(m.comprobar).not.toHaveBeenCalled();
    expect(titulo()).toBe("We couldn't check it");
  });
});

describe("las palabras de la ventana", () => {
  const { es, en } = TEXTOS_COMPROBAR;
  it("están en los dos idiomas, con los mismos datos", () => {
    expect(Object.keys(en)).toEqual(Object.keys(es));
    for (const [clave, texto] of Object.entries(es)) {
      expect((en as Record<string, string>)[clave]?.match(/\{\w+\}/gu) ?? [], clave).toEqual(texto.match(/\{\w+\}/gu) ?? []);
    }
  });
  it("no traen signos raros, palabras de azar ni términos técnicos, y el inglés va sin acentos", () => {
    for (const texto of [...Object.values(es), ...Object.values(en)]) {
      expect(texto).not.toMatch(/[;\u00AB\u00BB\u0022\u201C\u201D\u2014\u2013\u00B7\u2026\u2192]/u);
      expect(texto).not.toMatch(/\b(?:rifa|loter[ií]a|boleto|ticket|apuesta|raffle|lottery|bet|perdiste|lost|trampa|cheat\w*|token|hash|blockchain|stellar|drand|xlm|wallet|firma|signature|transacci[oó]n|transaction|contrato|contract|ledger)\b/iu);
    }
    for (const texto of Object.values(en)) expect(texto).toMatch(/^[\x20-\x7E]+$/u);
  });
});
