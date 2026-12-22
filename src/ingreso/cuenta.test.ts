// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Tu cuenta con el ingreso propio (#557): la sesión propia no tiene dólares ni campañas, que se manejan desde la cuenta de Google del proveedor
 * (la del proveedor). Tu cuenta no es un callejón: una línea lo dice, con el botón que abre esa cuenta.
 */

vi.mock("../ui/llave-sello", () => ({ laLlave: () => null, accionesSinLista: () => ({}) }));

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("VITE_LLAVE", "1");
  vi.stubEnv("VITE_INGRESO_PROPIO", "1");
  localStorage.clear();
  document.body.innerHTML = "";
});
afterEach(() => vi.unstubAllEnvs());

describe("Tu cuenta", () => {
  it("dice dónde siguen los dólares y las campañas, con el botón que abre esa cuenta, después de cerrar Tu cuenta", async () => {
    const tecla = await import("./tecla");
    const orden: string[] = [];
    tecla.ponerAcciones({ "abrir-proveedor": () => orden.push("abrir") });
    const { abrirTuCuenta } = await import("./cuenta");
    abrirTuCuenta({ nombre: "Ana", foto: "", correo: "ana@example.org", salir: () => undefined, persona: `tk:${"a".repeat(64)}`, red: "mainnet" });
    const linea = document.getElementById("in-dolares");
    expect(linea?.textContent).toContain("Tus dólares los maneja Pollar, otro servicio. Con esa cuenta también abrís tus campañas.");
    const boton = linea?.querySelector("button");
    expect(boton?.textContent).toBe("Abrir mis dólares con Google");
    boton?.click();
    expect(orden).toEqual(["abrir"]);
    expect(document.querySelector(".in-cuenta")).toBeNull();
  });

  it("sin la cuenta de Pollar en este armado, no promete una ventana que no hay", async () => {
    const { abrirTuCuenta } = await import("./cuenta");
    abrirTuCuenta({ nombre: "Ana", foto: "", correo: "ana@example.org", salir: () => undefined, conDolares: false });
    expect(document.querySelector(".in-cuenta")).not.toBeNull();
    expect(document.getElementById("in-dolares")).toBeNull();
  });

  it("en inglés, lo mismo", async () => {
    const { setLang } = await import("../i18n");
    setLang("en");
    try {
      const { abrirTuCuenta } = await import("./cuenta");
      abrirTuCuenta({ nombre: "Ana", foto: "", correo: "ana@example.org", salir: () => undefined });
      expect(document.getElementById("in-dolares")?.textContent).toContain("Pollar, another service, handles your dollars. That account also opens your campaigns.");
    } finally {
      setLang("es");
    }
  });
});

describe("Tu cuenta deja preparar este aparato, también después de un Ahora no (#694)", () => {
  const ANA = `tk:${"a".repeat(64)}`;
  const abrir = async (): Promise<void> => {
    const { abrirTuCuenta } = await import("./cuenta");
    abrirTuCuenta({ nombre: "Ana", foto: "", correo: "ana@example.org", salir: () => undefined, persona: ANA, red: "mainnet" });
  };
  const preparar = (): HTMLButtonElement | null => document.querySelector<HTMLButtonElement>("#in-preparar button");

  it("con un Ahora no vigente, Preparar este celular está en Tu cuenta: cierra Tu cuenta y abre la pantalla de preparar", async () => {
    const tecla = await import("./tecla");
    const { anotarAhoraNo } = await import("../llave/sin-resolver");
    const orden: string[] = [];
    tecla.ponerAcciones({ "abrir-preparar": () => orden.push(document.querySelector(".in-cuenta") ? "con Tu cuenta abierta" : "preparar") });
    tecla.anotarDelMomento({ aparato: "sirve", tipo: "celular", leida: true, de: ANA });
    anotarAhoraNo("mainnet", Date.now(), ANA, localStorage);
    await abrir();
    expect(preparar()?.textContent).toBe("Preparar este celular");
    preparar()?.click();
    expect(orden).toEqual(["preparar"]);
    expect(document.querySelector(".in-cuenta")).toBeNull();
  });

  it("en una compu dice compu, y en inglés, lo mismo", async () => {
    const tecla = await import("./tecla");
    tecla.anotarDelMomento({ aparato: "sirve", tipo: "compu", leida: true, de: ANA });
    await abrir();
    expect(preparar()?.textContent).toBe("Preparar esta compu");
    document.body.innerHTML = "";
    const { setLang } = await import("../i18n");
    setLang("en");
    try {
      await abrir();
      expect(preparar()?.textContent).toBe("Set up this computer");
    } finally {
      setLang("es");
    }
  });

  it("no se ofrece si este aparato ya tiene su llave, si no puede guardarla o si todavía no se sabe si tiene una de antes", async () => {
    const tecla = await import("./tecla");
    tecla.anotarDelMomento({ aparato: "sin-bloqueo", leida: true, de: ANA });
    await abrir();
    expect(preparar()).toBeNull();
    document.body.innerHTML = "";
    tecla.anotarDelMomento({ aparato: "sirve", leida: false, sinAntes: false, de: ANA });
    await abrir();
    expect(preparar()).toBeNull();
    document.body.innerHTML = "";
    tecla.anotarDelMomento({ aparato: "sirve", leida: true, de: ANA });
    const { marcaPara } = await import("../llave/dueno");
    localStorage.setItem("tinkazo.llave.mainnet.cuentas", JSON.stringify([{ cuenta: "CADH6HCP45N4TT2KTW2WXAXAJU63BAK5OHWX6SXUDALWAZTKUQXG23IW", dueno: marcaPara(ANA) }]));
    await abrir();
    expect(preparar()).toBeNull();
  });
});

