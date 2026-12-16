import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { PUERTA_DE_LA_LLAVE as PUERTA_DEL_ARMADO } from "../../src/llave/en-el-build";
import { MARCAS_DE_LA_PRUEBA } from "../../src/prueba-llave/en-el-build";
import { esMarcaDeLaPrueba, MARCAS, PUERTA_DE_LA_LLAVE, revisarCarpeta } from "./sin-prueba-de-llave.mjs";

const carpetas = [];
function carpeta() {
  const d = mkdtempSync(join(tmpdir(), "sin-prueba-llave-"));
  carpetas.push(d);
  return d;
}
afterEach(() => {
  for (const d of carpetas.splice(0)) rmSync(d, { recursive: true, force: true });
});

function escribir(dir, relativa, contenido) {
  const ruta = join(dir, relativa);
  mkdirSync(dirname(ruta), { recursive: true });
  writeFileSync(ruta, contenido);
}

const mapa = (...fuentes) => JSON.stringify({ version: 3, sources: fuentes, mappings: "" });

const KIT = "../../node_modules/.pnpm/smart-account-kit@0.10.0/node_modules/smart-account-kit/dist/index.js";
const SDK16 = "../../node_modules/.pnpm/@stellar+stellar-sdk@16.4.1/node_modules/@stellar/stellar-sdk/lib/index.js";
const BASE64URL = "../../node_modules/.pnpm/base64url@3.0.1/node_modules/base64url/index.js";
const SDK17 = "../../node_modules/.pnpm/@stellar+stellar-sdk@17.3.0_debug@4.4.3/node_modules/@stellar/stellar-sdk/lib/index.js";

function distLimpio() {
  const d = carpeta();
  escribir(d, "index.html", "<!doctype html><title>x</title>");
  escribir(d, "assets/index-abc.js", "console.log(1)");
  escribir(d, "assets/index-abc.js.map", mapa("../../src/main.ts", SDK17, "../../node_modules/.pnpm/@pollar+core@0.12.0/node_modules/@pollar/core/dist/index.js"));
  return d;
}

function distConLaPrueba() {
  const d = distLimpio();
  escribir(d, "prueba/llave/index.html", "<!doctype html><title>Prueba</title>");
  escribir(d, "assets/prueba-llave-abc.js", 'const cuenta = "c514d35ea67eaea9bfc1fb3327854c0c06111bc1ddebd4fe217c504c1004b9e1";');
  escribir(d, "assets/prueba-llave-abc.js.map", mapa("../../src/prueba-llave/pagina.ts", KIT, SDK16));
  return d;
}

describe("las marcas de la revisión de la carpeta", () => {
  it("son las mismas que las del armado", () => {
    expect(MARCAS.map((m) => m.source)).toEqual(MARCAS_DE_LA_PRUEBA.map((m) => m.source));
  });

  it("reconocen rutas de mapas de fuentes, relativas y con contrabarras", () => {
    expect(esMarcaDeLaPrueba(KIT)).toBe(true);
    expect(esMarcaDeLaPrueba("src/prueba-llave/flujo.ts")).toBe(true);
    expect(esMarcaDeLaPrueba("..\\..\\node_modules\\.pnpm\\smart-account-kit@0.10.0\\node_modules\\smart-account-kit\\dist\\index.js")).toBe(true);
  });

  it("no reconocen el SDK 16 ni base64url, que puede traer otra dependencia del sitio", () => {
    expect(esMarcaDeLaPrueba(SDK16)).toBe(false);
    expect(esMarcaDeLaPrueba(BASE64URL)).toBe(false);
  });

  it("no reconocen el SDK 17 del sitio ni el resto de lo suyo", () => {
    expect(esMarcaDeLaPrueba(SDK17)).toBe(false);
    expect(esMarcaDeLaPrueba("../../src/stellar/envio.ts")).toBe(false);
    expect(esMarcaDeLaPrueba("../../node_modules/.pnpm/@pollar+core@0.12.0/node_modules/@pollar/core/dist/index.js")).toBe(false);
  });
});

