import { Keypair } from "@stellar/stellar-sdk/base";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CondicionesDeLaPrecarga, VentanaDeLaPrecarga } from "./carga";

/**
 * La puerta del módulo: con la bandera apagada no baja nada; prendida, baja el módulo de SU red una vez, y la precarga espera
 * a la página quieta, solo en el anfitrión donde se ofrece la llave y solo cuando va a hacer falta. Y el contexto del armado
 * falla cerrado.
 */

/** Quien entró con Google, con la llave como camino de sello y en un aparato que puede: lo que pide la precarga. */
const CONDICIONES: CondicionesDeLaPrecarga = { ingreso: "google", camino: "llave", aparato: { enApp: false, puedeSellar: true, tipo: "celular" } };

/** La página en el anfitrión de la red principal, con WebAuthn. */
const PRINCIPAL: VentanaDeLaPrecarga = { location: { hostname: "tinkazo.app", origin: "https://tinkazo.app" }, PublicKeyCredential: {} };

// Lo que pueda traer el .env.local de quien corre las pruebas no cuenta: cada prueba pone lo suyo.
beforeEach(() => {
  vi.stubEnv("VITE_LLAVE", "");
  vi.stubEnv("VITE_LLAVE_DESPLEGADOR", "");
  vi.stubEnv("VITE_LLAVE_RP_ID", "");
  vi.stubEnv("VITE_PATROCINIO_URL", "");
  vi.stubEnv("VITE_PATROCINIO_URL_TESTNET", "");
  vi.stubEnv("VITE_PATROCINIO_URL_MAINNET", "");
  vi.stubEnv("VITE_GOOGLE_CLIENT_ID", "");
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
  vi.resetModules();
});

