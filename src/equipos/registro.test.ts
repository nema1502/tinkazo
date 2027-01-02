// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { Keypair } from "@stellar/stellar-sdk";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { T, setLang, t } from "../i18n";
import { guardarEquipoLocal, leerEquipoLocal, llaveDelCelular } from "./celular";
import { generarClave } from "../sala/cifra";
import { descifrarEquipo } from "./datos";
import type { SalaDeRegistro } from "./enlace";
import { type DepsDelRegistro, PREGUNTAR_CADA_MS, montarRegistro } from "./registro";
import { type ConfigEquipos, type EstadoEquipo, MAX_NOMBRE_EQUIPO, MAX_NOMBRE_INTEGRANTE } from "./modelo";
import { TEXTOS as TEXTOS_DE_LA_SALA } from "../../workers/sala/src/pagina";

/**
 * La página del celular del encargado (`equipos.html`), con el markup de verdad y la sala simulada: la cuenta, el
 * equipo, y lo que se ve según cómo armó el registro quien organiza.
 */

const cuenta = (): string => Keypair.random().publicKey();
const EVENTO = cuenta();
const SALA: SalaDeRegistro = { id: "AbCd1234", clave: generarClave(), servicio: "https://s.test" };
const CONFIG = (modo: ConfigEquipos["modo"]): ConfigEquipos => ({ modo, evento: "space-apps-scz-2026", cuenta: EVENTO });

const html = readFileSync("equipos.html", "utf8");
const main = /<main>[\s\S]*<\/main>/.exec(html)?.[0] ?? "";

const memoria = (): Storage => {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, String(v)), removeItem: (k) => void m.delete(k), clear: () => m.clear(), key: () => null, length: 0 } as Storage;
};

interface Mundo {
  deps: DepsDelRegistro;
  raiz: HTMLElement;
  /** Lo que la sala dice del equipo de esta cuenta. */
  sala: { estado: EstadoEquipo | null | "red" };
  altas: Array<{ cuenta: string; d: string; llave?: string; correccion?: string }>;
  reloj: { f: () => void; parado: boolean };
  fuera: { destino: string };
  /** Lo que la página dejó en la dirección: el enlace propio del equipo sin cuenta, o nada. */
  enlaces: Array<{ cuenta: string; llave: string } | null>;
  /** Lo que se mandó a compartir. */
  compartidos: Array<{ cuenta: string; llave: string }>;
}

async function montar(
  o: Partial<DepsDelRegistro> & { modo?: ConfigEquipos["modo"]; estado?: EstadoEquipo | null | "red"; config?: ConfigEquipos | null; sinCuenta?: boolean } = {},
): Promise<Mundo> {
  document.body.innerHTML = main;
  const raiz = document.querySelector<HTMLElement>(".eqp") as HTMLElement;
  const m: Mundo = {
    deps: undefined as never,
    raiz,
    sala: { estado: o.estado === undefined ? null : o.estado },
    altas: [],
    reloj: { f: () => undefined, parado: false },
    fuera: { destino: "" },
    enlaces: [],
    compartidos: [],
  };
  const local = memoria();
  m.deps = {
    tx: t,
    sala: SALA,
    activo: true,
    red: "testnet",
    hayGoogle: true,
    cuentaRecordada: async () => null,
    entrarConGoogle: async () => cuenta(),
    salirParaCambiar: async () => true,
    leerPublico: async () => ({ ok: true, config: o.config === undefined ? CONFIG(o.modo ?? "sorteo") : o.config, equipos: 0, ...(o.sinCuenta ? { sinCuenta: true } : {}) }),
    fijarEnlace: (e) => void m.enlaces.push(e),
    anotar: async (_s, _i, c, d, llave, _dep, correccion) => {
      m.altas.push({ cuenta: c, d, llave, ...(correccion ? { correccion } : {}) });
      m.sala.estado = (o.modo ?? "sorteo") === "sorteo" ? "solicitud" : "aceptado";
      return { ok: true, n: 1, estado: m.sala.estado };
    },
    leerEstado: async () => (m.sala.estado === null ? null : m.sala.estado === "red" ? "red" : { n: 1, estado: m.sala.estado }),
    cifrar: (await import("./datos")).cifrarEquipo,
    local,
    sesion: memoria(),
    irAlSorteo: () => {
      m.fuera.destino = "/#sortear";
    },
    cada: (f) => {
      m.reloj.f = f;
      return () => {
        m.reloj.parado = true;
      };
    },
    visible: () => true,
    ...o,
  } as DepsDelRegistro;
  montarRegistro(raiz, m.deps);
  return m;
}

const q = <T2 extends HTMLElement>(m: Mundo, id: string): T2 => m.raiz.querySelector<T2>(`#${id}`) as T2;
const vista = (m: Mundo): string => ["eqp-cuenta", "eqp-datos", "eqp-estado"].find((id) => !q(m, id).hidden) ?? "ninguna";
const mensaje = (m: Mundo): string => q(m, "eqp-msg").textContent ?? "";
const escribir = (m: Mundo, id: string, v: string): void => void (q<HTMLInputElement>(m, id).value = v);

async function llenar(m: Mundo, nombre = "Los Cóndores", integrantes = ["Ana", "Beto", "Carla"]): Promise<void> {
  escribir(m, "eqp-nombre", nombre);
  for (let i = 0; i < 5; i++) escribir(m, `eqp-i${i}`, integrantes[i] ?? "");
  q<HTMLFormElement>(m, "eqp-form").requestSubmit();
}

beforeEach(() => {
  document.body.innerHTML = "";
  setLang("es");
});

describe("el markup de la página", () => {
  it("cada clave que usa existe en español y en inglés", () => {
    const claves = [...html.matchAll(/data-i(?:-ph)?="([^"]+)"/g)].map((x) => x[1] as string);
    const codigo = ["src/equipos/registro.ts", "src/equipos-registro.ts"].map((f) => readFileSync(f, "utf8")).join("\n");
    claves.push(...[...codigo.matchAll(/"(eqp[A-Za-z]+)"/g)].map((x) => x[1] as string));
    expect(claves.length).toBeGreaterThan(20);
    const faltan = claves.filter((k) => typeof T.es[k] !== "string" || typeof T.en[k] !== "string");
    expect(faltan).toEqual([]);
  });
  it("no usa el punto medio ni tecnicismos en lo que se lee", () => {
    for (const l of ["es", "en"] as const) {
      for (const [k, v] of Object.entries(T[l])) {
        if (!/^eqp?[A-Z]/.test(k) || typeof v !== "string") continue;
        expect(v, `${l} ${k}`).not.toMatch(/·|\bdrand\b|\bhash\b|\bbytes?\b|\bstroops?\b|\bXDR\b|\bledger\b|\bsha\b/i);
      }
    }
  });
});

describe("lo que se lee de los equipos sin cuenta (issue 575)", () => {
  it("ni la nota de quien organiza ni el aviso de la página de la sala dicen que anotar un equipo pide una cuenta", () => {
    expect(T.es.eqB).not.toMatch(/con su cuenta/);
    expect(T.en.eqB).not.toMatch(/with their account/);
    expect(TEXTOS_DE_LA_SALA.es.aviso).not.toMatch(/pide una cuenta|entra con Google/);
    expect(TEXTOS_DE_LA_SALA.en.aviso).not.toMatch(/needs an account|signs in with Google/);
    for (const v of [T.en.eqB, TEXTOS_DE_LA_SALA.en.aviso]) expect(v).toMatch(/^[\x20-\x7e]+$/);
    for (const v of [T.es.eqB, T.en.eqB, TEXTOS_DE_LA_SALA.es.aviso, TEXTOS_DE_LA_SALA.en.aviso]) expect(v).not.toMatch(/;|«|»|·|—/);
  });
});

describe("tocar Anotar al equipo siempre contesta (issue 593)", () => {
  const mandar = async (m: Mundo, nombre: string, ...integrantes: string[]): Promise<void> => {
    q<HTMLInputElement>(m, "eqp-nombre").value = nombre;
    integrantes.forEach((x, i) => (q<HTMLInputElement>(m, `eqp-i${i}`).value = x));
    q<HTMLFormElement>(m, "eqp-form").dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }));
    await vi.waitFor(() => expect(!q<HTMLButtonElement>(m, "eqp-enviar").disabled && (mensaje(m) !== "" || !q(m, "eqp-estado").hidden)).toBe(true));
  };
  const alLadoDelBoton = (m: Mundo): boolean => q(m, "eqp-enviar").previousElementSibling === q(m, "eqp-msg") && document.activeElement === q(m, "eqp-msg");

  it("lo que falta se lee arriba del campo que hay que llenar, con el cursor adentro", async () => {
    const m = await montar({ sinCuenta: true, hayGoogle: false });
    const pide = (id: string): boolean => {
      const c = q<HTMLInputElement>(m, id), malos = [...m.raiz.querySelectorAll("[aria-invalid], [aria-describedby=eqp-msg]")];
      return c.previousElementSibling === q(m, "eqp-msg") && document.activeElement === c && malos.length === 1 && malos[0] === c && c.getAttribute("aria-invalid") === "true";
    };
    const largo = "y".repeat(31);
    for (const [campo, clave, nombre, integrantes] of [
      ["eqp-i0", "eqpErrPocos", "Los Cóndores", []],
      ["eqp-nombre", "eqpErrNombre", "", ["Ana", "Beto"]],
      ["eqp-i1", "eqpErrPocos", "Los Cóndores", ["Ana", ""]],
      // Repetido: es el segundo el que hay que cambiar, y se dice que está repetido. También con otros dos: si no, uno se perdía callado.
      ["eqp-i1", "eqpErrRepetido", "Los Cóndores", ["Ana", "ana"]],
      ["eqp-i2", "eqpErrRepetido", "Los Cóndores", ["Juan", "Ana", " juan "]],
      ["eqp-i2", "eqpErrLargoDeUno", "Los Cóndores", ["Ana", "Beto", largo]],
      ["eqp-nombre", "eqpErrLargo", "x".repeat(41), ["Ana", "Beto", ""]],
      ["eqp-i1", "eqpErrEnlace", "Los Cóndores", ["Ana", "www.malo.com", ""]],
      ["eqp-nombre", "eqpErrEnlace", "Mirá www.malo.com", ["Ana", "Beto", ""]],
    ] as const) {
      await mandar(m, nombre, ...integrantes);
      expect([mensaje(m), pide(campo)], `${campo} ${clave}`).toEqual([t(clave), true]);
    }
  });

  it("si un nombre no entra, dice hasta cuántas letras", () => {
    for (const l of ["es", "en"] as const) expect([T[l].eqpErrLargo, T[l].eqpErrLargoDeUno].map((x) => /\d+/.exec(String(x))?.[0])).toEqual([String(MAX_NOMBRE_EQUIPO), String(MAX_NOMBRE_INTEGRANTE)]);
  });

  it("lo que contesta la sala, o que no hay conexión, también", async () => {
    const m = await montar({ sinCuenta: true, hayGoogle: false, anotar: async () => ({ ok: false, motivo: "red" }) });
    await mandar(m, "", "Ana", "Beto");
    await mandar(m, "Los Cóndores");
    expect([mensaje(m), alLadoDelBoton(m), m.raiz.querySelector("[aria-invalid], [aria-describedby=eqp-msg]")]).toEqual([t("eqpRed"), true, null]);
  });

  it("mientras se manda dice que se está mandando, arriba del botón apagado, y al contestar la sala deja de decirlo", async () => {
    let contesta: ((x: { ok: true; n: number; estado: "aceptado" }) => void) | undefined;
    const m = await montar({ sinCuenta: true, hayGoogle: false, modo: "cupon", anotar: () => new Promise((r) => (contesta = r)) });
    const van = mandar(m, "Los Cóndores", "Ana", "Beto");
    await vi.waitFor(() => expect(mensaje(m)).toBe(t("eqpAnotando")));
    expect(q(m, "eqp-enviar").previousElementSibling).toBe(q(m, "eqp-msg"));
    expect([q<HTMLButtonElement>(m, "eqp-enviar").disabled, q(m, "eqp-msg").classList.contains("mal")]).toEqual([true, false]);
    await vi.waitFor(() => expect(contesta).toBeDefined());
    contesta?.({ ok: true, n: 1, estado: "aceptado" });
    await van;
    expect([vista(m), mensaje(m)]).toEqual(["eqp-estado", ""]);
  });

  it("al anotarse, la página lleva a la respuesta", async () => {
    const m = await montar({ sinCuenta: true, hayGoogle: false, modo: "cupon" });
    await mandar(m, "Los Cóndores", "Ana", "Beto");
    await vi.waitFor(() => expect(vista(m)).toBe("eqp-estado"));
    expect(document.activeElement).toBe(m.raiz.querySelector("h1"));
    expect(document.activeElement?.textContent).toBe(t("eqpListo"));
    // El título no es una tecla: sin el marco de lo que se toca.
    expect(readFileSync("src/equipos/equipos.css", "utf8")).toContain(".eqp :is(h1, .eqp-msg):focus { outline: 0; }");
  });

  it("antes de tocar ya dice cuántos integrantes hacen falta, en los dos idiomas", async () => {
    const m = await montar({ sinCuenta: true, hayGoogle: false });
    expect([T.es.eqpIntegrantes, T.en.eqpIntegrantes]).toEqual(["Integrantes (de 2 a 5)", "Members (2 to 5)"]);
    expect(m.raiz.querySelector("label[for=eqp-i0]")?.textContent).toBe(T.es.eqpIntegrantes);
    expect([0, 1, 2, 4].map((i) => q<HTMLInputElement>(m, `eqp-i${i}`).placeholder)).toEqual(["Integrante 1", "Integrante 2", "Integrante 3, si hay", "Integrante 5, si hay"]);
  });

  it("lo que se dice sin haber tocado nada sigue arriba, donde se ve al entrar", async () => {
    const m = await montar({ sinCuenta: true, hayGoogle: false });
    await mandar(m, "Los Cóndores", "Ana", "Beto");
    m.sala.estado = null;
    m.reloj.f();
    await vi.waitFor(() => expect(mensaje(m)).toBe(t("eqpQuitado")));
    expect(q(m, "eqp-datos").contains(q(m, "eqp-msg"))).toBe(false);
  });
});

