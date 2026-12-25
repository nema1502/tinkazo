// @vitest-environment jsdom
/**
 * Si lo de Ganaste termina de bajarse tarde y Ganaste ya se pintó de nuevo (llegó el código, por ejemplo), el anuncio sigue
 * contando desde el festejo: cómo cobrar no aparece mientras la sala festeja, aunque el papel picado ya no esté en la pantalla.
 * La descarga se frena a mano con una compuerta: el orden no depende de cuánto tarde en transformarse el módulo.
 * Al abrirla se entrega el módulo de verdad que ya se bajó antes de la prueba. Pedirlo recién ahí con `importarOriginal` sale del
 * proceso de la prueba para ubicar el archivo, y esa espera no la cuenta `vi.dynamicImportSettled`: a veces la prueba miraba antes
 * de que llegara.
 */

import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { setLang } from "../idioma";
import { AHORA, asentar, pasar, prepararCelular, propio, publico } from "./celular-falso";
import type { BotonDeGoogle, EstadoPropio } from "./celular";
import { campanaDeEjemplo } from "./ejemplo";
import { guardarMemoria, SIN_CUENTA } from "./memoria";
import { PANTALLAS_DE_PERSONA } from "./pantallas-persona";
import { DURA_EL_ANUNCIO_MS } from "./ganaste-dolares";

const compuerta = vi.hoisted(() => {
  let soltar = (): void => undefined;
  const abierta = new Promise<void>((resolver) => {
    soltar = resolver;
  });
  return { abierta, abrir: (): void => soltar(), entregado: false, real: null as typeof import("./premio") | null };
});

vi.mock("./premio", async (importarOriginal) => {
  await compuerta.abierta;
  const modulo = compuerta.real ?? (await importarOriginal<typeof import("./premio")>());
  compuerta.entregado = true;
  return modulo;
});

const SALA = "evento-ejemplo";
const CODIGO = "0421";
const RECIBIR = "Recibir mi premio";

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

/** Un botón de Google que no se usa: la persona ya está anotada y se reconoce por lo que recuerda su celular. */
const google: BotonDeGoogle = { montar: () => () => undefined };

beforeAll(async () => {
  compuerta.real = await vi.importActual<typeof import("./premio")>("./premio");
});

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(AHORA);
  vi.stubEnv("VITE_CUENTA_DEL_PREMIO", "1");
});

afterEach(async () => {
  compuerta.abrir();
  // Lo que la página baja con import() y termina tarde corre acá, con la página y el reloj falso todavía puestos.
  await vi.dynamicImportSettled();
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllEnvs();
  document.body.innerHTML = "";
  setLang("es");
});

describe("lo de Ganaste baja tarde y Ganaste ya se pintó de nuevo", () => {
  it("el anuncio cuenta desde el festejo y cómo cobrar llega recién cuando termina", async () => {
    const memoria = almacenFalso();
    guardarMemoria(memoria, SALA, { cuenta: SIN_CUENTA, fase: "abierta", resultado: null, comprobante: null, guardado: AHORA });
    let respuesta: Partial<EstadoPropio> = { gano: true };
    const mundo = await prepararCelular({
      sala: SALA,
      persona: { google, pantallas: PANTALLAS_DE_PERSONA },
      memoria,
      publico: async () => ({ ...publico(), fase: "sorteada" }),
      yo: async () => ({ ...propio("sorteada"), ...respuesta }),
      resultado: async () => ({ ganadoras: ["p1:aaaaaaaaaaaaaaaaaaaaaaaaaa"], comprobante: "/verificar.html?demo=1" }),
      campana: { ...campanaDeEjemplo(AHORA), red: "mainnet" },
    }, true);
    await pasar(50);
    expect(mundo.raiz.querySelector("#cmp-estado h1")?.textContent).toBe("Ganaste");
    expect(mundo.raiz.querySelector("#cmp-estado > .cmp-festejo-grande")).not.toBeNull();

    // Diez segundos después llega el código: Ganaste se pinta de nuevo y el papel picado ya no está en la pantalla.
    await pasar(10_000);
    respuesta = { gano: true, codigo: CODIGO };
    await mundo.disparar(15_000);
    await asentar();
    expect(mundo.raiz.querySelector("#cmp-estado .cmp-codigo-linea")).not.toBeNull();
    expect(mundo.raiz.querySelector("#cmp-estado > .cmp-festejo-grande")).toBeNull();

    // Recién ahora termina de bajar lo de Ganaste, con el anuncio todavía en curso.
    compuerta.abrir();
    await vi.dynamicImportSettled();
    await asentar();
    expect(compuerta.entregado).toBe(true);
    expect(mundo.raiz.querySelector("#cmp-estado [data-cmp-dolares]")).toBeNull();
    await pasar(DURA_EL_ANUNCIO_MS - 11_000);
    expect(mundo.raiz.querySelector("#cmp-estado [data-cmp-dolares]")).toBeNull();

    // Termina el anuncio, contado desde el festejo, y Recibir mi premio llega solo.
    await pasar(2_000);
    expect(mundo.raiz.querySelector("#cmp-estado [data-cmp-dolares]")?.textContent).toBe(RECIBIR);
    expect(mundo.raiz.querySelectorAll("#cmp-estado [data-cmp-dolares]")).toHaveLength(1);
  });
});
