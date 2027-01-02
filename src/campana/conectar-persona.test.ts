import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { descifrarEquipo } from "../equipos/datos";
import { fetchFalso, type Llamada, type Paso } from "../sala/fetch-falso";
import type { DepsDelCelular, SesionDelCelular } from "./celular";
import { depsDePersona, ENTRADA_EN_CURSO_MS, type PiezasDeLaPersona } from "./conectar-persona";
import { campanaDeEjemplo } from "./ejemplo";
import type { BotonDeGoogleDeVerdad } from "./google";
import { SIN_CUENTA } from "./memoria";
import { TEXTOS_DEL_PERFIL } from "./textos-perfil";

const esperaReal = globalThis.setTimeout;
/** Los textos del perfil en el idioma de la base de las pruebas: la conexión los saca de su propio diccionario. */
const DEL_PERFIL = TEXTOS_DEL_PERFIL.es;

const SERVICIO = "https://servicio.example.org";
const SALA = "ABCDEFGH";
const CLAVE = "abcdefghijklmnopqrstuv";
const PASE = "ABCDEFGHIJKL";
const AHORA = 1_800_000_000_000;
const ESTADO_BUENO = { fase: "abierta", total: 5, cierraMs: AHORA + 3_600_000, pase: "vale" };
const YO_ANOTADA = { fase: "abierta", total: 5, cierraMs: AHORA + 3_600_000, anotada: true };
const ALTA_OK: Paso = { estado: 201, cuerpo: { anotada: true } };
const error = (estado: number, motivo: string): Paso => ({ estado, cuerpo: { error: motivo } });

const tokenDe = (nombre: string): string => {
  const parte = (o: unknown): string => Buffer.from(JSON.stringify(o)).toString("base64url");
  return `${parte({ alg: "RS256" })}.${parte({ name: nombre, email: "ana@example.org" })}.firma`;
};

function almacenFalso(): Storage {
  const datos = new Map<string, string>();
  return {
    get length() {
      return datos.size;
    },
    clear: () => datos.clear(),
    getItem: (clave) => datos.get(clave) ?? null,
    key: (n) => [...datos.keys()][n] ?? null,
    removeItem: (clave) => {
      datos.delete(clave);
    },
    setItem: (clave, valor) => {
      datos.set(clave, valor);
    },
  };
}

interface Montaje {
  deps: DepsDelCelular;
  llamadas: Llamada[];
  memoria: Storage;
  /**
   * La persona toca el botón de Google que se acaba de montar y Google entrega su token. Con `sinToque`, Google no avisa del
   * toque, como un botón que no tuviera ese aviso.
   */
  entrar: (credencial: string, o?: { sinToque?: boolean }) => SesionDelCelular | null;
  /** Monta el botón de Google, como cuando se pinta la previa, sin que nadie lo toque todavía. */
  montarBoton: () => void;
  /** La persona toca el último botón montado. */
  tocar: () => void;
  /** Google entrega el token al último botón montado, como hace el de verdad. */
  entregar: (credencial: string) => SesionDelCelular | null;
  /** El último botón montado avisa que la entrada falló. */
  fallar: () => void;
  bloqueos: string[];
  /** La línea provisoria que cada montaje del botón de Google recibió. */
  esperas: (string | undefined)[];
  /** El `cada` de la base: lo que la página le pide al reloj. */
  cada: ReturnType<typeof vi.fn>;
}

function montar(guion: Record<string, Paso[]>, o: { enLinea?: boolean; memoria?: Storage; congelado?: boolean } = {}): Montaje {
  const { f, llamadas } = fetchFalso(guion);
  const memoria = o.memoria ?? almacenFalso();
  let alEntrar: (credencial: string) => void = () => undefined;
  let alTocar: (() => void) | undefined;
  let alFallar: (falla: "google") => void = () => undefined;
  const esperas: (string | undefined)[] = [];
  const google: BotonDeGoogleDeVerdad = {
    montar: (_contenedor, entrar, fallar, textoDeEspera, tocado) => {
      alEntrar = entrar;
      alFallar = fallar;
      alTocar = tocado;
      esperas.push(textoDeEspera);
      return () => undefined;
    },
  };
  const bloqueos: string[] = [];
  const cada = vi.fn((_f: () => void, _ms: number, _modo?: "azar" | "exacta") => () => undefined);
  const piezas: PiezasDeLaPersona = {
    base: {
      tx: (clave) => clave,
      idioma: () => "es",
      enApp: false,
      ahora: () => Date.now(),
      cada,
      visible: () => true,
      alVolver: () => () => undefined,
      vibrar: () => undefined,
      movimientoReducido: () => true,
    },
    campana: campanaDeEjemplo(AHORA),
    servicio: SERVICIO,
    sala: SALA,
    clave: CLAVE,
    pase: PASE,
    google,
    memoria,
    red: "testnet",
    enLinea: () => o.enLinea ?? true,
    enlace: () => "https://tinkazo.example.org/participar.html?c=x",
    bloquear: async (nombre, trabajo) => {
      bloqueos.push(nombre);
      return trabajo();
    },
    // Con el reloj congelado el tope del toque no se pasa, así que cada pedido sin respuesta espera y se vuelve a intentar.
    dep: { fetch: f, azar: () => 0.5, ...(o.congelado ? { ahora: () => AHORA } : {}) },
  };
  const deps = depsDePersona(piezas);
  let sesion: SesionDelCelular | null = null;
  const montarBoton = (): void => {
    deps.persona?.google.montar({} as HTMLElement, (s) => {
      sesion = s;
    }, () => undefined);
  };
  const tocar = (): void => alTocar?.();
  const entregar = (credencial: string): SesionDelCelular | null => {
    sesion = null;
    alEntrar(credencial);
    return sesion;
  };
  const entrar = (credencial: string, e: { sinToque?: boolean } = {}): SesionDelCelular | null => {
    montarBoton();
    if (!e.sinToque) tocar();
    return entregar(credencial);
  };
  const fallar = (): void => alFallar("google");
  return { deps, llamadas, memoria, entrar, montarBoton, tocar, entregar, fallar, bloqueos, cada, esperas };
}