describe("una carpeta construida sin la prueba", () => {
  it("un armado limpio pasa", () => {
    const r = revisarCarpeta(distLimpio());
    expect(r.ok).toBe(true);
    expect(r.problemas).toEqual([]);
  });

  it("la carpeta prueba/ no pasa", () => {
    const d = distLimpio();
    escribir(d, "prueba/llave/index.html", "x");
    const r = revisarCarpeta(d);
    expect(r.ok).toBe(false);
    expect(r.problemas.join("\n")).toContain("prueba/");
  });

  it("un mapa de fuentes que nombra al kit o el código de la prueba no pasa", () => {
    for (const fuente of [KIT, "../../src/prueba-llave/pagina.ts"]) {
      const d = distLimpio();
      escribir(d, "assets/otro.js.map", mapa(fuente));
      expect(revisarCarpeta(d).ok, fuente).toBe(false);
    }
  });

  it("un mapa que nombra el SDK 16 o base64url sin nada del kit pasa: los puede traer otra dependencia", () => {
    const d = distLimpio();
    escribir(d, "assets/otro.js.map", mapa(SDK16, BASE64URL));
    const r = revisarCarpeta(d);
    expect(r.problemas).toEqual([]);
    expect(r.ok).toBe(true);
  });

  it("una dirección o un texto de la prueba en cualquier archivo no pasa", () => {
    for (const texto of ["openzeppelin-smart-account-kit", "CC7EKIHQP3TN4CARQDND6CEOY2UXLWWC2X5GHTD5NLAT7BG5GPZIOM3F", "c514d35ea67eaea9bfc1"]) {
      const d = distLimpio();
      escribir(d, "assets/otro.js", `const x = "${texto}";`);
      expect(revisarCarpeta(d).ok, texto).toBe(false);
    }
  });

  it("una carpeta que no existe no pasa", () => {
    expect(revisarCarpeta(join(tmpdir(), "no-existe-esta-carpeta-llave")).ok).toBe(false);
  });
});

describe("una carpeta construida con la prueba", () => {
  it("entera pasa la revisión de presente", () => {
    const r = revisarCarpeta(distConLaPrueba(), { presente: true });
    expect(r.problemas).toEqual([]);
    expect(r.ok).toBe(true);
    expect(r.hallado).toMatchObject({ pagina: true, kit: true, sdk16: true });
  });

  it("sin presente, la misma carpeta no pasa", () => {
    expect(revisarCarpeta(distConLaPrueba()).ok).toBe(false);
  });

  it("si falta la página, el kit, el SDK 16 o el código de la cuenta, la revisión de presente falla", () => {
    const sinPagina = distConLaPrueba();
    rmSync(join(sinPagina, "prueba"), { recursive: true });
    expect(revisarCarpeta(sinPagina, { presente: true }).ok).toBe(false);

    const sinMapas = distConLaPrueba();
    escribir(sinMapas, "assets/prueba-llave-abc.js.map", mapa("../../src/otra-cosa.ts"));
    const r = revisarCarpeta(sinMapas, { presente: true });
    expect(r.ok).toBe(false);
    expect(r.problemas.length).toBeGreaterThanOrEqual(2);

    const sinCodigo = distConLaPrueba();
    escribir(sinCodigo, "assets/prueba-llave-abc.js", "const x = 1;");
    expect(revisarCarpeta(sinCodigo, { presente: true }).ok).toBe(false);
  });

  it("un armado limpio no pasa la revisión de presente: la revisión no es vacía", () => {
    expect(revisarCarpeta(distLimpio(), { presente: true }).ok).toBe(false);
  });
});

