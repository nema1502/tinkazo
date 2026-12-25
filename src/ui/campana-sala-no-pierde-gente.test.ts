// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * El panel no deja perder a la gente (#744). Con personas anotadas, dejar la campaña dice cuántas se pierden y el botón que salta
 * a la vista es el de volver, también sin conexión o antes de que lleguen los nombres. Con menos personas que premios la lista no se
 * cierra: se avisa con la inscripción todavía abierta y, si ya pasó la hora, el botón grande es el que suma minutos. Con la lista
 * cerrada, la tecla de sellar no pide escribir nombres. Y al copiar la lista del panel van solo los nombres.
 */

vi.mock("./qr", () => ({ pintarQr: async () => true, precargarQr: async () => undefined }));

import { ponerPaso, reiniciarElPuente } from "../campana/puente";
import { cifrarEquipo } from "../equipos/datos";
import { canonicalList } from "../protocol/canonical";
import { guardarOrg, leerOrg } from "../sala/campana-org";
import {
  $,
  AHORA,
  CLAVE,
  SALA,
  type Mundo,
  type Panel,
  abrirInscripcion,
  alta,
  archivoDe,
  boton,
  botonDeFila,
  botones,
  cerrarTodos,
  confirmarCierre,
  elegirArchivo,
  filasDe,
  mundo,
  nuevoPanel,
  principales,
  suelta,
  texto,
  vistaDe,
} from "./campana-sala-mundo";
import { cascada } from "./ventanas/cascada-prueba";

const NOMBRES = ["Ana", "Beto", "Nora", "Saul", "Luz"];
const AVISOS = "Si la dejás ahora, los celulares que todavía no recibieron su aviso se quedan sin verlo.";

beforeEach(() => {
  document.body.innerHTML = "";
  reiniciarElPuente();
});
afterEach(() => {
  cerrarTodos();
  reiniciarElPuente();
});

async function anotar(m: Mundo, p: Panel, cuantas: number): Promise<void> {
  const ya = filasDe(p).length;
  for (let n = ya + 1; n <= ya + cuantas; n++) await alta(m, n, NOMBRES[n - 1] as string);
  await vi.waitFor(() => expect(filasDe(p)).toHaveLength(ya + cuantas));
}

/** La inscripción abierta, con esas personas anotadas y esa cantidad de premios. */
async function abiertaCon(personas: number, premios = 1, idioma: "es" | "en" = "es"): Promise<{ m: Mundo; p: Panel }> {
  const m = mundo();
  const p = nuevoPanel(m);
  if (premios === 1) await abrirInscripcion(m, p);
  else {
    await elegirArchivo(m, p, archivoDe({ premios: Array.from({ length: premios }, () => "400000000") }));
    boton(p, "Abrir la inscripción").click();
    await vi.waitFor(() => expect(vistaDe(p)).toBe("abierta"));
    await suelta(3);
  }
  await anotar(m, p, personas);
  m.idioma = idioma;
  p.pintar();
  return { m, p };
}

async function cerradaConDos(): Promise<{ m: Mundo; p: Panel }> {
  const { m, p } = await abiertaCon(2);
  boton(p, "Cerrar la lista").click();
  await confirmarCierre(m, p, "Cerrar con 2 personas");
  await vi.waitFor(() => expect(vistaDe(p)).toBe("cerrada"));
  await suelta();
  return { m, p };
}

/** Los botones de la pregunta, en orden, con la principal marcada. */
const deLaPregunta = (p: Panel): string[] =>
  [...p.raiz.querySelectorAll<HTMLButtonElement>(".cpo-acciones button")].map((b) => `${b.className} ${b.textContent}`);
const VOLVER_PRIMERO = ["primary Cancelar", "ghost Sí, dejarla"];
const DEJAR_PRIMERO = ["primary Sí, dejarla", "ghost Cancelar"];

