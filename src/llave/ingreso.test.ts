// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as botonDeLasCampanas from "../campana/google";
import type { GoogleId } from "../campana/google";
import { sujetoDelToken } from "./aparato";
import { ERRORES, aBase64url, type RespuestaDesafio } from "./contrato-portero";
import { anotarUnida, claveDe, sujetoDeLaCuenta } from "./estado";
import {
  MARGEN_PARA_CREAR_MS,
  PAUSA_TRAS_EL_TOQUE_MS,
  RENOVAR_DESAFIO_MS,
  VIDA_DEL_DESAFIO_MS,
  bajarElBotonDeLasCampanas,
  conNonce,
  montarIngreso,
  nonceDelToken,
  tokenParaElToque,
  tokenParaMandar,
  vigenciaDelToken,
  type DocumentoDelIngreso,
  type FallaConSalida,
  type IngresoListo,
  type OpcionesDelIngreso,
  type TokenDeGoogle,
} from "./ingreso";
import type { RespuestaDelPortero } from "./portero-llave";
import { olvidarSesiones } from "./sesion";

/**
 * El botón de Google de las campañas con el desafío del portero como `nonce`. Google es de mentira y hace lo que hace el de
 * verdad: guarda la configuración del último `initialize` y, cuando la persona elige su cuenta, llama a su `callback`.
 */

const T0 = 1_800_000_000_000;
const CLIENTE = "cliente-de-prueba.apps.example.org";
const SUB_ANA = "108843210987654321098";

/** Un token de Google con la carga que se le diga (la firma la verifica el portero, no esta página). */
const jwtCon = (carga: Record<string, unknown>): string =>
  `${aBase64url(new TextEncoder().encode('{"alg":"RS256","typ":"JWT"}'))}.${aBase64url(new TextEncoder().encode(JSON.stringify(carga)))}.${aBase64url(new Uint8Array(64).fill(9))}`;
const SESION = `tk1.${aBase64url(new TextEncoder().encode('{"v":1}'))}.${"m".repeat(43)}`;

interface Inicio {
  client_id: string;
  nonce?: string;
  callback: (r: { credential?: unknown }) => void;
}

/** Google de mentira: cada `initialize` reemplaza al anterior, y el botón es un elemento que aparece enseguida. */
function googleDeMentira() {
  const inicios: Inicio[] = [];
  const toques: Array<() => void> = [];
  const api: GoogleId = {
    initialize: (c) => void inicios.push(c as Inicio),
    renderButton: (contenedor, opciones) => {
      const boton = document.createElement("div");
      boton.className = "boton-de-google";
      boton.dataset.idioma = opciones.locale;
      contenedor.append(boton);
      if (opciones.click_listener) toques.push(opciones.click_listener);
    },
  };
  return {
    api,
    inicios,
    /** La persona elige su cuenta: Google llama al callback del último initialize. */
    entregar: (jwt: string) => inicios.at(-1)?.callback({ credential: jwt }),
    /** El toque en el último botón armado. */
    tocar: () => toques.at(-1)?.(),
    ultimoNonce: () => inicios.at(-1)?.nonce,
  };
}

type Desafios = Array<RespuestaDelPortero<"desafio"> | null>;

/**
 * Un portero de mentira para las rutas 1 y 2. `desafios` y `entradas` dicen qué contesta cada pedido (sin guion, bien). Un
 * null deja el pedido en camino hasta `soltar` o `soltarEntrada`.
 */
function porteroDeMentira(guion: { desafios?: Desafios; entradas?: Array<RespuestaDelPortero<"entrar"> | null> } = {}) {
  const emitidos: string[] = [];
  const pedidos: Array<{ ruta: "desafio" | "entrar"; dato: string }> = [];
  let n = 0;
  /** Los pedidos de desafío sin contestar, cuando el guion dice null (se contestan a mano con `soltar`). */
  const colgados: Array<(r: RespuestaDelPortero<"desafio">) => void> = [];
  const entradasEnCamino: Array<(r: RespuestaDelPortero<"entrar">) => void> = [];
  const entradaBien = (): RespuestaDelPortero<"entrar"> => ({ tipo: "ok", estado: 200, cuerpo: { sesion: SESION, vence: T0 + 12 * 3_600_000 } });
  const desafioBien = (): RespuestaDelPortero<"desafio"> => {
    const desafio = aBase64url(new Uint8Array(32).fill(++n));
    emitidos.push(desafio);
    const cuerpo: RespuestaDesafio = { desafio, vence: T0 + VIDA_DEL_DESAFIO_MS };
    return { tipo: "ok", estado: 200, cuerpo };
  };
  const cliente: OpcionesDelIngreso["cliente"] = {
    desafio: (proposito) => {
      pedidos.push({ ruta: "desafio", dato: proposito });
      const r = guion.desafios?.length ? guion.desafios.shift() : undefined;
      if (r === null) return new Promise((resolver) => colgados.push(resolver));
      return Promise.resolve(r ?? desafioBien());
    },
    entrar: (token) => {
      pedidos.push({ ruta: "entrar", dato: token });
      const r = guion.entradas?.length ? guion.entradas.shift() : undefined;
      if (r === null) return new Promise((resolver) => entradasEnCamino.push(resolver));
      return Promise.resolve(r ?? entradaBien());
    },
  };
  return {
    cliente,
    emitidos,
    pedidos,
    soltar: (r?: RespuestaDelPortero<"desafio">) => colgados.shift()?.(r ?? desafioBien()),
    soltarEntrada: (r?: RespuestaDelPortero<"entrar">) => entradasEnCamino.shift()?.(r ?? entradaBien()),
  };
}

const errorDe = <R extends "desafio" | "entrar">(estado: number, cuerpo: Record<string, unknown> & { motivo: string }): RespuestaDelPortero<R> =>
  ({ tipo: "error", estado, motivo: cuerpo.motivo, cuerpo, fila: { estado, reintentable: false, pudoSalir: false, salida: "reintentar" }, pudoSalir: false }) as RespuestaDelPortero<R>;

