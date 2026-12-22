import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { T } from "../i18n";
import { CLAVE_SIN_3D, conSalidaA2D, DIAS_NIVEL_BAJO, HORAS_SIN_3D, permite3D, quiere3D, sin3DVigente, yaNoAlcanzo, type Entorno3D } from "./permite3d";

const bueno: Entorno3D = { webgl: true, ahorroDeDatos: false, conexion: null, compartir: false };

describe("quiere3D: sin interruptor, la lista manda", () => {
  it("sin nada en la dirección: 3D si el juego tiene su 3D aprobado, 2D si no", () => {
    expect(quiere3D({ motor: null, ofrecido: true })).toBe(true);
    expect(quiere3D({ motor: null, ofrecido: false })).toBe(false);
  });

  it("?motor= queda para probar: 3d lo pide en cualquier juego, cualquier otro valor es 2D", () => {
    expect(quiere3D({ motor: "3d", ofrecido: false })).toBe(true);
    for (const m of ["clasico", "2d", "pixi"]) expect(quiere3D({ motor: m, ofrecido: true })).toBe(false);
  });
});

describe("permite3D: el respaldo en 2D es solo para los equipos que no pueden", () => {
  it("sin WebGL, con ahorro de datos o con 2 GB o 2 núcleos: no", () => {
    expect(permite3D({ ...bueno, webgl: false })).toBe(false);
    expect(permite3D({ ...bueno, ahorroDeDatos: true })).toBe(false);
    expect(permite3D({ ...bueno, memoriaGB: 2, nucleos: 8 })).toBe(false);
    expect(permite3D({ ...bueno, memoriaGB: 8, nucleos: 2 })).toBe(false);
  });

  it("un equipo mediano (4 núcleos y 4 GB) y uno fuerte: sí", () => {
    expect(permite3D({ ...bueno, memoriaGB: 4, nucleos: 4 })).toBe(true);
    expect(permite3D({ ...bueno, memoriaGB: 16, nucleos: 12 })).toBe(true);
  });

  it("compartir pantalla no apaga el 3D", () => {
    expect(permite3D({ ...bueno, compartir: true, memoriaGB: 8, nucleos: 8 })).toBe(true);
  });

  it("una conexión de 3G o menos apaga el 3D, salvo que el juego ya esté bajado en el aparato", () => {
    for (const c of ["slow-2g", "2g", "3g"]) {
      expect(permite3D({ ...bueno, conexion: c }), c).toBe(false);
      expect(permite3D({ ...bueno, conexion: c, yaBajado: true }), `${c} bajado`).toBe(true);
    }
  });

  it("sin placa de video (el navegador dibuja por software): no, aunque el equipo sea fuerte", () => {
    expect(permite3D({ ...bueno, memoriaGB: 16, nucleos: 12, software: true })).toBe(false);
    expect(permite3D({ ...bueno, memoriaGB: 16, nucleos: 12, software: false })).toBe(true);
  });

  it("donde el 3D ya no alcanzó (recordado en el navegador): no", () => {
    expect(permite3D({ ...bueno, sin3D: true })).toBe(false);
  });

  it("sin la memoria informada (Safari, Firefox) se confía: con 4 núcleos, sí; con 2, no", () => {
    expect(permite3D({ ...bueno, memoriaGB: null, nucleos: 4 })).toBe(true);
    expect(permite3D({ ...bueno, memoriaGB: null, nucleos: 2 })).toBe(false);
  });
});