/**
 * Hace avanzar el reloj falso, de a `paso`, hasta que la promesa termine. El cifrado del nombre es de WebCrypto y se resuelve
 * en tiempo real, no con el reloj falso: en una máquina cargada puede llegar después de varios avances, y un reloj que ya no
 * avanza deja el pedido esperando para siempre. Entre un avance y otro se deja pasar un instante real.
 */
async function avanzarHasta<T>(promesa: Promise<T>, paso: number): Promise<T> {
  let terminada = false;
  const marcar = (): void => {
    terminada = true;
  };
  promesa.then(marcar, marcar);
  for (let vuelta = 0; vuelta < 400 && !terminada; vuelta += 1) {
    await vi.advanceTimersByTimeAsync(paso);
    if (!terminada) await new Promise<void>((resolver) => esperaReal(resolver, 2));
  }
  return promesa;
}

/** Deja correr el reloj falso hasta que todo lo pendiente termine. */
const correr = <T>(promesa: Promise<T>, ms = 300_000): Promise<T> => avanzarHasta(promesa, ms);

/** Como `correr`, pero en pasos más cortos: entre uno y otro el reloj falso deja avanzar lo que no depende de él. */
const correrDeAPoco = <T>(promesa: Promise<T>): Promise<T> => avanzarHasta(promesa, 5_000);

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(AHORA);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("depsDePersona", () => {
  it("la entrada es el botón de Google: da la sesión sin cuenta y con el nombre del perfil", () => {
    const { entrar } = montar({});
    expect(entrar(tokenDe("Ana Pérez"))).toEqual({ cuenta: SIN_CUENTA, nombre: "Ana P." });
  });

  it("entradaEnCurso dice si se tocó el botón de Google y el token todavía no llegó", () => {
    const { deps, montarBoton, tocar, entregar } = montar({});
    expect(deps.entradaEnCurso?.()).toBe(false);
    montarBoton();
    expect(deps.entradaEnCurso?.()).toBe(false);
    tocar();
    expect(deps.entradaEnCurso?.()).toBe(true);
    entregar(tokenDe("Ana Pérez"));
    expect(deps.entradaEnCurso?.()).toBe(false);
  });

  it("un toque viejo ya no cuenta como entrada en curso: Google no avisa cuando se cierra su ventana sin entrar", () => {
    const { deps, montarBoton, tocar } = montar({});
    montarBoton();
    tocar();
    vi.advanceTimersByTime(ENTRADA_EN_CURSO_MS - 1);
    expect(deps.entradaEnCurso?.()).toBe(true);
    vi.advanceTimersByTime(1);
    expect(deps.entradaEnCurso?.()).toBe(false);
    // Un toque nuevo abre otra entrada, con su propio plazo.
    tocar();
    expect(deps.entradaEnCurso?.()).toBe(true);
  });

  it("un reloj del equipo que retrocede no deja la entrada en curso para siempre, y uno que se corrige un poco no la corta", () => {
    const { deps, montarBoton, tocar } = montar({});
    montarBoton();
    tocar();
    vi.setSystemTime(AHORA - 2_000);
    expect(deps.entradaEnCurso?.()).toBe(true);
    vi.setSystemTime(AHORA - ENTRADA_EN_CURSO_MS);
    expect(deps.entradaEnCurso?.()).toBe(false);
    vi.setSystemTime(AHORA + ENTRADA_EN_CURSO_MS - 1);
    expect(deps.entradaEnCurso?.()).toBe(true);
  });

  it("la entrada deja de estar en curso cuando el botón avisa que falló o cuando se arma un botón nuevo", () => {
    const { deps, montarBoton, tocar, fallar } = montar({});
    montarBoton();
    tocar();
    expect(deps.entradaEnCurso?.()).toBe(true);
    fallar();
    expect(deps.entradaEnCurso?.()).toBe(false);
    tocar();
    expect(deps.entradaEnCurso?.()).toBe(true);
    // La previa se pintó de nuevo y armó otro botón: la ventana del anterior ya no tiene a quién contestarle.
    montarBoton();
    expect(deps.entradaEnCurso?.()).toBe(false);
  });

  it("un token que llega después de ese plazo entra igual", () => {
    const { deps, montarBoton, tocar, entregar } = montar({});
    montarBoton();
    tocar();
    vi.advanceTimersByTime(ENTRADA_EN_CURSO_MS + 60_000);
    expect(deps.entradaEnCurso?.()).toBe(false);
    expect(entregar(tokenDe("Ana Pérez"))).toEqual({ cuenta: SIN_CUENTA, nombre: "Ana P." });
    expect(deps.entradaEnCurso?.()).toBe(false);
  });

  it("la línea provisoria del botón llega a Google tal cual, para que no quede un hueco en blanco", () => {
    const { deps, esperas } = montar({});
    deps.persona?.google.montar({} as HTMLElement, () => undefined, () => undefined, "Un momento…");
    deps.persona?.google.montar({} as HTMLElement, () => undefined, () => undefined);
    expect(esperas).toEqual(["Un momento…", undefined]);
  });

  it("no hay sesión que retomar ni ventana de entrada, y no se declara ninguna lectura de cuenta", async () => {
    const { deps } = montar({});
    expect(await deps.sesion()).toBeNull();
    await expect(deps.entrar()).rejects.toThrow("google");
    expect(deps.cuenta).toBeUndefined();
    expect(deps.soltarSesion).toBeUndefined();
    expect(deps.nombreTardio).toBeUndefined();
    expect(deps.costoDelRetiro()).toBeNull();
  });

  it("la ventana rápida del resultado va encendida, con el azar que reparte el primer pedido", () => {
    const { deps } = montar({});
    expect(deps.ventanaRapida).toBe(true);
    expect(deps.azar?.()).toBe(0.5);
  });

  it("lo público se pide a la sala con el pase", async () => {
    const { deps, llamadas } = montar({ estado: [{ estado: 200, cuerpo: ESTADO_BUENO }] });
    expect(await deps.publico()).toMatchObject({ fase: "abierta", total: 5, pase: "vale" });
    expect(llamadas[0]?.url).toBe(`${SERVICIO}/v1/sala/${SALA}/campana/estado?p=${PASE}`);
  });

  it("anotar manda el token de Google, el nombre cifrado con la clave del QR, la llave y el pase", async () => {
    const { deps, llamadas, entrar, bloqueos } = montar({ alta: [ALTA_OK] });
    const token = tokenDe("Ana Pérez");
    const sesion = entrar(token);
    const r = await correr(deps.anotar(sesion?.nombre ?? null, () => undefined));
    expect(r).toEqual({ ok: true, ya: false });
    expect(bloqueos).toEqual([`tinkazo.campana.alta.${SALA}`]);
    const cuerpo = JSON.parse(String(llamadas[0]?.init.body)) as Record<string, string>;
    expect(Object.keys(cuerpo).sort()).toEqual(["d", "google", "llave", "p"]);
    expect(cuerpo.google).toBe(token);
    expect(cuerpo.p).toBe(PASE);
    expect(await descifrarEquipo(CLAVE, cuerpo.d ?? "")).toMatchObject({ nombre: "Ana P." });
  });

  it("el token no se manda más de una vez cuando el alta salió bien, y no se guarda en ningún lado", async () => {
    const { deps, entrar, memoria } = montar({ alta: [ALTA_OK] });
    const token = tokenDe("Ana");
    entrar(token);
    await correr(deps.anotar("Ana", () => undefined));
    expect(await correr(deps.anotar("Ana", () => undefined))).toEqual({ ok: false, motivo: "sesion" });
    expect(JSON.stringify(Object.fromEntries([...Array(memoria.length).keys()].map((n) => [n, memoria.getItem(memoria.key(n) ?? "")])))).not.toContain(token);
  });

  it("sin haber entrado con Google no se anota nada", async () => {
    const { deps, llamadas } = montar({ alta: [ALTA_OK] });
    expect(await correr(deps.anotar(null, () => undefined))).toEqual({ ok: false, motivo: "sesion" });
    expect(llamadas).toHaveLength(0);
  });

  it("sin conexión ni se manda", async () => {
    const { deps, llamadas, entrar } = montar({ alta: [ALTA_OK] }, { enLinea: false });
    entrar(tokenDe("Ana"));
    expect(await correr(deps.anotar("Ana", () => undefined))).toEqual({ ok: false, motivo: "red" });
    expect(llamadas).toHaveLength(0);
  });

  it("una sesión que la sala rechazó no se vuelve a mandar: hay que entrar de nuevo", async () => {
    const { deps, llamadas, entrar } = montar({ alta: [error(401, "sesion")] });
    entrar(tokenDe("Ana"));
    expect(await correr(deps.anotar("Ana", () => undefined))).toEqual({ ok: false, motivo: "sesion" });
    expect(await correr(deps.anotar("Ana", () => undefined))).toEqual({ ok: false, motivo: "sesion" });
    expect(llamadas.filter((l) => l.ruta === "alta")).toHaveLength(1);
  });

  it("si la respuesta se perdió, se repite el alta con el mismo token y la sala la reconoce: cuenta como anotada", async () => {
    const { deps, llamadas, entrar } = montar({
      alta: ["corte", "corte", { estado: 200, cuerpo: { anotada: true, ya: true } }],
      yo: [{ estado: 200, cuerpo: YO_ANOTADA }],
    }, { congelado: true });
    const token = tokenDe("Ana");
    entrar(token);
    expect(await correrDeAPoco(deps.anotar("Ana", () => undefined))).toEqual({ ok: true, ya: true });
    const altas = llamadas.filter((l) => l.ruta === "alta");
    expect(altas).toHaveLength(3);
    expect((JSON.parse(String(altas[2]?.init.body)) as { google: string }).google).toBe(token);
    // Lo que dice la llave del celular no prueba que esta persona quedó anotada: no se pregunta.
    expect(llamadas.some((l) => l.ruta === "yo")).toBe(false);
  });

  it("si otra persona usó antes este celular, su anotación no da por anotada a quien falló", async () => {
    const { deps, llamadas, entrar } = montar({ alta: ["corte"], yo: [{ estado: 200, cuerpo: YO_ANOTADA }] }, { congelado: true });
    entrar(tokenDe("Beto"));
    expect(await correrDeAPoco(deps.anotar("Beto", () => undefined))).toEqual({ ok: false, motivo: "red" });
    expect(llamadas.some((l) => l.ruta === "yo")).toBe(false);
  });

  it("si al repetir la sala dice que el token no sirve, hay que entrar de nuevo", async () => {
    const { deps, entrar } = montar({ alta: ["corte", "corte", error(401, "sesion")] }, { congelado: true });
    entrar(tokenDe("Ana"));
    expect(await correrDeAPoco(deps.anotar("Ana", () => undefined))).toEqual({ ok: false, motivo: "sesion" });
    expect(await correr(deps.anotar("Ana", () => undefined))).toEqual({ ok: false, motivo: "sesion" });
  });

  it("si la sala dijo que no anotó nada (tope de la conexión), no se repite ni se pregunta", async () => {
    const { deps, llamadas, entrar } = montar({ alta: [error(429, "cupo-conexion")], yo: [{ estado: 200, cuerpo: YO_ANOTADA }] });
    entrar(tokenDe("Ana"));
    expect(await correr(deps.anotar("Ana", () => undefined))).toEqual({ ok: false, motivo: "wifi" });
    expect(llamadas.filter((l) => l.ruta === "alta")).toHaveLength(1);
    expect(llamadas.some((l) => l.ruta === "yo")).toBe(false);
  });

  it("si la sala dice que el tope es de la conexión, o de la persona, lo distingue sin repetir ni preguntar", async () => {
    for (const [por, motivo] of [["conexion", "wifi-conexion"], ["persona", "wifi"]] as const) {
      const { deps, llamadas, entrar } = montar({
        alta: [{ estado: 429, cuerpo: { error: "cupo-conexion", por } }],
        yo: [{ estado: 200, cuerpo: YO_ANOTADA }],
      });
      entrar(tokenDe("Ana"));
      expect(await correr(deps.anotar("Ana", () => undefined)), por).toEqual({ ok: false, motivo });
      expect(llamadas.filter((l) => l.ruta === "alta")).toHaveLength(1);
      expect(llamadas.some((l) => l.ruta === "yo")).toBe(false);
    }
  });

  it("si la respuesta se perdió y al repetir la sala frena con su tope, sea cual sea, queda el motivo de la red como antes", async () => {
    // La recuperación de una campaña de personas es repetir el alta, y solo después de una falla de red o del proveedor: un 429
    // contestado nunca la disparó. Con el campo `por` (conexión o persona) o sin él, el resultado es el mismo que en una sala
    // anterior: ni el aviso de la wifi ni una consulta por la llave.
    for (const cuerpo of [{ error: "cupo-conexion" }, { error: "cupo-conexion", por: "conexion" }, { error: "cupo-conexion", por: "persona" }]) {
      const { deps, llamadas, entrar } = montar({
        alta: ["corte", "corte", { estado: 429, cuerpo }],
        yo: [{ estado: 200, cuerpo: YO_ANOTADA }],
      }, { congelado: true });
      entrar(tokenDe("Ana"));
      expect(await correrDeAPoco(deps.anotar("Ana", () => undefined)), JSON.stringify(cuerpo)).toEqual({ ok: false, motivo: "red" });
      expect(llamadas.filter((l) => l.ruta === "alta"), JSON.stringify(cuerpo)).toHaveLength(3);
      expect(llamadas.some((l) => l.ruta === "yo"), JSON.stringify(cuerpo)).toBe(false);
    }
  });

  it("No soy yo suelta la llave de este celular: la próxima persona no hereda lo que anotó la anterior", async () => {
    const { deps, llamadas, entrar, memoria } = montar({ alta: [ALTA_OK], yo: [{ estado: 200, cuerpo: YO_ANOTADA }] });
    entrar(tokenDe("Ana"));
    await correr(deps.anotar("Ana", () => undefined));
    await deps.yo();
    const antes = (JSON.parse(String(llamadas.find((l) => l.ruta === "yo")?.init.body)) as { llave: string }).llave;
    await deps.salir();
    await deps.yo();
    const yos = llamadas.filter((l) => l.ruta === "yo");
    const despues = (JSON.parse(String(yos[1]?.init.body)) as { llave: string }).llave;
    expect(despues).not.toBe(antes);
    expect(memoria.getItem("tinkazo.equipo.llaves") ?? "").not.toContain(antes);
  });

  it("un rechazo que no se pudo perder no pregunta nada más", async () => {
    const { deps, llamadas, entrar } = montar({ alta: [error(409, "pase")] });
    entrar(tokenDe("Ana"));
    expect(await correr(deps.anotar("Ana", () => undefined))).toEqual({ ok: false, motivo: "pase" });
    expect(llamadas.some((l) => l.ruta === "yo")).toBe(false);
  });

  it("yo pregunta por la llave de este celular, la misma del alta, sin cuenta", async () => {
    const { deps, llamadas, entrar } = montar({ alta: [ALTA_OK], yo: [{ estado: 200, cuerpo: YO_ANOTADA }] });
    entrar(tokenDe("Ana"));
    await correr(deps.anotar("Ana", () => undefined));
    const llaveDelAlta = (JSON.parse(String(llamadas.find((l) => l.ruta === "alta")?.init.body)) as { llave: string }).llave;
    expect(await deps.yo()).toMatchObject({ anotada: true });
    expect(JSON.parse(String(llamadas.find((l) => l.ruta === "yo")?.init.body))).toEqual({ llave: llaveDelAlta });
  });

  it("si el aviso de No soy yo queda colgado, la consulta de lo propio sale igual a los pocos segundos y el aviso queda para la próxima", async () => {
    const memoria = almacenFalso();
    const [una, otra] = ["A".repeat(22), "B".repeat(22)];
    memoria.setItem(`tinkazo.sueltas.${SALA}`, `${una} ${otra} `);
    const { deps, llamadas } = montar({ yo: ["colgado", { estado: 200, cuerpo: YO_ANOTADA }] }, { memoria });
    const contesto = vi.fn();
    void deps.yo().then(contesto);
    await vi.advanceTimersByTimeAsync(3_900);
    expect(contesto).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(200);
    expect(contesto).toHaveBeenCalledWith(expect.objectContaining({ anotada: true }));
    const cuerpos = llamadas.map((l) => JSON.parse(String(l.init.body)) as { llave: string; suelta?: true });
    // Con la red colgada no se espera una vez por cada llave.
    expect(cuerpos[0]).toEqual({ llave: una, suelta: true });
    expect(cuerpos[1]).not.toHaveProperty("suelta");
    // Con la sala contestando de nuevo, las dos se avisan y ya no queda ninguna.
    await vi.advanceTimersByTimeAsync(10);
    expect(llamadas.slice(2).map((l) => JSON.parse(String(l.init.body)) as unknown)).toEqual([una, otra].map((llave) => ({ llave, suelta: true })));
    expect(memoria.getItem(`tinkazo.sueltas.${SALA}`)).toBe("");
  });

  it("llaveGuardada dice si este celular ya tiene su llave, sin crearla", async () => {
    const memoria = almacenFalso();
    const a = montar({ yo: [{ estado: 200, cuerpo: YO_ANOTADA }] }, { memoria });
    expect(a.deps.llaveGuardada?.()).toBe(false);
    expect(memoria.getItem("tinkazo.equipo.llaves")).toBeNull();
    await a.deps.yo();
    expect(a.deps.llaveGuardada?.()).toBe(true);
    // Otra pestaña del mismo navegador la ve; quien la suelta con No soy yo ya no la tiene.
    expect(montar({}, { memoria }).deps.llaveGuardada?.()).toBe(true);
    await a.deps.salir();
    expect(a.deps.llaveGuardada?.()).toBe(false);
  });

  it("la llave se guarda en el celular y es la misma al volver a abrir la página", async () => {
    const memoria = almacenFalso();
    const a = montar({ yo: [{ estado: 200, cuerpo: YO_ANOTADA }] }, { memoria });
    await a.deps.yo();
    const b = montar({ yo: [{ estado: 200, cuerpo: YO_ANOTADA }] }, { memoria });
    await b.deps.yo();
    expect(a.llamadas[0]?.init.body).toBe(b.llamadas[0]?.init.body);
  });

  it("el resultado nombra a las ganadoras por su línea", async () => {
    const linea = "p1:aaaaaaaaaaaaaaaaaaaaaaaaaa";
    const { deps } = montar({ resultado: [{ estado: 200, cuerpo: { sorteo: "5", ganadoras: [linea], comprobante: "/verificar.html?x=1" } }] });
    expect(await deps.resultado()).toEqual({ ganadoras: [linea], comprobante: "/verificar.html?x=1" });
  });

  it("las consultas de cada 15 segundos se estiran a 30, y las exactas y las del resultado no", () => {
    const { deps, cada } = montar({});
    deps.cada(() => undefined, 15_000);
    deps.cada(() => undefined, 15_000, "exacta");
    deps.cada(() => undefined, 8_000, "azar");
    // Con el azar a la mitad el factor es 1: 30 s la consulta estirada, y los otros dos como venían.
    expect(cada.mock.calls.map((c) => c[1])).toEqual([30_000, 15_000, 8_000]);
  });
});

