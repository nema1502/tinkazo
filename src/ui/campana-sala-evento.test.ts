// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * El panel de quien organiza con un solo precio. Un borrador se toma, se cobra, se activa y abre la inscripción. Antes de cobrar compara con la
 * sala lo que cobran los dos: si no dicen lo mismo, no hay respuesta o la sala no puede activar, no se ofrece pagar. Si la activación falla
 * después del pago, no se vuelve a ofrecer pagar y el reintento activa. La cuenta de anotadas dice el tope firmado. Los precios de estas
 * pruebas (7 y 12) son números de ejemplo de la configuración, no un precio.
 */

vi.mock("./qr", () => ({ pintarQr: async () => true, precargarQr: async () => undefined }));

import type { CobroDelEvento } from "../campana/cobro-evento";
import { CLAVE_DEL_BORRADOR } from "../campana/borrador";
import { CENTAVO } from "../campana/comision";
import type { LecturaDeComision } from "../campana/comision-red";
import { cuentaDePrueba } from "../campana/cuentas-de-prueba";
import type { ResultadoDeActivar } from "../sala/campana-org";
import type { ConfigDeComision } from "../stellar/comision-config";
import type { DepsDeComision } from "./campana-comision";
import {
  type Mundo,
  type Panel,
  archivoDe,
  boton,
  botones,
  campanaDeArchivo,
  cerrarTodos,
  elegirArchivo,
  mundo,
  nuevoPanel,
  principales,
  suelta,
  texto,
  vistaDe,
} from "./campana-sala-mundo";

const d = (dolares: number): bigint => BigInt(Math.round(dolares * 100)) * CENTAVO;
const ORIGEN = cuentaDePrueba(5);
const CONFIG: Omit<ConfigDeComision, "precio" | "personas"> = { cuenta: cuentaDePrueba(2), costo: d(0.5), cobros: cuentaDePrueba(1) };
const FIRMA = "F".repeat(86);
const COBRO: CobroDelEvento = { precio: d(7), personas: 250 };
const DE_DOCE: CobroDelEvento = { precio: d(12), personas: 300 };

const TRES_DE_40 = ["400000000", "400000000", "400000000"];
const EN_MANO = { identidad: "persona", premios: ["0", "0", "0"], premio_en_mano: { es: "Auriculares", en: "Headphones" } };
const CON_DOLARES = { identidad: "persona", premios: TRES_DE_40 };
const SERVICIO_150 = "Es el servicio de Tinkazo para tu evento, hasta 150 personas.";

type Estado = { listas: boolean; evento: CobroDelEvento | null } | null | "falla";

interface Cobro {
  hecho: string[];
  activaciones: { texto: string; sesion: string }[];
  respuestas: ResultadoDeActivar[];
  red: LecturaDeComision;
  saldo: bigint;
  salaLista: boolean;
  /** Lo que cobra el sitio por el evento. */
  sitio: CobroDelEvento | null;
  /** Lo que contesta la sala al preguntarle por las personas y el evento. */
  estado: Estado;
  preguntasDeEstado: number;
  preguntasPorPersonas: number;
}

function conCobro(m: Mundo, cambios: Partial<Cobro> = {}): Cobro {
  m.cuenta = ORIGEN;
  m.deps.cambiarDeCuenta = () => undefined;
  const x: Cobro = {
    hecho: [],
    activaciones: [],
    respuestas: [],
    red: { tipo: "no-pagada", suma: 0n },
    saldo: d(7),
    salaLista: true,
    sitio: COBRO,
    estado: { listas: true, evento: COBRO },
    preguntasDeEstado: 0,
    preguntasPorPersonas: 0,
    ...cambios,
  };
  const deps: DepsDeComision = {
    comision: () => x.sitio && { ...CONFIG, ...x.sitio },
    billetera: async () => "google",
    mirarRed: async () => x.red,
    saldo: async () => x.saldo,
    portero: async () => "atiende",
    pagar: async (pedido) => {
      x.hecho.push(`pagar ${pedido.sale}`);
      pedido.alMandar("1001", "b".repeat(64));
      x.red = { tipo: "pagada", suma: pedido.sale };
      return { tipo: "listo", hash: "a".repeat(64) };
    },
    confirmar: async () => null,
    puedeVolverALista: async () => true,
    cargar: () => undefined,
    candado: (_nombre, f) => f(),
    evento: () => x.sitio,
  };
  m.deps.comision = deps;
  m.deps.sesion = async () => "token-de-prueba";
  m.deps.activar = async (pedido) => {
    x.hecho.push("activar");
    x.activaciones.push(pedido);
    const dada = x.respuestas.shift();
    if (dada) return dada;
    const datos = JSON.parse(pedido.texto) as { evento: string; organizadora: string };
    return { ok: true, archivo: { texto: pedido.texto, firma: FIRMA }, evento: datos.evento, organizadora: datos.organizadora };
  };
  m.deps.salaLista = async () => x.salaLista;
  m.deps.personasParaCobrar = async () => {
    x.preguntasPorPersonas++;
    return true;
  };
  m.deps.estadoParaCobrar = async () => {
    x.preguntasDeEstado++;
    if (x.estado === "falla") throw new Error("sin red");
    return x.estado;
  };
  return x;
}

