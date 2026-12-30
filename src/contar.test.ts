import { readFileSync, readdirSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ERRORES, ERRORES_DEL_PORTERO, ORIGENES, validarConteo } from "../workers/enlaces/src/conteo";
import { conGratisMes, textosConCobro } from "./alta-textos-con-cobro";
import { T } from "./i18n";
import { TEXTOS_MODO_OFICIAL } from "./i18n-modo-oficial";
import { DIA_DE_LAS_VISITAS, LAS_VISITAS_DESDE, VIGENCIA_DE_LAS_VISITAS } from "./visitas-desde";
import deployments from "./stellar/deployments.json";
import {
  CONTADOR,
  contar,
  contarApertura,
  contarAperturaDeEvento,
  contarEntrada,
  conOrigen,
  contarPractica,
  contarUnaVez,
  contarVeredicto,
  cuerpo,
  enPractica,
  errorContable,
  motivoContableDelPortero,
  olvidarOrigen,
  origenActual,
  origenDe,
  recordarOrigen,
  marcarEntrada,
  marcarQr,
  probarCon,
  puedeContar,
  quitarMarca,
  refDe,
  tomarEntrada,
  viaDe,
} from "./contar";

const DESTINO = "https://c.tinkazo.app/v1/contar";
// El contrato vigente de testnet, leído de deployments.json y no copiado: así no caduca cuando se reemplaza.
const CONTRATO = deployments.testnet.contractId;
const REF = { net: "testnet", contract: CONTRATO, id: "278" } as const;

class Almacen {
  m = new Map<string, string>();
  getItem(k: string): string | null {
    return this.m.get(k) ?? null;
  }
  setItem(k: string, v: string): void {
    this.m.set(k, String(v));
  }
  removeItem(k: string): void {
    this.m.delete(k);
  }
}

let enviados: Array<{ url: string; texto: unknown }>;
let almacen: Almacen;
let reemplazos: string[];
let alMostrarse: Array<() => void>;

/** Una pestaña de mentira: dónde está, qué pide el navegador, su almacenamiento y lo que sale por `sendBeacon`. */
function pestaña(op: { host?: string; search?: string; nav?: Record<string, unknown>; prerendering?: boolean } = {}): void {
  enviados = [];
  almacen = new Almacen();
  reemplazos = [];
  alMostrarse = [];
  vi.stubGlobal("location", { hostname: op.host ?? "tinkazo.app", search: op.search ?? "", pathname: "/verificar.html", hash: "#r1abc" });
  vi.stubGlobal("navigator", {
    doNotTrack: null,
    sendBeacon: (url: string, texto: unknown) => {
      enviados.push({ url, texto });
      return true;
    },
    ...op.nav,
  });
  vi.stubGlobal("document", {
    prerendering: op.prerendering ?? false,
    addEventListener: (_tipo: string, fn: () => void) => alMostrarse.push(fn),
  });
  vi.stubGlobal("sessionStorage", almacen);
  vi.stubGlobal("history", { state: null, replaceState: (_s: unknown, _t: string, url: string) => reemplazos.push(url) });
}

const leidos = (): unknown[] => enviados.map((x) => JSON.parse(String(x.texto)));

beforeEach(() => {
  olvidarOrigen();
  probarCon(DESTINO);
  pestaña();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  probarCon("");
});