describe("antes de pedir nada", () => {
  it("un enlace incompleto lo dice", async () => {
    const m = await montar({ sala: null });
    await vi.waitFor(() => expect(mensaje(m)).toBe(t("eqpIncompleto")));
    expect(vista(m)).toBe("ninguna");
  });
  it.each([
    ["un enlace incompleto", { sala: null }, "eqpIncompleto", true],
    ["un registro que ya terminó", { leerPublico: async () => ({ ok: false, motivo: "cerrada" }) }, "eqpCerrada", true],
    ["un registro que todavía no abrió", { config: null }, "eqpSinRegistro", false],
  ] as const)("con %s hay por dónde seguir, y Probar de nuevo solo si puede cambiar algo", async (_, o, dice, sinReintento) => {
    const m = await montar(o as Parameters<typeof montar>[0]);
    await vi.waitFor(() => expect(mensaje(m)).toBe(t(dice)));
    const ir = q<HTMLAnchorElement>(m, "eqp-ir");
    expect([ir.hidden, ir.getAttribute("href"), ir.textContent]).toEqual([false, "/", t("confirmarIr")]);
    expect(q<HTMLButtonElement>(m, "eqp-reintentar").hidden).toBe(sinReintento);
  });
  it("con la bandera apagada el registro no está abierto", async () => {
    const m = await montar({ activo: false });
    await vi.waitFor(() => expect(mensaje(m)).toBe(t("eqpSinRegistro")));
    expect(vista(m)).toBe("ninguna");
  });
  it("si la sala no contesta, el error trae un botón para probar de nuevo", async () => {
    let caida = true;
    const m = await montar({ leerPublico: async () => (caida ? { ok: false, motivo: "red" } : { ok: true, config: CONFIG("cupon"), equipos: 0 }) });
    await vi.waitFor(() => expect(mensaje(m)).toBe(t("eqpRed")));
    const b = q<HTMLButtonElement>(m, "eqp-reintentar");
    expect(b.hidden).toBe(false);
    expect(b.textContent).toBe(t("eqpReintentar"));
    // Sin conexión, lo que sigue es probar de nuevo y nada más.
    expect(q(m, "eqp-ir").hidden).toBe(true);
    caida = false;
    b.click();
    // Sin sesión en el celular, lo primero es el equipo (issue 575).
    await vi.waitFor(() => expect(vista(m)).toBe("eqp-datos"));
    expect(q<HTMLButtonElement>(m, "eqp-reintentar").hidden).toBe(true);
  });
  it("«Probar de nuevo» no lanza dos cargas a la vez, y la respuesta que vale es la de esa carga", async () => {
    let llamadas = 0;
    let soltar: () => void = () => undefined;
    const m = await montar({
      leerPublico: async () => {
        llamadas++;
        if (llamadas === 1) return { ok: false, motivo: "red" };
        return new Promise((r) => {
          soltar = () => r({ ok: true, config: CONFIG("cupon"), equipos: 0 });
        }) as never;
      },
    });
    await vi.waitFor(() => expect(mensaje(m)).toBe(t("eqpRed")));
    const b = q<HTMLButtonElement>(m, "eqp-reintentar");
    b.click();
    b.click();
    await vi.waitFor(() => expect(llamadas).toBe(2));
    expect(b.disabled).toBe(true);
    soltar();
    await vi.waitFor(() => expect(vista(m)).toBe("eqp-datos"));
    expect(llamadas).toBe(2);
  });
  it("una sala cerrada, una sala sin armar y una sin red se dicen distinto", async () => {
    const m1 = await montar({ leerPublico: async () => ({ ok: false, motivo: "cerrada" }) });
    await vi.waitFor(() => expect(mensaje(m1)).toBe(t("eqpCerrada")));
    const m2 = await montar({ config: null });
    await vi.waitFor(() => expect(mensaje(m2)).toBe(t("eqpSinRegistro")));
    const m3 = await montar({ leerPublico: async () => ({ ok: false, motivo: "red" }) });
    await vi.waitFor(() => expect(mensaje(m3)).toBe(t("eqpRed")));
  });
  it("mientras busca la cuenta guardada dice Retomando tu cuenta, solo si hay una sesión guardada", async () => {
    for (const guardada of [true, false]) {
      let buscando = false;
      const m = await montar({
        hayCuentaGuardada: () => guardada,
        cuentaRecordada: () => {
          buscando = true;
          return new Promise<string | null>(() => undefined);
        },
      });
      await vi.waitFor(() => expect(buscando).toBe(true));
      // Sin nada guardado no hay nada que retomar: la búsqueda termina enseguida, y el aviso era un parpadeo de más.
      expect(mensaje(m), String(guardada)).toBe(guardada ? t("eqpRetomando") : "");
    }
  });
});

/**
 * Issue 575: quien anota un equipo suele estar en una fila, con el celular. Lo primero que ve es el equipo, no la cuenta.
 * La sala guarda a cada equipo por su cuenta (es la que recibe el cupón), así que el alta sigue llevándola: se pide al
 * tocar Anotar, en el mismo toque, y solo si en este celular no hay una sesión abierta.
 */
describe("primero el equipo", () => {
  it("sin sesión, lo primero es el formulario del equipo, con una línea que dice para qué es la cuenta", async () => {
    for (const l of ["es", "en"] as const) {
      setLang(l);
      const m = await montar({ modo: "cupon" });
      await vi.waitFor(() => expect(vista(m)).toBe("eqp-datos"));
      const porQue = q(m, "eqp-por-que");
      expect(porQue.hidden).toBe(false);
      expect(porQue.textContent).toBe(T[l].eqpPorQue);
      // El botón dice lo que va a pasar: anotar entrando con Google.
      expect(q(m, "eqp-enviar").textContent).toBe(T[l].eqpAnotarConGoogle);
      // Sin cuenta todavía, no hay cuenta que mostrar.
      expect(q(m, "eqp-tu-cuenta").hidden).toBe(true);
      expect(q(m, "eqp-otra-cuenta").hidden).toBe(true);
    }
  });

  it("con sorteo propio el botón dice Pedir participar con Google", async () => {
    const m = await montar({ modo: "sorteo" });
    await vi.waitFor(() => expect(vista(m)).toBe("eqp-datos"));
    expect(q(m, "eqp-enviar").textContent).toBe(t("eqpPedirConGoogle"));
  });

  it("Anotar abre Google en el mismo toque y, al volver, el equipo queda anotado sin otro toque", async () => {
    const g = cuenta();
    let entradas = 0;
    const m = await montar({
      modo: "cupon",
      entrarConGoogle: async () => {
        entradas++;
        return g;
      },
    });
    await vi.waitFor(() => expect(vista(m)).toBe("eqp-datos"));
    await llenar(m);
    await vi.waitFor(() => expect(vista(m)).toBe("eqp-estado"));
    expect(entradas).toBe(1);
    expect(m.altas).toHaveLength(1);
    expect(m.altas[0]?.cuenta).toBe(g);
    expect(await descifrarEquipo(SALA.clave, m.altas[0]?.d ?? "")).toEqual({ nombre: "Los Cóndores", integrantes: ["Ana", "Beto", "Carla"] });
    expect(q(m, "eqp-estado-t").textContent).toBe(t("eqpListo"));
  });

  it("con los nombres mal, no abre Google: primero se arregla el equipo", async () => {
    let entradas = 0;
    const m = await montar({
      entrarConGoogle: async () => {
        entradas++;
        return cuenta();
      },
    });
    await vi.waitFor(() => expect(vista(m)).toBe("eqp-datos"));
    await llenar(m, "Equipo", ["Ana"]);
    expect(mensaje(m)).toBe(t("eqpErrPocos"));
    expect(entradas).toBe(0);
    expect(m.altas).toEqual([]);
  });

  it("si un Salir de este navegador espera a otra pestaña, no dice que Google falló: dice que hay que esperar", async () => {
    const m = await montar({
      modo: "cupon",
      entrarConGoogle: async () => {
        throw new Error("salir-pendiente");
      },
    });
    await vi.waitFor(() => expect(vista(m)).toBe("eqp-datos"));
    await llenar(m);
    await vi.waitFor(() => expect(mensaje(m)).toBe(t("eqpEsperaOtraPestana")));
    expect(mensaje(m)).not.toBe(t("eqpErrGoogle"));
    expect(q<HTMLButtonElement>(m, "eqp-enviar").disabled).toBe(false);
  });

  it("si Google no deja entrar, lo dice, los nombres quedan escritos y se puede volver a tocar", async () => {
    let motivo: string | null = "popup-closed";
    const g = cuenta();
    const m = await montar({
      modo: "cupon",
      entrarConGoogle: async () => {
        if (motivo) throw new Error(motivo);
        return g;
      },
    });
    await vi.waitFor(() => expect(vista(m)).toBe("eqp-datos"));
    await llenar(m);
    await vi.waitFor(() => expect(mensaje(m)).toBe(t("eqpErrCerroVentana")));
    expect(vista(m)).toBe("eqp-datos");
    expect(q<HTMLInputElement>(m, "eqp-nombre").value).toBe("Los Cóndores");
    const b = q<HTMLButtonElement>(m, "eqp-enviar");
    expect(b.disabled).toBe(false);
    expect(b.textContent).toBe(t("eqpAnotarConGoogle"));
    motivo = null;
    q<HTMLFormElement>(m, "eqp-form").requestSubmit();
    await vi.waitFor(() => expect(m.altas).toHaveLength(1));
    expect(m.altas[0]?.cuenta).toBe(g);
  });

  it("mientras se entra con Google, otro toque no abre otra entrada ni anota dos veces", async () => {
    let soltar: (c: string) => void = () => undefined;
    let entradas = 0;
    const m = await montar({
      modo: "cupon",
      entrarConGoogle: () => {
        entradas++;
        return new Promise<string>((r) => (soltar = r));
      },
    });
    await vi.waitFor(() => expect(vista(m)).toBe("eqp-datos"));
    await llenar(m);
    await vi.waitFor(() => expect(entradas).toBe(1));
    expect(q<HTMLButtonElement>(m, "eqp-enviar").disabled).toBe(true);
    q<HTMLFormElement>(m, "eqp-form").requestSubmit();
    soltar(cuenta());
    await vi.waitFor(() => expect(vista(m)).toBe("eqp-estado"));
    expect(entradas).toBe(1);
    expect(m.altas).toHaveLength(1);
  });

  it("desde el navegador de una app, en una sala que pide la cuenta, Anotar lleva a abrir la página en el del teléfono y lo escrito queda", async () => {
    const m = await montar({ modo: "cupon", hayGoogle: false, enApp: true });
    await vi.waitFor(() => expect(vista(m)).toBe("eqp-datos"));
    expect(q(m, "eqp-enviar").textContent).toBe(t("eqpAnotar"));
    await llenar(m);
    await vi.waitFor(() => expect(vista(m)).toBe("eqp-cuenta"));
    expect(q(m, "eqp-en-app").hidden).toBe(false);
    expect(q(m, "eqp-abrir-afuera").hidden).toBe(false);
    q<HTMLButtonElement>(m, "eqp-volver-cuenta").click();
    expect(q<HTMLInputElement>(m, "eqp-nombre").value).toBe("Los Cóndores");
    expect(m.altas).toEqual([]);
  });

  it("nadie escribe ni pega la dirección de una cuenta, y no se nombra una cuenta de otra app", () => {
    const pagina = new DOMParser().parseFromString(html, "text/html");
    expect([...pagina.querySelectorAll("input")].map((x) => x.id)).toEqual(["eqp-nombre", "eqp-i0", "eqp-i1", "eqp-i2", "eqp-i3", "eqp-i4"]);
    expect(pagina.body.textContent).not.toMatch(/Stellar|direcci[oó]n de tu cuenta|billetera/i);
    for (const l of ["es", "en"] as const) for (const [k, v] of Object.entries(T[l])) if (/^eqp[A-Z]/.test(k) && typeof v === "string") expect(v, `${l} ${k}`).not.toMatch(/Stellar|empieza con G|starts with G|wallet|billetera|account address/i);
  });

  it("con la sesión abierta en este celular no hay ningún paso de más: Anotar manda el equipo", async () => {
    const g = cuenta();
    let entradas = 0;
    const m = await montar({
      modo: "cupon",
      cuentaRecordada: async () => g,
      entrarConGoogle: async () => {
        entradas++;
        return cuenta();
      },
    });
    await vi.waitFor(() => expect(vista(m)).toBe("eqp-datos"));
    expect(q(m, "eqp-por-que").hidden).toBe(true);
    expect(q(m, "eqp-enviar").textContent).toBe(t("eqpAnotar"));
    await llenar(m);
    await vi.waitFor(() => expect(vista(m)).toBe("eqp-estado"));
    expect(entradas).toBe(0);
    expect(m.altas[0]?.cuenta).toBe(g);
  });

  it("si la cuenta con que entra ya tiene su equipo en la sala, muestra ese equipo y no anota otro encima", async () => {
    const g = cuenta();
    const m = await montar({ modo: "cupon", estado: "aceptado", entrarConGoogle: async () => g });
    await vi.waitFor(() => expect(vista(m)).toBe("eqp-datos"));
    await llenar(m);
    await vi.waitFor(() => expect(vista(m)).toBe("eqp-estado"));
    expect(m.altas).toEqual([]);
  });
});

