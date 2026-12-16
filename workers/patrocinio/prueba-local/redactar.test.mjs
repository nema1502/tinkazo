import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Keypair } from "@stellar/stellar-sdk";
import { afterEach, describe, expect, it } from "vitest";
import { CLAVES_SECRETAS, TAPADO, crearRedactor, secretosParaRedactar, valoresDeDevVars } from "./redactar.mjs";

const AQUI = dirname(fileURLToPath(import.meta.url));
const SEMILLA = Keypair.random().secret();
const SESION = "tk1.eyJwIjoiYWJjIn0.mac-de-la-sesion_123";
const TOKEN = "eyJhbGciOiJSUzI1NiIsImtpZCI6ImsxIn0.eyJzdWIiOiJzdWItcHJ1ZWJhIn0.firma-del-token";
const carpetas = [];
afterEach(() => {
  while (carpetas.length) rmSync(carpetas.pop(), { recursive: true, force: true });
});

describe("lo que se imprime sale tapado", () => {
  const r = crearRedactor(["valor-conocido-de-la-corrida-123", "corto"]);

  it("las claves de sesiones, tokens, autorizaciones y secretos, a cualquier profundidad y con cualquier valor", () => {
    const respuesta = {
      sesion: SESION,
      vence: 123,
      datos: { token: { crudo: TOKEN }, lista: [{ Authorization: "Bearer abc" }, { sesiones: [SESION] }], autorizacion: 5, SESION_SECRETO: "x" },
      motivo: "ya",
    };
    const tapada = r.valor(respuesta);
    expect(tapada).toEqual({ sesion: TAPADO, vence: 123, datos: { token: TAPADO, lista: [{ Authorization: TAPADO }, { sesiones: TAPADO }], autorizacion: TAPADO, SESION_SECRETO: TAPADO }, motivo: "ya" });
    // La respuesta de verdad no se toca.
    expect(respuesta.sesion).toBe(SESION);
    for (const k of ["sesion", "token", "id_token", "authorization", "Autorizacion", "PERSONA_SECRETO_V1", "clientSecret"]) expect(CLAVES_SECRETAS.test(k), k).toBe(true);
    for (const k of ["motivo", "estado", "vence", "regalo", "desafio", "llaves", "sorteos", "cuenta"]) expect(CLAVES_SECRETAS.test(k), k).toBe(false);
  });

  it("por un pedazo del nombre: adminToken, ADMIN_TOKEN, x-admin-token, sesionA, password, cookie, jwt, semilla y clave", () => {
    for (const k of ["adminToken", "ADMIN_TOKEN", "x-admin-token", "sesionA", "password", "Contraseña", "cookie", "Set-Cookie", "jwt", "idJwt", "seed", "semillaFria", "clave", "CLAVE_PATROCINADOR", "privateKey", "apiKey", "credentials", "authToken"]) {
      expect(CLAVES_SECRETAS.test(k), k).toBe(true);
    }
    // Un valor corto y sin forma conocida, bajo una de esas claves, no sale.
    expect(r.valor({ adminToken: "abc", password: "hunter2", cookie: "s=1", jwt: "x.y.z", motivo: "ya" })).toEqual({ adminToken: TAPADO, password: TAPADO, cookie: TAPADO, jwt: TAPADO, motivo: "ya" });
  });

  it("los bytes no salen como números, y un Map o un Set se tapan como un objeto o una lista", () => {
    const bytes = Buffer.from("secreto en bytes");
    expect(r.valor({ datos: bytes, crudo: new Uint8Array([1, 2, 3]) })).toEqual({ datos: "[16 bytes]", crudo: "[3 bytes]" });
    expect(r.json(new Map([["sesion", SESION], ["motivo", `con ${SEMILLA}`]]))).toBe(`{"sesion":"${TAPADO}","motivo":"con [semilla]"}`);
    expect(r.valor(new Set([SESION, "ya"]))).toEqual(["[sesion]", "ya"]);
    expect(r.valor({ n: 10n })).toEqual({ n: "10" });
  });

  it("en cualquier texto: semillas, sesiones tk1., tokens con forma de JWT, lo que va detrás de Bearer y los valores conocidos", () => {
    const t = r.texto(`clave ${SEMILLA}, sesión ${SESION}, token=${TOKEN}; Authorization: Bearer abc.def-ghi y valor-conocido-de-la-corrida-123`);
    for (const x of [SEMILLA, SESION, TOKEN, "abc.def-ghi", "valor-conocido-de-la-corrida-123"]) expect(t).not.toContain(x);
    expect(t).toContain("[semilla]");
    expect(t).toContain("[sesion]");
    expect(t).toContain("[token]");
    expect(t).toContain(`Bearer ${TAPADO}`);
    expect(t).toContain("[secreto]");
    // Una semilla sin su suma de control también: la forma alcanza.
    expect(r.texto(`S${"A".repeat(55)}`)).toBe("[semilla]");
    // Un valor de menos de 8 caracteres no se busca: taparlo rompería el texto entero.
    expect(r.texto("corto y claro")).toBe("corto y claro");
  });

  it("los textos dentro de un objeto, los errores con su pila y los ciclos", () => {
    const e = new Error(`falló con ${SESION}`);
    expect(r.texto(e)).not.toContain(SESION);
    expect(r.texto(e)).toContain("falló con [sesion]");
    const ciclo = { detalle: `usa ${SEMILLA}` };
    ciclo.yo = ciclo;
    expect(r.valor(ciclo)).toEqual({ detalle: "usa [semilla]", yo: "[ciclo]" });
    expect(r.json({ a: [TOKEN] })).toBe('{"a":["[token]"]}');
    expect(r.json(null)).toBe("null");
  });

  it("suma valores después de nacer, y el más largo se tapa entero", () => {
    const x = crearRedactor();
    x.sumar(["secreto-largo-de-la-corrida", "secreto-largo"]);
    expect(x.texto("a secreto-largo-de-la-corrida b secreto-largo c")).toBe("a [secreto] b [secreto] c");
  });

  it("los valores de .dev.vars como los lee dotenv: export, comillas dobles o simples y comentarios detrás", () => {
    const texto = [
      "# comentario",
      `CLAVE_PATROCINADOR=${SEMILLA}`,
      'ADMIN_TOKEN="abcdef0123456789"',
      "VACIA=",
      "export OTRA=valor-exportado-123",
      "SIMPLE='valor-entre-simples'",
      "CON_NOTA=valor-con-nota # una nota",
      'DOBLE_NOTA="valor # adentro" # afuera',
      "  NUMERAL=abc#def",
    ].join("\r\n");
    expect(valoresDeDevVars(texto)).toEqual([SEMILLA, "abcdef0123456789", "valor-exportado-123", "valor-entre-simples", "valor-con-nota", "valor # adentro", "abc#def"]);
  });

  it("los valores de .dev.vars que se tapan no incluyen las cuentas públicas, tampoco en una lista con comas", () => {
    const c = mkdtempSync(join(tmpdir(), "redactar-"));
    carpetas.push(c);
    const cuenta = Keypair.random().publicKey();
    writeFileSync(join(c, ".prueba.json"), JSON.stringify({ worker: SEMILLA, aviso: "SOLO TESTNET", patrocinadora: cuenta }));
    const contrato = "CDNWNY26VWXM7ISXJD2OFWDUAPIOAJTR5TMAXFFHWWUHZWGCEWDKYV3A";
    const otra = Keypair.random().publicKey();
    writeFileSync(join(c, ".dev.vars"), `export ADMIN_TOKEN='token-de-admin-1234' # la de la corrida\nCUENTA_PATROCINADORA=${cuenta}\nPATROCINADORES_APP=${cuenta},${otra}\nCONTRATO=${contrato}\nMEZCLA=${otra},valor-secreto-mezclado\n`);
    const v = secretosParaRedactar(c);
    expect(v).toContain(SEMILLA);
    expect(v).toContain("token-de-admin-1234");
    expect(v).toContain("valor-secreto-mezclado");
    for (const publica of [cuenta, otra, contrato, `${cuenta},${otra}`]) expect(v, publica).not.toContain(publica);
    expect(v).not.toContain("SOLO TESTNET");
    // Y una cuenta pública que aparece en un error se sigue viendo.
    expect(crearRedactor(v).texto(`la patrocinadora ${cuenta} no contesta`)).toBe(`la patrocinadora ${cuenta} no contesta`);
  });
});

