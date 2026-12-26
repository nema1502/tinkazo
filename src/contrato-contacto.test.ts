import { describe, expect, it } from "vitest";
import { LO_QUE_SE_LEE, RENGLON_DE_HOY, VALE_LO_LEIDO_MS, consultaDelRenglon, leerCambio, leerNovedades, leerPedidoDelProveedor, leerRenglon, type RenglonLeido } from "./contrato-contacto";
import { crearClientePortero } from "./llave/portero-llave";

/** Lo que el sitio le dice al servicio de lo que leyó quien entra, y las novedades. */

const LEIDO: RenglonLeido = { version: RENGLON_DE_HOY, idioma: "es", aparato: "celular", novedades: true };

describe("lo que se lee", () => {
  it("cada versión en los dos idiomas, corta, sin palabras técnicas ni signos que no usamos, y el inglés en ASCII", () => {
    for (const { renglon, novedades } of Object.values(LO_QUE_SE_LEE)) {
      for (const t of [renglon.es, renglon.en, novedades.es, novedades.en]) {
        expect(t.length, t).toBeLessThan(70);
        expect(t, t).not.toMatch(/[;«»“”–—·→]|datos personales|consentimiento|encriptad|marketing|personal data|consent|encrypt/iu);
      }
      for (const t of [renglon.en, novedades.en]) expect(t).toMatch(/^[\x20-\x7e]+$/u);
    }
  });

  it("la versión 1 no cambia: es lo que leyó quien ya está guardado. Otras palabras son otra versión", () => {
    expect(LO_QUE_SE_LEE["1"]).toEqual({
      renglon: { es: "Con Google o Correo guardamos tu nombre y correo, para ayudarte.", en: "With Google or Email we keep your name and email, to help you." },
      novedades: { es: "Avisame de novedades", en: "Send me news" },
    });
  });
});

describe("la consulta de entrar", () => {
  it("va y vuelve igual, y las novedades van solo si se marcaron", () => {
    for (const r of [LEIDO, { ...LEIDO, novedades: false, idioma: "en", aparato: "compu" }] as const) expect(leerRenglon(new URLSearchParams(consultaDelRenglon(r)))).toEqual(r);
    expect(consultaDelRenglon({ ...LEIDO, novedades: false })).not.toHaveProperty("novedades");
  });

  it("si falta algo o no se entiende, no se leyó nada", () => {
    const bien = consultaDelRenglon(LEIDO);
    for (const mal of [{}, { ...bien, aviso: "0" }, { ...bien, aviso: "toString" }, { ...bien, idioma: "pt" }, { ...bien, aparato: "tele" }]) expect(leerRenglon(new URLSearchParams(mal)), JSON.stringify(mal)).toBeNull();
  });
});

describe("las novedades", () => {
  it("el cambio con sus dos claves y ninguna más, y la respuesta con las suyas", () => {
    expect(leerCambio({ novedades: true, frase: "1" })).toEqual({ novedades: true, frase: "1" });
    for (const mal of [null, [], {}, { novedades: true }, { novedades: 1, frase: "1" }, { novedades: true, frase: "2" }, { novedades: true, frase: "1", persona: "x" }]) expect(leerCambio(mal), JSON.stringify(mal)).toBeNull();
    expect(leerNovedades({ guardado: true, novedades: false })).toEqual({ guardado: true, novedades: false });
    for (const mal of [null, {}, { guardado: true }, { motivo: "no-existe" }]) expect(leerNovedades(mal)).toBeNull();
  });
});