/** Una pantalla montada con todo de mentira: el reloj, la revisión de cada 15 s y la página a la vista. */
function montar(proposito: OpcionesDelIngreso["proposito"], extra: Partial<OpcionesDelIngreso> = {}, portero = porteroDeMentira()) {
  const reloj = { t: T0, marca: 1000 };
  let revisar: (() => void) | null = null;
  const google = googleDeMentira();
  const listos: IngresoListo[] = [];
  const fallas: FallaConSalida[] = [];
  const fases: string[] = [];
  const contenedor = document.createElement("div");
  document.body.append(contenedor);
  const oyentes = new Set<() => void>();
  const documento: DocumentoDelIngreso & { visibilityState: string; avisar(): void } = {
    visibilityState: "visible",
    addEventListener: (_t, fn) => void oyentes.add(fn),
    removeEventListener: (_t, fn) => void oyentes.delete(fn),
    avisar: () => {
      for (const fn of oyentes) fn();
    },
  };
  const montado = montarIngreso(contenedor, {
    proposito,
    cliente: portero.cliente,
    clienteDeGoogle: CLIENTE,
    red: "testnet",
    idioma: () => "es",
    textoDeEspera: () => "Un momento…",
    alListo: (r) => void listos.push(r),
    alFallar: (f) => void fallas.push(f),
    alCambiar: (f) => void fases.push(f),
    google: async () => google.api,
    botonDeLasCampanas: async () => botonDeLasCampanas,
    ahora: () => reloj.t,
    marca: () => reloj.marca,
    reloj: {
      cada: (fn) => {
        revisar = fn;
        return () => {
          revisar = null;
        };
      },
    },
    documento,
    ...extra,
  });
  return { montado, reloj, google, listos, fallas, fases, contenedor, portero, documento, revisar: () => revisar?.(), conReloj: () => revisar !== null };
}

/** Lo que tarda en resolverse lo de mentira (todas promesas ya resueltas). */
const calma = async (): Promise<void> => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
};

/** Un clic con la marca de tiempo que se diga. */
function clic(timeStamp: number, tipo = "click"): Event {
  const e = new MouseEvent(tipo);
  Object.defineProperty(e, "timeStamp", { value: timeStamp });
  return e;
}
const confiar = (): boolean => true;

beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
  document.body.replaceChildren();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("quien entró con la huella, que no trae su correo", () => {
  const dePersona = async (jwt: (nonce: string) => string, o: { correo?: string; persona?: string } = {}) => {
    const suyo = sujetoDelToken(jwtCon({ sub: SUB_ANA }));
    const m = montar("perdida", { persona: () => o.persona ?? `tk:${suyo}`, correoDeLaSesion: () => o.correo ?? "" });
    await calma();
    m.google.entregar(jwt(m.google.ultimoNonce() ?? ""));
    await calma();
    return m;
  };
  afterEach(() => vi.unstubAllEnvs());

  it("saca un aparato con su misma cuenta de Google, y con otra contesta lo mismo que siempre", async () => {
    vi.stubEnv("VITE_HUELLA_ENTRA", "1");
    const suya = await dePersona((nonce) => jwtCon({ nonce, sub: SUB_ANA, email: "ana@example.org" }));
    expect(suya.fallas).toEqual([]);
    expect(suya.listos.map((x) => x.tipo)).toEqual(["token"]);
    const ajena = await dePersona((nonce) => jwtCon({ nonce, sub: "200", email: "beto@example.org" }));
    expect(ajena.listos).toEqual([]);
    expect(ajena.fallas).toMatchObject([{ motivo: "otra-persona", rearmado: true }]);
  });

  it("con el Google unido a la cuenta de un correo, compara la cuenta que abre", async () => {
    vi.stubEnv("VITE_HUELLA_ENTRA", "1");
    const unida = "c".repeat(64);
    anotarUnida("testnet", sujetoDelToken(jwtCon({ sub: SUB_ANA })), unida);
    const m = await dePersona((nonce) => jwtCon({ nonce, sub: SUB_ANA, email: "ana@example.org" }), { persona: `tk:${unida}` });
    expect(m.listos).toHaveLength(1);
  });

  it("al confirmar para entrar, otra cuenta de Google no llega al servicio: no nace otra persona. Con la suya, sí", async () => {
    vi.stubEnv("VITE_HUELLA_ENTRA", "1");
    const suyo = sujetoDelToken(jwtCon({ sub: SUB_ANA }));
    for (const [sub, llega] of [["200", false], [SUB_ANA, true]] as const) {
      const m = montar("entrar", { persona: () => `tk:${suyo}`, correoDeLaSesion: () => null });
      await calma();
      m.google.entregar(jwtCon({ nonce: m.google.ultimoNonce() ?? "", sub, email: "ana@example.org" }));
      await calma();
      expect(m.portero.pedidos.some((p) => p.ruta === "entrar"), sub).toBe(llega);
      expect(m.fallas.map((f) => f.motivo), sub).toEqual(llega ? [] : ["otra-persona"]);
    }
  });

  it("con el correo a mano, o sin la bandera, manda la comparación de siempre", async () => {
    vi.stubEnv("VITE_HUELLA_ENTRA", "1");
    const otroCorreo = await dePersona((nonce) => jwtCon({ nonce, sub: SUB_ANA, email: "ana@example.org" }), { correo: "beto@example.org" });
    expect(otroCorreo.fallas).toMatchObject([{ motivo: "otra-persona" }]);
    vi.stubEnv("VITE_HUELLA_ENTRA", "");
    const apagada = await dePersona((nonce) => jwtCon({ nonce, sub: SUB_ANA, email: "ana@example.org" }));
    expect(apagada.fallas).toMatchObject([{ motivo: "servicio", razon: "sin-comparar" }]);
  });
});

