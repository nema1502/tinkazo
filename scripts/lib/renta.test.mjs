// Prueba lo puro de scripts/check-renta.mjs (scripts/lib/renta.mjs), sin red: la lista de lo que se vigila en cada red, sus
// umbrales, que una entrada que falta o está archivada sea alarma, las órdenes que se sugieren (y que en la red principal no se
// corren sin la palabra de quien mantiene el proyecto), y que el guion solo lea.
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Address, xdr } from "@stellar/stellar-sdk";
import { describe, expect, it } from "vitest";
import { CODIGO_CUENTA as CODIGO_CUENTA_DEL_SITIO, REDES_DE_LLAVE } from "../../src/llave/redes.ts";
import { CODIGO_DEL_VERIFICADOR as CODIGO_DEL_VERIFICADOR_DEL_PORTERO } from "../../workers/patrocinio/src/llave/lista-blanca-crear.ts";
import { CODIGO_DEL_VERIFICADOR_DEL_PERMISO } from "../../workers/patrocinio/src/llave/permiso-prendido.ts";
import {
  CODIGO_CUENTA,
  CODIGO_DEL_PERMISO,
  CODIGO_DEL_VERIFICADOR,
  FILAS_DE_LA_LLAVE,
  LEDGERS_A_EXTENDER,
  LEDGERS_POR_DIA,
  TABLA_DE_BANDERAS,
  UMBRAL_DIAS,
  VERIFICADOR,
  VERIFICADOR_DEL_PERMISO,
  avisosDe,
  desplegadorDeLaFila,
  hashDelCodigo,
  informacionDe,
  juzgarVigilados,
  llavePrendidaEn,
  opcionesDeLaVigilancia,
  ordenDeExtension,
  permisoPrendidoEn,
  sugerenciasDeExtension,
  vigiladosDe,
} from "./renta.mjs";

const aqui = dirname(fileURLToPath(import.meta.url));
const deployments = JSON.parse(readFileSync(resolve(aqui, "..", "..", "src", "stellar", "deployments.json"), "utf8"));
// El v3 tiene su propia prueba: acá se cuenta con las entradas de siempre, esté o no desplegado.
for (const red of ["mainnet", "testnet"]) delete deployments[red].v3;
const CONTRATO = "CDNWNY26VWXM7ISXJD2OFWDUAPIOAJTR5TMAXFFHWWUHZWGCEWDKYV3A";
const HASH = "ab".repeat(32);