describe("lo que manda el sitio", () => {
  it("pasa la validación del Worker, en cada forma en que lo mandan los ganchos", () => {
    const cuerpos = [
      cuerpo("account_connected", { kind: "google" }),
      cuerpo("account_connected", { kind: "email" }),
      cuerpo("account_connected", { kind: "freighter" }),
      cuerpo("account_connected", { kind: "test" }),
      cuerpo("list_ready", { source: "typed", size: "10-49" }),
      cuerpo("list_ready", { source: "luma", size: "50-199" }),
      cuerpo("list_shown", {}),
      cuerpo("seal_sent", { network: "testnet" }),
      cuerpo("seal_confirmed", { network: "mainnet" }),
      cuerpo("seal_confirmed", { network: "mainnet", from: "aula" }),
      cuerpo("account_connected", { kind: "google", from: "home" }),
      cuerpo("seal_failed", { network: "testnet", error: errorContable("noFunds") }),
      cuerpo("draw_confirmed", { network: "testnet" }),
      cuerpo("draw_failed", { network: "testnet", error: "rpcDown" }),
      cuerpo("draw_failed", { network: "testnet", error: errorContable("una clave nueva") }),
      cuerpo("share", { channel: "copy" }, REF),
      cuerpo("share", { channel: "qr_big" }),
      cuerpo("share", { channel: "event" }),
      cuerpo("share", { channel: "whatsapp" }, REF),
      cuerpo("share", { channel: "native" }, REF),
      cuerpo("proof_open", { via: "qr" }, REF),
      cuerpo("proof_open", { via: "short" }),
      cuerpo("proof_verdict", { verdict: "green" }, REF),
      cuerpo("practice_done", { kind: "demo" }),
      cuerpo("tutorial_open", { step: "2", from: "button" }),
      cuerpo("tutorial_open", { step: "1" }),
      cuerpo("reveal_next", {}),
      cuerpo("absent_marked", {}),
      cuerpo("list_saved", {}),
      cuerpo("list_reused", { age: "week" }),
      cuerpo("preview_own_list", {}),
      cuerpo("video_made", { format: "mp4", result: "unsupported" }),
      cuerpo("video_shared", { channel: "download" }),
      cuerpo("proof_cta", { from: "video" }),
      cuerpo("google_window", { what: "closed" }),
      cuerpo("google_window", { what: "late" }),
      cuerpo("google_window", { what: "timeout" }),
      cuerpo("google_window", { what: "no_api" }),
      cuerpo("proof_open", { via: "video" }, REF),
    ];
    for (const c of cuerpos) expect(validarConteo(JSON.parse(c)), c).toMatchObject({ ok: true });
  });

  it("es solo el evento, sus propiedades y la referencia del sorteo", () => {
    expect(JSON.parse(cuerpo("list_shown", {}))).toEqual({ e: "list_shown" });
    expect(JSON.parse(cuerpo("share", { channel: "copy" }, { ...REF, extra: "x" } as typeof REF))).toEqual({
      e: "share",
      p: { channel: "copy" },
      ref: REF,
    });
  });
});

