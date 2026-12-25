// @vitest-environment jsdom
import { Keypair } from "@stellar/stellar-sdk";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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
import { adelantarLaRespuesta, mirarLaCampanaAlSalir } from "./salir-campana";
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
/** Si se dijo como una buena noticia. */
let bueno: boolean[] = [];
let ocupada = false;
/** Lo que hace el último botón justo antes de ir a su dirección. */
let antesDeIr: (() => boolean) | undefined;
/** Si la sala devuelve las campañas de una cuenta. */
let vuelven: boolean | null = true;
let preguntasALaSala = 0;
const decir = (x: string, va?: AdondeSeSigue, bien = false): void => {
  dicho.push(x);
  bueno.push(bien);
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
  bueno = [];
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
    expect(botonDicho).toEqual([{ rotulo: "Ver Tus campañas", direccion: DE_OFICIAL }]);
    expect(bueno).toEqual([true]);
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
    expect(antesDeIr?.()).toBe(true);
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
    expect(ponerAlFrente(localStorage, "AAAAAAAA", Date.now())).toBe(false);
    expect(todo()).toBe(antes);
  });

  /** La de otra cuenta en el lugar principal, en esa fase. */
  function ponerLaDeBeto(fase: MemoriaDeOrg["fase"]): void {
    const x = JSON.parse(localStorage.getItem(CLAVE_ORG) ?? "{}") as { mainnet: MemoriaDeOrg };
    x.mainnet.fase = fase;
    localStorage.setItem(CLAVE_ORG, JSON.stringify(x));
  }

  it.each(["de otras cuentas", "de un costado"])("si no se la puede traer porque otra cuenta está sorteando, se dice que queda y no hay botón (guardada entre las %s)", async (donde) => {
    guardar("A", { fase: "sellada" });
    guardar("B", { cuenta: BETO });
    if (donde === "de un costado") {
      const x = JSON.parse(localStorage.getItem(CLAVE_ORG) ?? "{}") as { mainnet: unknown; otras: { mainnet: unknown[] } };
      localStorage.setItem(CLAVE_ORG, JSON.stringify({ mainnet: x.mainnet, esperan: { mainnet: x.otras.mainnet } }));
    }
    ponerLaDeBeto("sellada");
    await salir();
    expect(dicho).toEqual([QUEDA]);
    expect(botonDicho).toEqual([undefined]);
  });

  it("si dejó de poder después de decirlo, el toque no lleva a la de otra persona: lo dice de nuevo, sin botón", async () => {
    guardar("A", { fase: "sellada" });
    guardar("B", { cuenta: BETO });
    await salir();
    expect(botonDicho).toEqual([{ rotulo: "Ver la campaña", direccion: DE_OFICIAL }]);
    ponerLaDeBeto("sellada");
    expect(antesDeIr?.()).toBe(false);
    expect(dicho).toEqual([QUEDA, QUEDA]);
    expect(botonDicho[1]).toBeUndefined();
  });

  it("con dos que quedan, el botón lleva a la que sí se puede abrir", async () => {
    guardar("A", { fase: "sellada" });
    guardar("B", { cuenta: BETO });
    ponerLaDeBeto("sellada");
    guardar("P", {}, { red: "testnet" });
    await salir();
    expect(botonDicho).toEqual([{ rotulo: "Ver la campaña", direccion: "/?campana&red=prueba" }]);
  });
});

