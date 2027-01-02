// @vitest-environment jsdom
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CLAVE_DEL_PILOTO_DE_PACKS, VIDA_DEL_PILOTO_DE_PACKS_MS, anotarElPilotoDePacks, packsALaVista } from "./bandera";
import { packsQueViajaron, problemasDeLosPacks } from "./en-el-build";
import { archivoDelQr, guardarElQr } from "./guardar-qr";
import { VIDA_DE_LA_MARCA_MS, anotarLaCompra, leerMarca, olvidarMarca } from "./marca";
import { servicioDePacks } from "./servicio";
import { TEXTOS_DE_LOS_TERMINOS, conLosPacks, sumarLosPacksAlDiccionario } from "./terminos";
import { TEXTOS_DEL_DEPOSITO } from "./textos-deposito";
import { TEXTOS_DE_PACKS, bolivianosDichos, dolaresDichos, nombresEnElBanco } from "./textos";

/** La bandera, el armado, los Términos, los textos y las piezas chicas de comprar un pack de eventos. */

const raiz = (f: string): string => readFileSync(join(process.cwd(), f), "utf8");
const BIEN = { VITE_ALTA: "1", VITE_PATROCINIO_URL_MAINNET: "https://portero.example.org", VITE_LLAVE: "1", VITE_INGRESO_PROPIO: "1" };
afterEach(() => {
  anotarElPilotoDePacks("no");
  localStorage.clear();
  vi.restoreAllMocks();
});

describe("la bandera", () => {
  it("1, todos. Piloto, la marca de este navegador por 30 días. Lo demás, nadie", () => {
    const ahora = 1_800_000_000_000;
    expect([packsALaVista("1"), packsALaVista("piloto", ahora), packsALaVista("", ahora), packsALaVista(undefined, ahora)]).toEqual([true, false, false, false]);
    localStorage.setItem(CLAVE_DEL_PILOTO_DE_PACKS, String(ahora));
    expect([packsALaVista("piloto", ahora), packsALaVista("piloto", ahora + VIDA_DEL_PILOTO_DE_PACKS_MS), packsALaVista("0", ahora)]).toEqual([true, false, false]);
    anotarElPilotoDePacks("compra", ahora);
    expect(packsALaVista("piloto", ahora)).toBe(true);
    anotarElPilotoDePacks("no", ahora);
    expect(packsALaVista("piloto", ahora)).toBe(false);
  });

  it("un valor raro, o prendida sin el servicio, frena el armado. Apagada, nunca", () => {
    for (const v of [undefined, "", "0", "false"]) expect(problemasDeLosPacks({ VITE_PACKS_QR: v }), v).toEqual([]);
    expect(problemasDeLosPacks({ VITE_PACKS_QR: "si" })).toHaveLength(1);
    for (const v of ["1", "piloto"]) {
      expect(problemasDeLosPacks({ VITE_PACKS_QR: v, ...BIEN })).toEqual([]);
      expect(problemasDeLosPacks({ VITE_PACKS_QR: v })).toHaveLength(2);
      for (const falta of ["VITE_LLAVE", "VITE_INGRESO_PROPIO"]) expect(problemasDeLosPacks({ VITE_PACKS_QR: v, ...BIEN, [falta]: "piloto" })).toHaveLength(1);
      expect(problemasDeLosPacks({ VITE_PACKS_QR: v, ...BIEN, VITE_COMPRA_QR: "1" })).toHaveLength(1);
    }
    // Con las banderas publicadas de hoy no pide ni toca nada.
    expect(problemasDeLosPacks({ ...BIEN, VITE_PACKS_QR: "1", VITE_RAMPA: "premios", VITE_VOTO_POR_CONTENIDO: "1", VITE_PAGAR_CON_GOOGLE: "1" })).toEqual([]);
  });

  it("apagada, el armado se frena si un trozo trae algo de acá", () => {
    const trozo = (id: string, largo: number) => [{ fileName: "assets/a.js", modulos: [{ id, largo }] }];
    for (const id of ["/sitio/src/packs/arranque.ts", "C:\\sitio\\src\\packs\\packs.css?used"]) {
      expect(packsQueViajaron(trozo(id, 9), false)).toEqual(["assets/a.js"]);
      expect(packsQueViajaron(trozo(id, 0), false)).toEqual([]);
      expect(packsQueViajaron(trozo(id, 9), true)).toEqual([]);
    }
    expect(packsQueViajaron(trozo("/sitio/src/main.ts", 9), false)).toEqual([]);
  });

  it("en el sitio, cada uso va detrás del literal de la bandera", () => {
    const src = join(process.cwd(), "src");
    const LITERAL = '(import.meta.env.VITE_PACKS_QR === "1" || import.meta.env.VITE_PACKS_QR === "piloto")';
    const usan = readdirSync(src, { recursive: true, encoding: "utf8" })
      .map((f) => f.replace(/\\/g, "/"))
      .filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts") && !f.startsWith("packs/") && /(?:from|import\() ?"[./]*packs\//.test(readFileSync(join(src, f), "utf8")));
    expect(usan.sort()).toEqual(["ingreso/cuenta.ts", "ingreso/entrada.ts", "main.ts", "sitio/en-el-build.ts", "ui/cuenta-lista-flujo.ts"]);
    for (const f of usan.filter((x) => x !== "sitio/en-el-build.ts")) expect(raiz(`src/${f}`).includes(LITERAL) || raiz(`src/${f}`).includes(`if ${LITERAL}`), f).toBe(true);
  });
});

