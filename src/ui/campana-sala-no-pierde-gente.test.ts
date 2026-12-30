// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * El panel no deja perder a la gente (#744). Con personas anotadas, dejar la campaña dice cuántas se pierden y el botón que salta
 * a la vista es el de volver, también sin conexión o antes de que lleguen los nombres. Desde la vista previa, si la inscripción ya se
 * abrió, no se pierde nada: ni la sala, ni lo que esta compu recuerda de ella. Con menos personas que premios la lista no se cierra: se
 * avisa con la inscripción todavía abierta y, si ya pasó la hora, el botón grande es el que suma minutos. Con la lista cerrada, la tecla
 * de sellar no pide escribir nombres. Y al copiar la lista del panel van solo los nombres, uno por persona. Dejar una campaña vieja desde
 * una pestaña que quedó abierta no se lleva a la que se está llenando en otra.
 */

vi.mock("./qr", () => ({ pintarQr: async () => true, precargarQr: async () => undefined }));

import { apartarLaSorteada, laSinTerminar, lasQueEsperan } from "../campana/premios-aparte";
import { ponerPaso, reiniciarElPuente } from "../campana/puente";
import { cifrarEquipo } from "../equipos/datos";
import { canonicalList } from "../protocol/canonical";
import { CLAVE_ORG, guardarOrg, leerOrg } from "../sala/campana-org";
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
  bus,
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
const PUEDE = "Puede haber gente anotada. Si la dejás, se queda sin sorteo.";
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
  it("sin nadie anotado, cuando la sala lo confirma no habla de nadie, y el botón grande ya es el de volver", async () => {
    const { p } = await abiertaCon(0);
    boton(p, "Elegir otro archivo").click();
    expect(texto(p, "#cpo-h")).toBe("¿Dejar esta campaña?");
    await vi.waitFor(() => expect(texto(p, "#cpo-linea")).toBe(""));
    expect(deLaPregunta(p)).toEqual(VOLVER_PRIMERO);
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

  it("si alguien se anota con la pregunta abierta, la cuenta sigue a la lista y los botones no cambian de lugar debajo del dedo", async () => {
    const { m, p } = await abiertaCon(0);
    boton(p, "Elegir otro archivo").click();
    const antes = deLaPregunta(p);
    await alta(m, 1, "Ana");
    await vi.waitFor(() => expect(texto(p, "#cpo-linea")).toContain("Hay 1 persona anotada."));
    expect(deLaPregunta(p)).toEqual(antes);
    expect(antes).toEqual(VOLVER_PRIMERO);
  });

  it("mientras la sala no contesta y el panel no ve a nadie, dice que puede haber gente", async () => {
    const { m, p } = await abiertaCon(0);
    for (const n of [1, 2]) m.sala.enSala.add(n);
    const siempre = m.deps.estado;
    let contesta = (): void => undefined;
    m.deps.estado = async (s) => {
      await new Promise<void>((r) => void (contesta = r));
      return siempre(s);
    };
    boton(p, "Elegir otro archivo").click();
    expect(texto(p, "#cpo-linea")).toBe(PUEDE);
    await suelta();
    expect(texto(p, "#cpo-linea")).toBe(PUEDE);
    contesta();
    await vi.waitFor(() => expect(texto(p, "#cpo-linea")).toBe("Hay 2 personas anotadas. Si la dejás, se quedan sin sorteo."));
    expect(deLaPregunta(p)).toEqual(VOLVER_PRIMERO);
  });

  it.each([
    [1, "Hay al menos 1 persona anotada. Si la dejás, se queda sin sorteo.", "At least 1 person has signed up. If you leave it, they are left without a draw."],
    [3, "Hay al menos 3 personas anotadas. Si la dejás, se quedan sin sorteo.", "At least 3 people have signed up. If you leave it, they are left without a draw."],
  ])("si la sala no contesta, las %i que ve el panel son las que hay como mínimo", async (cuantas, es, en) => {
    const { m, p } = await abiertaCon(cuantas);
    for (let n = 10; n < 50; n++) m.sala.enSala.add(n);
    m.respuestaAlEstado.push("red");
    boton(p, "Elegir otro archivo").click();
    await vi.waitFor(() => expect(texto(p, "#cpo-linea")).toBe(es));
    m.idioma = "en";
    p.pintar();
    expect(texto(p, "#cpo-linea")).toBe(en);
    // En cuanto la sala contesta, el número es el de verdad.
    boton(p, "Cancel").click();
    boton(p, "Choose another file").click();
    await vi.waitFor(() => expect(texto(p, "#cpo-linea")).toContain(`${cuantas + 40} people have signed up.`));
    expect(texto(p, "#cpo-linea")).not.toContain("At least");
  });

  it("con otro sorteo sellado en el cuadro también dice cuántas personas se quedan sin sorteo", async () => {
    const { m, p } = await abiertaCon(2);
    m.deps.listaBloqueada = () => true;
    boton(p, "Elegir otro archivo").click();
    expect(texto(p, "#cpo-linea")).toBe("Hay 2 personas anotadas. Si la dejás, se quedan sin sorteo.");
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

  it.each([
    { paso: "tarde" },
    { paso: "lista-cambio" },
    { paso: "otra-lista" },
    { paso: "ganadoras", n: 2 },
    { paso: "lista-sellada", soltable: true },
  ] as const)("con un sello que la sala no aceptó, o de otra lista ($paso) dice cuántas se quedan sin sorteo, se haya soltado o no", async (paso) => {
    const { m, p } = await cerradaConDos();
    ponerPaso(paso);
    boton(p, "Elegir otro archivo").click();
    expect(texto(p, "#cpo-linea")).toBe("Hay 2 personas anotadas. Si la dejás, se quedan sin sorteo.");
    // Mientras ese sello sigue en la pantalla la lista está trabada, y para la campaña es lo mismo: no hay nada sellado.
    m.deps.listaBloqueada = () => true;
    p.pintar();
    expect(texto(p, "#cpo-linea")).toBe("Hay 2 personas anotadas. Si la dejás, se quedan sin sorteo.");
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
    // Con la lista ya sellada, el botón grande sigue siendo el de volver.
    boton(p, "Cancelar").click();
    expect(vistaDe(p)).toBe("sellada");
    boton(p, "Elegir otro archivo").click();
    expect(deLaPregunta(p)).toEqual(VOLVER_PRIMERO);
  });
});

describe("dejar la campaña sin saber todavía quiénes están", () => {
  /** El panel que se abre con lo que recuerda la compu, y la sala con esas personas adentro cuyos nombres todavía no llegaron. */
  async function retomarCon(fase: "lista" | "abierta" | "cerrada" | "sellada" | "sorteada", personas: number, conRed = true): Promise<{ m: Mundo; p: Panel }> {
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

  // `lista` es sin abrir: es lo último que supo esta compu, y pudo abrirse sin que llegara la respuesta.
  it.each(["lista", "abierta", "cerrada"] as const)("recién abierto y sin conexión, con la lista %s, avisa sin número y el botón grande es el de volver", async (fase) => {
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

  it.each(["sellada", "sorteada"] as const)("sin conexión y con la lista ya %s, la línea es la de los avisos y el botón grande es el de volver", async (fase) => {
    const { p } = await retomarCon(fase, 3, false);
    boton(p, "Elegir otro archivo").click();
    expect(texto(p, "#cpo-linea")).toBe(AVISOS);
    expect(deLaPregunta(p)).toEqual(VOLVER_PRIMERO);
  });

  it("sin conexión, con la inscripción abierta y otro sorteo sellado en el cuadro, también avisa que puede haber gente", async () => {
    const { m, p } = await retomarCon("abierta", 3, false);
    m.deps.listaBloqueada = () => true;
    boton(p, "Elegir otro archivo").click();
    expect(texto(p, "#cpo-linea")).toBe("Puede haber gente anotada. Si la dejás, se queda sin sorteo.");
    expect(deLaPregunta(p)).toEqual(VOLVER_PRIMERO);
  });

  it("con la inscripción a la vista y la conexión caída, no se calla que puede haber gente", async () => {
    const { m, p } = await abiertaCon(0);
    m.respuestaAlEstado.push("red");
    boton(p, "Elegir otro archivo").click();
    await vi.waitFor(() => expect(texto(p, "#cpo-linea")).toBe("Puede haber gente anotada. Si la dejás, se queda sin sorteo."));
    expect(deLaPregunta(p)).toEqual(VOLVER_PRIMERO);
    // La próxima vez, con la sala contestando que no hay nadie, no habla de nadie.
    boton(p, "Cancelar").click();
    boton(p, "Elegir otro archivo").click();
    await vi.waitFor(() => expect(texto(p, "#cpo-linea")).toBe(""));
  });

  it("si el pase del QR ya venía fallando, lo dice desde el primer momento", async () => {
    const { m, p } = await abiertaCon(0);
    m.respuestasAlPase.push("red");
    await m.correr(121_000);
    expect($(p, "#cpo-conexion").hidden).toBe(false);
    boton(p, "Elegir otro archivo").click();
    expect(texto(p, "#cpo-linea")).toBe("Puede haber gente anotada. Si la dejás, se queda sin sorteo.");
  });

  it("si se anotaron personas y sus nombres no llegaron, la pregunta las cuenta igual", async () => {
    const { m, p } = await abiertaCon(2);
    for (const n of [3, 4, 5]) m.sala.enSala.add(n);
    boton(p, "Elegir otro archivo").click();
    await vi.waitFor(() => expect(texto(p, "#cpo-linea")).toBe("Hay 5 personas anotadas. Si la dejás, se quedan sin sorteo."));
    // Cuando esos nombres llegan son las mismas personas, y la que ya había salido no descuenta a otra.
    boton(p, "Cancelar").click();
    await alta(m, 3, "Nora");
    m.escucha().alEquipoQuitado?.(1);
    m.sala.enSala.delete(1);
    boton(p, "Elegir otro archivo").click();
    await suelta();
    expect(texto(p, "#cpo-linea")).toContain("Hay 4 personas anotadas.");
  });

  it("el número del panel y el de la pantalla grande son los de la pregunta mientras faltan nombres", async () => {
    const { p } = await retomarCon("abierta", 3);
    expect(filasDe(p)).toHaveLength(0);
    expect(texto(p, "#cpo-n")).toBe("3");
    boton(p, "Mostrar en grande").click();
    await vi.waitFor(() => expect(document.querySelector(".cg-numero")?.textContent).toBe("3"));
  });

  it("si la conexión se corta con la lista a la vista, dice cuántas hay como mínimo", async () => {
    const { m, p } = await abiertaCon(3);
    m.respuestaAlEstado.push("red");
    m.escucha().alCerrada?.();
    await vi.waitFor(() => expect(vistaDe(p)).toBe("sin-red"));
    boton(p, "Elegir otro archivo").click();
    expect(texto(p, "#cpo-linea")).toBe("Hay al menos 3 personas anotadas. Si la dejás, se quedan sin sorteo.");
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

describe("dejar desde la vista previa una campaña que ya se abrió", () => {
  /** Dos pestañas del mismo navegador sobre la misma sala, las dos en la vista previa. */
  async function dosEnPrevia(): Promise<{ a: Mundo; p: Panel; b: Mundo; q: Panel }> {
    const compartido = bus();
    const a = mundo({ canal: compartido.canal });
    guardarOrg(a.almacen, { sala: SALA, fase: "lista" });
    const b = mundo({ canal: compartido.canal, almacen: a.almacen });
    b.sala = a.sala;
    const p = nuevoPanel(a), q = nuevoPanel(b);
    await vi.waitFor(() => expect([vistaDe(p), vistaDe(q)]).toEqual(["previa", "previa"]));
    await suelta();
    return { a, p, b, q };
  }

  async function laOtraAbre(b: Mundo, q: Panel, personas: number): Promise<void> {
    boton(q, "Abrir la inscripción").click();
    await vi.waitFor(() => expect(vistaDe(q)).toBe("abierta"));
    await suelta(3);
    await anotar(b, q, personas);
  }

  function dejar(p: Panel): void {
    boton(p, "Elegir otro archivo").click();
    boton(p, "Sí, dejarla").click();
  }

  /** Nada se perdió: ni la sala, ni lo que la compu recuerda, que es de las dos pestañas. */
  function nadaSePierde(a: Mundo, b: Mundo): void {
    expect([a.borradas, b.borradas]).toEqual([0, 0]);
    expect(leerOrg(a.almacen, AHORA, "testnet", null)?.sala.id).toBe(SALA.id);
  }

  it.each([0, 3])("con otra pestaña que la abrió y %i personas, no la deja ni la borra: dice que ya se abrió y ofrece usarla acá", async (personas) => {
    const { a, p, b, q } = await dosEnPrevia();
    await laOtraAbre(b, q, personas);
    expect(vistaDe(p)).toBe("previa");
    dejar(p);
    await vi.waitFor(() => expect(texto(p, "#cpo-h")).toBe("La inscripción ya se abrió."));
    expect(texto(p, "#cpo-linea")).toBe("La campaña no se dejó. Si seguís acá, deja de mostrarse en otra pestaña.");
    expect(deLaPregunta(p)).toEqual(["primary Seguir con la campaña"]);
    nadaSePierde(a, b);
    // Decirlo no le saca la campaña a la pestaña que la está mostrando, y recargar esa pestaña la vuelve a mostrar.
    expect(vistaDe(q)).toBe("abierta");
    q.detener();
    const otra = nuevoPanel(b);
    await vi.waitFor(() => expect(vistaDe(otra)).toBe("abierta"));
    // Usarla acá la trae con su gente, y desde ahí se la puede dejar sabiendo cuántas personas hay.
    boton(p, "Seguir con la campaña").click();
    await vi.waitFor(() => expect(vistaDe(p)).toBe("abierta"));
    await vi.waitFor(() => expect(vistaDe(otra)).toBe("otra-pestana"));
    expect(texto(otra, "#cpo-h")).toBe("La campaña sigue en otra pestaña.");
    expect(texto(otra, "#cpo-linea")).toBe("");
    expect(deLaPregunta(otra)).toEqual(["primary Usar esta pestaña"]);
    boton(p, "Elegir otro archivo").click();
    await vi.waitFor(() => expect(texto(p, "#cpo-linea")).toBe(personas === 0 ? "" : "Hay 3 personas anotadas. Si la dejás, se quedan sin sorteo."));
  });

  it("con una sola pestaña, si la respuesta de abrir se perdió, no habla de otra y la campaña se retoma", async () => {
    const m = mundo();
    guardarOrg(m.almacen, { sala: SALA, fase: "lista" });
    const p = nuevoPanel(m);
    await vi.waitFor(() => expect(vistaDe(p)).toBe("previa"));
    m.sala.fase = "abierta";
    m.idioma = "en";
    p.pintar();
    boton(p, "Choose another file").click();
    boton(p, "Yes, leave it").click();
    await vi.waitFor(() => expect(texto(p, "#cpo-h")).toBe("Sign-up was already opened."));
    nadaSePierde(m, m);
    expect(texto(p, "#cpo-linea")).toBe("You have not left this campaign. If you continue here, it stops showing in any other tab.");
    // También en un navegador que no guarda nada, y con la conexión que se corta justo ahí: puede haber gente, y lo dice.
    m.almacen.clear();
    m.respuestaAlEstado.push("red");
    boton(p, "Continue with the campaign").click();
    await vi.waitFor(() => expect(vistaDe(p)).toBe("sin-red"));
    boton(p, "Choose another file").click();
    expect(texto(p, "#cpo-linea")).toBe("People may have signed up. If you leave it, they are left without a draw.");
    expect(deLaPregunta(p)).toEqual(["primary Cancel", "ghost Yes, leave it"]);
    boton(p, "Cancel").click();
    boton(p, "Try again").click();
    await vi.waitFor(() => expect(vistaDe(p)).toBe("abierta"));
    expect(texto(p, "#cpo-h")).not.toBe("Sign-up was already opened.");
  });

  it("si otra pestaña guardó otra campaña en el medio, seguir lleva a la que estaba a la vista y las dos se conservan", async () => {
    const { a, p } = await dosEnPrevia();
    a.sala.fase = "abierta";
    dejar(p);
    await vi.waitFor(() => expect(vistaDe(p)).toBe("otra-pestana"));
    const otra = { ...SALA, id: "OtRa1234", evento: "evento-dos" };
    guardarOrg(a.almacen, { sala: otra, fase: "abierta" }, AHORA);
    boton(p, "Seguir con la campaña").click();
    await vi.waitFor(() => expect(vistaDe(p)).toBe("abierta"));
    expect(leerOrg(a.almacen, AHORA, "testnet", null)?.sala.id).toBe(SALA.id);
    expect(laSinTerminar(a.almacen, "testnet", AHORA, null)).toBe(otra.id);
  });

  it.each(["cerrada", "sellada", "sorteada"] as const)("con la lista ya %s tampoco se pierde nada, y al usarla acá se ve como está", async (fase) => {
    const { a, p, b } = await dosEnPrevia();
    a.sala.fase = fase;
    for (const n of [1, 2, 3]) a.sala.enSala.add(n);
    dejar(p);
    await vi.waitFor(() => expect(vistaDe(p)).toBe("otra-pestana"));
    nadaSePierde(a, b);
    boton(p, "Seguir con la campaña").click();
    await vi.waitFor(() => expect(vistaDe(p)).toBe(fase));
  });

  it("si no se le puede preguntar a la sala, no borra nada y lo dice", async () => {
    const { a, p } = await dosEnPrevia();
    a.respuestaAlEstado.push("red");
    dejar(p);
    await vi.waitFor(() => expect(texto(p, "#cpo-aviso")).toBe("Sin conexión. Probá de nuevo."));
    expect(vistaDe(p)).toBe("olvidar");
    expect(a.borradas).toBe(0);
    // Con la conexión de vuelta y la sala sin abrir, se deja y se borra como siempre.
    boton(p, "Sí, dejarla").click();
    await vi.waitFor(() => expect(vistaDe(p)).toBe("elegir"));
    expect(a.borradas).toBe(1);
  });

  it("si otra compu tomó la campaña, lo dice y no borra nada", async () => {
    const { a, p } = await dosEnPrevia();
    a.respuestaAlEstado.push("token");
    dejar(p);
    await vi.waitFor(() => expect(vistaDe(p)).toBe("tomada"));
    expect(a.borradas).toBe(0);
  });

  it("si la sala ya no existe, se deja sin más", async () => {
    const { a, p } = await dosEnPrevia();
    a.respuestaAlEstado.push("no-existe");
    dejar(p);
    await vi.waitFor(() => expect(vistaDe(p)).toBe("elegir"));
    expect(a.borradas).toBe(0);
  });

  it("Cancelar mientras se le pregunta a la sala vale: no se borra nada y se puede abrir", async () => {
    const { a, p } = await dosEnPrevia();
    const siempre = a.deps.estado;
    let contesta = (): void => undefined;
    a.deps.estado = async (s) => {
      await new Promise<void>((r) => void (contesta = r));
      return siempre(s);
    };
    dejar(p);
    expect(boton(p, "Sí, dejarla").disabled).toBe(true);
    boton(p, "Cancelar").click();
    expect(vistaDe(p)).toBe("previa");
    contesta();
    await suelta();
    expect(vistaDe(p)).toBe("previa");
    expect(a.borradas).toBe(0);
    boton(p, "Abrir la inscripción").click();
    await vi.waitFor(() => expect(vistaDe(p)).toBe("abierta"));
  });

  it("una vez que la sala se está borrando, Cancelar ya no se ofrece, y si no se pudo borrar vuelve", async () => {
    const { a, p } = await dosEnPrevia();
    let contesta = (_si: boolean): void => undefined;
    a.deps.borrarVacia = () => new Promise<boolean>((r) => void (contesta = r));
    dejar(p);
    await vi.waitFor(() => expect(boton(p, "Cancelar").disabled).toBe(true));
    boton(p, "Cancelar").click();
    expect(vistaDe(p)).toBe("olvidar");
    contesta(false);
    await vi.waitFor(() => expect(texto(p, "#cpo-aviso")).toBe("Sin conexión. Probá de nuevo."));
    boton(p, "Cancelar").click();
    expect(vistaDe(p)).toBe("previa");
  });
});

describe("otra campaña desde una pestaña que quedó abierta", () => {
  it("la que tenía gente no se olvida: espera a un costado, y vuelve con la suya", async () => {
    const { m, p } = await abiertaCon(3);
    // La otra pestaña quedó en la pantalla de elegir el archivo, de antes de que se abriera esta.
    const vieja = mundo({ almacen: m.almacen });
    const guardada = m.almacen.getItem(CLAVE_ORG) as string;
    m.almacen.clear();
    const q = nuevoPanel(vieja);
    await suelta();
    expect(vistaDe(q)).toBe("elegir");
    m.almacen.setItem(CLAVE_ORG, guardada);
    const crear = vieja.deps.crear;
    vieja.deps.crear = async (archivo, de) => {
      const r = await crear(archivo, de);
      return r.ok ? { ok: true, sala: { ...r.sala, id: "OtRa1234" } } : r;
    };
    await elegirArchivo(vieja, q, archivoDe({ evento: "evento-dos" }));
    boton(q, "Abrir la inscripción").click();
    await vi.waitFor(() => expect(vistaDe(q)).toBe("abierta"));
    expect(leerOrg(m.almacen, AHORA, "testnet", null)?.sala.id).toBe("OtRa1234");
    expect(laSinTerminar(m.almacen, "testnet", AHORA, null)).toBe(SALA.id);
    // La pestaña de la primera sigue con su gente, y al guardar la suya tampoco se lleva a la otra.
    await anotar(m, p, 1);
    botonDeFila(p, 4, "Quitar").click();
    botonDeFila(p, 4, "Lo pidió").click();
    await suelta();
    expect(leerOrg(m.almacen, AHORA, "testnet", null)?.sala.id).toBe(SALA.id);
    expect(laSinTerminar(m.almacen, "testnet", AHORA, null)).toBe("OtRa1234");
  });
});

describe("el botón grande es el de volver mientras haya algo que perder", () => {
  async function en(fase: "lista" | "sellada" | "sorteada"): Promise<{ m: Mundo; p: Panel }> {
    const m = mundo();
    guardarOrg(m.almacen, { sala: SALA, fase });
    m.sala.fase = fase;
    const p = nuevoPanel(m);
    await vi.waitFor(() => expect(vistaDe(p)).toBe(fase === "lista" ? "previa" : fase));
    return { m, p };
  }

  it.each(["sellada", "sorteada"] as const)("con la lista %s falta que los celulares vean su aviso", async (fase) => {
    const { p } = await en(fase);
    boton(p, "Elegir otro archivo").click();
    expect(texto(p, "#cpo-linea")).toBe(AVISOS);
    expect(deLaPregunta(p)).toEqual(VOLVER_PRIMERO);
  });

  it("antes de abrir la inscripción no hay nada que perder: el grande es Sí, dejarla", async () => {
    const { p } = await en("lista");
    boton(p, "Elegir otro archivo").click();
    expect(texto(p, "#cpo-linea")).toBe("");
    expect(deLaPregunta(p)).toEqual(DEJAR_PRIMERO);
  });
});

describe("dejar una campaña vieja desde una pestaña que quedó abierta", () => {
  it.each(["sorteada", "sellada", "abierta"] as const)("la %s se va sola: la que se está llenando en otra pestaña sigue entera", async (fase) => {
    const m = mundo();
    guardarOrg(m.almacen, { sala: SALA, fase });
    m.sala.fase = fase;
    const p = nuevoPanel(m);
    await vi.waitFor(() => expect(vistaDe(p)).toBe(fase));
    // En otra pestaña se armó la siguiente, y ya tiene gente.
    const nueva = { sala: { ...SALA, id: "OtRa1234", evento: "evento-dos", clave: "N".repeat(22) }, fase: "abierta" as const, mostradas: [2] };
    guardarOrg(m.almacen, nueva, AHORA);
    expect(leerOrg(m.almacen, AHORA, "testnet", null)).toEqual(nueva);
    boton(p, "Elegir otro archivo").click();
    boton(p, "Sí, dejarla").click();
    await vi.waitFor(() => expect(vistaDe(p)).toBe("elegir"));
    expect(leerOrg(m.almacen, AHORA, "testnet", null)).toEqual(nueva);
    expect(m.almacen.getItem(CLAVE_ORG)).not.toContain(SALA.id);
  });
});

describe("usar una pestaña que quedó atrás", () => {
  /** La campaña sorteada en dos pestañas: la primera cede y queda en La campaña sigue en otra pestaña. */
  async function sorteadaEnDos(): Promise<{ a: Mundo; p: Panel; q: Panel }> {
    const compartido = bus();
    const a = mundo({ canal: compartido.canal });
    guardarOrg(a.almacen, { sala: SALA, fase: "abierta", mostradas: [1, 2] }, AHORA);
    a.sala.fase = "abierta";
    const p = nuevoPanel(a);
    await vi.waitFor(() => expect(vistaDe(p)).toBe("abierta"));
    const b = mundo({ canal: compartido.canal, almacen: a.almacen });
    b.sala = a.sala;
    const q = nuevoPanel(b);
    await vi.waitFor(() => expect(vistaDe(p)).toBe("otra-pestana"));
    await vi.waitFor(() => expect(vistaDe(q)).toBe("abierta"));
    a.sala.fase = "sorteada";
    guardarOrg(a.almacen, { sala: SALA, fase: "sorteada", mostradas: [1, 2] }, AHORA);
    return { a, p, q };
  }

  it("si la otra la dejó a un costado con premios sin mandar, la trae de vuelta entera", async () => {
    const { a, p, q } = await sorteadaEnDos();
    const antes = leerOrg(a.almacen, AHORA, "testnet", null);
    expect(apartarLaSorteada(a.almacen, "testnet", SALA.id, AHORA)).toBe(true);
    q.detener();
    expect(leerOrg(a.almacen, AHORA, "testnet", null)).toBeNull();
    boton(p, "Usar esta pestaña").click();
    await vi.waitFor(() => expect(vistaDe(p)).toBe("sorteada"));
    expect(leerOrg(a.almacen, AHORA, "testnet", null)).toMatchObject(antes as object);
    expect(lasQueEsperan(a.almacen, "testnet", AHORA, null)).toEqual([]);
  });

  it("si justo se corta la conexión, sigue guardada a un costado y se puede probar de nuevo", async () => {
    const { a, p, q } = await sorteadaEnDos();
    apartarLaSorteada(a.almacen, "testnet", SALA.id, AHORA);
    q.detener();
    a.respuestaAlEstado.push("red");
    boton(p, "Usar esta pestaña").click();
    await vi.waitFor(() => expect(vistaDe(p)).toBe("sin-red"));
    expect(lasQueEsperan(a.almacen, "testnet", AHORA, null)).toEqual([SALA.id]);
    boton(p, "Probar de nuevo").click();
    await vi.waitFor(() => expect(vistaDe(p)).toBe("sorteada"));
    expect(leerOrg(a.almacen, AHORA, "testnet", null)?.sala.id).toBe(SALA.id);
  });

  it("si la otra pestaña ya la dejó del todo, no queda nada que usar y vuelve al comienzo", async () => {
    const { a, p, q } = await sorteadaEnDos();
    q.detener();
    a.almacen.clear();
    boton(p, "Usar esta pestaña").click();
    await vi.waitFor(() => expect(vistaDe(p)).toBe("elegir"));
    expect(a.almacen.getItem(CLAVE_ORG)).toBeNull();
  });
});

describe("dejar la campaña que tomó otra compu", () => {
  it.each(["en curso", "a un costado"])("si otra pestaña la volvió a tomar y la tiene %s, no le borra lo guardado", async (donde) => {
    const { m, p } = await abiertaCon(2);
    m.escucha().alTomada?.();
    expect(vistaDe(p)).toBe("tomada");
    // En otra pestaña se tocó Usar en esta compu: la misma sala, con el token y la clave nuevos.
    const nueva = { sala: { ...SALA, token: "N".repeat(22), clave: "K".repeat(22) }, fase: "sorteada" as const, recuperada: true as const };
    guardarOrg(m.almacen, nueva, AHORA);
    if (donde === "a un costado") apartarLaSorteada(m.almacen, "testnet", SALA.id, AHORA);
    const antes = m.almacen.getItem(CLAVE_ORG);
    expect(antes).toContain(nueva.sala.token);
    boton(p, "Dejar esta campaña").click();
    expect(vistaDe(p)).toBe("elegir");
    expect(m.almacen.getItem(CLAVE_ORG)).toBe(antes);
    expect(m.borradas).toBe(0);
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

  it("dos personas que se llaman igual siguen siendo dos, y Quitar dice a cuál saca", async () => {
    const { m, p } = await abiertaCon(1);
    await alta(m, 2, "Beto");
    await vi.waitFor(() => expect(filasDe(p)).toHaveLength(2));
    expect(loQueSeCopia(p)).toEqual(["Beto", "Ana"]);
    await alta(m, 3, "Ana");
    await vi.waitFor(() => expect(filasDe(p)).toEqual(["Ana (Persona 3)", "Beto", "Ana (Persona 1)"]));
    expect(loQueSeCopia(p)).toEqual(["Ana (Persona 3)", "Beto", "Ana (Persona 1)"]);
    expect(botonDeFila(p, 1, "Quitar").getAttribute("aria-label")).toBe("Quitar: Ana (Persona 1)");
    botonDeFila(p, 1, "Quitar").click();
    botonDeFila(p, 1, "Lo pidió").click();
    expect(filasDe(p)[2]).toBe("Ana (Persona 1) salió: lo pidió.");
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
