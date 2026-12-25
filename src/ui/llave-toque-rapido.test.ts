// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { textoDeLaLlave, type ClaveDeLaLlave } from "../llave/textos";

/**
 * Quien entra con Google y toca Sellar la lista apenas vuelve (issue 559). Para que se le ofrezca preparar su aparato tienen que
 * haber vuelto las lecturas de fondo (el aparato, Mis sorteos y si su cuenta del proveedor ya está activada) y tiene que haber
 * bajado el módulo de la llave. Un toque antes de eso no puede irse callado a la cuenta del proveedor: después de ese sello ya no
 * se le ofrece nunca más.
 *
 * - Toque antes del módulo, con la llave de verdad (`pagina.ts`) y su propia pregunta al aparato que tarda: al llegar el módulo,
 *   se abre la pantalla de preparar el aparato.
 * - Toque antes de las lecturas, con una cuenta nueva: espera con tope y, al volver, se abre. Con la cuenta activada de verdad,
 *   va al proveedor como siempre, sin esperas.
 * - La lectura de la activación que no contesta o no sabe tiene tope y se vuelve a leer: no deja la cuenta como activada.
 * - Con el ahorro de datos (la precarga no baja nada), el primer toque baja el módulo y también se abre.
 */

const APARATO = { enApp: false, puedeSellar: true, tipo: "celular" as const };

const h = vi.hoisted(() => ({
  nombres: ["Ana", "Beto"] as string[],
  cargar: (() => new Promise(() => undefined)) as () => Promise<unknown>,
  /** El módulo de la llave ya cargado, o null. */
  modulo: null as unknown,
  historia: [] as Array<Record<string, unknown>>,
  /** Cada pregunta al aparato: así una prueba hace que la segunda tarde (como en Android). */
  aparato: (async () => ({ enApp: false, puedeSellar: true, tipo: "celular" })) as () => Promise<unknown>,
  /** La red de la llave del armado. */
  redDeLaLlave: "testnet" as "testnet" | "mainnet",
  /** La lectura de la activación de la cuenta del proveedor, con red y sin red. */
  estadoOficial: (async () => ({ activacion: "no-se-sabe" })) as () => Promise<{ activacion: string }>,
  local: { activacion: "no-se-sabe" } as { activacion: string },
  lecturas: 0,
  cargas: 0,
  /** Quien está adentro. */
  sesion: { address: "GAAA", label: "google" },
  /** La prueba que corre: cuenta una por prueba (`deEstaPrueba`). */
  prueba: 0,
}));

vi.mock("../llave/bandera", () => ({ armadoDeLlave: () => "1", redDeLaLlave: () => h.redDeLaLlave }));
vi.mock("../llave/rp", () => ({ rpDeLaLlave: () => ({ rpId: "localhost", origenes: ["http://localhost:3000"], red: h.redDeLaLlave }) }));
vi.mock("../llave/carga", () => ({
  cargarLlave: () => (h.cargas++, h.cargar()),
  llaveCargada: () => h.modulo,
  // Como con el ahorro de datos: la precarga no baja nada. Solo el toque lo baja.
  precargarLlave: () => undefined,
}));
vi.mock("../llave/dispositivo", () => ({ revisarAparato: () => h.aparato() }));
vi.mock("../campana/en-curso", () => ({ esListaDeCampana: () => false, listaCambiadaDeLaCampana: () => false }));
vi.mock("./sello-seguro", () => ({ leerPendiente: () => null }));
vi.mock("../contar", () => ({ contar: () => undefined, errorContable: (c: string) => c }));
vi.mock("../ensayo-modo", () => ({ sinGrabar: () => false }));
vi.mock("./anchor", () => ({ hideTxStatus: () => undefined, resolverSelloEnLaRed: async () => ({ estado: "no-se-sabe", error: null }), showTxStatus: () => undefined, stepLabel: (paso: string) => paso }));
vi.mock("./cuenta-abierta", () => ({ viaDe: () => "google" }));
vi.mock("./modo-ui", () => ({ pasarAModo: () => undefined, puedeCambiarDeModo: () => true, haceFaltaConfirmar: () => false, yaConfirmoPrimerOficial: () => true, marcarPrimerOficial: () => undefined }));
vi.mock("./wallet-ui", () => ({ cerrarSesion: () => undefined, claveDeSellar: () => "freeze", currentSession: () => h.sesion }));
vi.mock("./participants", () => ({ listaBloqueada: () => false, parseNames: () => h.nombres }));
vi.mock("./turnos", () => ({ amigoRepetido: () => null, ordenNoCabe: () => false }));
vi.mock("../modos/bandera", () => ({ modesVisible: () => false }));
vi.mock("./history", () => ({ historyOf: () => h.historia }));
vi.mock("../stellar/wallet-pollar", () => ({
  pollarWallet: {
    estadoOficial: () => (h.lecturas++, h.estadoOficial()),
    estadoOficialLocal: () => h.local,
  },
}));

