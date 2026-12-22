// Prueba las piezas del prevuelo de la red principal (scripts/lib/prevuelo.mjs) y que el guion las use.
// Sin red: el .wasm es un archivo temporal y el saldo se pasa a mano.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
import {
  CARPETA_DEL_V3,
  TOPE_DE_PRUEBAS_MS,
  filaDeLaRed,
  filaDePruebas,
  filasDelV3,
  huellaDe,
  leerOpciones,
  lineaDeCosto,
  ordenesDeDespliegue,
  reservaDeLaCuenta,
  revisarSaldo,
  revisarWasm,
} from "./prevuelo.mjs";

const aqui = dirname(fileURLToPath(import.meta.url));
const GUION = resolve(aqui, "..", "preflight-mainnet.mjs");
const CUENTA = `G${"A".repeat(55)}`;
const HUELLA = "ab".repeat(32);

const estados = (filas) => filas.map((f) => f[0]);

describe("leerOpciones", () => {
  it("lee las cinco opciones", () => {
    const o = leerOpciones(["--wasm", "x.wasm", "--sha256", HUELLA.toUpperCase(), "--account", CUENTA, "--necesario", "20", "--sin-pruebas"]);
    expect(o).toEqual({ wasm: "x.wasm", sha256: HUELLA, account: CUENTA, necesario: 20, sinPruebas: true });
  });

  it("sin opciones deja todo vacío y corre las pruebas", () => {
    expect(leerOpciones([])).toEqual({ wasm: null, sha256: null, account: null, necesario: null, sinPruebas: false });
  });

  it("acepta el -- suelto de pnpm y la coma decimal", () => {
    expect(leerOpciones(["--", "--necesario", "16,5"]).necesario).toBe(16.5);
  });

  it("frena una opción desconocida, sin valor o con mala forma", () => {
    expect(() => leerOpciones(["--necesaro", "20"])).toThrow(/desconocida/);
    expect(() => leerOpciones(["--wasm"])).toThrow(/necesita un valor/);
    expect(() => leerOpciones(["--wasm", "--sin-pruebas"])).toThrow(/necesita un valor/);
    expect(() => leerOpciones(["--sha256", "abc"])).toThrow(/64 caracteres/);
    expect(() => leerOpciones(["--account", "SBADSEED"])).toThrow(/cuenta/);
    expect(() => leerOpciones(["--necesario", "cero"])).toThrow(/mayor que cero/);
    expect(() => leerOpciones(["--necesario", "0"])).toThrow(/mayor que cero/);
  });
});

describe("revisarWasm", () => {
  const carpeta = mkdtempSync(join(tmpdir(), "tinkazo-prevuelo-"));
  afterAll(() => rmSync(carpeta, { recursive: true, force: true }));
  const ruta = join(carpeta, "tinkazo-raffle.wasm");
  writeFileSync(ruta, Buffer.from("\0asm\u0001\0\0\0 un contrato de prueba"));
  const contenido = readFileSync(ruta);
  const sha256 = huellaDe(contenido);
  const base = { ruta, bytes: contenido.length, sha256 };

  it("con su huella da ok", () => {
    expect(estados(revisarWasm({ ...base, esperado: sha256 }))).toEqual(["ok"]);
  });

  it("con otra huella da mal y muestra las dos", () => {
    const filas = revisarWasm({ ...base, esperado: HUELLA });
    expect(estados(filas)).toEqual(["mal"]);
    expect(filas[0][2]).toContain(sha256);
    expect(filas[0][2]).toContain(HUELLA);
  });

  it("sin --sha256 da ojo con la huella calculada", () => {
    const filas = revisarWasm({ ...base, esperado: null });
    expect(estados(filas)).toEqual(["ojo"]);
    expect(filas[0][2]).toContain(sha256);
  });

  it("sin --wasm da ojo y nunca mal, aunque venga la huella", () => {
    for (const esperado of [null, HUELLA]) {
      const filas = revisarWasm({ ruta: null, esperado });
      expect(estados(filas)).toEqual(["ojo"]);
      expect(filas[0][2]).toContain("--wasm");
    }
  });

  it("conserva el aviso de más de 20 KB", () => {
    expect(estados(revisarWasm({ ruta, bytes: 21 * 1024, sha256, esperado: sha256 }))).toEqual(["ok", "ojo"]);
    expect(estados(revisarWasm({ ruta, bytes: 20 * 1024, sha256, esperado: sha256 }))).toEqual(["ok"]);
  });
});