describe("lo que se vigila", () => {
  it("las constantes de la passkey son las del sitio y las del portero, en las dos redes", () => {
    expect(CODIGO_CUENTA).toBe(CODIGO_CUENTA_DEL_SITIO);
    expect(CODIGO_DEL_VERIFICADOR).toBe(CODIGO_DEL_VERIFICADOR_DEL_PORTERO);
    expect(VERIFICADOR.mainnet).toBe(REDES_DE_LLAVE.mainnet.verificador);
    expect(VERIFICADOR.testnet).toBe(REDES_DE_LLAVE.testnet.verificador);
    expect(Object.keys(VERIFICADOR).sort()).toEqual(["mainnet", "testnet"]);
    for (const red of ["mainnet", "testnet"]) expect(VERIFICADOR_DEL_PERMISO[red]).toBe(REDES_DE_LLAVE[red].verificadorPermiso);
    expect(CODIGO_DEL_PERMISO).toBe(CODIGO_DEL_VERIFICADOR_DEL_PERMISO);
  });

  it("en cada red: la instancia y el código del sorteo, la instancia y el código del verificador, y el código c514d35e", () => {
    for (const red of ["mainnet", "testnet"]) {
      const d = deployments[red];
      expect(vigiladosDe(red, d)).toEqual([
        { nombre: "instancia del sorteo", de: "sorteo", tipo: "instancia", contrato: d.contractId },
        { nombre: "código del sorteo", de: "sorteo", tipo: "codigo", hash: d.wasmSha256 },
        { nombre: "instancia del verificador", de: "passkey", tipo: "instancia", contrato: VERIFICADOR[red] },
        { nombre: "código del verificador", de: "passkey", tipo: "codigo", hash: CODIGO_DEL_VERIFICADOR },
        { nombre: "código de la cuenta (c514d35e)", de: "passkey", tipo: "codigo", hash: CODIGO_CUENTA },
        { nombre: "instancia del permiso", de: "permiso", tipo: "instancia", contrato: VERIFICADOR_DEL_PERMISO[red] },
        { nombre: "código del permiso", de: "permiso", tipo: "codigo", hash: CODIGO_DEL_PERMISO },
      ]);
    }
  });

  it("sin contrato desplegado, lo de la passkey igual; con una red o un dato desconocido, lanza", () => {
    expect(vigiladosDe("testnet", {}).map((v) => v.nombre)).toEqual(["instancia del verificador", "código del verificador", "código de la cuenta (c514d35e)", "instancia del permiso", "código del permiso"]);
    expect(() => vigiladosDe("futurenet", {})).toThrow(/red desconocida/);
    expect(() => vigiladosDe("mainnet", { contractId: CONTRATO, wasmSha256: "nada" })).toThrow(/forma esperada/);
  });

  it("el contrato v3 se vigila cuando su fila está en deployments.json, contra su propio código", () => {
    const d = { ...deployments.testnet, v3: { contractId: CONTRATO, wasmSha256: HASH } };
    const lista = vigiladosDe("testnet", d);
    expect(lista.slice(2, 4)).toEqual([
      { nombre: "instancia del sorteo v3", de: "sorteo-v3", tipo: "instancia", contrato: CONTRATO },
      { nombre: "código del sorteo v3", de: "sorteo-v3", tipo: "codigo", hash: HASH },
    ]);
    const viva = (ejecutable) => ({ vivaHasta: 100 * LEDGERS_POR_DIA, ejecutable });
    const estados = (delV3) => {
      const porClave = lista.map((v) => viva(v.de === "sorteo" ? d.wasmSha256 : delV3));
      const r = juzgarVigilados({ vigilados: lista, porClave, ultimo: 0, umbralDias: 14, llavePrendida: false });
      return [r.filas[0].estado, r.filas[2].estado, r.alarma];
    };
    expect(estados(HASH)).toEqual(["ok", "ok", false]);
    expect(estados(d.wasmSha256)).toEqual(["ok", "otro-codigo", true]);
    expect(() => vigiladosDe("testnet", { ...d, v3: { contractId: CONTRATO } })).toThrow(/del sorteo v3 .*forma esperada/);
  });

  it("los umbrales por red: 60 días en la principal (lo de docs/deployments.md) y 14 en la de prueba", () => {
    expect(UMBRAL_DIAS).toEqual({ mainnet: 60, testnet: 14 });
    expect(LEDGERS_POR_DIA).toBe(17_280);
  });
});