const PREPARANDO = "Un momento. Enseguida confirmás que sos vos.";
/** Mientras todavía no se sabe si se le ofrece algo, la línea no promete un desbloqueo. */
const REVISANDO = "Revisando tu cuenta. Un momento…";
const boton = (): HTMLButtonElement => document.getElementById("btn-freeze") as HTMLButtonElement;
const linea = (): string => document.getElementById("llave-espera")?.textContent ?? "";
const calma = async (): Promise<void> => {
  for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0));
};

/**
 * Lo que la página baja con import() (la billetera del proveedor y Mis sorteos, de mentira), ya bajado: así una prueba con el reloj
 * cambiado espera a las promesas y no a la bajada de los archivos, que con la máquina cargada tarda más que unas vueltas.
 */
async function precalentar(): Promise<void> {
  await import("../stellar/wallet-pollar");
  await import("./history");
}

/**
 * Lo que una prueba le da a la página (pintar el botón, el Sellar de la página de mentira) vale solo mientras corre esa prueba. El
 * `llave-sello` de una prueba anterior sigue vivo, y una promesa suya que vuelve tarde puede llamar a su pintada o a su Sellar en
 * medio de la prueba siguiente: lo harían con el botón, la línea, el almacén y la llave de esa otra prueba (`h.modulo`).
 */
function deEstaPrueba<A extends unknown[]>(f: (...a: A) => void): (...a: A) => void {
  const esta = h.prueba;
  return (...a: A): void => {
    if (h.prueba === esta) f(...a);
  };
}

/** La página de mentira: su Sellar vuelve a tocar Sellar la lista (como `freeze`), y anota qué hizo cada toque. */
function paginaQueSella(m: typeof import("./llave-sello")) {
  const p = {
    toques: [] as Array<"llave" | "proveedor">,
    puedeSellar: () => true,
    nombres: () => h.nombres,
    premio: () => "Una mochila",
    ganadores: () => 1,
    cerrarLista: () => undefined,
    marcarSellado: () => undefined,
    marcarMandando: () => undefined,
    soltarLoPedido: () => undefined,
    pedirLaGrande: () => false,
    sellar: deEstaPrueba((): void => {
      // Lo que hace `freeze`: con null, sella por la cuenta del proveedor.
      p.toques.push(m.sellarConLlave({}, p) === null ? "proveedor" : "llave");
    }),
    reponerCampos: () => undefined,
    alQuedarSellada: () => undefined,
    retomarSellada: () => undefined,
  };
  return p;
}

/** Una llave de la página de mentira que decide como `camino.ts` con lo que le pasa la página. */
function llaveQueDecide(abiertas: { n: number }) {
  return {
    camino: (d: { yaSello: boolean; cuentaDelProveedorActiva: boolean }) => (d.yaSello || d.cuentaDelProveedorActiva ? "proveedor" : "pedir-aparato"),
    vigilar: () => undefined,
    estadoDelBoton: () => "listo",
    sinRevision: () => false,
    tocarSellar: () => new Promise(() => undefined),
    seguirSello: () => new Promise(() => undefined),
    texto: (k: ClaveDeLaLlave) => textoDeLaLlave(k, "es"),
    lineaSinResolver: () => "",
    meta: (t: string) => t,
    mostrarFallo: () => undefined,
    abrirAparato: () => void abiertas.n++,
    cuentaDeEsteAparato: () => null,
  };
}

