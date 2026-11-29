// Que lo que se dice de la clave de solo lectura (issue 219) esté entero y en su orden en el README del portero y en la
// hoja de operación: la tabla de administración no se parte, y el orden en que se cargan las claves está escrito. Se
// leen los archivos tal como están. Ninguna prueba lee un secreto: los nombres sí, los valores nunca.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const raiz = fileURLToPath(new URL("../../../", import.meta.url));
const leer = (ruta: string): string => readFileSync(join(raiz, ruta), "utf8").replace(/\r\n/g, "\n");

const readme = leer("workers/patrocinio/README.md");
const hoja = leer("docs/operacion.md");

/** El texto de una sección `##` o `###` del documento, hasta el próximo encabezado del mismo nivel o de uno mayor. */
function seccion(texto: string, encabezado: string): string {
  const inicio = texto.indexOf(`\n${encabezado}\n`);
  expect(inicio, `falta el encabezado ${encabezado}`).toBeGreaterThan(-1);
  const nivel = encabezado.match(/^#+/)![0].length;
  const resto = texto.slice(inicio + encabezado.length + 2);
  const fin = resto.search(new RegExp(`\\n#{1,${nivel}} `));
  return fin < 0 ? resto : resto.slice(0, fin);
}

describe("README del portero: la administración y la clave de solo lectura", () => {
  it("la tabla de administración no se parte: su encabezado y su línea de columnas van pegados", () => {
    const admin = seccion(readme, "## Administración");
    const lineas = admin.split("\n");
    const encabezado = lineas.findIndex((l) => l.startsWith("| Pedido | Qué hace |"));
    expect(encabezado).toBeGreaterThan(-1);
    expect(lineas[encabezado + 1]).toBe("| --- | --- |");
    // Cada fila de la tabla sigue a la anterior, sin renglones de otra cosa en el medio.
    const tabla: string[] = [];
    for (const fila of lineas.slice(encabezado + 2)) {
      if (!fila.startsWith("|")) break;
      tabla.push(fila);
    }
    expect(tabla.length).toBeGreaterThanOrEqual(6);
    expect(tabla.some((f) => f.includes("`POST /v1/patrocinio/apagar`"))).toBe(true);
    expect(tabla.some((f) => f.includes("`GET /v1/patrocinio/exportar`"))).toBe(true);
  });

  it("dice qué abre la clave de solo lectura y qué no", () => {
    const lectura = seccion(readme, "## Lectura del estado");
    expect(lectura).toContain("TOKEN_LECTURA");
    expect(lectura).toContain("`GET /v1/patrocinio/estado`");
    expect(lectura).toMatch(/no puede apagar/);
    expect(lectura).toMatch(/exportar/);
  });

  it("dice en qué orden se carga: primero el portero, después el vigilante y al final GitHub", () => {
    const lectura = seccion(readme, "## Lectura del estado");
    const portero = lectura.indexOf("secret put TOKEN_LECTURA");
    const vigilante = lectura.indexOf("PORTERO_TOKEN_LECTURA");
    const github = lectura.indexOf("PORTERO_MAINNET_TOKEN_LECTURA");
    expect(portero).toBeGreaterThan(-1);
    expect(vigilante).toBeGreaterThan(portero);
    expect(github).toBeGreaterThan(vigilante);
    expect(lectura).toMatch(/hoja de operación/);
  });
});

describe("hoja de operación: el orden de la clave de solo lectura", () => {
  const orden = seccion(hoja, "### La clave de solo lectura del portero: en qué orden se carga");

  it("los tres pasos van en orden: el portero, el vigilante y al final el secreto de GitHub", () => {
    const portero = orden.search(/\n1\. \*\*En el portero/);
    const vigilante = orden.search(/\n2\. \*\*En el vigilante/);
    const github = orden.search(/\n3\. \*\*En GitHub/);
    expect(portero).toBeGreaterThan(-1);
    expect(vigilante).toBeGreaterThan(portero);
    expect(github).toBeGreaterThan(vigilante);
    expect(orden.slice(portero, vigilante)).toContain("secret put TOKEN_LECTURA");
    expect(orden.slice(vigilante, github)).toContain("secret put PORTERO_TOKEN_LECTURA");
    expect(orden.slice(github)).toContain("PORTERO_MAINNET_TOKEN_LECTURA");
  });

  it("dice qué pasa si se invierte el orden y cómo se vuelve atrás", () => {
    expect(orden).toMatch(/401/);
    expect(orden).toMatch(/Al vigilante le falta la clave del portero/);
    expect(orden).toMatch(/borrar/i);
  });

  it("dice que la clave de lectura es distinta de la de operar y que se prueba antes de seguir", () => {
    expect(orden).toMatch(/distinta/);
    expect(orden).toMatch(/401/);
    expect(orden).toMatch(/apagar/);
  });

  it("dice que no se hace antes de los eventos ni durante uno, y que hace falta la palabra de quien mantiene el proyecto", () => {
    expect(orden).toMatch(/palabra de quien mantiene el proyecto/);
    expect(orden).toMatch(/evento/);
  });
});

// El piso de créditos de mainnet corre con `CREDITOS_POR_SORTEO` y `CREDITOS_POR_ALTA` en "0": el piso queda en la base de
// 300. Ni la hoja de operación ni el README del portero pueden presentar los 40 por sorteo o los 30 por alta como lo que
// sube el piso, y lo que deja de frenar con el 0 (las órdenes abiertas) tiene que estar dicho.
describe("el piso de créditos en mainnet: los documentos dicen lo que corre", () => {
  const wrangler = leer("workers/patrocinio/wrangler.toml");
  const mainnet = wrangler.slice(wrangler.indexOf("[env.mainnet.vars]"));
  const variable = (nombre: string) => new RegExp(`^${nombre} = "([^"]*)"$`, "m").exec(mainnet)?.[1];
  const oraciones = (texto: string) => texto.split(/(?<=[.:])\s+|\n/);
  const VIEJO = /\b(40|30)\b (créditos (más )?(al|del) piso|al piso|por (cada )?sorteo|por alta|por la activación)|\((40|30) por|a 40 créditos cada uno|de 40 a 20/;
  const FRASES_VIEJAS = ["reserva el peor caso", "reserva siempre el peor caso", "Con los valores de mainnet (40", "aparta 150 créditos", "el `piso` subió"];

  it("el archivo de mainnet tiene las dos variables en 0", () => {
    expect(variable("CREDITOS_POR_SORTEO")).toBe("0");
    expect(variable("CREDITOS_POR_ALTA")).toBe("0");
  });

  for (const [nombre, texto] of [["docs/operacion.md", hoja], ["workers/patrocinio/README.md", readme]] as const) {
    it(`${nombre} no dice que un sorteo o un alta suben el piso en 40 o 30`, () => {
      const viejas = oraciones(texto).filter((o) => /piso/.test(o) && VIEJO.test(o));
      expect(viejas).toEqual([]);
      for (const f of FRASES_VIEJAS) expect(texto, f).not.toContain(f);
    });
  }

  it("el README dice que con el 0 las órdenes abiertas dejan de reservar y que se pueden vender más sorteos de los que cubren los créditos", () => {
    const ordenes = readme.slice(readme.indexOf("**Las órdenes abiertas reservan**"));
    expect(ordenes).toMatch(/^\*\*Las órdenes abiertas reservan\*\*[^\n]*Con `CREDITOS_POR_SORTEO` en `"0"`[^\n]*las órdenes abiertas no reservan nada/);
    expect(ordenes.split("\n")[0]).toContain("más sorteos de los que los créditos cubren");
  });

  it("el README no manda bajar a 20 un valor que ya es 0", () => {
    expect(readme).not.toMatch(/bajar `CREDITOS_POR_SORTEO`/);
  });
});

// Con las dos variables en "0", el canje (`pausa` en rutas-altas.ts) solo se frena con los créditos por debajo de 300 más
// lo reservado por las compras con QR: `margen` por debajo de la cuenta de las tarjetas no pausa nada. Ningún documento
// puede prometer ese freno, ni pedir una cuenta con un dato que `estado` no trae (lo que le queda por gastar a una tarjeta
// ya canjeada). La regla práctica es la misma en la hoja de operación y en el README del portero.
describe("el piso en 0: qué frena y la cuenta de cada hora", () => {
  const REGLA = "cada tarjeta del evento cuenta 165, canjeada o no, hasta que el evento termine";
  const CUENTA =
    "**`margen` ≥ 165 × tarjetas del evento, canjeadas o no, + 15 × curiosos esperados + 20 × reintentos esperados + 40 × sorteos admitidos a mano**";
  const SOLO_300 = "solo pausa los canjes nuevos si los créditos bajan de 300 más lo reservado por las compras con QR";
  const ALERTA = "300 + 165 × tarjetas del evento, canjeadas o no";
  const cuantoCargar = readme.slice(readme.indexOf("- **Cuánto cargar y qué mirar el día de un evento.**")).split("\n")[0];
  const antes = hoja.slice(hoja.indexOf("## Antes del evento"), hoja.indexOf("## Durante el evento"));
  const durante = hoja.slice(hoja.indexOf("## Durante el evento, cada hora"), hoja.indexOf("**Si a alguien le sale"));
  const fila = (inicio: string) => durante.split("\n").find((l) => l.startsWith(inicio)) ?? "";

  it("el README no promete que `margen` corta los canjes cuando no alcanza para las tarjetas", () => {
    expect(cuantoCargar.length).toBeGreaterThan(0);
    expect(cuantoCargar).not.toContain("Si `margen` no alcanza, cada canje nuevo da `503 altas-pausadas`");
    expect(cuantoCargar).toContain(SOLO_300);
    expect(cuantoCargar).toContain("`margen` por debajo de la cuenta no pausa nada");
  });

  it("ninguno de los dos pide lo que todavía pueden gastar las tarjetas ya canjeadas, que `estado` no trae", () => {
    for (const [nombre, texto] of [["hoja", hoja], ["README", readme]] as const) {
      expect(texto, nombre).not.toMatch(/lo que (todavía )?pueden gastar las (tarjetas )?ya canjeadas/);
    }
  });

  it("la regla y la cuenta de cada hora son las mismas en la hoja y en el README", () => {
    for (const [nombre, texto] of [["README", cuantoCargar], ["hoja, antes", antes], ["hoja, durante", durante]] as const) {
      expect(texto, nombre).toContain(REGLA);
    }
    expect(cuantoCargar).toContain(CUENTA);
    expect(durante).toContain(CUENTA);
    expect(durante).toContain(SOLO_300);
  });

  it("la alerta de créditos bajos cuenta todas las tarjetas del evento y dice que el aviso del vigilante llega tarde", () => {
    const paso3 = antes.split("\n").find((l) => l.startsWith("3. ")) ?? "";
    expect(paso3).toContain(ALERTA);
    expect(paso3).not.toContain("piso + 165");
    expect(paso3).toContain("menos de 1.000 de margen");
    expect(cuantoCargar).toContain(ALERTA);
    expect(cuantoCargar).not.toContain("piso + 165");
  });

  it("la tabla de cada hora dice que `margen` bajo la cuenta no pausa nada y que la pausa llega tarde", () => {
    expect(fila("| `margen` por debajo de la cuenta |")).toContain("no pausa nada");
    expect(fila("| `altasPausadas: true` o `margen` cerca de 0 |")).toContain("tampoco le queda con qué firmar");
  });

  it("el regalo no dice que el piso protege a quienes ya tienen sorteos sin aclarar que en mainnet no guarda nada", () => {
    expect(readme).not.toContain("Protege a quienes ya tienen sorteos.");
    expect(readme).toContain("no guarda nada para quienes ya tienen sorteos");
  });
});
