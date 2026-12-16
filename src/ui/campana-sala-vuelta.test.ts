// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Quitar a alguien tiene vuelta: treinta segundos para deshacer y, después, una lista plegada de las personas quitadas con Dejar que
 * vuelva a entrar, mientras la lista está abierta. Con una sala de mentira.
 */

vi.mock("./qr", () => ({ pintarQr: async () => true, precargarQr: async () => undefined }));

import { reiniciarElPuente, ponerPaso } from "../campana/puente";
import { cifrarEquipo } from "../equipos/datos";
import type { PersonaQuitada, RespuestaDeVolver } from "../sala/campana-org";
import {
  $,
  CLAVE,
  type Mundo,
  type Panel,
  abrirInscripcion,
  alta,
  boton,
  botonDeFila,
  botones,
  cerrarTodos,
  confirmarCierre,
  filasDe,
  mundo,
  nuevoPanel,
  suelta,
  texto,
  vistaDe,
} from "./campana-sala-mundo";

let m: Mundo;
let p: Panel;
/** Lo que la sala dice que se quitó. `null` es una sala de antes, que no tiene la ruta. */
let enLaSala: PersonaQuitada[] | null;
let pedidas: string[];
let respuestas: RespuestaDeVolver[];

const quitada = async (n: number, nombre: string, motivo: PersonaQuitada["motivo"] = "evento"): Promise<PersonaQuitada> => ({
  cuenta: `CUENTA${n}`,
  motivo,
  n,
  d: await cifrarEquipo(CLAVE, { nombre, integrantes: [] }),
});
const caja = (): HTMLDetailsElement => $<HTMLDetailsElement>(p, "#cpo-quitadas");
const nombres = (): (string | null | undefined)[] => [...caja().querySelectorAll("li")].map((li) => li.querySelector(".cpo-nombre")?.textContent);
const dejar = (i: number): HTMLButtonElement => caja().querySelectorAll<HTMLButtonElement>("li button")[i] as HTMLButtonElement;

beforeEach(() => {
  document.body.innerHTML = "";
  reiniciarElPuente();
  enLaSala = [];
  pedidas = [];
  respuestas = [];
  m = mundo();
  m.deps.quitadas = async () => enLaSala;
  m.deps.dejarVolver = async (_s, cuenta) => {
    pedidas.push(cuenta);
    const r = respuestas.shift() ?? true;
    if (r === true) enLaSala = (enLaSala ?? []).filter((q) => q.cuenta !== cuenta);
    return r;
  };
  p = nuevoPanel(m);
});
afterEach(() => {
  cerrarTodos();
  reiniciarElPuente();
  vi.restoreAllMocks();
});

/** Quita a la persona `n` y deja pasar los treinta segundos. */
async function quitarA(n: number, nombre: string): Promise<void> {
  botonDeFila(p, n, "Quitar").click();
  botonDeFila(p, n, "No está en el evento").click();
  enLaSala = [await quitada(n, nombre), ...(enLaSala ?? [])];
  await m.correr(30_000);
  await suelta();
}

