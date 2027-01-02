// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * El lugar del evento antes de cobrarlo, en el panel de quien organiza y con `VITE_PRECIO_EMPRESA` prendida: el botón de pagar sale
 * recién con el lugar apartado, un día lleno se dice antes y se cambia de un toque, y lo que ya se pagó nunca se paga otra vez. Con el
 * mundo de mentira de siempre, sin red y sin reloj real.
 */
vi.mock("./qr", () => ({ pintarQr: async () => true, precargarQr: async () => undefined }));

import { CLAVE_DEL_BORRADOR, CLAVE_DE_LA_CUENTA_DEL_BORRADOR, anotarDuenaDelBorrador, guardarBorrador, leerBorrador } from "../campana/borrador";
import { CENTAVO, notaDeLaComision } from "../campana/comision";
import { cuentaDePrueba } from "../campana/cuentas-de-prueba";
import type { LecturaDeComision } from "../campana/comision-red";
import { ANTICIPO_DE_LA_SALA_MS as EL_DE_LA_SALA } from "../../workers/sala/src/lugares-sql";
import { misCampanas, type CampanaDeCuenta, type ResultadoDeActivar } from "../sala/campana-org";
import { apartarLugar, puedeCambiarDeDia, soltarLugar, type ResultadoDeApartar } from "../sala/lugar";
import { type DepsDeComision, type PedidoDePagoDeComision, claveDeLaMarca } from "./campana-comision";
import { AHORA, boton, botones, campanaDeArchivo, cerrarTodos, mundo, nuevoPanel, principales, suelta, texto, vistaDe, type Mundo, type Panel } from "./campana-sala-mundo";
import { ANTICIPO_DE_LA_SALA_MS, sinSesionDeGoogle } from "./campana-sala";
import { correrElCierre, correrElDia, crearControlDeLugar, diasQueSirven } from "./campana-lugar";

const DIA = 86_400_000;
const d = (dolares: number): bigint => BigInt(Math.round(dolares * 100)) * CENTAVO;
const ORIGEN = cuentaDePrueba(5);
const CONFIG = { precio: d(2.4), personas: 300, cuenta: cuentaDePrueba(2), costo: d(0.5), cobros: cuentaDePrueba(1) };
const campana = (cambios: Record<string, unknown> = {}): Record<string, unknown> => campanaDeArchivo({ identidad: "persona", premios: ["1200000000"], anotadas: 0, ...cambios });
const corrida = (dias: number): Record<string, unknown> => correrElDia(campana(), "America/La_Paz", dias);

const LIBRE: ResultadoDeApartar = { ok: true, hastaMs: 0 };
/** Ya se activó y no abrió: abre a una sola hora. */
const ACTIVADO: ResultadoDeApartar = { ok: true, hastaMs: 0, activado: Number(campana().abre_ms) };
const USADO: ResultadoDeApartar = { ok: false, motivo: "evento-usado", dias: [] };

interface Noche {
  m: Mundo;
  pagos: PedidoDePagoDeComision[];
  /** Los textos con que se pidió lugar. */
  pedidos: Record<string, unknown>[];
  activaciones: Record<string, unknown>[];
  /** Lo que contesta la sala al pedir lugar, en orden. Sin nada, hay lugar por 15 minutos. */
  lugares: ResultadoDeApartar[];
  respuestas: ResultadoDeActivar[];
  /** Lo que la red ve pagado: sirve al evento con esa nota y a ningún otro. */
  pagadas: Set<string>;
  sesion: string | null;
  /** Lo que dice el proveedor sin token: `true` si la sesión terminó, `false` si todavía la está verificando. */
  perdida: boolean;
  /** Se corta justo después de mandar el pago. */
  corte: boolean;
  /** Los eventos que se le pidió a la sala que olvide, y a dónde se fue después. */
  soltados: string[];
  idas: string[];
  /** Desde cuándo se buscó el pago en la red, en segundos. */
  desdes: number[];
}

function armar(m: Mundo = mundo(), pagadas = new Set<string>()): Noche {
  m.cuenta = ORIGEN;
  const x: Noche = { m, pagos: [], pedidos: [], activaciones: [], lugares: [], respuestas: [], pagadas, sesion: "sesion", perdida: true, corte: false, soltados: [], idas: [], desdes: [] };
  m.deps.soltarLugar = async (p) => void x.soltados.push(p.evento);
  m.deps.ir = (a) => void x.idas.push(a);
  m.deps.cambiarDeCuenta = () => undefined;
  m.deps.comision = {
    comision: () => CONFIG,
    billetera: async () => "google",
    mirarRed: async (b): Promise<LecturaDeComision> => (x.desdes.push(b.desde), x.pagadas.has(b.nota) ? { tipo: "pagada", suma: d(10) } : { tipo: "no-pagada", suma: 0n }),
    saldo: async () => d(500),
    portero: async () => "atiende",
    pagar: async (p) => {
      x.pagos.push(p);
      p.alMandar("1001", "b".repeat(64));
      x.pagadas.add(p.nota);
      return x.corte ? { tipo: "en-curso", hasta: null } : { tipo: "listo", hash: "a".repeat(64) };
    },
    confirmar: async () => null,
    puedeVolverALista: async () => true,
    cargar: () => undefined,
    candado: (_n, f) => f(),
  };
  m.deps.salaLista = async () => true;
  m.deps.estadoParaCobrar = async () => ({ listas: true, evento: null });
  m.deps.sesion = async () => x.sesion;
  m.deps.sesionPerdida = () => x.perdida;
  m.deps.apartarLugar = async (p) => {
    x.pedidos.push(JSON.parse(p.texto) as Record<string, unknown>);
    return x.lugares.shift() ?? { ok: true, hastaMs: m.ahora + 15 * 60_000 };
  };
  m.deps.puedeCambiarDeDia = async () => LIBRE;
  m.deps.activar = async (p) => {
    const datos = JSON.parse(p.texto) as Record<string, unknown>;
    x.activaciones.push(datos);
    const dada = x.respuestas.shift();
    if (dada) return dada;
    if (!x.pagadas.has(notaDeLaComision(String(datos.evento)))) return { ok: false, motivo: "no-pagada" };
    return { ok: true, archivo: { texto: p.texto, firma: "F".repeat(86) }, evento: String(datos.evento), organizadora: ORIGEN };
  };
  return x;
}

const lleno = (...dias: number[]): ResultadoDeApartar => ({ ok: false, motivo: "sin-lugar", dias });
const textosDe = (p: Panel): string[] => botones(p).map((b) => (b.textContent ?? "").trim());
const deNuevo = async (p: Panel, listo: () => boolean): Promise<void> => {
  await vi.waitFor(() => expect(listo(), `${texto(p, "#cpo-h")} | ${textosDe(p).join(" | ")}`).toBe(true), { timeout: 10_000 });
};
const conPagar = (p: Panel): boolean => textosDe(p).some((x) => x.startsWith("Pagar "));

async function abrir(x: Noche, borrador: Record<string, unknown> = campana()): Promise<Panel> {
  if (leerBorrador(x.m.almacen, ORIGEN) === null) guardarBorrador(x.m.almacen, JSON.stringify(borrador));
  const p = nuevoPanel(x.m);
  await suelta(8);
  return p;
}

beforeEach(() => vi.stubEnv("VITE_PRECIO_EMPRESA", "1"));
afterEach(() => {
  cerrarTodos();
  vi.unstubAllEnvs();
  document.body.innerHTML = "";
});

