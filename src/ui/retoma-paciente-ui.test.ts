// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FUSIBLE_DE_RETOMA_MS } from "../stellar/pollar-config";

/**
 * La cabecera y la puerta con la cuenta de Google que tarda en volver, en `wallet-ui.ts` de verdad.
 *
 * La pantalla se comporta como siempre y la paciencia corre por detrás:
 * - A los 8 segundos de la primera mirada la cabecera deja de decir que retoma y ofrece Entrar. El fusible de la página es
 *   el de siempre, 12 segundos.
 * - La retoma paciente sigue y, si llega, abre la cuenta sola.
 * - Si la persona ya entró de nuevo (o la ventana de Google está abierta) cuando la retoma llega, gana lo que ya está y la
 *   retoma tardía no abre nada dos veces.
 * - Entrar y el pedido de entrar esperan la primera mirada de la retoma (8 segundos, como en la rama principal): una sesión
 *   guardada que todavía vuelve no recibe una ventana de Google nueva ni pierde la cuenta que tenía.
 */

const DIR = "GDVZABCDEFGHIJKLMNOPQRSTUVWXYZ234567ABCDEFGHIJKLMNOPQRS5ZLE";
const OTRA = "GBXYABCDEFGHIJKLMNOPQRSTUVWXYZ234567ABCDEFGHIJKLMNOPQRSAAAA";

const h = vi.hoisted(() => ({
  /** Cuánto tarda la retoma en devolver la cuenta guardada. */
  tarda: 20_000,
  /** La retoma avisa a los 8 segundos que la primera mirada venció (el proveedor todavía no contestó). */
  avisa: true,
  /** Cuánto tarda la ventana de Google en entregar la cuenta nueva. */
  conectaTarda: 0,
  conexiones: 0,
  activaciones: 0,
  restauraciones: 0,
  activa: null as unknown,
}));

vi.mock("../stellar/config", async (orig) => {
  const o = await orig<typeof import("../stellar/config")>();
  return { ...o, hayModoOficial: false, anchoringAvailable: true, network: { ...o.network, name: "testnet", contractId: "CREAL" } };
});
vi.mock("../stellar/pollar-config", async (orig) => ({
  ...(await orig<typeof import("../stellar/pollar-config")>()),
  hasPollarKey: () => true,
}));
vi.mock("../stellar/wallet-lite", () => ({
  freighterAllowed: () => Promise.resolve(false),
  freighterInstalled: async () => false,
  guestStored: () => false,
  guestAvailable: () => false,
  setActiveWallet: (w: unknown) => {
    h.activa = w;
    if (w) h.activaciones += 1;
  },
  activeWallet: () => h.activa,
  xlmBalance: async () => 10,
}));
vi.mock("../stellar/wallet-pollar", () => {
  const pollarWallet = {
    kind: "external",
    label: "Google",
    hayMarca: () => true,
    profile: () => null,
    networkPassphrase: async () => "Test SDF Network ; September 2015",
    restore: (opciones?: { cuandoTarda?: () => void }) => {
      h.restauraciones += 1;
      return new Promise<string | null>((resolver) => {
        if (h.avisa) setTimeout(() => opciones?.cuandoTarda?.(), 8_000);
        setTimeout(() => resolver(DIR), h.tarda);
      });
    },
    connect: () => {
      h.conexiones += 1;
      return new Promise<string>((resolver) => setTimeout(() => resolver(OTRA), h.conectaTarda));
    },
    disconnect: async () => undefined,
  };
  return { pollarConfigured: () => true, submitsItself: () => true, precargarSdk: () => undefined, pollarWallet };
});
vi.mock("../stellar/seals", () => ({ sealsOfAccount: async () => null }));
vi.mock("./history", () => ({ remember: () => undefined, renderHistory: () => undefined }));
vi.mock("./freeze", () => ({ refreshFreezeLabel: () => undefined }));
vi.mock("./anchor", () => ({ precalentarSello: () => undefined }));
vi.mock("./participants", () => ({ guardarBorrador: () => undefined }));
vi.mock("../ensayo-modo", () => ({ enPractica: () => false, sinGrabar: () => false }));
vi.mock("../contar", () => ({ contarEntrada: () => undefined, contarUnaVez: () => undefined, origenActual: () => "home", marcarEntrada: () => undefined, tomarEntrada: () => undefined }));
vi.mock("./modo-ui", () => ({ pasarAModo: () => undefined, abrirHojaDeModo: () => undefined }));

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
  h.tarda = 20_000;
  h.avisa = true;
  h.conectaTarda = 0;
  h.conexiones = 0;
  h.activaciones = 0;
  h.restauraciones = 0;
  h.activa = null;
  localStorage.clear();
  sessionStorage.clear();
  Object.defineProperty(document, "readyState", { value: "loading", configurable: true });
  document.body.innerHTML = `<div><div id="gate"></div></div><div id="wallet-box"></div><div id="fund-box"></div><button id="btn-freeze"></button><div id="cuenta-aviso"></div><section id="sec-history"></section>`;
});

