import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { APARATO_QUE_SIRVE, aparatoSirveParaLaLlave, caminoDeSello, puedeOfrecerseElAparato, type DatosDelCamino, type LoQueSeSabeSinElModulo } from "./camino";
import { TOPE_DEL_APARATO_MS, revisarAparato, tipoDeAparato, type Aparato } from "./dispositivo";

/** Si el aparato puede sellar con la llave, y por qué camino sella cada persona. */

const IPHONE_SAFARI = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const IPHONE_INSTAGRAM = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 300.0.0";
const ANDROID_CHROME = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";
const WINDOWS_CHROME = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const IPAD = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15";

const conAutenticador = (puede: boolean | "lanza") => ({
  isUserVerifyingPlatformAuthenticatorAvailable: () => (puede === "lanza" ? Promise.reject(new Error("x")) : Promise.resolve(puede)),
});

describe("el aparato", () => {
  it("celular o compu", () => {
    expect(tipoDeAparato(IPHONE_SAFARI)).toBe("celular");
    expect(tipoDeAparato(ANDROID_CHROME)).toBe("celular");
    expect(tipoDeAparato(WINDOWS_CHROME)).toBe("compu");
    expect(tipoDeAparato(IPAD, 5)).toBe("celular");
    expect(tipoDeAparato(IPAD, 0)).toBe("compu");
  });

  it("en el navegador de una app no puede, sin preguntar nada", async () => {
    let preguntado = false;
    const r = await revisarAparato({
      ua: IPHONE_INSTAGRAM,
      clave: {
        isUserVerifyingPlatformAuthenticatorAvailable: () => {
          preguntado = true;
          return Promise.resolve(true);
        },
      },
    });
    expect(r).toEqual({ enApp: true, puedeSellar: false, tipo: "celular" });
    expect(preguntado).toBe(false);
  });

  it("sin WebAuthn, sin autenticador del aparato o si la pregunta falla: no puede", async () => {
    expect(await revisarAparato({ ua: WINDOWS_CHROME })).toEqual({ enApp: false, puedeSellar: false, tipo: "compu" });
    expect(await revisarAparato({ ua: WINDOWS_CHROME, clave: conAutenticador(false) })).toMatchObject({ puedeSellar: false });
    expect(await revisarAparato({ ua: ANDROID_CHROME, clave: conAutenticador("lanza") })).toMatchObject({ puedeSellar: false });
    expect(await revisarAparato({ ua: ANDROID_CHROME, clave: conAutenticador(true) })).toEqual({ enApp: false, puedeSellar: true, tipo: "celular" });
    expect(await revisarAparato({ ua: IPHONE_SAFARI, clave: conAutenticador(true), pantallaDeInicio: true })).toMatchObject({ enApp: false, puedeSellar: true });
  });
});

describe("la pregunta al navegador de esta página", () => {
  it("se hace una sola vez: quien pregunta después recibe la misma respuesta, sin esperar otra vuelta del navegador", () => {
    const primera = revisarAparato();
    expect(revisarAparato()).toBe(primera);
    // Con un entorno de prueba, cada pregunta es la suya.
    expect(revisarAparato({ ua: WINDOWS_CHROME })).not.toBe(primera);
  });
});

