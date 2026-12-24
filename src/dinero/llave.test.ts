/**
 * SI ALGUNA DE ESTAS PRUEBAS FALLA, NO SE CAMBIAN LOS VECTORES. Cada renglón de `docs/vectores-dinero.json` es la forma en que la huella de una
 * persona encuentra su cuenta. Si el cálculo diera otra cosa, todas las que ya abrieron la suya la perderían, con su dinero adentro, y nadie
 * se lo podría devolver. Lo que está mal es el cambio que hizo fallar la prueba.
 *
 * Los vectores se calcularon aparte, con el cifrado de Node, y acá se vuelven a calcular así: el código y su comprobación no comparten librería.
 */
import { createHash, createPrivateKey, createPublicKey, hkdfSync, verify } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { inspect } from "node:util";
import { StrKey } from "@stellar/stellar-sdk/base";
import { describe, expect, it } from "vitest";
import { Llave, llaveDe, LUGAR_DE_LA_HUELLA, PEDIDO_A_LA_HUELLA, pedidoALaHuella, pisar, SAL_DE_LA_LLAVE, semillaDe, TEXTO_DE_LA_LLAVE } from "./llave";

const CRUDO = readFileSync(new URL("../../docs/vectores-dinero.json", import.meta.url), "utf8").replaceAll("\r\n", "\n");
const vectores = JSON.parse(CRUDO) as { version: number; huella: { lugar: string; pedido: string; pedidoEnBytes: string }; sal: string; texto: string; casos: { secreto: string; semilla: string; direccion: string }[] };
const bytes = (hex: string): Uint8Array => Uint8Array.from(hex.match(/../g) ?? [], (x) => Number.parseInt(x, 16));
const hex = (b: Uint8Array): string => Buffer.from(b).toString("hex");
const publicaDe = (semilla: Uint8Array) =>
  createPublicKey(createPrivateKey({ key: Buffer.concat([Buffer.from("302e020100300506032b657004220420", "hex"), semilla]), format: "der", type: "pkcs8" }));

describe("la llave que sale de la huella", () => {
  it("los vectores son los de siempre, byte por byte", () => {
    expect(createHash("sha256").update(CRUDO).digest("hex")).toBe("d33af34e3b18a4ffb0c74a28811d7667c9871cdb0ffa1b5957a0c0fdbfbe8f24");
    expect([vectores.version, vectores.sal, vectores.texto]).toEqual([1, "tinkazo dinero sal v1", "tinkazo dinero v1"]);
    expect([SAL_DE_LA_LLAVE, TEXTO_DE_LA_LLAVE]).toEqual([vectores.sal, vectores.texto]);
  });

  it("a qué dirección está atada la huella y qué se le pide: con otro dato, el secreto es otro", () => {
    expect([LUGAR_DE_LA_HUELLA, PEDIDO_A_LA_HUELLA]).toEqual(["dinero.tinkazo.app", "tinkazo dinero huella v1"]);
    expect(vectores.huella).toEqual({ lugar: LUGAR_DE_LA_HUELLA, pedido: PEDIDO_A_LA_HUELLA, pedidoEnBytes: hex(pedidoALaHuella()) });
    expect(hex(pedidoALaHuella())).toBe(Buffer.from("tinkazo dinero huella v1", "ascii").toString("hex"));
    pisar(pedidoALaHuella());
    expect(hex(pedidoALaHuella())).toBe(vectores.huella.pedidoEnBytes);
  });

  it.each(vectores.casos)("$direccion", ({ secreto, semilla, direccion }) => {
    expect(hex(semillaDe(bytes(secreto)))).toBe(semilla);
    expect(llaveDe(bytes(secreto)).direccion).toBe(direccion);
    // La segunda implementación, sin nada nuestro.
    expect(Buffer.from(hkdfSync("sha256", bytes(secreto), Buffer.from(vectores.sal), Buffer.from(vectores.texto), 32)).toString("hex")).toBe(semilla);
    expect(publicaDe(bytes(semilla)).export({ format: "der", type: "spki" }).subarray(-32)).toEqual(Buffer.from(StrKey.decodeEd25519PublicKey(direccion)));
  });

  it("cada secreto da otra cuenta", () => {
    expect(new Set(vectores.casos.map((c) => c.direccion)).size).toBe(vectores.casos.length);
  });

  it("el secreto puede venir como un pedazo de otro bloque de memoria", () => {
    const [caso] = vectores.casos;
    const bloque = new Uint8Array(48).fill(9);
    bloque.set(bytes(caso?.secreto ?? ""), 8);
    expect(llaveDe(bloque.subarray(8, 40)).direccion).toBe(caso?.direccion);
  });

  it("firma lo que la red acepta", () => {
    const { secreto = "", semilla = "" } = vectores.casos[4] ?? {};
    const hash = new Uint8Array(32).fill(3);
    expect(verify(null, hash, publicaDe(bytes(semilla)), llaveDe(bytes(secreto)).firmar(hash))).toBe(true);
  });
});

