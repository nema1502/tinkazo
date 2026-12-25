// @vitest-environment jsdom
import { Keypair } from "@stellar/stellar-sdk";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SorteoDeCampana } from "../campana/en-curso";
import {
  CLAVE_BORRADAS,
  CLAVE_EVENTOS_ORG,
  CLAVE_INTENTOS_ORG,
  CLAVE_ORG,
  borrarOrg,
  guardarIntentoDeArchivo,
  guardarOrg,
  guardarTokenDeEvento,
  intentoDeArchivo,
  leerOrg,
  ponerAlFrente,
  type MemoriaDeOrg,
  type SalaDeCampana,
  tokenDeEvento,
} from "../sala/campana-org";
import { mirarLaCampanaAlSalir } from "./salir-campana";
import type { AdondeSeSigue, ComoSeSale } from "./salir-campana-carga";

/**
 * Salir en una compu prestada (#845). Se pregunta solo por una campaña viva de quien sale que después se retoma con su cuenta: de Oficial,
 * activada con su pago y con la lista sin sellar. La que no se puede retomar queda, y se dice con un botón para ir a ella. Sin preguntar se
 * va solo lo que ya no hace falta: el acceso que no se sabe si la cuenta recupera, queda. Mientras otra pestaña está sorteando con esa
 * cuenta no se pregunta ni se borra nada.
 */

const ANA = Keypair.random().publicKey();
const BETO = Keypair.random().publicKey();
const DIA = 86_400_000;
const PREGUNTA = "Si la dejás, quien venga después puede manejarla. Si la borrás, vuelve desde Tus campañas con tu cuenta, sin los nombres.";
const QUEDA = "Queda una campaña en este aparato. Quien venga después puede manejarla.";
const BORRADA = "Tu campaña se borró de aquí.";
const OTRA = "Queda otra en este aparato, y quien venga después puede manejarla.";
const DE_OFICIAL = "/?campana&red=oficial";

const sala = (letra: string, cambios: Partial<SalaDeCampana> = {}): SalaDeCampana => ({
  id: letra.repeat(8),
  token: letra.repeat(22),
  clave: "9".repeat(22),
  vence: Date.now() + DIA,
  servicio: "https://s.tinkazo.app",
  evento: `evento-${letra.toLowerCase()}`,
  red: "mainnet",
  ...cambios,
});
/** Una campaña guardada con su token aparte, como la deja el panel. */
function guardar(letra: string, m: Partial<MemoriaDeOrg> = {}, deSala: Partial<SalaDeCampana> = {}): void {
  const s = sala(letra, deSala);
  const cuenta = m.cuenta === undefined ? ANA : m.cuenta;
  guardarOrg(localStorage, { sala: s, fase: "abierta", activada: true, ...m, cuenta });
  guardarTokenDeEvento(localStorage, { evento: s.evento, token: s.token, ...(cuenta === null ? {} : { cuenta }) });
}
const anotado = (evento: string, organizadora: string, mas: Partial<SorteoDeCampana> = {}): SorteoDeCampana => ({ evento, red: "mainnet", contrato: "C1", huella: "aa", premios: 1, organizadora, pasadaEn: Date.now(), ...mas });
const anotar = (...x: SorteoDeCampana[]): void => localStorage.setItem("tinkazo.campana.sorteos", JSON.stringify(x));

/** La sala de Oficial venció mientras la página estuvo cerrada. */
function vencer(): void {
  const guardado = JSON.parse(localStorage.getItem(CLAVE_ORG) ?? "{}") as { mainnet: { sala: { vence: number } } };
  guardado.mainnet.sala.vence = Date.now() - 1;
  localStorage.setItem(CLAVE_ORG, JSON.stringify(guardado));
}

const ventana = (): HTMLElement | null => document.querySelector<HTMLElement>(".salir-campana");
const botones = (): string[] => [...(ventana()?.querySelectorAll(".dlg-pie button") ?? [])].map((b) => b.textContent ?? "");
const tocar = (texto: string): void => {
  const b = [...(ventana()?.querySelectorAll<HTMLButtonElement>("button") ?? [])].find((x) => x.textContent === texto);
  if (!b) throw new Error(`falta el botón ${texto}`);
  b.click();
};
/** Todo lo que guarda el navegador, junto. */
const todo = (): string => JSON.stringify(Object.fromEntries(Object.keys(localStorage).sort().map((k) => [k, localStorage.getItem(k)])));