describe("cuándo se manda", () => {
  it("con sendBeacon, como texto, al contador", () => {
    expect(contar("seal_sent", { network: "testnet" })).toBe(true);
    expect(enviados).toHaveLength(1);
    expect(enviados[0]?.url).toBe(DESTINO);
    expect(typeof enviados[0]?.texto).toBe("string");
    expect(leidos()[0]).toEqual({ e: "seal_sent", p: { network: "testnet" } });
  });

  it("sin la dirección del contador no sale nada (así queda hasta desplegar el Worker)", () => {
    probarCon("");
    expect(contar("seal_sent", { network: "testnet" })).toBe(false);
    expect(enviados).toHaveLength(0);
  });

  it("solo en tinkazo.app", () => {
    for (const host of ["localhost", "127.0.0.1", "tinkazo.vercel.app", "tinkazo-git-algo.vercel.app", "www.tinkazo.app"]) {
      pestaña({ host });
      expect(contar("list_shown", {}), host).toBe(false);
      expect(enviados).toHaveLength(0);
    }
  });

  it("nunca si el navegador pide que no lo sigan, ni desde un navegador automatizado", () => {
    for (const nav of [{ doNotTrack: "1" }, { globalPrivacyControl: true }, { webdriver: true }]) {
      pestaña({ nav });
      expect(contar("list_shown", {}), JSON.stringify(nav)).toBe(false);
      expect(enviados).toHaveLength(0);
    }
    expect(puedeContar({ hostname: "tinkazo.app" }, { doNotTrack: null })).toBe(true);
    expect(puedeContar({ hostname: "tinkazo.app" }, { doNotTrack: "0", globalPrivacyControl: false, webdriver: false })).toBe(true);
  });

  it("en la demo, solo que llegó al ganador y pedir ayuda", () => {
    pestaña({ search: "?demo=wheel" });
    expect(enPractica()).toBe(true);
    for (const e of ["list_shown", "seal_sent", "share"] as const) {
      const r = e === "list_shown" ? contar(e, {}) : e === "seal_sent" ? contar(e, { network: "testnet" }) : contar(e, { channel: "copy" });
      expect(r, e).toBe(false);
    }
    expect(contarEntrada("google")).toBe(false);
    expect(contarPractica("demo")).toBe(true);
    expect(contar("tutorial_open", { step: "1", from: "end" })).toBe(true);
    expect(leidos()).toEqual([
      { e: "practice_done", p: { kind: "demo" } },
      { e: "tutorial_open", p: { step: "1", from: "end" } },
    ]);
  });

  it("en el ensayo (la marca de la pestaña), lo mismo", () => {
    almacen.setItem("tinkazo.ensayo", "1");
    expect(enPractica()).toBe(true);
    expect(contar("list_shown", {})).toBe(false);
    expect(contarPractica("practice")).toBe(true);
    almacen.removeItem("tinkazo.ensayo");
    expect(enPractica()).toBe(false);
    expect(contar("list_shown", {})).toBe(true);
  });

  it("si sendBeacon falla o no existe, no pasa nada", () => {
    pestaña({ nav: { sendBeacon: () => { throw new Error("no"); } } });
    expect(contar("list_shown", {})).toBe(false);
    pestaña({ nav: { sendBeacon: undefined } });
    expect(contar("list_shown", {})).toBe(false);
  });

  it("descarta el conteo pendiente si otra pestaña puso la marca antes de mostrarse", () => {
    pestaña({ prerendering: true });
    const compartido = new Almacen();
    vi.stubGlobal("localStorage", compartido);
    expect(contar("list_shown", {})).toBe(true);
    compartido.setItem("tinkazo.nocontar", "1");
    alMostrarse.forEach((f) => f());
    expect(enviados).toHaveLength(0);
  });

  it("una página adelantada (prerender) manda recién cuando se muestra", () => {
    pestaña({ prerendering: true });
    expect(contar("list_shown", {})).toBe(true);
    expect(enviados).toHaveLength(0);
    alMostrarse.forEach((f) => f());
    expect(leidos()).toEqual([{ e: "list_shown" }]);
  });
});

describe("una sola vez por pestaña", () => {
  it("lo que tiene clave se cuenta una vez", () => {
    expect(contarUnaVez("x", "list_shown", {})).toBe(true);
    expect(contarUnaVez("x", "list_shown", {})).toBe(false);
    expect(contarUnaVez("y", "list_shown", {})).toBe(true);
    expect(enviados).toHaveLength(2);
  });

  it("si no salió, no queda anotado", () => {
    probarCon("");
    expect(contarUnaVez("x", "list_shown", {})).toBe(false);
    probarCon(DESTINO);
    expect(contarUnaVez("x", "list_shown", {})).toBe(true);
  });

  it("la primera cuenta conectada, por la vía que sea", () => {
    expect(contarEntrada("google")).toBe(true);
    expect(contarEntrada("email")).toBe(false);
    expect(leidos()).toEqual([{ e: "account_connected", p: { kind: "google", from: "home" } }]);
  });

  it("la apertura de un comprobante, una vez por sorteo; el veredicto, una vez por sorteo y por veredicto", () => {
    expect(contarApertura("qr", REF)).toBe(true);
    expect(contarApertura("long", REF)).toBe(false);
    expect(contarApertura("long", { ...REF, id: "279" })).toBe(true);
    expect(contarVeredicto("error", REF)).toBe(true);
    expect(contarVeredicto("green", REF)).toBe(true);
    expect(contarVeredicto("green", REF)).toBe(false);
    expect(contarAperturaDeEvento("short", "testnet:x:1")).toBe(true);
    expect(contarAperturaDeEvento("short", "testnet:x:1")).toBe(false);
    expect(leidos()).toEqual([
      { e: "proof_open", p: { via: "qr" }, ref: REF },
      { e: "proof_open", p: { via: "long" }, ref: { ...REF, id: "279" } },
      { e: "proof_verdict", p: { verdict: "error" }, ref: REF },
      { e: "proof_verdict", p: { verdict: "green" }, ref: REF },
      { e: "proof_open", p: { via: "short" } },
    ]);
  });

  it("un comprobante de un contrato anterior no manda ni la apertura ni el veredicto: el Worker los rechazaría", () => {
    const anterior = { net: "testnet", contract: deployments.testnet.anteriores[0]?.contractId ?? "", id: "165" } as const;
    expect(anterior.contract).not.toBe("");
    expect(anterior.contract).not.toBe(CONTRATO);
    expect(contarApertura("long", anterior)).toBe(false);
    expect(contarVeredicto("green", anterior)).toBe(false);
    expect(contarVeredicto("red", anterior)).toBe(false);
    expect(enviados).toHaveLength(0);
    // Y no queda anotado: no es un conteo que salió.
    expect(almacen.getItem("tinkazo.contados")).toBeNull();
    // El vigente sí sale.
    expect(contarApertura("long", REF)).toBe(true);
    expect(enviados).toHaveLength(1);
  });

  it("lo anotado vive en la pestaña y no lleva nada de nadie", () => {
    contarEntrada("test");
    contarApertura("qr", REF);
    const anotado = almacen.getItem("tinkazo.contados") ?? "";
    expect(JSON.parse(anotado)).toEqual(["account_connected", `proof_open:testnet:${CONTRATO}:278`]);
  });
});