describe("el juicio de cada entrada", () => {
  const vigilados = vigiladosDe("testnet", deployments.testnet);
  const ultimo = 1_000_000;
  // La instancia del sorteo viene con el código que corre, el de deployments.json.
  const vivas = (dias) => vigilados.map((v) => ({ vivaHasta: ultimo + dias * LEDGERS_POR_DIA, ...(v.de === "sorteo" && v.tipo === "instancia" ? { ejecutable: deployments.testnet.wasmSha256 } : {}) }));

  it("con días de sobra, todo ok y sin alarma", () => {
    const r = juzgarVigilados({ vigilados, porClave: vivas(100), ultimo, umbralDias: 14 });
    expect(r.alarma).toBe(false);
    expect(r.filas.every((f) => f.estado === "ok" && f.dias === 100)).toBe(true);
  });

  it("con los días justos del umbral todavía está bien: avisa por debajo", () => {
    const r = juzgarVigilados({ vigilados, porClave: vivas(14), ultimo, umbralDias: 14 });
    expect(r.alarma).toBe(false);
  });

  it("con menos días que el umbral, extender, y es alarma", () => {
    const porClave = vivas(100);
    porClave[4] = { vivaHasta: ultimo + 13 * LEDGERS_POR_DIA };
    const r = juzgarVigilados({ vigilados, porClave, ultimo, umbralDias: 14 });
    expect(r.alarma).toBe(true);
    expect(r.filas[4]).toMatchObject({ nombre: "código de la cuenta (c514d35e)", estado: "extender", dias: 13 });
  });

  it("que falte una entrada vigilada es alarma, y que esté archivada (vida en 0 o pasada) también", () => {
    const porClave = vivas(100);
    porClave[2] = null;
    porClave[3] = { vivaHasta: 0 };
    porClave[1] = { vivaHasta: ultimo };
    const r = juzgarVigilados({ vigilados, porClave, ultimo, umbralDias: 14 });
    expect(r.alarma).toBe(true);
    expect(r.filas.map((f) => f.estado)).toEqual(["ok", "archivada", "falta", "archivada", "ok", "ok", "ok"]);
  });

  it("la instancia del sorteo que corre otro código que el de deployments.json es alarma", () => {
    const porClave = vivas(100);
    porClave[0] = { vivaHasta: ultimo + 100 * LEDGERS_POR_DIA, ejecutable: HASH };
    expect(juzgarVigilados({ vigilados, porClave, ultimo, umbralDias: 14 }).filas[0].estado).toBe("otro-codigo");
    porClave[0] = { vivaHasta: ultimo + 100 * LEDGERS_POR_DIA, ejecutable: "no-wasm" };
    expect(juzgarVigilados({ vigilados, porClave, ultimo, umbralDias: 14 }).filas[0].estado).toBe("otro-codigo");
    porClave[0] = { vivaHasta: ultimo + 100 * LEDGERS_POR_DIA, ejecutable: deployments.testnet.wasmSha256 };
    expect(juzgarVigilados({ vigilados, porClave, ultimo, umbralDias: 14 }).alarma).toBe(false);
  });

  it("si no se pudo leer qué código corre la instancia del sorteo, es alarma y no un ok", () => {
    for (const ejecutable of [null, undefined]) {
      const porClave = vivas(100);
      porClave[0] = { vivaHasta: ultimo + 100 * LEDGERS_POR_DIA, ejecutable };
      const r = juzgarVigilados({ vigilados, porClave, ultimo, umbralDias: 14 });
      expect(r.filas[0].estado).toBe("ilegible");
      expect(r.alarma).toBe(true);
      expect(avisosDe({ red: "testnet", filas: r.filas })[0]).toMatch(/no se pudo leer qué código corre/);
    }
  });

  it("un umbral que no es un número de días mayor que cero lanza: nunca compara contra NaN", () => {
    for (const umbralDias of [Number.NaN, 0, -3, "60", undefined, Number.POSITIVE_INFINITY]) {
      expect(() => juzgarVigilados({ vigilados, porClave: vivas(100), ultimo, umbralDias }), String(umbralDias)).toThrow(/umbral de días inválido/);
    }
  });
});

