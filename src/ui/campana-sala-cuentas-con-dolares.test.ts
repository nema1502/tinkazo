// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Desde el 30 de noviembre de 2026 una campaña de cuentas (tiene siempre premios en dólares y le crea una cuenta a cada persona
 * que se anota) ya no se activa sola al pagar: la sala contesta `409 cuentas-con-dolares`. El panel lo dice antes de cobrar, sin
 * ofrecer el pago ni preguntarle a la sala. Una que ya está pagada (ya se activó y vuelve para crear su sala) sigue como siempre,
 * y si la sala igual la rechaza el panel dice que el pago está a salvo, sin reintentar solo. Las de personas no cambian.
 */

vi.mock("./qr", () => ({ pintarQr: async () => true, precargarQr: async () => undefined }));

import { CLAVE_DEL_BORRADOR } from "../campana/borrador";
import { CENTAVO, notaDeLaComision } from "../campana/comision";
import type { LecturaDeComision } from "../campana/comision-red";
import { cuentaDePrueba } from "../campana/cuentas-de-prueba";
import { TEXTOS_SALA_CAMPANA } from "../campana/textos-sala";
import type { ResultadoDeActivar } from "../sala/campana-org";
import type { ConfigDeComision } from "../stellar/comision-config";
import type { DepsDeComision } from "./campana-comision";
import { type Mundo, type Panel, boton, botones, campanaDeArchivo, cerrarTodos, elegirArchivo, mundo, nuevoPanel, principales, suelta, texto, vistaDe } from "./campana-sala-mundo";

const d = (dolares: number): bigint => BigInt(Math.round(dolares * 100)) * CENTAVO;
const ORIGEN = cuentaDePrueba(5);
const CONFIG: ConfigDeComision = { precio: d(2.4), personas: 300, cuenta: cuentaDePrueba(2), costo: d(0.5), cobros: cuentaDePrueba(1) };
const FIRMA = "F".repeat(86);

/** Un borrador de cuentas: sin la identidad de personas, con un premio de 120. */
const deCuentas = (cambios: Record<string, unknown> = {}): string =>
  JSON.stringify(campanaDeArchivo({ premios: ["1200000000"], anotadas: 0, ...cambios }));
/** El mismo borrador, de personas con premios en dólares. */
const dePersonas = (): string => deCuentas({ identidad: "persona" });
/** El evento del borrador y la nota con que se paga. */
const EVENTO = (JSON.parse(deCuentas()) as { evento: string }).evento;
const NOTA = notaDeLaComision(EVENTO);

interface Mundillo {
  m: Mundo;
  hecho: string[];
  respuestas: ResultadoDeActivar[];
  irA: string[];
  preguntas: number;
  red: LecturaDeComision;
}

function armar(red: LecturaDeComision = { tipo: "no-pagada", suma: 0n }): Mundillo {
  const m = mundo();
  m.cuenta = ORIGEN;
  const x: Mundillo = { m, hecho: [], respuestas: [], irA: [], preguntas: 0, red };
  const deps: DepsDeComision = {
    comision: () => CONFIG,
    billetera: async () => "google",
    mirarRed: async () => x.red,
    saldo: async () => d(1000),
    portero: async () => "atiende",
    pagar: async (p) => {
      x.hecho.push("pagar");
      p.alMandar("1001", "b".repeat(64));
      x.red = { tipo: "pagada", suma: p.sale };
      return { tipo: "listo", hash: "a".repeat(64) };
    },
    confirmar: async () => null,
    puedeVolverALista: async () => true,
    cargar: () => undefined,
    candado: (_nombre, f) => f(),
  };
  m.deps.comision = deps;
  m.deps.sesion = async () => "token-de-prueba";
  // La sala dice que puede activar y que tiene las personas listas: lo que se pregunta antes de cobrar un borrador de personas.
  m.deps.salaLista = async () => {
    x.preguntas++;
    return true;
  };
  m.deps.estadoParaCobrar = async () => ({ listas: true, evento: null });
  m.deps.activar = async (p) => {
    x.hecho.push("activar");
    const dada = x.respuestas.shift();
    if (dada) return dada;
    const datos = JSON.parse(p.texto) as { evento: string; organizadora: string };
    return { ok: true, archivo: { texto: p.texto, firma: FIRMA }, evento: datos.evento, organizadora: datos.organizadora };
  };
  m.deps.ir = (direccion) => void x.irA.push(direccion);
  return x;
}