describe("la lista de personas quitadas", () => {
  it("sin nadie quitado no aparece, y al quitar a alguien aparece plegada, con su nombre y el motivo", async () => {
    await abrirInscripcion(m, p);
    await alta(m, 1, "Ana");
    await alta(m, 2, "Beto");
    await vi.waitFor(() => expect(filasDe(p)).toHaveLength(2));
    expect(caja().hidden).toBe(true);
    await quitarA(2, "Beto");
    expect(caja().hidden).toBe(false);
    expect(caja().open).toBe(false);
    expect(caja().querySelector("summary")?.textContent).toBe("Personas quitadas: 1");
    expect(nombres()).toEqual(["Beto"]);
    expect(caja().querySelector("li")?.textContent).toContain("No está en el evento");
    expect(dejar(0).getAttribute("aria-label")).toBe("Dejar que vuelva a entrar: Beto");
  });

  it("Dejar que vuelva a entrar se lo pide a la sala, la saca de esa lista y dice qué sigue", async () => {
    enLaSala = [await quitada(1, "Ana"), await quitada(2, "Beto")];
    await abrirInscripcion(m, p);
    await vi.waitFor(() => expect(nombres()).toEqual(["Ana", "Beto"]));
    dejar(1).focus();
    dejar(1).click();
    expect(dejar(0).disabled && dejar(1).disabled).toBe(true);
    await suelta();
    expect(pedidas).toEqual(["CUENTA2"]);
    expect(nombres()).toEqual(["Ana"]);
    expect(texto(p, "#cpo-vuelta")).toBe("Beto puede anotarse otra vez. Que escanee el QR.");
    expect(document.activeElement).toBe(caja().querySelector("summary"));
    // Con la última, la lista se va y lo que pasó sigue dicho.
    dejar(0).focus();
    dejar(0).click();
    await suelta();
    expect(caja().hidden).toBe(true);
    expect(texto(p, "#cpo-vuelta")).toBe("Ana puede anotarse otra vez. Que escanee el QR.");
    expect(document.activeElement).toBe($(p, "#cpo-vuelta"));
    // No la suma a la lista: eso lo hace ella desde su celular.
    expect(texto(p, "#cpo-n")).toBe("0");
  });

  it("quien vuelve llega con otro número y la lista la cuenta una sola vez", async () => {
    await abrirInscripcion(m, p);
    await alta(m, 1, "Ana");
    await vi.waitFor(() => expect(filasDe(p)).toEqual(["Ana"]));
    await quitarA(1, "Ana");
    dejar(0).click();
    await suelta();
    await alta(m, 2, "Ana");
    await vi.waitFor(() => expect(filasDe(p)).toEqual(["Ana"]));
    expect(texto(p, "#cpo-n")).toBe("1");
  });

  it("con dos que se llaman igual, el número dice cuál es cuál", async () => {
    enLaSala = [await quitada(4, "Juan Pérez"), await quitada(9, "Juan Pérez"), await quitada(5, "Nora")];
    await abrirInscripcion(m, p);
    await vi.waitFor(() => expect(nombres()).toEqual(["Juan Pérez (Persona 4)", "Juan Pérez (Persona 9)", "Nora"]));
  });

  it("un nombre que hay que revisar, o que no se puede leer, no se muestra", async () => {
    enLaSala = [await quitada(1, "Los pendejos"), { cuenta: "CUENTA2", motivo: "otro", n: 2, d: "AAAA" }, { cuenta: "CUENTA3", motivo: "otro" }];
    await abrirInscripcion(m, p);
    await vi.waitFor(() => expect(nombres()).toEqual(["Persona 1", "Persona 2", "Sin nombre"]));
  });

  it("con una sala de antes la lista no aparece y nada se queja", async () => {
    enLaSala = null;
    await abrirInscripcion(m, p);
    await alta(m, 1, "Ana");
    await vi.waitFor(() => expect(filasDe(p)).toEqual(["Ana"]));
    botonDeFila(p, 1, "Quitar").click();
    botonDeFila(p, 1, "Otro").click();
    await m.correr(30_000);
    await suelta();
    expect(m.quitadas).toEqual([[1, "otro"]]);
    expect(caja().hidden).toBe(true);
    expect(texto(p, "#cpo-vuelta")).toBe("");
    expect(texto(p, "#cpo-aviso")).toBe("");
  });

  it("si la lista ya cerró o no hay conexión lo dice claro, y la persona sigue en la lista plegada", async () => {
    enLaSala = [await quitada(1, "Ana")];
    respuestas = ["cerrada", "red", "rechazo"];
    await abrirInscripcion(m, p);
    await vi.waitFor(() => expect(nombres()).toEqual(["Ana"]));
    const dichos: string[] = [];
    for (let i = 0; i < 3; i++) {
      dejar(0).click();
      await suelta();
      dichos.push(texto(p, "#cpo-vuelta"));
      expect(nombres()).toEqual(["Ana"]);
      expect(dejar(0).disabled).toBe(false);
    }
    expect(dichos).toEqual(["La lista ya cerró. No puede volver nadie.", "Sin conexión. Probá de nuevo.", "Sin conexión. Probá de nuevo."]);
  });

  it("con la lista llena dice que no hay lugar, la persona sigue ahí y se puede probar de nuevo", async () => {
    enLaSala = [await quitada(1, "Ana")];
    respuestas = ["llena", "llena"];
    await abrirInscripcion(m, p);
    await vi.waitFor(() => expect(nombres()).toEqual(["Ana"]));
    dejar(0).click();
    await suelta();
    expect(texto(p, "#cpo-vuelta")).toBe("La lista está llena. No hay lugar para Ana.");
    expect(nombres()).toEqual(["Ana"]);
    m.idioma = "en";
    p.pintar();
    expect(texto(p, "#cpo-vuelta")).toBe("The list is full. There's no room for Ana.");
    m.idioma = "es";
    dejar(0).click();
    await suelta();
    dejar(0).click();
    await suelta();
    expect(texto(p, "#cpo-vuelta")).toBe("Ana puede anotarse otra vez. Que escanee el QR.");
  });

  it("con la lista cerrada o pasada la hora no se ofrece, y al volver a abrirla sí", async () => {
    await abrirInscripcion(m, p);
    await alta(m, 1, "Ana");
    await alta(m, 2, "Beto");
    await alta(m, 3, "Nora");
    await vi.waitFor(() => expect(filasDe(p)).toHaveLength(3));
    await quitarA(3, "Nora");
    expect(caja().hidden).toBe(false);
    boton(p, "Cerrar la lista").click();
    await confirmarCierre(m, p, "Cerrar con 2 personas");
    await vi.waitFor(() => expect(vistaDe(p)).toBe("cerrada"));
    expect(caja().hidden).toBe(true);
    await vi.waitFor(() => expect(m.cerradas.length).toBeGreaterThan(0));
    boton(p, "Volver a abrir la lista").click();
    await vi.waitFor(() => expect(vistaDe(p)).toBe("abierta"));
    await suelta();
    expect(caja().hidden).toBe(false);
    await m.correr(4 * 3_600_000);
    expect(texto(p, "#cpo-h")).toBe("Ya es la hora de cerrar");
    expect(caja().hidden).toBe(true);
  });

  it("si otra compu tomó la campaña, el panel lo dice como siempre", async () => {
    enLaSala = [await quitada(1, "Ana")];
    respuestas = ["token"];
    await abrirInscripcion(m, p);
    await vi.waitFor(() => expect(nombres()).toEqual(["Ana"]));
    dejar(0).click();
    await suelta();
    expect(vistaDe(p)).toBe("tomada");
    expect(caja().hidden).toBe(true);
  });

  it("en inglés", async () => {
    m.idioma = "en";
    enLaSala = [await quitada(1, "Ana")];
    m.contenido = "";
    m.idioma = "es";
    await abrirInscripcion(m, p);
    await vi.waitFor(() => expect(nombres()).toEqual(["Ana"]));
    m.idioma = "en";
    p.pintar();
    expect(caja().querySelector("summary")?.textContent).toBe("People removed: 1");
    expect(dejar(0).textContent).toBe("Let them back in");
    dejar(0).click();
    await suelta();
    expect(texto(p, "#cpo-vuelta")).toBe("Ana can sign up again. Ask them to scan the QR.");
  });
});

