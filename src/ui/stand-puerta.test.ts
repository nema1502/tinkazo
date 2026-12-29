// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

/**
 * Cuando la página termina el stand sola, la puerta de la cuenta queda cerrada antes del primer toque (#780).
 *
 * La cuenta se arma antes que el stand (`main.ts`), y con la pestaña todavía en el stand la puerta queda abierta: ahí no hace falta
 * cuenta. La cierra el idioma, que se pone al final de esa misma carga (`arrancarIdioma`) y repinta la cuenta. Si ese orden cambia, la
 * tecla diría Entrar para sellar y sellaría sin cuenta. Acá la puerta (`wallet-ui.ts`), la lista, el stand y el idioma son los de verdad.
 */
vi.mock("../stellar/config", async (orig) => {
  const o = await orig<typeof import("../stellar/config")>();
  return { ...o, anchoringAvailable: true, network: { ...o.network, name: "testnet", contractId: "CREAL" } };
});
vi.mock("../stellar/pollar-config", async (orig) => ({ ...(await orig<typeof import("../stellar/pollar-config")>()), hasPollarKey: () => false }));
vi.mock("../stellar/wallet-lite", () => ({
  freighterAllowed: async () => false,
  freighterInstalled: async () => false,
  guestStored: () => false,
  guestAvailable: () => false,
  setActiveWallet: () => undefined,
  activeWallet: () => null,
}));
vi.mock("../stellar/wallet-pollar", () => ({ pollarConfigured: () => false, precargarSdk: () => undefined }));
vi.mock("./freeze", () => ({ GUARDA_DESPUES_DE_SOLTAR_MS: 700, refreshFreezeLabel: vi.fn(), rotarJuego: vi.fn(), unfreeze: vi.fn() }));
vi.mock("./draw", () => ({ newDraw: vi.fn() }));
vi.mock("./siguiente", () => ({ actualizarPaso: vi.fn() }));

const ORIGEN = "https://tinkazo.example";
const html = readFileSync(join(process.cwd(), "index.html"), "utf8");
const main = readFileSync(join(process.cwd(), "src/main.ts"), "utf8");
const tecla = (): HTMLElement => document.getElementById("btn-freeze") as HTMLElement;
const puerta = (): { cerrada: boolean; entra: boolean } => ({
  cerrada: document.getElementById("gate")?.parentElement?.classList.contains("locked") === true,
  entra: tecla().getAttribute("aria-disabled") === "true",
});

beforeEach(() => {
  vi.resetModules();
  localStorage.clear();
  sessionStorage.clear();
  // Lo que la página prepara con el "load" (las billeteras) no es de esta prueba.
  Object.defineProperty(document, "readyState", { value: "loading", configurable: true });
  document.body.innerHTML = new DOMParser().parseFromString(html, "text/html").body.innerHTML;
  vi.stubGlobal("scrollTo", () => undefined);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
  document.body.removeAttribute("data-stand");
});

/** Una carga de la herramienta sin cuenta y con la pestaña en el stand, en el orden de `main.ts`: la lista, la cuenta, el stand y el idioma. */
async function cargar(hash: string, desde: string): Promise<typeof import("../ensayo-modo")> {
  vi.stubGlobal("location", { search: "", pathname: "/", hash, origin: ORIGEN, host: "tinkazo.example", hostname: "tinkazo.example", href: `${ORIGEN}/${hash}`, reload: vi.fn() });
  vi.spyOn(performance, "getEntriesByType").mockReturnValue([{ type: "navigate" } as unknown as PerformanceEntry]);
  vi.spyOn(document, "referrer", "get").mockReturnValue(desde);
  const [modo, lista, cuenta, stand, idioma] = await Promise.all([import("../ensayo-modo"), import("./participants"), import("./wallet-ui"), import("./stand"), import("../idiomas/portada")]);
  modo.marcarStand(true);
  lista.bindParticipants();
  cuenta.initWalletUI();
  stand.initStand();
  idioma.arrancarIdioma();
  return modo;
}

it("la página arma la cuenta, el stand y el idioma en ese orden, sin esperar nada en el medio", () => {
  const lugares = ["\ninitWalletUI();", "\ninitStand(", "\narrancarIdioma();"].map((x) => main.indexOf(x));
  expect(lugares[0]).toBeGreaterThan(0);
  expect([...lugares].sort((a, b) => a - b)).toEqual(lugares);
  expect(main.slice(lugares[0], lugares[2])).not.toMatch(/^await /m);
});

it.each([
  ["con un botón de una guía", "#sortear", `${ORIGEN}/blog/carrera-con-nombres`],
  ["por la portada", "", ""],
])("al llegar %s, el stand termina y sin cuenta la tecla abre la entrada", async (_, hash, desde) => {
  const modo = await cargar(hash, desde);
  expect(modo.enStand()).toBe(false);
  expect(puerta()).toEqual({ cerrada: true, entra: true });
  // Con el cuadro vacío vuelve también el botón de ver un ejemplo, que en el stand no está.
  expect(document.getElementById("btn-ensayo")?.style.display).toBe("");
});

it("si el stand sigue, la puerta queda abierta: ahí no hace falta cuenta", async () => {
  const modo = await cargar("#sortear", `${ORIGEN}/juegos.html`);
  expect(modo.enStand()).toBe(true);
  expect(puerta()).toEqual({ cerrada: false, entra: false });
});