let dicho: string[] = [];
let botonDicho: (AdondeSeSigue | undefined)[] = [];
let ocupada = false;
/** Lo que hace el último botón justo antes de ir a su dirección. */
let antesDeIr: (() => void) | undefined;
/** Si la sala devuelve las campañas de una cuenta. */
let vuelven: boolean | null = true;
let preguntasALaSala = 0;
const decir = (x: string, va?: AdondeSeSigue): void => {
  dicho.push(x);
  const { antes, ...boton } = va ?? {};
  antesDeIr = antes;
  botonDicho.push(va && (boton as AdondeSeSigue));
};
const preguntarle = async (): Promise<boolean | null> => (preguntasALaSala++, vuelven);
const como = (cambios: Partial<ComoSeSale> = {}): ComoSeSale => ({ cuandoSePueda: (f) => f(), ocupada: () => ocupada, decir, ...cambios });
const salir = (...cuentas: string[]): Promise<void> => mirarLaCampanaAlSalir(cuentas.length > 0 ? cuentas : [ANA], como(), preguntarle);

beforeEach(() => {
  document.querySelectorAll<HTMLElement>('[data-dlg="x"]').forEach((x) => x.click());
  localStorage.clear();
  document.body.innerHTML = "";
  dicho = [];
  botonDicho = [];
  ocupada = false;
  vuelven = true;
  preguntasALaSala = 0;
  antesDeIr = undefined;
});