describe("mirar antes de cobrar", () => {
  it("el botón de pagar sale recién cuando el lugar es suyo", async () => {
    const x = armar();
    let soltar: (r: ResultadoDeApartar) => void = () => undefined;
    x.m.deps.apartarLugar = () => new Promise((r) => (soltar = r));
    const p = await abrir(x);
    await deNuevo(p, () => texto(p, "#cpo-h") === "Un momento…");
    await suelta(10);
    expect(conPagar(p)).toBe(false);
    soltar({ ok: true, hastaMs: x.m.ahora + 900_000 });
    await deNuevo(p, () => conPagar(p));
    expect(principales(p)).toHaveLength(1);
  });

  it("un día lleno se dice antes de pagar, con otros para elegir de un toque, y el evento es el mismo", async () => {
    const x = armar();
    x.lugares = [lleno(1, 3, 4, 5)];
    const p = await abrir(x);
    await deNuevo(p, () => texto(p, "#cpo-h") === "Ese día ya no queda lugar");
    expect(conPagar(p)).toBe(false);
    expect(principales(p)).toHaveLength(1);
    const dias = textosDe(p).filter((t) => t.startsWith("Pasarlo al"));
    expect(dias).toEqual(["Pasarlo al domingo 22 de noviembre", "Pasarlo al martes 24 de noviembre", "Pasarlo al miércoles 25 de noviembre"]);
    // En una pantalla chica los botones no quedan pegados abajo, tapando por qué hay que elegir.
    expect(p.raiz.hasAttribute("data-dias")).toBe(true);
    boton(p, "Pasarlo al martes 24 de noviembre").click();
    await deNuevo(p, () => conPagar(p));
    expect(p.raiz.hasAttribute("data-dias")).toBe(false);
    expect(x.pagos).toHaveLength(0);
    const [antes, despues] = x.pedidos;
    expect(despues?.evento).toBe(antes?.evento);
    expect(Number(despues?.abre_ms) - Number(antes?.abre_ms)).toBe(3 * DIA);
    // Recargar no vuelve al día de antes.
    expect(JSON.parse(leerBorrador(x.m.almacen, ORIGEN) ?? "{}")).toMatchObject({ abre_ms: despues?.abre_ms });
  });

  it("si lo apartado venció mientras miraba, al tocar Pagar se pide de nuevo, y sin lugar no sale ningún pago", async () => {
    const x = armar();
    const p = await abrir(x);
    await deNuevo(p, () => conPagar(p));
    x.m.ahora += 14 * 60_000;
    x.lugares = [lleno(2)];
    principales(p)[0]?.click();
    await deNuevo(p, () => texto(p, "#cpo-h") === "Ese día ya no queda lugar");
    expect(x.pagos).toHaveLength(0);
  });

  it("con el día lleno se puede probar de nuevo sin mover el evento: un lugar que no se pagó se suelta en minutos", async () => {
    const x = armar();
    x.lugares = [lleno(1, 2)];
    const p = await abrir(x);
    await deNuevo(p, () => texto(p, "#cpo-h") === "Ese día ya no queda lugar");
    expect(textosDe(p).filter((t) => t === "Probar de nuevo")).toHaveLength(1);
    expect(principales(p).map((b) => b.textContent)).toEqual(["Pasarlo al domingo 22 de noviembre"]);
    boton(p, "Probar de nuevo").click();
    await deNuevo(p, () => conPagar(p));
    expect(x.pedidos.map((e) => e.abre_ms)).toEqual([x.pedidos[0]?.abre_ms, x.pedidos[0]?.abre_ms]);
    cerrarTodos();
    // Sin ningún otro día es la principal, y no se repite.
    const y = armar();
    y.lugares = [lleno()];
    const q = await abrir(y);
    await deNuevo(q, () => texto(q, "#cpo-h") === "Ese día ya no queda lugar");
    expect(textosDe(q).filter((t) => t === "Probar de nuevo")).toHaveLength(1);
  });

  it("sin poder ver si hay lugar no se cobra, y se prueba de nuevo", async () => {
    const x = armar();
    x.lugares = [{ ok: false, motivo: "red", dias: [] }];
    const p = await abrir(x);
    await deNuevo(p, () => texto(p, "#cpo-h") === "Sin conexión");
    expect(conPagar(p)).toBe(false);
    boton(p, "Probar de nuevo").click();
    await deNuevo(p, () => conPagar(p));
  });

  it("con la sesión vencida pide entrar ahí mismo, y al volver sigue", async () => {
    const x = armar();
    x.sesion = null;
    x.m.deps.entrar = () => {
      x.sesion = "sesion";
      document.dispatchEvent(new Event("tinkazo:sesion"));
    };
    const p = await abrir(x);
    await deNuevo(p, () => texto(p, "#cpo-h") === "Entrá de nuevo con Google");
    expect(x.pedidos).toHaveLength(0);
    boton(p, "Entrar con Google").click();
    await deNuevo(p, () => conPagar(p));
  });

  it("con la sesión abierta y todavía sin verificar no dice que venció: se prueba de nuevo, sin entrar otra vez", async () => {
    const x = armar();
    x.sesion = null;
    x.perdida = false;
    const p = await abrir(x);
    await deNuevo(p, () => texto(p, "#cpo-h") === "Sin conexión");
    expect(textosDe(p)).not.toContain("Entrar con Google");
    x.sesion = "sesion";
    boton(p, "Probar de nuevo").click();
    await deNuevo(p, () => conPagar(p));
  });

  it("si la parte que mira el lugar no baja, ofrece volver a cargar: probar de nuevo fallaría siempre", async () => {
    vi.doMock("./campana-lugar", () => Promise.reject(new Error("no bajó")));
    vi.resetModules();
    try {
      const x = armar();
      const recargar = vi.fn();
      x.m.deps.recargar = recargar;
      const p = await abrir(x);
      await deNuevo(p, () => texto(p, "#cpo-h") === "Sin conexión");
      expect(textosDe(p)).not.toContain("Probar de nuevo");
      boton(p, "Volver a cargar").click();
      expect(recargar).toHaveBeenCalledTimes(1);
      expect(conPagar(p)).toBe(false);
    } finally {
      vi.doUnmock("./campana-lugar");
      vi.resetModules();
    }
  });

  it("si el cierre pasó con la página abierta no se paga, aunque el lugar siga apartado: se sigue un rato más o se elige otro día", async () => {
    const x = armar();
    const p = await abrir(x, campana({ cierra_ms: AHORA + 5 * 60_000 }));
    await deNuevo(p, () => conPagar(p));
    x.m.ahora += 6 * 60_000;
    principales(p)[0]?.click();
    await deNuevo(p, () => texto(p, "#cpo-h") === "Esa hora ya pasó");
    expect(x.pagos).toHaveLength(0);
    expect(principales(p).map((b) => b.textContent)).toEqual([expect.stringMatching(/^Seguir hasta las \d\d:\d\d$/)]);
    expect(textosDe(p).filter((t) => t.startsWith("Pasarlo al"))).toHaveLength(2);
    principales(p)[0]?.click();
    await deNuevo(p, () => conPagar(p));
    expect(x.pedidos.map((e) => e.evento)).toEqual(["evento-uno", "evento-uno"]);
    // La misma hora de abrir, y al menos una hora más para anotarse.
    expect(x.pedidos[1]?.abre_ms).toBe(x.pedidos[0]?.abre_ms);
    expect(Number(x.pedidos[1]?.cierra_ms) - x.m.ahora).toBeGreaterThanOrEqual(3_600_000);
  });

  it("si al tocar Pagar la sala dice que el evento ya se usó, queda dicho y no se paga", async () => {
    const x = armar();
    const p = await abrir(x);
    await deNuevo(p, () => conPagar(p));
    x.m.ahora += 14 * 60_000;
    x.lugares = [USADO];
    principales(p)[0]?.click();
    await deNuevo(p, () => vistaDe(p) === "elegir");
    await suelta(20);
    expect(texto(p, "#cpo-aviso")).toContain("Este evento ya se usó.");
    expect(x.pagos).toHaveLength(0);
  });

  it("si ya se activó con otra hora se dice antes de cobrar, con el código para escribir y el botón que lleva a la que vale", async () => {
    const x = armar();
    conTus(x, [filaDe("evento-uno", { estado: "activada" })], false);
    x.lugares = [{ ok: false, motivo: "otra-hora", dias: [] }];
    const p = await abrir(x);
    await deNuevo(p, () => texto(p, "#cpo-h") === "Esta campaña ya se activó con otro horario");
    expect(conPagar(p)).toBe(false);
    expect(p.raiz.textContent).toContain(notaDeLaComision("evento-uno"));
    boton(p, "Escribir a Tinkazo").click();
    expect(x.idas).toHaveLength(1);
    expect(new URL(x.idas[0] ?? "").protocol).toBe("mailto:");
    boton(p, "Ver tus campañas").click();
    await deNuevo(p, () => vistaDe(p) === "tus");
    expect(filasALaVista(p)).toEqual(["evento-uno"]);
    expect(x.pagos).toHaveLength(0);
  });
});

describe("el día pasa antes de tener el lugar", () => {
  it("se elige otro, y no se ofrece armarlo de nuevo", async () => {
    const x = armar();
    x.lugares = [{ ok: false, motivo: "red", dias: [] }, { ok: false, motivo: "forma", dias: [] }];
    const p = await abrir(x, campana({ cierra_ms: AHORA + 5 * 60_000 }));
    await deNuevo(p, () => texto(p, "#cpo-h") === "Sin conexión");
    x.m.ahora += 6 * 60_000;
    boton(p, "Probar de nuevo").click();
    await deNuevo(p, () => texto(p, "#cpo-h") === "Esa hora ya pasó");
    expect(textosDe(p)).not.toContain("Armarla de nuevo");
    principales(p)[0]?.click();
    await deNuevo(p, () => conPagar(p));
    expect(x.pedidos.at(-1)?.evento).toBe("evento-uno");
  });
});