const borradorDe = (cambios: Record<string, unknown>): string => JSON.stringify(campanaDeArchivo({ anotadas: 0, ...cambios }));
const botonesDe = (p: Panel): string[] => botones(p).map((b) => (b.textContent ?? "").trim());

async function eligiendo(m: Mundo, p: Panel, contenido: string): Promise<void> {
  await elegirArchivo(m, p, contenido);
  await suelta(8);
}

beforeEach(() => {
  document.body.innerHTML = "";
  Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
});
afterEach(() => {
  cerrarTodos();
  vi.restoreAllMocks();
});

describe("un borrador con premio en mano y su tamaño", () => {
  it("se toma, se cobra el evento, se activa y abre la inscripción", async () => {
    const m = mundo();
    const c = conCobro(m);
    const p = nuevoPanel(m);
    await eligiendo(m, p, borradorDe({ ...EN_MANO, aforo: 150 }));
    expect(vistaDe(p)).toBe("previa");
    expect(c.preguntasDeEstado).toBe(1);
    expect(c.preguntasPorPersonas).toBe(0);
    expect(texto(p, "#cpo-h")).toBe("Pagá 7,00 a Tinkazo");
    expect(texto(p, "#cpo-linea")).toBe(SERVICIO_150);
    expect(principales(p).map((b) => b.textContent)).toEqual(["Pagar 7,00"]);
    boton(p, "Pagar 7,00").click();
    await vi.waitFor(() => expect(c.hecho).toEqual([`pagar ${d(7)}`, "activar"]));
    const mandado = JSON.parse(c.activaciones[0]?.texto ?? "{}") as Record<string, unknown>;
    expect(mandado).toMatchObject({ identidad: "persona", aforo: 150, premios: ["0", "0", "0"], organizadora: ORIGEN });
    await vi.waitFor(() => expect(vistaDe(p)).toBe("abierta"));
    expect(m.creadas).toHaveLength(1);
    expect(texto(p, "#cpo-n-etiqueta")).toBe("de 150 personas en la lista");
  });

  it("con la cuenta en cero pide cargar el servicio del evento", async () => {
    const m = mundo();
    conCobro(m, { saldo: 0n });
    const p = nuevoPanel(m);
    await eligiendo(m, p, borradorDe({ ...EN_MANO, aforo: 150 }));
    expect(texto(p, "#cpo-h")).toBe("Cargá 7,00 dólares digitales");
    expect(texto(p, "#cpo-linea")).toBe(SERVICIO_150);
    expect(principales(p).map((b) => b.textContent)).toEqual(["Cargar dólares digitales"]);
  });

  it("sin sesión, el título la nombra y la línea dice cuánto poner", async () => {
    const m = mundo();
    conCobro(m);
    m.cuenta = null;
    const p = nuevoPanel(m);
    await eligiendo(m, p, borradorDe({ ...EN_MANO, aforo: 150 }));
    expect(texto(p, "#cpo-h")).toBe("La campaña de Alcancía Andina está lista");
    expect(texto(p, "#cpo-linea")).toBe("Entrá con Google y poné 7,00 dólares digitales. Es el servicio de tu evento.");
  });

  it("con más personas de las que se venden dice que se revise el campo aforo y no llega a mirar el cobro", async () => {
    const m = mundo();
    const c = conCobro(m);
    const p = nuevoPanel(m);
    await eligiendo(m, p, borradorDe({ ...EN_MANO, aforo: 300 }));
    expect(vistaDe(p)).toBe("elegir");
    expect(texto(p, "#cpo-aviso")).toBe("Revisá el campo aforo.");
    expect(c.preguntasDeEstado).toBe(0);
    expect(c.hecho).toEqual([]);
  });

  it.each([["en mano", EN_MANO], ["en dólares", CON_DOLARES]])("uno armado antes del precio fijo, %s y sin tamaño, se toma con el de hoy y no hay que armarlo otra vez", async (_como, cambios) => {
    const m = mundo();
    const c = conCobro(m, { saldo: d(200) });
    const p = nuevoPanel(m);
    await eligiendo(m, p, borradorDe(cambios));
    expect(texto(p, "#cpo-h")).toBe("Pagá 7,00 a Tinkazo");
    boton(p, "Pagar 7,00").click();
    await vi.waitFor(() => expect(c.hecho).toEqual([`pagar ${d(7)}`, "activar"]));
    expect(JSON.parse(c.activaciones[0]?.texto ?? "{}")).toMatchObject({ aforo: 250 });
  });
});

