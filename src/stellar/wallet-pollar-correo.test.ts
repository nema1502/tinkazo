// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";

/**
 * El correo de la cuenta guardada (#725), con el kit instalado de verdad y su servicio de mentira. El kit lo pide una sola vez, al retomar la
 * sesión, y no lo pide si antes tuvo que renovarla. Sin él no se puede saber si los dólares son de quien compra, así que tiene que haber una
 * forma de pedirlo otra vez sin cerrar la sesión ni recargar la página.
 */
vi.mock("./config", async (orig) => ({ ...(await orig<typeof import("./config")>()), network: { ...(await orig<typeof import("./config")>()).network, name: "mainnet" } }));

const CUENTA = "GAAZI4TCR3TY5OJHCTJC2A4QSY6CJWJH5IAJTGKIN2ER7LBNVKOCCWN7";
/** Lo que contesta el servicio al pedir el correo, y cuántas veces se pidió cada cosa. */
let retomar: () => Response;
let pedidos: string[];
let pollarWallet: typeof import("./wallet-pollar").pollarWallet;
const json = (cuerpo: unknown, status = 200): Response => new Response(JSON.stringify(cuerpo), { status, headers: { "content-type": "application/json" } });
const ahora = (): number => Math.floor(Date.now() / 1000);
const veces = (cual: string): number => pedidos.filter((p) => p === cual).length;
/** Lo que falta contestar ya contestó. */
const espera = (): Promise<void> => new Promise((r) => setTimeout(r, 30));

async function guardada(vence: number): Promise<void> {
  const { PollarClient } = await import("@pollar/core");
  const kit = new PollarClient({ apiKey: "pub_de_prueba", stellarNetwork: "mainnet" });
  await kit.ready();
  const fila = `pollar:${kit.apiKeyHash}:session`;
  kit.destroy();
  localStorage.setItem(
    fila,
    JSON.stringify({ clientSessionId: "de-ana", userId: null, status: "AUTHENTICATED", token: { accessToken: "a", refreshToken: "r", expiresAt: vence }, user: { ready: true }, wallet: { type: "internal", address: CUENTA } }),
  );
  localStorage.setItem("tinkazo.pollar.intent.mainnet", "email");
}

beforeEach(async () => {
  vi.resetModules();
  for (const n of ["log", "info", "warn", "error", "debug"] as const) vi.spyOn(console, n).mockImplementation(() => undefined);
  localStorage.clear();
  sessionStorage.clear();
  vi.stubEnv("VITE_POLLAR_PUBLISHABLE_KEY_MAINNET", "pub_de_prueba");
  pedidos = [];
  retomar = () => json({ success: true, content: { mail: "ana@example.org", first_name: "Ana", last_name: "", avatar: "", providers: {} } });
  vi.stubGlobal("fetch", async (u: string | URL | Request) => {
    const cual = new URL(u instanceof Request ? u.url : u).pathname.split("/auth/")[1] ?? "otro";
    pedidos.push(cual);
    if (cual === "refresh") return json({ success: true, content: { token: { accessToken: "b", refreshToken: "r2", expiresAt: ahora() + 3_600 } } });
    return cual === "session/resume" ? retomar() : json({}, 404);
  });
  ({ pollarWallet } = await import("./wallet-pollar"));
});

afterEach(() => {
  pollarWallet.soltarElCliente();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("con la sesión vencida el kit la renueva y no pide el correo nunca: pedirlo otra vez lo trae, con la misma sesión", async () => {
  await guardada(ahora() - 60);
  expect(await pollarWallet.restore()).toBe(CUENTA);
  await espera();
  // Así es el kit: ni esperar ni volver a retomar lo traen.
  expect(await pollarWallet.restore()).toBe(CUENTA);
  await espera();
  expect(pollarWallet.profile()).toBeNull();
  expect([veces("refresh"), veces("session/resume")]).toEqual([1, 0]);

  expect(await pollarWallet.pedirElCorreoOtraVez()).toBe(CUENTA);
  await vi.waitFor(() => expect(pollarWallet.profile()?.mail).toBe("ana@example.org"));
  expect([veces("refresh"), veces("session/resume")]).toEqual([1, 1]);
  expect(localStorage.getItem("tinkazo.pollar.intent.mainnet")).toBe("email");
});

it("si el pedido del correo falló, cada vez se pide de verdad, hasta que llega", async () => {
  const bien = retomar;
  retomar = () => json({ success: false }, 503);
  await guardada(ahora() + 3_600);
  expect(await pollarWallet.restore()).toBe(CUENTA);
  await espera();
  expect(pollarWallet.profile()).toBeNull();
  const antes = veces("session/resume");
  await pollarWallet.pedirElCorreoOtraVez();
  await espera();
  expect(veces("session/resume")).toBeGreaterThan(antes);
  retomar = bien;
  await pollarWallet.pedirElCorreoOtraVez();
  await vi.waitFor(() => expect(pollarWallet.profile()?.mail).toBe("ana@example.org"));
});

it("con el correo puesto, o todavía en camino, no arma nada de nuevo", async () => {
  await guardada(ahora() + 3_600);
  expect(await pollarWallet.restore()).toBe(CUENTA);
  expect(await pollarWallet.pedirElCorreoOtraVez()).toBe(CUENTA);
  await vi.waitFor(() => expect(pollarWallet.profile()?.mail).toBe("ana@example.org"));
  expect(await pollarWallet.pedirElCorreoOtraVez()).toBe(CUENTA);
  await espera();
  expect(veces("session/resume")).toBe(1);
});