describe("depsDePersona: los textos que dicen qué se guarda", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  const CLAVES_DEL_PERFIL = ["cpEntrarNotaPersona", "cpQueGuardamosPersona"];
  const OTRAS = ["cpEntrarNota", "cpQueGuardamos", "cpTitulo"];
  const prenderElSitio = (): void => {
    vi.stubEnv("VITE_ANOTARSE_SIN_BILLETERA", "1");
    vi.stubEnv("VITE_GUARDAR_PERFIL", "1");
  };
  const CON_PERFIL = { estado: 200, cuerpo: { ...ESTADO_BUENO, perfil: true } };
  const SIN_PERFIL = { estado: 200, cuerpo: ESTADO_BUENO };

  it("sin la bandera pide los textos de siempre, tal cual, también si la sala dice que guarda", async () => {
    const { deps } = montar({ estado: [CON_PERFIL] });
    for (const clave of [...CLAVES_DEL_PERFIL, ...OTRAS]) expect(deps.tx(clave), clave).toBe(clave);
    await deps.publico();
    for (const clave of [...CLAVES_DEL_PERFIL, ...OTRAS]) expect(deps.tx(clave), clave).toBe(clave);
  });

  it("con la bandera prendida y la sala sin confirmar, pide los de siempre: la pantalla no promete lo que no sabe", async () => {
    prenderElSitio();
    const { deps } = montar({ estado: [CON_PERFIL] });
    for (const clave of CLAVES_DEL_PERFIL) expect(deps.tx(clave), clave).toBe(clave);
  });

  it("con la bandera prendida y la sala que dice que guarda, cambia solo esos dos por los del perfil", async () => {
    prenderElSitio();
    const { deps } = montar({ estado: [CON_PERFIL] });
    await deps.publico();
    expect(deps.tx("cpEntrarNotaPersona")).toBe(DEL_PERFIL.cpEntrarNotaPerfil);
    expect(deps.tx("cpQueGuardamosPersona")).toBe(DEL_PERFIL.cpQueGuardamosPerfil);
    for (const clave of OTRAS) expect(deps.tx(clave), clave).toBe(clave);
  });

  it("con la bandera prendida y la sala apagada, que no trae el campo, o lo trae en otra cosa que true, pide los de siempre", async () => {
    prenderElSitio();
    for (const paso of [SIN_PERFIL, { estado: 200, cuerpo: { ...ESTADO_BUENO, perfil: false } }, { estado: 200, cuerpo: { ...ESTADO_BUENO, perfil: "true" } }, { estado: 200, cuerpo: { ...ESTADO_BUENO, perfil: 1 } }]) {
      const { deps } = montar({ estado: [paso] });
      await deps.publico();
      for (const clave of CLAVES_DEL_PERFIL) expect(deps.tx(clave), JSON.stringify(paso.cuerpo)).toBe(clave);
    }
  });

  it("sigue a la sala: si en la consulta siguiente ya no guarda, los textos vuelven a los de siempre", async () => {
    prenderElSitio();
    const { deps } = montar({ estado: [CON_PERFIL, SIN_PERFIL] });
    await deps.publico();
    expect(deps.tx("cpEntrarNotaPersona")).toBe(DEL_PERFIL.cpEntrarNotaPerfil);
    await deps.publico();
    expect(deps.tx("cpEntrarNotaPersona")).toBe("cpEntrarNotaPersona");
  });

  it("una consulta que falla no cambia lo que la sala había dicho", async () => {
    prenderElSitio();
    const { deps } = montar({ estado: [CON_PERFIL, "corte"] });
    await deps.publico();
    expect(await deps.publico()).toBe("red");
    expect(deps.tx("cpEntrarNotaPersona")).toBe(DEL_PERFIL.cpEntrarNotaPerfil);
  });
});