describe("sin un sí de la sala que diga lo mismo, no se ofrece pagar", () => {
  const casos: [string, Partial<Cobro>][] = [
    ["la sala no cobra el evento", { estado: { listas: true, evento: null } }],
    ["la sala cobra otro precio", { estado: { listas: true, evento: { ...COBRO, precio: d(8) } } }],
    ["la sala admite menos personas", { estado: { listas: true, evento: { ...COBRO, personas: 100 } } }],
    ["la sala no tiene las personas listas", { estado: { listas: false, evento: COBRO } }],
    ["la sala no contesta", { estado: null }],
    ["la pregunta falla", { estado: "falla" }],
    ["la sala no puede activar", { salaLista: false }],
  ];
  for (const [nombre, cambios] of casos) {
    it(nombre, async () => {
      const m = mundo();
      const c = conCobro(m, cambios);
      const p = nuevoPanel(m);
      await eligiendo(m, p, borradorDe({ ...EN_MANO, aforo: 150 }));
      expect(texto(p, "#cpo-h")).toBe("Todavía no se puede activar");
      expect(texto(p, "#cpo-linea")).toBe("Probá de nuevo en unos minutos. Si ya pagaste, tu pago sigue valiendo.");
      expect(principales(p).map((b) => b.textContent)).toEqual(["Probar de nuevo"]);
      expect(botonesDe(p).join("|")).not.toMatch(/Pagar|Cargar/u);
      expect(c.hecho).toEqual([]);
      expect(m.creadas).toEqual([]);
    });
  }

  it("con el premio en mano se pregunta por un evento sin premios en dólares", async () => {
    const m = mundo();
    conCobro(m);
    const preguntados: number[] = [];
    m.deps.salaLista = async (premios) => (preguntados.push(premios), true);
    const p = nuevoPanel(m);
    await eligiendo(m, p, borradorDe({ ...EN_MANO, aforo: 150 }));
    expect(preguntados).toEqual([0]);
  });

  it("Probar de nuevo, con la sala ya de acuerdo, sigue al cobro", async () => {
    const m = mundo();
    const c = conCobro(m, { estado: { listas: true, evento: null } });
    const p = nuevoPanel(m);
    await eligiendo(m, p, borradorDe({ ...EN_MANO, aforo: 150 }));
    c.estado = { listas: true, evento: COBRO };
    boton(p, "Probar de nuevo").click();
    await suelta(8);
    expect(texto(p, "#cpo-h")).toBe("Pagá 7,00 a Tinkazo");
  });

  it("sin la pregunta con el evento, un borrador que paga el evento no llega a pagarse", async () => {
    const m = mundo();
    const c = conCobro(m);
    delete m.deps.estadoParaCobrar;
    const p = nuevoPanel(m);
    await eligiendo(m, p, borradorDe({ ...EN_MANO, aforo: 150 }));
    expect(texto(p, "#cpo-h")).toBe("Todavía no se puede activar");
    expect(c.hecho).toEqual([]);
  });
});

