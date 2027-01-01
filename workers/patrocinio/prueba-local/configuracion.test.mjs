import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Keypair, StrKey } from "@stellar/stellar-sdk";
import { describe, expect, it } from "vitest";
import { armarToml, revisarTomlDeCorrida } from "../../../scripts/lib/wrangler-local.mjs";
import { leerConfig } from "../src/config";
import { modoDelCorreo } from "../src/llave/codigo-por-correo";
import { leerConfigLlave } from "../src/llave/config-llave";
import { NOMBRE_DE_LA_CORRIDA, SE_PUEDEN_PRENDER, configuracionDeLaCorrida, contratoDelEvento, leerTomlDelPortero, loQueSePrende, revisarPrueba } from "./configuracion.mjs";

const AQUI = dirname(fileURLToPath(import.meta.url));
const real = readFileSync(join(AQUI, "..", "wrangler.toml"), "utf8");
const toml = leerTomlDelPortero(real);

const g = () => Keypair.random().publicKey();
const s = () => Keypair.random().secret();
// La sorteadora, con su semilla y su cuenta del mismo par: desde el paquete D la llave prende en la red de prueba solo si la
// semilla de `CLAVE_SORTEADORA` es la de `CUENTA_SORTEADORA` (si no, falta `clave-sorteadora`).
const sorteadora = Keypair.random();
const prueba = {
  patrocinadora: g(),
  fria: s(),
  worker: s(),
  pollarDePrueba: s(),
  adminToken: "a".repeat(48),
  llave: { estado: "lista", desplegador: { cuenta: g(), clave: s() }, selladoras: { cuentas: [g(), g()], maestras: [s(), s()], clave: s() }, sorteadora: { cuenta: sorteadora.publicKey(), clave: sorteadora.secret() } },
};
const azar = { sesion: "s".repeat(43), persona: "p".repeat(43), correo: "c".repeat(43) };
const cuentaDeFondos = Keypair.fromSecret(prueba.pollarDePrueba).publicKey();
const llave = configuracionDeLaCorrida({ toml, prueba, modo: "llave", cuentaDeFondos, azar, jwk: "eyJrdHkiOiJSU0EifQ" });
const hoy = configuracionDeLaCorrida({ toml, prueba, modo: "hoy", cuentaDeFondos });

describe("lo que se toma del wrangler.toml de verdad", () => {
  it("lo de arriba, la red de prueba: la fecha, el objeto, sus migraciones y sus variables", () => {
    expect(toml.compatibilidad).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(toml.objetos).toEqual([{ name: "PATROCINIO", class_name: "Patrocinio" }]);
    expect(toml.migraciones).toEqual([{ tag: "v1", new_sqlite_classes: ["Patrocinio"] }]);
    expect(toml.vars.RED).toBe("testnet");
  });

  it("nada de la red principal: ni sus variables ni su patrocinadora", () => {
    const principal = /\[env\.mainnet\.vars\]([\s\S]*)$/.exec(real)?.[1] ?? "";
    const patrocinadoraPrincipal = /CUENTA_PATROCINADORA = "([^"]+)"/.exec(principal)?.[1];
    expect(patrocinadoraPrincipal).toBeTruthy();
    expect(JSON.stringify(toml)).not.toContain(patrocinadoraPrincipal);
    for (const k of ["ALTAS", "CUENTA_COBROS", "POLLAR_APP_ID", "PRECIOS"]) expect(toml.vars, k).not.toHaveProperty(k);
    expect(toml.vars).not.toHaveProperty("LLAVE_PRUEBA");
  });
});

describe("la corrida de los eventos del contrato v3", () => {
  it("prueba el contrato que se escribió, y el oficial solo si no se escribió ninguno", () => {
    const [oficial, otro] = [1, 2].map((n) => StrKey.encodeContract(Buffer.alloc(32, n)));
    const v3 = { contractId: oficial };
    expect(contratoDelEvento(["--hoy"], v3)).toBeNull();
    expect(contratoDelEvento(["--evento"], v3)).toBe(oficial);
    expect(contratoDelEvento(["--evento", "--sin-previo"], v3)).toBe(oficial);
    expect(contratoDelEvento(["--evento", otro], v3)).toBe(otro);
    // Cortado, en minúsculas, con una letra de más, con una letra cambiada o vacío: ninguno cae en el oficial.
    for (const mal of [otro.slice(0, -1), otro.toLowerCase(), `${otro}A`, `${otro.slice(0, 20)}${otro[20] === "A" ? "B" : "A"}${otro.slice(21)}`, ""]) {
      expect(() => contratoDelEvento(["--evento", mal], v3), mal).toThrow(/no es un contrato/);
    }
    for (const sin of [undefined, { contractId: oficial, ensayo: true }]) expect(() => contratoDelEvento(["--evento"], sin)).toThrow(/oficial/);
  });

  it("prende solo ese contrato, con la llave apagada, y las demás corridas no", () => {
    const contrato = StrKey.encodeContract(Buffer.alloc(32, 7));
    const c = configuracionDeLaCorrida({ toml, prueba, modo: "hoy", cuentaDeFondos, evento: contrato });
    expect(leerConfig({ ...c.vars, ...c.secretos })).toMatchObject({ red: "testnet", contratoV3: contrato, llave: { activa: false } });
    for (const x of [hoy, llave]) expect(leerConfig({ ...x.vars, ...x.secretos }).contratoV3).toBeNull();
  });
});

