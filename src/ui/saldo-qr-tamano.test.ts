// @vitest-environment jsdom
import { Keypair } from "@stellar/stellar-sdk";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const pintado = vi.hoisted((): number[] => []);
vi.mock("./qr", async (de) => ({ ...(await de<typeof import("./qr")>()), pintarQr: async (_: HTMLElement, __: string, ancho: number) => pintado.push(ancho) > 0 }));
const { setLang } = await import("../i18n");
const { usdcDeLaRed } = await import("../stellar/usdc-cuenta");
const { abrirSaldo } = await import("./saldo");

/** Con la cara nueva el código de Tus dólares va arriba, al lado del título (#773): mide lo que deja ver la dirección, y se lee. */
const YO = Keypair.random().publicKey();
const USDC = usdcDeLaRed("mainnet");

/** La página mide `alto`, y el cuerpo de la ventana, `ancho`. */
function medidas(alto: number, ancho = 470): void {
  vi.stubGlobal("innerWidth", 1366);
  vi.stubGlobal("innerHeight", alto);
  vi.spyOn(Element.prototype, "clientWidth", "get").mockImplementation(function (this: Element) { return this.matches(".dlg-cuerpo") ? ancho : 0; });
}

async function anchoPintado(): Promise<number> {
  const linea = { cuenta: YO, existe: true, estado: "ok", xlm: "10.0000000", xlmComprometido: "0.0000000", subentradas: 1, patrocinando: 0, patrocinadas: 0, saldos: [{ code: "USDC", issuer: USDC.issuer, saldo: "12.5000000", limite: "922337203685.4775807", autorizada: true, patrocinador: null }] };
  abrirSaldo({ address: YO }, {
    red: "mainnet", practica: false, billetera: async () => ({ tipo: "google" }), mirar: async () => linea, proteccion: async () => "lista", pendiente: async () => false,
    catalogo: async () => "patrocinada", pagos: async () => ({ ok: true, valor: [] }), activar: async () => "activada", pausa: async () => undefined, monedas: null,
  } as unknown as NonNullable<Parameters<typeof abrirSaldo>[1]>);
  await vi.waitFor(() => expect(document.querySelector<HTMLButtonElement>(".dlg-main")?.disabled).toBe(false));
  document.querySelector<HTMLButtonElement>(".dlg-main")?.click();
  await vi.waitFor(() => expect(pintado.length).toBeGreaterThan(0));
  return pintado.at(-1) as number;
}

beforeEach(() => {
  pintado.length = 0;
  document.body.innerHTML = "";
  setLang("es");
  vi.stubEnv("VITE_RAMPA", "recibir");
});
afterEach(() => {
  delete document.body.dataset.ventanas;
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it.each([
  ["una laptop", 768, 470, 184],
  ["una pantalla grande, sin sacarle el lugar al título", 1080, 470, 208],
  ["una ventana baja", 600, 470, 144],
  ["el zoom al 200 %, donde no baja de lo que lee una cámara", 384, 540, 135],
  ["un celular", 844, 390, 135],
])("en %s", async (_, alto, ancho, lado) => {
  document.body.dataset.ventanas = "dia";
  medidas(alto, ancho);
  expect(await anchoPintado()).toBe(lado);
});

it("sin la cara nueva mide lo de siempre", async () => {
  medidas(768);
  expect(await anchoPintado()).toBe(307);
});