describe("tu cuenta", () => {
  /** A la pantalla de la cuenta se llega desde el equipo, con Usar otra cuenta. */
  async function hastaLaCuenta(m: Mundo): Promise<void> {
    await vi.waitFor(() => expect(vista(m)).toBe("eqp-datos"));
    q<HTMLButtonElement>(m, "eqp-otra-cuenta").click();
    expect(vista(m)).toBe("eqp-cuenta");
  }

  it("la pantalla de la cuenta dice para qué es: la que recibe el cupón y cobra el premio", async () => {
    const m = await montar({ cuentaRecordada: async () => cuenta() });
    await hastaLaCuenta(m);
    expect(m.raiz.querySelector("#eqp-cuenta p")?.textContent).toBe(T.es.eqpCuentaB);
    expect(q<HTMLButtonElement>(m, "eqp-google").hidden).toBe(false);
  });
  it("entrar con Google desde la cuenta vuelve al equipo, sin anotarlo solo", async () => {
    const g = cuenta();
    const m = await montar({ cuentaRecordada: async () => cuenta(), entrarConGoogle: async () => g });
    await hastaLaCuenta(m);
    q<HTMLButtonElement>(m, "eqp-google").click();
    await vi.waitFor(() => expect(vista(m)).toBe("eqp-datos"));
    expect(q(m, "eqp-tu-cuenta").textContent).toContain(`${g.slice(0, 4)}…${g.slice(-4)}`);
    expect(m.altas).toEqual([]);
  });
  it("la ventana bloqueada o cerrada se dice, y se puede volver a intentar", async () => {
    let motivo = "popup-blocked";
    const m = await montar({
      cuentaRecordada: async () => cuenta(),
      entrarConGoogle: async () => {
        throw new Error(motivo);
      },
    });
    await hastaLaCuenta(m);
    q<HTMLButtonElement>(m, "eqp-google").click();
    await vi.waitFor(() => expect(mensaje(m)).toBe(t("eqpErrVentana")));
    motivo = "popup-closed";
    q<HTMLButtonElement>(m, "eqp-google").click();
    await vi.waitFor(() => expect(mensaje(m)).toBe(t("eqpErrCerroVentana")));
    motivo = "otra";
    q<HTMLButtonElement>(m, "eqp-google").click();
    await vi.waitFor(() => expect(mensaje(m)).toBe(t("eqpErrGoogle")));
    expect(q<HTMLButtonElement>(m, "eqp-google").disabled).toBe(false);
  });
  it("en el navegador de una app, el aviso dice que Google no deja entrar y que se abra en el navegador del teléfono, en los dos idiomas", async () => {
    for (const l of ["es", "en"] as const) {
      setLang(l);
      const m = await montar({ enApp: true, hayGoogle: false });
      await vi.waitFor(() => expect(vista(m)).toBe("eqp-datos"));
      await llenar(m);
      await vi.waitFor(() => expect(vista(m)).toBe("eqp-cuenta"));
      const aviso = q(m, "eqp-en-app");
      expect(aviso.hidden).toBe(false);
      expect(aviso.textContent).toBe(T[l].eqpEnApp);
      expect(q<HTMLButtonElement>(m, "eqp-google").hidden).toBe(true);
      expect(q<HTMLButtonElement>(m, "eqp-volver-cuenta").hidden).toBe(false);
    }
  });
  it("en el navegador de una app, debajo del aviso va Abrir en el navegador, con su icono, que abre esta página afuera en un toque", async () => {
    const idas: string[] = [];
    const copias: string[] = [];
    const abrir = {
      ua: "Mozilla/5.0 (Linux; Android 14; SM-A546E; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/125.0.0.0 Mobile Safari/537.36 Instagram 330.0.0.40.92 Android",
      ir: (enlace: string) => void idas.push(enlace),
      copiar: async (texto: string) => {
        copias.push(texto);
        return true;
      },
      seFue: async () => false,
    };
    const m = await montar({ enApp: true, hayGoogle: false, abrir });
    await vi.waitFor(() => expect(vista(m)).toBe("eqp-datos"));
    // El idioma cambia antes de llegar a la cuenta: el botón se escribe de nuevo con el resto de la página.
    setLang("en");
    await llenar(m);
    await vi.waitFor(() => expect(vista(m)).toBe("eqp-cuenta"));
    const b = q<HTMLButtonElement>(m, "eqp-abrir-afuera");
    expect(q(m, "eqp-en-app").nextElementSibling).toBe(b);
    expect(b.textContent).toBe("Open in browser");
    expect(b.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
    // Lleva la dirección de esta página, que trae al equipo. La de la prueba no es https: el ayudante no la abre afuera y la copia
    // (abrirla en Chrome, con su intent, lo prueban `src/ui/abrir-afuera.test.ts` y las entradas de la campaña).
    b.click();
    // El botón contesta en el mismo toque, sin esperar al otro navegador.
    expect(b.textContent).toBe("Opening the browser...");
    expect(q(m, "eqp-abrir-estado").textContent).toBe("Opening the browser...");
    await vi.waitFor(() => expect(copias).toEqual([location.href]));
    expect(idas).toEqual([]);
    const estado = q(m, "eqp-abrir-estado");
    expect(estado.getAttribute("role")).toBe("status");
    await vi.waitFor(() => expect(estado.textContent).toBe("Done, copied. Paste it in Chrome or Safari."));
  });
  it("sin navegador de app, no hay Abrir en el navegador", async () => {
    const m = await montar({ enApp: false, cuentaRecordada: async () => cuenta() });
    await hastaLaCuenta(m);
    expect(q(m, "eqp-abrir-afuera")).toBeNull();
  });
  it("sin navegador de app, el aviso no aparece", async () => {
    const m = await montar({ enApp: false, cuentaRecordada: async () => cuenta() });
    await hastaLaCuenta(m);
    expect(q(m, "eqp-en-app").hidden).toBe(true);
  });
  it("sin Google en este sitio el equipo no lo promete: se anota igual, y no se ofrece poner una cuenta que no hay cómo conseguir", async () => {
    const m = await montar({ hayGoogle: false, sinCuenta: true, modo: "cupon" });
    await vi.waitFor(() => expect(vista(m)).toBe("eqp-datos"));
    await llenar(m);
    await vi.waitFor(() => expect(vista(m)).toBe("eqp-estado"));
    expect(m.altas).toHaveLength(1);
    expect(q(m, "eqp-poner").hidden).toBe(true);
    expect(q(m, "eqp-estado-b").textContent).toBe(t("eqpFaltaCuentaSinGoogleB"));
  });
  it("una cuenta que el navegador ya recuerda salta ese paso", async () => {
    const m = await montar({ cuentaRecordada: async () => cuenta() });
    await vi.waitFor(() => expect(vista(m)).toBe("eqp-datos"));
    expect(q(m, "eqp-tu-cuenta").hidden).toBe(false);
  });
});

describe("anotar al equipo", () => {
  async function hastaElFormulario(o: Parameters<typeof montar>[0] = {}): Promise<{ m: Mundo; g: string }> {
    const g = cuenta();
    const m = await montar({ cuentaRecordada: async () => g, ...o });
    await vi.waitFor(() => expect(vista(m)).toBe("eqp-datos"));
    return { m, g };
  }

  it("el botón dice 'Anotar al equipo' en el modo de reserva y 'Pedir participar' con sorteo propio", async () => {
    expect(q((await hastaElFormulario({ modo: "cupon" })).m, "eqp-enviar").textContent).toBe(t("eqpAnotar"));
    expect(q((await hastaElFormulario({ modo: "sorteo" })).m, "eqp-enviar").textContent).toBe(t("eqpPedir"));
  });

  it("la cuenta viaja en claro y los nombres cifrados con la clave del QR: la sala no los puede leer", async () => {
    const { m, g } = await hastaElFormulario({ modo: "cupon" });
    await llenar(m);
    await vi.waitFor(() => expect(m.altas).toHaveLength(1));
    const alta = m.altas[0] as { cuenta: string; d: string };
    expect(alta.cuenta).toBe(g);
    // El texto que viaja es solo cifrado: ningún espacio, comilla, llave ni tilde de los nombres en claro. Buscar los nombres
    // sueltos fallaba al azar, porque el cifrado en base64url a veces trae "Ana" o "Beto" por casualidad.
    expect(alta.d).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(await descifrarEquipo(SALA.clave, alta.d)).toEqual({ nombre: "Los Cóndores", integrantes: ["Ana", "Beto", "Carla"] });
    expect(await descifrarEquipo(generarClave(), alta.d)).toBeNull();
  });

  it("modo de reserva: 'Tu equipo quedó anotado. Tu cupón llega a tu cuenta cuando quien organiza los reparta'", async () => {
    const { m } = await hastaElFormulario({ modo: "cupon" });
    await llenar(m);
    await vi.waitFor(() => expect(vista(m)).toBe("eqp-estado"));
    expect(q(m, "eqp-estado-t").textContent).toBe("Tu equipo quedó anotado");
    expect(q(m, "eqp-estado-b").textContent).toBe("Tu cupón llega a tu cuenta cuando quien organiza los reparta.");
    expect(q<HTMLButtonElement>(m, "eqp-sorteo").hidden).toBe(true);
  });

  it("el título acompaña el punto del equipo: anotado y con cupón", async () => {
    const { m } = await hastaElFormulario({ modo: "cupon" });
    expect(m.raiz.querySelector("h1")?.textContent).toBe(t("eqpTitulo"));
    await llenar(m);
    await vi.waitFor(() => expect(vista(m)).toBe("eqp-estado"));
    expect(m.raiz.querySelector("h1")?.textContent).toBe(t("eqpListo"));
    // Se lee una sola vez: el de la tarjeta dice lo mismo y no se ve.
    expect([...m.raiz.querySelectorAll<HTMLElement>("h1, h2")].filter((x) => !x.closest("[hidden]") && x.textContent === t("eqpListo"))).toHaveLength(1);
    m.sala.estado = "cupon";
    m.reloj.f();
    await vi.waitFor(() => expect(m.raiz.querySelector("h1")?.textContent).toBe(t("eqpCuponT")));
  });

  it("con sorteo propio queda como solicitud: 'Pedimos participar'", async () => {
    const { m } = await hastaElFormulario({ modo: "sorteo" });
    await llenar(m);
    await vi.waitFor(() => expect(vista(m)).toBe("eqp-estado"));
    expect(q(m, "eqp-estado-t").textContent).toBe(t("eqpSolicitud"));
    expect(q<HTMLButtonElement>(m, "eqp-sorteo").hidden).toBe(true);
  });

  it("pide un nombre, al menos dos integrantes y nada de enlaces; no manda nada hasta que esté bien", async () => {
    const { m } = await hastaElFormulario();
    await llenar(m, " ", ["Ana", "Beto"]);
    expect(mensaje(m)).toBe(t("eqpErrNombre"));
    await llenar(m, "Equipo", ["Ana"]);
    expect(mensaje(m)).toBe(t("eqpErrPocos"));
    await llenar(m, "Equipo", ["Ana", "ana", " "]);
    expect(mensaje(m)).toBe(t("eqpErrRepetido"));
    await llenar(m, "Mirá tinkazo.app", ["Ana", "Beto"]);
    expect(mensaje(m)).toBe(t("eqpErrEnlace"));
    await llenar(m, "x".repeat(40), ["y".repeat(31), "Beto"]);
    expect(mensaje(m)).toBe(t("eqpErrLargoDeUno"));
    expect(m.altas).toEqual([]);
  });

  it("el campo no corta un nombre largo en silencio: entra entero y se dice que es demasiado largo", async () => {
    const { m } = await hastaElFormulario();
    // El navegador descarta lo que pasa del tope del campo sin decir nada.
    expect(["eqp-nombre", ...Array.from({ length: 5 }, (_, i) => `eqp-i${i}`)].map((id) => q<HTMLInputElement>(m, id).maxLength).filter((x) => x < 200)).toEqual([]);
  });

  it("lo que contesta la sala se traduce", async () => {
    for (const [motivo, clave] of [
      ["llena", "eqpErrLlena"],
      ["rapido", "eqpErrRapido"],
      ["red", "eqpRed"],
      ["forma", "eqpErrOtro"],
    ] as const) {
      const { m } = await hastaElFormulario({ anotar: async () => ({ ok: false, motivo }) });
      await llenar(m);
      await vi.waitFor(() => expect(mensaje(m)).toBe(t(clave)));
      expect(vista(m)).toBe("eqp-datos");
      expect(q<HTMLButtonElement>(m, "eqp-enviar").disabled).toBe(false);
    }
  });

  it("si el registro cierra mientras se escribe, no queda un formulario que ya no anota: hay por dónde seguir", async () => {
    for (const [motivo, dice, sinReintento] of [["cerrada", "eqpCerrada", true], ["sin-registro", "eqpSinRegistro", false]] as const) {
      const { m } = await hastaElFormulario({ anotar: async () => ({ ok: false, motivo }) });
      const aLaVista = vi.fn();
      q(m, "eqp-msg").scrollIntoView = aLaVista;
      await llenar(m);
      await vi.waitFor(() => expect(mensaje(m)).toBe(t(dice)));
      expect(vista(m)).toBe("ninguna");
      // Quien tocó estaba abajo, en el botón: la respuesta se trae a la vista.
      expect(aLaVista).toHaveBeenLastCalledWith({ block: "center" });
      const ir = q<HTMLAnchorElement>(m, "eqp-ir"), otra = q<HTMLButtonElement>(m, "eqp-reintentar");
      expect([ir.hidden, ir.getAttribute("href"), otra.hidden]).toEqual([false, "/", sinReintento]);
      if (sinReintento) continue;
      // Si vuelve a abrir, lo escrito sigue ahí.
      otra.click();
      await vi.waitFor(() => expect(vista(m)).toBe("eqp-datos"));
      expect(q<HTMLInputElement>(m, "eqp-nombre").value).not.toBe("");
    }
  });

  it("manda la llave de este celular, y al recargar la página corrige los datos con la misma", async () => {
    const { m, g } = await hastaElFormulario({ modo: "cupon" });
    await llenar(m);
    await vi.waitFor(() => expect(m.altas).toHaveLength(1));
    const llave = m.altas[0]?.llave;
    expect(llave).toMatch(/^[A-Za-z0-9_-]{22,}$/);
    const otra = await montar({ cuentaRecordada: async () => g, modo: "cupon", estado: "aceptado", local: m.deps.local });
    await vi.waitFor(() => expect(vista(otra)).toBe("eqp-estado"));
    q<HTMLButtonElement>(otra, "eqp-cambiar").click();
    await llenar(otra, "Los Cóndores Andinos");
    await vi.waitFor(() => expect(otra.altas).toHaveLength(1));
    expect(otra.altas[0]?.llave).toBe(llave);
  });

  it("si la cuenta ya está anotada desde otro celular, lo dice en llano; y el tope de la red también", async () => {
    for (const [motivo, clave] of [
      ["ajena", "eqpErrAjena"],
      ["cupo-conexion", "eqpErrCupoConexion"],
    ] as const) {
      const { m } = await hastaElFormulario({ anotar: async () => ({ ok: false, motivo }) });
      await llenar(m);
      await vi.waitFor(() => expect(mensaje(m)).toBe(t(clave)));
      expect(vista(m)).toBe("eqp-datos");
      expect(q<HTMLButtonElement>(m, "eqp-enviar").disabled).toBe(false);
    }
    expect(T.es.eqpErrAjena).toBe("Esta cuenta ya está anotada desde otro celular. Pedile a quien organiza que la quite de la lista y volvé a anotarte.");
  });

  it("si la sala ya conoce a este equipo (por ejemplo, desde otro celular), va directo al estado", async () => {
    const g = cuenta();
    const m = await montar({ cuentaRecordada: async () => g, estado: "aceptado", modo: "sorteo" });
    await vi.waitFor(() => expect(vista(m)).toBe("eqp-estado"));
    expect(q(m, "eqp-estado-t").textContent).toBe(t("eqpAceptadoT"));
  });
});

describe("el camino con sorteo propio", () => {
  async function anotado(): Promise<{ m: Mundo; g: string }> {
    const g = cuenta();
    const m = await montar({ cuentaRecordada: async () => g, modo: "sorteo" });
    await vi.waitFor(() => expect(vista(m)).toBe("eqp-datos"));
    await llenar(m);
    await vi.waitFor(() => expect(vista(m)).toBe("eqp-estado"));
    return { m, g };
  }

  it("cuando lo aceptan: 'Hacé tu primer sorteo con Tinkazo' y 'Para entrar al sorteo del evento, tu equipo hace primero un sorteo con Tinkazo. Es gratis.'", async () => {
    const { m } = await anotado();
    m.sala.estado = "aceptado";
    m.reloj.f();
    await vi.waitFor(() => expect(q(m, "eqp-estado-t").textContent).toBe("Hacé tu primer sorteo con Tinkazo"));
    expect(q(m, "eqp-estado-b").textContent).toBe("Para entrar al sorteo del evento, tu equipo hace primero un sorteo con Tinkazo. Es gratis.");
    expect(q<HTMLButtonElement>(m, "eqp-sorteo").hidden).toBe(false);
    expect(q<HTMLButtonElement>(m, "eqp-sorteo").textContent).toBe(t("eqpHacerSorteo"));
  });

  it("el botón deja la lista con los integrantes y el premio '¿Quién presenta primero?' (editable) y abre el sorteo", async () => {
    const { m } = await anotado();
    m.sala.estado = "aceptado";
    m.reloj.f();
    await vi.waitFor(() => expect(q<HTMLButtonElement>(m, "eqp-sorteo").hidden).toBe(false));
    q<HTMLButtonElement>(m, "eqp-sorteo").click();
    expect(JSON.parse(m.deps.sesion.getItem("tinkazo.borrador") ?? "{}")).toEqual({ texto: "Ana\nBeto\nCarla", premio: "¿Quién presenta primero?", nw: "1" });
    expect(m.deps.sesion.getItem("tinkazo.abrir")).toBe("app");
    expect(m.fuera.destino).toBe("/#sortear");
  });

  it("al volver con su sorteo ya sellado en este navegador: 'Listo: tu equipo ya sorteó', con el enlace a su comprobante", async () => {
    const { m, g } = await anotado();
    m.sala.estado = "aceptado";
    m.deps.local.setItem(
      "tinkazo.history.testnet",
      JSON.stringify([{ organizer: g, id: "7", sealedAt: 100, proof: "https://tinkazo.app/verificar.html#abc" }]),
    );
    m.reloj.f();
    await vi.waitFor(() => expect(q(m, "eqp-estado-t").textContent).toBe("Listo: tu equipo ya sorteó"));
    const enlace = q<HTMLAnchorElement>(m, "eqp-comprobante");
    expect(enlace.hidden).toBe(false);
    expect(enlace.getAttribute("href")).toBe("https://tinkazo.app/verificar.html#abc");
    expect(q<HTMLButtonElement>(m, "eqp-sorteo").hidden).toBe(true);
  });

  it("con premios de ese sorteo por ver no lleva a su comprobante, que los dice todos: lleva a Mis sorteos, donde está su show", async () => {
    const { m, g } = await anotado();
    m.sala.estado = "aceptado";
    const tres = { organizer: g, id: "7", listHash: "ab".repeat(32), count: 5, numWinners: 3, round: 4242, sealedAt: 100, prize: "1.er premio: Bici, 2.º premio: Termo, 3.er premio: Libro", winners: ["Ana", "Beto", "Nora"], proof: "https://tinkazo.app/verificar.html#abc" };
    const guardar = (vistos: number): void => m.deps.local.setItem("tinkazo.history.testnet", JSON.stringify([{ ...tres, vistos }]));
    guardar(1);
    m.reloj.f();
    await vi.waitFor(() => expect(q(m, "eqp-estado-t").textContent).toBe("Listo: tu equipo ya sorteó"));
    const enlace = q<HTMLAnchorElement>(m, "eqp-comprobante");
    expect([enlace.getAttribute("href"), enlace.textContent]).toEqual(["/#mis-sorteos", "Ver el show de tu sorteo"]);
    // Con los tres vistos, el comprobante de siempre.
    guardar(3);
    m.reloj.f();
    await vi.waitFor(() => expect(enlace.getAttribute("href")).toBe("https://tinkazo.app/verificar.html#abc"));
    expect(enlace.textContent).toBe(t("eqpVerComprobante"));
  });

  it("cuando quien organiza lo marca como 'ya sorteó' sin comprobante local, el enlace lleva a Mis sorteos", async () => {
    const { m } = await anotado();
    m.sala.estado = "sorteo";
    m.reloj.f();
    await vi.waitFor(() => expect(q(m, "eqp-estado-t").textContent).toBe(t("eqpSorteoT")));
    expect(q<HTMLAnchorElement>(m, "eqp-comprobante").getAttribute("href")).toBe("/#mis-sorteos");
  });

  it("cuando llega el cupón: 'Tu cupón llegó' y deja de preguntar", async () => {
    const { m } = await anotado();
    m.sala.estado = "cupon";
    m.reloj.f();
    await vi.waitFor(() => expect(q(m, "eqp-estado-t").textContent).toBe(t("eqpCuponT")));
    expect(m.reloj.parado).toBe(true);
  });

  it("si quien organiza lo quitó de la lista, lo dice y deja anotarlo otra vez", async () => {
    const { m } = await anotado();
    m.sala.estado = null;
    m.reloj.f();
    await vi.waitFor(() => expect(vista(m)).toBe("eqp-datos"));
    expect(mensaje(m)).toBe(t("eqpQuitado"));
  });

  /** Lo que se puede tocar en la pantalla del equipo, y la salida de abajo. */
  const quedan = (m: Mundo): string[] => [...m.raiz.querySelectorAll<HTMLElement>("#eqp-estado button, #eqp-estado a, #eqp-reintentar, #eqp-ir")].filter((x) => !x.closest("[hidden]")).map((x) => x.id || (x.textContent ?? ""));
  const cierra = (m: Mundo): void => {
    m.sala.estado = null;
    m.deps.leerPublico = async () => ({ ok: false, motivo: "cerrada" });
    m.reloj.f();
  };
  const leido = (m: Mundo): (string | null)[] => [q(m, "eqp-estado-t").textContent, q(m, "eqp-estado-b").textContent];

  it("si el registro entero terminó no dice que lo quitaron: el equipo sigue a la vista y deja de preguntar", async () => {
    const { m } = await anotado();
    m.sala.estado = null;
    // Sin saberlo todavía, no se dice nada.
    let contesta: Awaited<ReturnType<DepsDelRegistro["leerPublico"]>> = { ok: false, motivo: "red" };
    m.deps.leerPublico = async () => contesta;
    m.reloj.f();
    await new Promise((r) => setTimeout(r, 0));
    expect([vista(m), mensaje(m), m.reloj.parado]).toEqual(["eqp-estado", "", false]);
    contesta = { ok: false, motivo: "cerrada" };
    m.reloj.f();
    await vi.waitFor(() => expect(leido(m)).toEqual([t("eqpSolicitud"), t("eqpTermino")]));
    expect([vista(m), m.reloj.parado, mensaje(m)]).toEqual(["eqp-estado", true, ""]);
    // Lo que queda es salir: lo demás llevaba a un registro que ya no está.
    expect(quedan(m)).toEqual(["eqp-ir"]);
    expect([document.activeElement?.tagName, document.activeElement?.textContent]).toEqual(["H1", t("eqpSolicitud")]);
  });

  it("al terminar el registro, a un equipo sin cuenta no le pide que la ponga ni le ofrece anotar a otro", async () => {
    for (const modo of ["cupon", "sorteo"] as const) {
      const m = await montar({ modo, sinCuenta: true, compartir: () => undefined });
      await vi.waitFor(() => expect(vista(m)).toBe("eqp-datos"));
      await llenar(m);
      await vi.waitFor(() => expect(vista(m)).toBe("eqp-estado"));
      // Con otro equipo de este celular esperando su cuenta, tampoco.
      q<HTMLButtonElement>(m, "eqp-otro").click();
      await llenar(m, "Los Cuervos");
      await vi.waitFor(() => expect(quedan(m)).toEqual(["eqp-poner", "eqp-compartir", t("eqpVerOtro").replace("{nombre}", "Los Cóndores"), "eqp-cambiar", "eqp-otro"]));
      cierra(m);
      await vi.waitFor(() => expect(leido(m)).toEqual([t(modo === "sorteo" ? "eqpSolicitud" : "eqpListo"), t("eqpTermino")]));
      expect(quedan(m)).toEqual(["eqp-ir"]);
    }
  });

  it("si terminó mientras elegía su cuenta, se lo dice igual, y cerrar la ventana de Google no le pide probar otra vez", async () => {
    const ventanas: { entrar: (c: string) => void; cerrarla: (e: Error) => void }[] = [];
    const m = await montar({ modo: "cupon", sinCuenta: true, entrarConGoogle: () => new Promise((entrar, cerrarla) => void ventanas.push({ entrar, cerrarla })) });
    await vi.waitFor(() => expect(vista(m)).toBe("eqp-datos"));
    await llenar(m);
    await vi.waitFor(() => expect(vista(m)).toBe("eqp-estado"));
    q<HTMLButtonElement>(m, "eqp-poner").click();
    await vi.waitFor(() => expect(ventanas).toHaveLength(1));
    m.deps.anotar = async () => ({ ok: false, motivo: "cerrada" });
    ventanas[0]?.entrar(cuenta());
    await vi.waitFor(() => expect(leido(m)).toEqual([t("eqpListo"), t("eqpTermino")]));
    expect([quedan(m), mensaje(m), m.reloj.parado]).toEqual([["eqp-ir"], "", true]);

    const otro = await montar({ modo: "cupon", sinCuenta: true, entrarConGoogle: m.deps.entrarConGoogle });
    await vi.waitFor(() => expect(vista(otro)).toBe("eqp-datos"));
    await llenar(otro);
    await vi.waitFor(() => expect(vista(otro)).toBe("eqp-estado"));
    q<HTMLButtonElement>(otro, "eqp-poner").click();
    await vi.waitFor(() => expect(ventanas).toHaveLength(2));
    cierra(otro);
    await vi.waitFor(() => expect(quedan(otro)).toEqual(["eqp-ir"]));
    ventanas[1]?.cerrarla(new Error("popup-closed"));
    await vi.waitFor(() => expect(q<HTMLButtonElement>(otro, "eqp-poner").disabled).toBe(false));
    expect([mensaje(otro), quedan(otro)]).toEqual(["", ["eqp-ir"]]);
  });

  it("lo que ya consiguió no se le va: con el cupón lo sigue leyendo, y su comprobante queda a un toque", async () => {
    const { m } = await anotado();
    m.sala.estado = "sorteo";
    m.reloj.f();
    await vi.waitFor(() => expect(q(m, "eqp-estado-t").textContent).toBe(t("eqpSorteoT")));
    cierra(m);
    await vi.waitFor(() => expect(leido(m)).toEqual([t("eqpSorteoT"), t("eqpTermino")]));
    expect(quedan(m)).toEqual(["eqp-comprobante", "eqp-ir"]);
    const g = cuenta(), local = memoria();
    let queda: EstadoEquipo | null = "cupon";
    let volver = (): void => undefined;
    const con = await montar({ cuentaRecordada: async () => g, modo: "cupon", local, leerEstado: async () => (queda ? { n: 1, estado: queda } : null), cada: (f) => ((volver = f), () => undefined) });
    await vi.waitFor(() => expect(q(con, "eqp-estado-t").textContent).toBe(t("eqpCuponT")));
    queda = null;
    con.deps.leerPublico = async () => ({ ok: false, motivo: "cerrada" });
    volver();
    await vi.waitFor(() => expect(quedan(con)).toEqual(["eqp-ir"]));
    expect(leido(con)).toEqual([t("eqpCuponT"), t("eqpCuponB")]);
  });

  it("aceptado y sin haber sorteado, al terminar no le pide hacer un sorteo que ya no sirve", async () => {
    const { m } = await anotado();
    m.sala.estado = "aceptado";
    m.reloj.f();
    await vi.waitFor(() => expect(q<HTMLButtonElement>(m, "eqp-sorteo").hidden).toBe(false));
    cierra(m);
    await vi.waitFor(() => expect(leido(m)).toEqual([t("eqpListo"), t("eqpTermino")]));
    expect(quedan(m)).toEqual(["eqp-ir"]);
  });

  it("no pregunta con la página en segundo plano, y un corte de red no cambia lo que se ve", async () => {
    const { m } = await anotado();
    m.sala.estado = "red";
    m.reloj.f();
    await espera();
    expect(q(m, "eqp-estado-t").textContent).toBe(t("eqpSolicitud"));
    expect(PREGUNTAR_CADA_MS).toBeGreaterThanOrEqual(10_000);
  });

  it("'Cambiar los nombres del equipo' vuelve al formulario con lo que se había escrito", async () => {
    const { m } = await anotado();
    q<HTMLButtonElement>(m, "eqp-cambiar").click();
    expect(vista(m)).toBe("eqp-datos");
    expect(q<HTMLInputElement>(m, "eqp-nombre").value).toBe("Los Cóndores");
    expect(q<HTMLInputElement>(m, "eqp-i2").value).toBe("Carla");
  });

  it("'Cambiar los nombres' trae lo guardado aunque la página se haya recargado en el medio", async () => {
    const g = cuenta();
    const m = await montar({ cuentaRecordada: async () => g, estado: "aceptado", modo: "cupon" });
    await vi.waitFor(() => expect(vista(m)).toBe("eqp-estado"));
    // Al entrar directo al estado no hay nada en memoria: lo que vale es lo que este celular guardó.
    guardarEquipoLocal({ nombre: "Los Cóndores", integrantes: ["Ana", "Beto", "Carla"], cuenta: g, sala: SALA.id }, m.deps.local);
    q<HTMLButtonElement>(m, "eqp-cambiar").click();
    expect(vista(m)).toBe("eqp-datos");
    expect(q<HTMLInputElement>(m, "eqp-nombre").value).toBe("Los Cóndores");
    expect(q<HTMLInputElement>(m, "eqp-i2").value).toBe("Carla");
  });
});

const espera = (ms = 0): Promise<void> => new Promise((r) => setTimeout(r, ms));

/**
 * La corrección de la cuenta de un equipo (issue #119): la página sabe cuándo es una corrección (llevó la cuenta
 * anterior) y lo dice al servidor; con el cupón ya entregado no se cambia la cuenta; y anotar otro equipo desde
 * este celular es una acción aparte, no el camino de la corrección.
 */
describe("corregir la cuenta y anotar otro equipo", () => {
  it("cambiar la cuenta y anotar otra vez es una corrección: manda la cuenta anterior y la misma llave", async () => {
    const g = cuenta(), g2 = cuenta();
    const m = await montar({ cuentaRecordada: async () => g, entrarConGoogle: async () => g2, modo: "cupon", leerEstado: async () => null });
    await vi.waitFor(() => expect(vista(m)).toBe("eqp-datos"));
    await llenar(m);
    await vi.waitFor(() => expect(m.altas).toHaveLength(1));
    const llave = m.altas[0]?.llave;
    q<HTMLButtonElement>(m, "eqp-cambiar").click();
    q<HTMLButtonElement>(m, "eqp-otra-cuenta").click();
    q<HTMLButtonElement>(m, "eqp-google").click();
    await vi.waitFor(() => expect(vista(m)).toBe("eqp-datos"));
    await llenar(m, "Los Cóndores Andinos");
    await vi.waitFor(() => expect(m.altas).toHaveLength(2));
    expect(m.altas[1]?.cuenta).toBe(g2);
    expect(m.altas[1]?.correccion).toBe(g);
    expect(m.altas[1]?.llave).toBe(llave);
  });

  it("sin haber anotado nada antes, el alta no es corrección", async () => {
    const m = await montar({ cuentaRecordada: async () => cuenta(), modo: "cupon", leerEstado: async () => null });
    await vi.waitFor(() => expect(vista(m)).toBe("eqp-datos"));
    await llenar(m);
    await vi.waitFor(() => expect(m.altas).toHaveLength(1));
    expect(m.altas[0]?.correccion).toBeUndefined();
  });

  it("con el cupón ya entregado, usar otra cuenta queda en la página: lo dice y no entra a la cuenta", async () => {
    const g = cuenta();
    const m = await montar({ cuentaRecordada: async () => g, modo: "cupon", estado: "cupon" });
    await vi.waitFor(() => expect(vista(m)).toBe("eqp-estado"));
    q<HTMLButtonElement>(m, "eqp-cambiar").click();
    q<HTMLButtonElement>(m, "eqp-otra-cuenta").click();
    expect(mensaje(m)).toBe(t("eqpErrCupon"));
    expect(vista(m)).toBe("eqp-datos");
    expect(m.altas).toEqual([]);
  });

  it("aceptado, al cambiar de cuenta vuelve a quedar como solicitud: la página no hereda la aceptación", async () => {
    const g = cuenta();
    const m = await montar({
      cuentaRecordada: async () => g,
      modo: "sorteo",
      estado: "aceptado",
      leerEstado: async (_s, _i, c) => (c === g ? { n: 1, estado: "aceptado" } : null),
    });
    await vi.waitFor(() => expect(vista(m)).toBe("eqp-estado"));
    q<HTMLButtonElement>(m, "eqp-cambiar").click();
    q<HTMLButtonElement>(m, "eqp-otra-cuenta").click();
    q<HTMLButtonElement>(m, "eqp-google").click();
    await vi.waitFor(() => expect(vista(m)).toBe("eqp-datos"));
    await llenar(m, "Otra vez");
    await vi.waitFor(() => expect(m.altas).toHaveLength(1));
    await vi.waitFor(() => expect(q(m, "eqp-estado-t").textContent).toBe(t("eqpSolicitud")));
  });

  it("«Anotar otro equipo» es una acción aparte: va a la cuenta y el siguiente alta no corrección", async () => {
    const g = cuenta(), g2 = cuenta();
    const m = await montar({ cuentaRecordada: async () => g, entrarConGoogle: async () => g2, modo: "cupon", leerEstado: async () => null });
    await vi.waitFor(() => expect(vista(m)).toBe("eqp-datos"));
    await llenar(m);
    await vi.waitFor(() => expect(m.altas).toHaveLength(1));
    q<HTMLButtonElement>(m, "eqp-otro").click();
    expect(vista(m)).toBe("eqp-cuenta");
    q<HTMLButtonElement>(m, "eqp-google").click();
    await vi.waitFor(() => expect(vista(m)).toBe("eqp-datos"));
    await llenar(m, "Los Cuervos");
    await vi.waitFor(() => expect(m.altas).toHaveLength(2));
    expect(m.altas[1]?.cuenta).toBe(g2);
    expect(m.altas[1]?.correccion).toBeUndefined();
  });
});

/**
 * Issue 575, con una sala que acepta equipos sin cuenta: anotarse no pide cuenta, permisos ni Google. El equipo queda
 * anotado con un nombre provisorio y pone su cuenta después, desde la pantalla de su equipo o con su enlace propio.
 */
describe("anotarse sin cuenta", () => {
  const PEND = /^pendiente-[A-Za-z0-9_-]{22}$/;

  it("Anotar no abre Google ni pide cuenta: el equipo queda anotado y la pantalla dice que falta la cuenta", async () => {
    for (const l of ["es", "en"] as const) {
      setLang(l);
      let entradas = 0;
      const m = await montar({
        modo: "cupon",
        sinCuenta: true,
        entrarConGoogle: async () => {
          entradas++;
          return cuenta();
        },
      });
      await vi.waitFor(() => expect(vista(m)).toBe("eqp-datos"));
      expect(q(m, "eqp-enviar").textContent).toBe(T[l].eqpAnotar);
      expect(q(m, "eqp-por-que").hidden).toBe(false);
      expect(q(m, "eqp-por-que").textContent).toBe(T[l].eqpPorQueDespues);
      await llenar(m);
      await vi.waitFor(() => expect(vista(m)).toBe("eqp-estado"));
      expect(entradas).toBe(0);
      expect(m.altas).toHaveLength(1);
      expect(m.altas[0]?.cuenta).toMatch(PEND);
      expect(await descifrarEquipo(SALA.clave, m.altas[0]?.d ?? "")).toEqual({ nombre: "Los Cóndores", integrantes: ["Ana", "Beto", "Carla"] });
      expect(q(m, "eqp-estado-t").textContent).toBe(T[l].eqpListo);
      expect(q(m, "eqp-estado-b").textContent).toBe(T[l].eqpFaltaCuentaB);
      const poner = q<HTMLButtonElement>(m, "eqp-poner");
      expect(poner.hidden).toBe(false);
      expect(poner.textContent).toBe(T[l].eqpPonerCuenta);
      // La dirección de la página queda con el enlace propio del equipo: abrirla en otro navegador trae al equipo.
      expect(m.enlaces.at(-1)).toEqual({ cuenta: m.altas[0]?.cuenta, llave: m.altas[0]?.llave });
    }
  });

  it("con sorteo propio, pedir participar tampoco pide cuenta", async () => {
    const m = await montar({ modo: "sorteo", sinCuenta: true });
    await vi.waitFor(() => expect(vista(m)).toBe("eqp-datos"));
    expect(q(m, "eqp-enviar").textContent).toBe(t("eqpPedir"));
    await llenar(m);
    await vi.waitFor(() => expect(vista(m)).toBe("eqp-estado"));
    expect(m.altas[0]?.cuenta).toMatch(PEND);
    expect(q(m, "eqp-estado-t").textContent).toBe(t("eqpSolicitud"));
    expect(q<HTMLButtonElement>(m, "eqp-sorteo").hidden).toBe(true);
  });

  it("Poner mi cuenta entra con Google y se la pone al mismo equipo, sin mandar los nombres otra vez", async () => {
    const g = cuenta();
    const m = await montar({ modo: "cupon", sinCuenta: true, entrarConGoogle: async () => g });
    await vi.waitFor(() => expect(vista(m)).toBe("eqp-datos"));
    await llenar(m);
    await vi.waitFor(() => expect(vista(m)).toBe("eqp-estado"));
    const p = m.altas[0]?.cuenta;
    q<HTMLButtonElement>(m, "eqp-poner").click();
    await vi.waitFor(() => expect(m.altas).toHaveLength(2));
    expect(m.altas[1]).toEqual({ cuenta: g, d: "", llave: m.altas[0]?.llave, correccion: p });
    await vi.waitFor(() => expect(q<HTMLButtonElement>(m, "eqp-poner").hidden).toBe(true));
    expect(vista(m)).toBe("eqp-estado");
    expect(q(m, "eqp-estado-b").textContent).toBe(t("eqpListoB"));
    // Con la cuenta puesta, la dirección vuelve a ser la del QR.
    expect(m.enlaces.at(-1)).toBeNull();
  });

  it("en el navegador de una app el equipo se anota igual, y Poner mi cuenta lleva a abrir esta página en el navegador del teléfono", async () => {
    const m = await montar({ modo: "cupon", sinCuenta: true, hayGoogle: false, enApp: true });
    await vi.waitFor(() => expect(vista(m)).toBe("eqp-datos"));
    await llenar(m);
    await vi.waitFor(() => expect(vista(m)).toBe("eqp-estado"));
    expect(m.altas[0]?.cuenta).toMatch(PEND);
    expect(q(m, "eqp-poner-b").hidden).toBe(false);
    expect(q(m, "eqp-poner-b").textContent).toBe(t("eqpEnAppEquipo"));
    q<HTMLButtonElement>(m, "eqp-poner").click();
    expect(vista(m)).toBe("eqp-cuenta");
    expect(document.activeElement).toBe(q(m, "eqp-abrir-afuera"));
    // La dirección ya trae al equipo: abrirla afuera lo lleva con ella. Volver deja todo como estaba.
    expect(m.enlaces.at(-1)).toMatchObject({ cuenta: m.altas[0]?.cuenta });
    q<HTMLButtonElement>(m, "eqp-volver-cuenta").click();
    expect(vista(m)).toBe("eqp-estado");
    expect(m.altas).toHaveLength(1);
  });

  it("con la sesión que llega tarde se ofrece poner la cuenta, también donde no se puede entrar", async () => {
    const g = cuenta(), local = memoria(), propio = { cuenta: `pendiente-${"q".repeat(22)}`, llave: "L".repeat(22) };
    let soltar: (c: string) => void = () => undefined;
    const m = await montar({ modo: "cupon", sinCuenta: true, hayGoogle: false, estado: "aceptado", enlacePropio: propio, local, cuentaRecordada: () => new Promise<string>((r) => (soltar = r)) });
    await vi.waitFor(() => expect(vista(m)).toBe("eqp-estado"));
    expect(q(m, "eqp-poner").hidden).toBe(true);
    soltar(g);
    await vi.waitFor(() => expect(q(m, "eqp-poner").hidden).toBe(false));
    q<HTMLButtonElement>(m, "eqp-poner").click();
    await vi.waitFor(() => expect(m.altas[0]?.cuenta).toBe(g));
  });

  it("el enlace propio abre al equipo en otro navegador y le deja poner la cuenta con su llave", async () => {
    const g = cuenta();
    const propio = { cuenta: `pendiente-${"q".repeat(22)}`, llave: "L".repeat(22) };
    const m = await montar({ modo: "cupon", sinCuenta: true, estado: "aceptado", enlacePropio: propio, entrarConGoogle: async () => g });
    await vi.waitFor(() => expect(vista(m)).toBe("eqp-estado"));
    expect(q<HTMLButtonElement>(m, "eqp-poner").hidden).toBe(false);
    q<HTMLButtonElement>(m, "eqp-poner").click();
    await vi.waitFor(() => expect(m.altas).toHaveLength(1));
    expect(m.altas[0]).toEqual({ cuenta: g, d: "", llave: propio.llave, correccion: propio.cuenta });
  });

  it("de vuelta en el mismo celular se ve al equipo sin cuenta aunque haya una sesión abierta, y Poner mi cuenta usa esa sesión sin abrir Google", async () => {
    const g = cuenta();
    let entradas = 0;
    const primera = await montar({ modo: "cupon", sinCuenta: true });
    await vi.waitFor(() => expect(vista(primera)).toBe("eqp-datos"));
    await llenar(primera);
    await vi.waitFor(() => expect(vista(primera)).toBe("eqp-estado"));
    const m = await montar({
      modo: "cupon",
      sinCuenta: true,
      estado: "aceptado",
      local: primera.deps.local,
      cuentaRecordada: async () => g,
      entrarConGoogle: async () => {
        entradas++;
        return cuenta();
      },
    });
    await vi.waitFor(() => expect(vista(m)).toBe("eqp-estado"));
    expect(q<HTMLButtonElement>(m, "eqp-poner").hidden).toBe(false);
    q<HTMLButtonElement>(m, "eqp-poner").click();
    await vi.waitFor(() => expect(m.altas).toHaveLength(1));
    expect(entradas).toBe(0);
    expect(m.altas[0]).toEqual({ cuenta: g, d: "", llave: primera.altas[0]?.llave, correccion: primera.altas[0]?.cuenta });
  });

  it("si quien organiza lo quitó, Poner mi cuenta lo dice y deja anotarlo otra vez", async () => {
    let n = 0;
    const m = await montar({
      modo: "cupon",
      sinCuenta: true,
      anotar: async (_s, _i, c) => (n++ === 0 ? { ok: true, n: 1, estado: "aceptado" } : c ? { ok: false, motivo: "quitado" } : { ok: false, motivo: "forma" }),
    });
    await vi.waitFor(() => expect(vista(m)).toBe("eqp-datos"));
    await llenar(m);
    await vi.waitFor(() => expect(vista(m)).toBe("eqp-estado"));
    q<HTMLButtonElement>(m, "eqp-poner").click();
    await vi.waitFor(() => expect(mensaje(m)).toBe(t("eqpQuitado")));
    expect(vista(m)).toBe("eqp-datos");
  });

  it("un reintento tras un corte usa el mismo nombre provisorio: no se anota dos veces el mismo equipo", async () => {
    let n = 0;
    const altas: string[] = [];
    const m = await montar({
      modo: "cupon",
      sinCuenta: true,
      anotar: async (_s, _i, c) => {
        altas.push(c);
        return n++ === 0 ? { ok: false, motivo: "red" } : { ok: true, n: 1, estado: "aceptado" };
      },
    });
    await vi.waitFor(() => expect(vista(m)).toBe("eqp-datos"));
    await llenar(m);
    await vi.waitFor(() => expect(mensaje(m)).toBe(t("eqpRed")));
    q<HTMLFormElement>(m, "eqp-form").requestSubmit();
    await vi.waitFor(() => expect(vista(m)).toBe("eqp-estado"));
    expect(altas).toHaveLength(2);
    expect(altas[0]).toMatch(PEND);
    expect(altas[1]).toBe(altas[0]);
  });

  it("con dónde compartirlo, el equipo sin cuenta puede mandarse su enlace propio", async () => {
    const m = await montar({ modo: "cupon", sinCuenta: true, compartir: (e) => void m.compartidos.push(e) });
    await vi.waitFor(() => expect(vista(m)).toBe("eqp-datos"));
    await llenar(m);
    await vi.waitFor(() => expect(vista(m)).toBe("eqp-estado"));
    const b = q<HTMLButtonElement>(m, "eqp-compartir");
    expect(b.hidden).toBe(false);
    expect(b.textContent).toBe(t("eqpCompartirEquipo"));
    b.click();
    expect(m.compartidos).toEqual([{ cuenta: m.altas[0]?.cuenta, llave: m.altas[0]?.llave }]);
  });

  it("Anotar otro equipo en una sala que acepta equipos sin cuenta vuelve al formulario vacío, y el siguiente es otro equipo", async () => {
    const m = await montar({ modo: "cupon", sinCuenta: true });
    await vi.waitFor(() => expect(vista(m)).toBe("eqp-datos"));
    await llenar(m);
    await vi.waitFor(() => expect(vista(m)).toBe("eqp-estado"));
    q<HTMLButtonElement>(m, "eqp-otro").click();
    expect(vista(m)).toBe("eqp-datos");
    expect(q<HTMLInputElement>(m, "eqp-nombre").value).toBe("");
    await llenar(m, "Los Cuervos");
    await vi.waitFor(() => expect(m.altas).toHaveLength(2));
    expect(m.altas[1]?.cuenta).toMatch(PEND);
    expect(m.altas[1]?.cuenta).not.toBe(m.altas[0]?.cuenta);
    expect(m.altas[1]?.correccion).toBeUndefined();
  });
});

/** Lo que encontró la revisión del cambio de orden: lo escrito no se pierde, y cada error dice lo que de verdad falló. */
describe("lo escrito no se pierde", () => {
  it("si la cuenta con que entra ya tenía un equipo, lo dice; y Cambiar los nombres trae lo que se había escrito", async () => {
    const g = cuenta();
    const m = await montar({ modo: "cupon", estado: "aceptado", entrarConGoogle: async () => g });
    await vi.waitFor(() => expect(vista(m)).toBe("eqp-datos"));
    await llenar(m, "Las Wawas", ["Ana", "Nora"]);
    await vi.waitFor(() => expect(vista(m)).toBe("eqp-estado"));
    expect(m.altas).toEqual([]);
    expect(mensaje(m)).toBe(t("eqpYaTieneEquipo"));
    q<HTMLButtonElement>(m, "eqp-cambiar").click();
    expect(vista(m)).toBe("eqp-datos");
    expect(q<HTMLInputElement>(m, "eqp-nombre").value).toBe("Las Wawas");
    expect(q<HTMLInputElement>(m, "eqp-i1").value).toBe("Nora");
  });

  it("Usar otra cuenta conserva los nombres escritos", async () => {
    const g = cuenta();
    const m = await montar({ modo: "cupon", cuentaRecordada: async () => g, entrarConGoogle: async () => cuenta(), leerEstado: async () => null });
    await vi.waitFor(() => expect(vista(m)).toBe("eqp-datos"));
    escribir(m, "eqp-nombre", "Las Wawas");
    escribir(m, "eqp-i0", "Ana");
    escribir(m, "eqp-i1", "Nora");
    q<HTMLButtonElement>(m, "eqp-otra-cuenta").click();
    expect(vista(m)).toBe("eqp-cuenta");
    q<HTMLButtonElement>(m, "eqp-google").click();
    await vi.waitFor(() => expect(vista(m)).toBe("eqp-datos"));
    expect(q<HTMLInputElement>(m, "eqp-nombre").value).toBe("Las Wawas");
    expect(q<HTMLInputElement>(m, "eqp-i1").value).toBe("Nora");
  });

  it("si Google deja entrar pero el alta falla, no dice que falló Google", async () => {
    const m = await montar({
      modo: "cupon",
      entrarConGoogle: async () => cuenta(),
      cifrar: async () => {
        throw new Error("sin cifrado en este navegador");
      },
    });
    await vi.waitFor(() => expect(vista(m)).toBe("eqp-datos"));
    await llenar(m);
    await vi.waitFor(() => expect(mensaje(m)).toBe(t("eqpErrOtro")));
    expect(q<HTMLInputElement>(m, "eqp-nombre").value).toBe("Los Cóndores");
    expect(q<HTMLButtonElement>(m, "eqp-enviar").disabled).toBe(false);
  });

  it("desde la pantalla de la cuenta se vuelve al equipo con lo escrito", async () => {
    const m = await montar({ modo: "cupon", hayGoogle: false, enApp: true });
    await vi.waitFor(() => expect(vista(m)).toBe("eqp-datos"));
    await llenar(m);
    await vi.waitFor(() => expect(vista(m)).toBe("eqp-cuenta"));
    const volver = q<HTMLButtonElement>(m, "eqp-volver-cuenta");
    expect(volver.hidden).toBe(false);
    expect(volver.textContent).toBe(t("eqpVolverAlEquipo"));
    volver.click();
    expect(vista(m)).toBe("eqp-datos");
    expect(q<HTMLInputElement>(m, "eqp-nombre").value).toBe("Los Cóndores");
    expect(m.altas).toEqual([]);
  });

  it("Volver después de Anotar otro equipo lleva al formulario vacío, no a un equipo que ya no está", async () => {
    const m = await montar({ modo: "cupon", cuentaRecordada: async () => cuenta(), leerEstado: async () => null });
    await vi.waitFor(() => expect(vista(m)).toBe("eqp-datos"));
    await llenar(m);
    await vi.waitFor(() => expect(vista(m)).toBe("eqp-estado"));
    q<HTMLButtonElement>(m, "eqp-otro").click();
    expect(vista(m)).toBe("eqp-cuenta");
    q<HTMLButtonElement>(m, "eqp-volver-cuenta").click();
    expect(vista(m)).toBe("eqp-datos");
  });

  it("en una sala que todavía pide cuenta, el navegador de una app avisa desde el equipo, antes de escribir", async () => {
    const m = await montar({ modo: "cupon", hayGoogle: false, enApp: true });
    await vi.waitFor(() => expect(vista(m)).toBe("eqp-datos"));
    expect(q(m, "eqp-por-que").hidden).toBe(false);
    expect(q(m, "eqp-por-que").textContent).toBe(t("eqpEnApp"));
  });
});

/**
 * La revisión de anotarse sin cuenta: el equipo pone su cuenta desde otro navegador, un mismo celular anota a varios
 * equipos sin cuenta, y la cuenta de la sesión ya tiene otro equipo. Nada se pierde y nada se anota dos veces.
 */
describe("anotarse sin cuenta, con otro navegador y con varios equipos", () => {
  /** Una sala que recuerda a qué cuenta se movió cada nombre provisorio, como la de verdad. Anota lo que recibe de todos los navegadores. */
  function salaQueMueve(modo: ConfigEquipos["modo"] = "cupon") {
    const altas: Mundo["altas"] = [];
    const filas = new Map<string, EstadoEquipo>();
    const movidos = new Map<string, string>();
    const leer = (c: string): string => (filas.has(c) ? c : (movidos.get(c) ?? c));
    return {
      altas,
      filas,
      movidos,
      anotar: (async (_s: string, _i: string, c: string, d: string, llave: string, _dep: unknown, correccion?: string) => {
        altas.push({ cuenta: c, d, llave, ...(correccion ? { correccion } : {}) });
        const quien = leer(c);
        const desde = correccion ? leer(correccion) : undefined;
        if (desde && desde !== quien && filas.has(desde)) {
          if (filas.has(quien)) return { ok: false, motivo: "ocupada" };
          filas.set(quien, filas.get(desde) as EstadoEquipo);
          filas.delete(desde);
          movidos.set(desde, quien);
        } else if (!filas.has(quien)) {
          if (!d) return { ok: false, motivo: "quitado" };
          filas.set(quien, modo === "sorteo" ? "solicitud" : "aceptado");
        }
        return { ok: true, n: 1, estado: filas.get(quien) as EstadoEquipo, ...(quien !== c ? { cuenta: quien } : {}) };
      }) as DepsDelRegistro["anotar"],
      leerEstado: (async (_s: string, _i: string, c: string) => {
        const quien = leer(c);
        const e = filas.get(quien);
        return e ? { n: 1, estado: e, ...(quien !== c ? { cuenta: quien } : {}) } : null;
      }) as DepsDelRegistro["leerEstado"],
    };
  }

  /** Anota un equipo sin cuenta en un celular y devuelve su nombre provisorio y su llave. */
  async function anotadoSinCuenta(o: Partial<DepsDelRegistro> = {}, nombre = "Los Cóndores"): Promise<{ m: Mundo; sala: ReturnType<typeof salaQueMueve>; p: string; llave: string }> {
    const sala = salaQueMueve();
    const m = await montar({ modo: "cupon", sinCuenta: true, anotar: sala.anotar, leerEstado: sala.leerEstado, ...o });
    await vi.waitFor(() => expect(vista(m)).toBe("eqp-datos"));
    await llenar(m, nombre);
    await vi.waitFor(() => expect(vista(m)).toBe("eqp-estado"));
    const alta = sala.altas.at(-1);
    return { m, sala, p: alta?.cuenta ?? "", llave: alta?.llave ?? "" };
  }

  it("si la cuenta se puso desde otro navegador, este celular la adopta: no dice que lo quitaron ni lo deja anotar otra vez", async () => {
    const { m, sala, p, llave } = await anotadoSinCuenta();
    // En el otro navegador, con el enlace propio, se pone la cuenta.
    const g = cuenta();
    const otro = await montar({ modo: "cupon", sinCuenta: true, anotar: sala.anotar, leerEstado: sala.leerEstado, enlacePropio: { cuenta: p, llave }, entrarConGoogle: async () => g });
    await vi.waitFor(() => expect(q<HTMLButtonElement>(otro, "eqp-poner").hidden).toBe(false));
    q<HTMLButtonElement>(otro, "eqp-poner").click();
    await vi.waitFor(() => expect(q<HTMLButtonElement>(otro, "eqp-poner").hidden).toBe(true));
    expect(sala.filas.has(g)).toBe(true);
    // De vuelta en el celular donde se anotó, la próxima pregunta trae la cuenta.
    m.reloj.f();
    await vi.waitFor(() => expect(q<HTMLButtonElement>(m, "eqp-poner").hidden).toBe(true));
    expect(vista(m)).toBe("eqp-estado");
    expect(mensaje(m)).not.toBe(t("eqpQuitado"));
    expect(q(m, "eqp-estado-b").textContent).toBe(t("eqpListoB"));
    expect(leerEquipoLocal(SALA.id, m.deps.local)).toMatchObject({ cuenta: g, nombre: "Los Cóndores" });
    expect(m.enlaces.at(-1)).toBeNull();
    // Cambiar los nombres manda la cuenta de verdad: no se anota otro equipo con el nombre provisorio.
    q<HTMLButtonElement>(m, "eqp-cambiar").click();
    await llenar(m, "Los Cóndores del Sur");
    await vi.waitFor(() => expect(vista(m)).toBe("eqp-estado"));
    expect(sala.altas.at(-1)?.cuenta).toBe(g);
    expect([...sala.filas.keys()]).toEqual([g]);
  });

  it("al recargar el celular donde se anotó, con la cuenta ya puesta en otro lado, muestra al equipo con su cuenta", async () => {
    const { m, sala, p } = await anotadoSinCuenta();
    const g = cuenta();
    sala.filas.set(g, sala.filas.get(p) as EstadoEquipo);
    sala.filas.delete(p);
    sala.movidos.set(p, g);
    const otra = await montar({ modo: "cupon", sinCuenta: true, anotar: sala.anotar, leerEstado: sala.leerEstado, local: m.deps.local });
    await vi.waitFor(() => expect(vista(otra)).toBe("eqp-estado"));
    expect(mensaje(otra)).not.toBe(t("eqpQuitado"));
    expect(q<HTMLButtonElement>(otra, "eqp-poner").hidden).toBe(true);
    expect(leerEquipoLocal(SALA.id, otra.deps.local)?.cuenta).toBe(g);
  });

  it("Anotar otro equipo no pierde al primero: su pantalla queda a un toque, también al recargar", async () => {
    const { m, sala, p } = await anotadoSinCuenta();
    q<HTMLButtonElement>(m, "eqp-otro").click();
    await llenar(m, "Los Cuervos");
    await vi.waitFor(() => expect(sala.altas).toHaveLength(2));
    await vi.waitFor(() => expect(vista(m)).toBe("eqp-estado"));
    const otros = (mm: Mundo): HTMLButtonElement[] => [...q(mm, "eqp-otros").querySelectorAll<HTMLButtonElement>("button")];
    expect(q(m, "eqp-otros").hidden).toBe(false);
    expect(otros(m).map((b) => b.textContent)).toEqual([t("eqpVerOtro").replace("{nombre}", "Los Cóndores")]);
    // Al recargar sigue ahí.
    const recarga = await montar({ modo: "cupon", sinCuenta: true, anotar: sala.anotar, leerEstado: sala.leerEstado, local: m.deps.local });
    await vi.waitFor(() => expect(vista(recarga)).toBe("eqp-estado"));
    expect(otros(recarga).map((b) => b.textContent)).toEqual([t("eqpVerOtro").replace("{nombre}", "Los Cóndores")]);
    // Un toque lleva al primero, con su Poner mi cuenta y su enlace propio en la dirección.
    otros(recarga)[0]?.click();
    await vi.waitFor(() => expect(recarga.enlaces.at(-1)?.cuenta).toBe(p));
    await vi.waitFor(() => expect(q<HTMLButtonElement>(recarga, "eqp-poner").hidden).toBe(false));
    expect(vista(recarga)).toBe("eqp-estado");
    expect(otros(recarga).map((b) => b.textContent)).toEqual([t("eqpVerOtro").replace("{nombre}", "Los Cuervos")]);
    // Con la cuenta puesta, ese equipo deja de estar entre los que esperan la suya.
    q<HTMLButtonElement>(recarga, "eqp-poner").click();
    await vi.waitFor(() => expect(q<HTMLButtonElement>(recarga, "eqp-poner").hidden).toBe(true));
    expect(sala.altas.at(-1)?.correccion).toBe(p);
    expect(otros(recarga).map((b) => b.textContent)).toEqual([t("eqpVerOtro").replace("{nombre}", "Los Cuervos")]);
  });

  it("si la cuenta de la sesión ya tiene otro equipo, lo dice, no lo pisa y lleva a elegir otra cuenta", async () => {
    const g = cuenta();
    const h = cuenta();
    let entradas = 0;
    const { m, sala, p } = await anotadoSinCuenta();
    sala.filas.set(g, "aceptado");
    const otra = await montar({
      modo: "cupon",
      sinCuenta: true,
      anotar: sala.anotar,
      leerEstado: sala.leerEstado,
      local: m.deps.local,
      cuentaRecordada: async () => g,
      entrarConGoogle: async () => {
        entradas++;
        return h;
      },
    });
    await vi.waitFor(() => expect(q<HTMLButtonElement>(otra, "eqp-poner").hidden).toBe(false));
    q<HTMLButtonElement>(otra, "eqp-poner").click();
    await vi.waitFor(() => expect(mensaje(otra)).toBe(t("eqpErrOcupada")));
    expect(sala.filas.has(p)).toBe(true);
    // La pantalla de la cuenta, con Google: la que llegue se le pone a este equipo.
    expect(vista(otra)).toBe("eqp-cuenta");
    expect(q(otra, "eqp-google").hidden).toBe(false);
    q<HTMLButtonElement>(otra, "eqp-google").click();
    await vi.waitFor(() => expect(entradas).toBe(1));
    await vi.waitFor(() => expect(sala.filas.has(h)).toBe(true));
    expect(sala.filas.has(g)).toBe(true);
    await vi.waitFor(() => expect(vista(otra)).toBe("eqp-estado"));
    expect(q<HTMLButtonElement>(otra, "eqp-poner").hidden).toBe(true);
  });

  it("con el enlace propio en otro navegador y su cuenta puesta, al recargar sin sesión se ve al equipo y se puede corregir con la misma llave", async () => {
    const { sala, p, llave } = await anotadoSinCuenta();
    const g = cuenta();
    const local = memoria();
    // Este navegador ya tenía su propia llave para la sala: la del enlace no la reemplaza, y el equipo sigue con la suya.
    const propia = llaveDelCelular(SALA.id, local);
    const otro = await montar({ modo: "cupon", sinCuenta: true, entrarConGoogle: async () => g, anotar: sala.anotar, leerEstado: sala.leerEstado, enlacePropio: { cuenta: p, llave }, local });
    await vi.waitFor(() => expect(q<HTMLButtonElement>(otro, "eqp-poner").hidden).toBe(false));
    expect(llaveDelCelular(SALA.id, local)).toBe(propia);
    q<HTMLButtonElement>(otro, "eqp-poner").click();
    await vi.waitFor(() => expect(q<HTMLButtonElement>(otro, "eqp-poner").hidden).toBe(true));
    // La recarga ya no trae el enlace propio (la dirección volvió a ser la del QR) ni una sesión: lo recuerda este navegador.
    const recarga = await montar({ modo: "cupon", sinCuenta: true, hayGoogle: false, anotar: sala.anotar, leerEstado: sala.leerEstado, local });
    await vi.waitFor(() => expect(vista(recarga)).toBe("eqp-estado"));
    q<HTMLButtonElement>(recarga, "eqp-cambiar").click();
    await llenar(recarga, "Los Cóndores");
    await vi.waitFor(() => expect(sala.altas).toHaveLength(3));
    expect(sala.altas[2]).toMatchObject({ cuenta: g, llave });
    await vi.waitFor(() => expect(vista(recarga)).toBe("eqp-estado"));
    expect(mensaje(recarga)).not.toBe(t("eqpErrAjena"));
  });

  it("la llave de un enlace propio no queda como la de este navegador: el equipo que se anota después lleva la suya", async () => {
    const { sala, p, llave } = await anotadoSinCuenta();
    const local = memoria();
    const otro = await montar({ modo: "cupon", sinCuenta: true, anotar: sala.anotar, leerEstado: sala.leerEstado, enlacePropio: { cuenta: p, llave }, local });
    await vi.waitFor(() => expect(q<HTMLButtonElement>(otro, "eqp-poner").hidden).toBe(false));
    expect(local.getItem("tinkazo.equipo.llaves") ?? "").not.toContain(llave);
    q<HTMLButtonElement>(otro, "eqp-otro").click();
    await llenar(otro, "Los Cuervos");
    await vi.waitFor(() => expect(sala.altas).toHaveLength(2));
    expect(sala.altas[1]?.llave).not.toBe(llave);
    expect(llaveDelCelular(SALA.id, local)).not.toBe(llave);
  });

  it("si el alta entró pero la respuesta no llegó, al recargar se ve al equipo y no se anota otro", async () => {
    const sala = salaQueMueve();
    let primera = true;
    const anotar: DepsDelRegistro["anotar"] = async (...a) => {
      const r = await sala.anotar(...a);
      if (!primera) return r;
      primera = false;
      return { ok: false, motivo: "red" };
    };
    const m = await montar({ modo: "cupon", sinCuenta: true, anotar, leerEstado: sala.leerEstado });
    await vi.waitFor(() => expect(vista(m)).toBe("eqp-datos"));
    await llenar(m);
    await vi.waitFor(() => expect(mensaje(m)).toBe(t("eqpRed")));
    const recarga = await montar({ modo: "cupon", sinCuenta: true, anotar, leerEstado: sala.leerEstado, local: m.deps.local });
    await vi.waitFor(() => expect(vista(recarga)).toBe("eqp-estado"));
    expect(q<HTMLButtonElement>(recarga, "eqp-poner").hidden).toBe(false);
    expect(recarga.enlaces.at(-1)).toEqual({ cuenta: sala.altas[0]?.cuenta, llave: sala.altas[0]?.llave });
    expect(leerEquipoLocal(SALA.id, recarga.deps.local)).toMatchObject({ cuenta: sala.altas[0]?.cuenta, nombre: "Los Cóndores" });
    expect(sala.altas).toHaveLength(1);
    expect(sala.filas.size).toBe(1);
  });

  it("si el alta no entró, al recargar lo escrito sigue y el reintento lleva el mismo nombre provisorio", async () => {
    const sala = salaQueMueve();
    const llamadas: string[] = [];
    const anotar: DepsDelRegistro["anotar"] = async (...a) => {
      llamadas.push(a[2]);
      return llamadas.length === 1 ? { ok: false, motivo: "red" } : sala.anotar(...a);
    };
    const m = await montar({ modo: "cupon", sinCuenta: true, anotar, leerEstado: sala.leerEstado });
    await vi.waitFor(() => expect(vista(m)).toBe("eqp-datos"));
    await llenar(m);
    await vi.waitFor(() => expect(mensaje(m)).toBe(t("eqpRed")));
    const recarga = await montar({ modo: "cupon", sinCuenta: true, anotar, leerEstado: sala.leerEstado, local: m.deps.local });
    await vi.waitFor(() => expect(vista(recarga)).toBe("eqp-datos"));
    expect(q<HTMLInputElement>(recarga, "eqp-nombre").value).toBe("Los Cóndores");
    expect(q<HTMLInputElement>(recarga, "eqp-i1").value).toBe("Beto");
    q<HTMLFormElement>(recarga, "eqp-form").requestSubmit();
    await vi.waitFor(() => expect(vista(recarga)).toBe("eqp-estado"));
    expect(llamadas[1]).toBe(llamadas[0]);
    expect(sala.filas.size).toBe(1);
    // Ya anotado, el siguiente equipo es otro.
    q<HTMLButtonElement>(recarga, "eqp-otro").click();
    await llenar(recarga, "Los Cuervos");
    await vi.waitFor(() => expect(llamadas).toHaveLength(3));
    expect(llamadas[2]).not.toBe(llamadas[0]);
  });

  it("con una sesión que tarda en volver, el formulario del equipo se ve enseguida y Anotar no la espera", async () => {
    const m = await montar({ modo: "cupon", sinCuenta: true, hayCuentaGuardada: () => true, cuentaRecordada: () => new Promise<string | null>(() => undefined) });
    await vi.waitFor(() => expect(vista(m)).toBe("eqp-datos"));
    expect(mensaje(m)).toBe("");
    await llenar(m);
    await vi.waitFor(() => expect(vista(m)).toBe("eqp-estado"));
    expect(m.altas[0]?.cuenta).toMatch(/^pendiente-/);
  });

  it("si la sesión vuelve antes de tocar Anotar, se anota con esa cuenta y lo escrito queda", async () => {
    const g = cuenta();
    let soltar: (c: string | null) => void = () => undefined;
    const m = await montar({ modo: "cupon", sinCuenta: true, hayCuentaGuardada: () => true, cuentaRecordada: () => new Promise<string | null>((r) => (soltar = r)) });
    await vi.waitFor(() => expect(vista(m)).toBe("eqp-datos"));
    escribir(m, "eqp-nombre", "Los Cóndores");
    soltar(g);
    await vi.waitFor(() => expect(q(m, "eqp-tu-cuenta").hidden).toBe(false));
    expect(vista(m)).toBe("eqp-datos");
    expect(q<HTMLInputElement>(m, "eqp-nombre").value).toBe("Los Cóndores");
    await llenar(m);
    await vi.waitFor(() => expect(vista(m)).toBe("eqp-estado"));
    expect(m.altas[0]?.cuenta).toBe(g);
  });

  it("un equipo sin cuenta se ve enseguida aunque la sesión tarde, y Poner mi cuenta la usa cuando llega", async () => {
    const g = cuenta();
    const primera = await montar({ modo: "cupon", sinCuenta: true });
    await vi.waitFor(() => expect(vista(primera)).toBe("eqp-datos"));
    await llenar(primera);
    await vi.waitFor(() => expect(vista(primera)).toBe("eqp-estado"));
    let soltar: (c: string | null) => void = () => undefined;
    let entradas = 0;
    const m = await montar({
      modo: "cupon",
      sinCuenta: true,
      estado: "aceptado",
      local: primera.deps.local,
      hayCuentaGuardada: () => true,
      cuentaRecordada: () => new Promise<string | null>((r) => (soltar = r)),
      entrarConGoogle: async () => {
        entradas++;
        return cuenta();
      },
    });
    await vi.waitFor(() => expect(q<HTMLButtonElement>(m, "eqp-poner").hidden).toBe(false));
    soltar(g);
    await new Promise((r) => setTimeout(r, 0));
    q<HTMLButtonElement>(m, "eqp-poner").click();
    await vi.waitFor(() => expect(m.altas).toHaveLength(1));
    expect(entradas).toBe(0);
    expect(m.altas[0]).toMatchObject({ cuenta: g, correccion: primera.altas[0]?.cuenta });
  });

  it("con sorteo propio, si quien organiza lo acepta antes de que tenga cuenta, el celular lo dice", async () => {
    const m = await montar({ modo: "sorteo", sinCuenta: true });
    await vi.waitFor(() => expect(vista(m)).toBe("eqp-datos"));
    await llenar(m);
    await vi.waitFor(() => expect(q(m, "eqp-estado-t").textContent).toBe(t("eqpSolicitud")));
    m.sala.estado = "aceptado";
    m.reloj.f();
    await vi.waitFor(() => expect(q(m, "eqp-estado-t").textContent).toBe(t("eqpAceptadoSinCuentaT")));
    expect(q<HTMLButtonElement>(m, "eqp-sorteo").hidden).toBe(true);
    expect(q<HTMLButtonElement>(m, "eqp-poner").hidden).toBe(false);
  });

  it("sin entrada con Google no promete que la cuenta se crea sola", async () => {
    for (const l of ["es", "en"] as const) {
      setLang(l);
      const m = await montar({ modo: "cupon", sinCuenta: true, hayGoogle: false });
      await vi.waitFor(() => expect(vista(m)).toBe("eqp-datos"));
      await llenar(m);
      await vi.waitFor(() => expect(vista(m)).toBe("eqp-estado"));
      expect(q(m, "eqp-estado-b").textContent).toBe(T[l].eqpFaltaCuentaSinGoogleB);
      expect(T[l].eqpFaltaCuentaSinGoogleB).not.toMatch(/sola|created for you/);
    }
  });

  describe("entrar con otra cuenta (issue 854)", () => {
    /** Google como es: con una sesión abierta devuelve esa misma cuenta, sin preguntar. Cerrada, la persona elige `elegida`. */
    function google(abierta: string | null, elegida: string) {
      const g = { abierta, elegida, cierres: 0, entradas: 0, alcanza: true, falla: "" };
      return {
        g,
        deps: {
          salirParaCambiar: async () => {
            if (g.falla === "salir-pendiente") throw new Error(g.falla);
            g.cierres++;
            g.abierta = null;
            return g.alcanza;
          },
          entrarConGoogle: async () => {
            g.entradas++;
            if (g.abierta) return g.abierta;
            if (g.falla) throw new Error(g.falla);
            g.abierta = g.elegida;
            return g.elegida;
          },
        } satisfies Partial<DepsDelRegistro>,
      };
    }

    /** Un equipo anotado con la cuenta de la sesión abierta, en una sala que pide la cuenta. */
    async function conSesion(a: string, b: string) {
      const sala = salaQueMueve();
      const x = google(a, b);
      const m = await montar({ modo: "cupon", anotar: sala.anotar, leerEstado: sala.leerEstado, cuentaRecordada: async () => a, ...x.deps });
      await vi.waitFor(() => expect(vista(m)).toBe("eqp-datos"));
      await llenar(m);
      await vi.waitFor(() => expect(vista(m)).toBe("eqp-estado"));
      return { m, sala, g: x.g };
    }

    it("Usar otra cuenta cierra la sesión abierta antes de entrar: el equipo queda con la que elige la persona", async () => {
      const a = cuenta(), b = cuenta();
      const { m, sala, g } = await conSesion(a, b);
      q<HTMLButtonElement>(m, "eqp-cambiar").click();
      q<HTMLButtonElement>(m, "eqp-otra-cuenta").click();
      // Mirar la pantalla y volver no cierra nada.
      expect(g.cierres).toBe(0);
      q<HTMLButtonElement>(m, "eqp-google").click();
      await vi.waitFor(() => expect(vista(m)).toBe("eqp-datos"));
      expect([g.cierres, g.entradas]).toEqual([1, 1]);
      q<HTMLFormElement>(m, "eqp-form").requestSubmit();
      await vi.waitFor(() => expect([...sala.filas.keys()]).toEqual([b]));
    });

    it("Anotar otro equipo en una sala que pide la cuenta entra con otra, y el primero queda con la suya", async () => {
      const a = cuenta(), b = cuenta();
      const { m, sala, g } = await conSesion(a, b);
      q<HTMLButtonElement>(m, "eqp-otro").click();
      q<HTMLButtonElement>(m, "eqp-google").click();
      await vi.waitFor(() => expect(vista(m)).toBe("eqp-datos"));
      expect(g.cierres).toBe(1);
      await llenar(m, "Los Cuervos");
      await vi.waitFor(() => expect([...sala.filas.keys()]).toEqual([a, b]));
    });

    it("si se vuelve al formulario después de Anotar otro equipo, Anotar con Google también cierra la de antes", async () => {
      const a = cuenta(), b = cuenta();
      const { m, sala } = await conSesion(a, b);
      q<HTMLButtonElement>(m, "eqp-otro").click();
      q<HTMLButtonElement>(m, "eqp-volver-cuenta").click();
      await llenar(m, "Los Cuervos");
      await vi.waitFor(() => expect([...sala.filas.keys()]).toEqual([a, b]));
    });

    it("volver de Usar otra cuenta sin entrar deja la cuenta de antes, y nadie la cierra", async () => {
      const a = cuenta();
      const { m, sala, g } = await conSesion(a, cuenta());
      q<HTMLButtonElement>(m, "eqp-cambiar").click();
      q<HTMLButtonElement>(m, "eqp-otra-cuenta").click();
      q<HTMLButtonElement>(m, "eqp-volver-cuenta").click();
      q<HTMLFormElement>(m, "eqp-form").requestSubmit();
      await vi.waitFor(() => expect(vista(m)).toBe("eqp-estado"));
      expect([...sala.filas.keys()]).toEqual([a]);
      expect(g.cierres).toBe(0);
    });

    /** Un equipo sin cuenta, y la sesión abierta en este celular es de una cuenta que ya tiene otro equipo. */
    async function ocupada(b: string) {
      const a = cuenta();
      const { m, sala, p } = await anotadoSinCuenta();
      sala.filas.set(a, "aceptado");
      const x = google(a, b);
      const otra = await montar({ modo: "cupon", sinCuenta: true, anotar: sala.anotar, leerEstado: sala.leerEstado, local: m.deps.local, ...x.deps });
      await vi.waitFor(() => expect(q<HTMLButtonElement>(otra, "eqp-poner").hidden).toBe(false));
      q<HTMLButtonElement>(otra, "eqp-poner").click();
      await vi.waitFor(() => expect(mensaje(otra)).toBe(t("eqpErrOcupada")));
      await vi.waitFor(() => expect(q<HTMLButtonElement>(otra, "eqp-poner").disabled).toBe(false));
      expect(vista(otra)).toBe("eqp-cuenta");
      expect(x.g.cierres).toBe(0);
      return { m: otra, sala, p, a, g: x.g };
    }

    it("Poner mi cuenta con una que ya tiene equipo no entra en círculo: el próximo toque deja elegir otra", async () => {
      const b = cuenta();
      const { m, sala, p, a, g } = await ocupada(b);
      q<HTMLButtonElement>(m, "eqp-google").click();
      await vi.waitFor(() => expect(vista(m)).toBe("eqp-estado"));
      expect(g.cierres).toBe(1);
      expect([sala.filas.has(a), sala.filas.has(b), sala.filas.has(p)]).toEqual([true, true, false]);
      expect(q<HTMLButtonElement>(m, "eqp-poner").hidden).toBe(true);
    });

    it("si cerrar tardó más de lo que vale el toque, pide otro, y ese entra directo y sigue siendo para el mismo equipo", async () => {
      const b = cuenta();
      const { m, sala, g } = await ocupada(b);
      const antes = g.entradas;
      g.alcanza = false;
      q<HTMLButtonElement>(m, "eqp-google").click();
      await vi.waitFor(() => expect(mensaje(m)).toBe(t("eqpOtroToque")));
      expect(q(m, "eqp-msg").classList.contains("mal")).toBe(false);
      await vi.waitFor(() => expect(q<HTMLButtonElement>(m, "eqp-google").disabled).toBe(false));
      expect(g.entradas).toBe(antes);
      q<HTMLButtonElement>(m, "eqp-google").click();
      await vi.waitFor(() => expect(sala.filas.has(b)).toBe(true));
      expect([g.cierres, g.entradas]).toEqual([1, antes + 1]);
    });

    it("si cierra la ventana de Google sin entrar, el próximo toque sigue siendo para el mismo equipo", async () => {
      const b = cuenta();
      const { m, sala, p, g } = await ocupada(b);
      g.falla = "popup-closed";
      q<HTMLButtonElement>(m, "eqp-google").click();
      await vi.waitFor(() => expect(mensaje(m)).toBe(t("eqpErrCerroVentana")));
      await vi.waitFor(() => expect(q<HTMLButtonElement>(m, "eqp-google").disabled).toBe(false));
      g.falla = "";
      q<HTMLButtonElement>(m, "eqp-google").click();
      await vi.waitFor(() => expect(sala.filas.has(b)).toBe(true));
      expect(sala.filas.has(p)).toBe(false);
    });

    it("con otra pestaña sorteando no cierra nada ni abre Google: dice que hay que esperar, y después sigue", async () => {
      const b = cuenta();
      const { m, sala, g } = await ocupada(b);
      const antes = g.entradas;
      g.falla = "salir-pendiente";
      q<HTMLButtonElement>(m, "eqp-google").click();
      await vi.waitFor(() => expect(mensaje(m)).toBe(t("eqpEsperaOtraPestana")));
      await vi.waitFor(() => expect(q<HTMLButtonElement>(m, "eqp-google").disabled).toBe(false));
      expect([g.cierres, g.entradas]).toEqual([0, antes]);
      g.falla = "";
      q<HTMLButtonElement>(m, "eqp-google").click();
      await vi.waitFor(() => expect(sala.filas.has(b)).toBe(true));
    });
  });
});