async function enOficial<T>(f: () => Promise<T>): Promise<T> {
  const { network } = await import("../stellar/config");
  const antes = network.name;
  (network as { name: string }).name = "mainnet";
  h.redDeLaLlave = "mainnet";
  try {
    return await f();
  } finally {
    (network as { name: string }).name = antes;
  }
}

/**
 * Los relojes que deja cada prueba. `vi.resetModules` le da a cada prueba un `llave-sello` nuevo, pero el de la prueba anterior
 * sigue vivo con sus esperas (la de las lecturas, la del módulo, el toque que sigue solo), y los simulacros de arriba son uno solo
 * para todo el archivo: cuando una de esas esperas terminaba en medio de la prueba siguiente, su toque llegaba a la llave de esta
 * (`h.modulo`) y abría la pantalla de preparar el aparato una vez de más, borraba su línea o contaba una lectura que no era suya.
 * Pasaba según el orden y el tiempo de cada corrida. Al terminar cada prueba se cortan los relojes que dejó.
 */
const relojesVivos = new Set<ReturnType<typeof setTimeout>>();
const relojDeVerdad = globalThis.setTimeout;
const intervaloDeVerdad = globalThis.setInterval;
globalThis.setTimeout = ((f: (...a: unknown[]) => void, ms?: number, ...a: unknown[]) => {
  const id = relojDeVerdad(() => {
    relojesVivos.delete(id);
    f(...a);
  }, ms);
  relojesVivos.add(id);
  return id;
}) as unknown as typeof setTimeout;
globalThis.setInterval = ((f: (...a: unknown[]) => void, ms?: number, ...a: unknown[]) => {
  const id = intervaloDeVerdad(f, ms, ...a);
  relojesVivos.add(id);
  return id;
}) as unknown as typeof setInterval;

beforeEach(async () => {
  // Lo que la prueba anterior dejó bajando (la billetera del proveedor de una lectura) termina antes de empezar: si no, su lectura
  // se cuenta en esta, con lo que esta prepara.
  await vi.dynamicImportSettled();
  await new Promise((r) => setTimeout(r, 0));
  vi.resetModules();
  h.prueba += 1;
  h.nombres = ["Ana", "Beto"];
  h.cargar = () => new Promise(() => undefined);
  h.modulo = null;
  h.historia = [];
  h.aparato = async () => APARATO;
  h.redDeLaLlave = "testnet";
  h.estadoOficial = async () => ({ activacion: "no-se-sabe" });
  h.local = { activacion: "no-se-sabe" };
  h.lecturas = 0;
  h.cargas = 0;
  h.sesion = { address: "GAAA", label: "google" };
  document.body.innerHTML = `<button id="btn-freeze">Sellar la lista</button><div id="seal-status"></div>`;
  localStorage.clear();
  sessionStorage.clear();
});

afterEach(() => {
  vi.useRealTimers();
  for (const id of relojesVivos) {
    clearTimeout(id);
    clearInterval(id);
  }
  relojesVivos.clear();
});

