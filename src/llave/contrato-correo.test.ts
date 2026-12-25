import { describe, expect, it } from "vitest";
import {
  ANTES_DEL_PROVEEDOR,
  ERRORES_DE_CORREO,
  ESPERA_CORTA_MS,
  MOTIVOS_DE_CORREO,
  RUTAS_DE_CORREO,
  leerPedidoDeCorreo,
  problemaDeRespuestaDeCorreo,
  revisarPedidoDeCorreo,
  rutaDeCorreo,
  sinCodigoDeAca,
} from "./contrato-correo";
import { ERRORES, MAX_CUERPO, NOMBRES_DE_RUTAS, esMotivo, rutaDeCamino } from "./contrato-portero";

/** El contrato de entrar con el correo y un código: aparte del de siempre, estricto y con los mismos estados. */

const VENTANA = "A".repeat(43);
const TOKEN = "eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiIxIn0.c2lu";
const C = "CDNWNY26VWXM7ISXJD2OFWDUAPIOAJTR5TMAXFFHWWUHZWGCEWDKYV3A";
const SESION = `tk1.${"e".repeat(20)}.${"m".repeat(43)}`;
const MARCA = `1790000000000.${"b".repeat(64)}`;
const PEDIR = { correo: "ana@example.org", idioma: "es", ventana: VENTANA, para: "entrar" };
const CODIGO = { correo: "ana@example.org", codigo: "048291", ventana: VENTANA };