afterEach(async () => {
  vi.useRealTimers();
  // Lo que la cabecera pidió de forma diferida termina antes de cerrar la prueba.
  await new Promise((r) => setTimeout(r, 0));
});

/**
 * Adelanta el reloj y deja que terminen los módulos que la cabecera baja por detrás (`import()`), que no dependen del
 * reloj de mentira: sin esto, lo que pasa después de bajarlos se mira antes de tiempo.
 */
async function asentar(ms: number): Promise<void> {
  await vi.advanceTimersByTimeAsync(ms);
  for (let i = 0; i < 3; i++) {
    await vi.dynamicImportSettled();
    await vi.advanceTimersByTimeAsync(0);
  }
}

const puerta = (): string => document.getElementById("gate")?.textContent ?? "";
const ventana = (): Element | null => document.querySelector(".ent-velo.in-ventana");
const puertaVisible = (): boolean => document.getElementById("gate")?.style.display !== "none";

async function abrir(): Promise<{ ui: typeof import("./wallet-ui"); t: (k: string) => string }> {
  localStorage.setItem("tinkazo.session.kind.testnet", "google");
  const ui = await import("./wallet-ui");
  const { t } = await import("../i18n");
  ui.initWalletUI();
  return { ui, t };
}

describe("la pantalla se comporta como siempre y la paciencia corre por detrás", () => {
  it("el fusible de la cabecera es el de siempre: 12 segundos", () => {
    expect(FUSIBLE_DE_RETOMA_MS).toBe(12_000);
  });

  it("a los 7 segundos retoma y a los 9 ya no: ofrece Entrar, y a los 21 la cuenta se abre sola", async () => {
    const { ui, t } = await abrir();
    await asentar(7_000);
    expect(ui.estadoDeLaCuenta().estado).toBe("retomando");
    expect(puerta()).toContain(t("gateRetomando"));
    await asentar(2_000);
    expect(ui.estadoDeLaCuenta().estado, "pasada la primera mirada la cabecera ofrece Entrar").toBe("fuera");
    // La puerta escondida deja su último texto: lo que cuenta es que no se ve.
    expect(puertaVisible()).toBe(false);
    expect(ui.currentSession()).toBeNull();
    await asentar(12_000);
    expect(ui.currentSession()?.address, "la retoma paciente abrió la cuenta sin que nadie toque nada").toBe(DIR);
    expect(ui.estadoDeLaCuenta().estado).toBe("dentro");
    expect(puertaVisible()).toBe(false);
  });

  it("si la billetera nunca avisa, el fusible suelta la cabecera a los 12 segundos, como siempre", async () => {
    h.avisa = false;
    h.tarda = 10 * FUSIBLE_DE_RETOMA_MS;
    const { ui } = await abrir();
    await asentar(FUSIBLE_DE_RETOMA_MS - 500);
    expect(ui.estadoDeLaCuenta().estado).toBe("retomando");
    await asentar(1_000);
    expect(ui.estadoDeLaCuenta().estado).toBe("fuera");
  });

  it("una sesión que vuelve a tiempo se abre sin pasar por Entrar", async () => {
    h.tarda = 2_000;
    const { ui } = await abrir();
    await asentar(2_500);
    expect(ui.currentSession()?.address).toBe(DIR);
    expect(h.conexiones).toBe(0);
  });
});

describe("la retoma tardía contra una entrada nueva", () => {
  it("si la persona ya entró de nuevo cuando la retoma llega, gana la sesión que ya está y no se abre nada dos veces", async () => {
    const { ui } = await abrir();
    await asentar(9_000);
    expect(ui.estadoDeLaCuenta().estado).toBe("fuera");
    const entro = ui.entrar({ soloGoogle: true });
    await asentar(10);
    await entro;
    expect(ui.currentSession()?.address).toBe(OTRA);
    expect(h.activaciones).toBe(1);
    await asentar(15_000);
    expect(ui.currentSession()?.address, "la retoma tardía no pisa la sesión nueva").toBe(OTRA);
    expect(h.activaciones, "y no activa la billetera otra vez").toBe(1);
  });

  it("si la ventana de Google sigue abierta cuando la retoma llega, la retoma se descarta y la entrada termina sola", async () => {
    h.conectaTarda = 30_000;
    const { ui } = await abrir();
    await asentar(9_000);
    void ui.entrar({ soloGoogle: true });
    await asentar(1_100);
    expect(h.conexiones).toBe(1);
    await asentar(12_000);
    expect(ui.estadoDeLaCuenta().estado, "la retoma llegó pero la entrada sigue en curso").toBe("conectando");
    expect(ui.currentSession()).toBeNull();
    expect(h.activaciones).toBe(0);
    await asentar(30_000);
    expect(ui.currentSession()?.address).toBe(OTRA);
    expect(h.activaciones).toBe(1);
  });

  it("la retoma tardía que abre la cuenta no deja la ventana de entrar abierta encima", async () => {
    const { ui } = await abrir();
    await asentar(2_000);
    ui.pedirEntrar();
    await asentar(7_000);
    expect(ventana()).not.toBeNull();
    await asentar(12_000);
    expect(ui.currentSession()?.address).toBe(DIR);
    expect(ventana()).toBeNull();
    expect(puertaVisible()).toBe(false);
  });
});

