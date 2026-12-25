// @vitest-environment jsdom
// @vitest-environment-options { "url": "https://tinkazo.app/" }
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { lasQueEsperan, plegarLasQueEsperan } from "../campana/premios-aparte";
import { cuentaDePrueba } from "../campana/cuentas-de-prueba";
import { setLang } from "../i18n";
import { type FaseDeSala, type MemoriaDeOrg, guardarOrg, leerOrg } from "../sala/campana-org";
import { network } from "../stellar/config";

/** La línea que trae de vuelta la campaña con premios sin mandar (issue 848). */
const h = vi.hoisted(() => ({ cuenta: null as string | null, tapada: false, sellando: false, enShow: false }));
vi.mock("../stellar/wallet-lite", () => ({ activeWallet: () => (h.cuenta === null ? null : { address: h.cuenta }) }));
vi.mock("./cuenta-lista-flujo", () => ({ nadaSeAbreSolo: () => h.tapada }));
vi.mock("./modo-ui", () => ({ seEstaSellando: () => h.sellando }));
vi.mock("./show/en-pleno-sorteo", () => ({ enPlenoSorteo: () => h.enShow }));

import { MIRAR_MS } from "./linea-fuera-del-sorteo";
import { TEXTOS_SIN_MANDAR, avisarLosQueFaltan, direccionDelPanel } from "./premios-sin-mandar";

const DIA = 24 * 3_600_000;
const A = cuentaDePrueba(1);
const memoria = (letra: string, fase: FaseDeSala): MemoriaDeOrg => ({
  sala: {
    id: letra.repeat(8),
    token: letra.repeat(22),
    clave: "C".repeat(22),
    vence: Date.now() + 5 * DIA,
    venceSinEspera: Date.now() - DIA,
    servicio: "https://s.tinkazo.app",
    evento: `evento-${letra.toLowerCase()}`,
    red: network.name,
  },
  fase,
  cuenta: A,
});
const linea = (): HTMLElement | null => document.getElementById("premios-sin-mandar");
const escuchas: EventListenerOrEventListenerObject[] = [];
let idas: string[];
function abrirLaPagina(): void {
  document.body.innerHTML = "<header></header><main></main>";
  avisarLosQueFaltan({ almacen: localStorage, ir: (x) => void idas.push(x) });
}
const entra = (cuenta: string | null): void => {
  h.cuenta = cuenta;
  document.dispatchEvent(new CustomEvent("tinkazo:sesion", { detail: cuenta }));
};

beforeEach(() => {
  localStorage.clear();
  idas = [];
  Object.assign(h, { cuenta: null, tapada: false, sellando: false, enShow: false });
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
  setLang("es");
  const poner = document.addEventListener.bind(document);
  vi.spyOn(document, "addEventListener").mockImplementation((que: string, f: EventListenerOrEventListenerObject, o?: boolean | AddEventListenerOptions) => {
    if (que === "tinkazo:sesion") escuchas.push(f);
    poner(que, f, o);
  });
  guardarOrg(localStorage, memoria("A", "sorteada"));
  plegarLasQueEsperan(localStorage, network.name, Date.now());
});
afterEach(() => {
  for (const f of escuchas.splice(0)) document.removeEventListener("tinkazo:sesion", f);
  vi.restoreAllMocks();
  vi.clearAllTimers();
  vi.useRealTimers();
});