describe("una carpeta construida con la llave de quien organiza (VITE_LLAVE)", () => {
  const CODIGO = "c514d35ea67eaea9bfc1fb3327854c0c06111bc1ddebd4fe217c504c1004b9e1";
  const VERIFICADOR_DE_PRUEBA = "CC7EKIHQP3TN4CARQDND6CEOY2UXLWWC2X5GHTD5NLAT7BG5GPZIOM3F";
  const VERIFICADOR_PRINCIPAL = "CB7HENHJ7NF34I5FFXQK7D5I3WWQRGB5O5XO77D3NXMT7LM7LOKRQ5YR";

  const FILA = { 1: "../../src/llave/fila-principal.ts", prueba: "../../src/llave/fila-de-prueba.ts" };
  const VERIFICADOR = { 1: VERIFICADOR_PRINCIPAL, prueba: VERIFICADOR_DE_PRUEBA };

  /** La herramienta con su puerta, y el trozo del módulo que baja con import(), con la fila de la red del armado. */
  function distConLlave(textoDelModulo = `const c = "${CODIGO}"; const v = "${VERIFICADOR_PRINCIPAL}";`, red = "1") {
    const d = distLimpio();
    escribir(d, "assets/index-abc.js.map", mapa("../../src/main.ts", "../../src/llave/carga.ts", "../../src/llave/bandera.ts", "../../src/llave/rp.ts", SDK17));
    escribir(d, "assets/modulo-abc.js", textoDelModulo);
    escribir(d, "assets/modulo-abc.js.map", mapa("../../src/llave/modulo.ts", FILA[red], "../../src/llave/firma.ts", SDK17));
    return d;
  }
  const distDeLaRed = (red) => distConLlave(`const c = "${CODIGO}"; const v = "${VERIFICADOR[red]}";`, red);

  it("la lista de la puerta es la misma que la del armado", () => {
    expect([...PUERTA_DE_LA_LLAVE]).toEqual([...PUERTA_DEL_ARMADO]);
  });

  it("con --con-llave, el código de la cuenta se tolera solo en el módulo, y el módulo tiene que estar", () => {
    const r = revisarCarpeta(distConLlave(), { conLlave: "1" });
    expect(r.problemas).toEqual([]);
    expect(r.ok).toBe(true);
    expect(r.hallado.llave).toBe(true);
  });

  it("la misma carpeta sin --con-llave no pasa: trae el módulo y el código de la cuenta", () => {
    const r = revisarCarpeta(distConLlave());
    expect(r.ok).toBe(false);
    expect(r.problemas.join("\n")).toContain("c514d35ea67e");
    expect(r.problemas.join("\n")).toContain("sin la llave");
  });

  it("sin la llave, la puerta en el mapa de la herramienta pasa, y cualquier otro archivo de la carpeta no", () => {
    const d = distLimpio();
    escribir(d, "assets/index-abc.js.map", mapa("../../src/main.ts", "../../src/llave/carga.ts"));
    expect(revisarCarpeta(d).ok).toBe(true);
    escribir(d, "assets/otro.js.map", mapa("../../src/llave/firma.ts"));
    expect(revisarCarpeta(d).ok).toBe(false);
  });

  it("con la llave de la red principal, el verificador de la de prueba no se tolera en ningún lado", () => {
    expect(revisarCarpeta(distConLlave(`const c = "${CODIGO}"; const v = "${VERIFICADOR_DE_PRUEBA}";`), { conLlave: "1" }).ok).toBe(false);
    // Con la de prueba, sí, adentro del módulo.
    const r = revisarCarpeta(distDeLaRed("prueba"), { conLlave: "prueba" });
    expect(r.problemas).toEqual([]);
    expect(r.hallado.filas).toEqual(["fila-de-prueba.ts"]);
  });

  it("con la llave de la red de prueba, el verificador de la principal no se tolera en ningún lado", () => {
    const r = revisarCarpeta(distConLlave(`const c = "${CODIGO}"; const v = "${VERIFICADOR_DE_PRUEBA}"; const p = "${VERIFICADOR_PRINCIPAL}";`, "prueba"), { conLlave: "prueba" });
    expect(r.ok).toBe(false);
    expect(r.problemas.join("\n")).toContain(VERIFICADOR_PRINCIPAL);
    // Sin la llave, tampoco: el módulo no viaja.
    const sin = distLimpio();
    escribir(sin, "assets/otro.js", `const p = "${VERIFICADOR_PRINCIPAL}";`);
    expect(revisarCarpeta(sin).ok).toBe(false);
  });

  it("cada armado con la llave lleva la fila de su red en los mapas y nunca la de la otra", () => {
    for (const [red, ajena] of [["1", "prueba"], ["prueba", "1"]]) {
      expect(revisarCarpeta(distDeLaRed(red), { conLlave: red }).problemas, red).toEqual([]);
      // La fila de la otra red en cualquier mapa, aunque sea otro trozo.
      const conLaOtra = distDeLaRed(red);
      escribir(conLaOtra, "assets/otro-abc.js.map", mapa("../../src/llave/modulo.ts", FILA[ajena]));
      const r = revisarCarpeta(conLaOtra, { conLlave: red });
      expect(r.ok, red).toBe(false);
      expect(r.problemas.join("\n"), red).toContain("la fila de la otra red");
      // Sin la fila propia, la revisión no sabe de qué red es el armado.
      const sinFila = distDeLaRed(red);
      escribir(sinFila, "assets/modulo-abc.js.map", mapa("../../src/llave/modulo.ts", "../../src/llave/firma.ts", SDK17));
      const s = revisarCarpeta(sinFila, { conLlave: red });
      expect(s.ok, red).toBe(false);
      expect(s.problemas.join("\n"), red).toContain("falta la fila de la red del armado");
    }
  });

  it("el código de la cuenta fuera del módulo no se tolera, ni el kit adentro", () => {
    const afuera = distConLlave();
    escribir(afuera, "assets/index-abc.js", `const c = "${CODIGO}";`);
    expect(revisarCarpeta(afuera, { conLlave: "1" }).ok).toBe(false);
    expect(revisarCarpeta(distConLlave(`const c = "${CODIGO}"; const k = "openzeppelin-smart-account-kit";`), { conLlave: "1" }).ok).toBe(false);
    // Un trozo que mezcla la llave con la prueba no es del módulo.
    const mezclado = distConLlave();
    escribir(mezclado, "assets/modulo-abc.js.map", mapa("../../src/llave/modulo.ts", "../../src/prueba-llave/red.ts"));
    expect(revisarCarpeta(mezclado, { conLlave: "1" }).ok).toBe(false);
  });

  it("la página de costos, que cuenta el camino con la llave, viaja solo con la llave", () => {
    const pagina = "<!doctype html><title>Costos</title>";
    const conLlave = distConLlave();
    escribir(conLlave, "costos.html", pagina);
    expect(revisarCarpeta(conLlave, { conLlave: "1" }).problemas).toEqual([]);
    for (const [d, o] of [[distLimpio(), {}], [distConLaPrueba(), { presente: true }]]) {
      escribir(d, "costos.html", pagina);
      const r = revisarCarpeta(d, o);
      expect(r.ok).toBe(false);
      expect(r.problemas.join("\n")).toContain("costos.html");
    }
  });

  it("con --con-llave y sin el módulo, la revisión no tiene qué revisar", () => {
    const r = revisarCarpeta(distLimpio(), { conLlave: "1" });
    expect(r.ok).toBe(false);
    expect(r.problemas.join("\n")).toContain("no tiene qué revisar");
  });
});

