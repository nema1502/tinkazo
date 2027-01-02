// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * El panel de quien organiza con una campaña de personas y premios en dólares: la gente se anotó con Google sin recibir ninguna
 * cuenta, y quien organiza le manda su premio a cada persona que gana. Antes de cobrar comprueba que la campaña se va a poder
 * activar y pide cargar también el envío de cada premio. Después del sorteo dice a quién mandarle cuánto, con el nombre y el
 * monto siempre a la vista y el código tapado (se mira de a uno), y cada fila con su código lleva un botón para mandarlo. Mandar entra de mentira: acá no se abre
 * ninguna ventana ni se mueve plata. Con premio en mano y en cuentas todo queda como estaba.
 */

const h = vi.hoisted(() => ({ red: null as "testnet" | "mainnet" | null }));
// El modo de la pestaña, que cada prueba pone a mano: la línea del premio en la cuenta solo existe en el modo oficial.
vi.mock("../stellar/config", async (original) => {
  const real = await original<typeof import("../stellar/config")>();
  return { ...real, network: new Proxy(real.network, { get: (t, k) => (k === "name" && h.red ? h.red : Reflect.get(t, k)) }) };
});
vi.mock("./qr", () => ({ pintarQr: async () => true, precargarQr: async () => undefined }));

import { CLAVE_DEL_BORRADOR } from "../campana/borrador";
import { conAforo } from "../campana/cobro-evento";
import { CENTAVO } from "../campana/comision";
import type { LecturaDeComision } from "../campana/comision-red";
import { cuentaDePrueba, lineaDePrueba } from "../campana/cuentas-de-prueba";
import { type Campana, leerCampana } from "../campana/modelo";
import { type FilaDeGanadora, type PasoDelPuente, ponerPaso, registrarAcciones, reiniciarElPuente } from "../campana/puente";
import { type ResultadoDeActivar, guardarOrg } from "../sala/campana-org";
import type { ConfigDeComision } from "../stellar/comision-config";
import type { SaldoDeDolares } from "../stellar/saldo-dolares";
import type { DepsDeComision } from "./campana-comision";
import { premioChicoSinPagar } from "./campana-premio-chico";
import {
  $,
  SALA,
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
const CONFIG: ConfigDeComision = { precio: d(2.4), personas: 300, cuenta: cuentaDePrueba(2), costo: d(0.5), cobros: cuentaDePrueba(1) };
const FIRMA = "F".repeat(86);
const L1 = lineaDePrueba(1);
const L2 = lineaDePrueba(2);
const L3 = lineaDePrueba(3);

const TRES_DE_40 = ["400000000", "400000000", "400000000"];
/** Una campaña de personas con tres premios de 40 dólares digitales. */
const CON_DOLARES = { identidad: "persona", premios: TRES_DE_40 };
/** Una campaña de personas con el premio escrito, que se entrega en mano. */
const EN_MANO = { identidad: "persona", premios: ["0", "0", "0"], premio_en_mano: { es: "Auriculares", en: "Headphones" } };
/** Una campaña de cuentas con los mismos tres premios. */
const DE_CUENTAS = { premios: TRES_DE_40 };

const SIN_CODIGOS = "Esperá a ver los códigos antes de mandar un premio.";
const CON_CODIGOS = "Mirá el código en el celular de quien ganó y mandale su premio.";
const AL_DEJAR = "Si la dejás ahora, ya no ves a quién le falta su premio.";
const AL_DEJAR_CON_AVISOS = "Si la dejás ahora, los celulares que todavía no recibieron su aviso se quedan sin verlo.";

beforeEach(() => {
  document.body.innerHTML = "";
  Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
  reiniciarElPuente();
});
afterEach(() => {
  h.red = null;
  cerrarTodos();
  reiniciarElPuente();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

/* ------------------------------------------------------------ lo que arma cada prueba */

/** La campaña tal como la lee el sitio de lo que guarda la sala, con su tamaño si lo dice. */
function campanaLeida(cambios: Record<string, unknown>): Campana {
  const datos = JSON.parse(JSON.stringify(campanaDeArchivo(cambios))) as unknown;
  const r = leerCampana(datos);
  if (!r.ok) throw new Error(`la campaña de la prueba no se lee: ${r.campo}`);
  return conAforo(r.campana, datos);
}

/** El panel retomado con el sorteo ya hecho, con la sala que guarda esa campaña. */
async function enSorteada(m: Mundo, cambios: Record<string, unknown> = CON_DOLARES, cuenta?: string): Promise<Panel> {
  m.deps.campanaDeSala = async () => campanaLeida(cambios);
  guardarOrg(m.almacen, { sala: SALA, fase: "sorteada", ...(cuenta === undefined ? {} : { cuenta }) });
  m.sala.fase = "sorteada";
  const p = nuevoPanel(m);
  await vi.waitFor(() => expect(vistaDe(p)).toBe("sorteada"));
  await suelta(3);
  return p;
}

type Abierta = "abierta" | "ocupada" | "sin-lectura" | "sin-cuenta";

interface Mandar {
  /** Lo que contesta si esta sesión puede mandar. */
  puede: boolean;
  preguntas: number;
  abiertas: { llega: bigint; para: string; quedan?: { total: bigint; cuantos: number } }[];
  /** De qué evento y de qué puesto dijo que era cada uno. */
  cuales: ({ evento: string; puesto: number } | undefined)[];
  /** Lo que contesta abrir la próxima vez, en orden. Sin nada, se abre. */
  respuestas: (Abierta | "falla")[];
  /** Si no es null, abrir espera a que la prueba lo suelte. */
  espera: Promise<void> | null;
}

/** Mandar de mentira: anota lo que se le pide y contesta lo que la prueba diga. */
function conMandar(m: Mundo, puede = true): Mandar {
  const x: Mandar = { puede, preguntas: 0, abiertas: [], cuales: [], respuestas: [], espera: null };
  m.deps.mandarPremio = {
    puede: async () => {
      x.preguntas++;
      return x.puede;
    },
    abrir: async ({ premio, ...lo }) => {
      x.abiertas.push(lo);
      x.cuales.push(premio);
      if (x.espera) await x.espera;
      const r = x.respuestas.shift() ?? "abierta";
      if (r === "falla") throw new Error("la ventana no bajó");
      return r;
    },
  };
  return x;
}

const fila = (cuenta: string, nombre: string, cambios: Partial<FilaDeGanadora> = {}): FilaDeGanadora => ({
  cuenta,
  nombre,
  avisada: false,
  alta: "esperando",
  ...cambios,
});

/** El resultado de una lista de personas, como lo arma la herramienta: con la marca que sale de la forma de las ganadoras. */
const resultado = (filas: FilaDeGanadora[], sinCodigos = false): PasoDelPuente => ({
  paso: "resultado",
  otraBilletera: false,
  enMano: true,
  filas,
  ...(sinCodigos ? { sinCodigos: true as const } : {}),
});

const TRES_CON_CODIGO = (): FilaDeGanadora[] => [
  fila(L1, "Ana P.", { codigo: "0421" }),
  fila(L2, "Ganadora 2", { codigo: "7310" }),
  fila(L3, "Beto R.", { codigo: "0042" }),
];

const filasDelResultado = (p: Panel): HTMLLIElement[] => [...p.raiz.querySelectorAll<HTMLLIElement>("#cpo-ganadoras > li")];
/** Lo que dice cada pedazo de una fila, en el orden en que se ve. */
const partes = (li: HTMLLIElement): string[] => [...li.children].map((x) => (x.textContent ?? "").trim());
const botonesDe = (p: Panel): string[] => botones(p).map((b) => (b.textContent ?? "").trim());
const deMandar = (p: Panel): string[] => botonesDe(p).filter((b) => /^(?:Mandar|Send) /u.test(b));
/** El botón de una fila, por lo que dice. */
function botonDeLaFila(p: Panel, n: number, rotulo: string): HTMLButtonElement {
  const b = [...(filasDelResultado(p)[n]?.querySelectorAll<HTMLButtonElement>("button") ?? [])].find((x) => (x.textContent ?? "").trim() === rotulo);
  if (!b) throw new Error(`la fila ${n} no tiene "${rotulo}"`);
  return b;
}
/** Si algo se ve de verdad: ni él ni nada que lo contenga está escondido. */
function seVe(el: Element | null): boolean {
  for (let x: Element | null = el; x !== null; x = x.parentElement) {
    if (x instanceof HTMLElement && x.hidden) return false;
  }
  return el !== null;
}

/* ------------------------------------------------------------ el resultado */

describe("el resultado de una campaña de personas con premios en dólares", () => {
  it("sin los códigos todavía, la línea dice que se espere y cada fila dice su monto, sin botón de mandar", async () => {
    const m = mundo();
    const mandar = conMandar(m);
    const p = await enSorteada(m);
    ponerPaso(resultado([fila(L1, "Ana P."), fila(L2, "Ganadora 2"), fila(L3, "Beto R.")]));
    await suelta(3);
    expect(texto(p, "#cpo-h")).toBe("El sorteo ya se hizo.");
    expect(texto(p, "#cpo-linea")).toBe(SIN_CODIGOS);
    const filas = filasDelResultado(p);
    expect(filas).toHaveLength(3);
    expect(partes(filas[0] as HTMLLIElement)).toEqual(["Ana P.", "40,00 dólares digitales"]);
    expect(partes(filas[1] as HTMLLIElement)).toEqual(["Ganadora 2", "Avisar a Ganadora 2", "40,00 dólares digitales"]);
    expect(deMandar(p)).toEqual([]);
    expect(principales(p).map((b) => b.textContent)).toEqual(["Avisar a Ana P."]);
    expect(mandar.abiertas).toEqual([]);
    expect(p.raiz.textContent).not.toContain("p1:");
  });

  it("con todos los códigos, la línea dice que se mire el código, y cada fila lleva su código tapado, su monto y Mandar", async () => {
    const m = mundo();
    conMandar(m);
    const p = await enSorteada(m);
    ponerPaso(resultado(TRES_CON_CODIGO()));
    await suelta(3);
    expect(texto(p, "#cpo-linea")).toBe(CON_CODIGOS);
    const filas = filasDelResultado(p);
    expect(partes(filas[0] as HTMLLIElement)).toEqual(["Ana P.", "Ver código", "40,00 dólares digitales", "Mandar 40,00"]);
    expect(partes(filas[1] as HTMLLIElement)).toEqual(["Ganadora 2", "Avisar a Ganadora 2", "Ver código", "40,00 dólares digitales", "Mandar 40,00"]);
    expect(partes(filas[2] as HTMLLIElement)).toEqual(["Beto R.", "Avisar a Beto R.", "Ver código", "40,00 dólares digitales", "Mandar 40,00"]);
    // Mandar es un botón de apoyo: la acción principal sigue siendo una sola, avisarle a quien todavía no sabe.
    expect(principales(p).map((b) => b.textContent)).toEqual(["Avisar a Ana P."]);
    expect(botonDeLaFila(p, 0, "Mandar 40,00").className).toBe("ghost");
    expect(botonDeLaFila(p, 0, "Mandar 40,00").type).toBe("button");
  });

  it("el monto de la fila es un texto con la misma clase que el código abierto, sin estilo nuevo", async () => {
    const m = mundo();
    conMandar(m);
    const p = await enSorteada(m);
    ponerPaso(resultado(TRES_CON_CODIGO()));
    await suelta(3);
    botonDeLaFila(p, 0, "Ver código").click();
    const marcas = [...(filasDelResultado(p)[0]?.querySelectorAll("span.cpo-marca") ?? [])].map((x) => x.textContent);
    expect(marcas).toEqual(["Código 0421", "40,00 dólares digitales"]);
  });

  it("con un código que falta, la línea sigue pidiendo esperar y Mandar sale solo en la fila que ya tiene el suyo", async () => {
    const m = mundo();
    conMandar(m);
    const p = await enSorteada(m);
    ponerPaso(resultado([fila(L1, "Ana P.", { codigo: "0421" }), fila(L2, "Ganadora 2"), fila(L3, "Beto R.")]));
    await suelta(3);
    expect(texto(p, "#cpo-linea")).toBe(SIN_CODIGOS);
    const filas = filasDelResultado(p);
    expect(partes(filas[0] as HTMLLIElement)).toEqual(["Ana P.", "Ver código", "40,00 dólares digitales", "Mandar 40,00"]);
    expect(partes(filas[1] as HTMLLIElement)).toEqual(["Ganadora 2", "Avisar a Ganadora 2", "40,00 dólares digitales"]);
    expect(deMandar(p)).toEqual(["Mandar 40,00"]);
  });

  it("si esta sesión no puede mandar no hay botón, y la línea, el código y el monto siguen a la vista", async () => {
    const m = mundo();
    const mandar = conMandar(m, false);
    const p = await enSorteada(m);
    ponerPaso(resultado(TRES_CON_CODIGO()));
    await suelta(3);
    expect(mandar.preguntas).toBeGreaterThan(0);
    expect(texto(p, "#cpo-linea")).toBe(CON_CODIGOS);
    expect(deMandar(p)).toEqual([]);
    expect(partes(filasDelResultado(p)[0] as HTMLLIElement)).toEqual(["Ana P.", "Ver código", "40,00 dólares digitales"]);
  });

  it("sin la forma de mandar conectada tampoco hay botón: el panel no ofrece lo que no puede hacer", async () => {
    const m = mundo();
    const p = await enSorteada(m);
    ponerPaso(resultado(TRES_CON_CODIGO()));
    await suelta(3);
    expect(deMandar(p)).toEqual([]);
    expect(partes(filasDelResultado(p)[2] as HTMLLIElement)).toEqual(["Beto R.", "Avisar a Beto R.", "Ver código", "40,00 dólares digitales"]);
  });

  it("Mandar abre con el premio de ese puesto, y el nombre y el lugar de esa fila", async () => {
    const m = mundo();
    const mandar = conMandar(m);
    const p = await enSorteada(m, { identidad: "persona", premios: ["400000000", "250000000", "105000000"] });
    ponerPaso(resultado(TRES_CON_CODIGO()));
    await suelta(3);
    expect(deMandar(p)).toEqual(["Mandar 40,00", "Mandar 25,00", "Mandar 10,50"]);
    expect(partes(filasDelResultado(p)[2] as HTMLLIElement)).toContain("10,50 dólares digitales");
    botonDeLaFila(p, 1, "Mandar 25,00").click();
    await suelta(3);
    expect(mandar.abiertas).toEqual([{ llega: 250_000_000n, para: "Ganadora 2, lugar 2" }]);
    botonDeLaFila(p, 2, "Mandar 10,50").click();
    await suelta(3);
    expect(mandar.abiertas[1]).toEqual({ llega: 105_000_000n, para: "Beto R., lugar 3" });
    // Va de qué evento y de qué puesto es, para que el servicio sepa que ese premio ya salió.
    const { evento } = campanaDeArchivo();
    expect(mandar.cuales).toEqual([1, 2].map((puesto) => ({ evento, puesto })));
    expect(texto(p, "#cpo-aviso")).toBe("");
  });

  // El costo del retiro queda como estaba y cambia solo el de mandar un premio: también es un cambio. Y va sin la comisión configurada.
  // Si se pagó con el precio de antes lo dice el pago, no el texto: la ventana lo sabe y cobra el costo de mandar que se le dijo ese día.
  // Sin poder ver el pago también, así una falla de la red no cobra de más.
  const LO_DE_ANTES: LecturaDeComision = { tipo: "no-pagada", suma: d(1.6) };
  const LO_DE_AHORA: LecturaDeComision = { tipo: "pagada", suma: d(6.49) };
  it.each<[string, Record<string, unknown>, LecturaDeComision, boolean]>([
    ["0.30", {}, LO_DE_ANTES, true],
    ["0.50", {}, LO_DE_ANTES, true],
    ["0.50", { aforo: 250 }, LO_DE_ANTES, true],
    ["0.50", { aforo: 250 }, LO_DE_AHORA, false],
    ["0.50", {}, LO_DE_AHORA, false],
    ["0.50", { aforo: 250 }, { tipo: "sin-consulta" }, true],
  ])("mientras cambia lo que cuesta mandar un premio, la ventana recibe cuánto suman los que quedan y si es de antes (retiro en %s, %o, %o)", async (retiro, tamano, red, deAntes) => {
    vi.stubEnv("VITE_RETIRO_COSTO", retiro);
    vi.stubEnv("VITE_RETIRO_CUENTA", cuentaDePrueba(1));
    vi.stubEnv("VITE_PREMIO_COSTO", "1.20");
    vi.stubEnv("VITE_RETIRO_COSTO_ANTES", "0.50");
    const m = mundo();
    const c = conCobro(m, { red });
    if (m.deps.comision) m.deps.comision.comision = () => ({ ...CONFIG, precio: d(6.99) });
    const mandar = conMandar(m);
    const p = await enSorteada(m, { identidad: "persona", premios: ["400000000", "250000000", "105000000"], ...tamano });
    ponerPaso(resultado(TRES_CON_CODIGO()));
    await suelta(3);
    botonDeLaFila(p, 1, "Mandar 25,00").click();
    await suelta(3);
    expect(mandar.abiertas).toEqual([{ llega: 250_000_000n, para: "Ganadora 2, lugar 2", quedan: { total: 755_000_000n, cuantos: 3, ...(deAntes ? { deAntes: true } : {}) } }]);
    expect(c.hecho).toEqual([]);
  });

  it("con qué precio se pagó se busca al entrar al resultado: al tocar Mandar la ventana no espera la red", async () => {
    vi.stubEnv("VITE_RETIRO_COSTO", "0.50");
    vi.stubEnv("VITE_RETIRO_CUENTA", cuentaDePrueba(1));
    vi.stubEnv("VITE_PREMIO_COSTO", "1.20");
    vi.stubEnv("VITE_RETIRO_COSTO_ANTES", "0.50");
    const m = mundo();
    conCobro(m, { red: LO_DE_AHORA });
    if (!m.deps.comision) throw new Error("falta el cobro");
    m.deps.comision.comision = () => ({ ...CONFIG, precio: d(6.99) });
    const mirarRed = vi.fn(async (): Promise<LecturaDeComision> => LO_DE_AHORA);
    m.deps.comision.mirarRed = mirarRed;
    const mandar = conMandar(m);
    const p = await enSorteada(m);
    ponerPaso(resultado(TRES_CON_CODIGO()));
    await suelta(3);
    expect(mirarRed).toHaveBeenCalledTimes(1);
    // La red deja de contestar: la respuesta ya está.
    mirarRed.mockImplementation(() => new Promise<LecturaDeComision>(() => undefined));
    botonDeLaFila(p, 0, "Mandar 40,00").click();
    await suelta(3);
    expect(mandar.abiertas).toEqual([{ llega: 400_000_000n, para: "Ana P., lugar 1", quedan: { total: 1_200_000_000n, cuantos: 3 } }]);
    expect(mirarRed).toHaveBeenCalledTimes(1);
  });

  it("si la red todavía no dijo con qué precio se pagó, Mandar abre igual en el momento, con el costo que no cobra de más", async () => {
    vi.stubEnv("VITE_RETIRO_COSTO", "0.50");
    vi.stubEnv("VITE_RETIRO_CUENTA", cuentaDePrueba(1));
    vi.stubEnv("VITE_PREMIO_COSTO", "1.20");
    vi.stubEnv("VITE_RETIRO_COSTO_ANTES", "0.50");
    const m = mundo();
    conCobro(m, { red: LO_DE_AHORA });
    if (!m.deps.comision) throw new Error("falta el cobro");
    m.deps.comision.comision = () => ({ ...CONFIG, precio: d(6.99) });
    let contesta: (l: LecturaDeComision) => void = () => undefined;
    const mirarRed = vi.fn(() => new Promise<LecturaDeComision>((listo) => (contesta = listo)));
    m.deps.comision.mirarRed = mirarRed;
    const mandar = conMandar(m);
    const p = await enSorteada(m);
    ponerPaso(resultado(TRES_CON_CODIGO()));
    await suelta(3);
    botonDeLaFila(p, 0, "Mandar 40,00").click();
    await suelta(3);
    const quedan = { total: 1_200_000_000n, cuantos: 3 };
    expect(mandar.abiertas).toEqual([{ llega: 400_000_000n, para: "Ana P., lugar 1", quedan: { ...quedan, deAntes: true } }]);
    // Cuando contesta, el próximo ya lo sabe, sin preguntar otra vez.
    contesta(LO_DE_AHORA);
    await suelta(3);
    botonDeLaFila(p, 1, "Mandar 40,00").click();
    await suelta(3);
    expect(mandar.abiertas[1]?.quedan).toEqual(quedan);
    expect(mirarRed).toHaveBeenCalledTimes(1);
  });

  // La ventana tapa la lista: lo que dice de quién es el premio tiene que alcanzar para no confundir dos puestos.
  it("con dos ganadoras del mismo nombre, cada Mandar dice el lugar de su fila", async () => {
    const m = mundo();
    const mandar = conMandar(m);
    const p = await enSorteada(m, { identidad: "persona", premios: ["400000000", "250000000"] });
    ponerPaso(resultado([fila(L1, "Ana P.", { codigo: "0421" }), fila(L2, "Ana P.", { codigo: "9036" })]));
    await suelta(3);
    botonDeLaFila(p, 1, "Mandar 25,00").click();
    await suelta(3);
    botonDeLaFila(p, 0, "Mandar 40,00").click();
    await suelta(3);
    expect(mandar.abiertas).toEqual([
      { llega: 250_000_000n, para: "Ana P., lugar 2" },
      { llega: 400_000_000n, para: "Ana P., lugar 1" },
    ]);
  });

  // Con el mismo nombre y el mismo monto, lo que dice la ventana tiene que estar escrito también en la fila.
  it("con dos ganadoras del mismo nombre y el mismo monto, cada fila dice su lugar igual que la ventana, y las demás no", async () => {
    for (const idioma of ["es", "en"] as const) {
      const m = mundo();
      m.idioma = idioma;
      const mandar = conMandar(m);
      const p = await enSorteada(m);
      ponerPaso(resultado([fila(L1, "Ana P.", { codigo: "0421" }), fila(L2, "Beto R.", { codigo: "7310" }), fila(L3, "Ana P.", { codigo: "9036" })]));
      await suelta(3);
      const nombres = filasDelResultado(p).map((li) => li.querySelector(".cpo-nombre")?.textContent);
      expect(nombres).toEqual(idioma === "es" ? ["Ana P., lugar 1", "Beto R.", "Ana P., lugar 3"] : ["Ana P., place 1", "Beto R.", "Ana P., place 3"]);
      botonDeLaFila(p, 2, idioma === "es" ? "Mandar 40,00" : "Send 40.00").click();
      await suelta(3);
      expect(mandar.abiertas.map((a) => a.para)).toEqual([nombres[2]]);
      cerrarTodos();
      reiniciarElPuente();
    }
  });

  // La ventana queda abierta sin límite de tiempo y se proyecta igual que el panel: no puede llevar el código.
  it("Mandar no dice ningún código, y tapa el que estaba abierto antes de abrir la ventana", async () => {
    for (const idioma of ["es", "en"] as const) {
      const m = mundo();
      const mandar = conMandar(m);
      const p = await enSorteada(m, { identidad: "persona", premios: ["400000000", "250000000", "105000000"] });
      m.idioma = idioma;
      ponerPaso(resultado(TRES_CON_CODIGO()));
      await suelta(3);
      const queSeVe: string[] = [];
      const puente = m.deps.mandarPremio;
      const abrir = puente?.abrir;
      if (!puente || !abrir) throw new Error("falta Mandar");
      puente.abrir = async (premio) => {
        queSeVe.push(document.documentElement.outerHTML);
        return abrir(premio);
      };
      const verCodigo = idioma === "es" ? "Ver código" : "Show code";
      botonDeLaFila(p, 1, verCodigo).click();
      expect(filasDelResultado(p)[1]?.textContent).toContain("7310");
      const b = botonDeLaFila(p, 1, idioma === "es" ? "Mandar 25,00" : "Send 25.00");
      b.focus();
      b.click();
      await suelta(3);
      expect(mandar.abiertas).toEqual([{ llega: 250_000_000n, para: idioma === "es" ? "Ganadora 2, lugar 2" : "Ganadora 2, place 2" }]);
      expect(queSeVe).toHaveLength(1);
      for (const codigo of ["0421", "7310", "0042"]) expect(queSeVe[0], codigo).not.toContain(codigo);
      // La ventana devuelve el foco a lo que lo tenía al abrirse: tiene que ser el botón de ahora, y no uno que ya se fue.
      expect((document.activeElement as HTMLElement | null)?.textContent).toBe(idioma === "es" ? "Mandar 25,00" : "Send 25.00");
      cerrarTodos();
    }
  });

  it("con otro envío en camino no se abre nada y arriba lo dice", async () => {
    const m = mundo();
    const mandar = conMandar(m);
    mandar.respuestas.push("ocupada");
    const p = await enSorteada(m);
    ponerPaso(resultado(TRES_CON_CODIGO()));
    await suelta(3);
    botonDeLaFila(p, 0, "Mandar 40,00").click();
    await suelta(3);
    expect(texto(p, "#cpo-aviso")).toBe("Hay otro pago en camino. Probá en unos minutos.");
    // Las filas siguen como estaban: el nombre, el código tapado y el monto, y el botón para probar más tarde.
    expect(partes(filasDelResultado(p)[0] as HTMLLIElement)).toEqual(["Ana P.", "Ver código", "40,00 dólares digitales", "Mandar 40,00"]);
    // Cuando después se abre bien, el aviso de antes se va.
    botonDeLaFila(p, 0, "Mandar 40,00").click();
    await suelta(3);
    expect(mandar.abiertas).toHaveLength(2);
    expect(texto(p, "#cpo-aviso")).toBe("");
  });

  it("si no se pudo leer el saldo, o la ventana no bajó, dice que no hay conexión y que se pruebe de nuevo", async () => {
    const m = mundo();
    const mandar = conMandar(m);
    mandar.respuestas.push("sin-lectura", "falla");
    const p = await enSorteada(m);
    ponerPaso(resultado(TRES_CON_CODIGO()));
    await suelta(3);
    botonDeLaFila(p, 0, "Mandar 40,00").click();
    await suelta(3);
    expect(texto(p, "#cpo-aviso")).toBe("Sin conexión. Probá de nuevo.");
    botonDeLaFila(p, 2, "Mandar 40,00").click();
    await suelta(3);
    expect(texto(p, "#cpo-aviso")).toBe("Sin conexión. Probá de nuevo.");
    expect(mandar.abiertas).toHaveLength(2);
  });

  it("si la sesión ya no puede mandar no culpa a la conexión: pide entrar de nuevo con Google y, si ya no se puede, saca los botones", async () => {
    const m = mundo();
    const mandar = conMandar(m);
    mandar.respuestas.push("sin-cuenta");
    const p = await enSorteada(m);
    ponerPaso(resultado(TRES_CON_CODIGO()));
    await suelta(3);
    const antes = mandar.preguntas;
    // La sesión venció entre que se pintaron los botones y el toque.
    mandar.puede = false;
    botonDeLaFila(p, 0, "Mandar 40,00").click();
    await suelta(3);
    expect(texto(p, "#cpo-aviso")).toBe("Con esta sesión ya no se puede mandar el premio. Entrá de nuevo con Google.");
    expect(texto(p, "#cpo-aviso")).not.toContain("Sin conexión");
    // Se volvió a preguntar, y con un no los botones de mandar se van. El código y el monto siguen a la vista.
    expect(mandar.preguntas).toBeGreaterThan(antes);
    expect(deMandar(p)).toEqual([]);
    expect(partes(filasDelResultado(p)[0] as HTMLLIElement)).toEqual(["Ana P.", "Ver código", "40,00 dólares digitales"]);
    expect(mandar.abiertas).toHaveLength(1);
  });

  it("en inglés lo dice en inglés", async () => {
    const m = mundo();
    m.idioma = "en";
    const mandar = conMandar(m);
    mandar.respuestas.push("sin-cuenta");
    const p = await enSorteada(m);
    ponerPaso(resultado(TRES_CON_CODIGO()));
    await suelta(3);
    botonDeLaFila(p, 0, "Send 40.00").click();
    await suelta(3);
    expect(texto(p, "#cpo-aviso")).toBe("This session can't send the prize anymore. Sign in with Google again.");
  });

  it("un segundo toque mientras se abre no abre otra ventana, ni la de otra fila", async () => {
    const m = mundo();
    const mandar = conMandar(m);
    let soltar: () => void = () => undefined;
    mandar.espera = new Promise<void>((r) => {
      soltar = r;
    });
    const p = await enSorteada(m);
    ponerPaso(resultado(TRES_CON_CODIGO()));
    await suelta(3);
    botonDeLaFila(p, 0, "Mandar 40,00").click();
    botonDeLaFila(p, 0, "Mandar 40,00").click();
    botonDeLaFila(p, 1, "Mandar 40,00").click();
    await suelta(3);
    expect(mandar.abiertas).toEqual([{ llega: 400_000_000n, para: "Ana P., lugar 1" }]);
    soltar();
    mandar.espera = null;
    await suelta(3);
    // Ya abierta, la que sigue se puede mandar.
    botonDeLaFila(p, 1, "Mandar 40,00").click();
    await suelta(3);
    expect(mandar.abiertas).toHaveLength(2);
  });

  it("si los códigos no llegaron tras los pedidos, queda el enlace Ver los códigos y nadie puede mandar todavía", async () => {
    const m = mundo();
    conMandar(m);
    const p = await enSorteada(m);
    const pedir = vi.fn();
    registrarAcciones({ verCodigos: pedir });
    ponerPaso(resultado([fila(L1, "Ana P."), fila(L2, "Ganadora 2")], true));
    await suelta(3);
    expect(texto(p, "#cpo-linea")).toBe(SIN_CODIGOS);
    expect(deMandar(p)).toEqual([]);
    expect(partes(filasDelResultado(p)[0] as HTMLLIElement)).toEqual(["Ana P.", "40,00 dólares digitales"]);
    boton(p, "Ver los códigos").click();
    expect(pedir).toHaveBeenCalledTimes(1);
  });

  it("con todas avisadas no queda acción principal, y cada fila sigue con su código, su monto y Mandar", async () => {
    const m = mundo();
    conMandar(m);
    const p = await enSorteada(m);
    ponerPaso(resultado(TRES_CON_CODIGO().map((f) => ({ ...f, avisada: true }))));
    await suelta(3);
    expect(principales(p)).toHaveLength(0);
    expect(partes(filasDelResultado(p)[0] as HTMLLIElement)).toEqual(["Ana P.", "Marcada como avisada.", "Ver código", "40,00 dólares digitales", "Mandar 40,00"]);
    expect(texto(p, "#cpo-linea")).toBe(CON_CODIGOS);
  });

  it("nunca aparece Puede recibir, No se pudo preparar, Pagar premio ni avisarle a Tinkazo", async () => {
    const m = mundo();
    conMandar(m);
    const p = await enSorteada(m);
    ponerPaso(
      resultado([
        fila(L1, "Ana P.", { codigo: "0421", alta: { estado: "puede" } }),
        fila(L2, "Ganadora 2", { codigo: "7310", alta: { estado: "fallo", motivo: "red" } }),
        fila(L3, "Beto R.", { alta: { estado: "fallo", motivo: "sin-acceso", final: true } }),
      ]),
    );
    await suelta(3);
    const todo = p.raiz.textContent ?? "";
    for (const prohibido of ["Puede recibir", "No se pudo preparar", "Pagar premio", "Probar de nuevo", "avisale a Tinkazo", "en mano"]) {
      expect(todo, prohibido).not.toContain(prohibido);
    }
  });

  it("si el último aviso no se pudo marcar lo dice arriba de la lista, como siempre, y las filas siguen completas", async () => {
    const m = mundo();
    conMandar(m);
    const p = await enSorteada(m);
    ponerPaso({ ...resultado(TRES_CON_CODIGO()), sinAviso: true } as PasoDelPuente);
    await suelta(3);
    expect(p.raiz.querySelector("#cpo-ganadoras [role=alert]")?.textContent).toBe("No se pudo marcar. Probá de nuevo o seguí con la entrega.");
    expect(deMandar(p)).toHaveLength(3);
  });

  it("en inglés todo sale en inglés", async () => {
    const m = mundo();
    m.idioma = "en";
    const mandar = conMandar(m);
    const p = await enSorteada(m);
    ponerPaso(resultado([fila(L1, "Ana P."), fila(L2, "Winner 2")]));
    await suelta(3);
    expect(texto(p, "#cpo-linea")).toBe("Wait until you see the codes before sending a prize.");
    ponerPaso(resultado([fila(L1, "Ana P.", { codigo: "0421", avisada: true }), fila(L2, "Winner 2", { codigo: "7310" })]));
    await suelta(3);
    expect(texto(p, "#cpo-linea")).toBe("Check the code on the winner's phone and send their prize.");
    expect(partes(filasDelResultado(p)[0] as HTMLLIElement)).toEqual(["Ana P.", "Marked as notified.", "Show code", "40.00 digital dollars", "Send 40.00"]);
    botonDeLaFila(p, 1, "Send 40.00").click();
    await suelta(3);
    expect(mandar.abiertas).toEqual([{ llega: 400_000_000n, para: "Winner 2, place 2" }]);
  });
});

describe("si esta sesión puede mandar se pregunta al entrar al resultado y cuando cambia la cuenta", () => {
  it("antes del resultado no se pregunta nada, y al entrar se pregunta una vez aunque el panel se pinte muchas veces", async () => {
    const m = mundo();
    const mandar = conMandar(m);
    const p = await enSorteada(m);
    expect(mandar.preguntas).toBe(0);
    ponerPaso(resultado(TRES_CON_CODIGO()));
    await suelta(3);
    expect(mandar.preguntas).toBe(1);
    p.pintar();
    p.pintar();
    ponerPaso(resultado(TRES_CON_CODIGO().map((f) => ({ ...f, avisada: true }))));
    await suelta(3);
    expect(mandar.preguntas).toBe(1);
  });

  it("sin sesión no hay botón, y cuando entra la cuenta que organiza se pregunta de nuevo y aparece", async () => {
    const m = mundo();
    const mandar = conMandar(m, false);
    const p = await enSorteada(m, CON_DOLARES, ORIGEN);
    ponerPaso(resultado(TRES_CON_CODIGO()));
    await suelta(3);
    expect(deMandar(p)).toEqual([]);
    const antes = mandar.preguntas;
    m.cuenta = ORIGEN;
    mandar.puede = true;
    document.dispatchEvent(new CustomEvent("tinkazo:sesion", { detail: ORIGEN }));
    await suelta(4);
    expect(mandar.preguntas).toBeGreaterThan(antes);
    expect(deMandar(p)).toHaveLength(3);
  });

  it("si la sesión se cierra, el botón se va", async () => {
    const m = mundo();
    m.cuenta = ORIGEN;
    const mandar = conMandar(m);
    const p = await enSorteada(m, CON_DOLARES, ORIGEN);
    ponerPaso(resultado(TRES_CON_CODIGO()));
    await suelta(3);
    expect(deMandar(p)).toHaveLength(3);
    m.cuenta = null;
    mandar.puede = false;
    document.dispatchEvent(new CustomEvent("tinkazo:sesion", { detail: null }));
    await suelta(4);
    expect(deMandar(p)).toEqual([]);
    // El nombre, el código y el monto no dependen de la sesión.
    expect(partes(filasDelResultado(p)[0] as HTMLLIElement)).toEqual(["Ana P.", "Ver código", "40,00 dólares digitales"]);
  });

  it("un aviso de sesión con la misma cuenta no hace parpadear los botones mientras se vuelve a preguntar", async () => {
    const m = mundo();
    m.cuenta = ORIGEN;
    const mandar = conMandar(m);
    const p = await enSorteada(m, CON_DOLARES, ORIGEN);
    ponerPaso(resultado(TRES_CON_CODIGO()));
    await suelta(3);
    expect(deMandar(p)).toHaveLength(3);
    document.dispatchEvent(new CustomEvent("tinkazo:sesion", { detail: ORIGEN }));
    // Todavía sin la respuesta nueva: los botones siguen.
    expect(deMandar(p)).toHaveLength(3);
    await suelta(4);
    expect(mandar.preguntas).toBe(2);
    expect(deMandar(p)).toHaveLength(3);
  });

  it("si la pregunta falla, no hay botón y el panel no se rompe", async () => {
    const m = mundo();
    m.deps.mandarPremio = {
      puede: async () => {
        throw new Error("no bajó");
      },
      abrir: async () => "abierta",
    };
    const p = await enSorteada(m);
    ponerPaso(resultado(TRES_CON_CODIGO()));
    await suelta(4);
    expect(deMandar(p)).toEqual([]);
    expect(texto(p, "#cpo-linea")).toBe(CON_CODIGOS);
  });
});

/* ------------------------------------------------------------ dejar la campaña y el pie */

describe("que no se pierda a quién le falta su premio", () => {
  it("Elegir otro archivo pregunta siempre, aunque todas estén avisadas, y la pregunta dice qué se pierde", async () => {
    const m = mundo();
    conMandar(m);
    const p = await enSorteada(m);
    ponerPaso(resultado(TRES_CON_CODIGO().map((f) => ({ ...f, avisada: true }))));
    await suelta(3);
    boton(p, "Elegir otro archivo").click();
    expect(vistaDe(p)).toBe("olvidar");
    expect(texto(p, "#cpo-h")).toBe("¿Dejar esta campaña?");
    expect(texto(p, "#cpo-linea")).toBe(AL_DEJAR);
    expect(principales(p).map((b) => b.textContent)).toEqual(["Cancelar"]);
    // Cancelar vuelve al resultado, con todo donde estaba.
    boton(p, "Cancelar").click();
    expect(vistaDe(p)).toBe("sorteada");
    expect(texto(p, "#cpo-linea")).toBe(CON_CODIGOS);
    expect(filasDelResultado(p)).toHaveLength(3);
    expect(deMandar(p)).toHaveLength(3);
    // Y confirmar la deja de verdad.
    boton(p, "Elegir otro archivo").click();
    boton(p, "Sí, dejarla").click();
    await vi.waitFor(() => expect(vistaDe(p)).toBe("elegir"));
    expect(texto(p, "#cpo-linea")).not.toBe(AL_DEJAR);
  });

  it("con alguien sin avisar, la pregunta lleva la línea de los avisos, que es la que corresponde", async () => {
    const m = mundo();
    const p = await enSorteada(m);
    ponerPaso(resultado(TRES_CON_CODIGO()));
    await suelta(3);
    boton(p, "Elegir otro archivo").click();
    expect(vistaDe(p)).toBe("olvidar");
    expect(texto(p, "#cpo-linea")).toBe(AL_DEJAR_CON_AVISOS);
  });

  it("también pregunta sin los códigos y con todas avisadas", async () => {
    const m = mundo();
    const p = await enSorteada(m);
    ponerPaso(resultado([fila(L1, "Ana P.", { avisada: true }), fila(L2, "Ganadora 2", { avisada: true })]));
    await suelta(3);
    boton(p, "Elegir otro archivo").click();
    expect(vistaDe(p)).toBe("olvidar");
    expect(texto(p, "#cpo-linea")).toBe(AL_DEJAR);
  });

  it("en inglés la pregunta dice lo mismo", async () => {
    const m = mundo();
    m.idioma = "en";
    const p = await enSorteada(m);
    ponerPaso(resultado(TRES_CON_CODIGO().map((f) => ({ ...f, avisada: true }))));
    await suelta(3);
    boton(p, "Choose another file").click();
    expect(texto(p, "#cpo-linea")).toBe("If you leave it now, you can no longer see who is still missing their prize.");
  });

  it("el pie dice hasta cuándo se ven los nombres y los códigos, debajo de la lista de ganadoras", async () => {
    const m = mundo();
    const p = await enSorteada(m);
    // Antes del resultado no hay nada que decir.
    expect(seVe($(p, "#cpo-pie"))).toBe(false);
    ponerPaso(resultado([fila(L1, "Ana P."), fila(L2, "Ganadora 2")]));
    await suelta(3);
    const pie = $(p, "#cpo-pie");
    expect(seVe(pie)).toBe(true);
    expect(pie.textContent).toBe("Los nombres y los códigos se ven hasta el 22 de noviembre a las 14:00.");
    expect(pie.previousElementSibling?.id).toBe("cpo-ganadoras");
    expect(p.raiz.querySelectorAll("#cpo-pie")).toHaveLength(1);
  });

  it("en inglés el pie dice lo mismo, con la fecha y la hora del evento", async () => {
    const m = mundo();
    m.idioma = "en";
    const p = await enSorteada(m);
    ponerPaso(resultado(TRES_CON_CODIGO()));
    await suelta(3);
    expect(seVe($(p, "#cpo-pie"))).toBe(true);
    expect(texto(p, "#cpo-pie")).toBe("Names and codes stay visible until November 22 at 14:00.");
  });

  it("con la pregunta de dejar la campaña abierta el pie no se ve, y al dejarla vuelve a su lugar de siempre", async () => {
    const m = mundo();
    const p = await enSorteada(m);
    ponerPaso(resultado(TRES_CON_CODIGO().map((f) => ({ ...f, avisada: true }))));
    await suelta(3);
    expect(seVe($(p, "#cpo-pie"))).toBe(true);
    boton(p, "Elegir otro archivo").click();
    expect(seVe($(p, "#cpo-pie"))).toBe(false);
    boton(p, "Sí, dejarla").click();
    await vi.waitFor(() => expect(vistaDe(p)).toBe("elegir"));
    expect(seVe($(p, "#cpo-pie"))).toBe(false);
    expect($(p, "#cpo-pie").parentElement?.id).toBe("cpo-lista");
  });
});

/* ------------------------------------------------------------ lo que no cambia */

describe("con premio en mano todo queda como estaba", () => {
  it("el resultado dice que se entrega, sin montos, sin Mandar y sin preguntar si se puede mandar", async () => {
    const m = mundo();
    const mandar = conMandar(m);
    const p = await enSorteada(m, EN_MANO);
    ponerPaso(resultado(TRES_CON_CODIGO()));
    await suelta(3);
    expect(texto(p, "#cpo-linea")).toBe("Entregá cada premio a quien te muestre su código.");
    expect(partes(filasDelResultado(p)[0] as HTMLLIElement)).toEqual(["Ana P.", "Ver código"]);
    expect(deMandar(p)).toEqual([]);
    expect(p.raiz.textContent).not.toMatch(/dólares|Mandar/u);
    expect(mandar.preguntas).toBe(0);
    expect(seVe($(p, "#cpo-pie"))).toBe(false);
    ponerPaso(resultado([fila(L1, "Ana P."), fila(L2, "Ganadora 2")]));
    await suelta(3);
    expect(texto(p, "#cpo-linea")).toBe("Entregá cada premio en mano.");
  });

  it("al dejar la campaña no dice nada de los premios por mandar ni lleva el pie de los códigos", async () => {
    // Cuándo pregunta y con qué línea al dejar una campaña de premio en mano lo fijan las pruebas de ese modo: acá solo que
    // lo de los dólares no se mete.
    const m = mundo();
    const p = await enSorteada(m, EN_MANO);
    ponerPaso(resultado(TRES_CON_CODIGO()));
    await suelta(3);
    boton(p, "Elegir otro archivo").click();
    expect(vistaDe(p)).toBe("olvidar");
    expect(texto(p, "#cpo-linea")).not.toBe(AL_DEJAR);
    expect(seVe($(p, "#cpo-pie"))).toBe(false);
  });
});

describe("una campaña de cuentas queda como estaba", () => {
  it("su resultado no lleva montos por fila, ni Mandar, ni pie, y no pregunta si se puede mandar", async () => {
    const m = mundo();
    const mandar = conMandar(m);
    const p = await enSorteada(m, DE_CUENTAS);
    ponerPaso({
      paso: "resultado",
      otraBilletera: false,
      filas: [fila("GANA", "Ana P.", { avisada: true, alta: { estado: "puede" } }), fila("GNORA", "Nora L.", { codigo: "0042" })],
    });
    await suelta(3);
    expect(texto(p, "#cpo-linea")).toBe("Los celulares ya pueden ver quién ganó.");
    expect(partes(filasDelResultado(p)[0] as HTMLLIElement)).toEqual(["Ana P.", "Le avisamos en su celular.", "Puede recibir"]);
    expect(deMandar(p)).toEqual([]);
    expect(p.raiz.querySelector("#cpo-ganadoras")?.textContent).not.toMatch(/dólares|0042/u);
    expect(mandar.preguntas).toBe(0);
    expect(seVe($(p, "#cpo-pie"))).toBe(false);
  });

  it("con todas avisadas, Elegir otro archivo deja la campaña sin preguntar, como siempre", async () => {
    const m = mundo();
    const p = await enSorteada(m, DE_CUENTAS);
    ponerPaso({ paso: "resultado", otraBilletera: false, filas: [fila("GANA", "Ana P.", { avisada: true })] });
    await suelta(3);
    boton(p, "Elegir otro archivo").click();
    expect(vistaDe(p)).toBe("elegir");
  });

  it("una lista de personas en una sala cuya campaña es de cuentas se trata como en mano: sin plata", async () => {
    const m = mundo();
    const mandar = conMandar(m);
    const p = await enSorteada(m, DE_CUENTAS);
    ponerPaso(resultado(TRES_CON_CODIGO()));
    await suelta(3);
    expect(texto(p, "#cpo-linea")).toBe("Entregá cada premio a quien te muestre su código.");
    expect(deMandar(p)).toEqual([]);
    expect(p.raiz.querySelector("#cpo-ganadoras")?.textContent).not.toContain("dólares");
    expect(mandar.preguntas).toBe(0);
  });
});

describe("con la campaña sin leer, el resultado no habla de plata", () => {
  it("si la sala no dejó leer la campaña y otra compu la tomó, no hay montos, ni Mandar, ni preguntas", async () => {
    const m = mundo();
    const mandar = conMandar(m);
    m.deps.campanaDeSala = async () => "red";
    m.respuestaAlEstado.push({ fase: "sorteada", total: 3, cierraMs: m.sala.cierraMs, tuya: false });
    guardarOrg(m.almacen, { sala: SALA, fase: "sorteada" });
    m.sala.fase = "sorteada";
    const p = nuevoPanel(m);
    await vi.waitFor(() => expect(vistaDe(p)).toBe("tomada"));
    ponerPaso(resultado(TRES_CON_CODIGO()));
    await suelta(3);
    expect(p.raiz.textContent).not.toMatch(/dólares|Mandar|Código/u);
    expect(deMandar(p)).toEqual([]);
    expect(mandar.preguntas).toBe(0);
    expect(seVe($(p, "#cpo-pie"))).toBe(false);
  });
});

/* ------------------------------------------------------------ antes de cobrar */

interface Cobro {
  /** Lo que se hizo, en orden: pagar, activar. */
  hecho: string[];
  activaciones: { texto: string; sesion: string }[];
  respuestas: ResultadoDeActivar[];
  red: LecturaDeComision;
  saldo: bigint;
  /** Cuántas veces se le preguntó a la sala si puede activar, y qué contesta. */
  salaLista: boolean;
  preguntasALaSala: number;
  /** Cuántas veces se preguntó por las personas, y qué contesta. */
  personas: boolean | "falla";
  preguntasPorPersonas: number;
  /** Lo que recibió la ventana de cargar: la cuenta y lo que falta, ya escrito. */
  cargas: { cuenta: string; falta: string | undefined }[];
  alCerrarLaCarga: (() => void) | null;
}

/** El mundo con la cuenta de Google entrada, el cobro, la activación y las dos preguntas de antes de cobrar, todo de mentira. */
function conCobro(m: Mundo, cambios: Partial<Pick<Cobro, "saldo" | "red" | "salaLista" | "personas">> = {}): Cobro {
  m.cuenta = ORIGEN;
  m.deps.cambiarDeCuenta = () => undefined;
  const x: Cobro = {
    hecho: [],
    activaciones: [],
    respuestas: [],
    red: { tipo: "no-pagada", suma: 0n },
    saldo: d(150),
    salaLista: true,
    preguntasALaSala: 0,
    personas: true,
    preguntasPorPersonas: 0,
    cargas: [],
    alCerrarLaCarga: null,
    ...cambios,
  };
  const deps: DepsDeComision = {
    comision: () => CONFIG,
    billetera: async () => "google",
    mirarRed: async () => x.red,
    saldo: async () => x.saldo,
    portero: async () => "atiende",
    pagar: async (pedido) => {
      x.hecho.push("pagar");
      pedido.alMandar("1001", "b".repeat(64));
      x.red = { tipo: "pagada", suma: pedido.sale };
      return { tipo: "listo", hash: "a".repeat(64) };
    },
    confirmar: async () => null,
    puedeVolverALista: async () => true,
    cargar: (cuenta, alCerrar, falta) => {
      x.cargas.push({ cuenta, falta });
      x.alCerrarLaCarga = alCerrar;
    },
    candado: (_nombre, f) => f(),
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
  m.deps.salaLista = async () => {
    x.preguntasALaSala++;
    return x.salaLista;
  };
  m.deps.personasParaCobrar = async () => {
    x.preguntasPorPersonas++;
    if (x.personas === "falla") throw new Error("sin red");
    return x.personas;
  };
  return x;
}

/** Un borrador sin firma y sin nadie anotada, como lo deja la página de armar la campaña. */
const borradorDe = (cambios: Record<string, unknown>): string => JSON.stringify(campanaDeArchivo({ anotadas: 0, ...cambios }));

async function eligiendo(m: Mundo, p: Panel, contenido: string): Promise<void> {
  await elegirArchivo(m, p, contenido);
  await suelta(8);
}

describe("antes de cobrar un borrador de personas", () => {
  it("si la sala no tiene las personas listas no ofrece pagar ni cargar, y dice que todavía no se cobró nada", async () => {
    const m = mundo();
    const c = conCobro(m, { personas: false });
    const p = nuevoPanel(m);
    await eligiendo(m, p, borradorDe(CON_DOLARES));
    expect(vistaDe(p)).toBe("previa");
    expect(c.preguntasPorPersonas).toBe(1);
    expect(texto(p, "#cpo-h")).toBe("Todavía no se puede activar");
    expect(texto(p, "#cpo-linea")).toBe("Probá de nuevo en un rato. Todavía no se cobró nada.");
    expect(principales(p).map((b) => b.textContent)).toEqual(["Probar de nuevo"]);
    expect(botonesDe(p).join("|")).not.toMatch(/Pagar|Cargar/u);
    expect(c.hecho).toEqual([]);
    expect(m.creadas).toEqual([]);
  });

  it("Probar de nuevo vuelve a preguntar, y con las personas ya listas sigue al cobro", async () => {
    const m = mundo();
    const c = conCobro(m, { personas: false });
    const p = nuevoPanel(m);
    await eligiendo(m, p, borradorDe(CON_DOLARES));
    c.personas = true;
    boton(p, "Probar de nuevo").click();
    await suelta(8);
    expect(c.preguntasPorPersonas).toBe(2);
    expect(texto(p, "#cpo-h")).toBe("Pagá 2,40 a Tinkazo");
    expect(principales(p).map((b) => b.textContent)).toEqual(["Pagar 2,40"]);
  });

  it("con las personas listas pide cargar los premios, el envío de cada uno y el servicio", async () => {
    const m = mundo();
    const c = conCobro(m, { saldo: 0n });
    const p = nuevoPanel(m);
    await eligiendo(m, p, borradorDe(CON_DOLARES));
    expect(c.preguntasALaSala).toBe(1);
    expect(c.preguntasPorPersonas).toBe(1);
    expect(texto(p, "#cpo-h")).toBe("Cargá 123,90 dólares digitales");
    expect(texto(p, "#cpo-linea")).toBe("120,00 de premio, 1,50 de envío y 2,40 del servicio de Tinkazo.");
    expect(principales(p).map((b) => b.textContent)).toEqual(["Cargar dólares digitales"]);
    expect(texto(p, "#cpo-premio")).toBe("3 premios de 40,00 dólares digitales");
  });

  it("con 122,40 en la cuenta, que en una campaña de cuentas alcanzaba, falta 1,50 del envío", async () => {
    const m = mundo();
    conCobro(m, { saldo: d(122.4) });
    const p = nuevoPanel(m);
    await eligiendo(m, p, borradorDe(CON_DOLARES));
    expect(texto(p, "#cpo-h")).toBe("Cargá 1,50 dólares digitales más");
    expect(texto(p, "#cpo-linea")).toBe("Tenés 122,40. Son 120,00 de premio, 1,50 de envío y 2,40 del servicio.");
  });

  it("con 123,90 paga el servicio y la sala recibe el borrador con la identidad de personas y sus montos", async () => {
    const m = mundo();
    const c = conCobro(m, { saldo: d(123.9) });
    const p = nuevoPanel(m);
    await eligiendo(m, p, borradorDe(CON_DOLARES));
    expect(texto(p, "#cpo-h")).toBe("Pagá 2,40 a Tinkazo");
    boton(p, "Pagar 2,40").click();
    await vi.waitFor(() => expect(c.hecho).toEqual(["pagar", "activar"]));
    const mandado = JSON.parse(c.activaciones[0]?.texto ?? "{}") as Record<string, unknown>;
    expect(mandado.identidad).toBe("persona");
    expect(mandado.premios).toEqual(TRES_DE_40);
    expect(mandado.premio_en_mano).toBeUndefined();
    expect(mandado.organizadora).toBe(ORIGEN);
  });

  it("sin cuenta entrada dice cuánto va a poner en total, con el envío aparte", async () => {
    const m = mundo();
    conCobro(m);
    m.cuenta = null;
    const p = nuevoPanel(m);
    await eligiendo(m, p, borradorDe(CON_DOLARES));
    expect(texto(p, "#cpo-h")).toBe("La campaña de Alcancía Andina está lista");
    expect(texto(p, "#cpo-linea")).toBe("Entrá con Google y poné 123,90 dólares digitales: 120,00 de premio, 1,50 de envío y 2,40 del servicio.");
  });

  it("si la sala no puede activar, ni pregunta por las personas", async () => {
    const m = mundo();
    const c = conCobro(m, { salaLista: false });
    const p = nuevoPanel(m);
    await eligiendo(m, p, borradorDe(CON_DOLARES));
    expect(c.preguntasPorPersonas).toBe(0);
    expect(texto(p, "#cpo-h")).toBe("Todavía no se puede activar");
    expect(principales(p).map((b) => b.textContent)).toEqual(["Probar de nuevo"]);
  });

  it("si la pregunta por las personas falla, tampoco se ofrece pagar", async () => {
    const m = mundo();
    const c = conCobro(m, { personas: "falla" });
    const p = nuevoPanel(m);
    await eligiendo(m, p, borradorDe(CON_DOLARES));
    expect(texto(p, "#cpo-h")).toBe("Todavía no se puede activar");
    expect(botonesDe(p).join("|")).not.toMatch(/Pagar|Cargar/u);
    expect(c.hecho).toEqual([]);
  });

  it("sin la forma de preguntar por las personas, un borrador de personas no llega a pagarse", async () => {
    const m = mundo();
    const c = conCobro(m);
    delete m.deps.personasParaCobrar;
    const p = nuevoPanel(m);
    await eligiendo(m, p, borradorDe(CON_DOLARES));
    expect(texto(p, "#cpo-h")).toBe("Todavía no se puede activar");
    expect(botonesDe(p).join("|")).not.toMatch(/Pagar|Cargar/u);
    expect(c.hecho).toEqual([]);
  });

  it("sin la forma de preguntarle a la sala, un borrador de personas tampoco llega a pagarse, y uno de cuentas tampoco: ya no se activa solo", async () => {
    const m = mundo();
    const c = conCobro(m);
    delete m.deps.salaLista;
    const p = nuevoPanel(m);
    await eligiendo(m, p, borradorDe(CON_DOLARES));
    expect(texto(p, "#cpo-h")).toBe("Todavía no se puede activar");
    expect(botonesDe(p).join("|")).not.toMatch(/Pagar|Cargar/u);
    expect(c.hecho).toEqual([]);
    cerrarTodos();
    document.body.innerHTML = "";
    const otro = mundo();
    conCobro(otro);
    delete otro.deps.salaLista;
    const q = nuevoPanel(otro);
    await eligiendo(otro, q, borradorDe(DE_CUENTAS));
    expect(texto(q, "#cpo-h")).toBe("Esta campaña ya no se activa sola");
    expect(botonesDe(q).join("|")).not.toMatch(/Pagar|Cargar/u);
  });

  it("un borrador de cuentas no le pregunta nada a la sala y no ofrece cargar ni pagar: ya no se activa solo", async () => {
    vi.stubEnv("VITE_CAMPANAS_CON_GOOGLE", "1");
    vi.stubEnv("VITE_ANOTARSE_SIN_BILLETERA", "1");
    const m = mundo();
    const c = conCobro(m, { saldo: 0n, personas: false });
    const p = nuevoPanel(m);
    await eligiendo(m, p, borradorDe(DE_CUENTAS));
    expect(c.preguntasALaSala).toBe(0);
    expect(c.preguntasPorPersonas).toBe(0);
    expect(texto(p, "#cpo-h")).toBe("Esta campaña ya no se activa sola");
    expect(texto(p, "#cpo-linea")).toBe("Esta campaña ya no se activa sola. Armala de nuevo y la gente se anota con Google.");
    expect(botonesDe(p).join("|")).not.toMatch(/Pagar|Cargar/u);
  });

  it("un borrador de cuentas con lo justo en la cuenta tampoco paga", async () => {
    const m = mundo();
    const c = conCobro(m, { saldo: d(122.4), personas: false });
    const p = nuevoPanel(m);
    await eligiendo(m, p, borradorDe(DE_CUENTAS));
    expect(texto(p, "#cpo-h")).toBe("Esta campaña ya no se activa sola");
    expect(c.hecho).toEqual([]);
  });

  it("con 9 premios dice que se revise el campo premios y no llega a mirar el cobro", async () => {
    const m = mundo();
    const c = conCobro(m);
    const p = nuevoPanel(m);
    await eligiendo(m, p, borradorDe({ identidad: "persona", premios: new Array<string>(9).fill("400000000") }));
    expect(vistaDe(p)).toBe("elegir");
    expect(texto(p, "#cpo-aviso")).toBe("Revisá el campo premios.");
    expect(c.preguntasALaSala).toBe(0);
    expect(c.preguntasPorPersonas).toBe(0);
    expect(c.hecho).toEqual([]);
  });

  it("con 8 premios sigue: es lo más que lleva", async () => {
    const m = mundo();
    conCobro(m, { saldo: 0n });
    const p = nuevoPanel(m);
    await eligiendo(m, p, borradorDe({ identidad: "persona", premios: new Array<string>(8).fill("400000000") }));
    expect(vistaDe(p)).toBe("previa");
    // 320 de premios, 4,00 de envío y 2,40 del sorteo.
    expect(texto(p, "#cpo-h")).toBe("Cargá 326,40 dólares digitales");
    expect(texto(p, "#cpo-linea")).toBe("320,00 de premio, 4,00 de envío y 2,40 del servicio de Tinkazo.");
  });

  it("con premios menores a 1 dólar, lo menos que se puede mandar, dice que se revise el campo premios y no llega a mirar el cobro", async () => {
    const m = mundo();
    const c = conCobro(m);
    const p = nuevoPanel(m);
    await eligiendo(m, p, borradorDe({ identidad: "persona", premios: ["9900000", "9900000"] }));
    expect(vistaDe(p)).toBe("elegir");
    expect(texto(p, "#cpo-aviso")).toBe("Revisá el campo premios.");
    expect(c.preguntasALaSala).toBe(0);
    expect(c.preguntasPorPersonas).toBe(0);
    expect(c.hecho).toEqual([]);
    expect(c.activaciones).toEqual([]);
  });

  it("con premios de 1 dólar justo sigue al cobro: se pueden mandar", async () => {
    const m = mundo();
    conCobro(m, { saldo: 0n });
    const p = nuevoPanel(m);
    await eligiendo(m, p, borradorDe({ identidad: "persona", premios: ["10000000", "10000000"] }));
    expect(vistaDe(p)).toBe("previa");
    // 2 de premios, 1,00 de envío y 2,40 del sorteo.
    expect(texto(p, "#cpo-h")).toBe("Cargá 5,40 dólares digitales");
    expect(texto(p, "#cpo-linea")).toBe("2,00 de premio, 1,00 de envío y 2,40 del servicio de Tinkazo.");
  });

  describe("con el piso de los precios nuevos", () => {
    const CHICO = { identidad: "persona", premios: ["29900000", "29900000"] }, JUSTO = { identidad: "persona", premios: ["30000000", "30000000"] };
    const FRASE = "Cada premio en dólares tiene que ser de US$ 3,00 o más. Armala de nuevo con premios más grandes.";
    beforeEach(() => {
      const PRECIOS = { VITE_PRECIO_EMPRESA: "1", VITE_EVENTO_EMPRESA_PRECIO: "8.25", VITE_EVENTO_EMPRESA_PERSONAS: "180", VITE_COSTO_PREMIO: "1.10", VITE_PREMIO_MINIMO: "3", VITE_RETIRO_COSTO: "0.50", VITE_RETIRO_CUENTA: cuentaDePrueba(1) };
      for (const [k, v] of Object.entries(PRECIOS)) vi.stubEnv(k, v);
    });

    it("uno menor no se ofrece pagar ni cargar, y dice cuánto tiene que ser. El justo sigue", async () => {
      for (const saldo of [0n, d(1000)]) {
        const m = mundo(), c = conCobro(m, { saldo }), p = nuevoPanel(m);
        await eligiendo(m, p, borradorDe(CHICO));
        expect(texto(p, "#cpo-h")).toBe("Revisá tu campaña");
        expect(texto(p, "#cpo-linea")).toBe(FRASE);
        expect(principales(p).map((b) => b.textContent)).toEqual(["Armarla de nuevo"]);
        expect(botonesDe(p).join("|")).not.toMatch(/Pagar|Cargar/u);
        expect(c.hecho).toEqual([]);
        cerrarTodos();
        document.body.innerHTML = "";
      }
      const m = mundo();
      conCobro(m, { saldo: 0n });
      const p = nuevoPanel(m);
      await eligiendo(m, p, borradorDe(JUSTO));
      expect(texto(p, "#cpo-h")).toMatch(/^Cargá /u);
    });

    it("una que ya se pagó con el piso de antes se activa como siempre", async () => {
      const m = mundo(), c = conCobro(m, { red: { tipo: "pagada", suma: d(1.9) } }), p = nuevoPanel(m);
      await eligiendo(m, p, borradorDe(CHICO));
      await vi.waitFor(() => expect(c.hecho).toEqual(["activar"]));
      expect(texto(p, "#cpo-linea")).not.toBe(FRASE);
    });

    it("al volver a la página su borrador no se borra, pagado o sin poder ver la red", async () => {
      for (const red of [{ tipo: "pagada", suma: d(1.9) }, { tipo: "sin-consulta" }] as LecturaDeComision[]) {
        const m = mundo(), c = conCobro(m, { red });
        // La sala no contesta: el borrador es lo único que queda para seguir.
        c.respuestas.push({ ok: false, motivo: "red" });
        m.almacen.setItem(CLAVE_DEL_BORRADOR, borradorDe(CHICO));
        const p = nuevoPanel(m);
        await suelta(10);
        expect(vistaDe(p), red.tipo).toBe("previa");
        expect(texto(p, "#cpo-linea"), red.tipo).not.toBe(FRASE);
        expect(m.almacen.getItem(CLAVE_DEL_BORRADOR), red.tipo).not.toBeNull();
        cerrarTodos();
        document.body.innerHTML = "";
      }
    });

    it("con una parte ya pagada no se le dice que la arme de nuevo, y sin cuenta adentro tampoco", async () => {
      const m = mundo();
      conCobro(m, { red: { tipo: "no-pagada", suma: d(0.2) } });
      const p = nuevoPanel(m);
      await eligiendo(m, p, borradorDe(CHICO));
      expect(texto(p, "#cpo-linea")).not.toBe(FRASE);
      expect(botonesDe(p)).not.toContain("Armarla de nuevo");
      expect(premioChicoSinPagar(campanaLeida(CHICO), { tipo: "otra-billetera", monto: d(1.5), entrar: true }, 0n, "es")).toBeNull();
    });

    it("en inglés dice lo mismo, y con la llave apagada no dice nada", async () => {
      expect(premioChicoSinPagar(campanaLeida(CHICO), { tipo: "lista", sale: d(1.5), saldo: d(9) }, 0n, "en")).toBe("Each prize in dollars has to be US$ 3.00 or more. Build it again with bigger prizes.");
      vi.stubEnv("VITE_PRECIO_EMPRESA", "");
      const m = mundo();
      conCobro(m, { saldo: 0n });
      const p = nuevoPanel(m);
      await eligiendo(m, p, borradorDe(CHICO));
      expect(texto(p, "#cpo-h")).toMatch(/^Cargá /u);
    });
  });

  it("un borrador de cuentas con 10 premios se toma, pero dice que ya no se activa solo", async () => {
    const m = mundo();
    conCobro(m, { saldo: 0n });
    const p = nuevoPanel(m);
    await eligiendo(m, p, borradorDe({ premios: new Array<string>(10).fill("400000000") }));
    expect(vistaDe(p)).toBe("previa");
    expect(texto(p, "#cpo-h")).toBe("Esta campaña ya no se activa sola");
  });
});

/* ------------------------------------------------------------ sin fondos, con el servicio ya pagado */

describe("sin fondos con el servicio ya pagado, en una campaña de personas con dólares", () => {
  const pagado = (m: Mundo): Cobro => conCobro(m, { red: { tipo: "pagada", suma: d(1.9) } });

  it("dice cuánto falta y que incluye el envío de cada premio, y Cargar abre la ventana con eso", async () => {
    const m = mundo();
    const c = pagado(m);
    c.respuestas.push({ ok: false, motivo: "sin-fondos", falta: d(1.5) });
    const p = nuevoPanel(m);
    await eligiendo(m, p, borradorDe(CON_DOLARES));
    await vi.waitFor(() => expect(texto(p, "#cpo-h")).toBe("Faltan dólares en tu cuenta"));
    expect(texto(p, "#cpo-linea")).toBe("Faltan 1,50 dólares digitales para los premios y el envío de cada uno. Cargalos y se activa.");
    expect(principales(p).map((b) => b.textContent)).toEqual(["Cargar dólares digitales"]);
    boton(p, "Cargar dólares digitales").click();
    expect(c.cargas).toEqual([{ cuenta: ORIGEN, falta: "1,50" }]);
    // Al cerrar la ventana vuelve a pedir sola, y no se paga nada de nuevo.
    c.alCerrarLaCarga?.();
    await vi.waitFor(() => expect(vistaDe(p)).toBe("abierta"));
    expect(c.activaciones).toHaveLength(2);
    expect(c.hecho).not.toContain("pagar");
  });

  it("si falta un dólar justo lo dice en singular", async () => {
    const m = mundo();
    pagado(m).respuestas.push({ ok: false, motivo: "sin-fondos", falta: d(1) });
    const p = nuevoPanel(m);
    await eligiendo(m, p, borradorDe(CON_DOLARES));
    await vi.waitFor(() => expect(texto(p, "#cpo-linea")).toBe("Falta 1,00 dólar digital para los premios y el envío de cada uno. Cargalo y se activa."));
  });

  it("lo que falta se dice al centavo y hacia arriba: con un stroop de menos pide 0,01", async () => {
    const m = mundo();
    const c = pagado(m);
    c.respuestas.push({ ok: false, motivo: "sin-fondos", falta: 1n });
    const p = nuevoPanel(m);
    await eligiendo(m, p, borradorDe(CON_DOLARES));
    await vi.waitFor(() => expect(texto(p, "#cpo-h")).toBe("Faltan dólares en tu cuenta"));
    expect(texto(p, "#cpo-linea")).toBe("Faltan 0,01 dólares digitales para los premios y el envío de cada uno. Cargalos y se activa.");
    boton(p, "Cargar dólares digitales").click();
    expect(c.cargas).toEqual([{ cuenta: ORIGEN, falta: "0,01" }]);
  });

  it("si la sala no dijo cuánto falta, la línea igual nombra el envío de cada premio y la ventana abre sin monto", async () => {
    const m = mundo();
    const c = pagado(m);
    c.respuestas.push({ ok: false, motivo: "sin-fondos" });
    const p = nuevoPanel(m);
    await eligiendo(m, p, borradorDe(CON_DOLARES));
    await vi.waitFor(() => expect(texto(p, "#cpo-h")).toBe("Faltan dólares en tu cuenta"));
    expect(texto(p, "#cpo-linea")).toBe("Cargá lo que falta para los premios y el envío de cada uno, y se activa.");
    boton(p, "Cargar dólares digitales").click();
    expect(c.cargas).toEqual([{ cuenta: ORIGEN, falta: undefined }]);
  });

  it("en inglés lo dice en inglés", async () => {
    const m = mundo();
    m.idioma = "en";
    const c = pagado(m);
    c.respuestas.push({ ok: false, motivo: "sin-fondos", falta: d(1.5) }, { ok: false, motivo: "sin-fondos" });
    const p = nuevoPanel(m);
    await eligiendo(m, p, borradorDe(CON_DOLARES));
    await vi.waitFor(() => expect(texto(p, "#cpo-h")).toBe("Your account needs more dollars"));
    expect(texto(p, "#cpo-linea")).toBe("You need 1.50 more digital dollars for the prizes and sending each one. Add them and it goes live.");
    boton(p, "Add digital dollars").click();
    expect(c.cargas).toEqual([{ cuenta: ORIGEN, falta: "1.50" }]);
    c.alCerrarLaCarga?.();
    await vi.waitFor(() => expect(c.activaciones).toHaveLength(2));
    await vi.waitFor(() => expect(texto(p, "#cpo-linea")).toBe("Add what the prizes and sending each one still need, and it goes live."));
  });

  it("una campaña de cuentas dice lo de siempre y abre la ventana como siempre, aunque la sala diga cuánto falta", async () => {
    const m = mundo();
    const c = pagado(m);
    c.respuestas.push({ ok: false, motivo: "sin-fondos", falta: d(1.5) });
    const p = nuevoPanel(m);
    await eligiendo(m, p, borradorDe(DE_CUENTAS));
    await vi.waitFor(() => expect(texto(p, "#cpo-h")).toBe("Faltan dólares en tu cuenta"));
    expect(texto(p, "#cpo-linea")).toBe("Cargá lo que falta para el premio y se activa.");
    boton(p, "Cargar dólares digitales").click();
    expect(c.cargas).toEqual([{ cuenta: ORIGEN, falta: undefined }]);
  });
});

/* ------------------------------------------------------------ la línea del premio en la cuenta */

describe("la línea del premio en la cuenta, con el envío", () => {
  const linea = (p: Panel): string => p.raiz.querySelector("#cpo-deposito")?.textContent ?? "";

  /** La vista previa de un archivo firmado, en el modo oficial, con el servicio ya pagado y un saldo que se lee. */
  async function previaPagada(cambios: Record<string, unknown>, saldo: string, costos: Partial<ConfigDeComision> = {}): Promise<Panel> {
    h.red = "mainnet";
    const m = mundo();
    m.red = "mainnet";
    conCobro(m, { red: { tipo: "pagada", suma: d(1.9) } });
    if (m.deps.comision) m.deps.comision.comision = () => ({ ...CONFIG, ...costos });
    m.deps.deposito = { leer: async (): Promise<SaldoDeDolares> => ({ tipo: "saldo", saldo }) };
    const p = nuevoPanel(m);
    await suelta(4);
    await elegirArchivo(m, p, archivoDe({ red: "mainnet", ...cambios }));
    await suelta(8);
    expect(vistaDe(p)).toBe("previa");
    return p;
  }

  it("con los premios justos en la cuenta dice que falta el envío de cada uno", async () => {
    const p = await previaPagada(CON_DOLARES, "120.0000000");
    expect(linea(p)).toBe("Faltan 1,50 dólares digitales en tu cuenta.");
  });

  it("con los premios y el envío dice que el premio está", async () => {
    const p = await previaPagada(CON_DOLARES, "121.5000000");
    expect(linea(p)).toBe("Los dólares del premio ya están en tu cuenta.");
  });

  it("con un costo nuevo dice lo que falta con ese, y mientras dura el cambio alcanza con el de antes", async () => {
    const nuevo = { costoPremio: d(1.2) };
    expect(linea(await previaPagada(CON_DOLARES, "121.5000000", nuevo))).toBe("Faltan 2,10 dólares digitales en tu cuenta.");
    const enElCambio = { ...nuevo, costoPremioAntes: d(0.5) };
    expect(linea(await previaPagada(CON_DOLARES, "121.5000000", enElCambio))).toBe("Los dólares del premio ya están en tu cuenta.");
    expect(linea(await previaPagada(CON_DOLARES, "121.0000000", enElCambio))).toBe("Faltan 0,50 dólares digitales en tu cuenta.");
    // Si el costo baja, vale el de ahora.
    expect(linea(await previaPagada(CON_DOLARES, "121.5000000", { costoPremio: d(0.5), costoPremioAntes: d(1.2) }))).toBe("Los dólares del premio ya están en tu cuenta.");
  });

  it("una campaña de cuentas con los premios justos dice que el premio está, como siempre", async () => {
    const p = await previaPagada(DE_CUENTAS, "120.0000000");
    expect(linea(p)).toBe("Los dólares del premio ya están en tu cuenta.");
  });
});