describe("una campaña viva que se retoma con la cuenta", () => {
  it.each(["lista", "abierta", "cerrada"] as const)("con la lista en %s pregunta, con un título y un renglón", async (fase) => {
    guardar("A", { fase });
    await salir();
    expect(ventana()?.querySelector("h2")?.textContent).toBe("¿Borrar tu campaña de aquí?");
    expect([...(ventana()?.querySelectorAll(".dlg-cuerpo > *") ?? [])].map((x) => x.textContent)).toEqual([PREGUNTA]);
    expect(dicho).toEqual([]);
  });

  it("la que se tomó desde otra compu también se retoma", async () => {
    guardar("A", { activada: undefined, recuperada: true });
    await salir();
    expect(ventana()).not.toBeNull();
  });

  it("Dejarla es el botón principal y va primero, y Borrarla el secundario", async () => {
    guardar("A");
    await salir();
    expect(botones()).toEqual(["Dejarla", "Borrarla"]);
    expect(ventana()?.querySelector(".dlg-main")?.textContent).toBe("Dejarla");
    expect(ventana()?.querySelectorAll(".dlg-main")).toHaveLength(1);
  });

  it("el lector de pantalla oye también lo que se pierde", async () => {
    guardar("A");
    await salir();
    const id = ventana()?.getAttribute("aria-describedby") ?? "";
    expect(document.getElementById(id)?.textContent).toBe(PREGUNTA);
  });

  it("Dejarla, la X y Escape no tocan nada", async () => {
    guardar("A");
    const antes = todo();
    const cierres = [() => tocar("Dejarla"), () => ventana()?.querySelector<HTMLElement>('[data-dlg="x"]')?.click(), () => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))];
    for (const cerrar of cierres) {
      await salir();
      expect(ventana()).not.toBeNull();
      cerrar();
      expect(ventana()).toBeNull();
      expect(todo()).toBe(antes);
    }
    expect(dicho).toEqual([]);
  });

  it("Borrarla saca la sala, los tokens, los intentos y lo anotado de esa cuenta, y deja lo de otra", async () => {
    guardar("B", { cuenta: BETO });
    guardar("A");
    guardarIntentoDeArchivo(localStorage, { evento: "evento-a", firma: "F", intento: "I".repeat(22), cuenta: ANA });
    guardarIntentoDeArchivo(localStorage, { evento: "evento-b", firma: "F", intento: "J".repeat(22), cuenta: BETO });
    anotar(anotado("evento-a", ANA), anotado("evento-viejo", ANA, { sorteo: "7", resultado: "hecho" }), anotado("evento-b", BETO));
    await salir();
    tocar("Borrarla");
    expect(ventana()).toBeNull();
    expect(dicho).toEqual([BORRADA]);
    expect(botonDicho).toEqual([{ bien: true, rotulo: "Ver Tus campañas", direccion: DE_OFICIAL }]);
    for (const letra of ["A", "I"]) expect(todo()).not.toContain(letra.repeat(22));
    expect(todo()).not.toContain(ANA);
    expect(leerOrg(localStorage, Date.now(), "mainnet", BETO)?.sala.token).toBe("B".repeat(22));
    expect(localStorage.getItem(CLAVE_EVENTOS_ORG)).toContain("B".repeat(22));
    expect(localStorage.getItem(CLAVE_INTENTOS_ORG)).toContain("J".repeat(22));
    expect((JSON.parse(localStorage.getItem("tinkazo.campana.sorteos") ?? "[]") as SorteoDeCampana[]).map((e) => e.evento)).toEqual(["evento-b"]);
  });

  it("también la que esperaba a un costado, sin terminar", async () => {
    guardar("A");
    const { mainnet } = JSON.parse(localStorage.getItem(CLAVE_ORG) ?? "{}") as Record<string, unknown>;
    localStorage.setItem(CLAVE_ORG, JSON.stringify({ esperan: { mainnet: [mainnet] } }));
    await salir();
    tocar("Borrarla");
    expect(localStorage.getItem(CLAVE_ORG)).toBeNull();
    expect(todo()).not.toContain("A".repeat(22));
  });

  it("la borrada no se vuelve a guardar aunque alguien la tenga en memoria, y su aviso no guarda el token", async () => {
    guardar("A");
    const enMemoria = leerOrg(localStorage, Date.now(), "mainnet", ANA) as MemoriaDeOrg;
    await salir();
    tocar("Borrarla");
    guardarOrg(localStorage, enMemoria);
    expect(leerOrg(localStorage, Date.now(), "mainnet", ANA)).toBeNull();
    expect(localStorage.getItem(CLAVE_BORRADAS)).toContain("AAAAAAAA");
    expect(todo()).not.toContain("A".repeat(22));
  });

  it("si mientras se preguntaba la lista se selló, no se borra y se dice que queda", async () => {
    guardar("A", { fase: "cerrada" });
    await salir();
    guardar("A", { fase: "sellada" });
    const antes = todo();
    tocar("Borrarla");
    expect(todo()).toBe(antes);
    expect(dicho).toEqual([QUEDA]);
  });

  it("si mientras se preguntaba otra pestaña empezó a sortear, tampoco", async () => {
    guardar("A", { fase: "cerrada" });
    await salir();
    const antes = todo();
    ocupada = true;
    tocar("Borrarla");
    expect(todo()).toBe(antes);
  });

  it("si entra alguien, la ventana se va sola y no borra nada", async () => {
    guardar("A");
    await salir();
    const antes = todo();
    document.dispatchEvent(new CustomEvent("tinkazo:sesion", { detail: null }));
    expect(ventana()).not.toBeNull();
    document.dispatchEvent(new CustomEvent("tinkazo:sesion", { detail: BETO }));
    expect(ventana()).toBeNull();
    expect(todo()).toBe(antes);
  });

  it("la cuenta del proveedor con que se armó cuenta como de quien sale", async () => {
    guardar("A");
    await salir("tk:" + "a".repeat(64), ANA);
    expect(ventana()).not.toBeNull();
  });
});