describe("lo de las corridas locales del portero, en ningún armado del sitio", () => {
  const CODIGO = "c514d35ea67eaea9bfc1fb3327854c0c06111bc1ddebd4fe217c504c1004b9e1";
  const armados = () => [
    ["sin la llave", distLimpio(), {}],
    ["con la página de prueba", distConLaPrueba(), { presente: true }],
    [
      "con la llave",
      (() => {
        const d = distLimpio();
        escribir(d, "assets/modulo-abc.js", `const c = "${CODIGO}";`);
        escribir(d, "assets/modulo-abc.js.map", mapa("../../src/llave/modulo.ts", "../../src/llave/fila-principal.ts"));
        return d;
      })(),
      { conLlave: "1" },
    ],
  ];

  it("cada armado pasa sin ellas", () => {
    for (const [nombre, d, o] of armados()) expect(revisarCarpeta(d, o).problemas, nombre).toEqual([]);
  });

  it("la audiencia de Google de prueba o la ruta de imitaciones no pasan en ningún archivo, tampoco en un mapa", () => {
    for (const texto of ["prueba.tinkazo.invalid", "/__prueba"]) {
      for (const [nombre, d, o] of armados()) {
        escribir(d, "assets/otro.js", `fetch(base + "${texto === "/__prueba" ? "/__prueba/sesiones" : ""}"); const a = "${texto === "/__prueba" ? "" : texto}";`);
        const r = revisarCarpeta(d, o);
        expect(r.ok, `${nombre}: ${texto}`).toBe(false);
        expect(r.problemas.join("\n"), `${nombre}: ${texto}`).toContain(texto);
      }
      const enMapa = distLimpio();
      escribir(enMapa, "assets/index-abc.js.map", JSON.stringify({ version: 3, sources: ["../../src/main.ts"], sourcesContent: [`const audiencia = "${texto}";`], mappings: "" }));
      expect(revisarCarpeta(enMapa).ok, `mapa: ${texto}`).toBe(false);
    }
  });

  it("lo que solo se parece pasa: la vista de la página de prueba no es la ruta", () => {
    const d = distConLaPrueba();
    escribir(d, "assets/prueba-llave-abc.js", `const cuenta = "${CODIGO}"; window.__pruebaLlave = {};`);
    expect(revisarCarpeta(d, { presente: true }).problemas).toEqual([]);
  });
});