describe("la reserva de la cuenta", () => {
  const nativo = (balance, venta = "0.0000000") => ({ asset_type: "native", balance, selling_liabilities: venta });

  it("una cuenta sin subentradas guarda 1 XLM", () => {
    expect(reservaDeLaCuenta({ subentry_count: 0, balances: [nativo("17.0000000")] })).toBe(1);
  });

  it("suma las subentradas, las que patrocina, resta las que le patrocinan y suma lo comprometido en ventas", () => {
    expect(reservaDeLaCuenta({ subentry_count: 2, num_sponsoring: 1, num_sponsored: 1, balances: [nativo("20", "0.5")] })).toBe(2.5);
  });
});

describe("revisarSaldo", () => {
  it("25 XLM con --necesario 20 da ok", () => {
    expect(estados(revisarSaldo({ xlm: 25, necesario: 20 }))).toEqual(["ok"]);
  });

  it("17 XLM sin subentradas no alcanza para 16,4: 1 XLM es la reserva", () => {
    const reserva = reservaDeLaCuenta({ subentry_count: 0, balances: [{ asset_type: "native", balance: "17.0000000" }] });
    const filas = revisarSaldo({ xlm: 17, necesario: 16.4, reserva });
    expect(estados(filas)).toEqual(["mal"]);
    expect(filas[0][2]).toContain("16.00 XLM para gastar");
  });

  it("con subentradas, lo que alcanza justo sin el margen del 10 % da ojo, y con el margen, ok", () => {
    const reserva = reservaDeLaCuenta({ subentry_count: 2, balances: [{ asset_type: "native", balance: "20" }] });
    expect(reserva).toBe(2);
    expect(estados(revisarSaldo({ xlm: 20, necesario: 16.4, reserva }))).toEqual(["ojo"]);
    expect(estados(revisarSaldo({ xlm: 20.1, necesario: 16.4, reserva }))).toEqual(["ok"]);
  });

  it("un saldo o un campo de la cuenta que no es número da mal, no un falso ok", () => {
    expect(estados(revisarSaldo({ xlm: Number("abc"), necesario: 1 }))).toEqual(["mal"]);
    const reserva = reservaDeLaCuenta({ subentry_count: "x", balances: [{ asset_type: "native", balance: "20" }] });
    expect(Number.isNaN(reserva)).toBe(true);
    const filas = revisarSaldo({ xlm: 20, necesario: 1, reserva });
    expect(estados(filas)).toEqual(["mal"]);
    expect(filas[0][2]).toMatch(/formato inesperado/);
  });

  it("25 XLM con --necesario 30 da mal", () => {
    expect(estados(revisarSaldo({ xlm: 25, necesario: 30 }))).toEqual(["mal"]);
  });

  it("sin --necesario da ojo con el saldo a la vista", () => {
    const filas = revisarSaldo({ xlm: 25, necesario: null });
    expect(estados(filas)).toEqual(["ojo"]);
    expect(filas[0][2]).toContain("25.00 XLM");
    expect(filas[0][2]).toContain("--necesario");
  });
});

describe("las corridas de pruebas", () => {
  it("un corte por tiempo dice que fue por tiempo, no una prueba roja", () => {
    const fila = filaDePruebas("los tests del protocolo en TypeScript pasan", { codigo: 1, porTiempo: true, ms: 900_000 });
    expect(fila[0]).toBe("mal");
    expect(fila[2]).toMatch(/por tiempo a los 900 s/);
    expect(fila[2]).toMatch(/no es una prueba roja/);
  });

  it("en verde dice cuánto tardó, y en rojo con qué salió", () => {
    expect(filaDePruebas("x", { codigo: 0, porTiempo: false, ms: 284_450 })).toEqual(["ok", "x", "en 284 s"]);
    expect(filaDePruebas("x", { codigo: 1, porTiempo: false, ms: 3000, error: "Tests  1 failed" })).toEqual(["mal", "x", "salió con 1 en 3 s: Tests  1 failed"]);
  });

  it("el tope da margen sobre lo que tarda la suite (entre 280 y 345 s medidos)", () => {
    expect(TOPE_DE_PRUEBAS_MS).toBeGreaterThanOrEqual(3 * 300_000);
  });
});