describe("la ida y vuelta a Google", () => {
  it("la marca vale una vez", () => {
    expect(tomarEntrada()).toBe(false);
    marcarEntrada();
    expect(tomarEntrada()).toBe(true);
    expect(tomarEntrada()).toBe(false);
  });

  it("y vence a los 15 minutos", () => {
    const ahora = vi.spyOn(Date, "now").mockReturnValue(1_000_000_000);
    marcarEntrada();
    ahora.mockReturnValue(1_000_000_000 + 16 * 60_000);
    expect(tomarEntrada()).toBe(false);
  });
});

describe("por dónde se abrió un comprobante", () => {
  it("la marca del QR o del enlace corto; sin marca, el largo", () => {
    expect(viaDe("")).toBe("long");
    expect(viaDe("?o=qr")).toBe("qr");
    expect(viaDe("?lang=en&o=short&theme=dark")).toBe("short");
    expect(viaDe("?o=otra")).toBe("long");
  });

  it("la marca sale de la dirección y lo demás queda", () => {
    pestaña({ search: "?lang=en&o=qr" });
    quitarMarca();
    expect(reemplazos).toEqual(["/verificar.html?lang=en#r1abc"]);
    pestaña({ search: "?o=short" });
    quitarMarca();
    expect(reemplazos).toEqual(["/verificar.html#r1abc"]);
    pestaña({ search: "?lang=en" });
    quitarMarca();
    expect(reemplazos).toEqual([]);
  });

  it("el QR de un comprobante del sitio lleva la marca antes del #", () => {
    expect(marcarQr("https://tinkazo.app/verificar.html#r1abc")).toBe("https://tinkazo.app/verificar.html?o=qr#r1abc");
    expect(marcarQr("https://tinkazo.app/evento.html?lang=en#e1x")).toBe("https://tinkazo.app/evento.html?lang=en&o=qr#e1x");
    expect(marcarQr("https://tinkazo.app/c/AbCd1234#k_-9")).toBe("https://tinkazo.app/c/AbCd1234?o=qr#k_-9");
    expect(marcarQr("http://localhost:4173/verificar.html#r1")).toBe("http://localhost:4173/verificar.html?o=qr#r1");
    // Ya marcado, otra página o la ronda del faro: igual.
    for (const igual of [
      "https://tinkazo.app/verificar.html?o=qr#r1abc",
      "https://tinkazo.app/lista.html#l1abc",
      "https://tinkazo.app/c/corto#k",
      "https://api.drand.sh/52db9ba70e0cc0f6eaf7803dd07447a1f5477735fd3f661792ba94600c84e971/public/1000",
      "",
    ]) {
      expect(marcarQr(igual)).toBe(igual);
    }
  });
});