describe("depsDePersona: el permiso para guardar el perfil", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  const CON_PERFIL = { estado: 200, cuerpo: { ...ESTADO_BUENO, perfil: true } };
  const SIN_PERFIL = { estado: 200, cuerpo: ESTADO_BUENO };
  const prenderElSitio = (): void => {
    vi.stubEnv("VITE_ANOTARSE_SIN_BILLETERA", "1");
    vi.stubEnv("VITE_GUARDAR_PERFIL", "1");
  };

  /**
   * Anota a una persona y devuelve los cuerpos de los pedidos del alta, tal como salieron, y su token. `pantalla` es lo que la
   * persona vio: las consultas de la sala que la página hizo, una por una, y después de cada una la previa pidiendo los dos textos.
   * Sin consultas, la previa nunca se pintó.
   */
  async function cuerposDelAlta(
    guion: Paso[] = [ALTA_OK],
    congelado = false,
    pantalla: Paso[] = [],
  ): Promise<{ crudos: string[]; token: string }> {
    const { deps, llamadas, entrar } = montar({ alta: guion, ...(pantalla.length > 0 ? { estado: pantalla } : {}) }, { congelado });
    for (let i = 0; i < pantalla.length; i += 1) {
      await deps.publico();
      deps.tx("cpEntrarNotaPersona");
      deps.tx("cpQueGuardamosPersona");
    }
    const token = tokenDe("Ana Pérez");
    const sesion = entrar(token);
    const alta = deps.anotar(sesion?.nombre ?? null, () => undefined);
    await (congelado ? correrDeAPoco(alta) : correr(alta));
    return { crudos: llamadas.filter((l) => l.ruta === "alta").map((l) => String(l.init.body)), token };
  }

  /** El cuerpo de siempre, armado con lo que el pedido trae en sus cuatro campos: así se compara letra por letra. */
  const deSiempre = (crudo: string, token: string): string => {
    const leido = JSON.parse(crudo) as { d: string; llave: string };
    return JSON.stringify({ google: token, d: leido.d, llave: leido.llave, p: PASE });
  };

  it("sin la bandera, el cuerpo del alta es byte a byte el de siempre, aunque la sala diga que guarda", async () => {
    for (const pantalla of [[], [CON_PERFIL]]) {
      const { crudos, token } = await cuerposDelAlta([ALTA_OK], false, pantalla);
      expect(crudos).toHaveLength(1);
      expect(crudos[0]).toBe(deSiempre(crudos[0] ?? "", token));
      expect(crudos[0]).not.toContain("perfil");
    }
  });

  it("con la bandera y la sala que dice que guarda, suma perfil: true al final, y es lo único que cambia", async () => {
    prenderElSitio();
    const { crudos, token } = await cuerposDelAlta([ALTA_OK], false, [CON_PERFIL]);
    expect(crudos).toHaveLength(1);
    expect(crudos[0]).toBe(`${deSiempre(crudos[0] ?? "", token).slice(0, -1)},"perfil":true}`);
    expect((JSON.parse(crudos[0] ?? "{}") as { perfil?: unknown }).perfil).toBe(true);
  });

  it("con la bandera y la sala apagada, la pantalla no dijo que se guarda y el cuerpo es el de siempre", async () => {
    prenderElSitio();
    const { crudos, token } = await cuerposDelAlta([ALTA_OK], false, [SIN_PERFIL]);
    expect(crudos[0]).toBe(deSiempre(crudos[0] ?? "", token));
    expect(crudos[0]).not.toContain("perfil");
  });

  it("con la bandera y sin que la pantalla haya mostrado nada, no manda el permiso", async () => {
    prenderElSitio();
    const { crudos, token } = await cuerposDelAlta();
    expect(crudos[0]).toBe(deSiempre(crudos[0] ?? "", token));
  });

  it("si la sala dejó de guardar y la pantalla se pintó de nuevo con los textos de siempre, no manda el permiso", async () => {
    prenderElSitio();
    const { crudos, token } = await cuerposDelAlta([ALTA_OK], false, [CON_PERFIL, SIN_PERFIL]);
    expect(crudos[0]).toBe(deSiempre(crudos[0] ?? "", token));
  });

  it("si la sala vuelve a guardar y la pantalla se pintó de nuevo con los textos del perfil, lo manda", async () => {
    prenderElSitio();
    const { crudos } = await cuerposDelAlta([ALTA_OK], false, [SIN_PERFIL, CON_PERFIL]);
    expect(crudos[0]).toContain('"perfil":true');
  });

  const SIN_PERMISO: [string, Record<string, string>][] = [
    ["sin anotarse sin billetera", { VITE_ANOTARSE_SIN_BILLETERA: "", VITE_GUARDAR_PERFIL: "1" }],
    ["con la bandera en 0", { VITE_ANOTARSE_SIN_BILLETERA: "1", VITE_GUARDAR_PERFIL: "0" }],
    ["con la bandera en true", { VITE_ANOTARSE_SIN_BILLETERA: "1", VITE_GUARDAR_PERFIL: "true" }],
    ["con la bandera vacía", { VITE_ANOTARSE_SIN_BILLETERA: "1", VITE_GUARDAR_PERFIL: "" }],
  ];

  it.each(SIN_PERMISO)("%s no lo manda: el cuerpo es el de siempre, aunque la sala diga que guarda", async (_caso, entorno) => {
    for (const [nombre, valor] of Object.entries(entorno)) vi.stubEnv(nombre, valor);
    const { crudos, token } = await cuerposDelAlta([ALTA_OK], false, [CON_PERFIL]);
    expect(crudos[0]).toBe(deSiempre(crudos[0] ?? "", token));
  });

  it("el alta que se repite porque la respuesta se perdió lleva el mismo cuerpo, con su permiso", async () => {
    prenderElSitio();
    const { crudos } = await cuerposDelAlta(["corte", "corte", { estado: 200, cuerpo: { anotada: true, ya: true } }], true, [CON_PERFIL]);
    expect(crudos).toHaveLength(3);
    expect(new Set(crudos).size).toBe(1);
    expect(crudos[2]).toContain('"perfil":true');
  });
});