describe("el desafío como nonce", () => {
  it("pide el desafío con su propósito y lo pone como nonce del token, con el cliente del sitio", async () => {
    const m = montar("crear");
    await calma();
    expect(m.portero.pedidos).toEqual([{ ruta: "desafio", dato: "crear" }]);
    expect(m.google.inicios).toHaveLength(1);
    expect(m.google.inicios[0]).toMatchObject({ client_id: CLIENTE, nonce: m.portero.emitidos[0], auto_select: false });
    expect(m.contenedor.querySelector(".boton-de-google")).not.toBeNull();
    expect(m.fases).toEqual(["pidiendo", "boton"]);
  });

  it("mientras llega el desafío deja la línea de espera en el lugar del botón", async () => {
    const portero = porteroDeMentira({ desafios: [null] });
    const m = montar("crear", {}, portero);
    await calma();
    expect(m.contenedor.textContent).toBe("Un momento…");
    expect(m.google.inicios).toHaveLength(0);
    portero.soltar();
    await calma();
    expect(m.contenedor.querySelector(".boton-de-google")).not.toBeNull();
  });

  it("conNonce suma el nonce a lo que google.ts manda en su initialize, y deja el botón como está", () => {
    const g = googleDeMentira();
    const callback = vi.fn();
    conNonce(g.api, "el-desafio").initialize({ client_id: "c", callback, auto_select: false, cancel_on_tap_outside: true });
    expect(g.inicios[0]).toEqual({ client_id: "c", callback, auto_select: false, cancel_on_tap_outside: true, nonce: "el-desafio" });
    const contenedor = document.createElement("div");
    conNonce(g.api, "x").renderButton(contenedor, { type: "standard", theme: "outline", size: "large", text: "continue_with", shape: "pill", logo_alignment: "left", width: 280, locale: "en" });
    expect(contenedor.querySelector<HTMLElement>(".boton-de-google")?.dataset.idioma).toBe("en");
  });

  it("nonceDelToken lee el nonce de la carga, y lo roto da null", () => {
    expect(nonceDelToken(jwtCon({ nonce: "abc", sub: "1" }))).toBe("abc");
    for (const roto of ["", "a.b", "a.b.c", jwtCon({ sub: "1" }), jwtCon({ nonce: "" }), jwtCon({ nonce: 7 }), `a.${aBase64url(new TextEncoder().encode("no es json"))}.c`]) expect(nonceDelToken(roto), roto).toBeNull();
  });

  it("google.ts se baja con import() la primera vez, y el botón se arma cuando llega", async () => {
    const enCamino: Array<(m: typeof botonDeLasCampanas) => void> = [];
    const m = montar("crear", { botonDeLasCampanas: () => new Promise((resolver) => enCamino.push(resolver)) });
    await calma();
    // El desafío llegó, google.ts todavía no: la línea de espera sigue en el lugar del botón.
    expect(m.portero.emitidos).toHaveLength(1);
    expect(m.contenedor.textContent).toBe("Un momento…");
    for (const resolver of enCamino) resolver(botonDeLasCampanas);
    await calma();
    expect(m.google.ultimoNonce()).toBe(m.portero.emitidos[0]);
    // Por defecto se baja de verdad, y es el mismo módulo.
    expect(await bajarElBotonDeLasCampanas()).toBe(botonDeLasCampanas);
  });

  it("si google.ts no baja: google, y Probar de nuevo lo vuelve a pedir", async () => {
    let falla = true;
    const m = montar("crear", { botonDeLasCampanas: () => (falla ? Promise.reject(new Error("sin red")) : Promise.resolve(botonDeLasCampanas)) });
    await calma();
    expect(m.fallas).toEqual([{ motivo: "google", salida: "reintentar", rearmado: false }]);
    falla = false;
    m.montado.reintentar();
    await calma();
    expect(m.google.ultimoNonce()).toBe(m.portero.emitidos[1]);
  });

  it("sin el cliente de Google del armado no pide nada y falla cerrado: otra forma", async () => {
    const google = vi.fn(async () => googleDeMentira().api);
    const m = montar("crear", { clienteDeGoogle: null, google });
    await calma();
    expect(m.portero.pedidos).toEqual([]);
    expect(google).not.toHaveBeenCalled();
    expect(m.fallas).toEqual([{ motivo: "sin-cliente", salida: "otra-forma", rearmado: false }]);
  });
});