const botonesDe = (p: Panel): string[] => botones(p).map((b) => (b.textContent ?? "").trim());

async function eligiendo(x: Mundillo, p: Panel, contenido: string): Promise<void> {
  await elegirArchivo(x.m, p, contenido);
  await suelta(8);
}

beforeEach(() => {
  document.body.innerHTML = "";
});
afterEach(() => {
  cerrarTodos();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("un borrador de cuentas sin pagar", () => {
  it("lo dice antes de cobrar: no ofrece pagar ni cargar, no le pregunta a la sala y no activa nada", async () => {
    vi.stubEnv("VITE_CAMPANAS_CON_GOOGLE", "1");
    vi.stubEnv("VITE_ANOTARSE_SIN_BILLETERA", "1");
    const x = armar();
    const p = nuevoPanel(x.m);
    await eligiendo(x, p, deCuentas());
    expect(vistaDe(p)).toBe("previa");
    expect(texto(p, "#cpo-h")).toBe("Esta campaña ya no se activa sola");
    expect(texto(p, "#cpo-linea")).toBe("Esta campaña ya no se activa sola. Armala de nuevo y la gente se anota con Google.");
    expect(principales(p).map((b) => b.textContent)).toEqual(["Armarla de nuevo"]);
    expect(botonesDe(p).join("|")).not.toMatch(/Pagar|Cargar/);
    expect(x.preguntas).toBe(0);
    expect(x.hecho).toEqual([]);
    expect(x.m.creadas).toEqual([]);
  });

  it("en inglés dice lo mismo", async () => {
    expect(TEXTOS_SALA_CAMPANA.en.cpoAcCuentasT).toBe("This campaign no longer activates on its own");
    expect(TEXTOS_SALA_CAMPANA.en.cpoAcCuentasL).toBe("This campaign no longer activates on its own. Build it again and people sign up with Google.");
    expect(TEXTOS_SALA_CAMPANA.en.cpoAcCuentasSinGoogleL).toBe("This campaign no longer activates on its own.");
    expect(TEXTOS_SALA_CAMPANA.es.cpoAcCuentasSinGoogleL).toBe("Esta campaña ya no se activa sola.");
    expect(TEXTOS_SALA_CAMPANA.en.cpoAcCuentasPagadaL).toBe("Your payment is safe. Email us at hola@tinkazo.app with the code {nota}.");
    expect(TEXTOS_SALA_CAMPANA.en.cpoAcCuentasParteL).toBe(
      "You already paid {monto} digital dollars and they're safe. Don't pay more: email us at hola@tinkazo.app with the code {nota}.",
    );
    expect(TEXTOS_SALA_CAMPANA.en.cpoAcEscribir).toBe("Email Tinkazo");
  });

  it("Armarla de nuevo suelta el borrador y lleva al armador", async () => {
    const x = armar();
    x.m.almacen.setItem(CLAVE_DEL_BORRADOR, deCuentas());
    const p = nuevoPanel(x.m);
    await suelta(10);
    expect(texto(p, "#cpo-h")).toBe("Esta campaña ya no se activa sola");
    boton(p, "Armarla de nuevo").click();
    expect(x.irA).toEqual(["/crear-campana.html"]);
    expect(x.m.almacen.getItem(CLAVE_DEL_BORRADOR)).toBeNull();
    expect(x.hecho).toEqual([]);
  });

  it("con la bandera de las campañas con Google apagada la línea no promete Google", async () => {
    const x = armar();
    const p = nuevoPanel(x.m);
    await eligiendo(x, p, deCuentas());
    expect(texto(p, "#cpo-h")).toBe("Esta campaña ya no se activa sola");
    expect(texto(p, "#cpo-linea")).toBe("Esta campaña ya no se activa sola.");
    expect(principales(p).map((b) => b.textContent)).toEqual(["Armarla de nuevo"]);
  });

  it("con solo la bandera de las campañas con Google prendida la línea tampoco promete Google", async () => {
    vi.stubEnv("VITE_CAMPANAS_CON_GOOGLE", "1");
    const x = armar();
    const p = nuevoPanel(x.m);
    await eligiendo(x, p, deCuentas());
    expect(texto(p, "#cpo-h")).toBe("Esta campaña ya no se activa sola");
    expect(texto(p, "#cpo-linea")).toBe("Esta campaña ya no se activa sola.");
    expect(principales(p).map((b) => b.textContent)).toEqual(["Armarla de nuevo"]);
  });

  it("el borrador guardado se retoma con el aviso y no se borra solo: quien organiza decide", async () => {
    const x = armar();
    x.m.almacen.setItem(CLAVE_DEL_BORRADOR, deCuentas());
    const p = nuevoPanel(x.m);
    await suelta(10);
    expect(vistaDe(p)).toBe("previa");
    expect(texto(p, "#cpo-h")).toBe("Esta campaña ya no se activa sola");
    expect(x.m.almacen.getItem(CLAVE_DEL_BORRADOR)).not.toBeNull();
  });
});

describe("un borrador de cuentas sin poder ver la red", () => {
  it("dice lo de siempre sin conexión y no que no se abre: con la red de vuelta y pagada, se activa", async () => {
    const x = armar({ tipo: "sin-consulta" });
    const p = nuevoPanel(x.m);
    await eligiendo(x, p, deCuentas());
    expect(vistaDe(p)).toBe("previa");
    expect(texto(p, "#cpo-h")).toBe("Sin conexión");
    expect(texto(p, "#cpo-linea")).toBe("No pudimos ver si ya se pagó.");
    expect(botonesDe(p)).not.toContain("Armarla de nuevo");
    expect(botonesDe(p).join("|")).not.toMatch(/Pagar|Cargar/);
    expect(principales(p).map((b) => b.textContent)).toEqual(["Volver a mirar"]);
    // Ya estaba pagada (una que ya se activó y vuelve para crear su sala): al volver a mirar con la red de vuelta, se activa.
    x.red = { tipo: "pagada", suma: d(1.9) };
    boton(p, "Volver a mirar").click();
    await vi.waitFor(() => expect(vistaDe(p)).toBe("abierta"));
    expect(x.hecho).toEqual(["activar"]);
  });

  it("con la red de vuelta y sin pagar, recién ahí dice que no se abre, sin ofrecer pagar", async () => {
    const x = armar({ tipo: "sin-consulta" });
    const p = nuevoPanel(x.m);
    await eligiendo(x, p, deCuentas());
    expect(texto(p, "#cpo-h")).toBe("Sin conexión");
    x.red = { tipo: "no-pagada", suma: 0n };
    boton(p, "Volver a mirar").click();
    await vi.waitFor(() => expect(texto(p, "#cpo-h")).toBe("Esta campaña ya no se activa sola"));
    expect(botonesDe(p).join("|")).not.toMatch(/Pagar|Cargar/);
    expect(x.hecho).toEqual([]);
  });
});

describe("un borrador de cuentas ya pagado", () => {
  const pagada: LecturaDeComision = { tipo: "pagada", suma: d(1.9) };

  it("una que ya se activó y vuelve para crear su sala se activa como siempre, sin pedir pagar", async () => {
    const x = armar(pagada);
    const p = nuevoPanel(x.m);
    await eligiendo(x, p, deCuentas());
    await vi.waitFor(() => expect(vistaDe(p)).toBe("abierta"));
    expect(x.hecho).toEqual(["activar"]);
  });

  it("si la sala igual dice cuentas-con-dolares, el pago está a salvo con el correo y la nota, y no suelta el borrador", async () => {
    const x = armar(pagada);
    x.respuestas.push({ ok: false, motivo: "cuentas-con-dolares" });
    x.m.almacen.setItem(CLAVE_DEL_BORRADOR, deCuentas());
    const p = nuevoPanel(x.m);
    await suelta(10);
    await vi.waitFor(() => expect(texto(p, "#cpo-h")).toBe("Esta campaña ya no se activa sola"));
    expect(texto(p, "#cpo-linea")).toBe(`Tu pago está a salvo. Escribinos a hola@tinkazo.app con el código ${NOTA}.`);
    expect(principales(p).map((b) => b.textContent)).toEqual(["Escribir a Tinkazo"]);
    expect(botonesDe(p)).not.toContain("Armarla de nuevo");
    expect(botonesDe(p).join("|")).not.toMatch(/Pagar|Probar de nuevo/);
    await suelta(20);
    expect(x.hecho).toEqual(["activar"]);
    // Escribir a Tinkazo abre un correo con el evento y la nota, y el borrador que identifica el pago se queda.
    boton(p, "Escribir a Tinkazo").click();
    expect(x.irA).toEqual([`mailto:hola@tinkazo.app?subject=${encodeURIComponent(`${EVENTO} ${NOTA}`)}`]);
    expect(x.m.almacen.getItem(CLAVE_DEL_BORRADOR)).not.toBeNull();
  });
});

describe("un borrador de cuentas con una parte pagada antes del cambio", () => {
  it("dice cuánto llegó, que está a salvo y que no pague más, sin ofrecer pagar ni armarla de nuevo", async () => {
    const x = armar({ tipo: "no-pagada", suma: d(1) });
    x.m.almacen.setItem(CLAVE_DEL_BORRADOR, deCuentas());
    const p = nuevoPanel(x.m);
    await suelta(10);
    expect(vistaDe(p)).toBe("previa");
    expect(texto(p, "#cpo-h")).toBe("Esta campaña ya no se activa sola");
    expect(texto(p, "#cpo-linea")).toBe(
      `Ya pagaste 1,00 dólares digitales y están a salvo. No pagues más: escribinos a hola@tinkazo.app con el código ${NOTA}.`,
    );
    expect(principales(p).map((b) => b.textContent)).toEqual(["Escribir a Tinkazo"]);
    expect(botonesDe(p)).not.toContain("Armarla de nuevo");
    expect(botonesDe(p).join("|")).not.toMatch(/Pagar|Cargar/);
    expect(x.hecho).toEqual([]);
    boton(p, "Escribir a Tinkazo").click();
    expect(x.irA).toHaveLength(1);
    expect(x.irA[0]).toMatch(/^mailto:hola@tinkazo\.app\?subject=/);
    expect(x.m.almacen.getItem(CLAVE_DEL_BORRADOR)).not.toBeNull();
  });
});

describe("un borrador de personas con premios en dólares no cambia", () => {
  it("le pregunta a la sala, ofrece pagar y se activa al pagar", async () => {
    const x = armar();
    const p = nuevoPanel(x.m);
    await eligiendo(x, p, dePersonas());
    expect(x.preguntas).toBe(1);
    expect(texto(p, "#cpo-h")).not.toBe("Esta campaña ya no se activa sola");
    const pagar = principales(p).find((b) => (b.textContent ?? "").startsWith("Pagar"));
    expect(pagar).toBeDefined();
    pagar?.click();
    await vi.waitFor(() => expect(vistaDe(p)).toBe("abierta"));
    expect(x.hecho).toEqual(["pagar", "activar"]);
  });
});
