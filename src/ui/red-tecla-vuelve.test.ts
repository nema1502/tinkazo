// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Diagnostico } from "../stellar/chequeo-red";
import type { EstadoDelPatrocinio } from "../stellar/patrocinador";
import { AVISO_ALCANZAN, textoDeLaTecla } from "./boton-de-sellar";

/**
 * La tecla de la ficha dice qué falta cuando faltan nombres (Poné 2 nombres). Si en ese momento la caja de la red tenía su
 * acción en la tecla (Usar un cupón, Seguir sin sello), al volver los nombres la tecla tiene que volver a decir esa acción:
 * su toque sigue siendo de la red (`alApretarSellar`), y una tecla que dice Sellar y hace otra cosa engaña. La red, el portero
 * y la cuenta son de mentira, como en `red-oficial.test.ts`.
 */

const CUENTA = "GBRPYHIL2CI3FNQ4BXLFMNDLFJUNPU2HY3ZMFSHONUCEOASW7QC7OX2H";

const h = vi.hoisted(() => ({ estado: null as unknown, consultas: 0, cobro: true }));

vi.mock("./wallet-ui", () => ({ canAnchor: () => true, claveDeSellar: () => "freeze", currentSession: () => ({ address: "GBRPYHIL2CI3FNQ4BXLFMNDLFJUNPU2HY3ZMFSHONUCEOASW7QC7OX2H" }) }));
vi.mock("./anchor", () => ({ limpiarDetalle: () => undefined }));
vi.mock("./detalle-error", () => ({ ponerDetalle: () => undefined }));
vi.mock("./siguiente", () => ({ verError: () => undefined }));
vi.mock("../ensayo-modo", () => ({ sinGrabar: () => false, enStand: () => false }));
vi.mock("../stellar/grifo", () => ({ grifoDisponible: () => false }));
vi.mock("../stellar/cobro-oficial", () => ({ cobroPorUso: () => h.cobro, redPrincipalConPollar: () => true }));
vi.mock("../stellar/wallet-lite", () => ({ activeWallet: () => null, xlmBalance: async () => 0 }));
vi.mock("../stellar/chequeo-red", async (orig) => {
  const real = await orig<typeof import("../stellar/chequeo-red")>();
  const verde: Diagnostico = {
    nivel: "verde",
    caso: null,
    casos: [],
    red: "mainnet",
    rpc: null,
    pagador: "patrocinado",
    costoXlm: 0.2,
    rojoXlm: 1,
    ms: 300,
    ledger: 1,
    protocolo: 29,
    inclusionP90: 100,
    saldoXlm: null,
    restaurar: false,
    sinInternet: false,
    sinChequeo: false,
    motivo: "x",
    hora: 0,
  };
  return { ...real, chequearRed: async () => ({ ...verde, hora: Date.now() }) };
});
vi.mock("../stellar/patrocinador", async (orig) => {
  const real = await orig<typeof import("../stellar/patrocinador")>();
  return {
    ...real,
    estadoDelPatrocinio: async (g: string) => {
      h.consultas++;
      const estado = h.estado as EstadoDelPatrocinio;
      // Como el de verdad: cada respuesta se avisa a la página.
      document.dispatchEvent(new CustomEvent("tinkazo:patrocinio", { detail: { cuenta: g, estado } }));
      return estado;
    },
  };
});
// El sello de muestra del chequeo: no hace falta, la red es de mentira.
vi.mock("./chequeo-red-sdk", () => ({ cuentaDeMuestra: async () => CUENTA, armarSelloDeMuestra: async () => ({ xdr: "" }) }));
vi.mock("../stellar/rpc-red", () => ({ rpcRed: () => ({ actual: () => "https://rpc", lista: () => ["https://rpc"], cambiar: () => undefined }) }));
vi.mock("../stellar/wallet-pollar", () => ({ submitsItself: () => true }));

const boton = (): HTMLButtonElement => document.getElementById("btn-freeze") as HTMLButtonElement;

let r: typeof import("./red");
const sellar = vi.fn(async () => undefined);

beforeEach(async () => {
  vi.resetModules();
  document.body.innerHTML =
    '<button id="btn-freeze">Sellar la lista</button><aside id="red-estado" style="display:none"></aside><div id="red-fila"></div><button id="btn-red"><span id="btn-red-txt"></span></button><div id="names"></div>';
  h.consultas = 0;
  h.cobro = true;
  r = await import("./red");
  sellar.mockClear();
  r.iniciarRed({ sellar });
  vi.spyOn(console, "info").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.restoreAllMocks();
});

/** Lo que hace `renderNames` (participants.ts) cuando se borra la lista y cuando vuelve a tener nombres. */
function faltanNombres(): void {
  const b = boton();
  b.dataset.i = "freezeHint";
  b.textContent = "Poné 2 nombres";
  b.disabled = true;
}
function vuelvenLosNombres(): void {
  const b = boton();
  b.dataset.i = "freeze";
  b.textContent = textoDeLaTecla("freeze");
  b.disabled = false;
  document.dispatchEvent(new CustomEvent(AVISO_ALCANZAN));
}

describe("la tecla, con la acción de la red, después de que faltaron nombres", () => {
  // Va primero: cada prueba carga la red de nuevo, pero lo que escucha el documento queda de la anterior.
  it("sin acción de la red, la tecla queda como la dejó la lista", async () => {
    faltanNombres();
    vuelvenLosNombres();
    expect(r.hayAccionDeRed()).toBe(false);
    expect(boton().dataset.i).toBe("freeze");
    expect(boton().textContent).toBe(textoDeLaTecla("freeze"));
  });

  it("vuelve a decir la acción de la red, que es la que hace su toque", async () => {
    const { t } = await import("../i18n");
    await r.mostrarSinPatrocinio({ motivo: "ajena" });
    expect(boton().textContent).toBe(t("cupoOfUsarCupon"));
    faltanNombres();
    vuelvenLosNombres();
    expect(r.hayAccionDeRed()).toBe(true);
    expect(boton().textContent).toBe(t("cupoOfUsarCupon"));
    expect(boton().dataset.i).toBe("cupoOfUsarCupon");
  });
  it("en la pregunta de Seguir sin sello, la tecla vuelve a decir Esperar, que es lo que hace", async () => {
    const { t } = await import("../i18n");
    await r.mostrarSinPatrocinio({ motivo: "ajena" });
    const sinSello = [...(document.getElementById("red-estado") as HTMLElement).querySelectorAll("button")].find((b) => b.textContent === t("redAccSinSello"));
    sinSello?.click();
    await vi.waitFor(() => expect(boton().dataset.i).toBe("redConfirmaNo"), { timeout: 2000, interval: 20 });
    faltanNombres();
    vuelvenLosNombres();
    expect(boton().textContent).toBe(t("redConfirmaNo"));
  });
});