describe("dejar la campaña con la inscripción abierta", () => {
  it("sin nadie anotado la pregunta es la de siempre", async () => {
    const { p } = await abiertaCon(0);
    boton(p, "Elegir otro archivo").click();
    expect(texto(p, "#cpo-h")).toBe("¿Dejar esta campaña?");
    expect(texto(p, "#cpo-linea")).toBe("");
    expect(deLaPregunta(p)).toEqual(DEJAR_PRIMERO);
  });

  it("con una persona lo dice en singular y el botón grande es el de volver", async () => {
    const { p } = await abiertaCon(1);
    boton(p, "Elegir otro archivo").click();
    expect(texto(p, "#cpo-linea")).toBe("Hay 1 persona anotada. Si la dejás, se queda sin sorteo.");
    expect(deLaPregunta(p)).toEqual(VOLVER_PRIMERO);
  });

  it("con tres dice cuántas son, Cancelar vuelve a la lista y Sí, dejarla la deja", async () => {
    const { m, p } = await abiertaCon(3);
    boton(p, "Elegir otro archivo").click();
    expect(texto(p, "#cpo-linea")).toBe("Hay 3 personas anotadas. Si la dejás, se quedan sin sorteo.");
    expect(deLaPregunta(p)).toEqual(VOLVER_PRIMERO);
    principales(p)[0]?.click();
    expect(vistaDe(p)).toBe("abierta");
    expect(filasDe(p)).toHaveLength(3);
    expect(leerOrg(m.almacen, AHORA, "testnet", null)?.sala.id).toBe(SALA.id);
    boton(p, "Elegir otro archivo").click();
    boton(p, "Sí, dejarla").click();
    await vi.waitFor(() => expect(vistaDe(p)).toBe("elegir"));
    expect(leerOrg(m.almacen, AHORA, "testnet", null)).toBeNull();
  });

  it("en inglés sale en inglés, con una y con tres, y solo con letras comunes", async () => {
    const una = await abiertaCon(1, 1, "en");
    boton(una.p, "Choose another file").click();
    expect(texto(una.p, "#cpo-linea")).toBe("1 person has signed up. If you leave it, they are left without a draw.");
    const tres = await abiertaCon(3, 1, "en");
    boton(tres.p, "Choose another file").click();
    expect(texto(tres.p, "#cpo-linea")).toBe("3 people have signed up. If you leave it, they are left without a draw.");
    expect(texto(tres.p, "#cpo-linea")).toMatch(/^[ -~]+$/u);
    expect(deLaPregunta(tres.p)).toEqual(["primary Cancel", "ghost Yes, leave it"]);
  });

  it("si alguien se anota con la pregunta abierta, la cuenta y el botón grande siguen a la lista", async () => {
    const { m, p } = await abiertaCon(0);
    boton(p, "Elegir otro archivo").click();
    expect(deLaPregunta(p)).toEqual(DEJAR_PRIMERO);
    await alta(m, 1, "Ana");
    await vi.waitFor(() => expect(texto(p, "#cpo-linea")).toContain("Hay 1 persona anotada."));
    expect(deLaPregunta(p)).toEqual(VOLVER_PRIMERO);
  });
});

describe("dejar la campaña con la lista cerrada", () => {
  it("el botón grande es el de volver y la línea dice cuántas personas se quedan sin sorteo", async () => {
    const { p } = await cerradaConDos();
    boton(p, "Elegir otro archivo").click();
    expect(texto(p, "#cpo-linea")).toBe("Hay 2 personas anotadas. Si la dejás, se quedan sin sorteo.");
    expect(deLaPregunta(p)).toEqual(VOLVER_PRIMERO);
    boton(p, "Cancelar").click();
    expect(vistaDe(p)).toBe("cerrada");
  });

  it("ya sellada, la línea es la de los avisos: el sorteo sigue y lo que falta es que los celulares lo vean", async () => {
    const { m, p } = await cerradaConDos();
    m.deps.listaBloqueada = () => true;
    boton(p, "Elegir otro archivo").click();
    expect(texto(p, "#cpo-linea")).toBe(AVISOS);
    expect(deLaPregunta(p)).toEqual(VOLVER_PRIMERO);
  });

  it("con la sala ya borrada no hay a quién perder: la pregunta es la de siempre", async () => {
    const { p } = await cerradaConDos();
    ponerPaso({ paso: "sala-borrada" });
    boton(p, "Elegir otro archivo").click();
    expect(deLaPregunta(p)).toEqual(DEJAR_PRIMERO);
  });

  it("si el sello llega con la pregunta abierta, los botones no cambian de lugar debajo del dedo", async () => {
    const { p } = await cerradaConDos();
    boton(p, "Elegir otro archivo").click();
    ponerPaso({ paso: "avisada" });
    expect(vistaDe(p)).toBe("olvidar");
    expect(deLaPregunta(p)).toEqual(VOLVER_PRIMERO);
    // Con la lista ya sellada, la próxima vez pregunta como siempre.
    boton(p, "Cancelar").click();
    expect(vistaDe(p)).toBe("sellada");
    boton(p, "Elegir otro archivo").click();
    expect(deLaPregunta(p)).toEqual(DEJAR_PRIMERO);
  });
});