describe("si la activación falla después del pago", () => {
  it("no se vuelve a ofrecer pagar, y Probar de nuevo activa con el mismo pago", async () => {
    const m = mundo();
    const c = conCobro(m);
    c.respuestas.push({ ok: false, motivo: "acceso" });
    const p = nuevoPanel(m);
    await eligiendo(m, p, borradorDe({ ...EN_MANO, aforo: 150 }));
    boton(p, "Pagar 7,00").click();
    await vi.waitFor(() => expect(texto(p, "#cpo-h")).toBe("No pudimos activarla"));
    expect(texto(p, "#cpo-linea")).toBe("Tu pago está a salvo. Probá de nuevo.");
    expect(botonesDe(p).join("|")).not.toMatch(/Pagar|Cargar/u);
    boton(p, "Probar de nuevo").click();
    await vi.waitFor(() => expect(vistaDe(p)).toBe("abierta"));
    expect(c.hecho).toEqual([`pagar ${d(7)}`, "activar", "activar"]);
  });

  it("si la sala no ve todo el pago, pide la diferencia y no el evento entero", async () => {
    const m = mundo();
    // Llegaron 6,50 de 12: faltan 5,00 por llegar, que salen 5,50.
    const c = conCobro(m, { red: { tipo: "no-pagada", suma: d(6.5) }, saldo: d(20), sitio: DE_DOCE, estado: { listas: true, evento: DE_DOCE } });
    const p = nuevoPanel(m);
    await eligiendo(m, p, borradorDe({ ...EN_MANO, aforo: 300 }));
    expect(texto(p, "#cpo-h")).toBe("Pagá 5,50 a Tinkazo");
    boton(p, "Pagar 5,50").click();
    await vi.waitFor(() => expect(c.hecho).toEqual([`pagar ${d(5.5)}`, "activar"]));
  });

  it("si la sala firmó y crearla falla, queda Abrir la inscripción y no se cobra de nuevo", async () => {
    const m = mundo();
    const c = conCobro(m);
    m.respuestasAlCrear.push("red");
    const p = nuevoPanel(m);
    await eligiendo(m, p, borradorDe({ ...EN_MANO, aforo: 150 }));
    boton(p, "Pagar 7,00").click();
    await vi.waitFor(() => expect(c.hecho).toEqual([`pagar ${d(7)}`, "activar"]));
    await vi.waitFor(() => expect(principales(p).map((b) => b.textContent)).toEqual(["Abrir la inscripción"]));
    expect(botonesDe(p).join("|")).not.toMatch(/Pagar|Cargar/u);
    boton(p, "Abrir la inscripción").click();
    await vi.waitFor(() => expect(vistaDe(p)).toBe("abierta"));
    expect(c.hecho).toEqual([`pagar ${d(7)}`, "activar"]);
    expect(texto(p, "#cpo-n-etiqueta")).toBe("de 150 personas en la lista");
  });
});

describe("lo demás con el cobro prendido", () => {
  it("un archivo firmado con premio en mano y tamaño abre sin pasar por el cobro", async () => {
    const m = mundo();
    const c = conCobro(m);
    const p = nuevoPanel(m);
    await eligiendo(m, p, archivoDe({ ...EN_MANO, aforo: 150 }));
    expect(principales(p).map((b) => b.textContent)).toEqual(["Abrir la inscripción"]);
    expect(botonesDe(p).join("|")).not.toMatch(/Pagar|Cargar/u);
    expect(c.preguntasDeEstado).toBe(0);
    boton(p, "Abrir la inscripción").click();
    await vi.waitFor(() => expect(vistaDe(p)).toBe("abierta"));
    expect(c.hecho).toEqual([]);
    expect(texto(p, "#cpo-n-etiqueta")).toBe("de 150 personas en la lista");
  });

  it("un borrador de dólares paga lo mismo que uno con premio en mano", async () => {
    const m = mundo();
    conCobro(m, { saldo: d(200) });
    const p = nuevoPanel(m);
    await eligiendo(m, p, borradorDe({ ...CON_DOLARES, aforo: 250 }));
    expect(texto(p, "#cpo-h")).toBe("Pagá 7,00 a Tinkazo");
  });
});

describe("cambiar los premios con un resto sin salida (issue 386)", () => {
  it("el botón de 8 premios lleva al armador sin soltar el borrador", async () => {
    const m = mundo();
    const c = conCobro(m, { sitio: DE_DOCE, estado: { listas: true, evento: DE_DOCE }, saldo: d(200), red: { tipo: "no-pagada", suma: d(8) } });
    const idas: string[] = [];
    m.deps.ir = (direccion) => void idas.push(direccion);
    const crudo = borradorDe({ identidad: "persona", premios: Array.from({ length: 8 }, () => "50000000"), aforo: 300 });
    const p = nuevoPanel(m);
    m.almacen.setItem(CLAVE_DEL_BORRADOR, crudo);
    await eligiendo(m, p, crudo);
    expect(texto(p, "#cpo-h")).toBe("No se puede pagar lo que falta");
    expect(principales(p).map((b) => b.textContent)).toEqual(["Cambiar los premios"]);
    boton(p, "Cambiar los premios").click();
    await suelta(8);
    expect(idas).toEqual(["/crear-campana.html"]);
    expect(c.hecho).toEqual([]);
    expect(m.almacen.getItem(CLAVE_DEL_BORRADOR)).toBe(crudo);
    expect(m.creadas).toEqual([]);
  });

  it("el botón del resto de menos de 1 dólar lleva al armador sin soltar el borrador", async () => {
    const m = mundo();
    const c = conCobro(m, { sitio: DE_DOCE, estado: { listas: true, evento: DE_DOCE }, saldo: d(200), red: { tipo: "no-pagada", suma: d(10.8) } });
    const idas: string[] = [];
    m.deps.ir = (direccion) => void idas.push(direccion);
    const crudo = borradorDe({ ...EN_MANO, aforo: 300 });
    const p = nuevoPanel(m);
    m.almacen.setItem(CLAVE_DEL_BORRADOR, crudo);
    await eligiendo(m, p, crudo);
    expect(texto(p, "#cpo-h")).toBe("No se puede pagar lo que falta");
    expect(principales(p).map((b) => b.textContent)).toEqual(["Cambiar los premios"]);
    boton(p, "Cambiar los premios").click();
    await suelta(8);
    expect(idas).toEqual(["/crear-campana.html"]);
    expect(c.hecho).toEqual([]);
    expect(m.almacen.getItem(CLAVE_DEL_BORRADOR)).toBe(crudo);
    expect(m.creadas).toEqual([]);
  });
});