describe("el contrato v3", () => {
  const bien = { codigo: 0, porTiempo: false, ms: 1000, error: "" };
  const mal = { codigo: 1, porTiempo: false, ms: 1000, error: "error" };
  const falta = { codigo: null, porTiempo: false, ms: 0, error: "Error: spawn ENOENT" };
  /** Corre las filas con una respuesta por programa y dice qué órdenes pidió. */
  const correr = async (respuestas) => {
    const ordenes = [];
    const filas = await filasDelV3(async (orden, args) => {
      ordenes.push([orden, ...args].join(" "));
      return respuestas[orden];
    });
    return { filas: estados(filas), ordenes };
  };

  it("lo arma y después corre sus pruebas, con su Cargo.lock", async () => {
    const r = await correr({ stellar: bien, cargo: bien });
    expect(r.filas).toEqual(["ok", "ok"]);
    expect(r.ordenes).toEqual(["stellar contract build --locked", "cargo test --locked --quiet"]);
    expect(CARPETA_DEL_V3).toBe("contracts/raffle-v3");
  });

  it("si no se arma o una prueba falla, frena; y sin armar no corre las pruebas con un .wasm viejo", async () => {
    const sinArmar = await correr({ stellar: mal, cargo: bien });
    expect(sinArmar.filas).toEqual(["mal", "ojo"]);
    expect(sinArmar.ordenes).toHaveLength(1);
    expect((await correr({ stellar: bien, cargo: mal })).filas).toEqual(["ok", "mal"]);
  });

  it("sin stellar o sin cargo en la máquina es ojo, no un rojo del contrato", async () => {
    expect((await correr({ stellar: falta, cargo: bien })).filas).toEqual(["ojo", "ojo"]);
    expect((await correr({ stellar: bien, cargo: falta })).filas).toEqual(["ok", "ojo"]);
  });
});

/** El release y los avisos de seguridad también cubren al v3. Se leen como texto: no hay un lector de YAML. */
describe("el v3 en los flujos", () => {
  const leer = (ruta) => readFileSync(resolve(aqui, "..", "..", ruta), "utf8").split("\r").join("");
  const v3 = (texto) => texto.split("\n  contrato-v3:\n")[1]?.split(/\n {2}[\w-]+:\n/)[0] ?? "";

  it("el release lo arma con el mismo stellar-cli que la integración continua, y solo con un tag", () => {
    const release = leer(".github/workflows/release.yml");
    const cli = /uses: (stellar\/stellar-cli@\w+) # (v30\.1\.0)\n\s+with:\n\s+version: \2\n/;
    const delRelease = cli.exec(v3(release));
    expect(delRelease?.[1]).toBeTruthy();
    expect(cli.exec(leer(".github/workflows/ci.yml"))?.[1]).toBe(delRelease?.[1]);
    expect(release).toMatch(/\non:\n {2}push:\n {4}tags: \['v\*'\]\n\n/);
  });

  it("lo prueba antes de publicarlo, publica su sha256 y no depende de lo del v2 ni al revés", () => {
    const release = leer(".github/workflows/release.yml");
    const trabajo = v3(release);
    const lugar = (t) => trabajo.indexOf(t);
    expect(lugar("stellar contract build --locked --meta")).toBeGreaterThan(0);
    expect(lugar("cargo test --locked")).toBeGreaterThan(lugar("stellar contract build --locked --meta"));
    expect(lugar("gh release create")).toBeGreaterThan(lugar("cargo test --locked"));
    expect(trabajo).toContain("tinkazo-raffle-v3.wasm.sha256");
    expect(trabajo).not.toMatch(/\n {4}needs:/);
    expect(release.match(/\n {4}needs: (.+)\n/g)?.join("")).not.toContain("contrato-v3");
  });

  it("Dependabot mira los dos Cargo.lock, solo por seguridad", () => {
    const cargo = leer(".github/dependabot.yml").split("- package-ecosystem: ").find((b) => b.startsWith("cargo"));
    expect(cargo).toMatch(/directories:\n\s+- \/\n\s+- \/contracts\/raffle-v3\n/);
    expect(cargo).toContain("open-pull-requests-limit: 0");
    expect(cargo).toContain("applies-to: security-updates");
  });
});