describe("dejar la campaña sin saber todavía quiénes están", () => {
  /** El panel que se abre con lo que recuerda la compu, y la sala con esas personas adentro cuyos nombres todavía no llegaron. */
  async function retomarCon(fase: "abierta" | "cerrada" | "sellada", personas: number, conRed = true): Promise<{ m: Mundo; p: Panel }> {
    const m = mundo();
    guardarOrg(m.almacen, { sala: SALA, fase });
    m.sala.fase = fase;
    for (let n = 1; n <= personas; n++) m.sala.enSala.add(n);
    if (!conRed) m.respuestaAlEstado.push("red");
    const p = nuevoPanel(m);
    await vi.waitFor(() => expect(vistaDe(p)).toBe(conRed ? fase : "sin-red"));
    await suelta();
    return { m, p };
  }

  it.each(["abierta", "cerrada"] as const)("recién abierto y sin conexión, con la lista %s, avisa sin número y el botón grande es el de volver", async (fase) => {
    const { m, p } = await retomarCon(fase, 3, false);
    boton(p, "Elegir otro archivo").click();
    expect(texto(p, "#cpo-linea")).toBe("Puede haber gente anotada. Si la dejás, se queda sin sorteo.");
    expect(deLaPregunta(p)).toEqual(VOLVER_PRIMERO);
    principales(p)[0]?.click();
    expect(vistaDe(p)).toBe("sin-red");
    expect(leerOrg(m.almacen, AHORA, "testnet", null)?.sala.id).toBe(SALA.id);
    m.idioma = "en";
    p.pintar();
    boton(p, "Choose another file").click();
    expect(texto(p, "#cpo-linea")).toBe("People may have signed up. If you leave it, they are left without a draw.");
  });

  it("sin conexión y con la lista ya sellada, la pregunta es la de siempre", async () => {
    const { p } = await retomarCon("sellada", 3, false);
    boton(p, "Elegir otro archivo").click();
    expect(deLaPregunta(p)).toEqual(DEJAR_PRIMERO);
  });

  it("si la conexión se corta con la lista a la vista, dice cuántas eran", async () => {
    const { m, p } = await abiertaCon(3);
    m.respuestaAlEstado.push("red");
    m.escucha().alCerrada?.();
    await vi.waitFor(() => expect(vistaDe(p)).toBe("sin-red"));
    boton(p, "Elegir otro archivo").click();
    expect(texto(p, "#cpo-linea")).toBe("Hay 3 personas anotadas. Si la dejás, se quedan sin sorteo.");
    expect(deLaPregunta(p)).toEqual(VOLVER_PRIMERO);
  });

  it.each(["abierta", "cerrada"] as const)("con la lista %s y los nombres por llegar, cuenta las que dijo la sala", async (fase) => {
    const { m, p } = await retomarCon(fase, 3);
    expect(filasDe(p)).toHaveLength(0);
    boton(p, "Elegir otro archivo").click();
    expect(texto(p, "#cpo-linea")).toBe("Hay 3 personas anotadas. Si la dejás, se quedan sin sorteo.");
    expect(deLaPregunta(p)).toEqual(VOLVER_PRIMERO);
    // Las que van llegando son esas mismas, y la que sale se descuenta aunque su nombre no haya llegado.
    boton(p, "Cancelar").click();
    await alta(m, 1, "Ana");
    await vi.waitFor(() => expect(filasDe(p)).toHaveLength(1));
    boton(p, "Elegir otro archivo").click();
    expect(texto(p, "#cpo-linea")).toContain("Hay 3 personas anotadas.");
    m.escucha().alEquipoQuitado?.(2);
    p.pintar();
    expect(texto(p, "#cpo-linea")).toContain("Hay 2 personas anotadas.");
  });
});

