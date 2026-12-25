// @vitest-environment jsdom
/**
 * El celular de quien ganó en una campaña de personas con el premio en dólares, con la página de verdad: ve su código y, terminado
 * el anuncio, una sola acción, Recibir mi premio. Nadie le pide una dirección ni le ofrece recibir en otro lado. Lo que hace
 * falta para eso se baja durante la espera, así al llegar a Ganaste ya está y la pantalla no se pinta dos veces. Con premio
 * en mano y en una campaña de cuentas no aparece nada. Con un Google y una sala de mentira: nada llama a ningún servicio.
 */

import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { setLang } from "../idioma";
import { AHORA, asentar, pasar, prepararCelular, propio, publico } from "./celular-falso";
import type { BotonDeGoogle, DepsDelCelular, EstadoPropio } from "./celular";
import { campanaDeEjemplo } from "./ejemplo";
import { guardarMemoria, SIN_CUENTA } from "./memoria";
import { TEXTOS_CAMPANA } from "./textos";
import { PANTALLAS_DE_PERSONA } from "./pantallas-persona";
import { DURA_EL_ANUNCIO_MS } from "./ganaste-dolares";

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

/** El celular de una persona que ya estaba anotada. */
function memoriaDeAnotada(resultado: "gano" | null = null): Storage {
  const memoria = almacenFalso();
  guardarMemoria(memoria, SALA, { cuenta: SIN_CUENTA, fase: resultado ? "sorteada" : "abierta", resultado, comprobante: null, guardado: AHORA });
  return memoria;
}

/** Los textos de la página en inglés: la página de prueba arma el idioma en español. */
const EN: Partial<DepsDelCelular> = { idioma: () => "en", tx: (clave) => TEXTOS_CAMPANA.en[clave as keyof typeof TEXTOS_CAMPANA.en] ?? clave };

/** Una campaña de personas ya sorteada: la sala le dice a este celular lo que se le pase. */
const sorteada = (propioDe: Partial<EstadoPropio>): Partial<DepsDelCelular> => ({
  sala: SALA,
  persona: { google, pantallas: PANTALLAS_DE_PERSONA },
  publico: async () => ({ ...publico(), fase: "sorteada" }),
  yo: async () => ({ ...propio("sorteada"), ...propioDe }),
  resultado: async () => ({ ganadoras: ["p1:aaaaaaaaaaaaaaaaaaaaaaaaaa"], comprobante: "/verificar.html?demo=1" }),
  // En la red principal: en la de prueba no se manda ningún premio.
  campana: { ...campanaDeEjemplo(AHORA), red: "mainnet" },
});

const bloque = (raiz: HTMLElement): HTMLElement => raiz.querySelector<HTMLElement>("#cmp-estado .cmp-hero") as HTMLElement;
/** La barra con Recibir mi premio. */
const linea = (raiz: HTMLElement): HTMLElement | null => raiz.querySelector<HTMLElement>("#cmp-estado [data-cmp-dolares]");
const plegado = (raiz: HTMLElement): HTMLDetailsElement | null => raiz.querySelector("#cmp-estado details");

/** La página de quien ganó, con lo de Ganaste ya bajado y el anuncio en vivo, con su festejo. */
async function enElAnuncio(cambios: Partial<DepsDelCelular> = {}, propioDe: Partial<EstadoPropio> = { gano: true, codigo: CODIGO }) {
  const mundo = await prepararCelular({ ...sorteada(propioDe), memoria: memoriaDeAnotada(), ...cambios });
  await pasar(50);
  return mundo;
}

/** La misma página, ya pasado el anuncio: es cuando Ganaste dice cómo cobrar. */
async function conGanaste(cambios: Partial<DepsDelCelular> = {}, propioDe: Partial<EstadoPropio> = { gano: true, codigo: CODIGO }) {
  const mundo = await enElAnuncio(cambios, propioDe);
  await pasar(DURA_EL_ANUNCIO_MS);
  return mundo;
}