describe("el token de crear es una capacidad", () => {
  async function conToken(extra: Partial<OpcionesDelIngreso> = {}) {
    const m = montar("crear", extra);
    await calma();
    const jwt = jwtCon({ nonce: m.portero.emitidos[0], sub: SUB_ANA, name: "Ana Pérez", given_name: "Ana" });
    m.reloj.t = T0 + 5_000;
    m.reloj.marca = 6_000;
    m.google.entregar(jwt);
    await calma();
    const listo = m.listos[0];
    if (listo?.tipo !== "token") throw new Error("sin token");
    return { ...m, jwt, token: listo.token };
  }

  it("crear entrega el token sin mostrarlo, sin pedir la passkey y sin mandar nada al portero", async () => {
    const credenciales = { create: vi.fn(), get: vi.fn() };
    Object.defineProperty(navigator, "credentials", { value: credenciales, configurable: true });
    const m = await conToken().finally(() => delete (navigator as { credentials?: unknown }).credentials);
    expect(m.token).toMatchObject({ proposito: "crear", recibido: T0 + 5_000, nombre: "Ana P.", sujeto: sujetoDelToken(m.jwt) });
    // El token no está en el objeto, ni a la vista ni al pasarlo a texto.
    expect(JSON.stringify(m.token)).not.toContain(m.jwt.split(".")[1]);
    expect(Object.values(m.token)).not.toContain(m.jwt);
    expect(Object.isFrozen(m.token)).toBe(true);
    // Ni la passkey, ni crear, ni entrar: nada.
    expect(credenciales.create).not.toHaveBeenCalled();
    expect(credenciales.get).not.toHaveBeenCalled();
    expect(m.portero.pedidos.map((p) => p.ruta)).toEqual(["desafio"]);
    // Vence con su desafío: pedido en T0, vive 5 minutos.
    expect(m.token.vence).toBe(T0 + VIDA_DEL_DESAFIO_MS);
    // La sesión no se toca.
    expect(sessionStorage.length).toBe(0);
  });

  it("tokenParaElToque: solo un clic de la persona que llega después del token, y con vida para crear", async () => {
    const { token, jwt } = await conToken();
    const o = { ahora: () => T0 + 10_000, confiar };
    // Un evento que no hizo la persona.
    expect(tokenParaElToque(token, clic(7_000), { ahora: o.ahora, confiar: () => false })).toBeNull();
    // Sin decir nada se mira isTrusted: un clic armado por código no sirve.
    expect(tokenParaElToque(token, clic(7_000), { ahora: o.ahora })).toBeNull();
    // Otro tipo de evento.
    expect(tokenParaElToque(token, clic(7_000, "pointerdown"), o)).toBeNull();
    // El clic que abrió P0a, o cualquiera antes de que llegara el token (llegó en la marca 6.000).
    expect(tokenParaElToque(token, clic(5_999), o)).toBeNull();
    expect(tokenParaElToque(token, clic(6_000), o)).toBeNull();
    // Un clic después: sí.
    expect(tokenParaElToque(token, clic(6_001), o)).toBe(jwt);
    // Con menos vida que la que pide crear, ya no.
    const sinVida = T0 + VIDA_DEL_DESAFIO_MS - MARGEN_PARA_CREAR_MS;
    expect(tokenParaElToque(token, clic(7_000), { ahora: () => sinVida - 1, confiar })).toBe(jwt);
    expect(tokenParaElToque(token, clic(7_000), { ahora: () => sinVida, confiar })).toBeNull();
    expect(vigenciaDelToken(token, sinVida - 1)).toBe(1);
    // Nada que no sea un token de esta pantalla.
    expect(tokenParaElToque(null, clic(7_000), o)).toBeNull();
    expect(tokenParaElToque({ ...token }, clic(7_000), o)).toBeNull();
    // Y un token de crear nunca sale por la puerta de marcar perdida, que no pide un toque.
    expect(tokenParaMandar(token, { ahora: o.ahora })).toBeNull();
  });

  it("un navegador cuyo timeStamp no es del reloj de la página no frena el clic por eso", async () => {
    const { token, jwt } = await conToken({ marca: () => Number.NaN });
    expect(tokenParaElToque(token, clic(1), { ahora: () => T0 + 10_000, confiar })).toBe(jwt);
  });

  it("un token por desafío: al entregarlo el botón se saca, otro toque no da otro token y nada lo vuelve a armar solo", async () => {
    for (const proposito of ["crear", "perdida"] as const) {
      const m = montar(proposito);
      await calma();
      const callback = m.google.inicios.at(-1)?.callback;
      m.google.entregar(jwtCon({ nonce: m.portero.emitidos[0], sub: SUB_ANA }));
      await calma();
      expect(m.listos, proposito).toHaveLength(1);
      expect(m.contenedor.querySelector(".boton-de-google"), proposito).toBeNull();
      // Un segundo token con el mismo desafío (otro toque, quizás con otra cuenta) no se toma.
      callback?.({ credential: jwtCon({ nonce: m.portero.emitidos[0], sub: "117712345678901234567" }) });
      await calma();
      expect(m.listos, proposito).toHaveLength(1);
      // Ni una revisión lo vuelve a armar.
      m.reloj.t = T0 + RENOVAR_DESAFIO_MS;
      m.revisar();
      await calma();
      expect(m.contenedor.querySelector(".boton-de-google"), proposito).toBeNull();
      expect(m.portero.pedidos, proposito).toHaveLength(1);
      // Para elegir otra cuenta, reintentar pide otro desafío y arma otro botón.
      m.montado.reintentar();
      await calma();
      expect(m.google.ultimoNonce(), proposito).toBe(m.portero.emitidos[1]);
      m.montado.sacar();
    }
  });

  it("marcar perdida: el token sale para mandarlo, con su vida", async () => {
    const m = montar("perdida");
    await calma();
    const jwt = jwtCon({ nonce: m.portero.emitidos[0], sub: SUB_ANA });
    m.google.entregar(jwt);
    await calma();
    const listo = m.listos[0];
    expect(listo?.tipo).toBe("token");
    if (listo?.tipo !== "token") return;
    expect(tokenParaMandar(listo.token, { ahora: () => T0 })).toBe(jwt);
    expect(tokenParaMandar(listo.token, { ahora: () => T0 + VIDA_DEL_DESAFIO_MS })).toBeNull();
    // Un token de perdida no sirve para el toque de crear.
    expect(tokenParaElToque(listo.token, clic(1e9), { ahora: () => T0, confiar })).toBeNull();
  });
});

describe("lo que entrega Google se mira antes de usarlo", () => {
  it("un token con un desafío que no es de esta pantalla no se usa: otro desafío y otro botón", async () => {
    const m = montar("crear");
    await calma();
    m.google.entregar(jwtCon({ nonce: "un-desafio-de-otro-lado", sub: SUB_ANA }));
    await calma();
    expect(m.listos).toEqual([]);
    expect(m.fallas).toEqual([{ motivo: "otra-vez", salida: "reintentar", rearmado: true, razon: "desafio-ajeno" }]);
    expect(m.portero.pedidos.map((p) => p.ruta)).toEqual(["desafio", "desafio"]);
    expect(m.google.ultimoNonce()).toBe(m.portero.emitidos[1]);
    // Sin nonce, lo mismo.
    m.google.entregar(jwtCon({ sub: SUB_ANA }));
    await calma();
    expect(m.listos).toEqual([]);
    expect(m.portero.emitidos).toHaveLength(3);
  });

  it("un token de crear que llega con poca vida en su desafío se descarta, y uno de entrar todavía sirve", async () => {
    const crear = montar("crear");
    await calma();
    crear.reloj.t = T0 + VIDA_DEL_DESAFIO_MS - MARGEN_PARA_CREAR_MS + 1;
    crear.google.entregar(jwtCon({ nonce: crear.portero.emitidos[0], sub: SUB_ANA }));
    await calma();
    expect(crear.listos).toEqual([]);
    expect(crear.fallas[0]).toMatchObject({ motivo: "otra-vez", razon: "poca-vida" });

    const entrar = montar("entrar");
    await calma();
    entrar.reloj.t = T0 + VIDA_DEL_DESAFIO_MS - MARGEN_PARA_CREAR_MS + 1;
    entrar.google.entregar(jwtCon({ nonce: entrar.portero.emitidos[0], sub: SUB_ANA }));
    await calma();
    expect(entrar.listos[0]?.tipo).toBe("sesion");
  });

  it("un token con el desafío anterior, después de renovar, sirve mientras le quede vida", async () => {
    const m = montar("crear");
    await calma();
    m.reloj.t = T0 + RENOVAR_DESAFIO_MS;
    m.revisar();
    await calma();
    expect(m.portero.emitidos).toHaveLength(2);
    // La persona había tocado el botón viejo y eligió su cuenta recién: el token trae el desafío anterior.
    m.reloj.t = T0 + RENOVAR_DESAFIO_MS + 10_000;
    const jwt = jwtCon({ nonce: m.portero.emitidos[0], sub: SUB_ANA });
    m.google.entregar(jwt);
    await calma();
    const listo = m.listos[0];
    expect(listo?.tipo).toBe("token");
    if (listo?.tipo === "token") expect(listo.token.vence).toBe(T0 + VIDA_DEL_DESAFIO_MS);
  });
});