describe("los Términos", () => {
  const PAGINA = raiz("terminos.html");
  const con = { VITE_PACKS_QR: "1" };

  it("apagada, la página y el diccionario salen tal cual", () => {
    for (const v of [undefined, "", "0"]) {
      expect(conLosPacks({ VITE_PACKS_QR: v }, PAGINA)).toBe(PAGINA);
      const T = { es: { a: 1 }, en: { a: 2 } };
      sumarLosPacksAlDiccionario(T, { VITE_PACKS_QR: v });
      expect(T).toEqual({ es: { a: 1 }, en: { a: 2 } });
    }
    expect(PAGINA).not.toContain("tmPacks");
  });

  it("prendida, también en piloto: una sola vez, y dice qué se compra, a dónde va lo que se paga, de quién es lo que queda y qué se guarda", () => {
    for (const v of ["1", "piloto"]) {
      const salida = conLosPacks({ VITE_PACKS_QR: v }, PAGINA);
      expect(conLosPacks({ VITE_PACKS_QR: v }, salida)).toBe(salida);
      const nota = new DOMParser().parseFromString(salida, "text/html").querySelector("#packs");
      const texto = nota?.textContent ?? "";
      for (const t of ["eventos para sortear", "7 días", "no vence", "te devolvemos lo que no usaste", "guarda", "la compra se hace a tu nombre", "una cuenta tuya en la red Polygon", "Koywe o Administradora de Tarjetas de Crédito", "Se reconoce solo el USDC de Circle.", "BNB Smart Chain", "US$ 0,25 menos, los ponemos nosotros", "vuelve a esa cuenta tuya", "Lo que quede en esa cuenta es tuyo", "desde qué país te conectás. No lo guarda."]) expect(texto, t).toContain(t);
      expect(nota?.querySelectorAll("[data-i], [data-i-html]")).toHaveLength(10);
    }
    const T = { es: {}, en: {} } as Record<"es" | "en", Record<string, unknown>>;
    sumarLosPacksAlDiccionario(T, con);
    expect(Object.keys(T.es)).toEqual(Object.keys(T.en));
  });

  it("por este camino no se verifica a nadie: no lo dice, ni lo promociona", () => {
    const todo = JSON.stringify([TEXTOS_DE_LOS_TERMINOS, TEXTOS_DE_PACKS]);
    expect(todo).not.toMatch(/identidad|identity|carnet|documento|\bID card|verific|verify/iu);
  });
});

