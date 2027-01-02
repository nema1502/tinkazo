// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { deLaEntrada } from "../entrar-con-la-huella/enganche";
import type { ParaLaQuePaga } from "../ui/cuenta-que-paga";
import { anotarLeida, ponerLoDeAntes } from "./las-de-antes";

/**
 * Mis dólares, y volver (#725): la cuenta se abre aparte y se comprueba, recién ahí queda en la página, y cuando se cierra todo la página
 * vuelve sola a la sesión con la que estaba. Si algo no sale, la página nunca cambió de cuenta. De verdad son la ventana y la cuenta aparte
 * (`mis-dolares.ts`). De mentira, el proveedor y la página.
 */

const ANA = `tk:${"a".repeat(64)}`;
const G = `G${"A".repeat(55)}`;
const AJENA = `G${"B".repeat(55)}`;
const h = vi.hoisted(() => ({
  sesion: null as null | { label: string; address: string; mail?: string },
  /** La cuenta que quedó abierta en este navegador, y la que se elige en Google. */
  guardada: null as string | null,
  elige: null as string | Error | null,
  correo: "ana@example.org",
  /** Cuándo contesta el proveedor al retomar la guardada. */
  espera: null as Promise<void> | null,
  /** Cuántas veces no contesta antes de contestar. */
  sinRespuesta: 0,
  ocupadaEnOtraPestana: false,
  elecciones: 0,
  soltadas: 0,
  /** Las veces que la página de verdad volvió de la cuenta de los dólares a la suya, y las cuentas que tuvo puestas. */
  vueltas: 0,
  puestas: [] as string[],
  saldos: [] as unknown[][],
  momento: false,
}));
vi.mock("../stellar/config", async (orig) => ({ ...(await orig<typeof import("../stellar/config")>()), network: { name: "mainnet" } }));
vi.mock("../stellar/wallet-pollar", () => ({
  pollarWallet: {
    restore: async () => {
      await h.espera;
      return h.sinRespuesta-- > 0 ? null : h.guardada;
    },
    pedirElCorreoOtraVez: async () => h.guardada,
    connect: async () => {
      h.elecciones++;
      if (h.elige instanceof Error) throw h.elige;
      return h.elige;
    },
    profile: () => ({ mail: h.correo }),
  },
}));
vi.mock("../ui/wallet-ui", () => ({ currentSession: () => h.sesion }));
vi.mock("./resultado-cerrado", () => ({ enPlenoMomento: () => h.momento }));
vi.mock("../ui/mandar-usdc", () => ({}));
vi.mock("../stellar/cuenta-config", async (real) => ({ ...(await real<typeof import("../stellar/cuenta-config")>()), modoDeRampa: () => "premios" }));
vi.mock("../ui/cuenta-que-paga", () => ({
  // Como la de verdad: la pone solo si quien la pidió todavía la espera y no hay un sorteo.
  retomarLaQuePaga: async (_esSuya: unknown, para: ParaLaQuePaga) => {
    if (!para.yaAbierta || !para.sigue()) return null;
    h.sesion = { label: "Google", address: para.yaAbierta };
    h.puestas.push(para.yaAbierta);
    return para.yaAbierta;
  },
  soltarLaGuardada: () => {
    h.soltadas++;
    guardar(null);
  },
  soltarLaGuardadaSiEstaLibre: () => {
    if (h.ocupadaEnOtraPestana) return false;
    h.soltadas++;
    guardar(null);
    return true;
  },
  volverALaPropia: () => {
    if (h.sesion?.label !== "Google") return;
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
const { QUIETA_MS, irAMisDolares, seAbreGoogle } = await import("./plata");
const { cuentasDeLosDolares, olvidarLasConfirmadas } = await import("./la-de-los-dolares");

function guardar(cuenta: string | null, via = "google"): void {
  h.guardada = cuenta;
  localStorage.clear();
  if (cuenta === null) return;
  localStorage.setItem("pollar:abc:session", "{}");
  localStorage.setItem("tinkazo.pollar.intent.mainnet", via);
}
function ventana(clase: string): void {
  const x = document.createElement("div");
  x.className = clase;
  document.body.append(x);
}
const cerrarTodo = (): void => document.body.replaceChildren();
/** El saldo se cierra: lo cerró la persona, o pasó a otro paso. */
function cerrarElSaldo(sigueEnOtra = false): void {
  cerrarTodo();
  (h.saldos.at(-1)?.[2] as { alCerrar: (sigueEnOtra: boolean) => void }).alCerrar(sigueEnOtra);
}
const hoja = (): HTMLElement | null => document.querySelector('[data-hoja="mis-dolares"]');
const dice = (): string => [hoja()?.querySelector(".compra-dice strong")?.textContent, hoja()?.querySelector(".compra-dice p")?.textContent].join(" ");
const otraVez = (): HTMLButtonElement | null => (hoja()?.querySelector<HTMLElement>(".dlg-pie")?.hidden ? null : (hoja()?.querySelector<HTMLButtonElement>(".dlg-pie .tecla") ?? null));
const cerrarla = (): void => hoja()?.querySelector<HTMLElement>('[data-dlg="x"]')?.click();
const diceQue = (t: string): Promise<void> => vi.waitFor(() => expect(dice()).toContain(t));
/** El saldo queda abierto un rato y después se cierra todo. Nada depende del reloj. */
const pausa = (): ((ms: number) => Promise<void>) => {
  let abierto = 0;
  return async () => {
    if (h.saldos.length > 0 && ++abierto === 3) cerrarElSaldo();
    if (abierto > 500) throw new Error("no terminó nunca");
  };
};

beforeEach(() => {
  cerrarla();
  Object.assign(h, { sesion: { label: "Tinkazo", address: ANA, mail: "ana@example.org" }, elige: G, correo: "ana@example.org", espera: null, sinRespuesta: 0, ocupadaEnOtraPestana: false, elecciones: 0, soltadas: 0, vueltas: 0, puestas: [], saldos: [], momento: false });
  guardar(G);
  cerrarTodo();
  olvidarLasConfirmadas();
  ponerLoDeAntes(ANA, { cuentas: [G], marcas: [] });
  anotarLeida(ANA);
});

describe("ir y volver", () => {
  it("con la cuenta guardada no abre Google, y al cerrar el saldo vuelve sola", async () => {
    const alVolver = vi.fn(() => expect(h.sesion?.address).toBe(ANA));
    expect(seAbreGoogle()).toBe(false);
    await irAMisDolares({ falta: "1,45", alVolver }, pausa());
    expect(h.elecciones).toBe(0);
    expect(h.saldos).toEqual([[{ address: G }, {}, { vista: "traer", falta: "1,45", vigilar: true, alCerrar: expect.any(Function) }]]);
    expect(h.vueltas).toBe(1);
    expect(alVolver).toHaveBeenCalledTimes(1);
  });

  it("también si la guardada es de correo: no se cierra ni se abre Google", async () => {
    guardar(G, "email");
    expect(seAbreGoogle()).toBe(false);
    await irAMisDolares({}, pausa());
    expect(h.saldos).toHaveLength(1);
    expect([h.soltadas, h.elecciones]).toEqual([0, 0]);
  });

  it("desde el toque hay una ventana que dice qué pasa, y la página no cambia de cuenta hasta tenerla", async () => {
    let contesta: () => void = () => undefined;
    h.espera = new Promise((r) => (contesta = r));
    const va = irAMisDolares({}, pausa());
    expect(dice()).toBe("Abriendo tus dólares Un momento.");
    expect(hoja()?.querySelector(".compra-dice")?.getAttribute("role")).toBe("status");
    expect(otraVez()).toBeNull();
    expect(h.sesion?.address).toBe(ANA);
    contesta();
    await va;
    expect(h.puestas).toEqual([G]);
    expect(h.sesion?.address).toBe(ANA);
  });

  it("si la cierra mientras se abre, la cuenta que llega después no se pone", async () => {
    let contesta: () => void = () => undefined;
    h.espera = new Promise((r) => (contesta = r));
    const alVolver = vi.fn();
    const va = irAMisDolares({ alVolver }, pausa());
    cerrarla();
    await va;
    contesta();
    await new Promise((r) => setTimeout(r));
    expect(h.puestas).toEqual([]);
    expect(h.saldos).toEqual([]);
    expect(alVolver).not.toHaveBeenCalled();
  });

  it("si el sorteo empieza mientras se abre, la página no cambia de cuenta", async () => {
    let contesta: () => void = () => undefined;
    h.espera = new Promise((r) => (contesta = r));
    void irAMisDolares({}, pausa());
    h.momento = true;
    contesta();
    await diceQue("No hubo respuesta");
    expect(h.puestas).toEqual([]);
    expect(h.sesion?.address).toBe(ANA);
  });

  it("al cerrar el saldo vuelve en el acto: la tecla de Sellar no queda esperando", async () => {
    let quieta = 0;
    let cerrado = false;
    await irAMisDolares({}, async (ms) => {
      if (cerrado) quieta += ms;
      if (h.saldos.length === 0 || cerrado) return;
      cerrado = true;
      cerrarElSaldo();
    });
    expect(h.sesion?.address).toBe(ANA);
    expect(quieta).toBeLessThan(500);
  });

  it("si del saldo pasa a otra ventana, espera a que cierre esa también, y no le abre nada encima", async () => {
    let n = 0;
    let conMandar = -1;
    const alVolver = vi.fn();
    await irAMisDolares({ falta: "1,00", alVolver }, async () => {
      if (h.saldos.length === 0) return;
      n++;
      if (n === 3) cerrarElSaldo(true);
      if (n === 5) ventana("modal-back");
      if (n === 40) {
        conMandar = h.vueltas;
        cerrarTodo();
      }
      if (n > 40 + QUIETA_MS) throw new Error("no terminó nunca");
    });
    expect(conMandar).toBe(0);
    expect(h.vueltas).toBe(1);
    expect(alVolver).not.toHaveBeenCalled();
  });

  it("si la cuenta abre su paso de una vez, el saldo espera a que termine", async () => {
    ventana("cuenta-lista");
    let n = 0;
    let antes = -1;
    await irAMisDolares({}, async () => {
      n++;
      if (n === 9) {
        antes = h.saldos.length;
        cerrarTodo();
      }
      if (n === 60) cerrarElSaldo();
    });
    expect(antes).toBe(0);
    expect(h.saldos).toHaveLength(1);
    expect(h.vueltas).toBe(1);
  });

  it("si mientras tanto se puso a cambiar la lista, no se le abre nada encima", async () => {
    const lista = document.createElement("textarea");
    lista.id = "ta";
    lista.value = "Ana";
    const alVolver = vi.fn();
    let n = 0;
    await irAMisDolares({ falta: "1,00", alVolver }, async () => {
      if (h.saldos.length === 0 || ++n !== 3) return;
      cerrarElSaldo();
      document.body.append(lista);
    });
    expect(h.vueltas).toBe(1);
    expect(alVolver).not.toHaveBeenCalled();
  });

  it("la que se abrió con su correo queda como suya, aunque el servicio no la liste", async () => {
    ponerLoDeAntes(ANA, { cuentas: [], marcas: [] });
    guardar(null);
    await irAMisDolares({}, pausa());
    expect(cuentasDeLosDolares(ANA)).toEqual([G]);
  });

  it("en el momento del sorteo, o sin la sesión propia, no abre nada", async () => {
    h.momento = true;
    await irAMisDolares({}, pausa());
    h.momento = false;
    h.sesion = { label: "Google", address: G };
    await irAMisDolares({}, pausa());
    expect(h.saldos).toEqual([]);
    expect(hoja()).toBeNull();
  });
});

describe("si no sale, la página nunca cambió de cuenta, y la misma ventana dice qué pasó y lo prueba otra vez", () => {
  const CASOS: [string, () => void, string][] = [
    ["cerró Google", () => void (h.elige = new Error("popup-closed")), "Se cerró Google Elegí ana@example.org"],
    ["el navegador no la dejó abrir", () => void (h.elige = new Error("popup-blocked")), "No se abrió Google Dejá que tu navegador abra su ventana."],
    ["sin internet", () => void (h.elige = new Error("pollar-timeout")), "No hubo respuesta Revisá tu conexión."],
    ["eligió la de otra persona", () => void Object.assign(h, { elige: AJENA, correo: "otra@example.org" }), "Esa es otra cuenta Elegí ana@example.org."],
    ["otra pestaña la está usando", () => void (h.ocupadaEnOtraPestana = true), "Tu cuenta está en uso Terminá el sorteo de la otra pestaña."],
    ["un Salir espera a otra pestaña", () => void (h.elige = new Error("salir-pendiente")), "Tu cuenta está en uso"],
  ];
  it.each(CASOS)("%s", async (_, pasa, texto) => {
    guardar(null);
    pasa();
    const alVolver = vi.fn();
    const va = irAMisDolares({ alVolver }, pausa());
    await diceQue(texto);
    expect(h.sesion?.address).toBe(ANA);
    expect(h.puestas).toEqual([]);
    expect(document.activeElement).toBe(otraVez());
    Object.assign(h, { elige: G, correo: "ana@example.org", ocupadaEnOtraPestana: false });
    otraVez()?.click();
    await va;
    expect(h.puestas).toEqual([G]);
    expect(h.saldos).toHaveLength(1);
    expect(h.sesion?.address).toBe(ANA);
    expect(alVolver).toHaveBeenCalledTimes(1);
  });

  it("la guardada de correo que no contesta no se cierra: Probar de nuevo la vuelve a pedir, y se abre", async () => {
    guardar(G, "email");
    h.sinRespuesta = 1;
    const va = irAMisDolares({}, pausa());
    await diceQue("No hubo respuesta Revisá tu conexión.");
    expect(otraVez()?.textContent).toBe("Probar de nuevo");
    otraVez()?.click();
    await va;
    expect(h.saldos).toHaveLength(1);
    expect([h.soltadas, h.elecciones]).toEqual([0, 0]);
  });

  it("(ataque) la guardada en una compu compartida es de otra persona: no se ve su dirección ni su saldo, y se cierra antes de elegir", async () => {
    ponerLoDeAntes(ANA, { cuentas: [], marcas: [] });
    guardar(AJENA);
    h.correo = "otra@example.org";
    const va = irAMisDolares({ falta: "1,00" }, pausa());
    await diceQue("Confirmá que sos vos Se abre Google: elegí ana@example.org.");
    expect(h.soltadas).toBe(0);
    h.correo = "ana@example.org";
    otraVez()?.click();
    await va;
    expect(h.soltadas).toBe(1);
    expect(h.saldos.map(([x]) => x)).toEqual([{ address: G }]);
    expect(h.puestas).toEqual([G]);
  });

  it("(ataque) la que elige es de otra persona: se cierra, y no queda anotada como suya", async () => {
    ponerLoDeAntes(ANA, { cuentas: [], marcas: [] });
    guardar(null);
    Object.assign(h, { elige: AJENA, correo: "otra@example.org" });
    const va = irAMisDolares({}, pausa());
    await diceQue("Esa es otra cuenta");
    expect(h.soltadas).toBe(2);
    cerrarla();
    await va;
    expect(h.saldos).toEqual([]);
    expect(cuentasDeLosDolares(ANA)).not.toContain(AJENA);
  });

  it("si el saldo se corta, la página vuelve igual a la suya", async () => {
    await irAMisDolares({}, async () => {
      if (h.saldos.length > 0) throw new Error("corte");
    }).catch(() => undefined);
    expect(h.puestas).toEqual([G]);
    expect(h.sesion?.address).toBe(ANA);
  });
});

describe("recién confirmó con Google porque había entrado con la huella (#557)", () => {
  beforeEach(() => void vi.stubEnv("VITE_HUELLA_ENTRA", "1"));
  afterEach(() => {
    vi.unstubAllEnvs();
    delete deLaEntrada.confirmar;
  });
  /** Sin su correo, y la ventana de confirmar lo trae. */
  const sinCorreo = (): string[] => {
    const para: string[] = [];
    h.sesion = { label: "Tinkazo", address: ANA };
    deLaEntrada.confirmar = async (x) => {
      para.push(x);
      h.sesion = { label: "Tinkazo", address: ANA, mail: "ana@example.org" };
      return true;
    };
    return para;
  };

  it("la otra ventana de Google no se abre sola, que el navegador la bloquearía: queda su botón, con qué cuenta elegir", async () => {
    guardar(null);
    const para = sinCorreo();
    const va = irAMisDolares({}, pausa());
    await diceQue("Confirmá que sos vos");
    expect(para).toEqual(["dolares"]);
    expect(dice()).toContain("ana@example.org");
    expect(h.elecciones).toBe(0);
    otraVez()?.click();
    await va;
    expect(h.elecciones).toBe(1);
    expect(h.puestas).toEqual([G]);
  });

  it("con su cuenta de los dólares ya abierta en este navegador, no hace falta otro toque", async () => {
    sinCorreo();
    await irAMisDolares({}, pausa());
    expect([h.elecciones, h.saldos.length]).toEqual([0, 1]);
  });

  it("si dijo Ahora no, no se abre nada", async () => {
    sinCorreo();
    deLaEntrada.confirmar = async () => false;
    await irAMisDolares({}, pausa());
    expect(hoja()).toBeNull();
    expect(h.saldos).toEqual([]);
  });
});