describe("de dónde se llegó", () => {
  it("la marca ?o= es una palabra de la lista; qr y short no son un origen", () => {
    expect(origenDe("?o=aula")).toBe("aula");
    expect(origenDe("?lang=en&o=meetup&theme=dark")).toBe("meetup");
    for (const o of ["home", "aula", "meetup", "ruleta", "eventos", "proof", "video"]) expect(origenDe(`?o=${o}`), o).toBe(o);
    for (const nada of ["", "?o=qr", "?o=short", "?o=otra", "?o=", "?o=AULA", "?lang=es"]) expect(origenDe(nada), nada).toBeNull();
  });

  it("sin marca, es la portada; con marca, la recuerda la pestaña", () => {
    expect(origenActual()).toBe("home");
    expect(recordarOrigen("?o=ruleta")).toBe("ruleta");
    expect(origenActual()).toBe("ruleta");
    expect(almacen.getItem("tinkazo.origen")).toBe("ruleta");
    // Entrar sin marca a otra página de la misma pestaña no borra de dónde se llegó.
    expect(recordarOrigen("")).toBeNull();
    expect(origenActual()).toBe("ruleta");
    // Una marca nueva reemplaza a la anterior.
    recordarOrigen("?o=eventos");
    expect(origenActual()).toBe("eventos");
  });

  it("sin almacenamiento, vale la memoria de la página", () => {
    const bloqueado = (): never => {
      throw new Error("bloqueado");
    };
    vi.stubGlobal("sessionStorage", { getItem: bloqueado, setItem: bloqueado, removeItem: bloqueado });
    olvidarOrigen();
    expect(origenActual()).toBe("home");
    recordarOrigen("?o=aula");
    expect(origenActual()).toBe("aula");
  });

  it("la entrada lleva el origen de la pestaña", () => {
    recordarOrigen("?o=aula");
    contarEntrada("google");
    expect(leidos()).toEqual([{ e: "account_connected", p: { kind: "google", from: "aula" } }]);
    olvidarOrigen();
    pestaña();
    contarEntrada("test");
    expect(leidos()).toEqual([{ e: "account_connected", p: { kind: "test", from: "home" } }]);
  });

  it("los enlaces que cambian de navegador o de página llevan la marca antes del #", () => {
    expect(conOrigen("https://tinkazo.app/?lang=es", "aula")).toBe("https://tinkazo.app/?lang=es&o=aula");
    expect(conOrigen("https://tinkazo.app/", "meetup")).toBe("https://tinkazo.app/?o=meetup");
    expect(conOrigen("https://tinkazo.app/?o=aula&lang=en", "video")).toBe("https://tinkazo.app/?lang=en&o=video");
    expect(conOrigen("https://tinkazo.app/?x=1#borrador", "proof")).toBe("https://tinkazo.app/?x=1&o=proof#borrador");
    // Sin origen explícito, el de la pestaña; la portada es lo que se asume sin marca y no se agrega.
    expect(conOrigen("https://tinkazo.app/?lang=en")).toBe("https://tinkazo.app/?lang=en");
    recordarOrigen("?o=eventos");
    expect(conOrigen("https://tinkazo.app/?lang=en")).toBe("https://tinkazo.app/?lang=en&o=eventos");
    expect(conOrigen("https://tinkazo.app/?o=aula", "home")).toBe("https://tinkazo.app/");
  });

  it("de la práctica sale, además, probar con la lista propia", () => {
    pestaña({ search: "?demo=wheel" });
    contar("preview_own_list", {});
    contar("reveal_next", {});
    expect(leidos()).toEqual([{ e: "preview_own_list" }]);
  });

  it("el video de otro sorteo es una vía más de abrir un comprobante", () => {
    expect(viaDe("?o=video")).toBe("video");
    pestaña({ search: "?o=video" });
    expect(contarApertura(viaDe(location.search), REF)).toBe(true);
    expect(leidos()).toEqual([{ e: "proof_open", p: { via: "video" }, ref: REF }]);
  });
});

