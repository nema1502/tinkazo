// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * La tecla y Tu cuenta con el piloto de la cuenta (#662). La tecla dice Crear llave de acceso, o Seguir sin llave donde no se puede
 * guardar una, y el Ahora no de antes no la cambia: la oferta vuelve una vez por día. Tu cuenta lleva la fila de la llave, con Crear
 * si falta en este aparato. Sin el piloto, como en main.
 */

vi.mock("../ui/llave-sello", () => ({ laLlave: () => null, accionesSinLista: () => ({}) }));

const ANA = `tk:${"a".repeat(64)}`;

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("VITE_LLAVE", "1");
  vi.stubEnv("VITE_INGRESO_PROPIO", "1");
  localStorage.clear();
  sessionStorage.clear();
  document.body.innerHTML = '<div class="sellar-acciones"><button id="btn-freeze">Sellar</button></div><span id="cuenta-aviso" role="status"></span>';
});
afterEach(() => vi.unstubAllEnvs());

const conPiloto = async (): Promise<void> => {
  const { CLAVE_DEL_PILOTO_DE_LA_CUENTA } = await import("./piloto-cuenta");
  sessionStorage.setItem(CLAVE_DEL_PILOTO_DE_LA_CUENTA, "1");
};
const btn = (): HTMLButtonElement => document.getElementById("btn-freeze") as HTMLButtonElement;

describe("la tecla con el piloto", () => {
  it("sin la llave en este aparato dice Crear llave de acceso, y donde no se puede guardar, Seguir sin llave", async () => {
    await conPiloto();
    const tecla = await import("./tecla");
    expect(tecla.pintarLaTecla(btn(), "preparar", "es")).toBe(true);
    expect(btn().textContent).toBe("Crear llave de acceso");
    tecla.pintarLaTecla(btn(), "preparar", "en");
    expect(btn().textContent).toBe("Create a passkey");
    tecla.pintarLaTecla(btn(), "proveedor", "es");
    expect(btn().textContent).toBe("Seguir sin llave");
    // Lo demás, como siempre.
    tecla.pintarLaTecla(btn(), "sumar", "es");
    expect(btn().textContent).toBe("Sumar sorteos");
  });

  it("el Ahora no de antes no la manda a otra cuenta: sigue en Crear llave de acceso", async () => {
    await conPiloto();
    const tecla = await import("./tecla");
    tecla.anotarDelMomento({ aparato: "sirve", ahoraNo: true, leida: true, de: ANA });
    const datos = { red: "mainnet", sesion: { label: tecla.ETIQUETA_PROPIA, address: ANA }, retomando: false, llave: false, ganadores: 1 };
    expect(tecla.teclaDe(datos)).toBe("preparar");
  });

  it("la línea junto a la tecla dice que la llave se guarda y que quedó guardada", async () => {
    await conPiloto();
    vi.useFakeTimers();
    try {
      const tecla = await import("./tecla");
      tecla.decirJuntoALaTecla("cuGuardando", "es");
      expect(document.getElementById("llave-espera")?.textContent).toBe("Guardando tu llave…");
      tecla.decirJuntoALaTecla("cuGuardada", "en");
      expect(document.getElementById("llave-espera")?.textContent).toBe("Done. Your passkey is saved.");
    } finally {
      vi.useRealTimers();
    }
  });

  it("sin el piloto, la tecla de main", async () => {
    const tecla = await import("./tecla");
    tecla.anotarDelMomento({ aparato: "sirve", tipo: "celular", ahoraNo: false, leida: true, de: ANA });
    tecla.pintarLaTecla(btn(), "preparar", "es");
    expect(btn().textContent).toBe("Preparar este celular");
    tecla.pintarLaTecla(btn(), "proveedor", "es");
    expect(btn().textContent).toBe("Elegir tu cuenta para sellar");
    tecla.anotarDelMomento({ ahoraNo: true, de: ANA });
    const datos = { red: "mainnet", sesion: { label: tecla.ETIQUETA_PROPIA, address: ANA }, retomando: false, llave: false, ganadores: 1 };
    expect(tecla.teclaDe(datos)).toBe("proveedor");
  });
});

describe("Tu cuenta con el piloto: la fila de la llave", () => {
  it("sin la llave en este aparato: Llave de acceso, Todavía no está, y Crear llave de acceso, que cierra Tu cuenta y la abre", async () => {
    await conPiloto();
    const tecla = await import("./tecla");
    const orden: string[] = [];
    tecla.ponerAcciones({ "abrir-preparar": () => orden.push("crear") });
    tecla.anotarDelMomento({ tipo: "compu" });
    const { abrirTuCuenta } = await import("./cuenta");
    abrirTuCuenta({ nombre: "Ana", foto: "", correo: "ana@example.org", salir: () => undefined, persona: ANA, red: "mainnet", llave: false });
    const fila = document.querySelector<HTMLElement>(".cu-fila-llave");
    expect(fila?.querySelector(".cu-fila-titulo")?.textContent).toBe("Llave de acceso");
    expect(fila?.querySelector(".cu-fila-linea")?.textContent).toBe("Todavía no está en esta compu.");
    expect(fila?.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
    const crear = fila?.querySelector("button");
    expect(crear?.textContent).toBe("Crear llave de acceso");
    // Los dólares, en su fila, con el mismo botón de siempre: abre la cuenta que tiene la plata.
    tecla.ponerAcciones({ "abrir-proveedor": () => orden.push("dolares") });
    const dolares = document.getElementById("in-dolares");
    expect(dolares?.querySelector(".cu-fila-titulo")?.textContent).toBe("Tus dólares digitales");
    expect(dolares?.querySelector("button")?.textContent).toBe("Abrir mis dólares");
    crear?.click();
    expect(orden).toEqual(["crear"]);
    expect(document.querySelector(".in-cuenta")).toBeNull();
  });

  it("con la llave en este aparato: Llave de acceso lista, sin botón", async () => {
    await conPiloto();
    const { abrirTuCuenta } = await import("./cuenta");
    abrirTuCuenta({ nombre: "Ana", foto: "", correo: "ana@example.org", salir: () => undefined, persona: ANA, red: "mainnet", llave: true });
    const fila = document.querySelector<HTMLElement>(".cu-fila-llave");
    expect(fila?.querySelector(".cu-fila-titulo")?.textContent).toBe("Llave de acceso lista");
    expect(fila?.querySelector("button")).toBeNull();
  });

  it("sin el piloto, Tu cuenta no lleva la fila", async () => {
    const { abrirTuCuenta } = await import("./cuenta");
    abrirTuCuenta({ nombre: "Ana", foto: "", correo: "ana@example.org", salir: () => undefined, persona: ANA, red: "mainnet", llave: false });
    expect(document.querySelector(".cu-fila-llave")).toBeNull();
  });
});