describe("la campaña de una cuenta que se cambió antes en esta pestaña no se dice como de quien sale", () => {
  const FIN = ANA.slice(-4);
  /** Sale Beto, y antes Ana había entrado en la misma pestaña. */
  const saleBeto = (cambios: Partial<ComoSeSale> = {}): Promise<void> => mirarLaCampanaAlSalir([BETO], como({ deAntes: [ANA], ...cambios }), preguntarle);
  const titulo = (): string | undefined => ventana()?.querySelector("h2")?.textContent ?? undefined;
  const texto = (): string | undefined => ventana()?.querySelector(".dlg-cuerpo")?.textContent ?? undefined;
  const alRato = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

  it("dice de qué cuenta es, con qué cuenta vuelve, y al borrarla no ofrece ir a Tus campañas", async () => {
    guardar("A");
    await saleBeto();
    expect(titulo()).toBe("¿Borrar de aquí la campaña de otra cuenta?");
    expect(texto()).toBe(`Es de la cuenta que termina en ${FIN}. Si la dejás, quien venga después puede manejarla. Si la borrás, vuelve desde Tus campañas con esa cuenta, sin los nombres.`);
    expect(botones()).toEqual(["Dejarla", "Borrarla"]);
    tocar("Borrarla");
    expect(todo()).not.toContain("A".repeat(22));
    expect(dicho).toEqual(["La campaña se borró de aquí."]);
    expect(botonDicho).toEqual([undefined]);
    expect(bueno).toEqual([true]);
  });

  it("si la cuenta de antes es también la que sale, es la suya", async () => {
    guardar("A");
    await mirarLaCampanaAlSalir([ANA], como({ deAntes: [ANA] }), preguntarle);
    expect(titulo()).toBe("¿Borrar tu campaña de aquí?");
    tocar("Dejarla");
    await alRato();
    expect(ventana()).toBeNull();
  });

  it("con una de cada una pregunta primero por la suya, y borrarla no borra la otra", async () => {
    guardar("A");
    guardar("B", { cuenta: BETO });
    await saleBeto();
    expect(titulo()).toBe("¿Borrar tu campaña de aquí?");
    tocar("Borrarla");
    expect(todo()).not.toContain("B".repeat(22));
    expect(todo()).toContain("A".repeat(22));
    expect(dicho).toEqual([]);
    expect(titulo()).toBe("¿Borrar de aquí la campaña de otra cuenta?");
    tocar("Dejarla");
    await alRato();
    expect(ventana()).toBeNull();
    expect(dicho).toEqual([`${BORRADA} ${OTRA}`]);
    expect(botonDicho).toEqual([{ rotulo: "Ver la campaña", direccion: DE_OFICIAL }]);
  });

  it("dejar la suya no saltea la otra, y borrar las dos lo dice en plural", async () => {
    guardar("A");
    guardar("B", { cuenta: BETO });
    await saleBeto();
    ventana()?.querySelector<HTMLElement>('[data-dlg="x"]')?.click();
    await alRato();
    expect(titulo()).toBe("¿Borrar de aquí la campaña de otra cuenta?");
    tocar("Dejarla");
    await alRato();
    expect(dicho).toEqual([]);
    await saleBeto();
    tocar("Borrarla");
    tocar("Borrarla");
    expect(dicho).toEqual(["Las campañas se borraron de aquí."]);
    expect(botonDicho).toEqual([{ rotulo: "Ver Tus campañas", direccion: DE_OFICIAL }]);
  });

  it("si entra alguien con la primera pregunta abierta, la segunda no sale", async () => {
    guardar("A");
    guardar("B", { cuenta: BETO });
    await saleBeto();
    document.dispatchEvent(new CustomEvent("tinkazo:sesion", { detail: ANA }));
    await alRato();
    expect(ventana()).toBeNull();
    expect(dicho).toEqual([]);
  });

  it("si entre una y otra se empezó a sortear en otra pestaña, no pregunta más y dice lo que queda", async () => {
    guardar("A");
    guardar("B", { cuenta: BETO });
    await saleBeto();
    ocupada = true;
    tocar("Dejarla");
    await alRato();
    expect(ventana()).toBeNull();
    expect(dicho).toEqual([QUEDA]);
    expect(todo()).toContain("A".repeat(22));
  });
});