describe("lo pagado no se cobra otra vez", () => {
  it("el pago entró y la activación falló: volver a intentar, recargar u otro aparato usan ese pago", async () => {
    const x = armar();
    x.corte = true;
    x.respuestas = [{ ok: false, motivo: "acceso" }, { ok: false, motivo: "sin-respuesta" }];
    const p = await abrir(x);
    await deNuevo(p, () => conPagar(p));
    const b = principales(p)[0];
    b?.click();
    b?.click();
    await deNuevo(p, () => x.pagos.length === 1);
    // Se cerró la página con el pago en el aire. Al volver, la red ya lo ve: activa y no ofrece pagar.
    cerrarTodos();
    const otra = nuevoPanel(x.m);
    await deNuevo(otra, () => texto(otra, "#cpo-h") !== "" && x.activaciones.length === 1);
    expect(conPagar(otra)).toBe(false);
    cerrarTodos();
    // Otro aparato: sin nada guardado, lo encuentra en Tus campañas.
    const y = armar(mundo(), x.pagadas);
    y.m.red = "mainnet";
    const fila: CampanaDeCuenta = { evento: "evento-uno", empresa: "Casa Andina", zona: "America/La_Paz", abreMs: AHORA, cierraMs: AHORA + 3_600_000, sorteoMs: AHORA + 7_200_000, estado: "por-abrir", pagado: true };
    y.m.deps.tus = {
      alAbrir: () => true,
      listar: async () => ({ ok: true, campanas: [fila] }),
      recuperar: async () => ({ ok: true, estado: "por-abrir", texto: JSON.stringify(campana({ organizadora: ORIGEN })) }),
      armarSorteo: async () => true,
      ayuda: () => "",
    };
    const p2 = nuevoPanel(y.m);
    await deNuevo(p2, () => vistaDe(p2) === "tus");
    expect(p2.raiz.textContent).toContain("Evento del 21 de noviembre, sin abrir. Ya está pagado.");
    boton(p2, "Usar en esta compu").click();
    await deNuevo(p2, () => vistaDe(p2) === "abierta");
    expect([...x.pagos, ...y.pagos]).toHaveLength(1);
    // Lo pagado no espera ningún lugar: ya es suyo.
    expect(y.pedidos).toHaveLength(0);
  });

  it("al otro día, con el día pasado, elige otro y abre con el mismo pago", async () => {
    const x = armar();
    x.pagadas.add(notaDeLaComision("evento-uno"));
    x.m.ahora = AHORA + DIA + 3_600_000;
    const p = await abrir(x);
    await deNuevo(p, () => texto(p, "#cpo-h") === "Ese día ya pasó");
    expect(x.activaciones).toHaveLength(0);
    expect(principales(p)).toHaveLength(1);
    principales(p)[0]?.click();
    await deNuevo(p, () => x.activaciones.length > 0);
    expect(x.activaciones[0]).toMatchObject({ evento: "evento-uno" });
    expect(Number(x.activaciones[0]?.cierra_ms)).toBeGreaterThan(x.m.ahora);
    expect(x.pagos).toHaveLength(0);
  });
});

describe("uno armado antes del precio fijo, sin tamaño y pagado con el precio de antes", () => {
  it("al pasarlo de día sigue sin tamaño, guardado y al activarlo: no gana un tope que no tenía", async () => {
    const x = armar();
    if (!x.m.deps.comision) throw new Error("falta el cobro");
    Object.assign(x.m.deps.comision, {
      comision: () => ({ ...CONFIG, precio: d(6.99), personas: 250 }),
      evento: () => ({ precio: d(6.99), personas: 250 }),
      mirarRed: async (): Promise<LecturaDeComision> => ({ tipo: "pagada", suma: d(1.9) }),
    });
    x.pagadas.add(notaDeLaComision("evento-uno"));
    x.m.ahora = AHORA + DIA + 3_600_000;
    const p = await abrir(x);
    await deNuevo(p, () => texto(p, "#cpo-h") === "Ese día ya pasó");
    // Con el guardado a la vista: se borra recién al abrir la inscripción.
    x.respuestas = [{ ok: false, motivo: "limite" }];
    principales(p)[0]?.click();
    await deNuevo(p, () => x.activaciones.length > 0);
    expect(x.activaciones[0]).not.toHaveProperty("aforo");
    const guardado = JSON.parse(leerBorrador(x.m.almacen, ORIGEN) ?? "{}") as Record<string, unknown>;
    expect(guardado.evento).toBe("evento-uno");
    expect(guardado).not.toHaveProperty("aforo");
  });

  it("al seguirlo desde Tus campañas en otro aparato se guarda y se activa sin tamaño", async () => {
    const x = armar();
    if (!x.m.deps.comision) throw new Error("falta el cobro");
    Object.assign(x.m.deps.comision, {
      comision: () => ({ ...CONFIG, precio: d(6.99), personas: 250 }),
      evento: () => ({ precio: d(6.99), personas: 250 }),
      mirarRed: async (): Promise<LecturaDeComision> => ({ tipo: "pagada", suma: d(1.9) }),
    });
    x.pagadas.add(notaDeLaComision("evento-uno"));
    x.m.red = "mainnet";
    x.m.almacen.clear();
    const { aforo: _sin, ...deAntes } = campana({ organizadora: ORIGEN });
    const fila: CampanaDeCuenta = { evento: "evento-uno", empresa: "Casa Andina", zona: "America/La_Paz", abreMs: AHORA, cierraMs: AHORA + 3_600_000, sorteoMs: AHORA + 7_200_000, estado: "por-abrir", pagado: true };
    x.m.deps.tus = {
      alAbrir: () => true,
      listar: async () => ({ ok: true, campanas: [fila] }),
      recuperar: async () => ({ ok: true, estado: "por-abrir", texto: JSON.stringify(deAntes) }),
      armarSorteo: async () => true,
      ayuda: () => "",
    };
    // Con el guardado a la vista: se borra recién al abrir la inscripción.
    x.respuestas = [{ ok: false, motivo: "limite" }];
    const p = nuevoPanel(x.m);
    await deNuevo(p, () => vistaDe(p) === "tus");
    boton(p, "Usar en esta compu").click();
    await deNuevo(p, () => x.activaciones.length > 0);
    expect(x.activaciones[0]).not.toHaveProperty("aforo");
    const guardado = JSON.parse(leerBorrador(x.m.almacen, ORIGEN) ?? "{}") as Record<string, unknown>;
    expect(guardado.evento).toBe("evento-uno");
    expect(guardado).not.toHaveProperty("aforo");
  });
});