describe("una campaña que no se puede retomar queda, y se dice en una línea", () => {
  const casos: [string, () => void, string?][] = [
    ["sellada", () => guardar("A", { fase: "sellada" })],
    ["sorteada con premios por entregar", () => guardar("A", { fase: "sorteada" }, { vence: Date.now() + 7 * DIA, venceSinEspera: Date.now() + DIA })],
    ["de Prueba", () => guardar("A", {}, { red: "testnet" }), "/?campana&red=prueba"],
    ["que no dice de quién es", () => guardar("A", { cuenta: null })],
    ["firmada a mano", () => guardar("A", { activada: undefined })],
    // La quita vive solo en este navegador: borrarla la perdería, y esa persona volvería a la lista.
    ["con alguien por sacar de la lista", () => guardar("A", { pendientes: [{ n: 3, motivo: "pidio" }] })],
    [
      "con su sorteo mandado y sin respuesta",
      () => {
        guardar("A", { fase: "cerrada" });
        anotar(anotado("evento-a", ANA, { sorteo: "9", aviso: "pendiente" }));
      },
    ],
    [
      "sorteada y apartada a un costado",
      () => {
        guardar("A", { fase: "sorteada" }, { vence: Date.now() + 6 * DIA, venceSinEspera: Date.now() - DIA });
        const { mainnet } = JSON.parse(localStorage.getItem(CLAVE_ORG) ?? "{}") as Record<string, unknown>;
        localStorage.setItem(CLAVE_ORG, JSON.stringify({ esperan: { mainnet: [mainnet] } }));
      },
    ],
  ];
  it.each(casos)("%s", async (_cual, armar, direccion = DE_OFICIAL) => {
    armar();
    const antes = todo();
    await salir();
    expect(ventana()).toBeNull();
    expect(dicho).toEqual([QUEDA]);
    expect(botonDicho).toEqual([{ rotulo: "Ver la campaña", direccion }]);
    expect(todo()).toBe(antes);
  });

  it.each([
    ["de Prueba", () => guardar("P", {}, { red: "testnet" })],
    ["que no dice de quién es", () => guardar("P", { cuenta: null }, { red: "testnet" })],
  ])("una %s no frena la pregunta por la que sí se retoma, y no se borra con ella", async (_cual, armar) => {
    guardar("A");
    armar();
    await salir();
    tocar("Borrarla");
    expect(dicho).toEqual([`${BORRADA} ${OTRA}`]);
    expect(botonDicho).toEqual([{ rotulo: "Ver la campaña", direccion: "/?campana&red=prueba" }]);
    expect(todo()).not.toContain("A".repeat(22));
    expect(leerOrg(localStorage, Date.now(), "testnet", ANA)?.sala.token).toBe("P".repeat(22));
    expect(localStorage.getItem(CLAVE_EVENTOS_ORG)).toContain("P".repeat(22));
  });
});

describe("lo que hace falta para volver a abrir una sala no se borra sin preguntar", () => {
  it("el token de una campaña que se dejó, y el intento cuya respuesta se perdió, quedan", async () => {
    guardar("A", { activada: undefined });
    borrarOrg(localStorage, "mainnet", ANA);
    guardarIntentoDeArchivo(localStorage, { evento: "evento-x", firma: "F", intento: "I".repeat(22), cuenta: ANA });
    const antes = todo();
    await salir();
    expect(dicho).toEqual([]);
    expect(todo()).toBe(antes);
    expect(tokenDeEvento(localStorage, "evento-a", ANA)).toBe("A".repeat(22));
    expect(intentoDeArchivo(localStorage, "evento-x", "F", ANA)).toBe("I".repeat(22));
  });

  it("y siguen ahí cuando se borra otra campaña", async () => {
    guardar("A");
    guardarTokenDeEvento(localStorage, { evento: "evento-x", token: "X".repeat(22), cuenta: ANA });
    guardarIntentoDeArchivo(localStorage, { evento: "evento-x", firma: "F", intento: "I".repeat(22), cuenta: ANA });
    await salir();
    tocar("Borrarla");
    expect(todo()).not.toContain("A".repeat(22));
    for (const letra of ["X", "I"]) expect(todo()).toContain(letra.repeat(22));
  });

  it("el de una sala vencida también: es con lo que se la reemplaza", async () => {
    guardar("A", { activada: undefined });
    vencer();
    await salir();
    expect(localStorage.getItem(CLAVE_ORG)).toBeNull();
    expect(tokenDeEvento(localStorage, "evento-a", ANA)).toBe("A".repeat(22));
  });
});