describe("Preparar llega a Tu cuenta aunque la lectura llegue después (#737)", () => {
  const ANA = `tk:${"a".repeat(64)}`;
  const preparar = (): HTMLButtonElement | null => document.querySelector<HTMLButtonElement>("#in-preparar button");
  const abrir = async (): Promise<void> => {
    const { abrirTuCuenta } = await import("./cuenta");
    abrirTuCuenta({ nombre: "Ana", foto: "", correo: "ana@example.org", salir: () => undefined, persona: ANA, red: "mainnet" });
  };

  it("con Tu cuenta ya abierta, el botón aparece cuando se sabe que falta, una sola vez y sin mover el foco", async () => {
    const tecla = await import("./tecla");
    tecla.anotarDelMomento({ aparato: "sirve", tipo: "compu", leida: false, de: ANA });
    await abrir();
    expect(preparar()).toBeNull();
    const foco = document.activeElement;
    tecla.anotarDelMomento({ leida: true, de: ANA });
    tecla.anotarDelMomento({ quedan: 3 });
    expect(document.querySelectorAll("#in-preparar")).toHaveLength(1);
    expect(preparar()?.textContent).toBe("Preparar esta compu");
    expect(document.activeElement).toBe(foco);
  });

  it("si la lectura dice que este aparato ya tiene su llave, no aparece, y con Tu cuenta cerrada no pasa nada", async () => {
    const tecla = await import("./tecla");
    const { marcaPara } = await import("../llave/dueno");
    tecla.anotarDelMomento({ aparato: "sirve", tipo: "compu", leida: false, de: ANA });
    await abrir();
    localStorage.setItem("tinkazo.llave.mainnet.cuentas", JSON.stringify([{ cuenta: "C", dueno: marcaPara(ANA) }]));
    tecla.anotarDelMomento({ leida: true, de: ANA });
    expect(preparar()).toBeNull();
    localStorage.clear();
    document.querySelector<HTMLButtonElement>('[data-dlg="x"]')?.click();
    tecla.anotarDelMomento({ leida: true, de: ANA });
    expect(document.getElementById("in-preparar")).toBeNull();
  });
});

describe("Tu cuenta no ofrece preparar en el momento del sorteo (#694)", () => {
  const ANA = `tk:${"a".repeat(64)}`;
  const abrir = async (): Promise<void> => {
    const { abrirTuCuenta } = await import("./cuenta");
    abrirTuCuenta({ nombre: "Ana", foto: "", correo: "ana@example.org", salir: () => undefined, persona: ANA, red: "mainnet" });
  };
  const preparar = (): HTMLButtonElement | null => document.querySelector<HTMLButtonElement>("#in-preparar button");

  it("con la lista sellada, la espera, el show o el resultado, Tu cuenta no trae Preparar este celular", async () => {
    const tecla = await import("./tecla");
    tecla.anotarDelMomento({ aparato: "sirve", tipo: "celular", leida: true, de: ANA });
    tecla.mirarLaListaCon(() => true);
    try {
      await abrir();
      expect(preparar()).toBeNull();
    } finally {
      tecla.mirarLaListaCon(() => false);
    }
  });

  it("si el sorteo empieza con Tu cuenta abierta, el toque de Preparar no abre la pantalla de preparar", async () => {
    const tecla = await import("./tecla");
    const orden: string[] = [];
    tecla.ponerAcciones({ "abrir-preparar": () => orden.push("preparar") });
    tecla.anotarDelMomento({ aparato: "sirve", tipo: "celular", leida: true, de: ANA });
    await abrir();
    const boton = preparar();
    expect(boton).not.toBeNull();
    boton?.focus();
    tecla.anotarSelloEnCurso(true);
    try {
      boton?.click();
      expect(orden).toEqual([]);
      // El botón ya no está: lo que no se puede hacer ahora no queda a la vista.
      expect(preparar()).toBeNull();
      // Y quien usa el teclado o un lector de pantalla sigue en Tu cuenta: el foco no se pierde con el botón.
      expect(document.activeElement).toBe(document.querySelector('[role="dialog"]'));
    } finally {
      tecla.anotarSelloEnCurso(false);
    }
  });
});