describe("la referencia de un sorteo", () => {
  it("solo si está entera y en una red del contrato", () => {
    expect(refDe({ net: "testnet", contract: CONTRATO, id: 278n })).toEqual(REF);
    expect(refDe({ net: "testnet", contract: CONTRATO, id: "278" })).toEqual(REF);
    expect(refDe({ net: "testnet", contract: CONTRATO })).toBeUndefined();
    expect(refDe({ net: "testnet", contract: "", id: "1" })).toBeUndefined();
    expect(refDe({ net: "futurenet", contract: CONTRATO, id: "1" })).toBeUndefined();
    expect(refDe({ net: "testnet", contract: CONTRATO, id: "" })).toBeUndefined();
    expect(refDe({})).toBeUndefined();
  });

  it("un error que la lista no conoce se cuenta como unknown", () => {
    expect(errorContable("noFunds")).toBe("noFunds");
    expect(errorContable("userRejected")).toBe("userRejected");
    expect(errorContable("algo nuevo")).toBe("unknown");
  });
});

describe("los motivos del portero del patrocinio entran al contador", () => {
  const e = (motivo: string, extra: Record<string, unknown> = {}) => Object.assign(new Error(`portero-${motivo}`), { name: "ErrorPortero", motivo, estado: 503, ...extra });

  it("cada motivo cuenta como su propia clave y no como unknown", () => {
    for (const m of ["cupo-cuenta", "cupo-ip", "fondo", "apagado", "cuenta-ajena", "no-permitida", "fee-alta"]) expect(errorContable("porteroFondo", e(m)), m).toBe(m);
    expect(errorContable("rpcDown", e("red"))).toBe("portero-red");
    expect(errorContable("rpcDown", e("interno"))).toBe("portero-red");
    // Una comisión pedida de más dentro de "no permitida" se cuenta como comisión.
    expect(errorContable("busy", e("no-permitida", { razon: "fee-alta" }))).toBe("fee-alta");
    // El servicio que no se pudo usar: por qué lo dijo, o que no contestó.
    expect(errorContable("porteroFondo", e("cerrado", { detalle: "config" }))).toBe("config");
    expect(errorContable("porteroFondo", e("cerrado", { detalle: "apagado" }))).toBe("apagado");
    expect(errorContable("porteroFondo", e("cerrado", { detalle: "fondo" }))).toBe("fondo");
    expect(errorContable("porteroFondo", e("cerrado", { detalle: "sin-respuesta" }))).toBe("portero-red");
  });

  it("lo que no es del portero se cuenta como siempre", () => {
    expect(errorContable("noFunds", new Error("x"))).toBe("noFunds");
    expect(errorContable("algo nuevo", new Error("x"))).toBe("unknown");
    expect(motivoContableDelPortero(e("origen"))).toBeNull();
    expect(motivoContableDelPortero(null)).toBeNull();
  });

  it("la lista del sitio y la del Worker son la misma: cada motivo que el sitio da está en el Worker, y cada uno del Worker se da", () => {
    const motivos = ["cupo-cuenta", "cupo-ip", "fondo", "apagado", "cuenta-ajena", "no-permitida", "fee-alta", "red", "interno", "cerrado", "rechazada", "fallaria", "origen", "desconocido"];
    const dadas = new Set(motivos.map((m) => motivoContableDelPortero(e(m))).filter((x): x is NonNullable<typeof x> => x !== null));
    for (const k of dadas) expect(ERRORES, k).toContain(k);
    for (const k of ERRORES_DEL_PORTERO) {
      expect(ERRORES, k).toContain(k);
      // "config" solo sale de un servicio cerrado por configuración.
      expect(dadas.has(k) || k === "config", k).toBe(true);
    }
    expect(motivoContableDelPortero(e("cerrado", { detalle: "config" }))).toBe("config");
    expect(validarConteo({ e: "seal_failed", p: { network: "testnet", error: "cupo-cuenta" } })).toMatchObject({ ok: true });
    expect(validarConteo({ e: "draw_failed", p: { network: "mainnet", error: "portero-red" } })).toMatchObject({ ok: true });
  });
});