describe("un borrador armado antes del precio fijo, sin tamaño", () => {
  const aforos = (c: Cobro): unknown[] => c.activaciones.map((a) => (JSON.parse(a.texto) as Record<string, unknown>).aforo);
  /** El evento de los tres premios de 40, pagado: lo que llegaba con el precio de antes o lo que llega con el de ahora. */
  const pagado = (dolares: number): Partial<Cobro> => ({ red: { tipo: "pagada", suma: d(dolares) }, saldo: d(500) });

  it("pagado con el precio de antes se activa como se pagó, sin un tope que no tenía", async () => {
    const m = mundo();
    const c = conCobro(m, pagado(1.9));
    const p = nuevoPanel(m);
    await eligiendo(m, p, borradorDe(CON_DOLARES));
    await vi.waitFor(() => expect(vistaDe(p)).toBe("abierta"));
    expect(aforos(c)).toEqual([undefined]);
    expect(texto(p, "#cpo-n-etiqueta")).not.toContain("250");
  });

  it("pagado con el precio de ahora lleva el tamaño que se vende", async () => {
    const m = mundo();
    const c = conCobro(m, pagado(6.5));
    const p = nuevoPanel(m);
    await eligiendo(m, p, borradorDe(CON_DOLARES));
    await vi.waitFor(() => expect(vistaDe(p)).toBe("abierta"));
    expect(aforos(c)).toEqual([250]);
  });

  it("si la sala no lo toma sin tamaño, va con el que se vende y abre igual", async () => {
    const m = mundo();
    const c = conCobro(m, { ...pagado(1.9), respuestas: [{ ok: false, motivo: "forma", campo: "aforo" }] });
    const p = nuevoPanel(m);
    await eligiendo(m, p, borradorDe(CON_DOLARES));
    await vi.waitFor(() => expect(vistaDe(p)).toBe("abierta"));
    expect(aforos(c)).toEqual([undefined, 250]);
  });

  it("con el tamaño de ahora puesto por el armador, o guardado antes de recargar, se activa igual sin ese tope", async () => {
    const m = mundo();
    const c = conCobro(m, pagado(1.9));
    const p = nuevoPanel(m);
    await eligiendo(m, p, borradorDe({ ...CON_DOLARES, aforo: 250 }));
    await vi.waitFor(() => expect(vistaDe(p)).toBe("abierta"));
    expect(aforos(c)).toEqual([undefined]);
  });

  it("el premio en mano pagado para 150 también, si el armador de ahora le cambió el tamaño", async () => {
    const m = mundo();
    const c = conCobro(m, pagado(2.5));
    const p = nuevoPanel(m);
    await eligiendo(m, p, borradorDe({ ...EN_MANO, aforo: 250 }));
    await vi.waitFor(() => expect(vistaDe(p)).toBe("abierta"));
    expect(aforos(c)).toEqual([undefined]);
  });

  it("uno que ya decía su tamaño queda como estaba, aunque se haya pagado con el precio de antes", async () => {
    const m = mundo();
    const c = conCobro(m, pagado(1.9));
    const p = nuevoPanel(m);
    await eligiendo(m, p, borradorDe({ ...CON_DOLARES, aforo: 200 }));
    await vi.waitFor(() => expect(vistaDe(p)).toBe("abierta"));
    expect(aforos(c)).toEqual([200]);
  });
});
