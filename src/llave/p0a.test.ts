// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as botonDeLasCampanas from "../campana/google";
import type { GoogleId } from "../campana/google";
import { aBase64url } from "./contrato-portero";
import type { FallaConSalida, IngresoListo, OpcionesDelIngreso } from "./ingreso";
import { montarP0a, type OpcionesDeP0a } from "./p0a";
import { TEXTOS_LLAVE } from "./textos";

/**
 * P0a en el armazón de la cuenta: una sola acción principal (el botón de Google, o Probar de nuevo cuando no se puede armar).
 * Que nunca pide la passkey y que preparar el aparato es otro toque lo prueba `toques.test.ts`.
 */

const T0 = 1_800_000_000_000;
const SUB_ANA = "108843210987654321098";
const ES = TEXTOS_LLAVE.es;
const EN = TEXTOS_LLAVE.en;

const jwtCon = (carga: Record<string, unknown>): string =>
  `${aBase64url(new TextEncoder().encode('{"alg":"RS256"}'))}.${aBase64url(new TextEncoder().encode(JSON.stringify(carga)))}.${aBase64url(new Uint8Array(64).fill(3))}`;

interface Inicio {
  nonce?: string;
  callback: (r: { credential?: unknown }) => void;
}

function googleDeMentira() {
  const inicios: Inicio[] = [];
  const idiomas: string[] = [];
  const api: GoogleId = {
    initialize: (c) => void inicios.push(c as Inicio),
    renderButton: (contenedor, opciones) => {
      idiomas.push(opciones.locale);
      const boton = document.createElement("div");
      boton.className = "boton-de-google";
      contenedor.append(boton);
    },
  };
  return { api, inicios, idiomas, entregar: (jwt: string) => inicios.at(-1)?.callback({ credential: jwt }) };
}

function porteroDeMentira() {
  const emitidos: string[] = [];
  const pedidos: string[] = [];
  let n = 0;
  const cliente: OpcionesDelIngreso["cliente"] = {
    desafio: async () => {
      pedidos.push("desafio");
      const desafio = aBase64url(new Uint8Array(32).fill(++n));
      emitidos.push(desafio);
      return { tipo: "ok", estado: 200, cuerpo: { desafio, vence: T0 + 300_000 } };
    },
    entrar: async () => {
      pedidos.push("entrar");
      return { tipo: "ok", estado: 200, cuerpo: { sesion: `tk1.${aBase64url(new TextEncoder().encode('{"v":1}'))}.${"m".repeat(43)}`, vence: T0 + 3_600_000 } };
    },
  };
  return { cliente, emitidos, pedidos };
}

const calma = async (): Promise<void> => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
};

/** P0a montada en un armazón de mentira: el contenido arriba y la acción en el pie. */
function montar(extra: Partial<OpcionesDeP0a> = {}) {
  const contenido = document.createElement("div");
  contenido.className = "cl-contenido";
  const accion = document.createElement("div");
  accion.className = "cl-accion";
  document.body.append(contenido, accion);
  const google = googleDeMentira();
  const portero = porteroDeMentira();
  const listos: IngresoListo[] = [];
  const fallas: FallaConSalida[] = [];
  const idioma = { valor: "es" as "es" | "en" };
  const reloj = { t: T0, marca: 500 };
  const p0a = montarP0a(
    { contenido, accion },
    {
      proposito: "crear",
      cliente: portero.cliente,
      clienteDeGoogle: "cliente-de-prueba.apps.example.org",
      red: "testnet",
      idioma: () => idioma.valor,
      alListo: (r) => void listos.push(r),
      alFallar: (f) => void fallas.push(f),
      google: async () => google.api,
      botonDeLasCampanas: async () => botonDeLasCampanas,
      ahora: () => reloj.t,
      marca: () => reloj.marca,
      reloj: { cada: () => () => undefined },
      documento: null,
      ...extra,
    },
  );
  const $ = <T extends HTMLElement>(raiz: HTMLElement, sel: string): T => raiz.querySelector(sel) as T;
  return {
    p0a,
    contenido,
    accion,
    google,
    portero,
    listos,
    fallas,
    idioma,
    reloj,
    titulo: () => $(contenido, ".cl-titulo"),
    bajada: () => $(contenido, ".cl-bajada"),
    cuida: () => $(contenido, ".ll-cuida"),
    error: () => $(contenido, ".cl-error"),
    lugarDeGoogle: () => $(accion, ".ll-google"),
    probar: () => $<HTMLButtonElement>(accion, '[data-accion="probar-de-nuevo"]'),
    estado: () => $(accion, ".cl-estado"),
  };
}
type Montada = ReturnType<typeof montar>;