describe("sin una campaña viva de quien sale no aparece nada", () => {
  it("con el navegador vacío, y con solo la de otra cuenta", async () => {
    await salir();
    guardar("B", { cuenta: BETO });
    const antes = todo();
    await salir();
    expect(ventana()).toBeNull();
    expect(dicho).toEqual([]);
    expect(todo()).toBe(antes);
  });

  it("los accesos que la cuenta recupera desde Tus campañas se borran sin preguntar, y lo de otra cuenta queda", async () => {
    guardar("A");
    vencer();
    guardarTokenDeEvento(localStorage, { evento: "evento-a", token: "A".repeat(22), cuenta: ANA, enTusCampanas: true });
    guardarTokenDeEvento(localStorage, { evento: "evento-viejo", token: "V".repeat(22), cuenta: ANA, enTusCampanas: true });
    guardarTokenDeEvento(localStorage, { evento: "evento-b", token: "B".repeat(22), cuenta: BETO, enTusCampanas: true });
    guardarIntentoDeArchivo(localStorage, { evento: "evento-viejo", firma: "F", intento: "I".repeat(22), cuenta: ANA, enTusCampanas: true });
    await salir();
    expect(ventana()).toBeNull();
    expect(dicho).toEqual([]);
    for (const letra of ["A", "V", "I"]) expect(todo()).not.toContain(letra.repeat(22));
    expect(localStorage.getItem(CLAVE_EVENTOS_ORG)).toContain("B".repeat(22));
  });

  it("lo anotado de un sorteo terminado se va, y queda el que espera algo, el de una sala viva y el de otra cuenta", async () => {
    guardar("S", { fase: "sorteada" });
    const hecho = { sorteo: "7", aviso: "hecho", resultado: "hecho" } as const;
    anotar(
      anotado("evento-viejo", ANA, hecho),
      anotado("evento-sin-sellar", ANA, { pasadaEn: Date.now() - 2 * DIA }),
      anotado("evento-recien", ANA),
      anotado("evento-pendiente", ANA, { ...hecho, resultado: "pendiente" }),
      anotado("evento-sellado", ANA, { sorteo: "8", aviso: "hecho", pasadaEn: Date.now() - 2 * DIA }),
      anotado("evento-s", ANA, hecho),
      anotado("evento-b", BETO, hecho),
    );
    await salir();
    expect((JSON.parse(localStorage.getItem("tinkazo.campana.sorteos") ?? "[]") as SorteoDeCampana[]).map((e) => e.evento)).toEqual(["evento-recien", "evento-pendiente", "evento-sellado", "evento-s", "evento-b"]);
  });

  it("con otra viva, los viejos se van igual y el acceso de la viva queda", async () => {
    guardar("A");
    guardarTokenDeEvento(localStorage, { evento: "evento-viejo", token: "V".repeat(22), cuenta: ANA, enTusCampanas: true });
    await salir();
    tocar("Dejarla");
    expect(localStorage.getItem(CLAVE_EVENTOS_ORG)).toContain("A".repeat(22));
    expect(todo()).not.toContain("V".repeat(22));
  });

  it("mientras otra pestaña está sorteando con esa cuenta no se pregunta ni se borra nada, y se dice que queda", async () => {
    ocupada = true;
    await salir();
    expect(dicho).toEqual([]);
    guardar("A", { fase: "cerrada" });
    guardarTokenDeEvento(localStorage, { evento: "evento-viejo", token: "V".repeat(22), cuenta: ANA, enTusCampanas: true });
    const antes = todo();
    await salir();
    expect(ventana()).toBeNull();
    expect(dicho).toEqual([QUEDA]);
    expect(todo()).toBe(antes);
    await mirarLaCampanaAlSalir([ANA], como({ cuandoSePueda: () => undefined, ocupada: () => true }), preguntarle);
    expect(dicho).toHaveLength(1);
  });

  it("si la página no está quieta o ya entró alguien, no sale ni la ventana ni la línea", async () => {
    guardar("A");
    await mirarLaCampanaAlSalir([ANA], como({ cuandoSePueda: () => undefined }), preguntarle);
    guardar("A", { fase: "sellada" });
    await mirarLaCampanaAlSalir([ANA], como({ cuandoSePueda: () => undefined }), preguntarle);
    expect(ventana()).toBeNull();
    expect(dicho).toEqual([]);
  });

  it("con el almacenamiento bloqueado no lanza", async () => {
    vi.spyOn(globalThis, "localStorage", "get").mockImplementation(() => {
      throw new Error("bloqueado");
    });
    await expect(salir()).resolves.toBeUndefined();
    vi.restoreAllMocks();
    expect(ventana()).toBeNull();
  });
});