describe("cargarLlave", () => {
  it("apagada rechaza sin bajar nada, y la precarga no agenda nada", async () => {
    const carga = await import("./carga");
    await expect(carga.cargarLlave()).rejects.toThrow(/llave-apagada/);
    expect(carga.llaveCargada()).toBeNull();
    vi.useFakeTimers();
    carga.precargarLlave(CONDICIONES, { location: { hostname: "tinkazo.app", origin: "https://tinkazo.app" }, PublicKeyCredential: {} });
    expect(vi.getTimerCount()).toBe(0);
  });

  it("con prueba baja el módulo de la red de prueba, una sola vez, y lo deja a mano para el toque", async () => {
    vi.stubEnv("VITE_LLAVE", "prueba");
    const carga = await import("./carga");
    const [a, b] = await Promise.all([carga.cargarLlave(), carga.cargarLlave()]);
    expect(a).toBe(b);
    expect(carga.llaveCargada()).toBe(a);
    expect(a.FILA.nombre).toBe("testnet");
    expect(typeof a.alTocarSellar).toBe("function");
    expect(typeof a.prepararAparato).toBe("function");
  });

  it("con 1 baja el de la red principal, y ya cargado la precarga no agenda nada", async () => {
    vi.stubEnv("VITE_LLAVE", "1");
    const carga = await import("./carga");
    expect((await carga.cargarLlave()).FILA.nombre).toBe("mainnet");
    vi.useFakeTimers();
    carga.precargarLlave(CONDICIONES, PRINCIPAL);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("la precarga: solo en su anfitrión y con WebAuthn, con la página quieta, y una sola vez", async () => {
    vi.stubEnv("VITE_LLAVE", "1");
    const carga = await import("./carga");
    vi.useFakeTimers();
    carga.precargarLlave(CONDICIONES, { location: { hostname: "tinkazo.vercel.app", origin: "https://tinkazo.vercel.app" }, PublicKeyCredential: {} });
    carga.precargarLlave(CONDICIONES, { location: { hostname: "tinkazo.app", origin: "https://tinkazo.app" } });
    expect(vi.getTimerCount()).toBe(0);
    carga.precargarLlave(CONDICIONES, PRINCIPAL);
    expect(vi.getTimerCount()).toBe(1);
    expect(carga.llaveCargada()).toBeNull();
    carga.precargarLlave(CONDICIONES, PRINCIPAL);
    expect(vi.getTimerCount()).toBe(1);
  });

  it("la precarga baja el módulo solo si va a hacer falta: sesión de Google, el camino de la llave, un aparato que puede y sin ahorro de datos", async () => {
    vi.stubEnv("VITE_LLAVE", "1");
    vi.useFakeTimers();
    const casos: Array<[string, CondicionesDeLaPrecarga | null | undefined, VentanaDeLaPrecarga]> = [
      ["al abrir, sin nada sabido", undefined, PRINCIPAL],
      ["sin condiciones", null, PRINCIPAL],
      ["entró con el correo", { ...CONDICIONES, ingreso: "correo" }, PRINCIPAL],
      ["entró con Varial", { ...CONDICIONES, ingreso: "varial" }, PRINCIPAL],
      ["sin sesión", { ...CONDICIONES, ingreso: null }, PRINCIPAL],
      ["sella con el proveedor", { ...CONDICIONES, camino: "proveedor" }, PRINCIPAL],
      ["tiene que salir de la app", { ...CONDICIONES, camino: "salir-de-la-app", aparato: { ...CONDICIONES.aparato, enApp: true, puedeSellar: false } }, PRINCIPAL],
      ["un aparato que no puede", { ...CONDICIONES, aparato: { ...CONDICIONES.aparato, puedeSellar: false } }, PRINCIPAL],
      ["el navegador de una app", { ...CONDICIONES, aparato: { ...CONDICIONES.aparato, enApp: true } }, PRINCIPAL],
      ["con el ahorro de datos prendido", CONDICIONES, { ...PRINCIPAL, navigator: { connection: { saveData: true } } }],
    ];
    for (const [nombre, condiciones, ventana] of casos) {
      vi.resetModules();
      const carga = await import("./carga");
      carga.precargarLlave(condiciones, ventana);
      expect(vi.getTimerCount(), nombre).toBe(0);
    }
    // Con todo en orden, también pidiendo preparar el aparato, se agenda; y al vencer la espera baja el módulo.
    for (const camino of ["llave", "pedir-aparato"] as const) {
      vi.resetModules();
      const carga = await import("./carga");
      carga.precargarLlave({ ...CONDICIONES, camino }, { ...PRINCIPAL, navigator: { connection: { saveData: false } } });
      expect(vi.getTimerCount(), camino).toBe(1);
      expect(carga.llaveCargada()).toBeNull();
      vi.runAllTimers();
      await vi.waitFor(() => expect(carga.llaveCargada()?.FILA.nombre).toBe("mainnet"), { timeout: 30_000 });
    }
  });
});

describe("con el camino de preparar el aparato", () => {
  it("baja el módulo enseguida, sin la espera fija ni la página quieta: quien entra con Google toca Sellar apenas vuelve", async () => {
    vi.stubEnv("VITE_LLAVE", "1");
    const carga = await import("./carga");
    vi.useFakeTimers();
    let bajadas = 0;
    carga.precargarLlave({ ...CONDICIONES, camino: "pedir-aparato" }, PRINCIPAL, () => ((bajadas += 1), Promise.resolve()));
    await vi.advanceTimersByTimeAsync(1);
    expect(bajadas).toBe(1);
  });

  it("con la cuenta de este aparato sigue esperando a la página quieta", async () => {
    vi.stubEnv("VITE_LLAVE", "1");
    const carga = await import("./carga");
    vi.useFakeTimers();
    let bajadas = 0;
    carga.precargarLlave(CONDICIONES, PRINCIPAL, () => ((bajadas += 1), Promise.resolve()));
    await vi.advanceTimersByTimeAsync(1);
    expect(bajadas).toBe(0);
  });
});

describe("cuando la precarga falla", () => {
  it("si la bajada falla, una llamada siguiente vuelve a intentarla, hasta 2 veces por página", async () => {
    vi.stubEnv("VITE_LLAVE", "1");
    const carga = await import("./carga");
    expect(carga.REINTENTOS_DE_LA_PRECARGA).toBe(2);
    vi.useFakeTimers();
    let intentos = 0;
    const sinRed = (): Promise<unknown> => ((intentos += 1), Promise.reject(new Error("sin red")));
    // La primera y los dos reintentos: cada llamada después de una falla vuelve a agendar.
    for (let vuelta = 1; vuelta <= 1 + carga.REINTENTOS_DE_LA_PRECARGA; vuelta++) {
      carga.precargarLlave(CONDICIONES, PRINCIPAL, sinRed);
      expect(vi.getTimerCount(), `vuelta ${vuelta}`).toBe(1);
      // Mientras está agendada, otra llamada no agenda otra.
      carga.precargarLlave(CONDICIONES, PRINCIPAL, sinRed);
      expect(vi.getTimerCount(), `vuelta ${vuelta}`).toBe(1);
      await vi.runAllTimersAsync();
      expect(intentos, `vuelta ${vuelta}`).toBe(vuelta);
    }
    // Pasados los dos reintentos, no se agenda más en esta página.
    carga.precargarLlave(CONDICIONES, PRINCIPAL, sinRed);
    expect(vi.getTimerCount()).toBe(0);
    expect(intentos).toBe(3);
  });

  it("una bajada que sale bien después de una falla no se vuelve a agendar", async () => {
    vi.stubEnv("VITE_LLAVE", "1");
    const carga = await import("./carga");
    vi.useFakeTimers();
    let intentos = 0;
    carga.precargarLlave(CONDICIONES, PRINCIPAL, () => ((intentos += 1), Promise.reject(new Error("sin red"))));
    await vi.runAllTimersAsync();
    carga.precargarLlave(CONDICIONES, PRINCIPAL, () => ((intentos += 1), Promise.resolve()));
    expect(vi.getTimerCount()).toBe(1);
    await vi.runAllTimersAsync();
    expect(intentos).toBe(2);
    carga.precargarLlave(CONDICIONES, PRINCIPAL, () => ((intentos += 1), Promise.resolve()));
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("el contexto del armado", () => {
  const G = Keypair.fromRawEd25519Seed(new Uint8Array(32).fill(5)).publicKey();

  it("con la red de prueba, en localhost, con desplegador y portero: todo resuelto", async () => {
    vi.stubEnv("VITE_LLAVE", "prueba");
    vi.stubEnv("VITE_LLAVE_DESPLEGADOR", G);
    vi.stubEnv("VITE_PATROCINIO_URL_TESTNET", "http://127.0.0.1:8787");
    const { contextoDelArmado } = await import("./modulo-de-prueba");
    const c = contextoDelArmado({ host: "localhost", origen: "http://localhost:4173" });
    expect(c?.fila.nombre).toBe("testnet");
    expect(c?.rp).toEqual({ rpId: "localhost", origenes: ["http://localhost:4173"], red: "testnet" });
    expect(c?.desplegador).toBe(G);
    expect(c?.rpcUrls[0]).toBe(c?.fila.rpc);
    // Sin el cliente de Google del sitio el contexto sale igual (sellar no lo pide), con el cliente en null: P0a no se arma.
    expect(c?.clienteDeGoogle).toBeNull();
    // Fuera de localhost, nada.
    expect(contextoDelArmado({ host: "127.0.0.1", origen: "http://127.0.0.1:4173" })).toBeNull();
  });

  it("el cliente de Google del armado, sin espacios, o null si está vacío", async () => {
    vi.stubEnv("VITE_LLAVE", "prueba");
    vi.stubEnv("VITE_LLAVE_DESPLEGADOR", G);
    vi.stubEnv("VITE_PATROCINIO_URL_TESTNET", "http://127.0.0.1:8787");
    vi.stubEnv("VITE_GOOGLE_CLIENT_ID", "  cliente.apps.example.org  ");
    const { contextoDelArmado } = await import("./modulo-de-prueba");
    const local = { host: "localhost", origen: "http://localhost:4173" };
    expect(contextoDelArmado(local)?.clienteDeGoogle).toBe("cliente.apps.example.org");
    vi.stubEnv("VITE_GOOGLE_CLIENT_ID", "   ");
    expect(contextoDelArmado(local)?.clienteDeGoogle).toBeNull();
  });

  it("falla cerrado: apagada, con la bandera de la otra red, sin desplegador o sin portero", async () => {
    const deLaPrueba = await import("./modulo-de-prueba");
    const principal = await import("./modulo-principal");
    const local = { host: "localhost", origen: "http://localhost:4173" };
    expect(deLaPrueba.contextoDelArmado(local)).toBeNull();
    vi.stubEnv("VITE_LLAVE", "prueba");
    vi.stubEnv("VITE_PATROCINIO_URL_TESTNET", "http://127.0.0.1:8787");
    expect(deLaPrueba.contextoDelArmado(local)).toBeNull();
    vi.stubEnv("VITE_LLAVE_DESPLEGADOR", G);
    expect(deLaPrueba.contextoDelArmado(local)).not.toBeNull();
    // El módulo de la red principal con la bandera de la de prueba no arma nada.
    expect(principal.contextoDelArmado(local)).toBeNull();
    vi.stubEnv("VITE_PATROCINIO_URL_TESTNET", "");
    expect(deLaPrueba.contextoDelArmado(local)).toBeNull();
    // La red principal, en su anfitrión y con portero, con una variable del desplegador que no es la escrita en su fila: nada.
    vi.stubEnv("VITE_LLAVE", "1");
    vi.stubEnv("VITE_PATROCINIO_URL_MAINNET", "https://pm.tinkazo.app");
    const enSuAnfitrion = { host: "tinkazo.app", origen: "https://tinkazo.app" };
    expect(principal.contextoDelArmado(enSuAnfitrion)).toBeNull();
    // Sin portero de la red principal, tampoco.
    vi.stubEnv("VITE_LLAVE_DESPLEGADOR", "");
    vi.stubEnv("VITE_PATROCINIO_URL_MAINNET", "");
    expect(principal.contextoDelArmado(enSuAnfitrion)).toBeNull();
  });

  it("en la red principal, con portero y en su anfitrión, el desplegador es el escrito en su fila", async () => {
    const DESPLEGADOR_PRINCIPAL = "GAQYOFGLTRFHXKQ3RNJMC64XFULFB4ZYD2C3LBF7WZCG4FWKMSK5XQ66";
    vi.stubEnv("VITE_LLAVE", "1");
    vi.stubEnv("VITE_PATROCINIO_URL_MAINNET", "https://pm.tinkazo.app");
    const principal = await import("./modulo-principal");
    const enSuAnfitrion = { host: "tinkazo.app", origen: "https://tinkazo.app" };
    for (const variable of ["", DESPLEGADOR_PRINCIPAL]) {
      vi.stubEnv("VITE_LLAVE_DESPLEGADOR", variable);
      const c = principal.contextoDelArmado(enSuAnfitrion);
      expect(c?.fila.nombre, variable).toBe("mainnet");
      expect(c?.rp, variable).toEqual({ rpId: "tinkazo.app", origenes: ["https://tinkazo.app"], red: "mainnet" });
      expect(c?.desplegador, variable).toBe(DESPLEGADOR_PRINCIPAL);
    }
    // Fuera de su anfitrión, nada.
    expect(principal.contextoDelArmado({ host: "localhost", origen: "http://localhost:4173" })).toBeNull();
  });
});