describe("entrar: la sesión del portero, en la pestaña", () => {
  it("cambia el token por la sesión y la guarda solo en sessionStorage; el botón se saca", async () => {
    const m = montar("entrar");
    await calma();
    const jwt = jwtCon({ nonce: m.portero.emitidos[0], sub: SUB_ANA, name: "Ana Pérez" });
    m.google.entregar(jwt);
    await calma();
    expect(m.portero.pedidos).toEqual([
      { ruta: "desafio", dato: "entrar" },
      { ruta: "entrar", dato: jwt },
    ]);
    const sujeto = sujetoDelToken(jwt);
    expect(m.listos).toEqual([{ tipo: "sesion", sesion: { sesion: SESION, vence: T0 + 12 * 3_600_000, sujeto }, nombre: "Ana P.", guardada: true }]);
    expect(JSON.parse(sessionStorage.getItem(claveDe("testnet", "sesion")) ?? "null")).toEqual({ sesion: SESION, vence: T0 + 12 * 3_600_000, sujeto });
    expect(localStorage.length).toBe(0);
    expect(m.contenedor.childElementCount).toBe(0);
    expect(m.fases).toEqual(["pidiendo", "boton", "confirmando", "listo"]);
  });

  it("si ese Google abre la cuenta de un correo, de quién es lo dice el portero y no el token", async () => {
    const deLaCuenta = "c".repeat(64);
    const m = montar("entrar", {}, porteroDeMentira({ entradas: [{ tipo: "ok", estado: 200, cuerpo: { sesion: SESION, vence: T0 + 12 * 3_600_000, sujeto: deLaCuenta } }] }));
    await calma();
    m.google.entregar(jwtCon({ nonce: m.portero.emitidos[0], sub: SUB_ANA }));
    await calma();
    expect(m.listos).toMatchObject([{ tipo: "sesion", sesion: { sujeto: deLaCuenta } }]);
    expect(JSON.parse(sessionStorage.getItem(claveDe("testnet", "sesion")) ?? "null")).toMatchObject({ sujeto: deLaCuenta });
  });

  it("si el portero dice que falta el código, ese Google ya no abre la cuenta de antes: se borra la marca de este aparato", async () => {
    const datos = new Map<string, string>();
    const a = { getItem: (k: string) => datos.get(k) ?? null, setItem: (k: string, v: string) => void datos.set(k, v), removeItem: (k: string) => void datos.delete(k) };
    const m = montar("entrar", { almacen: a }, porteroDeMentira({ entradas: [{ tipo: "error", estado: 409, motivo: "falta-codigo", cuerpo: { motivo: "falta-codigo" }, fila: ERRORES["falta-codigo"], pudoSalir: false }] }));
    await calma();
    const jwt = jwtCon({ nonce: m.portero.emitidos[0], sub: SUB_ANA });
    const google = sujetoDelToken(jwt);
    anotarUnida("testnet", google, "c".repeat(64), a);
    m.google.entregar(jwt);
    await calma();
    expect(m.listos).toEqual([]);
    expect(sujetoDeLaCuenta("testnet", google, a)).toBe(google);
  });

  it("un segundo token mientras se entra no se toma", async () => {
    const m = montar("entrar");
    await calma();
    const jwt = jwtCon({ nonce: m.portero.emitidos[0], sub: SUB_ANA });
    m.google.entregar(jwt);
    m.google.entregar(jwt);
    await calma();
    expect(m.portero.pedidos.filter((p) => p.ruta === "entrar")).toHaveLength(1);
    expect(m.listos).toHaveLength(1);
  });

  it("si se cierra la sesión del sitio mientras se entra, la sesión que llega después no se guarda", async () => {
    const portero = porteroDeMentira({ entradas: [null] });
    const m = montar("entrar", {}, portero);
    await calma();
    m.google.entregar(jwtCon({ nonce: portero.emitidos[0], sub: SUB_ANA }));
    await calma();
    // La persona cierra la sesión del sitio con la entrada en camino.
    olvidarSesiones();
    portero.soltarEntrada();
    await calma();
    expect(sessionStorage.getItem(claveDe("testnet", "sesion"))).toBeNull();
    expect(m.listos).toEqual([expect.objectContaining({ tipo: "sesion", guardada: false })]);
    // Una entrada que empieza después del cierre sí la guarda.
    m.montado.reintentar();
    await calma();
    m.google.entregar(jwtCon({ nonce: portero.emitidos[1], sub: SUB_ANA }));
    await calma();
    expect(sessionStorage.getItem(claveDe("testnet", "sesion"))).not.toBeNull();
  });

  it("si la pantalla se fue mientras entraba, la sesión se guarda igual y no avisa nada", async () => {
    const m = montar("entrar");
    await calma();
    m.google.entregar(jwtCon({ nonce: m.portero.emitidos[0], sub: SUB_ANA }));
    m.montado.sacar();
    await calma();
    expect(m.listos).toEqual([]);
    expect(sessionStorage.getItem(claveDe("testnet", "sesion"))).not.toBeNull();
  });

  it("lo que dice el portero al entrar, con su salida y su razón, y el botón otra vez solo cuando elegir de nuevo lo arregla", async () => {
    const casos: Array<[Record<string, unknown> & { motivo: string }, number, FallaConSalida, number]> = [
      [{ motivo: "token", razon: "nonce" }, 401, { motivo: "otra-vez", salida: "reintentar", rearmado: true, razon: "nonce" }, 2],
      [{ motivo: "token", razon: "viejo" }, 401, { motivo: "otra-vez", salida: "reintentar", rearmado: true, razon: "viejo" }, 2],
      [{ motivo: "token", razon: "vencido" }, 401, { motivo: "otra-vez", salida: "reintentar", rearmado: true, razon: "vencido" }, 2],
      // Lo único que es de la cuenta de la persona: otra cuenta puede andar.
      [{ motivo: "token", razon: "correo-sin-verificar" }, 401, { motivo: "cuenta", salida: "ayuda", rearmado: true, razon: "correo-sin-verificar" }, 2],
      // Lo del sitio o del portero (un cliente de Google distinto, por ejemplo): con cualquier cuenta da lo mismo. No se rearma
      // ni se ofrece otra cuenta: la salida es sellar como siempre, y la razón queda para quien opera.
      [{ motivo: "token", razon: "audiencia" }, 401, { motivo: "apagado", salida: "otra-forma", rearmado: false, razon: "audiencia" }, 1],
      [{ motivo: "token", razon: "emisor" }, 401, { motivo: "apagado", salida: "otra-forma", rearmado: false, razon: "emisor" }, 1],
      // La firma puede ser una llave de Google que el portero todavía no tiene (Google las rota): probar de nuevo en un momento.
      [{ motivo: "token", razon: "firma" }, 401, { motivo: "servicio", salida: "reintentar", rearmado: false, razon: "firma" }, 1],
      [{ motivo: "token", razon: "mal-formado" }, 401, { motivo: "apagado", salida: "otra-forma", rearmado: false, razon: "mal-formado" }, 1],
      [{ motivo: "bloqueada" }, 403, { motivo: "bloqueada", salida: "ayuda", rearmado: false }, 1],
      [{ motivo: "google" }, 503, { motivo: "servicio", salida: "reintentar", rearmado: false }, 1],
      [{ motivo: "ip", reintentarEn: T0 + 1000 }, 429, { motivo: "espera", salida: "esperar", rearmado: false }, 1],
      [{ motivo: "apagado", detalle: "pausa" }, 503, { motivo: "apagado", salida: "otra-forma", rearmado: false }, 1],
    ];
    for (const [cuerpo, estado, falla, desafios] of casos) {
      const portero = porteroDeMentira({ entradas: [errorDe<"entrar">(estado, cuerpo)] });
      const m = montar("entrar", {}, portero);
      await calma();
      m.google.entregar(jwtCon({ nonce: portero.emitidos[0], sub: SUB_ANA }));
      await calma();
      expect(m.fallas, JSON.stringify(cuerpo)).toEqual([falla]);
      expect(portero.pedidos.filter((p) => p.ruta === "desafio"), JSON.stringify(cuerpo)).toHaveLength(desafios);
      expect(m.contenedor.querySelector(".boton-de-google") !== null, JSON.stringify(cuerpo)).toBe(falla.rearmado);
      expect(sessionStorage.length, JSON.stringify(cuerpo)).toBe(0);
      m.montado.sacar();
    }
  });
});