describe("lo de quien entró con el código del proveedor", () => {
  it("el token con una sola cosa que hacer, o ninguna. Con algo de más o de menos, nada", () => {
    const cambio = { novedades: true, frase: "1" };
    for (const pide of [{}, { cambio }, { leido: LEIDO, hace: 0 }, { leido: LEIDO, hace: VALE_LO_LEIDO_MS }]) expect(leerPedidoDelProveedor({ pollar: "t", ...pide })).toEqual({ pollar: "t", pide });
    for (const mal of [null, {}, { pollar: 1 }, { pollar: "t", correo: "ana@example.org" }, { pollar: "t", cambio, leido: LEIDO, hace: 0 }, { pollar: "t", cambio, hace: 0 }, { pollar: "t", cambio: {} }, { pollar: "t", leido: { ...LEIDO, version: "9" }, hace: 0 }, { pollar: "t", leido: { ...LEIDO, correo: "ana@example.org" }, hace: 0 }]) expect(leerPedidoDelProveedor(mal), JSON.stringify(mal)).toBeNull();
  });

  it("lo leído dice cuánto hace que se leyó: sin eso, del futuro o de hace más de lo que vale, nada", () => {
    for (const hace of [undefined, null, "0", -1, 1.5, VALE_LO_LEIDO_MS + 1]) expect(leerPedidoDelProveedor({ pollar: "t", leido: LEIDO, hace }), String(hace)).toBeNull();
    expect(leerPedidoDelProveedor({ pollar: "t", leido: LEIDO })).toBeNull();
  });
});

describe("el cliente", () => {
  const con = (estado: number, cuerpo: unknown) => {
    const pedidos: Array<{ url: URL; init: RequestInit }> = [];
    const f = async (url: string | URL | Request, init: RequestInit = {}): Promise<Response> => (pedidos.push({ url: new URL(String(url)), init }), new Response(JSON.stringify(cuerpo), { status: estado }));
    return { pedidos, c: crearClientePortero({ base: "https://portero.example.org", fetch: f as typeof fetch }) };
  };

  it("al entrar, lo leído va en la consulta y el cuerpo es el de siempre: un servicio de antes entra igual", async () => {
    const { c, pedidos } = con(200, {});
    await c.entrar("a.b.c", LEIDO);
    await c.entrar("a.b.c");
    await c.entrar("a.b.c", null);
    expect(pedidos.map((p) => p.url.search)).toEqual(["?aviso=1&idioma=es&aparato=celular&novedades=1", "", ""]);
    for (const p of pedidos) expect(p.init.body).toBe('{"token":"a.b.c"}');
  });

  it("las novedades se preguntan y se cambian con la sesión. Sin una respuesta que se entienda, null", async () => {
    const { c, pedidos } = con(200, { guardado: true, novedades: true });
    expect(await c.novedades("tk1.a.b")).toEqual({ guardado: true, novedades: true });
    await c.novedades("tk1.a.b", { novedades: true, frase: "1" });
    expect(pedidos.map((p) => [p.url.pathname, p.init.method, p.init.body])).toEqual([["/v1/llave/novedades", "GET", undefined], ["/v1/llave/novedades", "POST", '{"novedades":true,"frase":"1"}']]);
    for (const p of pedidos) expect(p.init.headers).toMatchObject({ Authorization: "Bearer tk1.a.b" });
    expect(await con(404, { motivo: "no-existe" }).c.novedades("tk1.a.b")).toBeNull();
    expect(await con(200, "nada").c.novedades("tk1.a.b")).toBeNull();
    const corte = crearClientePortero({ base: "https://portero.example.org", fetch: (() => Promise.reject(new Error("corte"))) as typeof fetch });
    expect(await corte.novedades("tk1.a.b")).toBeNull();
  });

  it("con la sesión del proveedor, el token va en el cuerpo y nunca en la dirección. Lo que puede salir después, espera", async () => {
    const { c, pedidos } = con(200, { guardado: true, novedades: true });
    expect(await c.contacto("tok", { leido: LEIDO, hace: 5 })).toEqual({ guardado: true, novedades: true });
    expect(pedidos.map((p) => [p.url.pathname + p.url.search, p.init.method, JSON.parse(String(p.init.body))])).toEqual([["/v1/llave/contacto", "POST", { pollar: "tok", leido: LEIDO, hace: 5 }]]);
    for (const [estado, da] of [[503, "espera"], [502, "espera"], [404, null], [401, null], [429, null]] as const) expect(await con(estado, { motivo: "x" }).c.contacto("tok", {}), String(estado)).toBe(da);
    const corte = crearClientePortero({ base: "https://portero.example.org", fetch: (() => Promise.reject(new Error("corte"))) as typeof fetch });
    expect(await corte.contacto("tok", {})).toBe("espera");
  });
});