describe("lo de la passkey, según la llave esté prendida en la red", () => {
  const vigilados = vigiladosDe("mainnet", deployments.mainnet);
  const ultimo = 1_000_000;
  const conDias = (dias) =>
    vigilados.map((v) => ({ vivaHasta: ultimo + (v.de === "passkey" ? dias : 200) * LEDGERS_POR_DIA, ...(v.de === "sorteo" && v.tipo === "instancia" ? { ejecutable: deployments.mainnet.wasmSha256 } : {}) }));

  it("con la llave apagada, el verificador y c514d35e cortos o archivados son información: no hacen fallar la vigilancia", () => {
    const porClave = conDias(52);
    porClave[3] = { vivaHasta: 0 };
    const r = juzgarVigilados({ vigilados, porClave, ultimo, umbralDias: 60, llavePrendida: false });
    expect(r.alarma).toBe(false);
    expect(r.filas.map((f) => [f.estado, f.info])).toEqual([
      ["ok", false],
      ["ok", false],
      ["extender", true],
      ["archivada", true],
      ["extender", true],
      ["ok", true],
      ["ok", true],
    ]);
    // Se muestran, sin órdenes ni alarma.
    expect(avisosDe({ red: "mainnet", filas: r.filas })).toEqual([]);
    expect(informacionDe(r.filas)).toHaveLength(3);
    expect(informacionDe(r.filas)[0]).toMatch(/instancia del verificador: le quedan 52\.0 días\. Es información/);
  });

  it("con la llave prendida, alarman desde los 60 días como el sorteo", () => {
    const r = juzgarVigilados({ vigilados, porClave: conDias(52), ultimo, umbralDias: 60, llavePrendida: true });
    expect(r.alarma).toBe(true);
    expect(r.filas.filter((f) => f.estado === "extender").map((f) => f.nombre)).toEqual(["instancia del verificador", "código del verificador", "código de la cuenta (c514d35e)"]);
    expect(informacionDe(r.filas)).toEqual([]);
    expect(avisosDe({ red: "mainnet", filas: r.filas }).at(-1)).toMatch(/palabra de quien mantiene el proyecto/);
    // Sin decir nada, la llave se toma como prendida: lo seguro.
    expect(juzgarVigilados({ vigilados, porClave: conDias(52), ultimo, umbralDias: 60 }).alarma).toBe(true);
  });

  it("el sorteo alarma siempre, con la llave prendida o apagada", () => {
    const porClave = conDias(100);
    porClave[1] = { vivaHasta: ultimo + 10 * LEDGERS_POR_DIA };
    for (const llavePrendida of [true, false]) {
      const r = juzgarVigilados({ vigilados, porClave, ultimo, umbralDias: 60, llavePrendida });
      expect(r.alarma).toBe(true);
      expect(r.filas[1]).toMatchObject({ estado: "extender", info: false });
    }
  });

  it("lo del permiso por horas alarma solo con el permiso prendido en el sitio, y apagado se muestra igual", () => {
    const porClave = conDias(200);
    porClave[5] = { vivaHasta: ultimo + 38 * LEDGERS_POR_DIA };
    const apagado = juzgarVigilados({ vigilados, porClave, ultimo, umbralDias: 60, llavePrendida: true, permisoPrendido: false });
    expect(apagado.alarma).toBe(false);
    expect(apagado.filas[5]).toMatchObject({ nombre: "instancia del permiso", estado: "extender", info: true });
    expect(informacionDe(apagado.filas)).toEqual([expect.stringMatching(/instancia del permiso: le quedan 38\.0 días\. Es información.*VITE_PERMISO/)]);
    // Prendido, o sin decir nada: alarma, con su orden para extenderla.
    for (const o of [{ permisoPrendido: true }, {}]) {
      const r = juzgarVigilados({ vigilados, porClave, ultimo, umbralDias: 60, llavePrendida: true, ...o });
      expect(r.alarma).toBe(true);
      expect(avisosDe({ red: "mainnet", filas: r.filas })[0]).toContain(`--id ${VERIFICADOR_DEL_PERMISO.mainnet}`);
    }
  });

  it("si el permiso está prendido lo dice la tabla de banderas, la que se compara con el sitio publicado", () => {
    const tabla = readFileSync(resolve(aqui, "..", "..", TABLA_DE_BANDERAS), "utf8");
    const con = (produccion) => tabla.replace(/^(\| `VITE_PERMISO` \|[^|]*\|)[^|]*\|/m, `$1 ${produccion} |`);
    expect(permisoPrendidoEn(con("`1`"))).toBe(true);
    expect(permisoPrendidoEn(con("`0`"))).toBe(false);
    expect(permisoPrendidoEn(con("`sin definir`"))).toBe(false);
    // Una tabla que no está, o sin su fila, cuenta como prendido: lo seguro.
    expect(permisoPrendidoEn("")).toBe(true);
    expect(permisoPrendidoEn(tabla.replace("| `VITE_PERMISO` |", "| `VITE_OTRA_COSA` |"))).toBe(true);
  });

  it("si está prendida lo dice la fila de la llave de cada red: con su desplegador escrito sí, con el hueco no", () => {
    for (const red of ["mainnet", "testnet"]) {
      const texto = readFileSync(resolve(aqui, "..", "..", FILAS_DE_LA_LLAVE[red]), "utf8");
      // Lo que lee el guion como texto es lo mismo que la fila de verdad.
      expect(desplegadorDeLaFila(texto)).toBe(REDES_DE_LLAVE[red].desplegador);
      expect(llavePrendidaEn(texto)).toBe(REDES_DE_LLAVE[red].desplegador !== null);
    }
    // Desde el 16 de diciembre de 2026 la red principal tiene su desplegador escrito: lo de la passkey alarma ahí. La de prueba
    // sigue en hueco: ahí es información.
    const principal = readFileSync(resolve(aqui, "..", "..", FILAS_DE_LA_LLAVE.mainnet), "utf8");
    expect(desplegadorDeLaFila(principal)).toBe("GAQYOFGLTRFHXKQ3RNJMC64XFULFB4ZYD2C3LBF7WZCG4FWKMSK5XQ66");
    expect(llavePrendidaEn(principal)).toBe(true);
    expect(llavePrendidaEn(readFileSync(resolve(aqui, "..", "..", FILAS_DE_LA_LLAVE.testnet), "utf8"))).toBe(false);
    const cuenta = "GAAN5UTEJNKSUUL5PAOSXQOCCFG5ES6KWI5SKI3K3CGRPBCRUUS6X4OE";
    expect(desplegadorDeLaFila(`  verificador: "C",\n  desplegador: "${cuenta}",\n});`)).toBe(cuenta);
    expect(llavePrendidaEn(`  desplegador: "${cuenta}",`)).toBe(true);
    expect(llavePrendidaEn("  desplegador: null, // hueco")).toBe(false);
    // Una fila que no se entiende (o que no se pudo leer) cuenta como prendida: lo de la passkey alarma.
    expect(desplegadorDeLaFila("desplegador: desplegadorDe(x),")).toBeUndefined();
    expect(llavePrendidaEn("")).toBe(true);
    expect(llavePrendidaEn(`  desplegador: "GNOESUNACUENTA",`)).toBe(true);
  });
});