describe("los textos", () => {
  it("las mismas claves, sin signos raros ni palabras de adentro, y el inglés en ASCII", () => {
    expect(Object.keys(TEXTOS_DE_PACKS.en)).toEqual(Object.keys(TEXTOS_DE_PACKS.es));
    for (const juego of [TEXTOS_DE_PACKS, TEXTOS_DE_LOS_TERMINOS])
      for (const l of ["es", "en"] as const)
        for (const [k, v] of Object.entries(juego[l])) {
          expect(v, k).not.toMatch(/[;«»·—–→←]/u);
          // El USDC se nombra solo donde se dice qué se reconoce.
          if (k !== "tmPacksDep") expect(v, k).not.toMatch(/usdc/iu);
          expect(v, k).not.toMatch(/xlm|stellar|blockchain|wallet address|passkey|token|rifa|raffle|ticket|boleto|apuesta|lotería/iu);
          // La red y la otra billetera se nombran solo donde hacen falta: al mandar lo que quedó, y en los Términos.
          if (!["mandarL", "direccion", "tmPacksQr", "tmPacksQueda", "tmPacksDep"].includes(k)) expect(v, k).not.toMatch(/polygon|billetera|wallet|\bred\b/iu);
          // Un botón no dice huella: hay celulares que miran la cara y compus que piden una clave.
          if (v.length < 30) expect(v, k).not.toMatch(/huella|fingerprint/iu);
          if (l === "en") expect(v, k).toMatch(/^[\x20-\x7e]+$/);
        }
    expect(nombresEnElBanco("en")).toMatch(/^[\x20-\x7e]+$/);
  });

  it("los del depósito: las mismas claves y signos. USDC y las redes se dicen solo ahí, y lo de adentro nunca", () => {
    expect(Object.keys(TEXTOS_DEL_DEPOSITO.en)).toEqual(Object.keys(TEXTOS_DEL_DEPOSITO.es));
    for (const l of ["es", "en"] as const)
      for (const [k, v] of Object.entries(TEXTOS_DEL_DEPOSITO[l])) {
        expect(v, k).not.toMatch(/[;«»·—–→←]/u);
        expect(v, k).not.toMatch(/xlm|blockchain|passkey|token|\bgas\b|contrat|contract|memo|rifa|raffle|ticket|boleto|apuesta|lotería|venc|expir|huella|fingerprint/iu);
        // La otra billetera se nombra solo al mandar lo que quedó.
        if (k !== "redDe") expect(v, k).not.toMatch(/billetera|wallet/iu);
        if (l === "en") expect(v, k).toMatch(/^[\x20-\x7e]+$/);
      }
  });

  it("los montos como se leen", () => {
    const d = (s: string): string => s.replace(/\u00a0/g, " ");
    expect([d(bolivianosDichos("50", "es")), d(bolivianosDichos("50.00", "es")), d(dolaresDichos("4.49", "es")), d(dolaresDichos("4.5", "en"))]).toEqual(["Bs 50", "Bs 50", "US$ 4,49", "US$ 4.50"]);
  });
});

describe("lo que se recuerda de la compra", () => {
  it("vale nueve días, es de quien compró y se borra por su número", () => {
    anotarLaCompra("7KQ2M9XA", "ana", {}, 1_000);
    anotarLaCompra("7KQ2M9XA", "ana", { cerrada: true }, 5_000);
    expect(leerMarca("ana", 6_000)).toMatchObject({ desde: 1_000, cerrada: true });
    expect(leerMarca("nora", 6_000)).toBeNull();
    expect(leerMarca("ana", 2_000 + VIDA_DE_LA_MARCA_MS)).toBeNull();
    anotarLaCompra("7KQ2M9XA", "ana");
    olvidarMarca("ABCD2345", "ana");
    expect(leerMarca("ana")).not.toBeNull();
    olvidarMarca("7KQ2M9XA", "ana");
    expect(leerMarca("ana")).toBeNull();
    localStorage.setItem("tinkazo.packs.compra", "{roto");
    expect(leerMarca("ana")).toBeNull();
  });
});