describe("un toque antes de que baje el módulo, con la llave de verdad", () => {
  /**
   * El módulo con la llave de la página de verdad (`pagina.ts`), con un contexto mínimo. La primera pregunta al aparato (la de la
   * página) contesta enseguida; las que siguen tardan, como en un celular con Android, donde pasa por los servicios de Google.
   */
  async function moduloDeVerdad(abiertas: { n: number }) {
    const pagina = await import("../llave/pagina");
    const { REDES_DE_LLAVE } = await import("../llave/redes");
    const ctx = {
      fila: REDES_DE_LLAVE.testnet,
      rp: { rpId: "localhost", origenes: ["http://localhost:3000"], red: "testnet" },
      desplegador: "GDESPLEGADOR",
      cliente: {},
      rpc: {},
      horizon: "",
      rpcUrls: [],
      clienteDeGoogle: "cliente.example.org",
    } as unknown as import("../llave/modulo").ContextoDeLaLlave;
    return {
      contextoDelArmado: () => ctx,
      laLlaveDeLaPagina: (_armar: unknown, o: import("../llave/pagina").OpcionesDeLaLlave) => {
        const l = pagina.laLlaveDeLaPagina(() => ctx, o);
        if (l) l.abrirAparato = () => void abiertas.n++;
        return l;
      },
    };
  }

  async function tocarAntesDelModulo() {
    let preguntas = 0;
    h.aparato = () => (preguntas++ === 0 ? Promise.resolve(APARATO) : new Promise(() => undefined));
    let llegar: () => void = () => undefined;
    h.cargar = () => new Promise<unknown>((r) => (llegar = () => r({})));
    const m = await import("./llave-sello");
    await precalentar();
    const pintar = deEstaPrueba((): void => {
      m.caminoDelBoton(boton(), pintar);
      m.pintarElBoton(boton());
    });
    pintar();
    await calma();
    pintar();
    const abiertas = { n: 0 };
    const modulo = await moduloDeVerdad(abiertas);
    const p = paginaQueSella(m);
    // El toque: el módulo todavía no está, y lo espera diciendo qué pasa.
    const { hayToqueQueEspera } = await import("./toque-que-espera");
    expect(hayToqueQueEspera()).toBe(false);
    expect(m.sellarConLlave({}, p)).not.toBeNull();
    expect(linea()).toBe(PREPARANDO);
    // El toque sigue en curso aunque `freeze` ya haya vuelto: la página no pone nada nuevo.
    expect(hayToqueQueEspera()).toBe(true);
    return { m, p, abiertas, llega: async () => ((h.modulo = modulo), llegar(), await calma()) };
  }

  it("al llegar el módulo se abre la pantalla de preparar el aparato, no el sello por la cuenta del proveedor", async () => {
    const { p, abiertas, llega } = await tocarAntesDelModulo();
    await llega();
    expect(boton().dataset.llaveCamino).toBe("pedir-aparato");
    expect(p.toques).toEqual(["llave"]);
    expect(abiertas.n).toBe(1);
  });

  it("con el ahorro de datos el módulo no se precarga: lo baja el primer toque, y ese toque también abre la pantalla", async () => {
    const { p, abiertas, llega } = await tocarAntesDelModulo();
    // Nadie lo había pedido antes del toque.
    expect(h.cargas).toBe(1);
    await llega();
    expect(p.toques).toEqual(["llave"]);
    expect(abiertas.n).toBe(1);
  });
});