describe("las opciones del guion", () => {
  it("--dias y --red bien escritos", () => {
    expect(opcionesDeLaVigilancia([])).toEqual({ dias: null, red: null, error: null });
    expect(opcionesDeLaVigilancia(["--red", "mainnet", "--dias", "60"])).toEqual({ dias: 60, red: "mainnet", error: null });
    expect(opcionesDeLaVigilancia(["--dias", "45.5"])).toEqual({ dias: 45.5, red: null, error: null });
  });

  it("un --dias que no es un número mayor que cero, o una opción sin valor, es un error y no un umbral apagado", () => {
    for (const malos of [["--dias", "60d"], ["--dias", "sesenta"], ["--dias", ""], ["--dias"], ["--dias", "--red", "mainnet"], ["--dias", "0"], ["--dias", "-5"], ["--dias", "NaN"]]) {
      expect(opcionesDeLaVigilancia(malos).error, malos.join(" ")).toMatch(/--dias necesita un número de días mayor que cero/);
    }
    expect(opcionesDeLaVigilancia(["--red"]).error).toMatch(/--red necesita/);
    expect(opcionesDeLaVigilancia(["--red", "--dias", "60"]).error).toMatch(/--red necesita/);
  });
});

describe("lo que se sugiere", () => {
  it("una orden por entrada: la instancia por --id y el código por --wasm-hash, con la misma cola", () => {
    const [instancia, codigo] = sugerenciasDeExtension({ red: "testnet", contrato: CONTRATO, wasmHashHex: HASH, cuenta: "tinkazo-deployer" });
    expect(instancia).toBe(`stellar contract extend --id ${CONTRATO} --ledgers-to-extend 2073600 --durability persistent --source tinkazo-deployer --network testnet`);
    expect(codigo).toBe(`stellar contract extend --wasm-hash ${HASH} --ledgers-to-extend 2073600 --durability persistent --source tinkazo-deployer --network testnet`);
    expect(LEDGERS_A_EXTENDER).toBe(2_073_600);
    expect(sugerenciasDeExtension()[0]).toContain("--id <contrato>");
    expect(ordenDeExtension({ tipo: "codigo" })).toContain("--wasm-hash <hash del código>");
  });

  it("en la red principal, cada aviso recuerda que no se extiende sin la palabra de quien mantiene el proyecto", () => {
    const vigilados = vigiladosDe("mainnet", deployments.mainnet);
    const filas = juzgarVigilados({
      vigilados,
      porClave: vigilados.map((v, i) => (i === 4 ? { vivaHasta: 2_000 } : { vivaHasta: 1_000 + 100 * LEDGERS_POR_DIA, ...(i === 0 ? { ejecutable: deployments.mainnet.wasmSha256 } : {}) })),
      ultimo: 1_000,
      umbralDias: 60,
    }).filas;
    const avisos = avisosDe({ red: "mainnet", filas });
    expect(avisos[0]).toContain(`--wasm-hash ${CODIGO_CUENTA}`);
    expect(avisos.at(-1)).toMatch(/palabra de quien mantiene el proyecto.*no extiende nada/);
    // En la de prueba, la orden sin esa línea.
    const deprueba = avisosDe({ red: "testnet", filas });
    expect(deprueba.some((a) => a.includes("palabra"))).toBe(false);
  });

  it("lo que falta o está archivada se restaura y después se extiende", () => {
    const vigilados = vigiladosDe("testnet", deployments.testnet);
    const filas = juzgarVigilados({ vigilados, porClave: [null, { vivaHasta: 0 }, ...Array(5).fill({ vivaHasta: 10 ** 9 })], ultimo: 1_000, umbralDias: 14 }).filas;
    const avisos = avisosDe({ red: "testnet", filas });
    expect(avisos).toHaveLength(2);
    expect(avisos[0]).toMatch(/no está en la cadena[\s\S]*stellar contract restore --id [\s\S]*stellar contract extend --id/);
    expect(avisos[0]).not.toMatch(/restore[^\n]*--ledgers-to-extend/);
    expect(avisos[1]).toMatch(/está archivada[\s\S]*stellar contract restore --wasm-hash/);
  });
});