describe("la firma del token rechazada al entrar, seguida", () => {
  const FIRMA = { motivo: "token", razon: "firma" };
  /** Entra una vez con el último desafío. */
  async function entrar(m: ReturnType<typeof montar>): Promise<void> {
    m.google.entregar(jwtCon({ nonce: m.portero.emitidos.at(-1), sub: SUB_ANA }));
    await calma();
  }

  it("la primera se prueba de nuevo; la segunda seguida es que no anda: sellar como siempre, sin dar más vueltas", async () => {
    const m = montar("entrar", {}, porteroDeMentira({ entradas: [errorDe<"entrar">(401, FIRMA), errorDe<"entrar">(401, FIRMA)] }));
    await calma();
    await entrar(m);
    m.montado.reintentar();
    await calma();
    await entrar(m);
    expect(m.fallas).toEqual([
      { motivo: "servicio", salida: "reintentar", rearmado: false, razon: "firma" },
      { motivo: "apagado", salida: "otra-forma", rearmado: false, razon: "firma" },
    ]);
    m.montado.sacar();
  });

  it("otra respuesta del portero en el medio corta la cuenta; un corte de la red, no", async () => {
    const corte: RespuestaDelPortero<"entrar"> = { tipo: "sin-respuesta", detalle: "corte" };
    const casos: Array<[RespuestaDelPortero<"entrar">, string]> = [
      [errorDe<"entrar">(503, { motivo: "google" }), "servicio"],
      [corte, "apagado"],
    ];
    for (const [medio, ultimo] of casos) {
      const m = montar("entrar", {}, porteroDeMentira({ entradas: [errorDe<"entrar">(401, FIRMA), medio, errorDe<"entrar">(401, FIRMA)] }));
      await calma();
      for (let i = 0; i < 3; i++) {
        await entrar(m);
        m.montado.reintentar();
        await calma();
      }
      expect(m.fallas.map((f) => f.motivo)).toEqual(["servicio", "servicio", ultimo]);
      m.montado.sacar();
    }
  });
});