describe("el navegador que no contesta si tiene un autenticador", () => {
  it("no deja a nadie esperando: pasado el tope, es que no puede y se sella como siempre", async () => {
    vi.useFakeTimers();
    try {
      let r: Aparato | null = null;
      void revisarAparato({ ua: ANDROID_CHROME, clave: { isUserVerifyingPlatformAuthenticatorAvailable: () => new Promise(() => undefined) } }).then((a) => void (r = a));
      await vi.advanceTimersByTimeAsync(TOPE_DEL_APARATO_MS - 10);
      expect(r).toBeNull();
      await vi.advanceTimersByTimeAsync(20);
      expect(r).toEqual({ enApp: false, puedeSellar: false, tipo: "celular" });
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it("en la pregunta de esta página, lo que salió por el tope no queda guardado: la siguiente vuelve a preguntar", async () => {
    vi.useFakeTimers();
    vi.resetModules();
    let preguntas = 0;
    let contesta = false;
    vi.stubGlobal("navigator", { userAgent: ANDROID_CHROME, maxTouchPoints: 5 });
    vi.stubGlobal("window", {
      PublicKeyCredential: { isUserVerifyingPlatformAuthenticatorAvailable: () => (preguntas++, contesta ? Promise.resolve(true) : new Promise(() => undefined)) },
    });
    try {
      const d = await import("./dispositivo");
      const primera = d.revisarAparato();
      await vi.advanceTimersByTimeAsync(d.TOPE_DEL_APARATO_MS + 10);
      expect(await primera).toMatchObject({ puedeSellar: false });
      // Por el tope no se sabe: no se da por mirado.
      expect(d.aparatoYaMirado()).toBeNull();
      contesta = true;
      const segunda = d.revisarAparato();
      expect(segunda).not.toBe(primera);
      await vi.advanceTimersByTimeAsync(0);
      expect(await segunda).toEqual({ enApp: false, puedeSellar: true, tipo: "celular" });
      expect(preguntas).toBe(2);
      expect(d.aparatoYaMirado()).toEqual({ enApp: false, puedeSellar: true, tipo: "celular" });
      // Lo que contestó de verdad sí queda.
      expect(d.revisarAparato()).toBe(segunda);
    } finally {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }
  });
});

describe("caminoDeSello", () => {
  const puede: Aparato = { enApp: false, puedeSellar: true, tipo: "celular" };
  const base: DatosDelCamino = {
    redDeLaLlave: "mainnet",
    seOfreceAca: true,
    redDeLaPagina: "mainnet",
    ingreso: "google",
    cuentaEnEsteAparato: false,
    aparato: puede,
    cuentaDelProveedorActiva: false,
    yaSello: false,
    ahoraNo: false,
  };

  it("la persona nueva con Google, en un aparato que puede: se pide preparar el aparato", () => {
    expect(caminoDeSello(base)).toBe("pedir-aparato");
  });

  it("con su cuenta ya sembrada en este aparato: sella con la llave", () => {
    expect(caminoDeSello({ ...base, cuentaEnEsteAparato: true })).toBe("llave");
    // Aunque ya selle con el proveedor o haya elegido Ahora no: el aparato ya está preparado.
    expect(caminoDeSello({ ...base, cuentaEnEsteAparato: true, cuentaDelProveedorActiva: true, ahoraNo: true })).toBe("llave");
  });

  it("con la cuenta sembrada, dentro de una app gana la salida de la app (F2a), y en un aparato que no puede no es la llave", () => {
    const sembrada = { ...base, cuentaEnEsteAparato: true };
    // El navegador de una app: copiar el enlace y abrirlo en el navegador, también si ya sella con el proveedor.
    expect(caminoDeSello({ ...sembrada, aparato: { enApp: true, puedeSellar: false, tipo: "celular" } })).toBe("salir-de-la-app");
    expect(caminoDeSello({ ...sembrada, aparato: { enApp: true, puedeSellar: true, tipo: "celular" } })).toBe("salir-de-la-app");
    expect(caminoDeSello({ ...sembrada, cuentaDelProveedorActiva: true, aparato: { enApp: true, puedeSellar: false, tipo: "celular" } })).toBe("salir-de-la-app");
    // Un aparato que ya no puede sellar (sin bloqueo de pantalla), o que todavía no se miró: el camino de hoy.
    expect(caminoDeSello({ ...sembrada, aparato: { ...puede, puedeSellar: false } })).toBe("proveedor");
    expect(caminoDeSello({ ...sembrada, aparato: null })).toBe("proveedor");
    // Sin la cuenta sembrada, en una app sigue el camino de hoy: no hay llave que salir a buscar.
    expect(caminoDeSello({ ...base, aparato: { enApp: true, puedeSellar: false, tipo: "celular" } })).toBe("proveedor");
  });

  it("el camino y la precarga miran el aparato con la misma función: la llave nunca queda en un aparato donde no se baja el módulo", () => {
    const aparatos: Array<Aparato | null> = [null, puede, { ...puede, puedeSellar: false }, { ...puede, enApp: true }, { enApp: true, puedeSellar: false, tipo: "compu" }];
    for (const aparato of aparatos) {
      for (const cuentaEnEsteAparato of [true, false]) {
        const camino = caminoDeSello({ ...base, aparato, cuentaEnEsteAparato });
        const nombre = `${JSON.stringify(aparato)} ${cuentaEnEsteAparato}`;
        if (camino === "llave" || camino === "pedir-aparato") expect(aparatoSirveParaLaLlave(aparato), nombre).toBe(true);
        else expect(camino === "proveedor" || camino === "salir-de-la-app", nombre).toBe(true);
      }
    }
    expect(aparatoSirveParaLaLlave(puede)).toBe(true);
    expect(aparatoSirveParaLaLlave(null)).toBe(false);
    expect(aparatoSirveParaLaLlave({ ...puede, enApp: true })).toBe(false);
    expect(aparatoSirveParaLaLlave({ ...puede, puedeSellar: false })).toBe(false);
    // La precarga usa esa misma función (no una copia de la condición).
    const carga = readFileSync(new URL("./carga.ts", import.meta.url), "utf8");
    expect(carga).toContain("aparatoSirveParaLaLlave(condiciones.aparato)");
    expect(carga).not.toMatch(/aparato\.enApp|aparato\.puedeSellar/);
  });

  it("nunca ofrece la llave a quien entró con Varial, con la cuenta de prueba o con el correo del proveedor", () => {
    for (const ingreso of ["varial", "prueba", "correo", null] as const) {
      expect(caminoDeSello({ ...base, ingreso }), String(ingreso)).toBe("proveedor");
      expect(caminoDeSello({ ...base, ingreso, cuentaEnEsteAparato: true }), String(ingreso)).toBe("proveedor");
    }
  });

  it("sin la llave en el armado, fuera de su página o en la otra red: el camino de hoy", () => {
    expect(caminoDeSello({ ...base, redDeLaLlave: null })).toBe("proveedor");
    expect(caminoDeSello({ ...base, seOfreceAca: false })).toBe("proveedor");
    expect(caminoDeSello({ ...base, redDeLaPagina: "testnet" })).toBe("proveedor");
    expect(caminoDeSello({ ...base, redDeLaPagina: "testnet", cuentaEnEsteAparato: true })).toBe("proveedor");
  });

  it("quien ya sella con el proveedor, ya selló, eligió Ahora no o está en un aparato que no puede: el camino de hoy", () => {
    expect(caminoDeSello({ ...base, cuentaDelProveedorActiva: true })).toBe("proveedor");
    expect(caminoDeSello({ ...base, yaSello: true })).toBe("proveedor");
    expect(caminoDeSello({ ...base, ahoraNo: true })).toBe("proveedor");
    expect(caminoDeSello({ ...base, aparato: null })).toBe("proveedor");
    expect(caminoDeSello({ ...base, aparato: { ...puede, enApp: true } })).toBe("proveedor");
    expect(caminoDeSello({ ...base, aparato: { ...puede, puedeSellar: false } })).toBe("proveedor");
  });
});

/**
 * Si a quien entró con Google todavía se le puede ofrecer preparar el aparato, con lo que la página sabe sin el módulo de la llave
 * (issue 559). Lo que no se sabe cuenta a favor de la oferta; lo que se sabe en contra la descarta, y ese toque sella enseguida.
 */

const base: LoQueSeSabeSinElModulo = { redDeLaLlave: "testnet", seOfreceAca: true, redDeLaPagina: "testnet", aparato: null, activadaSinRed: false, ahoraNo: false };

describe("la oferta de preparar el aparato, antes del módulo", () => {
  it("sin saber nada todavía, puede ofrecerse", () => {
    expect(puedeOfrecerseElAparato(base)).toBe(true);
    expect(puedeOfrecerseElAparato({ ...base, aparato: APARATO_QUE_SIRVE })).toBe(true);
  });

  it("con un aparato ya mirado que no sirve, o dentro de una app, no", () => {
    expect(puedeOfrecerseElAparato({ ...base, aparato: { ...APARATO_QUE_SIRVE, puedeSellar: false } })).toBe(false);
    expect(puedeOfrecerseElAparato({ ...base, aparato: { ...APARATO_QUE_SIRVE, enApp: true } })).toBe(false);
  });

  it("con Ahora no elegido, no", () => {
    expect(puedeOfrecerseElAparato({ ...base, ahoraNo: true })).toBe(false);
  });

  it("en Oficial, con la cuenta del proveedor activada que ya se sabe sin red, no", () => {
    const oficial: LoQueSeSabeSinElModulo = { ...base, redDeLaLlave: "mainnet", redDeLaPagina: "mainnet" };
    expect(puedeOfrecerseElAparato(oficial)).toBe(true);
    expect(puedeOfrecerseElAparato({ ...oficial, activadaSinRed: true })).toBe(false);
  });

  it("en la red de prueba la activación no cuenta: la cuenta del proveedor ahí no se activa", () => {
    expect(puedeOfrecerseElAparato({ ...base, activadaSinRed: true })).toBe(true);
  });

  it("donde la llave no se ofrece, o en la otra red, no", () => {
    expect(puedeOfrecerseElAparato({ ...base, seOfreceAca: false })).toBe(false);
    expect(puedeOfrecerseElAparato({ ...base, redDeLaLlave: "mainnet" })).toBe(false);
    expect(puedeOfrecerseElAparato({ ...base, redDeLaLlave: null })).toBe(false);
  });
});