describe("el hash del código", () => {
  it("sale en hexadecimal de un ContractExecutable de verdad del SDK", () => {
    const ejecutable = xdr.ContractExecutable.contractExecutableWasm(Buffer.alloc(32, 0xab));
    expect(hashDelCodigo(ejecutable)).toBe("ab".repeat(32));
    expect(hashDelCodigo(xdr.ContractExecutable.fromXdr(ejecutable.toXdr()))).toBe("ab".repeat(32));
  });

  it("un ejecutable sin .wasm da null, y una forma rara lanza diciendo cuál llegó", () => {
    expect(hashDelCodigo(xdr.ContractExecutable.contractExecutableStellarAsset())).toBeNull();
    expect(hashDelCodigo(undefined)).toBeNull();
    // Una instancia que usa el código que diga otro contrato (CAP-85) no tiene un hash propio: en la vigilancia es alarma.
    const deOtro = new xdr.ContractExecutableExternalRef({ executableOwner: new Address(CONTRATO).toScAddress(), tag: "tinkazo" });
    expect(hashDelCodigo(xdr.ContractExecutable.contractExecutableExternalRef(deOtro))).toBeNull();
    expect(() => hashDelCodigo({ wasmHash: "ab".repeat(32) })).toThrow(/forma inesperada \(string\)/);
    expect(() => hashDelCodigo({ wasmHash: Buffer.alloc(31, 1) })).toThrow(/forma inesperada \(Buffer de 31 bytes\)/);
  });
});

describe("check-renta.mjs", () => {
  const guion = readFileSync(resolve(aqui, "..", "check-renta.mjs"), "utf8");

  it("vigila la lista de la biblioteca, con sus umbrales por red", () => {
    expect(guion).toMatch(/import\s*\{[^}]*vigiladosDe[^}]*\}\s*from\s*"\.\/lib\/renta\.mjs"/);
    expect(guion).toMatch(/juzgarVigilados\(/);
    expect(guion).toMatch(/UMBRAL_DIAS\[red\]/);
  });

  it("lee las opciones con la biblioteca y sale con 1 si están mal escritas; la llave prendida sale de la fila de cada red", () => {
    expect(guion).toMatch(/opcionesDeLaVigilancia\(process\.argv\.slice\(2\)\)/);
    expect(guion).toMatch(/if \(OPCIONES\.error\) \{[\s\S]*?process\.exitCode = 1;[\s\S]*?return;/);
    expect(guion).toMatch(/llavePrendidaEn\(await readFile\(join\(RAIZ, FILAS_DE_LA_LLAVE\[red\]\)/);
    expect(guion).toMatch(/llavePrendida: prendida/);
    expect(guion).toMatch(/permisoPrendidoEn\(await readFile\(join\(RAIZ, TABLA_DE_BANDERAS\)/);
    // El código de la instancia del sorteo que no se lee llega como null, y no como "sin dato".
    expect(guion).not.toMatch(/ejecutableDe\(e\.xdr\) \?\? undefined/);
  });

  it("solo lee: ni manda transacciones, ni firma, ni corre la línea de comandos de Stellar", () => {
    expect(guion).not.toMatch(/sendTransaction|simulateTransaction|Keypair|child_process|spawn|exec\(/);
    expect(guion).toMatch(/"getLedgerEntries"/);
  });
});
