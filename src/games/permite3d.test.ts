import { globSync, readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { T } from "../i18n";
import { CLAVE_SIN_3D, conSalidaA2D, demoQueAbre, DIAS_NIVEL_BAJO, esDePrueba, motorPedido, permite3D, quiere3D, tropiezos } from "./permite3d";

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

describe("motorPedido: los dibujos de antes son solo para probar", () => {
  const pide = (search: string, sitio?: string): string | null => motorPedido(new URLSearchParams(search), sitio);

  it("en el sitio, un enlace que los pida es como uno que no pide nada, en Prueba, en Oficial y en la demostración", () => {
    for (const sitio of ["tinkazo.app", "www.tinkazo.app", "tinkazo.vercel.app", "localhost.tinkazo.app", "127.0.0.1.tinkazo.app", "", undefined])
      for (const motor of ["clasico", "2d", "pixi", "CLASICO", "otro", ""])
        for (const resto of ["", "&demo=race", "&red=oficial", "&auditar="]) expect(pide(`?motor=${motor}${resto}`, sitio), `${sitio} ${motor} ${resto}`).toBeNull();
  });

  it("en esta compu y con lo que piden los auditores, sí. El 3D se puede pedir en todos lados", () => {
    for (const motor of ["clasico", "2d", "pixi"]) {
      for (const sitio of ["localhost", "127.0.0.1", "[::1]"]) expect(pide(`?motor=${motor}`, sitio)).toBe(motor);
      expect(pide(`?demo=race&motor=${motor}&auditar=politica`, "tinkazo.app")).toBe(motor);
    }
    for (const sitio of ["localhost", "tinkazo.app", undefined]) {
      expect(pide("?motor=3d", sitio)).toBe("3d");
      expect(pide("?demo=race", sitio)).toBeNull();
    }
    expect(esDePrueba(new URLSearchParams(""), "tinkazo.app")).toBe(false);
  });

  it("se lee en un solo lugar", () => {
    const leen = globSync("**/*.ts", { cwd: new URL("../", import.meta.url).pathname.replace(/^\/(\w:)/, "$1") })
      .filter((f) => !f.endsWith(".test.ts") && /get\((["'])motor\1\)/.test(readFileSync(new URL(`../${f.replaceAll("\\", "/")}`, import.meta.url), "utf8")));
    expect(leen.map((f) => f.replaceAll("\\", "/"))).toEqual(["games/permite3d.ts"]);
  });
});

describe("permite3D: todo aparato con WebGL ve el 3D", () => {
  it("la única pregunta es si hay WebGL", () => {
    expect(permite3D({ webgl: true })).toBe(true);
    expect(permite3D({ webgl: false })).toBe(false);
  });
});

describe("el recuerdo de que el show bajó hasta el mínimo", () => {
  const dia = 86_400_000;
  const ahora = 1_800_000_000_000;

  it("cada vez vale una semana y después se olvida; lo que no es una hora del pasado no cuenta", () => {
    // Una hora sola es lo que guardaba el sitio antes: vale como una vez.
    expect(tropiezos(String(ahora - 3_600_000), ahora)).toHaveLength(1);
    expect(tropiezos(`${ahora - (DIAS_NIVEL_BAJO * dia - 1)} ${ahora - dia}`, ahora)).toHaveLength(2);
    expect(tropiezos(`${ahora - DIAS_NIVEL_BAJO * dia} ${ahora - dia}`, ahora)).toEqual([ahora - dia]);
    for (const raro of [null, "", "0", "no", "  ", String(ahora + dia)]) expect(tropiezos(raro, ahora), String(raro)).toEqual([]);
  });

  it("un show que arrancó en 3D nunca termina en dos dimensiones", () => {
    for (const m of [null, "clasico", "3d", "2d"]) expect(conSalidaA2D(m)).toBe(false);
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

  async function cargar(search: string, equipo: Equipo = {}, sitio = "localhost") {
    vi.resetModules();
    vi.stubGlobal("location", { search, hostname: sitio });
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

  it("ningún aparato con WebGL cae al 2D: sin placa, 2 GB, 2 núcleos, ahorro de datos, 3G, o donde el show ya tropezó", async () => {
    almacen.set(CLAVE_SIN_3D, `${Date.now() - 7_200_000} ${Date.now() - 3_600_000}`);
    const equipos: Equipo[] = [
      {}, { nucleos: 4, memoria: 4 }, { software: true }, { memoria: 2 }, { nucleos: 2 }, { memoria: 1, nucleos: 1, software: true },
      { ahorro: true }, { conexion: "3g" }, { conexion: "slow-2g", ahorro: true }, { nucleos: 4, sinMemoria: true },
    ];
    for (const equipo of equipos) {
      const { usa3D } = await cargar("", equipo);
      for (const j of CON_3D) expect(usa3D(j), `${j} ${JSON.stringify(equipo)}`).toBe(true);
    }
  });

  it("sin WebGL no hay 3D que dibujar, ni pidiéndolo en la dirección: el show es el mundo sin WebGL, no el motor anterior", async () => {
    const sin = await cargar("", { webgl: false });
    for (const j of CON_3D) expect(sin.usa3D(j), j).toBe(false);
    expect(sin.engine.usePixi()).toBe(false);
    expect(sin.state.motorNuevo()).toBe(true);
    expect((await cargar("?motor=3d", { webgl: false })).usa3D("trompo")).toBe(false);
    // Lo que anuncian la espera y la tarjeta es el juego elegido, también sin WebGL.
    expect(sin.state.juegoQueSeJuega("sapo", 12, 1)).toBe("sapo");
  });

  it("la ruleta con más gente de la que entra va a otro juego que también se ve en 3D", async () => {
    const { usa3D, state } = await cargar("");
    for (const premios of [1, 8, 9, 30]) {
      const juego = state.juegoQueSeJuega("wheel", 250, premios);
      expect(juego).not.toBe("wheel");
      expect(usa3D(juego), `${premios} premios: ${juego}`).toBe(true);
    }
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

  it("en el sitio, con un enlace que pide los dibujos de antes, la carrera es la de siempre y se anuncia lo mismo", async () => {
    for (const search of ["?motor=clasico", "?motor=2d", "?motor=pixi&demo=race"]) {
      const { usa3D, engine, state } = await cargar(search, {}, "tinkazo.app"), sinNada = (await cargar("", {}, "tinkazo.app")).state;
      for (const j of CON_3D) expect(usa3D(j), `${search} ${j}`).toBe(true);
      expect(engine.usePixi(), search).toBe(true);
      expect(state.motorNuevo(), search).toBe(true);
      expect(state.segundosDelShow("normal", "race", 24, 1)).toBe(sinNada.segundosDelShow("normal", "race", 24, 1));
    }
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

describe("la demostración de un juego que salió del selector", () => {
  const q = (s = ""): URLSearchParams => new URLSearchParams(s);
  it("los cohetes y las balsas abren la carrera de llamas para la gente, y siguen ahí para probarlos", () => {
    for (const juego of ["rockets", "totora"]) {
      expect(demoQueAbre(juego, q(`demo=${juego}`), "tinkazo.app")).toBe("race");
      expect(demoQueAbre(juego, q(`demo=${juego}`), "localhost")).toBe(juego);
      expect(demoQueAbre(juego, q(`demo=${juego}&auditar=3d`), "tinkazo.app")).toBe(juego);
    }
  });
  it("los demás abren el suyo", () => {
    for (const juego of ["race", "sapo", "chovena", "bolillas"]) expect(demoQueAbre(juego, q(), "tinkazo.app")).toBe(juego);
  });
});
