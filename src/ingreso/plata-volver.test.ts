// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { anotarLeida, ponerLoDeAntes } from "./las-de-antes";

/** Mis dólares, y volver (#725): se abre la cuenta, y cuando se cierra todo la página vuelve sola a la sesión con la que estaba. */

const ANA = `tk:${"a".repeat(64)}`;
const G = `G${"A".repeat(55)}`;
const AJENA = `G${"B".repeat(55)}`;
const h = vi.hoisted(() => ({ correo: "", soltadas: 0, sesion: null as null | { label: string; address: string; mail?: string }, hay: false, retoma: null as string | null, guardada: null as string | null, elige: null as string | null, vueltas: 0, elecciones: 0, saldos: [] as unknown[][], momento: false }));
vi.mock("../ui/wallet-ui", () => ({ currentSession: () => h.sesion }));
vi.mock("./resultado-cerrado", () => ({ enPlenoMomento: () => h.momento }));
vi.mock("../ui/mandar-usdc", () => ({}));
vi.mock("../stellar/cuenta-config", async (real) => ({ ...(await real<typeof import("../stellar/cuenta-config")>()), modoDeRampa: () => "premios" }));
vi.mock("../ui/cuenta-que-paga", () => ({
  hayLaQuePaga: () => h.hay,
  retomarLaQuePaga: async (esSuya: (g: string) => boolean) => {
    if (h.retoma === null || !esSuya(h.retoma)) return null;
    h.sesion = { label: "Google", address: h.retoma };
    return h.retoma;
  },
  elegirLaQuePagaYVolver: async () => {
    h.elecciones++;
    // Con una guardada, el proveedor la devuelve sin preguntar.
    const entra = h.guardada ?? h.elige;
    if (entra !== null) h.sesion = { label: "Google", address: entra, mail: h.correo };
    return entra;
  },
  soltarLaGuardada: () => {
    // Con la cuenta del proveedor en la página no hace nada, como la de verdad.
    if (h.sesion?.label === "Google") return;
    h.soltadas++;
    h.guardada = null;
  },
  volverALaPropia: () => {
    h.vueltas++;
    h.sesion = { label: "Tinkazo", address: ANA, mail: "ana@example.org" };
  },
}));
vi.mock("../ui/saldo", () => ({
  abrirSaldo: (...a: unknown[]) => {
    h.saldos.push(a);
    ventana("modal-back");
  },
}));
const { irAMisDolares, seAbreGoogle } = await import("./plata");
const { cuentasDeLosDolares, olvidarLasConfirmadas } = await import("./la-de-los-dolares");

function ventana(clase: string): void {
  const x = document.createElement("div");
  x.className = clase;
  document.body.append(x);
}
const cerrarTodo = (): void => document.body.replaceChildren();
const ventanaDeElegir = (): string => document.querySelector(".modal-card")?.textContent ?? "";
/** Cada pausa corre lo que toca en ese paso, y nada depende del reloj. */
function pausas(pasos: Record<number, () => void>): (ms: number) => Promise<void> {
  let n = 0;
  return async () => {
    n++;
    if (n > 500) throw new Error("no terminó nunca");
    pasos[n]?.();
  };
}

beforeEach(() => {
  Object.assign(h, { guardada: null, correo: "ana@example.org", soltadas: 0, sesion: { label: "Tinkazo", address: ANA, mail: "ana@example.org" }, hay: true, retoma: G, elige: G, vueltas: 0, elecciones: 0, saldos: [], momento: false });
  cerrarTodo();
  olvidarLasConfirmadas();
  ponerLoDeAntes(ANA, { cuentas: [G], marcas: [] });
  anotarLeida(ANA);
});