describe("el recuerdo de que el 3D no alcanzó", () => {
  const dia = 86_400_000;
  const ahora = 1_800_000_000_000;

  const hora = 3_600_000;

  it("vale un día desde que pasó (lo que dura un evento), no más", () => {
    expect(sin3DVigente(String(ahora - hora), ahora)).toBe(true);
    expect(sin3DVigente(String(ahora - 23 * hora), ahora)).toBe(true);
    expect(sin3DVigente(String(ahora - dia), ahora)).toBe(false);
    expect(sin3DVigente(String(ahora - 2 * dia), ahora)).toBe(false);
    expect(sin3DVigente(String(ahora - 30 * dia), ahora)).toBe(false);
  });

  it("pasado el día queda dicho que no alcanzó: el 3D vuelve a probar desde el nivel bajo, por una semana", () => {
    expect(yaNoAlcanzo(String(ahora - 2 * dia), ahora)).toBe(true);
    expect(yaNoAlcanzo(String(ahora - hora), ahora)).toBe(true);
    expect(yaNoAlcanzo(String(ahora - (DIAS_NIVEL_BAJO * dia - hora)), ahora)).toBe(true);
    // Pasada la semana se olvida: el 3D vuelve a abrir en el nivel de siempre de ese equipo.
    expect(DIAS_NIVEL_BAJO).toBeGreaterThan(HORAS_SIN_3D / 24);
    expect(yaNoAlcanzo(String(ahora - DIAS_NIVEL_BAJO * dia), ahora)).toBe(false);
    expect(yaNoAlcanzo(String(ahora - 30 * dia), ahora)).toBe(false);
    for (const raro of [null, "", "0", "no", String(ahora + dia)]) expect(yaNoAlcanzo(raro, ahora), String(raro)).toBe(false);
  });

  it("lo que no es una hora, o una hora del futuro, no cuenta", () => {
    expect(sin3DVigente(null, ahora)).toBe(false);
    expect(sin3DVigente("", ahora)).toBe(false);
    expect(sin3DVigente("0", ahora)).toBe(false);
    expect(sin3DVigente("no", ahora)).toBe(false);
    expect(sin3DVigente(String(ahora + dia), ahora)).toBe(false);
  });

  it("la salida al 2D existe salvo cuando se pidió el 3D a propósito", () => {
    expect(conSalidaA2D(null)).toBe(true);
    expect(conSalidaA2D("clasico")).toBe(true);
    expect(conSalidaA2D("3d")).toBe(false);
  });
});