describe("la red de la corrida", () => {
  it.each([
    ["sin RED en el toml", (v) => delete v.RED],
    ["con RED vacía", (v) => (v.RED = "")],
    ["con RED de la red principal", (v) => (v.RED = "mainnet")],
  ])("es siempre testnet, escrita después de copiar [vars]: %s", (_, cambiar) => {
    const vars = { ...toml.vars };
    cambiar(vars);
    const otro = { ...toml, vars };
    for (const c of [configuracionDeLaCorrida({ toml: otro, prueba, modo: "llave", cuentaDeFondos, azar, jwk: "eyJrdHkiOiJSU0EifQ" }), configuracionDeLaCorrida({ toml: otro, prueba, modo: "hoy", cuentaDeFondos })]) {
      expect(c.vars.RED).toBe("testnet");
      expect(c.nombres).toContain("RED");
    }
  });
});

describe("la corrida de la llave", () => {
  it("prende la llave del portero de verdad, sin nada en falta, en la red de prueba y solo en local", () => {
    const env = { ...llave.vars, ...llave.secretos };
    const c = leerConfigLlave(env);
    expect(c.falta).toEqual([]);
    expect(c.activa).toBe(true);
    expect(c.soloLocal).toBe(true);
    expect(c.rpId).toBe("localhost");
    expect(c.origenes).toEqual(["http://localhost:4173"]);
    expect(c.googleClientId).toBe("prueba.tinkazo.invalid");
    expect(c.desplegador).toBe(prueba.llave.desplegador.cuenta);
    expect(c.selladoras).toEqual(prueba.llave.selladoras.cuentas);
    const cfg = leerConfig(env);
    expect(cfg.red).toBe("testnet");
    expect(cfg.llave.activa).toBe(true);
  });

  it("los secretos van solo a .dev.vars y las variables no traen ninguno", () => {
    expect(Object.keys(llave.secretos).sort()).toEqual(["ADMIN_TOKEN", "CLAVE_DESPLEGADOR", "CLAVE_PATROCINADOR", "CLAVE_SELLADORAS", "CLAVE_SORTEADORA", "CORREO_SECRETO_V1", "PERSONA_SECRETO_V1", "PRUEBA_GOOGLE_JWK", "SESION_SECRETO"]);
    for (const k of Object.keys(llave.secretos)) expect(llave.vars, k).not.toHaveProperty(k);
    expect(JSON.stringify(llave.vars)).not.toMatch(/S[A-Z2-7]{55}/);
  });

  it("la patrocinadora y la billetera de fondos son las de .prueba.json, no las del portero desplegado", () => {
    expect(llave.vars.CUENTA_PATROCINADORA).toBe(prueba.patrocinadora);
    expect(llave.vars.PATROCINADORES_APP.split(",")).toContain(cuentaDeFondos);
  });

  it("con la cuenta propia de la renta en .prueba.json, el Worker la recibe: la cuenta como variable y su semilla como secreto", () => {
    const renta = Keypair.random();
    const conRenta = { ...prueba, llave: { ...prueba.llave, renta: { cuenta: renta.publicKey(), clave: renta.secret(), estado: "lista" } } };
    const c = configuracionDeLaCorrida({ toml, prueba: conRenta, modo: "llave", cuentaDeFondos, azar, jwk: "eyJrdHkiOiJSU0EifQ" });
    expect(c.vars.CUENTA_RENTA).toBe(renta.publicKey());
    expect(c.secretos.CLAVE_RENTA).toBe(renta.secret());
    expect(c.vars).not.toHaveProperty("CLAVE_RENTA");
    const cfg = leerConfigLlave({ ...c.vars, ...c.secretos });
    expect(cfg).toMatchObject({ activa: true, renta: renta.publicKey(), faltaRenta: [] });
    // A medio crear no se pasa: la renta queda sin cuenta, y la llave sigue.
    const aMedias = { ...prueba, llave: { ...prueba.llave, renta: { cuenta: renta.publicKey(), clave: renta.secret(), estado: "creando" } } };
    const d = configuracionDeLaCorrida({ toml, prueba: aMedias, modo: "llave", cuentaDeFondos, azar, jwk: "eyJrdHkiOiJSU0EifQ" });
    expect(d.vars).not.toHaveProperty("CUENTA_RENTA");
    expect(d.secretos).not.toHaveProperty("CLAVE_RENTA");
  });

  it("los nombres que tiene que ver el Worker son los de las variables, los secretos y el objeto, ni uno más", () => {
    expect(llave.nombres).toEqual([...new Set([...Object.keys(llave.vars), ...Object.keys(llave.secretos), "PATROCINIO"])].sort());
  });

  it("el toml que arma la corrida es de corrida: otro nombre, la entrada de prueba, sin cuenta ni rutas", () => {
    const texto = armarToml({ nombre: NOMBRE_DE_LA_CORRIDA, main: join(AQUI, "entrada.mjs"), compatibilidad: toml.compatibilidad, objetos: toml.objetos, migraciones: toml.migraciones, vars: llave.vars });
    expect(() => revisarTomlDeCorrida(texto)).not.toThrow();
    expect(texto).toContain('name = "tinkazo-patrocinio-prueba-local"');
    expect(texto).toMatch(/main = ".*\/prueba-local\/entrada\.mjs"/);
  });

  it("sin los secretos al azar o sin la llave de Google no se arma", () => {
    expect(() => configuracionDeLaCorrida({ toml, prueba, modo: "llave", cuentaDeFondos, azar: { ...azar, sesion: "corto" }, jwk: "x" })).toThrow(/al azar/);
    expect(() => configuracionDeLaCorrida({ toml, prueba, modo: "llave", cuentaDeFondos, azar })).toThrow(/Google/);
  });
});