describe("el día pasa con la página abierta", () => {
  /** Pagado, y la sala no lo pudo abrir. */
  async function pagadoSinAbrir(): Promise<{ x: Noche; p: Panel }> {
    const x = armar();
    x.pagadas.add(notaDeLaComision("evento-uno"));
    x.respuestas = [{ ok: false, motivo: "limite" }];
    const p = await abrir(x);
    await deNuevo(p, () => x.activaciones.length === 1 && textosDe(p).includes("Probar de nuevo"));
    return { x, p };
  }
  const sigueElMismo = async (x: Noche, p: Panel): Promise<void> => {
    await deNuevo(p, () => texto(p, "#cpo-h") === "Ese día ya pasó");
    expect(textosDe(p)).not.toContain("Armarla de nuevo");
    expect(JSON.parse(leerBorrador(x.m.almacen, ORIGEN) ?? "{}")).toMatchObject({ evento: "evento-uno" });
    x.respuestas = [];
    principales(p)[0]?.click();
    await deNuevo(p, () => vistaDe(p) === "abierta" || texto(p, "#cpo-h") === "Tu campaña ya está activada");
    expect(x.activaciones.at(-1)).toMatchObject({ evento: "evento-uno" });
    expect(x.pagos).toHaveLength(0);
  };

  it("un evento pagado pasa a otro día sin intentar activarlo antes, y nunca se ofrece armarlo de nuevo", async () => {
    const { x, p } = await pagadoSinAbrir();
    x.m.ahora = AHORA + DIA;
    boton(p, "Probar de nuevo").click();
    await suelta(4);
    expect(x.activaciones).toHaveLength(1);
    await sigueElMismo(x, p);
  });

  it("con el reloj de esta compu atrasado lo dice la sala, y es lo mismo", async () => {
    const { x, p } = await pagadoSinAbrir();
    x.respuestas = [{ ok: false, motivo: "forma", campo: "cierra_ms" }];
    boton(p, "Probar de nuevo").click();
    await sigueElMismo(x, p);
  });

  it("uno pagado con otra billetera puesta pide entrar con Google: probar de nuevo fallaría siempre", async () => {
    // La billetera del navegador no tiene sesión de Google que esperar, y la del proveedor sabe decir si la suya terminó.
    expect(sinSesionDeGoogle({ address: ORIGEN })).toBe(true);
    expect(sinSesionDeGoogle({ sesionPerdida: () => true })).toBe(true);
    expect(sinSesionDeGoogle({ sesionPerdida: () => false })).toBe(false);
    expect(sinSesionDeGoogle(null)).toBe(false);
    const { x, p } = await pagadoSinAbrir();
    x.sesion = null;
    x.perdida = sinSesionDeGoogle({ address: ORIGEN });
    boton(p, "Probar de nuevo").click();
    await deNuevo(p, () => textosDe(p).includes("Entrar con Google"));
    expect(textosDe(p)).not.toContain("Probar de nuevo");
  });

  it("sin la sesión verificada todavía, uno pagado prueba de nuevo en lugar de pedir entrar", async () => {
    const { x, p } = await pagadoSinAbrir();
    x.sesion = null;
    x.perdida = false;
    boton(p, "Probar de nuevo").click();
    await suelta(6);
    expect(textosDe(p)).toContain("Probar de nuevo");
    expect(textosDe(p)).not.toContain("Entrar con Google");
  });
});

describe("uno pagado y ya activado al que se le pasó el cierre sin abrir", () => {
  async function abrirDespues(pasaron: number): Promise<{ x: Noche; p: Panel }> {
    const x = armar();
    x.pagadas.add(notaDeLaComision("evento-uno"));
    x.m.ahora = AHORA + pasaron;
    x.m.deps.puedeCambiarDeDia = async () => ACTIVADO;
    const p = await abrir(x);
    return { x, p };
  }

  it("sigue ese mismo rato con el mismo pago, y no se le ofrece otro día", async () => {
    const { x, p } = await abrirDespues(3 * 3_600_000);
    await deNuevo(p, () => texto(p, "#cpo-h") === "Esa hora ya pasó");
    expect(textosDe(p).some((t) => t.startsWith("Pasarlo al"))).toBe(false);
    principales(p)[0]?.click();
    await deNuevo(p, () => vistaDe(p) === "abierta");
    expect(x.activaciones).toHaveLength(1);
    expect(x.activaciones[0]).toMatchObject({ evento: "evento-uno", abre_ms: campana().abre_ms });
    expect(x.pagos).toHaveLength(0);
  });

  it("en la última de las doce horas todavía abre, por lo que queda", async () => {
    const { x, p } = await abrirDespues(Number(campana().abre_ms) + 11.5 * 3_600_000 - AHORA);
    await deNuevo(p, () => texto(p, "#cpo-h") === "Esa hora ya pasó");
    principales(p)[0]?.click();
    await deNuevo(p, () => vistaDe(p) === "abierta");
    const tope = Number(campana().abre_ms) + 12 * 3_600_000;
    expect(x.activaciones[0]).toMatchObject({ evento: "evento-uno", cierra_ms: tope, sorteo_ms: tope });
    expect(x.pagos).toHaveLength(0);
  });

  it("pasadas las doce horas no se ofrece lo que la sala no acepta: se escribe, con el código, y no se pierde", async () => {
    const { x, p } = await abrirDespues(DIA);
    await deNuevo(p, () => textosDe(p).includes("Escribir a Tinkazo"));
    expect(texto(p, "#cpo-h")).toBe("Ese día ya pasó");
    expect(textosDe(p).some((t) => /^(Pasarlo al|Seguir hasta|Armarla)/u.test(t))).toBe(false);
    expect(p.raiz.textContent).toContain(notaDeLaComision("evento-uno"));
    expect(leerBorrador(x.m.almacen, ORIGEN)).not.toBeNull();
    expect(x.activaciones).toHaveLength(0);
  });
});

describe("un borrador viejo de un evento que ya se hizo en otro aparato", () => {
  const seSolto = async (x: Noche, p: Panel): Promise<void> => {
    await deNuevo(p, () => vistaDe(p) === "elegir" && (texto(p, "#cpo-aviso") ?? "").startsWith("Este evento ya se usó."));
    expect(textosDe(p).some((t) => t.startsWith("Pasarlo al"))).toBe(false);
    expect(leerBorrador(x.m.almacen, ORIGEN)).toBeNull();
    expect(x.pagos).toHaveLength(0);
  };
  function pagadoAyer(): Noche {
    const x = armar();
    x.pagadas.add(notaDeLaComision("evento-uno"));
    x.m.ahora = AHORA + DIA;
    return x;
  }

  it("al abrir la página se le pregunta a la sala: se suelta y no ofrece otro día", async () => {
    const x = pagadoAyer();
    const preguntas: unknown[] = [];
    x.m.deps.puedeCambiarDeDia = async (q) => (preguntas.push(q), USADO);
    guardarBorrador(x.m.almacen, JSON.stringify(campana()));
    const p = nuevoPanel(x.m);
    // Ni por un momento se le ofrece otro día.
    const vistos = new Set<string>();
    const mirar = new MutationObserver(() => vistos.add(texto(p, "#cpo-h") ?? ""));
    mirar.observe(p.raiz, { subtree: true, childList: true, characterData: true, attributes: true });
    await seSolto(x, p);
    mirar.disconnect();
    expect(vistos.size).toBeGreaterThan(0);
    expect([...vistos]).not.toContain("Ese día ya pasó");
    expect(preguntas).toEqual([{ evento: "evento-uno", sesion: "sesion" }]);
    expect(x.activaciones).toHaveLength(0);
  });

  it("mientras la sala no contesta no se ofrece ningún día, y si dice que ya se usó se suelta", async () => {
    const x = pagadoAyer();
    let contestar: (r: ResultadoDeApartar) => void = () => undefined;
    x.m.deps.puedeCambiarDeDia = () => new Promise((r) => (contestar = r));
    const p = await abrir(x);
    await deNuevo(p, () => texto(p, "#cpo-h") === "Un momento…");
    await suelta(20);
    expect(textosDe(p).some((t) => t.startsWith("Pasarlo al"))).toBe(false);
    contestar(USADO);
    await seSolto(x, p);
  });

  it("si la página abrió antes de que volviera la sesión, se pregunta una vez cuando vuelve", async () => {
    const x = pagadoAyer();
    x.m.cuenta = null;
    const preguntas: string[] = [];
    x.m.deps.puedeCambiarDeDia = async (q) => (preguntas.push(q.evento), USADO);
    const p = await abrir(x);
    await deNuevo(p, () => textosDe(p).includes("Entrar con Google"));
    expect(textosDe(p).some((t) => t.startsWith("Pasarlo al"))).toBe(false);
    expect(preguntas).toEqual([]);
    x.m.cuenta = ORIGEN;
    document.dispatchEvent(new Event("tinkazo:sesion"));
    await seSolto(x, p);
    expect(preguntas).toEqual(["evento-uno"]);
  });

  it("si no se pudo preguntar tampoco se ofrece otro día: se prueba de nuevo, y con el sí se elige", async () => {
    const x = pagadoAyer();
    const respuestas: (() => Promise<ResultadoDeApartar>)[] = [async () => Promise.reject(new Error("corte")), async () => ({ ok: false, motivo: "red", dias: [] })];
    let preguntas = 0;
    x.m.deps.puedeCambiarDeDia = () => (preguntas++, respuestas.shift() ?? (async () => LIBRE))();
    const p = await abrir(x);
    await deNuevo(p, () => texto(p, "#cpo-h") === "Sin conexión");
    expect(textosDe(p).some((t) => t.startsWith("Pasarlo al"))).toBe(false);
    boton(p, "Probar de nuevo").click();
    await deNuevo(p, () => preguntas === 2 && texto(p, "#cpo-h") === "Sin conexión");
    boton(p, "Probar de nuevo").click();
    await deNuevo(p, () => texto(p, "#cpo-h") === "Ese día ya pasó");
    // Con la respuesta en la mano no se pregunta otra vez en cada dibujo.
    document.dispatchEvent(new Event("tinkazo:sesion"));
    await suelta(10);
    expect(preguntas).toBe(3);
  });

  it("si ya se activó para otro día, no pide escribir ni ofrece otra hora: se suelta y manda a Tus campañas", async () => {
    // Un rato después todavía se podría seguir con las horas viejas. Al otro día, ya no.
    for (const pasaron of [3 * 3_600_000, DIA]) {
      const x = armar();
      x.pagadas.add(notaDeLaComision("evento-uno"));
      x.m.ahora = AHORA + pasaron;
      x.m.deps.puedeCambiarDeDia = async () => ({ ok: true, hastaMs: 0, activado: Number(corrida(4).abre_ms) });
      conTus(x, [filaDe("evento-uno", { estado: "activada", abreMs: Number(corrida(4).abre_ms), cierraMs: Number(corrida(4).cierra_ms), sorteoMs: Number(corrida(4).sorteo_ms) })], false);
      const p = await abrir(x);
      await deNuevo(p, () => vistaDe(p) === "elegir" && texto(p, "#cpo-aviso") === "Este evento ya se activó con otro horario. Está en Tus campañas.");
      expect(textosDe(p)).toContain("Ver tus campañas");
      expect(textosDe(p).some((t) => /^(Pasarlo al|Seguir hasta|Escribir a)/u.test(t))).toBe(false);
      expect(leerBorrador(x.m.almacen, ORIGEN)).toBeNull();
      expect(x.activaciones).toHaveLength(0);
      cerrarTodos();
    }
  });

  it("uno que se devolvió no se cambia de día: se dice, y se arma de nuevo", async () => {
    const x = pagadoAyer();
    x.m.deps.puedeCambiarDeDia = async () => ({ ok: false, motivo: "evento-devuelto", dias: [] });
    const p = await abrir(x);
    await deNuevo(p, () => textosDe(p).includes("Armarla de nuevo"));
    expect(textosDe(p).some((t) => t.startsWith("Pasarlo al"))).toBe(false);
  });

  it("si recién lo dice al activarlo o al pedir su lugar, también se suelta", async () => {
    const x = pagadoAyer();
    x.respuestas = [{ ok: false, motivo: "evento-usado" }];
    const p = await abrir(x);
    await deNuevo(p, () => texto(p, "#cpo-h") === "Ese día ya pasó");
    principales(p)[0]?.click();
    await seSolto(x, p);
    expect(x.activaciones).toHaveLength(1);
    cerrarTodos();
    const y = armar();
    y.lugares = [{ ok: false, motivo: "evento-usado", dias: [] }];
    await seSolto(y, await abrir(y));
  });
});