describe("depsDePersona: el permiso es el de la nota que estaba a la vista cuando la persona tocó el botón", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  const CON_PERFIL = { estado: 200, cuerpo: { ...ESTADO_BUENO, perfil: true } };
  const SIN_PERFIL = { estado: 200, cuerpo: ESTADO_BUENO };
  const prenderElSitio = (): void => {
    vi.stubEnv("VITE_ANOTARSE_SIN_BILLETERA", "1");
    vi.stubEnv("VITE_GUARDAR_PERFIL", "1");
  };

  /** La previa se pinta: pide la nota junto al botón y lo que se guarda, y arma el botón de Google. */
  const pintarLaPrevia = (m: Montaje): void => {
    m.deps.tx("cpEntrarNotaPersona");
    m.deps.tx("cpQueGuardamosPersona");
    m.montarBoton();
  };

  /** Lo que mandó el alta, ya leído. */
  async function anotar(m: Montaje): Promise<Record<string, unknown>> {
    const alta = m.deps.anotar("Ana P.", () => undefined);
    await avanzarHasta(alta, 300_000);
    return JSON.parse(String(m.llamadas.filter((l) => l.ruta === "alta").at(-1)?.init.body ?? "{}")) as Record<string, unknown>;
  }

  it("tocó con la nota de siempre y la sala empezó a guardar antes de que Google contestara: no manda el permiso", async () => {
    prenderElSitio();
    const m = montar({ estado: [SIN_PERFIL, CON_PERFIL], alta: [ALTA_OK] });
    await m.deps.publico();
    pintarLaPrevia(m);
    m.tocar();
    // Mientras la ventana de Google sigue abierta, la sala empieza a guardar y la previa se pinta de nuevo, con otro botón.
    await m.deps.publico();
    pintarLaPrevia(m);
    expect(m.deps.tx("cpEntrarNotaPersona")).toBe(DEL_PERFIL.cpEntrarNotaPerfil);
    m.entregar(tokenDe("Ana Pérez"));
    // Después de entrar, la pantalla dice lo que se va a guardar, que es lo de siempre.
    expect(m.deps.tx("cpQueGuardamosPersona")).toBe("cpQueGuardamosPersona");
    const cuerpo = await anotar(m);
    expect(cuerpo).not.toHaveProperty("perfil");
  });

  it("tocó con la nota del perfil a la vista: lo manda, aunque la previa se haya pintado de nuevo con la misma nota", async () => {
    prenderElSitio();
    const m = montar({ estado: [CON_PERFIL, CON_PERFIL], alta: [ALTA_OK] });
    await m.deps.publico();
    pintarLaPrevia(m);
    m.tocar();
    // La hora de cierre cambió y la previa se pintó entera otra vez, con la misma nota.
    await m.deps.publico();
    pintarLaPrevia(m);
    m.entregar(tokenDe("Ana Pérez"));
    expect(m.deps.tx("cpQueGuardamosPersona")).toBe(DEL_PERFIL.cpQueGuardamosPerfil);
    expect((await anotar(m)).perfil).toBe(true);
  });

  it("tocó con la nota del perfil y la sala dejó de guardar antes del alta: no lo manda y la pantalla vuelve a lo de siempre", async () => {
    prenderElSitio();
    const m = montar({ estado: [CON_PERFIL, SIN_PERFIL], alta: [ALTA_OK] });
    await m.deps.publico();
    pintarLaPrevia(m);
    m.tocar();
    m.entregar(tokenDe("Ana Pérez"));
    // En Hola, la consulta siguiente dice que la sala ya no guarda.
    await m.deps.publico();
    expect(m.deps.tx("cpQueGuardamosPersona")).toBe("cpQueGuardamosPersona");
    expect(await anotar(m)).not.toHaveProperty("perfil");
  });

  it("sin el aviso del toque, vale la nota de cuando llega el token, y solo si nunca cambió con la página abierta", async () => {
    prenderElSitio();
    const quieta = montar({ estado: [CON_PERFIL], alta: [ALTA_OK] });
    await quieta.deps.publico();
    pintarLaPrevia(quieta);
    quieta.entregar(tokenDe("Ana Pérez"));
    expect((await anotar(quieta)).perfil).toBe(true);
    // La nota cambió con la página abierta: la persona pudo tocar con el otro texto a la vista, y ante la duda no hay permiso.
    const cambiada = montar({ estado: [SIN_PERFIL, CON_PERFIL], alta: [ALTA_OK] });
    for (let i = 0; i < 2; i += 1) {
      await cambiada.deps.publico();
      pintarLaPrevia(cambiada);
    }
    cambiada.entregar(tokenDe("Ana Pérez"));
    expect(cambiada.deps.tx("cpQueGuardamosPersona")).toBe("cpQueGuardamosPersona");
    expect(await anotar(cambiada)).not.toHaveProperty("perfil");
  });

  it("quien dice No soy yo se lleva su permiso: la próxima persona decide con la nota que ve ella", async () => {
    prenderElSitio();
    const m = montar({ estado: [SIN_PERFIL, CON_PERFIL], alta: [ALTA_OK] });
    await m.deps.publico();
    pintarLaPrevia(m);
    m.tocar();
    m.entregar(tokenDe("Ana Pérez"));
    expect(m.deps.tx("cpQueGuardamosPersona")).toBe("cpQueGuardamosPersona");
    await m.deps.salir();
    // La sala ya guarda: la previa de la próxima persona lo dice, y su toque lo decide.
    await m.deps.publico();
    expect(m.deps.tx("cpQueGuardamosPersona")).toBe(DEL_PERFIL.cpQueGuardamosPerfil);
    pintarLaPrevia(m);
    m.tocar();
    m.entregar(tokenDe("Nora Díaz"));
    expect((await anotar(m)).perfil).toBe(true);
  });

  it("sin la bandera del sitio no hay permiso ni textos del perfil, toque como toque", async () => {
    const m = montar({ estado: [CON_PERFIL], alta: [ALTA_OK] });
    await m.deps.publico();
    pintarLaPrevia(m);
    expect(m.deps.tx("cpEntrarNotaPersona")).toBe("cpEntrarNotaPersona");
    m.tocar();
    m.entregar(tokenDe("Ana Pérez"));
    expect(await anotar(m)).not.toHaveProperty("perfil");
  });
});