describe("un toque antes de que vuelvan las lecturas, en Oficial", () => {
  async function pagina(abiertas: { n: number }) {
    h.modulo = { contextoDelArmado: () => null, laLlaveDeLaPagina: () => llaveQueDecide(abiertas) };
    const m = await import("./llave-sello");
    await precalentar();
    const pintar = deEstaPrueba((): void => {
      m.caminoDelBoton(boton(), pintar);
      m.pintarElBoton(boton());
    });
    return { m, pintar, p: paginaQueSella(m) };
  }

  it("con una cuenta nueva, espera diciendo qué pasa y, al volver la lectura, se abre la pantalla de preparar el aparato", async () => {
    await enOficial(async () => {
      let contestar: (e: { activacion: string }) => void = () => undefined;
      h.estadoOficial = () => new Promise((r) => (contestar = r));
      const abiertas = { n: 0 };
      const { m, pintar, p } = await pagina(abiertas);
      pintar();
      await calma();
      expect(m.sellarConLlave({}, p)).not.toBeNull();
      expect(abiertas.n).toBe(0);
      expect(linea()).toBe(REVISANDO);
      expect(boton().textContent).toBe("Revisando…");
      contestar({ activacion: "falta" });
      await calma();
      expect(p.toques).toEqual(["llave"]);
      expect(abiertas.n).toBe(1);
      expect(linea()).toBe("");
    });
  });

  it("con el aparato sin mirar todavía, también espera", async () => {
    await enOficial(async () => {
      h.estadoOficial = async () => ({ activacion: "falta" });
      let preguntas = 0;
      let mirado: (a: unknown) => void = () => undefined;
      // El aparato todavía no contestó cuando llega el toque.
      h.aparato = () => (preguntas++ === 0 ? new Promise((r) => (mirado = r)) : Promise.resolve(APARATO));
      const abiertas = { n: 0 };
      const { m, pintar, p } = await pagina(abiertas);
      pintar();
      await calma();
      expect(m.sellarConLlave({}, p)).not.toBeNull();
      expect(linea()).toBe(REVISANDO);
      mirado(APARATO);
      await calma();
      expect(abiertas.n).toBe(1);
    });
  });

  it("con la cuenta activada de verdad (lo sabe sin red), va al proveedor enseguida, sin esperas ni textos nuevos", async () => {
    await enOficial(async () => {
      h.local = { activacion: "lista" };
      h.estadoOficial = () => new Promise(() => undefined);
      const abiertas = { n: 0 };
      const { m, pintar, p } = await pagina(abiertas);
      pintar();
      await calma();
      expect(m.sellarConLlave({}, p)).toBeNull();
      expect(linea()).toBe("");
      expect(abiertas.n).toBe(0);
    });
  });

  it("con la cuenta activada que dice la lectura con red, el toque que esperaba sigue por el proveedor", async () => {
    await enOficial(async () => {
      let contestar: (e: { activacion: string }) => void = () => undefined;
      h.estadoOficial = () => new Promise((r) => (contestar = r));
      const abiertas = { n: 0 };
      const { m, pintar, p } = await pagina(abiertas);
      pintar();
      await calma();
      expect(m.sellarConLlave({}, p)).not.toBeNull();
      contestar({ activacion: "lista" });
      await calma();
      expect(p.toques).toEqual(["proveedor"]);
      expect(abiertas.n).toBe(0);
      expect(linea()).toBe("");
      // Ya se sabe: el toque siguiente va derecho.
      expect(m.sellarConLlave({}, p)).toBeNull();
    });
  });

  it("si la lectura no vuelve, el toque espera con tope y sigue como siempre; el botón no queda en Revisando", async () => {
    await enOficial(async () => {
      h.estadoOficial = () => new Promise(() => undefined);
      const abiertas = { n: 0 };
      const { m, pintar, p } = await pagina(abiertas);
      pintar();
      await calma();
      vi.useFakeTimers();
      expect(m.sellarConLlave({}, p)).not.toBeNull();
      expect(p.toques).toEqual([]);
      await vi.advanceTimersByTimeAsync(m.TOPE_DE_LAS_LECTURAS_MS + 10);
      expect(p.toques).toEqual(["proveedor"]);
      expect(boton().disabled).toBe(false);
      expect(boton().textContent).not.toBe("Revisando…");
      expect(linea()).toBe("");
    });
  });

  it("quien ya esperó el tope entero no vuelve a esperar en el toque siguiente", async () => {
    await enOficial(async () => {
      h.estadoOficial = () => new Promise(() => undefined);
      const abiertas = { n: 0 };
      const { m, pintar, p } = await pagina(abiertas);
      pintar();
      await calma();
      vi.useFakeTimers();
      expect(m.sellarConLlave({}, p)).not.toBeNull();
      await vi.advanceTimersByTimeAsync(m.TOPE_DE_LAS_LECTURAS_MS + 10);
      expect(p.toques).toEqual(["proveedor"]);
      // Otro sorteo, y la lectura sigue sin volver: va derecho como siempre.
      expect(m.sellarConLlave({}, p)).toBeNull();
      expect(linea()).toBe("");
    });
  });

  it("si mientras espera la persona hace otra cosa, no sigue sola: pide otro toque", async () => {
    await enOficial(async () => {
      let contestar: (e: { activacion: string }) => void = () => undefined;
      h.estadoOficial = () => new Promise((r) => (contestar = r));
      const abiertas = { n: 0 };
      const { m, pintar, p } = await pagina(abiertas);
      pintar();
      await calma();
      expect(m.sellarConLlave({}, p)).not.toBeNull();
      document.dispatchEvent(new Event("pointerdown"));
      contestar({ activacion: "falta" });
      await calma();
      expect(p.toques).toEqual([]);
      expect(abiertas.n).toBe(0);
      expect(linea()).toBe("Ya está. Tocá Sellar otra vez.");
      expect(boton().textContent).not.toBe("Revisando…");
    });
  });

  it("si el kit del proveedor se entera sin red de que la cuenta está activada, el toque no espera a la lectura con red", async () => {
    await enOficial(async () => {
      h.estadoOficial = () => new Promise(() => undefined);
      const abiertas = { n: 0 };
      const { m, pintar, p } = await pagina(abiertas);
      pintar();
      await calma();
      // La lectura con red sigue colgada, y mientras tanto el kit ya sabe que la cuenta existe.
      h.local = { activacion: "lista" };
      expect(m.sellarConLlave({}, p)).toBeNull();
      expect(linea()).toBe("");
      expect(abiertas.n).toBe(0);
    });
  });
});