describe("el informe", () => {
  it("el costo sale de --necesario, no de una cifra fija", () => {
    expect(lineaDeCosto(null)).toContain("simulación");
    expect(lineaDeCosto(18)).toContain("18 XLM");
    expect(lineaDeCosto(null)).not.toMatch(/\b(16|49|70)\b/);
  });

  it("la orden siguiente nombra la identidad, el .wasm, la huella y el ensayo", () => {
    const [ensayo, despliegue] = ordenesDeDespliegue({ wasm: "tinkazo-raffle_v0.2.0.wasm", sha256: HUELLA });
    expect(ensayo).toBe(`scripts/deploy.sh mainnet <identidad> --wasm tinkazo-raffle_v0.2.0.wasm --sha256 ${HUELLA} --ensayo`);
    expect(despliegue).toBe(`scripts/deploy.sh mainnet <identidad> --wasm tinkazo-raffle_v0.2.0.wasm --sha256 ${HUELLA}`);
    const [sinDatos] = ordenesDeDespliegue({ wasm: null, sha256: null });
    expect(sinDatos).toMatch(/^scripts\/deploy\.sh mainnet <identidad> --wasm <.+> --sha256 <.+> --ensayo$/);
  });
});

describe("filaDeLaRed", () => {
  it("la red principal sale en verde, nombrada", () => {
    expect(filaDeLaRed("Public Global Stellar Network ; September 2015")).toEqual(["ok", "el RPC de mainnet responde", "la red principal"]);
  });

  it("otra red conocida sale en rojo, nombrada", () => {
    expect(filaDeLaRed("Test SDF Network ; September 2015")).toEqual(["mal", "el RPC de mainnet responde", "contesta la red de prueba, no la principal"]);
  });

  it("lo que no se reconoce sale en rojo sin repetir lo que mandó el servidor", () => {
    for (const raro of ["clave-que-no-se-imprime-123", undefined, null, 7, ""]) {
      const fila = filaDeLaRed(raro);
      expect(fila[0]).toBe("mal");
      expect(fila[2]).toBe("contesta una red que no se reconoce");
    }
  });
});

describe("el guion", () => {
  const texto = readFileSync(GUION, "utf8");

  it("ya no busca el .wasm compilado ni pide una cifra fija", () => {
    expect(texto).not.toContain("target/wasm32v1-none");
    expect(texto).not.toContain("NEEDED_XLM");
    expect(texto).not.toMatch(/\b70\b/);
    expect(texto).not.toMatch(/`scripts\/deploy\.sh mainnet`/);
  });

  it("usa las piezas de scripts/lib/prevuelo.mjs", () => {
    expect(texto).toMatch(/from "\.\/lib\/prevuelo\.mjs"/);
    for (const pieza of ["leerOpciones(", "filaDeLaRed(", "revisarWasm(", "revisarSaldo(", "lineaDeCosto(", "ordenesDeDespliegue(", "huellaDe(", "reservaDeLaCuenta(", "filaDePruebas(", "filasDelV3("]) {
      expect(texto).toContain(pieza);
    }
  });

  it("las pruebas no se cortan a los 300 s ni corren con los trabajadores por defecto", () => {
    expect(texto).not.toContain("300_000");
    expect(texto).toMatch(/--maxWorkers=\$\{trabajadores\}/);
    expect(texto).toMatch(/from "\.\/lib\/correr-con-tope\.mjs"/);
    expect(texto).toMatch(/correrConTope\("pnpm"[^\n]*tope: TOPE_DE_PRUEBAS_MS/);
  });
});