describe("cuando el portero o Google no pueden", () => {
  it("el desafío que no llega: servicio, sin botón; Probar de nuevo pide otro", async () => {
    const portero = porteroDeMentira({ desafios: [{ tipo: "sin-respuesta", detalle: "corte" }] });
    const m = montar("crear", {}, portero);
    await calma();
    expect(m.fallas).toEqual([{ motivo: "servicio", salida: "reintentar", rearmado: false }]);
    expect(m.contenedor.childElementCount).toBe(0);
    expect(m.google.inicios).toHaveLength(0);
    m.montado.reintentar();
    await calma();
    expect(m.google.ultimoNonce()).toBe(portero.emitidos[0]);
  });

  it("cada error del desafío con su falla", async () => {
    const casos: Array<[number, Record<string, unknown> & { motivo: string }, FallaConSalida["motivo"]]> = [
      [429, { motivo: "ip", reintentarEn: T0 }, "espera"],
      [503, { motivo: "apagado", detalle: "tablas-llave" }, "apagado"],
      [404, { motivo: "no-existe" }, "apagado"],
      [403, { motivo: "origen" }, "apagado"],
      [500, { motivo: "interno" }, "servicio"],
    ];
    for (const [estado, cuerpo, motivo] of casos) {
      const m = montar("crear", {}, porteroDeMentira({ desafios: [errorDe<"desafio">(estado, cuerpo)] }));
      await calma();
      expect(m.fallas.map((f) => f.motivo), JSON.stringify(cuerpo)).toEqual([motivo]);
    }
  });

  it("si el guion de Google no baja: google, y el lugar queda limpio", async () => {
    const m = montar("crear", { google: () => Promise.reject(new Error("google")) });
    await calma();
    expect(m.fallas).toEqual([{ motivo: "google", salida: "reintentar", rearmado: false }]);
    expect(m.contenedor.childElementCount).toBe(0);
  });

  it("Google que no entrega nada: google", async () => {
    const m = montar("crear");
    await calma();
    m.google.inicios.at(-1)?.callback({});
    await calma();
    expect(m.fallas.map((f) => f.motivo)).toEqual(["google"]);
    expect(m.listos).toEqual([]);
  });
});

describe("el desafío se renueva con la pantalla a la vista", () => {
  it("a los 150 s pide otro y arma el botón con él; el viejo queda mientras tanto", async () => {
    const portero = porteroDeMentira({ desafios: [undefined as never, null] });
    const m = montar("crear", {}, portero);
    await calma();
    m.reloj.t = T0 + RENOVAR_DESAFIO_MS - 1;
    m.revisar();
    await calma();
    expect(portero.pedidos).toHaveLength(1);
    m.reloj.t = T0 + RENOVAR_DESAFIO_MS;
    m.revisar();
    await calma();
    expect(portero.pedidos).toHaveLength(2);
    // Mientras llega el nuevo, el botón de antes sigue a la vista y sirve.
    expect(m.contenedor.querySelector(".boton-de-google")).not.toBeNull();
    expect(m.google.inicios).toHaveLength(1);
    // Otra revisión mientras tanto no pide otro.
    m.revisar();
    await calma();
    expect(portero.pedidos).toHaveLength(2);
    portero.soltar();
    await calma();
    expect(m.google.inicios).toHaveLength(2);
    expect(m.google.ultimoNonce()).toBe(portero.emitidos[1]);
    expect(m.fallas).toEqual([]);
  });

  it("no renueva con la página escondida, y al volver a la vista sí", async () => {
    const m = montar("crear");
    await calma();
    m.documento.visibilityState = "hidden";
    m.reloj.t = T0 + RENOVAR_DESAFIO_MS + 1000;
    m.revisar();
    await calma();
    expect(m.portero.pedidos).toHaveLength(1);
    m.documento.visibilityState = "visible";
    m.documento.avisar();
    await calma();
    expect(m.portero.pedidos).toHaveLength(2);
  });

  it("con la ventana de Google abierta, el desafío nuevo se pide y se guarda sin tocar el botón, y se monta al terminar la pausa", async () => {
    const alTocar = vi.fn();
    const m = montar("crear", { alTocar });
    await calma();
    const boton = m.contenedor.querySelector(".boton-de-google");
    const toque = T0 + 60_000;
    m.reloj.t = toque;
    m.google.tocar();
    expect(alTocar).toHaveBeenCalledTimes(1);
    // Ya tocaría renovar (150 s), pero la persona puede estar eligiendo su cuenta: se pide otro y se guarda.
    m.reloj.t = toque + PAUSA_TRAS_EL_TOQUE_MS - 1;
    expect(m.reloj.t - T0).toBeGreaterThanOrEqual(RENOVAR_DESAFIO_MS);
    m.revisar();
    await calma();
    expect(m.portero.pedidos).toHaveLength(2);
    expect(m.google.inicios).toHaveLength(1);
    expect(m.contenedor.querySelector(".boton-de-google")).toBe(boton);
    // Otra revisión en la pausa no pide otro.
    m.revisar();
    await calma();
    expect(m.portero.pedidos).toHaveLength(2);
    // Termina la pausa: se monta el guardado, sin pedir otro.
    m.reloj.t = toque + PAUSA_TRAS_EL_TOQUE_MS;
    m.revisar();
    await calma();
    expect(m.portero.pedidos).toHaveLength(2);
    expect(m.google.inicios).toHaveLength(2);
    expect(m.google.ultimoNonce()).toBe(m.portero.emitidos[1]);
  });

  it("una renovación que ya salió cuando la persona toca el botón no lo cambia", async () => {
    const portero = porteroDeMentira({ desafios: [undefined as never, null] });
    const m = montar("crear", {}, portero);
    await calma();
    const boton = m.contenedor.querySelector(".boton-de-google");
    m.reloj.t = T0 + RENOVAR_DESAFIO_MS;
    m.revisar();
    await calma();
    expect(portero.pedidos).toHaveLength(2);
    // La persona toca y se abre la ventana de Google. Recién ahí llega la renovación.
    m.google.tocar();
    portero.soltar();
    await calma();
    expect(m.google.inicios).toHaveLength(1);
    expect(m.contenedor.querySelector(".boton-de-google")).toBe(boton);
    expect(m.fallas).toEqual([]);
    // Y lo que trajo no cuenta: no queda guardado. En la pausa se pide otro, y ese es el que se monta cuando termina.
    m.reloj.t = T0 + RENOVAR_DESAFIO_MS + 10_000;
    m.revisar();
    await calma();
    expect(portero.pedidos).toHaveLength(3);
    expect(m.google.inicios).toHaveLength(1);
    m.reloj.t = T0 + RENOVAR_DESAFIO_MS + PAUSA_TRAS_EL_TOQUE_MS;
    m.revisar();
    await calma();
    expect(m.google.ultimoNonce()).toBe(portero.emitidos[2]);
  });

  it("con la ventana de Google abierta, un desafío que ya no sirve no saca el botón, ni una renovación que falla", async () => {
    const portero = porteroDeMentira({ desafios: [undefined as never, { tipo: "sin-respuesta", detalle: "corte" }] });
    const m = montar("crear", {}, portero);
    await calma();
    const boton = m.contenedor.querySelector(".boton-de-google");
    m.reloj.t = T0 + 100_000;
    m.google.tocar();
    // A su desafío ya no le queda vida para crear, pero la persona está en la ventana de Google.
    m.reloj.t = T0 + VIDA_DEL_DESAFIO_MS - MARGEN_PARA_CREAR_MS + 5_000;
    expect(m.reloj.t - (T0 + 100_000)).toBeLessThan(PAUSA_TRAS_EL_TOQUE_MS);
    m.revisar();
    await calma();
    expect(portero.pedidos).toHaveLength(2);
    expect(m.contenedor.querySelector(".boton-de-google")).toBe(boton);
    expect(m.fallas).toEqual([]);
    // Al terminar la pausa, sin un desafío guardado y con el de ahora sin vida, se arma otro.
    m.reloj.t = T0 + 100_000 + PAUSA_TRAS_EL_TOQUE_MS;
    m.revisar();
    await calma();
    expect(portero.pedidos).toHaveLength(3);
    expect(m.google.ultimoNonce()).toBe(portero.emitidos[1]);
  });

  it("con el desafío ya sin vida para crear (la página estuvo escondida), el botón se saca enseguida y se pide otro", async () => {
    const portero = porteroDeMentira({ desafios: [undefined as never, null] });
    const m = montar("crear", {}, portero);
    await calma();
    m.reloj.t = T0 + VIDA_DEL_DESAFIO_MS - MARGEN_PARA_CREAR_MS;
    m.revisar();
    await calma();
    expect(m.contenedor.querySelector(".boton-de-google")).toBeNull();
    expect(m.contenedor.textContent).toBe("Un momento…");
    portero.soltar();
    await calma();
    expect(m.contenedor.querySelector(".boton-de-google")).not.toBeNull();
  });

  it("si renovar falla, el botón de antes sigue mientras le quede vida; cuando ya no, se dice", async () => {
    const portero = porteroDeMentira({ desafios: [undefined as never, { tipo: "sin-respuesta", detalle: "corte" }, { tipo: "sin-respuesta", detalle: "corte" }] });
    const m = montar("crear", {}, portero);
    await calma();
    m.reloj.t = T0 + RENOVAR_DESAFIO_MS;
    m.revisar();
    await calma();
    expect(m.fallas).toEqual([]);
    expect(m.contenedor.querySelector(".boton-de-google")).not.toBeNull();
    m.reloj.t = T0 + VIDA_DEL_DESAFIO_MS - MARGEN_PARA_CREAR_MS;
    m.revisar();
    await calma();
    expect(m.fallas).toEqual([{ motivo: "servicio", salida: "reintentar", rearmado: false }]);
    expect(m.contenedor.querySelector(".boton-de-google")).toBeNull();
  });
});