describe("las demás preguntas de dejar la campaña siguen igual", () => {
  it.each(["sellada", "sorteada"] as const)("con la lista %s", async (fase) => {
    const m = mundo();
    guardarOrg(m.almacen, { sala: SALA, fase });
    m.sala.fase = fase;
    const p = nuevoPanel(m);
    await vi.waitFor(() => expect(vistaDe(p)).toBe(fase));
    boton(p, "Elegir otro archivo").click();
    expect(texto(p, "#cpo-linea")).toBe(AVISOS);
    expect(deLaPregunta(p)).toEqual(DEJAR_PRIMERO);
  });
});

describe("cerrar con menos personas que premios", () => {
  it("con 3 personas y 4 premios avisa, no pregunta y la lista queda abierta", async () => {
    const { m, p } = await abiertaCon(3, 4);
    const fases = m.fases.length;
    boton(p, "Cerrar la lista").click();
    expect(texto(p, "#cpo-aviso")).toBe("Hacen falta al menos 4 personas.");
    expect(vistaDe(p)).toBe("abierta");
    expect(m.fases).toHaveLength(fases);
    expect(botones(p).map((b) => b.textContent)).toContain("Mostrar en grande");
  });

  it("en inglés avisa en inglés", async () => {
    const { p } = await abiertaCon(3, 4, "en");
    boton(p, "Close the list").click();
    expect(texto(p, "#cpo-aviso")).toBe("At least 4 people are needed.");
  });

  it.each([[4, 4], [5, 4]])("con %i personas y %i premios se cierra como siempre", async (personas, premios) => {
    const { m, p } = await abiertaCon(personas, premios);
    boton(p, "Cerrar la lista").click();
    expect(texto(p, "#cpo-aviso")).toBe("");
    expect(vistaDe(p)).toBe("confirmar");
    await confirmarCierre(m, p, `Cerrar con ${personas} personas`);
    await vi.waitFor(() => expect(m.cerradas).toHaveLength(1));
    expect(vistaDe(p)).toBe("cerrada");
  });

  it("con dos premios y una persona dice lo de siempre", async () => {
    const { p } = await abiertaCon(1, 2);
    boton(p, "Cerrar la lista").click();
    expect(texto(p, "#cpo-aviso")).toBe("Hacen falta al menos dos personas.");
  });

  it("cuando llega la persona que faltaba el aviso se va solo", async () => {
    const { m, p } = await abiertaCon(3, 4);
    boton(p, "Cerrar la lista").click();
    expect(texto(p, "#cpo-aviso")).not.toBe("");
    await anotar(m, p, 1);
    expect(texto(p, "#cpo-aviso")).toBe("");
    boton(p, "Cerrar la lista").click();
    expect(vistaDe(p)).toBe("confirmar");
  });

  it("si alguien sale de la lista antes de confirmar y ya no alcanza, tampoco se cierra", async () => {
    const { m, p } = await abiertaCon(4, 4);
    boton(p, "Cerrar la lista").click();
    expect(vistaDe(p)).toBe("confirmar");
    m.escucha().alEquipoQuitado?.(1);
    await m.correr(700);
    boton(p, "Cerrar con 3 personas").click();
    await suelta();
    expect(vistaDe(p)).toBe("abierta");
    expect(texto(p, "#cpo-aviso")).toBe("Hacen falta al menos 4 personas.");
    expect(m.fases.map(([fase]) => fase)).not.toContain("cerrada");
  });
});