describe("al abrir la página con el día pasado", () => {
  it("el que nadie pagó se descarta y se dice, como siempre", async () => {
    const x = armar();
    x.m.ahora = AHORA + DIA;
    const p = await abrir(x);
    await deNuevo(p, () => vistaDe(p) === "elegir" && texto(p, "#cpo-aviso") === "Esta campaña ya terminó.");
    expect(leerBorrador(x.m.almacen, ORIGEN)).toBeNull();
  });

  it.each([
    ["con una parte pagada", (x: Noche) => void (x.m.deps.comision = { ...(x.m.deps.comision as DepsDeComision), mirarRed: async () => ({ tipo: "no-pagada", suma: d(1) }) })],
    ["sin poder ver la red", (x: Noche) => void (x.m.deps.comision = { ...(x.m.deps.comision as DepsDeComision), mirarRed: async () => ({ tipo: "sin-consulta" }) })],
    ["con un pago que salió de esta compu", (x: Noche) => x.m.almacen.setItem(claveDeLaMarca("evento-uno"), "{}")],
  ])("%s se sigue: puede estar pagado", async (_caso, preparar) => {
    const x = armar();
    preparar(x);
    x.m.ahora = AHORA + DIA;
    const p = await abrir(x);
    await deNuevo(p, () => texto(p, "#cpo-h") === "Ese día ya pasó");
    expect(leerBorrador(x.m.almacen, ORIGEN)).not.toBeNull();
    // Dejarlo no le pide nada a la sala: no se sabe que esté sin pagar.
    boton(p, "Dejar esta campaña").click();
    await vi.waitFor(() => expect(x.idas).toEqual(["/"]));
    expect(x.soltados).toEqual([]);
  });

  it("con la red colgada no se queda esperando", async () => {
    const x = armar();
    x.m.deps.comision = { ...(x.m.deps.comision as DepsDeComision), mirarRed: () => new Promise(() => undefined) };
    x.m.ahora = AHORA + DIA;
    const p = await abrir(x);
    await vi.waitFor(() => expect(x.m.esperasEn()).toContain(x.m.ahora + 8_000));
    await x.m.correr(8_000);
    await deNuevo(p, () => texto(p, "#cpo-h") === "Ese día ya pasó");
  });
});

/** Tus campañas con estas filas, y lo que devuelve seguir la que se toque. */
function conTus(x: Noche, filas: CampanaDeCuenta[], alAbrir = true): void {
  x.m.red = "mainnet";
  x.m.deps.tus = {
    alAbrir: () => alAbrir,
    listar: async () => ({ ok: true, campanas: filas }),
    recuperar: async (_s, evento) => ({ ok: true, estado: "por-abrir", texto: JSON.stringify(campana({ evento, organizadora: ORIGEN })) }),
    armarSorteo: async () => true,
    ayuda: () => "",
  };
}
const filaDe = (evento: string, cambios: Partial<CampanaDeCuenta> = {}): CampanaDeCuenta => ({
  evento, empresa: `Casa ${evento}`, zona: "America/La_Paz", abreMs: AHORA, cierraMs: AHORA + 3_600_000, sorteoMs: AHORA + 7_200_000, estado: "por-abrir", ...cambios,
});
const filasALaVista = (p: Panel): string[] => [...p.raiz.querySelectorAll<HTMLElement>("#cpo-tus [data-evento].cpo-tus-fila")].map((li) => li.dataset.evento ?? "");