describe("Tenés premios sin mandar", () => {
  it("un toque trae la campaña de vuelta y lleva a sus premios", () => {
    abrirLaPagina();
    expect(linea()?.textContent).toBe("Tenés premios sin mandar.Ver premios");
    linea()?.querySelector("button")?.click();
    expect(idas).toEqual(["/?campana=premios"]);
    expect(leerOrg(localStorage, Date.now(), network.name, A)?.sala.id).toBe("AAAAAAAA");
    expect(lasQueEsperan(localStorage, network.name, Date.now(), A)).toEqual([]);
  });

  it("también en inglés, al cambiar el idioma con la línea puesta", () => {
    abrirLaPagina();
    setLang("en");
    expect(linea()?.textContent).toBe("You still have prizes to send.See prizes");
  });

  it("no va para otra cuenta, y vuelve cuando entra la suya", () => {
    abrirLaPagina();
    entra(cuentaDePrueba(2));
    expect(linea()).toBeNull();
    entra(A);
    expect(linea()).not.toBeNull();
  });

  it("va también con otra campaña en curso: lleva a la que espera, y la misma línea vuelve a la que no terminó", () => {
    const b = memoria("B", "abierta");
    guardarOrg(localStorage, b);
    h.cuenta = A;
    const enCurso = (): MemoriaDeOrg | null => leerOrg(localStorage, Date.now(), network.name, A);
    abrirLaPagina();
    expect(linea()?.textContent).toBe("Tenés premios sin mandar.Ver premios");
    linea()?.querySelector("button")?.click();
    expect(enCurso()?.sala.id).toBe("AAAAAAAA");
    abrirLaPagina();
    expect(linea()?.textContent).toBe("Tenés otra campaña sin terminar.Volver");
    linea()?.querySelector("button")?.click();
    expect(enCurso()).toEqual(b);
    abrirLaPagina();
    expect(linea()?.textContent).toBe("Tenés premios sin mandar.Ver premios");
    expect(idas).toEqual(["/?campana=premios", "/?campana=1"]);
  });

  it("con una campaña por activar detrás de la que se trajo, también se vuelve, y no se borra", () => {
    const red = network as { name: string };
    const antes = red.name;
    red.name = "mainnet";
    try {
      localStorage.clear();
      const a = { ...memoria("A", "sorteada"), sala: { ...memoria("A", "sorteada").sala, red: "mainnet" as const } };
      guardarOrg(localStorage, a);
      const borrador = JSON.stringify({ evento: "otra-campana-x", empresa: { nombre: "Casa Andina" } });
      localStorage.setItem("tinkazo.campana.borrador", borrador);
      abrirLaPagina();
      expect(linea()?.textContent).toBe("Tenés otra campaña sin terminar.Volver");
      linea()?.querySelector("button")?.click();
      expect(idas).toEqual(["/?campana=1"]);
      expect(lasQueEsperan(localStorage, "mainnet", Date.now(), null)).toEqual(["AAAAAAAA"]);
      expect(localStorage.getItem("tinkazo.campana.borrador")).toBe(borrador);
      abrirLaPagina();
      expect(linea()?.textContent).toBe("Tenés premios sin mandar.Ver premios");
    } finally {
      red.name = antes;
    }
  });

  it("en el momento del sorteo no está: se va sola cuando empieza y vuelve cuando termina", () => {
    for (const cual of ["sellando", "tapada", "enShow"] as const) {
      h[cual] = true;
      abrirLaPagina();
      expect(linea(), cual).toBeNull();
      h[cual] = false;
      vi.advanceTimersByTime(MIRAR_MS);
      expect(linea(), cual).not.toBeNull();
      h[cual] = true;
      // Un toque justo cuando empieza no lleva a ningún lado.
      linea()?.querySelector("button")?.click();
      expect(linea(), cual).toBeNull();
      h[cual] = false;
    }
    expect(idas).toEqual([]);
  });

  it("con la campaña de ahora sellada tampoco, y vuelve cuando ya se sorteó", () => {
    guardarOrg(localStorage, memoria("B", "sellada"));
    abrirLaPagina();
    expect(linea()).toBeNull();
    guardarOrg(localStorage, memoria("B", "sorteada"));
    vi.advanceTimersByTime(MIRAR_MS);
    expect(linea()?.textContent).toBe("Tenés premios sin mandar.Ver premios");
  });

  it("mientras no cambia nada, su botón es el mismo: no pierde el foco", () => {
    abrirLaPagina();
    const boton = linea()?.querySelector("button");
    boton?.focus();
    vi.advanceTimersByTime(4 * MIRAR_MS);
    expect(linea()?.querySelector("button")).toBe(boton);
    expect(document.activeElement).toBe(boton);
  });

  it("los dos idiomas, y el inglés solo con letras simples", () => {
    expect(Object.keys(TEXTOS_SIN_MANDAR.en)).toEqual(Object.keys(TEXTOS_SIN_MANDAR.es));
    for (const t of Object.values(TEXTOS_SIN_MANDAR.en)) expect(t).toMatch(/^[\x20-\x7e]+$/);
  });

  it("si otra pestaña ya la trajo, tocar no lleva a ningún lado y la línea se va", () => {
    abrirLaPagina();
    localStorage.clear();
    linea()?.querySelector("button")?.click();
    expect(idas).toEqual([]);
    expect(linea()).toBeNull();
  });

  it("la dirección conserva el modo y el idioma, y suelta lo que sigue al numeral para cargar la página", () => {
    expect(direccionDelPanel("https://tinkazo.app/?red=oficial&lang=en#sortear", "premios")).toBe("/?red=oficial&lang=en&campana=premios");
  });
});