beforeAll(async () => {
  // Con el módulo ya bajado, el import() de la página se resuelve enseguida y la prueba no depende de cuánto tarde en transformarse.
  await import("./premio");
});

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(AHORA);
  vi.stubEnv("VITE_CUENTA_DEL_PREMIO", "1");
});

afterEach(async () => {
  // Lo que la página baja con import() y termina tarde corre acá, con la página y el reloj falso todavía puestos.
  await vi.dynamicImportSettled();
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllEnvs();
  document.body.innerHTML = "";
  setLang("es");
});

describe("Ganaste en una campaña de personas con el premio en dólares", () => {
  it("una sola acción, Recibir mi premio, que abre la herramienta con su sala en otra pestaña, y nada más que tocar ni que pasar", async () => {
    const mundo = await conGanaste();
    expect(mundo.raiz.querySelector("#cmp-estado h1")?.textContent).toBe("Ganaste");
    expect(mundo.raiz.querySelector("#cmp-estado .cmp-premio-resultado")?.textContent).toBe("40 dólares digitales de Alcancía Andina");
    expect(mundo.raiz.querySelector("#cmp-estado .cmp-codigo-linea")?.textContent).toBe(`Este código es para Alcancía Andina. Mostráselo: ${CODIGO}`);
    const acciones = mundo.raiz.querySelectorAll<HTMLAnchorElement>("#cmp-estado .primary");
    expect(acciones).toHaveLength(1);
    expect(acciones[0]?.textContent).toBe(RECIBIR);
    expect(acciones[0]?.getAttribute("href")).toContain(`/?red=oficial&premio=1&cobrar=${SALA}`);
    expect([acciones[0]?.target, acciones[0]?.rel]).toEqual(["_blank", "noopener noreferrer"]);
    expect(mundo.raiz.querySelector("#cmp-estado button, #cmp-estado input, #cmp-estado details")).toBeNull();
    expect(mundo.raiz.querySelector("#cmp-estado")?.textContent).not.toMatch(/direcci[oó]n|d[oó]nde recib|otra app/iu);
    expect(bloque(mundo.raiz).lastElementChild?.textContent).toBe("Ver cómo se eligió");
  });

  it("donde su cuenta no puede llegar sola, en la red de prueba o con la bandera apagada, queda su código y nada más", async () => {
    for (const [bandera, red] of [["1", "testnet"], ["", "mainnet"]] as const) {
      vi.stubEnv("VITE_CUENTA_DEL_PREMIO", bandera);
      const mundo = await conGanaste({ campana: { ...campanaDeEjemplo(AHORA), red } });
      expect(mundo.raiz.querySelector("#cmp-estado .cmp-codigo")?.textContent, red).toBe(CODIGO);
      expect(linea(mundo.raiz), red).toBeNull();
      expect(mundo.raiz.querySelector("#cmp-estado details"), red).toBeNull();
      document.body.innerHTML = "";
    }
  });

  it("al cambiar el idioma con Ganaste a la vista, el botón cambia con la pantalla", async () => {
    const mundo = await conGanaste();
    expect(linea(mundo.raiz)?.textContent).toBe(RECIBIR);
    setLang("en");
    mundo.vista.pintar();
    expect(linea(mundo.raiz)?.textContent).toBe("Get my prize");
    expect(mundo.raiz.querySelectorAll("#cmp-estado [data-cmp-dolares]")).toHaveLength(1);
  });

  it("si el código todavía no llegó también va, y cuando llega sigue siendo uno solo", async () => {
    let respuesta: Partial<EstadoPropio> = { gano: true };
    const mundo = await conGanaste({ yo: async () => ({ ...propio("sorteada"), ...respuesta }) });
    expect(mundo.raiz.querySelector(".cmp-codigo-linea")).toBeNull();
    expect(linea(mundo.raiz)?.textContent).toBe(RECIBIR);
    respuesta = { gano: true, codigo: CODIGO };
    await mundo.disparar(15_000);
    await asentar();
    expect(mundo.raiz.querySelector("#cmp-estado .cmp-codigo-linea")?.textContent).toBe(`Este código es para Alcancía Andina. Mostráselo: ${CODIGO}`);
    expect(mundo.raiz.querySelectorAll("#cmp-estado [data-cmp-dolares]")).toHaveLength(1);
  });

  it("con el cartel de que la esperan en el stand también va", async () => {
    const mundo = await conGanaste({}, { gano: true, codigo: CODIGO, avisado: true });
    expect(mundo.raiz.querySelector("#cmp-estado .cmp-cartel")?.textContent).toBe(TEXTOS_CAMPANA.es.cpTeEsperan);
    expect(linea(mundo.raiz)?.textContent).toBe(RECIBIR);
  });

  it("quien recarga ya habiendo ganado lo ve igual, aunque la sala tarde en contestar", async () => {
    const mundo = await prepararCelular({ ...sorteada({}), yo: async () => "red", memoria: memoriaDeAnotada("gano") });
    await pasar(50);
    expect(mundo.raiz.querySelector("#cmp-estado h1")?.textContent).toBe("Ganaste");
    expect(linea(mundo.raiz)?.textContent).toBe(RECIBIR);
  });
});

