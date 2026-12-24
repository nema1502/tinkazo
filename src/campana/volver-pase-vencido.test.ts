// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AHORA, asentar, prepararCelular } from "./celular-falso";
import { depsDePersona } from "./conectar-persona";
import { campanaDeEjemplo } from "./ejemplo";
import { TEXTOS_CAMPANA } from "./textos";
import { TEXTOS_DE_VOLVER } from "./volver-con-google";

/**
 * Quien se anotó y abre el enlace del QR en otro celular, horas después, trae un pase vencido. La página de verdad con la conexión de
 * verdad: tiene que llegar a donde se entra con Google, y no a la pantalla que pide escanear un QR que ya no está.
 */
const SALA = "ABCDEFGH";

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(AHORA);
});
afterEach(() => vi.useRealTimers());

async function abrir(fase: string, vuelve: boolean) {
  const deps = depsDePersona({
    base: {
      tx: (clave) => TEXTOS_CAMPANA.es[clave] ?? clave,
      idioma: () => "es",
      enApp: false,
      ahora: () => Date.now(),
      cada: () => () => undefined,
      visible: () => true,
      alVolver: () => () => undefined,
      vibrar: () => undefined,
      movimientoReducido: () => true,
    },
    campana: campanaDeEjemplo(AHORA),
    servicio: "https://servicio.example.org",
    sala: SALA,
    clave: "abcdefghijklmnopqrstuv",
    pase: "pase-de-hace-horas",
    google: {
      montar: (contenedor) => {
        contenedor.append(document.createElement("button"));
        return () => contenedor.replaceChildren();
      },
    },
    memoria: localStorage,
    red: "mainnet",
    enLinea: () => true,
    enlace: () => "https://tinkazo.example.org/participar.html",
    dep: {
      azar: () => 0.5,
      fetch: async (url) =>
        String(url).includes("/estado")
          ? new Response(JSON.stringify({ fase, total: 3, cierraMs: AHORA, pase: "vencido", ...(vuelve ? { vuelve: true } : {}) }))
          : new Response(JSON.stringify({ error: "sin-resultado" }), { status: 409 }),
    },
  });
  const m = await prepararCelular(deps);
  await vi.dynamicImportSettled();
  await asentar();
  return m;
}

it("con la lista cerrada y el pase vencido, el celular nuevo ofrece entrar con la misma cuenta", async () => {
  for (const fase of ["cerrada", "sorteada"]) {
    const { raiz, vista } = await abrir(fase, true);
    await vi.waitFor(() => expect(raiz.querySelector("#cmp-volver p")?.textContent, fase).toBe(TEXTOS_DE_VOLVER.es.titulo));
    vista.desmontar();
    // La que sigue es otra pestaña: esta ya sabe que miró el sorteo, y esperaría a que termine el anuncio.
    sessionStorage.clear();
  }
});

it("donde la sala no deja volver, el pase vencido pide escanear como siempre", async () => {
  const { raiz } = await abrir("sorteada", false);
  await vi.waitFor(() => expect(raiz.textContent).toContain(TEXTOS_CAMPANA.es.cpPaseVencido));
  expect(raiz.querySelector("#cmp-volver")).toBeNull();
});