describe("Tus campañas con lo que no llegó a abrir", () => {
  it("lo pagado se ve siempre, antes de lo que solo se miró, y cada fila dice cuál es", async () => {
    const x = armar();
    const miradas = ["b1", "b2", "b3"].map((e) => filaDe(e, { pagado: false }));
    conTus(x, [...miradas, filaDe("a1", { estado: "activada" }), filaDe("a2", { estado: "activada" }), filaDe("a3", { estado: "activada" }), filaDe("pagado", { pagado: true })]);
    const p = nuevoPanel(x.m);
    await deNuevo(p, () => vistaDe(p) === "tus");
    expect(filasALaVista(p)).toEqual(["a1", "a2", "a3", "pagado", "b1", "b2", "b3"]);
    expect(p.raiz.textContent).toContain("Evento del 21 de noviembre, sin abrir. Ya está pagado.");
  });

  it("en otro aparato, el que se activó y nunca abrió lleva a escribir con el código de su pago, también días después", async () => {
    const x = armar();
    x.m.ahora = AHORA + 5 * DIA;
    x.m.deps.puedeCambiarDeDia = async () => ACTIVADO;
    conTus(x, [filaDe("evento-uno", { pagado: true })]);
    const p = nuevoPanel(x.m);
    await deNuevo(p, () => vistaDe(p) === "tus");
    boton(p, "Usar en esta compu").click();
    await deNuevo(p, () => textosDe(p).includes("Escribir a Tinkazo"));
    expect(p.raiz.textContent).toContain(notaDeLaComision("evento-uno"));
    expect(textosDe(p).some((t) => /^(Pasarlo al|Seguir hasta|Armarla)/u.test(t))).toBe(false);
    expect([x.pagos, x.activaciones]).toEqual([[], []]);
  });

  it("tres empezados y abandonados no tapan al cuarto, que puede estar pagado sin que la sala lo viera, y los del día pasado van al final", async () => {
    const x = armar();
    const viejo = { pagado: false, abreMs: AHORA - 3 * DIA, cierraMs: AHORA - 2 * DIA };
    conTus(x, [filaDe("v1", viejo), filaDe("v2", viejo), filaDe("v3", viejo), filaDe("cuarto", { pagado: false })], false);
    const p = nuevoPanel(x.m);
    await deNuevo(p, () => textosDe(p).includes("Ver tus campañas"));
    boton(p, "Ver tus campañas").click();
    await deNuevo(p, () => vistaDe(p) === "tus");
    expect(filasALaVista(p)).toEqual(["cuarto", "v1", "v2", "v3"]);
  });

  it("dejar uno sin pagar con el día pasado también lo borra de la sala", async () => {
    const x = armar();
    conTus(x, [filaDe("evento-uno", { pagado: false })], false);
    const p = nuevoPanel(x.m);
    await deNuevo(p, () => textosDe(p).includes("Ver tus campañas"));
    x.m.ahora = AHORA + DIA;
    boton(p, "Ver tus campañas").click();
    await deNuevo(p, () => vistaDe(p) === "tus");
    boton(p, "Usar en esta compu").click();
    await deNuevo(p, () => texto(p, "#cpo-h") === "Ese día ya pasó");
    boton(p, "Dejar esta campaña").click();
    await vi.waitFor(() => expect(x.idas).toEqual(["/"]));
    expect(x.soltados).toEqual(["evento-uno"]);
  });

  it("lo que solo se miró no trae la lista sola: sale si la persona la pide", async () => {
    const x = armar();
    conTus(x, [filaDe("b1", { pagado: false })]);
    // Al abrirse, el panel pide la lista solo. Hasta que esa búsqueda termina el botón está a la vista y apagado: un toque ahí no hace nada.
    const { listar } = x.m.deps.tus as NonNullable<typeof x.m.deps.tus>;
    let contestar: () => void = () => undefined;
    const demorada = vi.fn(async (sesion: string) => {
      await new Promise<void>((r) => (contestar = r));
      return listar(sesion);
    });
    x.m.deps.tus = { ...(x.m.deps.tus as NonNullable<typeof x.m.deps.tus>), listar: demorada };
    const p = nuevoPanel(x.m);
    await vi.waitFor(() => expect(demorada).toHaveBeenCalledTimes(1), { timeout: 10_000 });
    expect(boton(p, "Ver tus campañas").disabled).toBe(true);
    contestar();
    await deNuevo(p, () => !boton(p, "Ver tus campañas").disabled);
    expect(vistaDe(p)).toBe("elegir");
    x.m.deps.tus.listar = listar;
    boton(p, "Ver tus campañas").click();
    await deNuevo(p, () => vistaDe(p) === "tus");
    expect(p.raiz.textContent).toContain("Si ya lo pagaste, no se paga de nuevo.");
  });

  it.each(["consta", "sin poder ver"])("un pago que se cortó antes de que la sala lo viera trae la lista sola (%s)", async (que) => {
    const x = armar();
    x.pagadas.add(notaDeLaComision("b2"));
    if (que !== "consta") x.m.deps.comision = { ...(x.m.deps.comision as DepsDeComision), mirarRed: async () => ({ tipo: "sin-consulta" }) };
    conTus(x, [filaDe("b1", { pagado: false }), filaDe("b2", { pagado: false })]);
    const p = nuevoPanel(x.m);
    await deNuevo(p, () => vistaDe(p) === "tus");
    expect(filasALaVista(p).sort()).toEqual(["b1", "b2"]);
    expect(p.raiz.textContent).toContain("Si ya lo pagaste, no se paga de nuevo.");
  });

  it("ese pago trae la lista sola también si ya se le pasó el cierre: se puede seguir con otro día", async () => {
    const x = armar();
    x.pagadas.add(notaDeLaComision("b1"));
    conTus(x, [filaDe("b1", { pagado: false, abreMs: AHORA - 3 * DIA, cierraMs: AHORA - 2 * DIA })]);
    const p = nuevoPanel(x.m);
    await deNuevo(p, () => vistaDe(p) === "tus");
    expect(filasALaVista(p)).toEqual(["b1"]);
  });

  it("al dejarlo se mira la red de nuevo: uno que recién se pagó desde otro aparato queda en la sala", async () => {
    const x = armar();
    const p = await abrir(x);
    await deNuevo(p, () => conPagar(p));
    x.pagadas.add(notaDeLaComision("evento-uno"));
    boton(p, "Dejar esta campaña").click();
    await vi.waitFor(() => expect(x.idas).toEqual(["/"]));
    expect(x.soltados).toEqual([]);
  });

  it("dejar uno sin pagar lo borra también de la sala, y recién después se va", async () => {
    const x = armar();
    const p = await abrir(x);
    await deNuevo(p, () => conPagar(p));
    boton(p, "Dejar esta campaña").click();
    await vi.waitFor(() => expect(x.idas).toEqual(["/"]));
    expect(x.soltados).toEqual(["evento-uno"]);
    expect(leerBorrador(x.m.almacen, ORIGEN)).toBeNull();
  });

  it("dejar uno pagado no le pide nada a la sala, y una sala que no contesta no retiene a nadie", async () => {
    const x = armar();
    x.pagadas.add(notaDeLaComision("evento-uno"));
    x.respuestas = [{ ok: false, motivo: "sin-fondos" }];
    const p = await abrir(x);
    await deNuevo(p, () => x.activaciones.length === 1 && textosDe(p).includes("Dejar esta campaña"));
    boton(p, "Dejar esta campaña").click();
    await vi.waitFor(() => expect(x.idas).toEqual(["/"]));
    expect(x.soltados).toEqual([]);
    cerrarTodos();
    const y = armar();
    y.m.deps.soltarLugar = () => new Promise<void>(() => undefined);
    const q = await abrir(y);
    await deNuevo(q, () => conPagar(q));
    boton(q, "Dejar esta campaña").click();
    await y.m.correr(2_000);
    await vi.waitFor(() => expect(y.idas).toEqual(["/"]));
  });
});

describe("seguir un evento con otro borrador guardado", () => {
  const OTRA = cuentaDePrueba(6);
  it.each([
    ["de otra cuenta", OTRA],
    ["de la misma", ORIGEN],
    ["que todavía no es de nadie", null],
  ])("el guardado %s queda como estaba, al cambiar de día y al abrir la sala", async (_caso, duena) => {
    const x = armar();
    // Uno que cierra dentro de un mes: el panel lo guarda sin tomarlo, y la lista se puede ver.
    const guardado = JSON.stringify({ ...corrida(30), evento: "el-otro" });
    guardarBorrador(x.m.almacen, guardado);
    if (duena !== null) anotarDuenaDelBorrador(x.m.almacen, duena);
    conTus(x, [filaDe("evento-uno", { pagado: true })]);
    const p = nuevoPanel(x.m);
    await deNuevo(p, () => vistaDe(p) === "tus");
    x.pagadas.add(notaDeLaComision("evento-uno"));
    x.m.ahora = AHORA + DIA;
    boton(p, "Usar en esta compu").click();
    await deNuevo(p, () => texto(p, "#cpo-h") === "Ese día ya pasó");
    // Un aviso de la misma cuenta no lo saca de la pantalla.
    document.dispatchEvent(new Event("tinkazo:sesion"));
    expect(texto(p, "#cpo-h")).toBe("Ese día ya pasó");
    principales(p)[0]?.click();
    await deNuevo(p, () => x.activaciones.length > 0);
    await suelta(20);
    expect(x.m.almacen.getItem(CLAVE_DEL_BORRADOR)).toBe(guardado);
    expect(x.m.almacen.getItem(CLAVE_DE_LA_CUENTA_DEL_BORRADOR)).toBe(duena);
    expect(x.pagos).toHaveLength(0);
  });

  it("con otra cuenta, lo que se trajo sale de la vista", async () => {
    const x = armar();
    conTus(x, [filaDe("evento-uno", { pagado: true })]);
    const p = nuevoPanel(x.m);
    await deNuevo(p, () => vistaDe(p) === "tus");
    boton(p, "Usar en esta compu").click();
    await deNuevo(p, () => vistaDe(p) === "previa");
    x.m.cuenta = OTRA;
    document.dispatchEvent(new Event("tinkazo:sesion"));
    expect(vistaDe(p)).toBe("elegir");
    expect(leerBorrador(x.m.almacen, OTRA)).toBeNull();
  });
});