describe("el secreto y la semilla no se escapan", () => {
  const { secreto = "", semilla = "" } = vectores.casos[4] ?? {};

  it("un secreto mal hecho da un error que no lo muestra", () => {
    const malos: unknown[] = [new Uint8Array(0), bytes(secreto).subarray(1), new Uint8Array(33).fill(77), bytes(secreto).buffer, secreto, [...bytes(secreto)], null, undefined];
    for (const malo of malos) {
      expect(() => llaveDe(malo as Uint8Array)).toThrow(/^dinero: el secreto no son 32 bytes$/);
    }
  });

  it("un secreto ya pisado no abre una cuenta que sería la de todos", () => {
    const s = bytes(secreto);
    pisar(s);
    expect(hex(s)).toBe("00".repeat(32));
    expect(() => llaveDe(s)).toThrow("dinero: el secreto está vacío");
  });

  it("la llave no muestra la semilla de ninguna forma", () => {
    const llave = llaveDe(bytes(secreto));
    const visto = [JSON.stringify(llave), String(llave), inspect(llave, { depth: 9, showHidden: true }), JSON.stringify({ ...llave }), JSON.stringify(structuredClone(llave))].join(" ");
    expect(Object.keys(llave)).toEqual(["direccion"]);
    expect(visto).not.toContain(semilla);
    expect(visto).not.toContain([...bytes(semilla)].slice(0, 4).join(","));
    expect(visto).not.toContain([...bytes(semilla)].slice(0, 4).join(", "));
  });

  it("borrar pisa los mismos bytes, y después no firma", () => {
    const suya = bytes(semilla);
    const llave = new Llave(suya);
    llave.borrar();
    expect(hex(suya)).toBe("00".repeat(32));
    expect(() => llave.firmar(new Uint8Array(32))).toThrow("dinero: la llave ya se borró");
    expect(() => llave.borrar()).not.toThrow();
  });
});

describe("la carpeta es pura", () => {
  const aca = new URL("./", import.meta.url);
  const nuestros = readdirSync(aca).filter((a) => a.endsWith(".ts") && !a.endsWith(".test.ts"));

  it("solo importa las dos librerías de cifrado, el SDK de la red y a sí misma", () => {
    const traidos = nuestros.flatMap((a) => [...readFileSync(new URL(a, aca), "utf8").matchAll(/(?:from|import)\s*\(?\s*"([^"]+)"/g)].map((m) => m[1] ?? ""));
    expect([...new Set(traidos.filter((t) => !t.startsWith("./")))].sort()).toEqual([
      "@noble/curves/ed25519.js",
      "@noble/hashes/hkdf.js",
      "@noble/hashes/sha2.js",
      "@noble/hashes/utils.js",
      "@stellar/stellar-sdk/base",
    ]);
  });

  it.each(nuestros)("%s no usa la página, la red, el reloj, el azar ni los registros", (archivo) => {
    const codigo = readFileSync(new URL(archivo, aca), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
    expect(codigo).not.toMatch(/\b(document|window|navigator|localStorage|sessionStorage|fetch|Date|performance|setTimeout|console|crypto|Math\.random|process|import\.meta)\b/);
  });

  it("nada del sitio la baja: hoy no le suma un byte a ninguna página", () => {
    const src = new URL("../", import.meta.url);
    const archivos = readdirSync(src, { recursive: true, encoding: "utf8" }).map((a) => a.replaceAll("\\", "/"));
    const deAfuera = archivos.filter((a) => /\.(ts|js|css)$/.test(a) && !a.startsWith("dinero/"));
    expect(deAfuera.length).toBeGreaterThan(500);
    expect(deAfuera.filter((a) => /["'/]dinero\/(llave|casa|formas|papeles|leer)["']/.test(readFileSync(new URL(a, src), "utf8")))).toEqual([]);
  });
});