describe("una quita con la lista ya cerrada", () => {
  it("el sorteo espera cinco segundos, no treinta, y en ese tiempo se puede deshacer", async () => {
    await abrirInscripcion(m, p);
    for (const [n, nombre] of [[1, "Ana"], [2, "Beto"], [3, "Nora"]] as const) await alta(m, n, nombre);
    await vi.waitFor(() => expect(filasDe(p)).toHaveLength(3));
    boton(p, "Cerrar la lista").click();
    await confirmarCierre(m, p, "Cerrar con 3 personas");
    await vi.waitFor(() => expect(m.cerradas.length).toBeGreaterThan(0));
    botonDeFila(p, 1, "Quitar").click();
    botonDeFila(p, 1, "Otro").click();
    await m.correr(4_999);
    botonDeFila(p, 1, "Deshacer").click();
    await m.correr(30_000);
    expect(m.quitadas).toEqual([]);
    botonDeFila(p, 1, "Quitar").click();
    botonDeFila(p, 1, "Otro").click();
    await m.correr(4_999);
    expect(m.quitadas).toEqual([]);
    await m.correr(1);
    await suelta();
    expect(m.quitadas).toEqual([[1, "otro"]]);
  });

  it("Quitar ahora no espera los cinco segundos, y mientras tanto el panel dice qué pasa", async () => {
    await abrirInscripcion(m, p);
    await alta(m, 1, "Ana");
    await alta(m, 2, "Beto");
    await alta(m, 3, "Nora");
    await vi.waitFor(() => expect(filasDe(p)).toHaveLength(3));
    botonDeFila(p, 1, "Quitar").click();
    botonDeFila(p, 1, "Otro").click();
    expect(botones(p).map((b) => b.textContent)).not.toContain("Quitar ahora");
    botonDeFila(p, 1, "Deshacer").click();
    boton(p, "Cerrar la lista").click();
    await confirmarCierre(m, p, "Cerrar con 3 personas");
    await vi.waitFor(() => expect(m.cerradas.length).toBeGreaterThan(0));
    botonDeFila(p, 1, "Quitar").click();
    botonDeFila(p, 1, "Otro").click();
    ponerPaso({ paso: "leyendo" });
    expect(p.raiz.textContent).toContain("Quitando a una persona. Podés deshacerlo.");
    expect(p.raiz.textContent).not.toContain("Leyendo la lista completa");
    botonDeFila(p, 1, "Quitar ahora").click();
    await suelta();
    expect(m.quitadas).toEqual([[1, "otro"]]);
    expect(filasDe(p)).toEqual(["Nora", "Beto"]);
    expect(p.raiz.textContent).toContain("Leyendo la lista completa");
  });
});