describe("lo que se prende con --con", () => {
  const conEsto = (texto) => configuracionDeLaCorrida({ toml, prueba, modo: "llave", cuentaDeFondos, azar, jwk: "eyJrdHkiOiJSU0EifQ", con: loQueSePrende(["--servir", "--con", texto]) });

  it("prende lo que se le pide y nada más, y sin --con todo sigue apagado", () => {
    expect(loQueSePrende(["--servir"])).toEqual({});
    expect(leerConfigLlave({ ...llave.vars, ...llave.secretos }).permiso).toBe(false);
    const c = conEsto("LLAVE_PERMISO=1");
    expect(leerConfigLlave({ ...c.vars, ...c.secretos })).toMatchObject({ activa: true, permiso: true, falta: [] });
    expect(Object.keys(c.vars).filter((k) => !(k in llave.vars))).toEqual(["LLAVE_PERMISO"]);
    expect(c.nombres).toContain("LLAVE_PERMISO");
  });

  it("el correo propio se prende con su remitente: sin él, sus rutas contestan como si no existieran", () => {
    expect(modoDelCorreo(llave.vars)).toBeNull();
    const c = conEsto("LLAVE_PERMISO=1,CORREO_PROPIO=1");
    expect(modoDelCorreo(c.vars)).toBe("todos");
    expect(c.vars.CORREO_DE).toBe("prueba@example.org");
    expect(modoDelCorreo(conEsto("CORREO_PROPIO=cuentas").vars)).toBe("cuentas");
    expect(conEsto("LLAVE_PERMISO=1").vars).not.toHaveProperty("CORREO_DE");
  });

  it("solo los nombres de la lista, y ninguno es un secreto ni algo que la corrida ya escribe", () => {
    for (const k of SE_PUEDEN_PRENDER) {
      expect(llave.secretos, k).not.toHaveProperty(k);
      expect(llave.vars, k).not.toHaveProperty(k);
    }
    for (const mal of ["RED=mainnet", "LLAVE_MAINNET=1", "CLAVE_PATROCINADOR=x", "LLAVE_PERMISO", "LLAVE_PERMISO=", "LLAVE_PERMISO=si", "LLAVE_PERMISO=1,", "", "--sin-previo"]) expect(() => loQueSePrende(["--con", mal]), mal).toThrow(/--con/);
    expect(() => loQueSePrende(["--con"])).toThrow(/--con/);
    expect(() => configuracionDeLaCorrida({ toml, prueba, modo: "hoy", cuentaDeFondos, con: { LLAVE_PERMISO: "1" } })).toThrow(/--con/);
  });
});

describe("la corrida de hoy", () => {
  it("deja la llave apagada, con las marcas de corrida local y lo que pide probar.mjs", () => {
    const env = { ...hoy.vars, ...hoy.secretos };
    expect(leerConfigLlave(env).activa).toBe(false);
    expect(hoy.vars.LLAVE_PRUEBA).toBe("1");
    expect(hoy.vars.GOOGLE_CLIENT_ID).toBe("prueba.tinkazo.invalid");
    expect(hoy.vars.POR_IP_POR_HORA).toBe("300");
    expect(hoy.vars).not.toHaveProperty("LLAVE");
    expect(Object.keys(hoy.secretos).sort()).toEqual(["ADMIN_TOKEN", "CLAVE_PATROCINADOR"]);
  });
});

describe("lo que tiene que traer .prueba.json", () => {
  it("dice qué falta y cómo conseguirlo", () => {
    expect(() => revisarPrueba({ ...prueba, llave: undefined }, "llave")).toThrow(/llave.*preparar-testnet\.mjs --llave/);
    expect(() => revisarPrueba({ ...prueba, worker: "no" }, "hoy")).toThrow(/worker.*preparar-testnet\.mjs$/);
    expect(() => revisarPrueba(prueba, "llave")).not.toThrow();
  });
});