describe("quien ya activó su cuenta del proveedor, en Oficial", () => {
  async function pagina(abiertas: { n: number }) {
    h.modulo = { contextoDelArmado: () => null, laLlaveDeLaPagina: () => llaveQueDecide(abiertas) };
    const m = await import("./llave-sello");
    await precalentar();
    const pintar = deEstaPrueba((): void => {
      m.caminoDelBoton(boton(), pintar);
      m.pintarElBoton(boton());
    });
    return { m, pintar, p: paginaQueSella(m) };
  }

  it("con la activación anotada por una lectura de antes, el kit sin saber y la lectura con red tardando, sella enseguida y sin la línea", async () => {
    await enOficial(async () => {
      const { anotarActivada } = await import("../llave/activada");
      anotarActivada("mainnet", "GAAA", localStorage);
      // El kit todavía no sabe nada y la lectura con red tarda 3 s.
      h.local = { activacion: "no-se-sabe" };
      h.estadoOficial = () => new Promise((r) => setTimeout(() => r({ activacion: "lista" }), 3_000));
      const abiertas = { n: 0 };
      const { m, pintar, p } = await pagina(abiertas);
      pintar();
      await calma();
      expect(m.sellarConLlave({}, p)).toBeNull();
      expect(linea()).toBe("");
      expect(boton().textContent).not.toBe("Revisando…");
      expect(abiertas.n).toBe(0);
      // Ni siquiera se pregunta: la activación no se deshace.
      expect(h.lecturas).toBe(0);
    });
  });

  it("lo que dijo la lectura queda anotado: en la página siguiente su primer toque ya no espera", async () => {
    await enOficial(async () => {
      h.estadoOficial = async () => ({ activacion: "lista" });
      const abiertas = { n: 0 };
      const primera = await pagina(abiertas);
      primera.pintar();
      await calma();
      expect(h.lecturas).toBe(1);
      // Otra página: la lectura con red ya no contesta, y el kit todavía no sabe.
      vi.resetModules();
      const { network } = await import("../stellar/config");
      const antes = network.name;
      (network as { name: string }).name = "mainnet";
      try {
        h.estadoOficial = () => new Promise(() => undefined);
        h.local = { activacion: "no-se-sabe" };
        const otra = await pagina(abiertas);
        otra.pintar();
        await calma();
        expect(otra.m.sellarConLlave({}, otra.p)).toBeNull();
        expect(linea()).toBe("");
      } finally {
        // Esta página queda abierta en las pruebas que siguen: vuelve a la red de antes, como `enOficial`.
        (network as { name: string }).name = antes;
      }
    });
  });

  it("la activación de otra persona de este navegador no cuenta", async () => {
    await enOficial(async () => {
      const { anotarActivada } = await import("../llave/activada");
      anotarActivada("mainnet", "GBBB", localStorage);
      h.estadoOficial = () => new Promise(() => undefined);
      const abiertas = { n: 0 };
      const { m, pintar, p } = await pagina(abiertas);
      pintar();
      await calma();
      expect(m.sellarConLlave({}, p)).not.toBeNull();
      expect(linea()).toBe(REVISANDO);
    });
  });
});