/** Las acciones principales a la vista: el botón de Google armado y Probar de nuevo. */
const principalesALaVista = (m: Montada): string[] => [
  ...(!m.lugarDeGoogle().hidden && m.lugarDeGoogle().querySelector(".boton-de-google") ? ["google"] : []),
  ...(!m.probar().hidden ? ["probar"] : []),
];

beforeEach(() => {
  document.body.replaceChildren();
  sessionStorage.clear();
  localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("P0a en el armazón", () => {
  it("la cabeza, la nota y el error en el contenido, y la acción en el pie: el botón de Google con el desafío", async () => {
    const m = montar();
    await calma();
    expect(m.titulo().textContent).toBe(ES.llP0aTitulo);
    expect(m.titulo().tabIndex).toBe(-1);
    expect(m.p0a.titulo).toBe(m.titulo());
    expect(m.bajada().textContent).toBe(ES.llP0aLinea);
    expect(m.cuida().textContent).toBe(ES.llP0aCuida);
    expect(m.error().hidden).toBe(true);
    expect(m.lugarDeGoogle().parentElement).toBe(m.accion);
    expect(m.google.inicios[0]?.nonce).toBe(m.portero.emitidos[0]);
    expect(principalesALaVista(m)).toEqual(["google"]);
    expect(m.estado().getAttribute("role")).toBe("status");
  });

  it("sin cabeza, cuando el armazón ya pone el título y la línea", async () => {
    const m = montar({ sinCabeza: true });
    await calma();
    expect(m.contenido.querySelector(".cl-titulo")).toBeNull();
    expect(m.p0a.titulo).toBeNull();
    expect(m.cuida().textContent).toBe(ES.llP0aCuida);
  });

  it("sin lugar para la acción, todo va al contenido", async () => {
    const contenido = document.createElement("div");
    const google = googleDeMentira();
    montarP0a(
      { contenido },
      {
        proposito: "crear",
        cliente: porteroDeMentira().cliente,
        clienteDeGoogle: "c",
        red: "testnet",
        idioma: () => "es",
        alListo: () => undefined,
        google: async () => google.api,
        botonDeLasCampanas: async () => botonDeLasCampanas,
        reloj: { cada: () => () => undefined },
        documento: null,
      },
    );
    await calma();
    expect(contenido.querySelector(".ll-google .boton-de-google")).not.toBeNull();
  });

  it("repintar cambia los textos de idioma y arma el botón de Google en ese idioma, con el mismo desafío", async () => {
    const m = montar();
    await calma();
    m.idioma.valor = "en";
    m.p0a.repintar();
    await calma();
    expect(m.titulo().textContent).toBe(EN.llP0aTitulo);
    expect(m.bajada().textContent).toBe(EN.llP0aLinea);
    expect(m.cuida().textContent).toBe(EN.llP0aCuida);
    expect(m.google.idiomas).toEqual(["es", "en"]);
    expect(m.google.inicios.map((i) => i.nonce)).toEqual([m.portero.emitidos[0], m.portero.emitidos[0]]);
  });

  it("si Google no baja: el error y Probar de nuevo en el lugar del botón, que arma otro", async () => {
    let falla = true;
    const google = googleDeMentira();
    const m = montar({ google: async () => (falla ? Promise.reject(new Error("google")) : google.api) });
    await calma();
    expect(m.error().hidden).toBe(false);
    expect(m.error().textContent).toBe(ES.llErrGoogle);
    expect(m.error().getAttribute("role")).toBe("alert");
    expect(m.lugarDeGoogle().hidden).toBe(true);
    expect(m.probar().textContent).toBe(ES.llProbarDeNuevo);
    expect(principalesALaVista(m)).toEqual(["probar"]);
    expect(m.fallas).toEqual([{ motivo: "google", salida: "reintentar", rearmado: false }]);
    falla = false;
    m.probar().click();
    await calma();
    expect(m.error().hidden).toBe(true);
    expect(principalesALaVista(m)).toEqual(["google"]);
    expect(m.portero.pedidos).toEqual(["desafio", "desafio"]);
  });

  it("con el botón armado otra vez (un token viejo), el error y el botón, sin Probar de nuevo", async () => {
    const m = montar();
    await calma();
    m.google.entregar(jwtCon({ nonce: "de-otro-lado", sub: SUB_ANA }));
    await calma();
    expect(m.error().textContent).toBe(ES.llErrOtraVez);
    expect(m.error().dataset.razon).toBe("desafio-ajeno");
    expect(principalesALaVista(m)).toEqual(["google"]);
    expect(m.listos).toEqual([]);
    // Cuando la persona elige su cuenta de nuevo, el error se va, también lo que quedaba para quien opera.
    m.google.entregar(jwtCon({ nonce: m.portero.emitidos[1], sub: SUB_ANA }));
    await calma();
    expect(m.error().hidden).toBe(true);
    expect(m.error().dataset.motivo).toBeUndefined();
    expect(m.error().dataset.razon).toBeUndefined();
    expect(m.listos).toHaveLength(1);
  });

  it("un token rechazado por la audiencia: no disponible y sellar como siempre, sin otra cuenta ni rearmar, con la razón para quien opera", async () => {
    const portero = porteroDeMentira();
    const cliente: OpcionesDelIngreso["cliente"] = {
      desafio: portero.cliente.desafio,
      entrar: async () => ({
        tipo: "error",
        estado: 401,
        motivo: "token",
        cuerpo: { motivo: "token", razon: "audiencia" },
        fila: { estado: 401, reintentable: false, pudoSalir: false, salida: "entrar" },
        pudoSalir: false,
      }),
    };
    const m = montar({ proposito: "entrar", cliente });
    await calma();
    m.google.entregar(jwtCon({ nonce: portero.emitidos[0], sub: SUB_ANA }));
    await calma();
    expect(m.error().textContent).toBe(ES.llErrApagado);
    expect(m.error().dataset.motivo).toBe("apagado");
    expect(m.error().dataset.razon).toBe("audiencia");
    expect(principalesALaVista(m)).toEqual([]);
    expect(m.fallas).toEqual([{ motivo: "apagado", salida: "otra-forma", rearmado: false, razon: "audiencia" }]);
    // Lo que se ve no nombra la razón.
    expect(`${m.contenido.textContent}${m.accion.textContent}`).not.toMatch(/audiencia/);
  });

  it("sin el cliente de Google, o con la llave apagada: el error y ninguna acción, que la salida es del armazón", async () => {
    const m = montar({ clienteDeGoogle: null });
    await calma();
    expect(m.error().textContent).toBe(ES.llErrApagado);
    expect(principalesALaVista(m)).toEqual([]);
    expect(m.fallas).toEqual([{ motivo: "sin-cliente", salida: "otra-forma", rearmado: false }]);
  });

  it("entrar: confirmando y confirmado en la línea de estado", async () => {
    const m = montar({ proposito: "entrar" });
    await calma();
    m.google.entregar(jwtCon({ nonce: m.portero.emitidos[0], sub: SUB_ANA }));
    expect(m.estado().textContent).toBe(ES.llP0aConfirmando);
    await calma();
    expect(m.estado().textContent).toBe(ES.llP0aConfirmado);
    expect(m.listos[0]?.tipo).toBe("sesion");
  });

  it("con el token de crear entregado el botón se saca, y reintentar lo vuelve a armar para elegir otra cuenta", async () => {
    const m = montar();
    await calma();
    m.google.entregar(jwtCon({ nonce: m.portero.emitidos[0], sub: SUB_ANA }));
    await calma();
    expect(m.listos[0]?.tipo).toBe("token");
    expect(principalesALaVista(m)).toEqual([]);
    expect(m.estado().textContent).toBe(ES.llP0aConfirmado);
    m.p0a.reintentar();
    await calma();
    expect(principalesALaVista(m)).toEqual(["google"]);
    expect(m.estado().textContent).toBe("");
    expect(m.google.inicios.at(-1)?.nonce).toBe(m.portero.emitidos[1]);
  });

  it("sacar saca todo lo que pintó y corta el botón", async () => {
    const m = montar();
    await calma();
    m.p0a.sacar();
    expect(m.contenido.childElementCount).toBe(0);
    expect(m.accion.childElementCount).toBe(0);
    const antes = m.listos.length;
    m.google.entregar(jwtCon({ nonce: m.portero.emitidos[0], sub: SUB_ANA }));
    await calma();
    expect(m.listos).toHaveLength(antes);
  });
});