describe("faltan personas y ya es la hora de cerrar", () => {
  const PASADA = 3 * 3_600_000 + 1_000;
  const acciones = (p: Panel): string[] => [...p.raiz.querySelectorAll<HTMLButtonElement>(".cpo-acciones button")].map((b) => b.textContent ?? "");

  it("el botón grande suma 15 minutos, la línea dice por qué y Cerrar la lista espera a que alcance", async () => {
    const { m, p } = await abiertaCon(3, 4);
    await m.correr(PASADA);
    expect(texto(p, "#cpo-h")).toBe("Ya es la hora de cerrar");
    expect(texto(p, "#cpo-linea")).toBe("Hacen falta al menos 4 personas. Tocá 15 minutos más para que entren.");
    expect(principales(p).map((b) => b.textContent)).toEqual(["15 minutos más"]);
    expect(acciones(p)).not.toContain("Cerrar la lista");
    // Con el toque la inscripción vuelve a recibir gente, y con la que faltaba se cierra como siempre.
    principales(p)[0]?.click();
    await vi.waitFor(() => expect(texto(p, "#cpo-h")).toContain("Abierta hasta las"));
    expect(m.fases[m.fases.length - 1]).toEqual(["abierta", m.ahora + 900_000]);
    expect(texto(p, "#cpo-linea")).toBe("");
    expect(acciones(p)).toContain("Cerrar la lista");
    await anotar(m, p, 1);
    boton(p, "Cerrar la lista").click();
    expect(vistaDe(p)).toBe("confirmar");
  });

  it("en inglés lo dice en inglés, y con un premio pide dos personas", async () => {
    const { m, p } = await abiertaCon(1, 1, "en");
    await m.correr(PASADA);
    expect(texto(p, "#cpo-linea")).toBe("At least 2 people are needed. Tap 15 more minutes so more can join.");
    expect(principales(p).map((b) => b.textContent)).toEqual(["15 more minutes"]);
  });

  it("si alcanza, el botón grande sigue siendo Cerrar la lista", async () => {
    const { m, p } = await abiertaCon(4, 4);
    await m.correr(PASADA);
    expect(texto(p, "#cpo-linea")).toBe("");
    expect(principales(p).map((b) => b.textContent)).toEqual(["Cerrar la lista"]);
  });

  it("el aviso que ya estaba no se repite debajo de la línea cuando llega la hora", async () => {
    const { m, p } = await abiertaCon(3, 4);
    boton(p, "Cerrar la lista").click();
    expect(texto(p, "#cpo-aviso")).toBe("Hacen falta al menos 4 personas.");
    await m.correr(PASADA);
    expect(texto(p, "#cpo-aviso")).toBe("");
    expect(texto(p, "#cpo-linea")).toContain("Hacen falta al menos 4 personas.");
  });

  it("al volver a abrir el panel cuenta a las que todavía no llegaron: no ofrece minutos de más", async () => {
    const m = mundo();
    guardarOrg(m.almacen, { sala: SALA, fase: "abierta" });
    m.sala.fase = "abierta";
    m.sala.cierraMs = AHORA - 1_000;
    for (const n of [1, 2, 3]) m.sala.enSala.add(n);
    const p = nuevoPanel(m);
    await vi.waitFor(() => expect(vistaDe(p)).toBe("abierta"));
    expect(filasDe(p)).toHaveLength(0);
    expect(principales(p).map((b) => b.textContent)).toEqual(["Cerrar la lista"]);
  });
});

describe("con la lista cerrada y menos personas que premios", () => {
  it("el botón grande es Volver a abrir la lista, una sola vez, y la abre", async () => {
    const { p } = await cerradaConDos();
    ponerPaso({ paso: "pocos", n: 2 });
    expect(texto(p, "#cpo-linea")).toBe("Hacen falta al menos dos personas.");
    expect(principales(p).map((b) => b.textContent)).toEqual(["Volver a abrir la lista"]);
    expect(botones(p).filter((b) => b.textContent === "Volver a abrir la lista")).toHaveLength(1);
    principales(p)[0]?.click();
    await vi.waitFor(() => expect(vistaDe(p)).toBe("abierta"));
  });

  it("si la lista ya está trabada para el sorteo no se ofrece", async () => {
    const { m, p } = await cerradaConDos();
    m.deps.listaBloqueada = () => true;
    ponerPaso({ paso: "pocos", n: 2 });
    expect(botones(p).map((b) => b.textContent)).not.toContain("Volver a abrir la lista");
  });
});