describe("el tope de todo el toque", () => {
  it("la espera de las lecturas descuenta lo que el mismo toque ya esperó antes, y mientras tanto el módulo ya baja", async () => {
    await enOficial(async () => {
      h.estadoOficial = () => new Promise(() => undefined);
      const m = await import("./llave-sello");
      await precalentar();
    await precalentar();
      const pintar = deEstaPrueba((): void => {
        m.caminoDelBoton(boton(), pintar);
        m.pintarElBoton(boton());
      });
      const p = paginaQueSella(m);
      pintar();
      await calma();
      vi.useFakeTimers();
      // Este toque ya esperó 13,5 s a lo del botón de sellar (`freeze.ts`): le queda 1,5 s.
      m.seguirElMismoToque(Date.now() - (m.TOPE_DEL_TOQUE_MS - 1_500));
      expect(m.sellarConLlave({}, p)).not.toBeNull();
      expect(linea()).toBe(REVISANDO);
      // El módulo de la llave empieza a bajar junto con las lecturas, no después.
      expect(h.cargas).toBe(1);
      await vi.advanceTimersByTimeAsync(1_600);
      // Pasado lo que le quedaba (y no los 3 s enteros), sigue como siempre.
      expect(p.toques).toEqual(["proveedor"]);
      expect(boton().textContent).not.toBe("Revisando…");
    });
  });

  it("un toque nuevo no hereda lo que esperó otro de antes", async () => {
    await enOficial(async () => {
      h.estadoOficial = () => new Promise(() => undefined);
      const m = await import("./llave-sello");
      await precalentar();
    await precalentar();
      const pintar = deEstaPrueba((): void => {
        m.caminoDelBoton(boton(), pintar);
        m.pintarElBoton(boton());
      });
      const p = paginaQueSella(m);
      pintar();
      await calma();
      vi.useFakeTimers();
      m.seguirElMismoToque(Date.now() - (m.TOPE_DEL_TOQUE_MS - 1_500));
      // Pasa más de un segundo antes del toque: es otro toque, con su espera entera.
      await vi.advanceTimersByTimeAsync(1_100);
      expect(m.sellarConLlave({}, p)).not.toBeNull();
      await vi.advanceTimersByTimeAsync(1_600);
      expect(p.toques).toEqual([]);
      await vi.advanceTimersByTimeAsync(m.TOPE_DE_LAS_LECTURAS_MS);
      expect(p.toques).toEqual(["proveedor"]);
    });
  });
});

describe("la lectura de la activación", () => {
  async function pagina(abiertas: { n: number }) {
    h.modulo = { contextoDelArmado: () => null, laLlaveDeLaPagina: () => llaveQueDecide(abiertas) };
    const m = await import("./llave-sello");
    await precalentar();
    const pintar = deEstaPrueba((): void => {
      m.caminoDelBoton(boton(), pintar);
      m.pintarElBoton(boton());
    });
    return { m, pintar, p: paginaQueSella(m) };
  }

  it("si no sabe, se vuelve a leer, y no deja la cuenta como activada para siempre", async () => {
    await enOficial(async () => {
      const respuestas = [{ activacion: "no-se-sabe" }, { activacion: "falta" }];
      h.estadoOficial = async () => respuestas.shift() ?? { activacion: "falta" };
      const abiertas = { n: 0 };
      const { m, pintar, p } = await pagina(abiertas);
      vi.useFakeTimers();
      pintar();
      await vi.advanceTimersByTimeAsync(0);
      expect(h.lecturas).toBe(1);
      await vi.advanceTimersByTimeAsync(m.REINTENTO_DE_LA_ACTIVACION_MS + 10);
      expect(h.lecturas).toBe(2);
      vi.useRealTimers();
      expect(m.sellarConLlave({}, p)).not.toBeNull();
      expect(abiertas.n).toBe(1);
    });
  });

  it("si mientras se leía entró otra persona, lo que sabe el kit de ella no queda anotado a nombre de la primera", async () => {
    await enOficial(async () => {
      h.estadoOficial = () => new Promise(() => undefined);
      const abiertas = { n: 0 };
      const { m, pintar, p } = await pagina(abiertas);
      // Empieza la lectura de Ana, y antes de que vuelva entra Beto, que ya activó su cuenta.
      pintar();
      h.sesion = { address: "GBBB", label: "google" };
      h.local = { activacion: "lista" };
      await calma();
      // Vuelve Ana, que no la activó: a ella todavía se le puede ofrecer preparar el aparato.
      h.sesion = { address: "GAAA", label: "google" };
      h.local = { activacion: "no-se-sabe" };
      expect(m.sellarConLlave({}, p)).not.toBeNull();
      expect(linea()).toBe(REVISANDO);
    });
  });

  it("si no contesta, tiene tope y se vuelve a leer", async () => {
    await enOficial(async () => {
      let n = 0;
      h.estadoOficial = () => (n++ === 0 ? new Promise(() => undefined) : Promise.resolve({ activacion: "falta" }));
      const abiertas = { n: 0 };
      const { m, pintar, p } = await pagina(abiertas);
      vi.useFakeTimers();
      pintar();
      await vi.advanceTimersByTimeAsync(0);
      expect(h.lecturas).toBe(1);
      await vi.advanceTimersByTimeAsync(m.TOPE_DE_LA_ACTIVACION_MS + m.REINTENTO_DE_LA_ACTIVACION_MS + 20);
      expect(h.lecturas).toBe(2);
      vi.useRealTimers();
      expect(m.sellarConLlave({}, p)).not.toBeNull();
      expect(abiertas.n).toBe(1);
    });
  });
});