describe("lo que se le pregunta al servicio", () => {
  const con = (estado: number, cuerpo: unknown) => {
    const idas: { url: URL; o: RequestInit }[] = [];
    const pedir = (async (u: string, o: RequestInit) => (idas.push({ url: new URL(u), o }), new Response(JSON.stringify(cuerpo), { status: estado }))) as unknown as typeof fetch;
    return { s: servicioDePacks("https://portero.example.org", pedir), idas };
  };

  it("va con la sesión y dice el pack, o el número de la compra", async () => {
    const { s, idas } = con(200, { estado: "ninguna" });
    await s.preparar("t", "eventos10", { con: "qr", visto: { forma: "qr-bo", monto: "50" } });
    await s.estado("t", "7KQ2M9XA");
    await s.estado("t", null);
    expect(idas.map((i) => [i.o.method, i.url.pathname, i.url.search])).toEqual([["POST", "/v1/packs/qr/preparar", ""], ["GET", "/v1/packs/qr/estado", "?orden=7KQ2M9XA"], ["GET", "/v1/packs/qr/estado", ""]]);
    expect(idas[0]?.o.body).toBe('{"producto":"eventos10","con":"qr","visto":{"forma":"qr-bo","monto":"50"}}');
    for (const i of idas) expect(new Headers(i.o.headers).get("Authorization")).toBe("Bearer t");
  });

  it("pide la lista para pagar, y lo firmado de una salida va con su número", async () => {
    const { s, idas } = con(200, {});
    await s.oferta(null);
    await s.sacar("t", "0x1");
    await s.sacarFirmar("t", { orden: "7KQ2M9XA", monto: 1, credencial: "a", authenticatorData: "b", clientDataJSON: "c", firma: "d" });
    await s.cuenta("t");
    expect(idas.map((i) => i.url.pathname + i.url.search)).toEqual(["/v1/alta/precios?pagar=1", "/v1/packs/sacar/preparar", "/v1/packs/sacar/firmar", "/v1/packs/cuenta"]);
    expect(JSON.parse(String(idas[2]?.o.body))).toEqual({ id: "7KQ2M9XA", monto: 1, credencial: "a", authenticatorData: "b", clientDataJSON: "c", firma: "d" });
  });

  it("lo que no contesta, no se entiende o dice que no, con su motivo y sin lanzar", async () => {
    expect(await con(401, { motivo: "sesion" }).s.estado("t", null)).toEqual({ ok: false, motivo: "sesion" });
    expect(await con(429, { motivo: "intentos", reintentarEn: 5 }).s.preparar("t", "eventos10")).toEqual({ ok: false, motivo: "intentos", reintentarEn: 5 });
    expect(await con(409, { motivo: "semana", desde: 9 }).s.preparar("t", "eventos10")).toEqual({ ok: false, motivo: "semana", desde: 9 });
    expect(await con(404, {}).s.oferta(null)).toEqual({ ok: false, motivo: "apagado" });
    expect(await con(200, { estado: "raro" }).s.estado("t", null)).toEqual({ ok: false, motivo: "sin-red" });
    const cortado = servicioDePacks("https://portero.example.org", (async () => Promise.reject(new Error("x"))) as unknown as typeof fetch);
    expect(await cortado.estado("t", null)).toEqual({ ok: false, motivo: "sin-red" });
  });
});

describe("guardar el QR", () => {
  const QR = `data:image/png;base64,${btoa("un dibujo")}`;

  it("arma la foto tal cual llegó, y lo que no es una imagen no", () => {
    const f = archivoDelQr(QR);
    expect([f?.name, f?.type, f?.size]).toEqual(["qr-tinkazo.png", "image/png", 9]);
    expect(archivoDelQr("data:text/html;base64,AAAA")).toBeNull();
    expect(archivoDelQr("data:image/png;base64,%%%")).toBeNull();
  });

  it("en un iPhone abre la hoja del teléfono, y cerrarla no es un error", async () => {
    const f = archivoDelQr(QR) as File;
    const de = (share: () => Promise<void>) => vi.stubGlobal("navigator", { userAgent: "iPhone", maxTouchPoints: 5, canShare: () => true, share });
    de(async () => undefined);
    expect(await guardarElQr(f)).toBe(true);
    de(async () => Promise.reject(new DOMException("no", "AbortError")));
    expect(await guardarElQr(f)).toBeNull();
    vi.unstubAllGlobals();
  });
});