describe("no hay lugar para otro evento pagado, y la sala sabe de este", () => {
  const SIN_LUGAR = "Falta un paso de nuestro lado";
  const YA_PAGADO: ResultadoDeApartar = { ok: true, hastaMs: AHORA + 900_000, pagado: true };
  const activa: ResultadoDeActivar = { ok: true, archivo: { texto: JSON.stringify(campana({ organizadora: ORIGEN })), firma: "F".repeat(86) }, evento: "evento-uno", organizadora: ORIGEN };
  /** Cada pantalla que se vio, en orden y sin repetir la de recién. */
  function mirarTitulos(p: Panel): string[] {
    const vistos: string[] = [];
    const anotar = (): void => {
      const t = texto(p, "#cpo-h") ?? "";
      if (vistos.at(-1) !== t) vistos.push(t);
    };
    new MutationObserver(anotar).observe(p.raiz, { subtree: true, childList: true, characterData: true });
    return vistos;
  }
  const abrirSinLugar = async (x: Noche): Promise<{ p: Panel; vistos: string[] }> => {
    x.m.deps.salaLista = async () => "sin-lugar";
    guardarBorrador(x.m.almacen, JSON.stringify(campana()));
    const p = nuevoPanel(x.m);
    return { p, vistos: mirarTitulos(p) };
  };

  it("uno que la sala ya vio pagado sigue y abre, sin pasar por esa pantalla ni pagar otra vez", async () => {
    const x = armar();
    x.lugares = [YA_PAGADO];
    x.respuestas = [activa];
    const { p, vistos } = await abrirSinLugar(x);
    await deNuevo(p, () => vistaDe(p) === "abierta");
    expect(vistos).not.toContain(SIN_LUGAR);
    expect(x.pagos).toHaveLength(0);
    expect(x.idas).toEqual([]);
  });

  it.each([["lleno", lleno(1, 2)], ["sin respuesta", { ok: false, motivo: "red", dias: [] }], ["con lugar", undefined]] as const)("con su día %s sale una sola pantalla, y no ofrece otro día ni pagar", async (_que, dice) => {
    const x = armar();
    if (dice !== undefined) x.lugares = [dice as ResultadoDeApartar];
    const { p, vistos } = await abrirSinLugar(x);
    await deNuevo(p, () => texto(p, "#cpo-h") === SIN_LUGAR);
    await suelta(20);
    expect(texto(p, "#cpo-h")).toBe(SIN_LUGAR);
    expect(vistos).not.toContain("Ese día ya no queda lugar");
    expect(vistos).not.toContain("Sin conexión");
    expect(textosDe(p).some((t) => t.startsWith("Pasarlo al") || t.startsWith("Pagar "))).toBe(false);
    expect(principales(p).map((b) => b.textContent)).toEqual(["Escribir a Tinkazo"]);
  });

  it("si la sala no había contestado, probar de nuevo también le pregunta a ella", async () => {
    const x = armar();
    x.lugares = [{ ok: false, motivo: "red", dias: [] }, YA_PAGADO];
    x.respuestas = [activa];
    const { p } = await abrirSinLugar(x);
    await deNuevo(p, () => texto(p, "#cpo-h") === SIN_LUGAR);
    boton(p, "Probar de nuevo").click();
    await deNuevo(p, () => vistaDe(p) === "abierta");
    expect(x.pagos).toHaveLength(0);
  });

  it("uno devuelto, o de una sesión que venció, lo dice: no es que falte lugar", async () => {
    for (const [motivo, boton1] of [["evento-devuelto", "Armarla de nuevo"], ["sesion", "Entrar con Google"]] as const) {
      const x = armar();
      x.lugares = [{ ok: false, motivo, dias: [] }];
      const { p } = await abrirSinLugar(x);
      await deNuevo(p, () => textosDe(p).includes(boton1));
      expect(texto(p, "#cpo-h")).not.toBe(SIN_LUGAR);
      cerrarTodos();
    }
  });

  it("apagado no se le pregunta nada a la sala por el lugar", async () => {
    vi.stubEnv("VITE_PRECIO_EMPRESA", "0");
    const x = armar();
    const { p } = await abrirSinLugar(x);
    await deNuevo(p, () => texto(p, "#cpo-h") === SIN_LUGAR);
    expect(x.pedidos).toHaveLength(0);
  });
});

describe("lo que la sala ya vio pagado", () => {
  it("no se ofrece pagar aunque la red ya no lo muestre: se activa solo", async () => {
    const x = armar();
    x.lugares = [{ ok: true, hastaMs: AHORA + 900_000, pagado: true }];
    x.respuestas = [{ ok: true, archivo: { texto: JSON.stringify(campana({ organizadora: ORIGEN })), firma: "F".repeat(86) }, evento: "evento-uno", organizadora: ORIGEN }];
    const p = await abrir(x);
    await deNuevo(p, () => vistaDe(p) === "abierta");
    expect(x.pagos).toHaveLength(0);
  });

  it("si lo dice recién al tocar Pagar, ese toque no manda ningún pago", async () => {
    const x = armar();
    const p = await abrir(x);
    await deNuevo(p, () => conPagar(p));
    x.m.ahora += 14 * 60_000;
    x.lugares = [{ ok: true, hastaMs: x.m.ahora + 900_000, pagado: true }];
    x.respuestas = [{ ok: true, archivo: { texto: JSON.stringify(campana({ organizadora: ORIGEN })), firma: "F".repeat(86) }, evento: "evento-uno", organizadora: ORIGEN }];
    principales(p)[0]?.click();
    await deNuevo(p, () => vistaDe(p) === "abierta");
    expect(x.pagos).toHaveLength(0);
  });

  it("si el cobro vuelve a empezar de cero, no se paga por el atajo de lo apartado ni se ofrece el pago", async () => {
    let avisos = 0;
    const nada = (): void => undefined;
    const c = crearControlDeLugar({
      apartar: async () => ({ ok: true, hastaMs: AHORA + 900_000, pagado: true }), puedeCambiarDeDia: async () => LIBRE,
      sesion: async () => "sesion", sesionPerdida: () => false, cuenta: () => ORIGEN, ahora: () => AHORA, idioma: () => "es", tx: (k) => k,
      entrar: nada, armar: nada, escribir: nada, seguirCon: nada, alCambiar: nada, yaPagado: () => void avisos++, yaUsado: nada, otraHora: nada,
    });
    const horas = { abreMs: AHORA, cierraMs: AHORA + 3_600_000, zona: "America/La_Paz" };
    c.antesDelPago(campana(), horas);
    expect(await c.confirmar(campana())).toBe(false);
    const antes = avisos;
    // El panel solo vuelve a preguntar si el cobro no sabe que está pagado: se le dice otra vez, y en su lugar no va el pago.
    expect(c.antesDelPago(campana(), horas)).not.toBeNull();
    await suelta(2);
    expect(avisos).toBe(antes + 1);
    expect(await c.confirmar(campana())).toBe(false);
  });

  it("pasado a otro día, el pago se busca en los últimos 30 días y no desde el día nuevo", async () => {
    const x = armar();
    // Con una parte pagada: uno que nadie pagó no se retoma solo.
    x.m.deps.comision = { ...(x.m.deps.comision as DepsDeComision), mirarRed: async (b) => (x.desdes.push(b.desde), { tipo: "no-pagada", suma: d(0.5) }) };
    x.m.ahora = AHORA + 20 * DIA;
    const p = await abrir(x);
    await deNuevo(p, () => texto(p, "#cpo-h") === "Ese día ya pasó");
    principales(p)[0]?.click();
    await deNuevo(p, () => conPagar(p));
    expect(x.desdes.at(-1)).toBe(Math.floor(x.m.ahora / 1000) - 30 * 86_400);
  });
});

describe("apagado, como hoy", () => {
  it("no pide lugar, y un evento con el día pasado ya terminó", async () => {
    vi.stubEnv("VITE_PRECIO_EMPRESA", "0");
    const x = armar();
    const p = await abrir(x);
    await deNuevo(p, () => conPagar(p));
    expect(x.pedidos).toHaveLength(0);
    cerrarTodos();
    x.m.ahora = AHORA + 2 * DIA;
    const otro = nuevoPanel(x.m);
    await deNuevo(otro, () => vistaDe(otro) === "elegir" && texto(otro, "#cpo-aviso") === "Esta campaña ya terminó.");
    expect(leerBorrador(x.m.almacen, ORIGEN)).toBeNull();
  });
});