/**
 * Con el ingreso propio, preparar el aparato no se ofrece en el toque (#557). Entonces el toque no espera ni baja el módulo de la
 * llave si solo haría falta para eso (#576): quien entró con la cuenta del proveedor sella enseguida por su camino. Sin la bandera,
 * como antes.
 */
describe("con el ingreso propio, el toque no espera el módulo para algo que no va a ofrecer", () => {
  afterEach(() => void vi.unstubAllEnvs());

  /** La página con el botón ya pintado y lo de fondo leído (el aparato y Mis sorteos), sin el módulo. */
  async function pintada() {
    const m = await import("./llave-sello");
    await precalentar();
    const pintar = deEstaPrueba((): void => {
      m.caminoDelBoton(boton(), pintar);
      m.pintarElBoton(boton());
    });
    pintar();
    await calma();
    pintar();
    return { m, p: paginaQueSella(m) };
  }

  it("a quien entró con la cuenta del proveedor, el toque sigue enseguida por su camino: no baja el módulo ni dice que espera", async () => {
    vi.stubEnv("VITE_LLAVE", "prueba");
    vi.stubEnv("VITE_INGRESO_PROPIO", "1");
    const { m, p } = await pintada();
    expect(boton().dataset.llaveCamino).toBeUndefined();
    expect(m.sellarConLlave({}, p)).toBeNull();
    expect(h.cargas).toBe(0);
    expect(linea()).toBe("");
    expect(boton().dataset.llave).toBeUndefined();
  });

  it("sin la bandera, como antes: el toque baja el módulo y lo espera", async () => {
    vi.stubEnv("VITE_LLAVE", "prueba");
    const { m, p } = await pintada();
    expect(m.sellarConLlave({}, p)).not.toBeNull();
    expect(h.cargas).toBe(1);
    expect(linea()).toBe(PREPARANDO);
  });

  it("con el camino de preparar el aparato el botón no es de la llave: la caja de la red de hoy no se suelta (#576)", async () => {
    vi.stubEnv("VITE_LLAVE", "prueba");
    vi.stubEnv("VITE_INGRESO_PROPIO", "1");
    const m = await import("./llave-sello");
    boton().dataset.llaveCamino = "pedir-aparato";
    expect(m.tomaElBoton()).toBe(false);
    boton().dataset.llaveCamino = "llave";
    expect(m.tomaElBoton()).toBe(true);
  });

  it("con la sesión propia, preparar el aparato sí toma el botón: esa sesión sella solo con la llave, igual que en el toque", async () => {
    vi.stubEnv("VITE_LLAVE", "prueba");
    vi.stubEnv("VITE_INGRESO_PROPIO", "1");
    const m = await import("./llave-sello");
    h.sesion = { address: "tk:ana", label: "Tinkazo" };
    boton().dataset.llaveCamino = "pedir-aparato";
    expect(m.tomaElBoton()).toBe(true);
  });

  it("sin la bandera, preparar el aparato toma el botón como antes", async () => {
    vi.stubEnv("VITE_LLAVE", "prueba");
    const m = await import("./llave-sello");
    boton().dataset.llaveCamino = "pedir-aparato";
    expect(m.tomaElBoton()).toBe(true);
  });
});