describe("el contrato del código por correo", () => {
  it("no toca las rutas de siempre: ninguna de estas es una de ellas", () => {
    expect(NOMBRES_DE_RUTAS.filter((r) => r.startsWith("correo"))).toEqual([]);
    for (const r of RUTAS_DE_CORREO) {
      expect(rutaDeCamino(`/v1/llave/correo/${r}`)).toBeNull();
      expect(rutaDeCorreo(`/v1/llave/correo/${r}`)).toBe(r);
    }
    for (const otra of ["/v1/llave/entrar", "/v1/llave/correo", "/v1/llave/correo/", "/v1/llave/correo/otra", "/v1/llave/correo/pedir/", "/v1/llave/correo/toString"]) expect(rutaDeCorreo(otra), otra).toBeNull();
  });

  it("cada pedido bueno pasa con solo sus campos", () => {
    for (const p of [PEDIR, { ...PEDIR, marca: MARCA }]) expect(leerPedidoDeCorreo("pedir", p)).toEqual(p);
    for (const p of [{ token: TOKEN }, CODIGO, { ...CODIGO, token: TOKEN }]) expect(leerPedidoDeCorreo("entrar", p)).toEqual(p);
    expect(leerPedidoDeCorreo("perdida", { ...CODIGO, cuenta: C })).toEqual({ ...CODIGO, cuenta: C });
  });

  it("un campo de más, de menos o mal escrito no pasa", () => {
    const malos: Array<[(typeof RUTAS_DE_CORREO)[number], unknown]> = [
      ["pedir", null],
      ["pedir", { ...PEDIR, otro: 1 }],
      ["pedir", { ...PEDIR, idioma: "pt" }],
      ["pedir", { ...PEDIR, para: "crear" }],
      ["pedir", { ...PEDIR, correo: "" }],
      ["pedir", { ...PEDIR, correo: "a".repeat(255) }],
      ["pedir", { ...PEDIR, ventana: "corta" }],
      ["pedir", { ...PEDIR, marca: "b".repeat(64) }],
      ["pedir", { ...PEDIR, marca: undefined }],
      ["entrar", { ...CODIGO, marca: MARCA }],
      ["pedir", { correo: PEDIR.correo, idioma: "es", ventana: VENTANA }],
      ["entrar", {}],
      ["entrar", { token: "no-es-un-token" }],
      ["entrar", { ...CODIGO, codigo: 48291 }],
      ["entrar", { ...CODIGO, codigo: "48291" }],
      ["entrar", { ...CODIGO, codigo: "482 913" }],
      ["entrar", { ...CODIGO, codigo: "48291\n" }],
      ["entrar", { ...CODIGO, token: "x" }],
      ["entrar", { ...CODIGO, cuenta: C }],
      ["entrar", { correo: CODIGO.correo, codigo: CODIGO.codigo }],
      ["perdida", CODIGO],
      ["perdida", { ...CODIGO, cuenta: "GABC" }],
      ["perdida", { token: TOKEN, cuenta: C }],
    ];
    for (const [ruta, p] of malos) expect(leerPedidoDeCorreo(ruta, p), `${ruta} ${JSON.stringify(p)}`).toBeNull();
    expect(revisarPedidoDeCorreo("pedir", "{")).toEqual({ ok: false, motivo: "cuerpo" });
    expect(revisarPedidoDeCorreo("pedir", null)).toEqual({ ok: false, motivo: "cuerpo" });
    expect(revisarPedidoDeCorreo("pedir", " ".repeat(MAX_CUERPO + 1))).toEqual({ ok: false, motivo: "cuerpo" });
    expect(revisarPedidoDeCorreo("pedir", "{}")).toEqual({ ok: false, motivo: "forma" });
  });

  it("un motivo que ya existía sale con el estado de siempre", () => {
    for (const [motivo, estado] of Object.entries(ERRORES_DE_CORREO)) if (esMotivo(motivo)) expect(estado, motivo).toBe(ERRORES[motivo].estado);
    for (const r of RUTAS_DE_CORREO) expect(new Set(MOTIVOS_DE_CORREO[r]).size, r).toBe(MOTIVOS_DE_CORREO[r].length);
  });

  it("cuando acá no sale un código: esperar si es un momento, y si no el del proveedor, con el aviso si pudo haber una cuenta de acá", () => {
    const con = (que: ReturnType<typeof sinCodigoDeAca>, entro = false) => MOTIVOS_DE_CORREO.pedir.filter((motivo) => sinCodigoDeAca({ motivo }, 0, entro) === que).sort();
    expect(con("proveedor")).toEqual(["no-existe"]);
    expect(con("proveedor-con-aviso")).toEqual(["apagado", "interno", "ip", "no-salio", "tope"]);
    expect(con(null)).toEqual(["correo", "cuerpo", "forma", "gmail", "metodo", "origen"]);
    // En un aparato donde ya se entró con un código de acá, nunca lleva a la otra cuenta.
    expect(con("mas-tarde", true)).toEqual(["apagado", "interno", "ip", "no-existe", "no-salio", "tope"]);
    expect([con("proveedor", true), con("proveedor-con-aviso", true)]).toEqual([[], []]);
    const espera = (falta: number, entro: boolean) => sinCodigoDeAca({ motivo: "espera", reintentarEn: 1_000 + falta }, 1_000, entro);
    expect([espera(ESPERA_CORTA_MS, false), espera(ESPERA_CORTA_MS, true)]).toEqual(["esperar", "esperar"]);
    expect([espera(ESPERA_CORTA_MS + 1, false), espera(ESPERA_CORTA_MS + 1, true)]).toEqual(["proveedor-con-aviso", "mas-tarde"]);
  });

  it("el aviso de antes del proveedor está en los dos idiomas, y el inglés sin tildes", () => {
    expect(ANTES_DEL_PROVEEDOR.en).toMatch(/^[\x20-\x7e]+$/);
    for (const t of Object.values(ANTES_DEL_PROVEEDOR)) expect(t).not.toMatch(/[;«»·—–→]/);
  });

  it("las respuestas: exactamente sus campos, y cada motivo solo en su ruta", () => {
    const sujeto = "a".repeat(64);
    expect(problemaDeRespuestaDeCorreo("pedir", 200, { vence: 2, otroEn: 1 })).toBeNull();
    expect(problemaDeRespuestaDeCorreo("pedir", 200, { vence: 2, otroEn: 1, existe: true })).toBe("pedir");
    expect(problemaDeRespuestaDeCorreo("pedir", 200, { vence: 2, otroEn: 1, soloCuentas: true })).toBeNull();
    expect(problemaDeRespuestaDeCorreo("pedir", 200, { vence: 2, otroEn: 1, soloCuentas: false })).toBe("pedir");
    expect(problemaDeRespuestaDeCorreo("entrar", 200, { sesion: SESION, vence: 1, sujeto })).toBeNull();
    expect(problemaDeRespuestaDeCorreo("entrar", 200, { sesion: SESION, vence: 1 })).toBe("entrar");
    expect(problemaDeRespuestaDeCorreo("entrar", 200, { sesion: SESION, vence: 1, sujeto, marca: MARCA })).toBeNull();
    expect(problemaDeRespuestaDeCorreo("entrar", 200, { sesion: SESION, vence: 1, sujeto, marca: "x" })).toBe("entrar");
    expect(problemaDeRespuestaDeCorreo("perdida", 200, { estado: "perdida", sesion: SESION, vence: 1, sujeto, marca: MARCA })).toBeNull();
    expect(problemaDeRespuestaDeCorreo("perdida", 200, { estado: "perdida", sesion: SESION, vence: 1, sujeto })).toBe("perdida");
    expect(problemaDeRespuestaDeCorreo("entrar", 401, { motivo: "codigo", razon: "muchos" })).toBeNull();
    expect(problemaDeRespuestaDeCorreo("entrar", 401, { motivo: "codigo", razon: "otra" })).toBe("campos");
    expect(problemaDeRespuestaDeCorreo("entrar", 400, { motivo: "codigo", razon: "muchos" })).toBe("estado");
    expect(problemaDeRespuestaDeCorreo("pedir", 409, { motivo: "falta-google" })).toBe("motivo");
    expect(problemaDeRespuestaDeCorreo("perdida", 409, { motivo: "falta-google" })).toBeNull();
    expect(problemaDeRespuestaDeCorreo("pedir", 429, { motivo: "espera", reintentarEn: 5 })).toBeNull();
    expect(problemaDeRespuestaDeCorreo("pedir", 503, { motivo: "tope", reintentarEn: 5 })).toBeNull();
    expect(problemaDeRespuestaDeCorreo("pedir", 503, { motivo: "tope" })).toBe("campos");
    expect(problemaDeRespuestaDeCorreo("pedir", 503, null)).toBe("no-es-objeto");
  });
});