describe("las cuentas del día", () => {
  it("la sala cuenta el lugar en el mismo día en que el panel la crea", () => expect(EL_DE_LA_SALA).toBe(ANTICIPO_DE_LA_SALA_MS));

  it("correr el día deja la misma hora del reloj, también cuando cambia el horario", () => {
    const abre = Date.UTC(2026, 9, 31, 22);
    const c = correrElDia({ evento: "x", abre_ms: abre, otra: 1 }, "America/New_York", 2);
    expect(c).toEqual({ evento: "x", abre_ms: abre + 2 * DIA + 3_600_000, otra: 1 });
    expect(corrida(1).evento).toBe("evento-uno");
  });

  it("seguir un rato más no cambia la hora de abrir ni pasa de las doce horas, y con el cierre por delante no hace falta", () => {
    const HORA = 3_600_000;
    const b = { evento: "x", abre_ms: AHORA, cierra_ms: AHORA + HORA, sorteo_ms: AHORA + 2 * HORA, recibir_hasta_ms: AHORA + 3 * HORA };
    const c = correrElCierre(b, AHORA + 3 * HORA + 1) as typeof b;
    expect(c).toEqual({ ...b, cierra_ms: c.cierra_ms, sorteo_ms: c.cierra_ms + HORA, recibir_hasta_ms: c.cierra_ms + 2 * HORA });
    expect(c.cierra_ms).toBeGreaterThan(AHORA + 4 * HORA);
    expect(c.cierra_ms - AHORA - 4 * HORA).toBeLessThanOrEqual(5 * 60_000);
    // Cerca del límite el sorteo va más pegado al cierre. En la última hora queda abierto lo que resta, y con menos de diez minutos no entra.
    expect(correrElCierre(b, AHORA + 11 * HORA - 60_000)).toMatchObject({ sorteo_ms: AHORA + 12 * HORA });
    for (const ahora of [AHORA + 11 * HORA + 10 * 60_000, AHORA + 12 * HORA - 10 * 60_000]) {
      expect(correrElCierre(b, ahora)).toMatchObject({ abre_ms: AHORA, cierra_ms: AHORA + 12 * HORA, sorteo_ms: AHORA + 12 * HORA });
    }
    expect(correrElCierre(b, AHORA + 12 * HORA - 10 * 60_000 + 1)).toBeNull();
    expect(correrElCierre(b, AHORA)).toBeNull();
  });

  it("solo ofrece días que la sala activa: con la apertura por delante y el cierre dentro de la semana", () => {
    const horas = { abreMs: AHORA, cierraMs: AHORA + 3_600_000, zona: "America/La_Paz" };
    expect(diasQueSirven(horas, AHORA)).toEqual([1, 2, 3]);
    expect(diasQueSirven(horas, AHORA, [6, 7])).toEqual([6]);
    expect(diasQueSirven(horas, AHORA + 10 * DIA + 1)).toEqual([11, 12, 13]);
  });
});

describe("lo que contesta la sala", () => {
  it("la lista trae hasta 20, y además las que no llegaron a abrir", async () => {
    const cruda = (evento: string, estado: string): unknown => ({ evento, estado, zona: "America/La_Paz", empresa: "Casa Andina", abreMs: AHORA, cierraMs: AHORA + 1, sorteoMs: AHORA + 2 });
    const campanas = [...Array.from({ length: 25 }, (_, i) => cruda(`activada-${i}`, "activada")), cruda("empezada", "por-abrir")];
    const r = await misCampanas("s", { fetch: (async () => new Response(JSON.stringify({ campanas }))) as unknown as typeof fetch });
    expect(r.ok && [r.campanas.length, r.campanas.at(-1)?.evento]).toEqual([21, "empezada"]);
  });

  const pedir = (estado: number, cuerpo: unknown): Promise<ResultadoDeApartar> => apartarLugar({ texto: "{}", sesion: "s" }, { fetch: (async () => new Response(JSON.stringify(cuerpo), { status: estado })) as typeof fetch });
  it("lee el lugar, los días que sirven y cada motivo, y con lo que no entiende no deja pagar", async () => {
    expect(await pedir(200, { evento: "x", hasta: 5 })).toEqual({ ok: true, hastaMs: 5 });
    expect(await pedir(200, { evento: "x", hasta: 5, pagado: true })).toEqual({ ok: true, hastaMs: 5, pagado: true });
    expect(await pedir(409, { error: "sin-lugar", dias: [1, "2", -3, 4] })).toEqual({ ok: false, motivo: "sin-lugar", dias: [1, 4] });
    expect(await pedir(429, { error: "cupo-cuenta" })).toMatchObject({ motivo: "limite" });
    expect(await pedir(409, { error: "evento-devuelto" })).toMatchObject({ motivo: "evento-devuelto" });
    expect(await pedir(409, { error: "evento-otra-hora" })).toMatchObject({ motivo: "otra-hora" });
    for (const [estado, cuerpo] of [[200, {}], [200, { hasta: "5" }], [404, {}], [500, {}]] as const) expect(await pedir(estado, cuerpo)).toMatchObject({ ok: false, motivo: "red" });
    expect(await apartarLugar({ texto: "{}", sesion: "s" }, { fetch: (async () => Promise.reject(new Error("corte"))) as typeof fetch })).toMatchObject({ motivo: "red" });
    // Una sala con esto apagado sigue como siempre: mira el tope al crear.
    expect(await pedir(503, { error: "apagada" })).toEqual({ ok: true, hastaMs: Infinity });
  });

  it("si a un evento se le puede cambiar el día lo dice la sala, y con lo que no se entiende no se puede", async () => {
    const pedidos: unknown[] = [];
    const preguntar = (estado: number, cuerpo: unknown): Promise<ResultadoDeApartar> =>
      puedeCambiarDeDia({ evento: "x", sesion: "s" }, { fetch: (async (_u: string, i: RequestInit) => (pedidos.push(JSON.parse(String(i.body))), new Response(JSON.stringify(cuerpo), { status: estado }))) as unknown as typeof fetch });
    expect([await preguntar(200, { evento: "x", usado: true }), await preguntar(200, { evento: "x", usado: false })]).toEqual([USADO, LIBRE]);
    expect(await preguntar(200, { evento: "x", usado: false, activado: 5 })).toEqual({ ok: true, hastaMs: 0, activado: 5 });
    expect(await preguntar(200, { evento: "x", usado: false, activado: true })).toEqual(LIBRE);
    expect(pedidos[0]).toEqual({ usado: "x", sesion: "s" });
    expect(await preguntar(409, { error: "evento-devuelto" })).toMatchObject({ ok: false, motivo: "evento-devuelto" });
    expect(await preguntar(401, { error: "sesion" })).toMatchObject({ ok: false, motivo: "sesion" });
    // Una sala con esto apagado no sabe decir si se usó: no se ofrece otro día.
    for (const [estado, cuerpo] of [[200, {}], [200, { usado: "si" }], [500, {}], [503, { error: "apagada" }]] as const) expect(await preguntar(estado, cuerpo)).toMatchObject({ ok: false, motivo: "red" });
    expect(await puedeCambiarDeDia({ evento: "x", sesion: "s" }, { fetch: (async () => Promise.reject(new Error("corte"))) as typeof fetch })).toMatchObject({ ok: false, motivo: "red" });
    expect(await pedir(409, { error: "evento-usado" })).toMatchObject({ ok: false, motivo: "evento-usado" });
  });

  it("soltar un lugar sigue aunque la página se vaya, y nunca lanza", async () => {
    const pedidos: RequestInit[] = [];
    await soltarLugar({ evento: "x", sesion: "s" }, { fetch: (async (_u: string, i: RequestInit) => (pedidos.push(i), new Response("{}"))) as unknown as typeof fetch });
    expect([pedidos[0]?.keepalive, JSON.parse(String(pedidos[0]?.body))]).toEqual([true, { soltar: "x", sesion: "s" }]);
    await soltarLugar({ evento: "x", sesion: "s" }, { fetch: (async () => Promise.reject(new Error("corte"))) as typeof fetch });
  });

  it("un sitio sin esto prendido lee como terminado el que se pagó y no abrió, y no nombra los demás", async () => {
    const cruda = { zona: "America/La_Paz", empresa: "Casa Andina", abreMs: AHORA, cierraMs: AHORA + 1, sorteoMs: AHORA + 2, estado: "por-abrir" };
    vi.spyOn(Date, "now").mockReturnValue(AHORA + DIA);
    const leer = async (): Promise<unknown> => {
      const r = await misCampanas("s", { fetch: (async () => new Response(JSON.stringify({ campanas: [{ ...cruda, evento: "pagado", pagado: true }, { ...cruda, evento: "mirado", pagado: false }] }))) as unknown as typeof fetch });
      return r.ok ? r.campanas.map((c) => [c.evento, c.estado, c.pagado]) : r;
    };
    expect(await leer()).toEqual([["pagado", "por-abrir", true], ["mirado", "por-abrir", false]]);
    vi.stubEnv("VITE_PRECIO_EMPRESA", "0");
    expect(await leer()).toEqual([["pagado", "terminada", undefined]]);
    vi.restoreAllMocks();
  });
});