describe("con dos campañas de la misma cuenta", () => {
  function guardarDos(): void {
    guardar("A");
    const { mainnet } = JSON.parse(localStorage.getItem(CLAVE_ORG) ?? "{}") as Record<string, unknown>;
    localStorage.removeItem(CLAVE_ORG);
    guardar("C");
    const x = JSON.parse(localStorage.getItem(CLAVE_ORG) ?? "{}") as Record<string, unknown>;
    localStorage.setItem(CLAVE_ORG, JSON.stringify({ ...x, esperan: { mainnet: [mainnet] } }));
  }

  it("lo dice en plural, y se borran las dos", async () => {
    guardarDos();
    await salir();
    expect(ventana()?.querySelector("h2")?.textContent).toBe("¿Borrar tus campañas de aquí?");
    expect(ventana()?.querySelector(".dlg-cuerpo")?.textContent).toBe("Si las dejás, quien venga después puede manejarlas. Si las borrás, vuelven desde Tus campañas con tu cuenta, sin los nombres.");
    expect(botones()).toEqual(["Dejarlas", "Borrarlas"]);
    tocar("Borrarlas");
    for (const letra of ["A", "C"]) expect(todo()).not.toContain(letra.repeat(22));
    expect(dicho).toEqual(["Las campañas se borraron de aquí."]);
  });

  it("también si son de otra cuenta", async () => {
    guardarDos();
    await mirarLaCampanaAlSalir([BETO], como({ deAntes: [ANA] }), preguntarle);
    expect(ventana()?.querySelector("h2")?.textContent).toBe("¿Borrar de aquí las campañas de otra cuenta?");
    expect(ventana()?.querySelector(".dlg-cuerpo")?.textContent).toBe(`Son de la cuenta que termina en ${ANA.slice(-4)}. Si las dejás, quien venga después puede manejarlas. Si las borrás, vuelven desde Tus campañas con esa cuenta, sin los nombres.`);
  });
});

describe("la respuesta de la sala se pide al abrir Tu cuenta, y al salir ya está", () => {
  /** Lo que contesta la sala, en orden, y cuántas veces se le preguntó. */
  let contesta: (() => Promise<Response>)[] = [];
  let pedidos = 0;
  const SI = async (): Promise<Response> => new Response(JSON.stringify({ error: "forma", campo: "sesion" }), { status: 400 });
  const NO = async (): Promise<Response> => new Response(JSON.stringify({ error: "apagada" }), { status: 503 });
  let hora = Date.now();
  /** Sale con la pregunta de verdad, sin la de mentira de arriba. */
  const salirDeVerdad = (): Promise<void> => mirarLaCampanaAlSalir([ANA], como());

  beforeEach(() => {
    // Cada prueba empieza una hora después: lo que se adelantó en la anterior ya no vale.
    hora += 3_600_000;
    vi.useFakeTimers({ toFake: ["Date"], now: hora });
    contesta = [];
    pedidos = 0;
    vi.stubGlobal("fetch", () => (pedidos++, (contesta.shift() ?? NO)()));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("no la vuelve a pedir, y la pregunta sale en el acto", async () => {
    guardar("A");
    contesta = [SI];
    adelantarLaRespuesta([ANA]);
    adelantarLaRespuesta([ANA]);
    expect(pedidos).toBe(1);
    await salirDeVerdad();
    expect(pedidos).toBe(1);
    expect(ventana()).not.toBeNull();
  });

  it("sin una campaña que se retome no le pregunta nada", () => {
    adelantarLaRespuesta([ANA]);
    guardar("A", { fase: "sellada" });
    guardar("B", { cuenta: BETO });
    adelantarLaRespuesta([ANA]);
    expect(pedidos).toBe(0);
  });

  it("una que ya es vieja se pide de nuevo", async () => {
    guardar("A");
    contesta = [SI, NO];
    adelantarLaRespuesta([ANA]);
    vi.setSystemTime(hora + 6 * 60_000);
    await salirDeVerdad();
    expect(pedidos).toBe(2);
    expect(ventana()).toBeNull();
    expect(dicho).toEqual([QUEDA]);
  });

  it("si hace un rato no contestó que sí, al salir se prueba otra vez", async () => {
    guardar("A");
    contesta = [() => Promise.reject(new Error("sin internet")), SI];
    adelantarLaRespuesta([ANA]);
    vi.setSystemTime(hora + 60_000);
    await salirDeVerdad();
    expect(pedidos).toBe(2);
    expect(ventana()).not.toBeNull();
  });

  it("si se pidió recién, no se espera dos veces", async () => {
    guardar("A");
    contesta = [NO, SI];
    adelantarLaRespuesta([ANA]);
    await salirDeVerdad();
    expect(pedidos).toBe(1);
    expect(dicho).toEqual([QUEDA]);
  });
});