describe("antes de ofrecer borrarla se le pregunta a la sala si la devuelve", () => {
  it.each([["dice que no", false], ["no contesta", null]])("si %s, la campaña y los accesos quedan, y se dice", async (_cual, contesta) => {
    guardar("A");
    guardarTokenDeEvento(localStorage, { evento: "evento-viejo", token: "V".repeat(22), cuenta: ANA, enTusCampanas: true });
    const antes = todo();
    vuelven = contesta;
    await salir();
    expect(preguntasALaSala).toBe(1);
    expect(ventana()).toBeNull();
    expect(dicho).toEqual([QUEDA]);
    expect(todo()).toBe(antes);
  });

  it("si la pregunta falla, tampoco se borra nada", async () => {
    guardar("A");
    const antes = todo();
    await mirarLaCampanaAlSalir([ANA], como(), () => Promise.reject(new Error("sin internet")));
    expect(dicho).toEqual([QUEDA]);
    expect(todo()).toBe(antes);
  });

  it("no se le pregunta por una que igual queda", async () => {
    guardar("A", { fase: "sellada" });
    await salir();
    expect(preguntasALaSala).toBe(0);
    expect(dicho).toEqual([QUEDA]);
  });

  it("si mientras contestaba otra pestaña empezó a sortear, no se ofrece ni se borra nada", async () => {
    guardar("A", { fase: "cerrada" });
    guardarTokenDeEvento(localStorage, { evento: "evento-viejo", token: "V".repeat(22), cuenta: ANA, enTusCampanas: true });
    const antes = todo();
    await mirarLaCampanaAlSalir([ANA], como(), async () => (ocupada = true));
    expect(ventana()).toBeNull();
    expect(dicho).toEqual([QUEDA]);
    expect(todo()).toBe(antes);
  });

  it("la pregunta espera a que la página esté libre", async () => {
    guardar("A");
    let libre: () => void = () => undefined;
    await mirarLaCampanaAlSalir([ANA], como({ cuandoSePueda: (f) => void (libre = f) }), preguntarle);
    expect(ventana()).toBeNull();
    libre();
    expect(ventana()).not.toBeNull();
  });
});

describe("Ver la campaña lleva a la que se dijo", () => {
  const laDelFrente = (): string | undefined => leerOrg(localStorage, Date.now(), "mainnet", null)?.sala.id;

  it("aunque otra cuenta tenga el lugar principal, y la de esa cuenta no se pierde", async () => {
    guardar("A", { fase: "sellada" });
    guardar("B", { cuenta: BETO });
    expect(laDelFrente()).toBe("BBBBBBBB");
    await salir();
    expect(laDelFrente()).toBe("BBBBBBBB");
    antesDeIr?.();
    expect(laDelFrente()).toBe("AAAAAAAA");
    expect(leerOrg(localStorage, Date.now(), "mainnet", BETO)?.sala.token).toBe("B".repeat(22));
  });

  it("también si esperaba a un costado", async () => {
    guardar("A", { fase: "sorteada" }, { vence: Date.now() + 6 * DIA, venceSinEspera: Date.now() - DIA });
    const { mainnet } = JSON.parse(localStorage.getItem(CLAVE_ORG) ?? "{}") as Record<string, unknown>;
    localStorage.setItem(CLAVE_ORG, JSON.stringify({ esperan: { mainnet: [mainnet] } }));
    await salir();
    antesDeIr?.();
    expect(laDelFrente()).toBe("AAAAAAAA");
  });

  it.each([
    ["se está sorteando", (en: Record<string, unknown>) => (en.fase = "sellada")],
    ["no dice de quién es", (en: Record<string, unknown>) => (en.cuenta = null)],
  ])("si la del lugar principal %s, no se toca nada", async (_cual, dejarla) => {
    guardar("A", { fase: "sellada" });
    guardar("B", { cuenta: BETO });
    const x = JSON.parse(localStorage.getItem(CLAVE_ORG) ?? "{}") as { mainnet: Record<string, unknown> };
    dejarla(x.mainnet);
    localStorage.setItem(CLAVE_ORG, JSON.stringify(x));
    const antes = todo();
    ponerAlFrente(localStorage, "AAAAAAAA", Date.now());
    expect(todo()).toBe(antes);
  });
});