describe("el anuncio en el celular de quien ganó", () => {
  it("dice quién ganó y qué ganó, con el código, y nada de cómo cobrar mientras la sala festeja", async () => {
    const mundo = await enElAnuncio();
    const estado = mundo.raiz.querySelector("#cmp-estado") as HTMLElement;
    expect(estado.querySelector("h1")?.textContent).toBe("Ganaste");
    expect(estado.querySelector(".cmp-premio-resultado")?.textContent).toBe("40 dólares digitales de Alcancía Andina");
    expect(estado.querySelector(".cmp-codigo-linea")?.textContent).toBe(`Este código es para Alcancía Andina. Mostráselo: ${CODIGO}`);
    expect(estado.querySelector(":scope > .cmp-festejo")).not.toBeNull();
    expect(linea(mundo.raiz)).toBeNull();
    expect(plegado(mundo.raiz)).toBeNull();
    expect(estado.textContent).not.toMatch(/Recibir mi premio/u);
    expect(estado.querySelector("button, .primary, input")).toBeNull();
  });

  it("en inglés tampoco", async () => {
    const mundo = await enElAnuncio(EN);
    expect(mundo.raiz.querySelector("#cmp-estado h1")?.textContent).toBe("You won");
    expect(mundo.raiz.querySelector("#cmp-estado")?.textContent).not.toMatch(/Get my prize/u);
  });

  it("terminado el anuncio, cómo cobrar llega solo en su lugar, sin pintar de nuevo la pantalla ni cortar el festejo", async () => {
    const mundo = await enElAnuncio();
    const pintado = bloque(mundo.raiz);
    const festejo = mundo.raiz.querySelector("#cmp-estado > .cmp-festejo");
    await pasar(DURA_EL_ANUNCIO_MS - 1_000);
    expect(linea(mundo.raiz)).toBeNull();
    await pasar(1_000);
    expect(bloque(mundo.raiz)).toBe(pintado);
    expect(festejo?.isConnected).toBe(true);
    expect(linea(mundo.raiz)?.textContent).toBe(RECIBIR);
  });

  it("si el código llega durante el anuncio, el repintado tampoco trae cómo cobrar antes de tiempo", async () => {
    let respuesta: Partial<EstadoPropio> = { gano: true };
    const mundo = await enElAnuncio({ yo: async () => ({ ...propio("sorteada"), ...respuesta }) });
    respuesta = { gano: true, codigo: CODIGO };
    await mundo.disparar(15_000);
    await asentar();
    expect(mundo.raiz.querySelector("#cmp-estado .cmp-codigo-linea")).not.toBeNull();
    expect(linea(mundo.raiz)).toBeNull();
    await pasar(DURA_EL_ANUNCIO_MS);
    expect(linea(mundo.raiz)?.textContent).toBe(RECIBIR);
    expect(mundo.raiz.querySelectorAll("#cmp-estado [data-cmp-dolares]")).toHaveLength(1);
  });
});