describe("Entrar espera la primera mirada de la retoma, como siempre", () => {
  it("con la retoma en camino, Entrar no abre su ventana y espera la primera mirada de 8 segundos", async () => {
    const { ui } = await abrir();
    await asentar(2_000);
    expect(ui.estadoDeLaCuenta().estado).toBe("retomando");
    void ui.entrar();
    await asentar(1_200);
    expect(h.conexiones, "pasado el segundo todavía no hay nada: la sesión guardada puede estar por volver").toBe(0);
    await asentar(4_000);
    expect(h.conexiones, "a los 7 segundos de la retoma tampoco").toBe(0);
    expect(ventana()).toBeNull();
    await asentar(1_500);
    expect(ventana(), "vencida la primera mirada, se abre la ventana de entrar").not.toBeNull();
  });

  it("si la sesión guardada vuelve dentro de esa espera, Entrar la abre sola y no pasa por Google", async () => {
    h.tarda = 5_000;
    const { ui } = await abrir();
    await asentar(2_000);
    void ui.entrar();
    await asentar(4_000);
    expect(ui.currentSession()?.address, "la sesión guardada abrió la cuenta").toBe(DIR);
    expect(h.conexiones, "sin una ventana de Google nueva").toBe(0);
    await asentar(15_000);
    expect(ui.currentSession()?.address).toBe(DIR);
    expect(h.activaciones).toBe(1);
  });

  it("el pedido de entrar espera lo mismo, y cuando la retoma se suelta se abre la ventana, con el foco", async () => {
    const { ui, t } = await abrir();
    await asentar(2_000);
    ui.pedirEntrar();
    await asentar(1_200);
    expect(puerta(), "mientras la retoma sigue, la puerta lo dice").toContain(t("gateRetomando"));
    await asentar(6_000);
    expect(ventana()?.contains(document.activeElement), "el foco queda en la ventana").toBe(true);
  });

  it("si el pedido de entrar espera y la sesión guardada vuelve, no ofrece Entrar", async () => {
    h.tarda = 5_000;
    const { ui } = await abrir();
    await asentar(2_000);
    ui.pedirEntrar();
    await asentar(4_000);
    expect(ui.currentSession()?.address).toBe(DIR);
    expect(puertaVisible()).toBe(false);
  });

  it("Entrar y el pedido de entrar esperan la promesa de la retoma, que se suelta a la primera mirada, sin un tope propio", () => {
    const ui = readFileSync("src/ui/wallet-ui.ts", "utf8").replace(/\r\n/g, "\n");
    expect(ui).not.toMatch(/ESPERA_DE_ENTRAR_MS/);
    expect(ui.match(/await retomaTerminada/g) ?? []).toHaveLength(1);
    // La de Entrar, y con el ingreso propio (#557) las dos de su ventana, cada una detrás del literal de su bandera: apagada, el armado
    // las borra. El pedido de entrar espera la misma, y también el que necesita una cuenta con dirección (la sala de equipos).
    const delIngreso = /ingresoPropioAca\(\)[^\n]*\) \{\n\s*\/\/ Quien tiene su sesión guardada no ve la ventana de entrar mientras se retoma\.\n\s*await esperarLaRetoma\(\)/g;
    expect(ui.match(delIngreso) ?? []).toHaveLength(2);
    expect(ui.match(/await esperarLaRetoma\(\)/g) ?? []).toHaveLength(4);
    expect(ui).toMatch(/if \(pedido\.conDireccion && !session\) \{\n\s*await esperarLaRetoma\(\)/);
    expect(ui).toMatch(/export function pedirEntrar\(sigue\?: Pedido\): void \{\n\s*void esperarLaRetoma\(\)\.then/);
  });
});
