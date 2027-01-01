// Prueba banderas.json: lo que el armado publica (banderasDelArmado), cómo lo lee la comprobación
// (leerArchivoDeBanderas y leerDelSitio) y que con el archivo y con el código `comparar` diga lo mismo.
// Sin red: la red entra por parámetro.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  ARCHIVO_DE_BANDERAS,
  banderasDelArmado,
  bajarConReintentos,
  comparar,
  DEFINIDA,
  leerArchivoDeBanderas,
  leerDelSitio,
  leerTabla,
  RESERVADAS,
  sacarVariables,
  SIN_DEFINIR,
} from "./banderas.mjs";
import { NOMBRES_DEL_SISTEMA, revisarCarpeta } from "./sin-entorno-del-sistema.mjs";

const aqui = dirname(fileURLToPath(import.meta.url));
const SECRETO = "GSECRETODELACUENTA1234567890";

describe("banderasDelArmado", () => {
  it("escribe el valor de una bandera conocida, vacía si está vacía, y definida si es otra cosa", () => {
    const r = banderasDelArmado({
      VITE_PAGOS: "1",
      VITE_STELLAR_NETWORK: "mainnet",
      VITE_RAMPA: "premios",
      VITE_MUSICA: "sintetizada",
      VITE_EQUIPOS: "0",
      VITE_VACIA: "",
      VITE_GOOGLE_CLIENT_ID: "123-abc.apps.example.org",
      VITE_ENLACES: "https://enlaces.example.org",
    });
    expect(r).toEqual({
      VITE_ENLACES: DEFINIDA,
      VITE_EQUIPOS: "0",
      VITE_GOOGLE_CLIENT_ID: DEFINIDA,
      VITE_MUSICA: "sintetizada",
      VITE_PAGOS: "1",
      VITE_RAMPA: "premios",
      VITE_STELLAR_NETWORK: "mainnet",
      VITE_VACIA: "",
    });
  });

  it("de una reservada nunca escribe el valor, ni siquiera si es uno de los que se escriben", () => {
    const entorno = Object.fromEntries([...RESERVADAS].map((n) => [n, "1"]));
    const r = banderasDelArmado({ ...entorno, VITE_COMISION_CUENTA: SECRETO, VITE_RETIRO_COSTO: "" });
    for (const nombre of RESERVADAS) expect(r[nombre]).toBe(nombre === "VITE_RETIRO_COSTO" ? "" : DEFINIDA);
    expect(JSON.stringify(r)).not.toContain(SECRETO);
  });

  it("el número de VITE_GRATIS_MES_SORTEOS sí se escribe, pero solo de 1 a 10", () => {
    for (const n of ["1", "5", "10"]) expect(banderasDelArmado({ VITE_GRATIS_MES_SORTEOS: n }).VITE_GRATIS_MES_SORTEOS).toBe(n);
    for (const n of ["11", "50", "5\n", "cinco"]) expect(banderasDelArmado({ VITE_GRATIS_MES_SORTEOS: n }).VITE_GRATIS_MES_SORTEOS).toBe(DEFINIDA);
    // El mismo número en otra variable no se escribe: la regla es de esa variable.
    expect(banderasDelArmado({ VITE_PAGOS: "5" }).VITE_PAGOS).toBe(DEFINIDA);
  });

  it("un monto que no es una bandera, como el mínimo de la carga, nunca se escribe, ni siquiera con un 0 o un 1", () => {
    for (const valor of ["0", "1", "true", "5", "0.5"]) {
      expect(banderasDelArmado({ VITE_RAMPA_MINIMO: valor }).VITE_RAMPA_MINIMO).toBe(DEFINIDA);
    }
    expect(banderasDelArmado({ VITE_RAMPA_MINIMO: "" }).VITE_RAMPA_MINIMO).toBe("");
  });

  it("deja afuera las variables del sistema de publicación y lo que no es VITE_", () => {
    const r = banderasDelArmado({
      VITE_PAGOS: "1",
      VITE_VERCEL_ENV: "production",
      VITE_VERCEL_GIT_COMMIT_MESSAGE: "mensaje",
      VERCEL_ENV: "production",
      MODE: "production",
      PATH: "/usr/bin",
    });
    expect(r).toEqual({ VITE_PAGOS: "1" });
  });

  it("las claves salen ordenadas y dos armados con el mismo entorno dan el mismo archivo", () => {
    const a = banderasDelArmado({ VITE_ZETA: "1", VITE_ALFA: "0", VITE_MEDIO: "" });
    const b = banderasDelArmado({ VITE_MEDIO: "", VITE_ALFA: "0", VITE_ZETA: "1" });
    expect(Object.keys(a)).toEqual(["VITE_ALFA", "VITE_MEDIO", "VITE_ZETA"]);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it("sin variables da un objeto vacío, y un valor que falta cuenta como vacío", () => {
    expect(banderasDelArmado({})).toEqual({});
    expect(banderasDelArmado({ VITE_X: undefined })).toEqual({ VITE_X: "" });
  });

  it("el nombre del archivo es banderas.json", () => {
    expect(ARCHIVO_DE_BANDERAS).toBe("banderas.json");
  });
});

describe("banderas.json no trae lo que busca la comprobación del entorno del sistema", () => {
  it("con las tres variables del sistema puestas, el archivo no lleva sus nombres ni sus valores", () => {
    const entorno = {
      VITE_PAGOS: "1",
      VITE_VERCEL_GIT_COMMIT_MESSAGE: "mensaje-de-prueba-341",
      VITE_VERCEL_GIT_COMMIT_AUTHOR_NAME: "autor-de-prueba-341",
      VITE_VERCEL_GIT_COMMIT_AUTHOR_LOGIN: "usuario-de-prueba-341",
    };
    const texto = `${JSON.stringify(banderasDelArmado(entorno), null, 2)}\n`;
    for (const nombre of NOMBRES_DEL_SISTEMA) expect(texto).not.toContain(nombre);
    expect(texto).not.toContain("-de-prueba-341");
    const d = mkdtempSync(join(tmpdir(), "banderas-json-"));
    try {
      writeFileSync(join(d, ARCHIVO_DE_BANDERAS), texto);
      expect(revisarCarpeta(d)).toEqual({ ok: true, problemas: [] });
    } finally {
      rmSync(d, { recursive: true, force: true });
    }
  });
});

describe("leerArchivoDeBanderas", () => {
  it("devuelve un Map con lo que escribió el armado", () => {
    const r = leerArchivoDeBanderas(JSON.stringify({ VITE_PAGOS: "1", VITE_EVENTO_EMPRESA_PRECIO: DEFINIDA, VITE_X: "" }));
    expect([...r.variables]).toEqual([
      ["VITE_PAGOS", "1"],
      ["VITE_EVENTO_EMPRESA_PRECIO", DEFINIDA],
      ["VITE_X", ""],
    ]);
  });

  it("descarta las variables del sistema de publicación, como la lectura del código", () => {
    const r = leerArchivoDeBanderas(JSON.stringify({ VITE_PAGOS: "1", VITE_VERCEL_ENV: "production" }));
    expect([...r.variables.keys()]).toEqual(["VITE_PAGOS"]);
  });

  it("un texto que no es JSON, una portada, un arreglo o un nulo no sirven y lo dicen sin mostrar contenido", () => {
    for (const malo of ["<!doctype html><html></html>", "", "[]", "null", "3", '"x"']) {
      const r = leerArchivoDeBanderas(malo);
      expect(r.variables).toBeUndefined();
      expect(typeof r.motivo).toBe("string");
      expect(JSON.stringify(r)).not.toContain("doctype");
    }
  });

  it("una clave que no es VITE_ o un valor que no es texto no sirven", () => {
    expect(leerArchivoDeBanderas(JSON.stringify({ PATH: "1" })).variables).toBeUndefined();
    expect(leerArchivoDeBanderas(JSON.stringify({ VITE_PAGOS: 1 })).motivo).toContain("VITE_PAGOS");
    expect(leerArchivoDeBanderas(JSON.stringify({ VITE_PAGOS: null })).variables).toBeUndefined();
  });

  it("un valor que el armado de hoy no escribiría no descarta el archivo: sus variables se leen y solo se nombra la variable", () => {
    const r = leerArchivoDeBanderas(JSON.stringify({ VITE_PAGOS: "1", VITE_COMISION_CUENTA: SECRETO, VITE_ENLACES: "https://a.example.org" }));
    expect([...r.variables.keys()]).toEqual(["VITE_PAGOS", "VITE_COMISION_CUENTA", "VITE_ENLACES"]);
    expect(r.nombresDeMas).toEqual(["VITE_COMISION_CUENTA", "VITE_ENLACES"]);
    expect(JSON.stringify(r.nombresDeMas)).not.toContain(SECRETO);
    // Una reservada con un valor de los que se escriben tampoco: el armado habría puesto definida.
    expect(leerArchivoDeBanderas(JSON.stringify({ VITE_EVENTO_EMPRESA_PRECIO: "1" })).nombresDeMas).toEqual(["VITE_EVENTO_EMPRESA_PRECIO"]);
  });

  it("un archivo sin valores de más no nombra ninguna variable", () => {
    expect(leerArchivoDeBanderas(JSON.stringify({ VITE_PAGOS: "1", VITE_EVENTO_EMPRESA_PRECIO: DEFINIDA, VITE_X: "" })).nombresDeMas).toEqual([]);
  });

  it("un archivo publicado antes de sumar una reservada se compara con la tabla de hoy, sin tumbar la lectura", () => {
    const filas = leerTabla(
      [
        "## Las banderas del sitio y su estado en producción",
        "",
        "Leído del sitio publicado el 25 de noviembre de 2026.",
        "",
        "| Variable | Sin la variable | En producción | Qué cambia |",
        "|---|---|---|---|",
        "| `VITE_PAGOS` | apagada | `1` | Bandera |",
        "| `VITE_RAMPA_MINIMO` | sin mínimo | definida | Un monto |",
      ].join("\n"),
    ).filas;
    const r = leerArchivoDeBanderas(JSON.stringify({ VITE_PAGOS: "1", VITE_RAMPA_MINIMO: "1" }));
    expect(r.nombresDeMas).toEqual(["VITE_RAMPA_MINIMO"]);
    const c = comparar(filas, r.variables);
    expect(c.fallas).toEqual([]);
    expect(JSON.stringify(c)).not.toContain("trae 1");
  });
});

describe("comparar da lo mismo con el archivo que con el código", () => {
  const TABLA = [
    "## Las banderas del sitio y su estado en producción",
    "",
    "Leído del sitio publicado el 25 de noviembre de 2026.",
    "",
    "| Variable | Sin la variable | En producción | Qué cambia |",
    "|---|---|---|---|",
    "| `VITE_PAGOS` | apagada | `1` | Bandera con valor |",
    "| `VITE_RAMPA` | apagada | `premios` | Bandera con otro valor |",
    "| `VITE_GRATIS_MES_SORTEOS` | sin valor | `5` | Un número público |",
    "| `VITE_EVENTO_EMPRESA_PRECIO` | no se cobra | definida | Reservada |",
    "| `VITE_COMISION_CUENTA` | no se cobra | definida | Reservada con cuenta |",
    "| `VITE_GOOGLE_CLIENT_ID` | sin identificador | definida | Un valor que no se escribe |",
    "| `VITE_MODOS` | prendida | `1` | Otra bandera |",
    "| `VITE_EQUIPOS` | prendida | sin definir | Ausente |",
    "| `VITE_VIDEO_DESCARGA` | apagada | sin definir | Ausente |",
  ].join("\n");
  const tabla = leerTabla(TABLA).filas;

  /** Las variables como las sacaría la lectura del código: el objeto que dejaba el empaquetador con el entorno entero. */
  const delCodigo = (entorno) => {
    const campos = Object.entries(entorno).map(([k, v]) => `${k}:${JSON.stringify(v)}`);
    return sacarVariables(`var e={BASE_URL:"/",MODE:"production",${campos.join(",")}};`);
  };
  /** Las variables como las lee la comprobación de banderas.json. */
  const delArchivo = (entorno) => leerArchivoDeBanderas(JSON.stringify(banderasDelArmado(entorno))).variables;

  const BUENO = {
    VITE_PAGOS: "1",
    VITE_RAMPA: "premios",
    VITE_GRATIS_MES_SORTEOS: "5",
    VITE_EVENTO_EMPRESA_PRECIO: "200",
    VITE_COMISION_CUENTA: SECRETO,
    VITE_GOOGLE_CLIENT_ID: "123-abc.apps.example.org",
    VITE_MODOS: "1",
  };
  const CASOS = {
    "todo como dice la tabla": BUENO,
    "una bandera con otro valor": { ...BUENO, VITE_PAGOS: "0" },
    "una bandera con un valor que no se escribe": { ...BUENO, VITE_PAGOS: "pub_RAROSECRETO" },
    "una bandera que falta": { ...BUENO, VITE_PAGOS: undefined },
    "una bandera vacía": { ...BUENO, VITE_PAGOS: "" },
    "una reservada que falta": { ...BUENO, VITE_EVENTO_EMPRESA_PRECIO: undefined },
    "una reservada vacía": { ...BUENO, VITE_EVENTO_EMPRESA_PRECIO: "", VITE_COMISION_CUENTA: "" },
    "una reservada con un valor de los que se escriben": { ...BUENO, VITE_EVENTO_EMPRESA_PRECIO: "1" },
    "una definida que no es reservada y viene vacía": { ...BUENO, VITE_GOOGLE_CLIENT_ID: "" },
    "una definida que no es reservada y falta": { ...BUENO, VITE_GOOGLE_CLIENT_ID: undefined },
    "un número público de más": { ...BUENO, VITE_GRATIS_MES_SORTEOS: "50" },
    "una que la tabla dice sin definir y el sitio trae": { ...BUENO, VITE_EQUIPOS: "1", VITE_VIDEO_DESCARGA: SECRETO },
    "una que la tabla dice sin definir y el sitio trae vacía": { ...BUENO, VITE_EQUIPOS: "" },
    "una que la tabla no nombra, con valor y vacía": { ...BUENO, VITE_NUEVA: SECRETO, VITE_OTRA: "" },
    "las del sistema de publicación": { ...BUENO, VITE_VERCEL_ENV: "production", VITE_VERCEL_GIT_COMMIT_MESSAGE: "mensaje" },
  };

  for (const [nombre, entorno] of Object.entries(CASOS)) {
    it(nombre, () => {
      // Con undefined la variable no existe, como en un armado que no la define.
      const real = Object.fromEntries(Object.entries(entorno).filter(([, v]) => v !== undefined));
      const delArchivoYCodigo = [comparar(tabla, delCodigo(real)), comparar(tabla, delArchivo(real))];
      expect(delArchivoYCodigo[1]).toEqual(delArchivoYCodigo[0]);
      // Y ninguno de los dos informes escribe un valor que no se escribe.
      expect(JSON.stringify(delArchivoYCodigo)).not.toMatch(/GSECRETO|RAROSECRETO|123-abc/);
    });
  }

  it("los casos cubren bandera con valor, reservada, valor que no se escribe, vacía y ausente, con fallas y sin ellas", () => {
    const fallas = (e) => comparar(tabla, delArchivo(e)).fallas;
    expect(fallas(BUENO)).toEqual([]);
    expect(fallas({ ...BUENO, VITE_PAGOS: "" }).join(" ")).toContain("VITE_PAGOS");
    expect(fallas({ ...BUENO, VITE_GOOGLE_CLIENT_ID: "" }).join(" ")).toContain("vacía");
    expect(fallas({ ...BUENO, VITE_EVENTO_EMPRESA_PRECIO: "" }).join(" ")).toContain("vacía");
    const sinReservada = { ...BUENO };
    delete sinReservada.VITE_EVENTO_EMPRESA_PRECIO;
    expect(fallas(sinReservada).join(" ")).toContain("sin definir");
    expect(fallas({ ...BUENO, VITE_PAGOS: "pub_RAROSECRETO" }).join(" ")).toContain("otro valor");
  });

  it("la tabla real de operacion.md se puede comprobar contra el archivo: cada valor de una fila se puede escribir", () => {
    const filas = leerTabla(readFileSync(resolve(aqui, "../../docs/operacion.md"), "utf8")).filas;
    const entorno = {};
    for (const f of filas) {
      if (f.produccion === SIN_DEFINIR) continue;
      entorno[f.variable] = f.produccion === DEFINIDA ? SECRETO : f.produccion;
    }
    const r = comparar(filas, delArchivo(entorno));
    expect(r.fallas).toEqual([]);
    // Y lo mismo que dice la lectura del código.
    expect(r).toEqual(comparar(filas, delCodigo(entorno)));
  });
});

describe("leerDelSitio con banderas.json", () => {
  const BASE = "https://sitio.example.org";
  const URL_ARCHIVO = `${BASE}/${ARCHIVO_DE_BANDERAS}`;
  const portada = `<script type="module" src="/assets/a.js"></script>`;
  const CON_OBJETO = "var e={BASE_URL:`/`,VITE_PAGOS:`1`,VITE_EVENTO_EMPRESA_PRECIO:`200`};";
  const ausente = () => Object.assign(new Error("el sitio contestó 404, en 1 intento"), { estado: 404 });

  /** Un `bajar` de mentira que apunta cada pedido, con sus opciones. */
  function sitioDeMentira(mapa) {
    const pedidos = [];
    const bajar = async (url, opciones) => {
      pedidos.push({ url, opciones });
      const v = mapa[url];
      if (v === undefined) throw ausente();
      if (v instanceof Error) throw v;
      return v;
    };
    return { bajar, pedidos };
  }

  it("si el sitio lo trae, las variables salen de ahí y no se baja ningún código", async () => {
    const archivo = JSON.stringify({ VITE_PAGOS: "1", VITE_EVENTO_EMPRESA_PRECIO: DEFINIDA });
    const { bajar, pedidos } = sitioDeMentira({ [URL_ARCHIVO]: archivo, [`${BASE}/`]: portada });
    const r = await leerDelSitio({ base: BASE, bajar });
    expect(r.fuente).toBe("archivo");
    expect(r.archivo.estado).toBe("leido");
    expect(r.copias).toHaveLength(1);
    expect(r.copias[0].get("VITE_PAGOS")).toBe("1");
    expect(r.archivos).toBe(0);
    expect(r.noBajaron).toEqual([]);
    expect(r.sinTiempo).toBe(false);
    expect(pedidos.map((p) => p.url)).toEqual([URL_ARCHIVO]);
  });

  it("lo pide sin reintentar un 404", async () => {
    const { bajar, pedidos } = sitioDeMentira({ [URL_ARCHIVO]: "{}" });
    await leerDelSitio({ base: BASE, bajar });
    expect(pedidos[0].opciones).toEqual({ sinReintentarEn: [404] });
  });

  it("si el sitio todavía no lo trae (404), lee del código como siempre y dice por qué", async () => {
    const { bajar, pedidos } = sitioDeMentira({ [`${BASE}/`]: portada, [`${BASE}/assets/a.js`]: CON_OBJETO });
    const r = await leerDelSitio({ base: BASE, bajar });
    expect(r.fuente).toBe("codigo");
    expect(r.archivo.estado).toBe("ausente");
    expect(r.copias).toHaveLength(1);
    expect(r.copias[0].get("VITE_PAGOS")).toBe("1");
    expect(r.archivos).toBe(1);
    expect(pedidos.map((p) => p.url)).toEqual([URL_ARCHIVO, `${BASE}/`, `${BASE}/assets/a.js`]);
  });

  it("si viene roto (una portada en su lugar, o JSON de otra cosa), no lee del código: lo dice y no baja nada más", async () => {
    for (const roto of ["<!doctype html><html></html>", "[1,2]", '{"VITE_PAGOS":1}']) {
      const { bajar, pedidos } = sitioDeMentira({ [URL_ARCHIVO]: roto, [`${BASE}/`]: portada, [`${BASE}/assets/a.js`]: CON_OBJETO });
      const r = await leerDelSitio({ base: BASE, bajar });
      expect(r.fuente).toBe("ninguna");
      expect(r.archivo.estado).toBe("roto");
      expect(r.archivo.motivo).not.toBe("");
      expect(JSON.stringify(r.archivo)).not.toContain("doctype");
      expect(r.copias).toEqual([]);
      expect(pedidos.map((p) => p.url)).toEqual([URL_ARCHIVO]);
    }
  });

  it("si no baja por otra causa (un corte), no lee del código: dice el motivo y no baja nada más", async () => {
    const { bajar, pedidos } = sitioDeMentira({
      [URL_ARCHIVO]: new Error("el sitio contestó 503, en 3 intentos"),
      [`${BASE}/`]: portada,
      [`${BASE}/assets/a.js`]: CON_OBJETO,
    });
    const r = await leerDelSitio({ base: BASE, bajar });
    expect(r.fuente).toBe("ninguna");
    expect(r.archivo).toEqual({ estado: "no-bajo", motivo: "el sitio contestó 503, en 3 intentos", nombres: [] });
    expect(r.copias).toEqual([]);
    expect(r.sinTiempo).toBe(false);
    expect(pedidos.map((p) => p.url)).toEqual([URL_ARCHIVO]);
  });

  it("si trae un valor que el armado de hoy no escribiría, lo usa igual y nombra solo la variable", async () => {
    const { bajar, pedidos } = sitioDeMentira({
      [URL_ARCHIVO]: JSON.stringify({ VITE_PAGOS: "1", VITE_COMISION_CUENTA: SECRETO }),
      [`${BASE}/`]: portada,
      [`${BASE}/assets/a.js`]: CON_OBJETO,
    });
    const r = await leerDelSitio({ base: BASE, bajar });
    expect(r.fuente).toBe("archivo");
    expect(r.archivo.estado).toBe("leido");
    expect(r.archivo.nombres).toEqual(["VITE_COMISION_CUENTA"]);
    expect(r.copias[0].get("VITE_PAGOS")).toBe("1");
    expect(JSON.stringify(r.archivo)).not.toContain(SECRETO);
    expect(pedidos.map((p) => p.url)).toEqual([URL_ARCHIVO]);
  });

  it("sin el archivo y sin código que se pueda leer, sigue sin copias y con los archivos que no bajaron nombrados", async () => {
    const { bajar } = sitioDeMentira({ [`${BASE}/`]: portada, [`${BASE}/assets/a.js`]: new Error("el sitio contestó 503, en 3 intentos") });
    const r = await leerDelSitio({ base: BASE, bajar });
    expect(r.copias).toEqual([]);
    expect(r.archivo.estado).toBe("ausente");
    expect(r.noBajaron).toEqual([{ ruta: "/assets/a.js", motivo: "el sitio contestó 503, en 3 intentos" }]);
  });
});

describe("bajarConReintentos con un código que no se reintenta", () => {
  const respuesta = (estado, texto = "") => ({ ok: estado >= 200 && estado < 300, status: estado, text: async () => texto });
  const unaVez = (res) => {
    const llamadas = [];
    return { llamadas, fetchFn: async (url) => (llamadas.push(url), res) };
  };

  it("un 404 de los que no se reintentan da el error enseguida, sin esperar, con su código", async () => {
    const { fetchFn, llamadas } = unaVez(respuesta(404));
    const esperas = [];
    let error;
    await bajarConReintentos("https://x.example.org/banderas.json", {
      fetchFn,
      sinReintentarEn: [404],
      dormir: async (ms) => void esperas.push(ms),
    }).catch((e) => (error = e));
    expect(llamadas).toHaveLength(1);
    expect(esperas).toEqual([]);
    expect(error.estado).toBe(404);
    expect(error.message).toBe("el sitio contestó 404, en 1 intento");
  });

  it("sin esa opción un 404 se reintenta como cualquier otro y no lleva código", async () => {
    const { fetchFn, llamadas } = unaVez(respuesta(404));
    let error;
    await bajarConReintentos("https://x.example.org/a.js", { fetchFn, dormir: async () => {} }).catch((e) => (error = e));
    expect(llamadas).toHaveLength(3);
    expect(error.estado).toBeUndefined();
    expect(error.message).toBe("el sitio contestó 404, en 3 intentos");
  });

  it("un 503 sigue reintentándose aunque se pida no reintentar el 404", async () => {
    const { fetchFn, llamadas } = unaVez(respuesta(503));
    await bajarConReintentos("https://x.example.org/banderas.json", { fetchFn, sinReintentarEn: [404], dormir: async () => {} }).catch(() => {});
    expect(llamadas).toHaveLength(3);
  });
});