describe("lo de Ganaste se baja durante la espera", () => {
  it("al llegar a Ganaste ya está bajado: pasado el anuncio la línea llega sin pintar de nuevo la pantalla ni su festejo", async () => {
    let respuesta: EstadoPropio = propio("sellada");
    const mundo = await prepararCelular({
      ...sorteada({}),
      publico: async () => ({ ...publico(), fase: "sellada" }),
      yo: async () => respuesta,
      memoria: memoriaDeAnotada(),
    }, true);
    await pasar(50);
    // Todavía en la espera: nadie ganó nada.
    expect(mundo.raiz.querySelector<HTMLElement>("#cmp-adentro")?.hidden).toBe(false);
    expect(linea(mundo.raiz)).toBeNull();
    respuesta = { ...propio("sorteada"), gano: true, codigo: CODIGO };
    await mundo.disparar(15_000);
    await asentar();
    expect(mundo.raiz.querySelector("#cmp-estado h1")?.textContent).toBe("Ganaste");
    const pintado = bloque(mundo.raiz);
    const festejo = mundo.raiz.querySelector("#cmp-estado > .cmp-festejo");
    expect(linea(mundo.raiz)).toBeNull();
    expect(festejo).not.toBeNull();
    await pasar(DURA_EL_ANUNCIO_MS);
    expect(linea(mundo.raiz)?.textContent).toBe(RECIBIR);
    expect(pintado.isConnected).toBe(true);
    expect(festejo?.isConnected).toBe(true);
    expect(bloque(mundo.raiz)).toBe(pintado);
    expect(mundo.raiz.querySelectorAll("#cmp-estado [data-cmp-dolares]")).toHaveLength(1);
  });
});

describe("donde no corresponde no aparece nada", () => {
  it("con premio en mano Ganaste trae el código y nada de dólares ni de direcciones", async () => {
    const enMano = { ...campanaDeEjemplo(AHORA), identidad: "persona" as const, premios: [0n], premioEnMano: { es: "Auriculares", en: "Headphones" } };
    const mundo = await conGanaste({ campana: enMano });
    expect(mundo.raiz.querySelector("#cmp-estado h1")?.textContent).toBe("Ganaste");
    expect(mundo.raiz.querySelector("#cmp-estado .cmp-codigo")?.textContent).toBe(CODIGO);
    expect(linea(mundo.raiz)).toBeNull();
    expect(plegado(mundo.raiz)).toBeNull();
    expect(mundo.raiz.querySelector("#cmp-estado")?.textContent).not.toMatch(/dólares|dirección|Tinkazo/u);
  });

  it("en una campaña de cuentas Ganaste es el de siempre, con Recibir mi premio", async () => {
    const memoria = almacenFalso();
    guardarMemoria(memoria, SALA, { cuenta: `G${"A".repeat(55)}`, fase: "sorteada", resultado: "gano", comprobante: null, guardado: AHORA });
    const mundo = await prepararCelular({
      memoria,
      sala: SALA,
      publico: async () => ({ ...publico(), fase: "sorteada" }),
      yo: async () => ({ ...propio("sorteada"), gano: true, codigo: CODIGO }),
    });
    await pasar(50);
    expect(mundo.raiz.querySelector("#cmp-estado h1")?.textContent).toBe("Ganaste");
    expect(mundo.raiz.querySelector("#cmp-estado .primary")?.textContent).toBe(TEXTOS_CAMPANA.es.cpRecibir);
    expect(linea(mundo.raiz)).toBeNull();
    expect(plegado(mundo.raiz)).toBeNull();
  });

  it("con la sala ya borrada, quien recuerda que ganó ve con quién hablar, sin Recibir mi premio", async () => {
    const mundo = await prepararCelular({ persona: { google, pantallas: PANTALLAS_DE_PERSONA }, sala: SALA, publico: async () => "terminada", yo: async () => "terminada", memoria: memoriaDeAnotada("gano") });
    await pasar(50);
    expect(mundo.raiz.querySelector("#cmp-estado")?.textContent).toContain(TEXTOS_CAMPANA.es.cpTerminoGanaste);
    expect(linea(mundo.raiz)).toBeNull();
    expect(plegado(mundo.raiz)).toBeNull();
  });
});