describe("lo que imprime probar-llave.mjs cuando una prueba falla", () => {
  it("contra un portero que contesta con sesiones, tokens y semillas, nada de eso llega a la consola", async () => {
    const ADMIN = "clave-de-administracion-de-la-corrida";
    const cuerpo = JSON.stringify({
      sesion: SESION,
      token: TOKEN,
      detalle: `la semilla ${SEMILLA} y Bearer ${TOKEN}`,
      autorizaciones: ["una"],
      anidado: [{ sesion: SESION }],
      eco: ADMIN,
      motivo: "otra-cosa",
    });
    const servidor = createServer((_, res) => res.writeHead(500, { "Content-Type": "application/json" }).end(cuerpo));
    await new Promise((listo) => servidor.listen(0, "127.0.0.1", listo));
    try {
      const { codigo, salida } = await new Promise((listo) => {
        const hijo = spawn(process.execPath, [join(AQUI, "..", "probar-llave.mjs"), `http://127.0.0.1:${servidor.address().port}`, "--fase", "limpio"], {
          env: { PATH: process.env.PATH ?? "", SystemRoot: process.env.SystemRoot ?? "", PORTERO_PRUEBA_ADMIN: ADMIN },
          stdio: ["ignore", "pipe", "pipe"],
        });
        let salida = "";
        hijo.stdout.on("data", (d) => (salida += d));
        hijo.stderr.on("data", (d) => (salida += d));
        hijo.on("close", (c) => listo({ codigo: c, salida }));
      });
      // Fallaron pruebas (y la prueba no pudo seguir), y se mostró lo que contestó el portero.
      expect(codigo, salida).toBe(2);
      expect(salida).toMatch(/FALLA el portero contesta \(500 /);
      expect(salida).toContain(`"sesion":"${TAPADO}"`);
      expect(salida).toContain("la prueba no pudo seguir");
      for (const x of [SESION, TOKEN, SEMILLA, ADMIN, "mac-de-la-sesion"]) expect(salida, x).not.toContain(x);
    } finally {
      await new Promise((listo) => servidor.close(listo));
    }
  });
});

describe("un secreto de .dev.vars con espacios", () => {
  it("se tapa igual en un texto, entero, y una cuenta pública sola sigue a la vista", () => {
    const c = mkdtempSync(join(tmpdir(), "redactar-espacios-"));
    carpetas.push(c);
    const cuenta = Keypair.random().publicKey();
    writeFileSync(join(c, ".dev.vars"), `FRASE="una frase secreta con espacios"\nJSON='{"clave": "valor de adentro"}'\nCUENTA=${cuenta}\n`);
    const r = crearRedactor(secretosParaRedactar(c));
    expect(r.texto("falló con una frase secreta con espacios al final")).toBe("falló con [secreto] al final");
    expect(r.texto('vino {"clave": "valor de adentro"} en el cuerpo')).toBe("vino [secreto] en el cuerpo");
    expect(r.texto(`la cuenta ${cuenta}`)).toBe(`la cuenta ${cuenta}`);
  });
});