describe.each(["tinkazo.llave.prueba.ingreso", "tinkazo.llave.prueba.correo"])("la marca del auditor de la llave %s, solo en el armado local de la llave", (MARCA) => {
  const CODIGO = "c514d35ea67eaea9bfc1fb3327854c0c06111bc1ddebd4fe217c504c1004b9e1";
  const conLlave = (red) => {
    const d = distLimpio();
    escribir(d, "assets/modulo-abc.js", `const c = "${CODIGO}";`);
    escribir(d, "assets/modulo-abc.js.map", mapa("../../src/llave/modulo.ts", red === "1" ? "../../src/llave/fila-principal.ts" : "../../src/llave/fila-de-prueba.ts"));
    return d;
  };

  it("en el código del armado prueba pasa, y en el de la red principal o sin la llave no", () => {
    const prueba = conLlave("prueba");
    escribir(prueba, "assets/index-abc.js", `sessionStorage.getItem("${MARCA}")`);
    expect(revisarCarpeta(prueba, { conLlave: "prueba" }).problemas).toEqual([]);
    const principal = conLlave("1");
    escribir(principal, "assets/index-abc.js", `sessionStorage.getItem("${MARCA}")`);
    expect(revisarCarpeta(principal, { conLlave: "1" }).problemas.join("\n")).toContain(MARCA);
    const sin = distLimpio();
    escribir(sin, "assets/index-abc.js", `sessionStorage.getItem("${MARCA}")`);
    expect(revisarCarpeta(sin).problemas.join("\n")).toContain(MARCA);
  });

  it("en un mapa de fuentes (el texto de la fuente) no cuenta: lo que vale es el código que se ejecuta", () => {
    const principal = conLlave("1");
    escribir(principal, "assets/index-abc.js.map", JSON.stringify({ version: 3, sources: ["../../src/ui/llave-sello.ts"], sourcesContent: [`const MARCA = "${MARCA}";`], mappings: "" }));
    expect(revisarCarpeta(principal, { conLlave: "1" }).problemas).toEqual([]);
  });
});