describe("ir y volver", () => {
  it("con la cuenta guardada no abre Google, y al cerrar el saldo vuelve sola", async () => {
    const alVolver = vi.fn(() => expect(h.sesion?.address).toBe(ANA));
    expect(seAbreGoogle(ANA)).toBe(false);
    await irAMisDolares({ falta: "1,45", alVolver }, pausas({ 5: cerrarTodo }));
    expect(h.elecciones).toBe(0);
    expect(h.saldos).toEqual([[{ address: G }, {}, { vista: "traer", falta: "1,45", vigilar: true }]]);
    expect(h.vueltas).toBe(1);
    expect(alVolver).toHaveBeenCalledTimes(1);
  });

  it("si del saldo pasa a otra ventana, espera a que cierre esa también", async () => {
    let conMandar = 0;
    await irAMisDolares({}, pausas({ 3: cerrarTodo, 5: () => ventana("modal-back"), 40: () => { conMandar = h.vueltas; cerrarTodo(); } }));
    expect(conMandar).toBe(0);
    expect(h.vueltas).toBe(1);
  });

  it("si la cuenta abre su paso de una vez, el saldo espera a que termine", async () => {
    h.hay = false;
    ventana("cuenta-lista");
    let antes = -1;
    await irAMisDolares({}, pausas({ 9: () => { antes = h.saldos.length; cerrarTodo(); }, 60: cerrarTodo }));
    expect(antes).toBe(0);
    expect(h.elecciones).toBe(1);
    expect(h.saldos).toHaveLength(1);
    expect(h.vueltas).toBe(1);
  });

  it("si cierra Google no cambia nada, y vuelve a lo que estaba haciendo", async () => {
    h.hay = false;
    h.elige = null;
    const alVolver = vi.fn();
    await irAMisDolares({ falta: "1,00", alVolver }, pausas({}));
    expect(h.saldos).toEqual([]);
    expect(alVolver).toHaveBeenCalledTimes(1);
  });

  it("la guardada que no sirve lo dice, con el botón que abre Google: ningún toque queda sin respuesta", async () => {
    h.retoma = null;
    const alVolver = vi.fn();
    await irAMisDolares({ falta: "1,00", alVolver }, pausas({ 5: cerrarTodo }));
    expect(ventanaDeElegir()).toContain("Confirmá que sos vos");
    expect(ventanaDeElegir()).toContain("Elegí ana@example.org");
    // La hoja de la compra no se abre encima, sin explicación.
    expect(alVolver).not.toHaveBeenCalled();
    expect(seAbreGoogle(ANA)).toBe(true);
    document.querySelector<HTMLElement>(".modal-card .dlg-main")?.click();
    expect(h.elecciones).toBe(1);
    await vi.waitFor(() => expect(alVolver).toHaveBeenCalledTimes(1));
    expect(h.saldos).toEqual([[{ address: G }, {}, { vista: "traer", falta: "1,00", vigilar: true }]]);
  });

  it("si mientras tanto se puso a cambiar la lista, no se le abre nada encima", async () => {
    const lista = document.createElement("textarea");
    lista.id = "ta";
    lista.value = "Ana";
    const alVolver = vi.fn();
    await irAMisDolares({ falta: "1,00", alVolver }, pausas({ 5: () => { cerrarTodo(); document.body.append(lista); } }));
    expect(h.vueltas).toBe(1);
    expect(alVolver).not.toHaveBeenCalled();
  });

  it("(ataque) la guardada en una compu compartida es de otra persona: se cierra antes de elegir, y no se ve su dirección ni su saldo", async () => {
    ponerLoDeAntes(ANA, { cuentas: [], marcas: [] });
    h.guardada = AJENA;
    await irAMisDolares({ falta: "1,00" }, pausas({ 5: cerrarTodo }));
    expect(h.saldos.map(([x]) => x)).toEqual([{ address: G }]);
  });

  it("(ataque) si elige la cuenta de otra persona no se abre nada: se cierra, vuelve a la suya y dice cuál elegir", async () => {
    ponerLoDeAntes(ANA, { cuentas: [], marcas: [] });
    h.elige = AJENA;
    h.correo = "otra@example.org";
    const alVolver = vi.fn();
    await irAMisDolares({ falta: "1,00", alVolver }, pausas({}));
    expect(h.saldos).toEqual([]);
    expect(h.sesion?.address).toBe(ANA);
    // Una vez antes de abrir Google y otra después de volver, así la próxima vez pregunta.
    expect(h.soltadas).toBe(2);
    expect(ventanaDeElegir()).toContain("Esa es otra cuenta");
    expect(ventanaDeElegir()).toContain("ana@example.org");
    expect(alVolver).not.toHaveBeenCalled();
    expect(cuentasDeLosDolares(ANA)).not.toContain(AJENA);
  });

  it("la que se abrió con su correo queda como suya, aunque el servicio no la liste", async () => {
    ponerLoDeAntes(ANA, { cuentas: [], marcas: [] });
    await irAMisDolares({}, pausas({ 5: cerrarTodo }));
    expect(cuentasDeLosDolares(ANA)).toEqual([G]);
    expect(seAbreGoogle(ANA)).toBe(false);
  });

  it("en el momento del sorteo, o sin la sesión propia, no abre nada", async () => {
    h.momento = true;
    await irAMisDolares({}, pausas({}));
    h.momento = false;
    h.sesion = { label: "Google", address: G };
    await irAMisDolares({}, pausas({}));
    expect(h.saldos).toEqual([]);
    expect(h.elecciones).toBe(0);
  });
});