/** El código de un archivo sin sus comentarios: una llamada que solo queda en un comentario no es una llamada. */
const sinComentarios = (fuente: string): string => fuente.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/.*$/gm, "$1");

describe("los términos dicen lo que hace el contador", () => {
  it("con el contador apagado dicen que todavía no se cuenta nada, y con el contador prendido ya no lo dicen", () => {
    // Al prender CONTADOR hay que cambiar tmMore2 y tmMore4 en el mismo cambio (es, en y terminos.html): ver src/contar.ts.
    const apagado = CONTADOR === "";
    expect(/todavía no se cuenta nada/.test(String(T.es.tmMore2)), "es").toBe(apagado);
    expect(/None of this is counted yet/.test(String(T.en.tmMore2)), "en").toBe(apagado);
  });

  it("explica las visitas por navegador, la fecha local y desde qué día, sin decir que ya se cuentan", () => {
    for (const [idioma, avisos] of [
      ["es", [`Desde el ${LAS_VISITAS_DESDE.es}, nunca antes, podemos contar así también las visitas: navegadores, no personas`, "guarda solo la fecha de la última (UTC), y no la manda", "sin la dirección, el código del enlace ni el nombre del evento", "Sin cookies ni identificadores", "Si no puede guardar la fecha, no contamos. Esto también pasa por Cloudflare"]],
      ["en", [`From ${LAS_VISITAS_DESDE.en}, and not before, we may also count visits this way: browsers, not people`, "saves only the date of the last one (UTC) and never sends it", "without the address, link code or event name", "No cookies or identifiers", "If it cannot save the date, we don't count it. This also goes through Cloudflare"]],
    ] as const) {
      for (const aviso of avisos) expect(T[idioma].tmMore2).toContain(aviso);
    }
  });

  it("la vigencia nombra las visitas una sola vez, vale antes y después de ese día, y sigue con la compra y con el gratis del mes", () => {
    for (const idioma of ["es", "en"] as const) {
      const compra = String(textosConCobro(DIA_DE_LAS_VISITAS)[idioma].tmMore4);
      for (const texto of [T[idioma].tmMore4, TEXTOS_MODO_OFICIAL[idioma].tmMore4, compra, conGratisMes(compra, idioma, 5, DIA_DE_LAS_VISITAS)]) {
        expect(String(texto).split(VIGENCIA_DE_LAS_VISITAS[idioma])).toHaveLength(2);
      }
      // Ningún encabezado dice que los términos valen desde un día que no llegó.
      expect(T[idioma].tmMore4).not.toMatch(new RegExp(`^(Vigentes desde el|In effect since) ${LAS_VISITAS_DESDE[idioma]}`));
    }
  });

  it("terminos.html lleva las mismas dos notas que el diccionario en español", () => {
    const html = readFileSync("terminos.html", "utf8");
    for (const k of ["tmMore2", "tmMore4"] as const) {
      const li = html.match(new RegExp(`<li data-i="${k}">([\\s\\S]*?)</li>`));
      expect(li, k).not.toBeNull();
      expect((li?.[1] ?? "").replace(/\s+/g, " ").trim(), k).toBe(String(T.es[k]).replace(/\s+/g, " ").trim());
    }
  });

  it("los términos nombran la red y el paso de la cuenta que se cuentan, en español y en inglés, sin datos de nadie", () => {
    expect(String(T.es.tmMore2)).toMatch(/en cuál de los dos modos \(Oficial o Prueba\)/);
    expect(String(T.es.tmMore2)).toMatch(/qué etapa del paso para dejar la cuenta lista del modo Oficial se alcanzó/);
    expect(String(T.en.tmMore2)).toMatch(/in which of the two modes \(Live or Test\)/);
    expect(String(T.en.tmMore2)).toMatch(/which stage of the get-your-account-ready step in Live mode was reached/);
    // Lo que se cuenta sigue siendo anónimo: la promesa de que nunca se guarda la cuenta ni la hora no se toca.
    expect(String(T.es.tmMore2)).toMatch(/Nunca nombres, la lista, tu cuenta ni la hora/);
    expect(String(T.en.tmMore2)).toMatch(/Never names, the list, your account or the time/);
  });

  it("los términos nombran cada origen que el contador acepta, la tarjeta de un cupón incluida", () => {
    // Un origen nuevo en la lista cerrada se nombra acá, en inglés y en terminos.html en el mismo cambio.
    const nombres: Record<(typeof ORIGENES)[number], [RegExp, RegExp]> = {
      home: [/la portada/, /the home page/],
      aula: [/el aula/, /the classroom/],
      meetup: [/un encuentro/, /a meetup/],
      ruleta: [/la ruleta/, /the wheel/],
      eventos: [/los eventos/, /events/],
      proof: [/el comprobante/, /someone else's proof/],
      video: [/el video de otra persona/, /someone else's proof or video/],
      tarjeta: [/la tarjeta de un cupón/, /a coupon card/],
    };
    expect(Object.keys(nombres).sort()).toEqual([...ORIGENES].sort());
    const html = readFileSync("terminos.html", "utf8").replace(/\s+/g, " ");
    for (const o of ORIGENES) {
      const [es, en] = nombres[o];
      expect(String(T.es.tmMore2), `es ${o}`).toMatch(es);
      expect(String(T.en.tmMore2), `en ${o}`).toMatch(en);
      expect(html, `html ${o}`).toMatch(es);
    }
  });

  it("cada paso que los términos nombran tiene quien lo cuente en el sitio", () => {
    // Si una frase de los términos nombra un paso, alguno de sus eventos tiene que salir de un archivo del sitio que no
    // sea contar.ts ni una prueba. Al sumar el paso a los términos, se suma su llamada en el mismo cambio.
    // Un evento va como su nombre entre comillas. Una expresión pide una llamada real, en código sin comentarios.
    const pasos: [RegExp, RegExp, (string | RegExp)[]][] = [
      [/sacar a otra persona/, /picking someone else/, ["reveal_next", "absent_marked"]],
      [/guardar o volver a usar una lista/, /saving or reusing a list/, ["list_saved", "list_reused"]],
      [/probar con tu lista|con una lista propia/, /with your own list/, ["preview_own_list"]],
      [/hacer o mandar un video/, /making or sending a video/, ["video_made", "video_shared"]],
      [/etapa del paso para dejar la cuenta lista/, /stage of the get-your-account-ready step/, ["oficial_step"]],
      [/canjear un cupón/, /redeeming a coupon/, [/\bcontarPasoOficial\(\s*"cupon"/]],
      [/pasar a Prueba/, /switching to Test/, [/\bcontarPasoOficial\(\s*"prueba"/]],
      [/abrir el enlace de un cupón/, /opening a coupon link/, ["cupon_llegada"]],
    ];
    const fuentes = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((d) =>
        d.isDirectory() ? fuentes(`${dir}/${d.name}`) : /\.ts$/.test(d.name) && !/\.test\.ts$/.test(d.name) && d.name !== "contar.ts" ? [readFileSync(`${dir}/${d.name}`, "utf8")] : [],
      );
    const codigo = fuentes("src").map(sinComentarios).join("\n");
    for (const [es, en, eventos] of pasos) {
      const nombrado = es.test(String(T.es.tmMore2)) || en.test(String(T.en.tmMore2));
      if (!nombrado) continue;
      expect(eventos.some((e) => (typeof e === "string" ? codigo.includes(`"${e}"`) : e.test(codigo))), `${eventos.join(" o ")}: los términos lo nombran y nadie lo cuenta`).toBe(true);
    }
  });

  it("una llamada que solo queda en un comentario no cuenta como quien cuenta el paso", () => {
    const llamada = /\bcontarPasoOficial\(\s*"cupon"/;
    const soloComentada = ['// contarPasoOficial("cupon", red);', '/* contarPasoOficial("cupon", red) */', 'const x = 1; // contarPasoOficial("cupon")'].join("\n");
    expect(llamada.test(sinComentarios(soloComentada))).toBe(false);
    expect(llamada.test(sinComentarios('if (ok) contarPasoOficial("cupon", red); // y se cuenta'))).toBe(true);
  });
});
