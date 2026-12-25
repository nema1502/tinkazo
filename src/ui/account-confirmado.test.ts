// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";

/** El lugar de verificar la cuenta (#849) en el panel de quien entró por el proveedor: no se mueve ni pierde el foco cuando el panel se repinta. */

const h = vi.hoisted(() => ({ lugar: vi.fn() }));
vi.mock("./history", () => ({ historyOf: () => [], renderHistory: () => undefined }));
vi.mock("../confirmado/lugar", () => ({ lugarDeConfirmado: h.lugar }));
const DIRECCION = "GAAA";
const orden = (): string[] => [...document.querySelectorAll(".acct-body > *")].map((x) => x.className).filter((c) => /cf-caja|ll-panel-lugar/u.test(c));

beforeEach(async () => {
  vi.resetModules();
  vi.stubEnv("VITE_LLAVE", "1");
  vi.stubEnv("VITE_IDENTIDAD", "1");
  localStorage.clear();
  document.body.innerHTML = "";
  h.lugar.mockReset();
  // La llave llega un rato después que lo demás, y se pone arriba de todo, como la de verdad.
  vi.doMock("./llave-sello", () => ({ llaveEnElPanel: (cuerpo: HTMLElement) => {
    const lugar = document.createElement("div");
    lugar.className = "ll-panel-lugar";
    cuerpo.querySelector(".acct-sec")?.after(lugar);
  } }));
  const [{ claveDeLasCuentas }, { marcaPara }, { network }] = await Promise.all([import("../llave/sin-resolver"), import("../llave/dueno"), import("../stellar/config")]);
  localStorage.setItem(claveDeLasCuentas(network.name), JSON.stringify([{ cuenta: "CADH6HCP45N4TT2KTW2WXAXAJU63BAK5OHWX6SXUDALWAZTKUQXG23IW", dueno: marcaPara(DIRECCION) }]));
});
afterEach(async () => {
  (await import("./account")).closeAccount(false);
  vi.doUnmock("./llave-sello");
  vi.unstubAllEnvs();
});

async function abrir(): Promise<typeof import("./account")> {
  const m = await import("./account");
  m.openAccount({ address: DIRECCION, label: "Google", name: "Ana", balance: 0, onDisconnect: () => undefined, onFund: () => undefined });
  return m;
}
const caja = (): HTMLElement => {
  const x = document.createElement("div");
  x.className = "cf-caja";
  x.innerHTML = "<button>Vamos</button>";
  return x;
};

it("queda debajo de la llave antes y después de repintar, con el foco donde estaba", async () => {
  const suya = caja();
  h.lugar.mockReturnValue(suya);
  const m = await abrir();
  await vi.waitFor(() => expect(orden()).toEqual(["ll-panel-lugar", "cf-caja"]));
  suya.querySelector("button")?.focus();
  const cuerpo = document.querySelector(".acct-body");
  m.actualizarSaldo(DIRECCION, 5);
  expect(document.querySelector(".acct-body")).not.toBe(cuerpo);
  expect(orden()).toEqual(["ll-panel-lugar", "cf-caja"]);
  expect(document.activeElement).toBe(suya.querySelector("button"));
  expect(h.lugar).toHaveBeenCalledTimes(1);
});

it("si se abrió en pleno sorteo no hay lugar, y aparece en la pintada siguiente", async () => {
  h.lugar.mockReturnValueOnce(null).mockReturnValue(caja());
  const m = await abrir();
  await vi.waitFor(() => expect(orden()).toContain("ll-panel-lugar"));
  m.actualizarSaldo(DIRECCION, 5);
  expect(orden()).toEqual(["ll-panel-lugar", "cf-caja"]);
});