/** `usa3D` de punta a punta: la dirección, el equipo y la lista de juegos. */
describe("usa3D", () => {
  const almacen = new Map<string, string>();
  const CON_3D = ["race", "trompo", "pinata", "toborochi", "sapo", "guajojo"] as const;

  interface Equipo {
    nucleos?: number;
    memoria?: number;
    /** El navegador no dice su memoria (Safari, Firefox). */
    sinMemoria?: boolean;
    webgl?: boolean;
    /** WebGL sin placa de video: el contexto con `failIfMajorPerformanceCaveat` no nace. */
    software?: boolean;
    ahorro?: boolean;
    /** Lo que informa el navegador como tipo de conexión (`effectiveType`). */
    conexion?: string;
  }

  async function cargar(search: string, equipo: Equipo = {}) {
    vi.resetModules();
    vi.stubGlobal("location", { search });
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => almacen.get(k) ?? null,
      setItem: (k: string, v: string) => void almacen.set(k, v),
      removeItem: (k: string) => void almacen.delete(k),
    });
    const sesion = new Map<string, string>();
    vi.stubGlobal("sessionStorage", {
      getItem: (k: string) => sesion.get(k) ?? null,
      setItem: (k: string, v: string) => void sesion.set(k, v),
      removeItem: (k: string) => void sesion.delete(k),
    });
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    vi.stubGlobal("navigator", {
      hardwareConcurrency: equipo.nucleos ?? 8,
      deviceMemory: equipo.sinMemoria ? undefined : equipo.memoria ?? 8,
      connection: { saveData: equipo.ahorro === true, effectiveType: equipo.conexion },
    });
    const lose = { loseContext: () => undefined };
    vi.stubGlobal("document", {
      querySelector: (sel: string) => (sel === 'meta[name="version"]' ? { content: "abc1234 index" } : null),
      createElement: () => ({
        getContext: (_tipo: string, o?: WebGLContextAttributes) =>
          equipo.webgl === false || (equipo.software === true && o?.failIfMajorPerformanceCaveat) ? null : { getExtension: () => lose },
      }),
    });
    const [engine, state] = await Promise.all([import("./engine"), import("../state")]);
    return { usa3D: engine.usa3D, engine, state };
  }

  beforeEach(() => almacen.clear());
  afterEach(() => vi.unstubAllGlobals());

  it("un equipo fuerte: todos los juegos de la lista en 3D (la ruleta no está en la lista)", async () => {
    const { usa3D, engine } = await cargar("", { nucleos: 12, memoria: 16 });
    // Sin interruptor, nadie pregunta si el equipo puede por fuera de `usa3D`.
    expect("puede3D" in engine).toBe(false);
    for (const j of CON_3D) expect(usa3D(j), j).toBe(true);
  });

  it("un equipo de 4 núcleos y 4 GB: 3D en todos, también la carrera (abre más liviano, no en 2D)", async () => {
    const { usa3D } = await cargar("", { nucleos: 4, memoria: 4 });
    for (const j of CON_3D) expect(usa3D(j), j).toBe(true);
  });

  it("sin WebGL, con ahorro de datos o con 2 GB: el respaldo en 2D", async () => {
    for (const equipo of [{ webgl: false }, { ahorro: true }, { memoria: 2 }, { nucleos: 2 }] satisfies Equipo[]) {
      const { usa3D } = await cargar("", equipo);
      for (const j of CON_3D) expect(usa3D(j), `${j} ${JSON.stringify(equipo)}`).toBe(false);
    }
    // Ni pidiéndolo en la dirección: donde no se puede, no hay 3D.
    expect((await cargar("?motor=3d", { webgl: false })).usa3D("trompo")).toBe(false);
  });

  it("sin placa de video: el respaldo en 2D en todos (con ?motor=3d, quien prueba lo puede pedir igual)", async () => {
    const { usa3D } = await cargar("", { nucleos: 12, memoria: 16, software: true });
    for (const j of CON_3D) expect(usa3D(j), j).toBe(false);
    expect((await cargar("?motor=3d", { nucleos: 12, memoria: 16, software: true })).usa3D("trompo")).toBe(true);
  });

  it("donde un show ya bajó solo al 2D hace menos de un día, abre directo en 2D; al día siguiente, vuelve a probar el 3D", async () => {
    almacen.set(CLAVE_SIN_3D, String(Date.now() - 3_600_000));
    const reciente = await cargar("", { nucleos: 12, memoria: 16 });
    for (const j of CON_3D) expect(reciente.usa3D(j), j).toBe(false);
    almacen.set(CLAVE_SIN_3D, String(Date.now() - 25 * 3_600_000));
    const viejo = await cargar("", { nucleos: 12, memoria: 16 });
    for (const j of CON_3D) expect(viejo.usa3D(j), j).toBe(true);
  });

  it("sin la memoria informada y con 4 núcleos, todos van en 3D, también la carrera", async () => {
    const { usa3D } = await cargar("", { nucleos: 4, sinMemoria: true });
    for (const j of CON_3D) expect(usa3D(j), j).toBe(true);
  });

  it("los juegos que no están en la lista siguen en 2D", async () => {
    const { usa3D } = await cargar("");
    for (const j of ["quien", "chovena", "oruro", "teleferico"] as const) expect(usa3D(j)).toBe(false);
  });

  it("ya no hay elección guardada: lo que quedó de antes no apaga el 3D y no hay con qué cambiarlo", async () => {
    almacen.set("tinkazo.ver3d", "0");
    const { usa3D, state } = await cargar("");
    expect(usa3D("trompo")).toBe(true);
    expect("setVer3D" in state).toBe(false);
    expect("ver3DGuardado" in state).toBe(false);
  });

  it("?motor= queda solo para probar: clasico, 2d y pixi dan 2D; 3d lo da aunque el juego no esté en la lista", async () => {
    for (const m of ["clasico", "2d", "pixi"]) expect((await cargar(`?motor=${m}`)).usa3D("trompo")).toBe(false);
    expect((await cargar("?motor=3d")).usa3D("teleferico")).toBe(true);
  });

  it("la demo y la escena fija siguen la misma regla: nada en la dirección, 3D; con motor=clasico, 2D", async () => {
    expect((await cargar("?demo=trompo&instant=1&lead=3")).usa3D("trompo")).toBe(true);
    expect((await cargar("?pose=pinata")).usa3D("pinata")).toBe(true);
    expect((await cargar("?demo=wheel")).usa3D("wheel")).toBe(true);
    expect((await cargar("?demo=wheel&motor=2d")).usa3D("wheel")).toBe(false);
    expect((await cargar("?demo=trompo&motor=clasico")).usa3D("trompo")).toBe(false);
  });

  it("el modo para compartir no apaga el 3D", async () => {
    const { usa3D } = await cargar("?compartir=1");
    expect(usa3D("trompo")).toBe(true);
  });

  it("si un show cayó al 2D mientras se compartía, los que siguen en esa pestaña y con el modo prendido abren en 2D", async () => {
    const x = await cargar("?compartir=1", { nucleos: 12, memoria: 16 });
    const { anotarSalida } = await import("./tres/salida-2d");
    expect(anotarSalida("lento")).toBe(false);
    // El navegador no queda sin 3D: solo esta pestaña, mientras comparte.
    expect(almacen.has(CLAVE_SIN_3D)).toBe(false);
    for (const j of CON_3D) expect(x.usa3D(j), j).toBe(false);
    // Se apaga el modo con el botón: el 3D vuelve.
    x.state.setParaCompartir(false);
    expect(x.usa3D("trompo")).toBe(true);
    // Y si se vuelve a prender en la misma pestaña, el 3D se prueba de nuevo: lo de la transmisión anterior no cuenta.
    x.state.setParaCompartir(true);
    expect(x.usa3D("trompo")).toBe(true);
  });

  it("el wifi de un evento (conexión informada como 3g) apaga el 3D solo si el juego no está bajado en el aparato", async () => {
    const lento = await cargar("", { conexion: "3g" });
    expect(lento.usa3D("trompo")).toBe(false);
    const reg = await import("./tres/registro");
    reg.marcarBajado3D("trompo");
    expect(reg.bajado3D("trompo")).toBe(true);
    expect(lento.usa3D("trompo")).toBe(true);
    // Los demás juegos, que no están bajados, siguen en 2D.
    expect(lento.usa3D("sapo")).toBe(false);
  });

  it("con 3g desde que se abre la página: el 3D se baja con la página quieta, queda anotado y el show lo usa, también al recargar", async () => {
    const lento = await cargar("", { conexion: "3g" });
    expect(lento.usa3D("trompo")).toBe(false);
    // Correría si ya estuviera bajado: se puede bajar aunque la conexión se informe lenta.
    expect(lento.engine.puedeBajar3D("trompo")).toBe(true);
    const reg = await import("./tres/registro");
    await expect(reg.bajarEnReposo("trompo", async () => ({}), (fn) => fn())).resolves.toBe(true);
    expect(lento.usa3D("trompo")).toBe(true);
    // La página se recarga en el mismo wifi: lo bajado sigue anotado en el navegador.
    const recargada = await cargar("", { conexion: "3g" });
    expect(recargada.usa3D("trompo")).toBe(true);
    expect(recargada.usa3D("sapo")).toBe(false);
  });

  it("con la conexión lenta, el show espera al 3D tres segundos como mucho; con 4g o sin el dato, lo que haga falta", async () => {
    for (const conexion of ["3g", "2g", "slow-2g"]) expect((await cargar("", { conexion })).engine.topeDel3D(), conexion).toBe(3000);
    expect((await cargar("", { conexion: "4g" })).engine.topeDel3D()).toBeNull();
    expect((await cargar("")).engine.topeDel3D()).toBeNull();
  });

  it("con ahorro de datos, con un equipo que no puede o con un juego fuera de la lista, no se baja nada en segundo plano", async () => {
    expect((await cargar("", { conexion: "3g", ahorro: true })).engine.puedeBajar3D("trompo")).toBe(false);
    expect((await cargar("", { conexion: "3g", memoria: 2 })).engine.puedeBajar3D("trompo")).toBe(false);
    expect((await cargar("", { conexion: "3g" })).engine.puedeBajar3D("teleferico")).toBe(false);
    expect((await cargar("?motor=2d", { conexion: "3g" })).engine.puedeBajar3D("trompo")).toBe(false);
  });

});

describe("no queda ningún interruptor del 3D", () => {
  it("ni en la página ni en los textos, en español y en inglés", () => {
    const html = readFileSync(new URL("../../index.html", import.meta.url), "utf8");
    for (const rastro of ['id="btn-3d"', 'id="ver3d-row"', 'data-i="ver3d', "En 2D", "Ver en 3D"]) expect(html, rastro).not.toContain(rastro);
    for (const idioma of ["es", "en"] as const) {
      expect(Object.keys(T[idioma]).filter((k) => /^ver3d/i.test(k)), idioma).toEqual([]);
    }
  });
});
