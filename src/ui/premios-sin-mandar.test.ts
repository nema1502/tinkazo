// @vitest-environment jsdom
// @vitest-environment-options { "url": "https://tinkazo.app/" }
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { lasQueEsperan, plegarLasQueEsperan } from "../campana/premios-aparte";
import { cuentaDePrueba } from "../campana/cuentas-de-prueba";
import { setLang } from "../i18n";
import { type FaseDeSala, type MemoriaDeOrg, guardarOrg, leerOrg } from "../sala/campana-org";
import { network } from "../stellar/config";

/** La línea que trae de vuelta la campaña con premios sin mandar (issue 848). */
const h = vi.hoisted(() => ({ cuenta: null as string | null, tapada: false, sellando: false }));
vi.mock("../stellar/wallet-lite", () => ({ activeWallet: () => (h.cuenta === null ? null : { address: h.cuenta }) }));
vi.mock("./cuenta-lista-flujo", () => ({ nadaSeAbreSolo: () => h.tapada }));
vi.mock("./modo-ui", () => ({ seEstaSellando: () => h.sellando }));

import { avisarLosQueFaltan, direccionDeLosPremios } from "./premios-sin-mandar";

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
  Object.assign(h, { cuenta: null, tapada: false, sellando: false });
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

  it("no va con otra campaña en curso, ni para otra cuenta, y vuelve cuando entra la suya", () => {
    abrirLaPagina();
    entra(cuentaDePrueba(2));
    expect(linea()).toBeNull();
    entra(A);
    expect(linea()).not.toBeNull();
    guardarOrg(localStorage, memoria("B", "abierta"));
    entra(A);
    expect(linea()).toBeNull();
  });

  it("no aparece en el momento del sorteo", () => {
    h.sellando = true;
    abrirLaPagina();
    expect(linea()).toBeNull();
    Object.assign(h, { sellando: false, tapada: true });
    entra(A);
    expect(linea()).toBeNull();
    h.tapada = false;
    entra(A);
    expect(linea()).not.toBeNull();
  });

  it("si otra pestaña ya la trajo, tocar no lleva a ningún lado y la línea se va", () => {
    abrirLaPagina();
    localStorage.clear();
    linea()?.querySelector("button")?.click();
    expect(idas).toEqual([]);
    expect(linea()).toBeNull();
  });

  it("la dirección conserva el modo y el idioma, y suelta lo que sigue al numeral para cargar la página", () => {
    expect(direccionDeLosPremios("https://tinkazo.app/?red=oficial&lang=en#sortear")).toBe("/?red=oficial&lang=en&campana=premios");
  });
});