describe("sacar y repintar", () => {
  it("sacar corta todo: ni el desafío que llega tarde, ni Google, ni el reloj avisan nada", async () => {
    const portero = porteroDeMentira({ desafios: [null] });
    const m = montar("crear", {}, portero);
    m.montado.sacar();
    portero.soltar();
    await calma();
    expect(m.google.inicios).toHaveLength(0);
    expect(m.conReloj()).toBe(false);
    expect(m.listos).toEqual([]);
    expect(m.fallas).toEqual([]);
    expect(m.contenedor.childElementCount).toBe(0);
  });

  it("un token que llega por un botón que ya se sacó no se toma", async () => {
    const m = montar("crear");
    await calma();
    const callback = m.google.inicios.at(-1)?.callback;
    m.montado.sacar();
    callback?.({ credential: jwtCon({ nonce: m.portero.emitidos[0], sub: SUB_ANA }) });
    await calma();
    expect(m.listos).toEqual([]);
  });

  it("repintar arma el botón otra vez con el mismo desafío, y con uno viejo pide otro", async () => {
    const m = montar("crear");
    await calma();
    m.montado.repintar();
    await calma();
    expect(m.google.inicios.map((i) => i.nonce)).toEqual([m.portero.emitidos[0], m.portero.emitidos[0]]);
    expect(m.portero.pedidos).toHaveLength(1);
    m.reloj.t = T0 + RENOVAR_DESAFIO_MS;
    m.montado.repintar();
    await calma();
    expect(m.portero.pedidos).toHaveLength(2);
  });

  it("repintar sin un botón a la vista (después de una falla) no pide nada", async () => {
    const m = montar("crear", {}, porteroDeMentira({ desafios: [{ tipo: "sin-respuesta", detalle: "corte" }] }));
    await calma();
    m.montado.repintar();
    await calma();
    expect(m.portero.pedidos).toHaveLength(1);
  });
});

describe("lo que no se hace con el token", () => {
  it("no se escribe en la consola ni en el almacén", async () => {
    const consola = [vi.spyOn(console, "log"), vi.spyOn(console, "info"), vi.spyOn(console, "warn"), vi.spyOn(console, "error"), vi.spyOn(console, "debug")];
    const m = montar("crear");
    await calma();
    const jwt = jwtCon({ nonce: m.portero.emitidos[0], sub: SUB_ANA });
    m.google.entregar(jwt);
    await calma();
    for (const c of consola) expect(c).not.toHaveBeenCalled();
    const todo = [...Object.keys(sessionStorage), ...Object.keys(localStorage)].map((k) => sessionStorage.getItem(k) ?? localStorage.getItem(k) ?? "").join(" ");
    expect(todo).not.toContain(jwt.split(".")[1]);
    expect((m.listos[0] as { token: TokenDeGoogle }).token).toBeDefined();
  });
});