describe("copiar la lista del panel para sortear con los nombres pegados", () => {
  const mira = cascada(["src/campana/campana-sala.css"], { ancho: 1366, alto: 768 });

  /** Lo que se lleva quien selecciona la lista entera: un renglón por texto, sin lo que la hoja deja afuera de la selección. */
  function loQueSeCopia(p: Panel): string[] {
    const caja = $(p, "#cpo-lista"), renglones: string[] = [];
    const andar = document.createTreeWalker(caja, NodeFilter.SHOW_TEXT);
    for (let t = andar.nextNode(); t; t = andar.nextNode()) {
      let fuera = false;
      for (let e = t.parentElement; e && e !== caja.parentElement; e = e.parentElement) {
        fuera ||= e.hidden === true || mira(e, "user-select") === "none";
      }
      if (!fuera) renglones.push(t.textContent ?? "");
    }
    return canonicalList(renglones.join("\n"));
  }

  it("cada persona con el nombre tapado sigue siendo una", async () => {
    const { m, p } = await abiertaCon(1);
    await alta(m, 2, "Los pendejos");
    await alta(m, 3, "Los pendejos de abajo");
    await vi.waitFor(() => expect(filasDe(p)).toHaveLength(3));
    expect(loQueSeCopia(p)).toEqual(["Para revisar (Persona 3)", "Para revisar (Persona 2)", "Ana"]);
    m.idioma = "en";
    p.pintar();
    expect(loQueSeCopia(p)).toEqual(["To review (Person 3)", "To review (Person 2)", "Ana"]);
  });

  it("quien salió no vuelve a entrar, ni mientras se puede deshacer ni desde Personas quitadas, y los motivos no son personas", async () => {
    const m = mundo();
    m.deps.quitadas = async () => [{ cuenta: "CUENTA9", motivo: "evento", n: 9, d: await cifrarEquipo(CLAVE, { nombre: "Luis Paz", integrantes: [] }) }];
    m.deps.dejarVolver = async () => true;
    const p = nuevoPanel(m);
    await abrirInscripcion(m, p);
    await anotar(m, p, 3);
    await vi.waitFor(() => expect($(p, "#cpo-quitadas").textContent).toContain("Luis Paz"));
    botonDeFila(p, 3, "Quitar").click();
    botonDeFila(p, 3, "Lo pidió").click();
    expect(filasDe(p)).toContain("Nora salió: lo pidió.");
    botonDeFila(p, 2, "Quitar").click();
    expect(p.raiz.querySelector(".cpo-motivos p")?.textContent).not.toBe("");
    expect(loQueSeCopia(p)).toEqual(["Beto", "Ana"]);
  });

  it("con la lista cerrada, hasta cuándo se guarda tampoco es una persona", async () => {
    const { p } = await cerradaConDos();
    expect(texto(p, "#cpo-pie")).not.toBe("");
    expect(loQueSeCopia(p)).toEqual(["Beto", "Ana"]);
  });
});

describe("lo que hace la hoja del panel", () => {
  const mira = cascada(["src/campana/campana-sala.css"], { ancho: 1366, alto: 768 });
  const pagina = (vista: string, clave: string): HTMLElement => {
    document.body.innerHTML =
      `<div id="cpo-panel" data-vista="${vista}"><ul><li class="cpo-fila"><span class="cpo-nombre">Ana</span><button type="button">Quitar</button></li></ul></div>` +
      `<div><button id="btn-freeze" data-i="${clave}"></button><p id="tecla-terminos"></p></div>`;
    return document.getElementById("btn-freeze") as HTMLElement;
  };

  it.each(["freezeHint", "freezeHintUno", "freezeHintPersonas"])("con la lista cerrada la tecla no pide nombres (%s)", (clave) => {
    const tecla = pagina("cerrada", clave);
    expect(mira(tecla, "display")).toBe("none");
    expect(mira(document.getElementById("tecla-terminos") as Element, "display")).toBe("none");
  });

  it("con la lista cerrada y los nombres puestos, Sellar sigue a la vista", () => {
    expect(mira(pagina("cerrada", "freeze"), "display")).not.toBe("none");
  });

  it("la palabra de los botones de cada fila no se copia, y el nombre sí", () => {
    pagina("abierta", "freeze");
    const b = document.querySelector(".cpo-fila button") as Element;
    expect(mira(b, "user-select")).toBe("none");
    expect(mira(b, "-webkit-user-select")).toBe("none");
    expect(mira(document.querySelector(".cpo-nombre") as Element, "user-select")).not.toBe("none");
  });
});
