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

// Cuántos sorteos da el regalo de bienvenida en la red principal, leído de `[env.mainnet.vars]`, y lo que gasta cada
// persona que lo recibe: el ingreso (15), el alta (30) y 40 por cada sorteo. La lista y la cuenta de cada hora de los
// documentos tienen que decir ese número, no el de una tarjeta (165, con sus 3 sorteos): si cambia el regalo o el número
// de un documento y el otro no, la prueba falla.
const wranglerPortero = leer("workers/patrocinio/wrangler.toml");
const sorteosDelRegalo = Number(
  new RegExp('^BIENVENIDA_SORTEOS = "(\\d+)"$', "m").exec(wranglerPortero.slice(wranglerPortero.indexOf("[env.mainnet.vars]")))?.[1],
);
const costoDelRegalo = 15 + 30 + 40 * sorteosDelRegalo;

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
  // Busca el 40 o el 30 viejos junto a `sorteo` o `alta` sin exigir la palabra `piso`. Lo que se saltea es lo que existe hoy y
  // nada más: cada costo vigente con su cifra y su contexto (se quita de la oración y lo demás se sigue mirando) y la oración
  // hipotética exacta (se compara entera, no por su forma). Una oración que afirma en presente no queda exenta.
  const VIEJO = /\b(40|30)\b (créditos (más )?(al|del) piso|al piso|por (cada )?sorteo|por alta|por la activación)|\((40|30) por|a 40 créditos cada uno|de 40 a 20/;
  /** Costos vigentes, con su cifra y lo que los rodea: se quitan del texto antes de partirlo en oraciones. */
  const COSTOS_VIGENTES = [
    // La línea del paquete pagado en dólares, entera: el costo va por sorteo del paquete y no sube el piso.
    /\(la venta por unidad, de 1 a 50 sorteos por pago, prendida desde el 13 de diciembre de 2026\): 40 por sorteo del paquete, más 30 si la cuenta es nueva\./,
    // El ejemplo de la hoja, con su cola: lo admitido a mano cuesta 40 por sorteo, no sube el piso.
    /más 40 por cada sorteo admitido a mano \(con 5, a una cuenta ya activada, 8\.900\)/,
    // El valor por defecto de la variable y lo que vale en mainnet, dichos juntos.
    /300 créditos con 30 por alta y nada con la variable en `"0"`, como en mainnet/,
  ];
  const HIPOTETICAS = ["Con 40 por sorteo y 30 por alta, cada persona nueva con su regalo apartaría 150 créditos:"];
  /** Las oraciones que dicen el 40 o el 30 viejos como vigentes: lo que queda de cada una después de quitar lo legítimo. */
  const viejasEn = (texto: string): string[] =>
    oraciones(COSTOS_VIGENTES.reduce((t, c) => t.replace(new RegExp(c.source, "g"), " "), texto)).filter(
      (o) => !HIPOTETICAS.includes(o.trim().replace(/^(- |\d+\. )/, "")) && VIEJO.test(o),
    );
  const FRASES_VIEJAS = ["reserva el peor caso", "reserva siempre el peor caso", "Con los valores de mainnet (40", "aparta 150 créditos", "el `piso` subió"];

  it("el archivo de mainnet tiene las dos variables en 0", () => {
    expect(variable("CREDITOS_POR_SORTEO")).toBe("0");
    expect(variable("CREDITOS_POR_ALTA")).toBe("0");
  });

  for (const [nombre, texto] of [["docs/operacion.md", hoja], ["workers/patrocinio/README.md", readme]] as const) {
    it(`${nombre} no dice que un sorteo o un alta suben el piso en 40 o 30`, () => {
      expect(viejasEn(texto)).toEqual([]);
      for (const f of FRASES_VIEJAS) expect(texto, f).not.toContain(f);
    });
  }

  // Frases que dicen el piso viejo como vigente, armadas para que las guardas no las dejen pasar. Cada una va sola en un texto
  // de mentira y también entre frases legítimas de hoy: la comprobación tiene que atraparla en los dos casos.
  const MENTIRAS = [
    "Con 40 por sorteo y 30 por alta, el piso sube con cada sorteo.",
    "El piso se calcula con 40 por sorteo.",
    "El piso sube 40 por cada sorteo admitido a mano",
    "El piso sube 40 por cada sorteo admitido a mano, y 30 por alta.",
    "El piso sube 40 al piso por sorteo del paquete.",
    "Cada sorteo suma 40 por sorteo del paquete al piso.",
    "El piso sube 40 por sorteo del paquete.",
    "El piso sube 40 por sorteo.",
    "El piso suma 40 por sorteo y 30 por alta.",
    "Cada alta suma 30 al piso.",
    "Cada alta sin activar reserva 30 por la activación.",
    "Con 40 por sorteo y 30 por alta, cada persona nueva con su regalo apartaría 150 créditos y el piso sube.",
    "Con 40 por sorteo y 30 por alta, cada persona nueva con su regalo reserva 150 créditos:",
    "Si es el valor de mainnet, el piso sube 40 por sorteo.",
    "Hoy el piso sube: 40 por sorteo del paquete, más 30 si la cuenta es nueva.",
  ];
  // Las frases legítimas que existen hoy, tal como las dicen los documentos.
  const LEGITIMAS = [
    "   - Cada paquete pagado en dólares (la venta por unidad, de 1 a 50 sorteos por pago, prendida desde el 13 de diciembre de 2026): 40 por sorteo del paquete, más 30 si la cuenta es nueva.",
    "**8.700** (300 + 6.600 + 1.500 + 300), más 40 por cada sorteo admitido a mano (con 5, a una cuenta ya activada, 8.900) y 50 por cada ganador con cuenta nueva.",
    "Con 40 por sorteo y 30 por alta, cada persona nueva con su regalo apartaría 150 créditos:",
    "(300 créditos con 30 por alta y nada con la variable en `\"0\"`, como en mainnet), así una tanda de activaciones no se come el lugar de quien ganó.",
  ];

  it("la comprobación atrapa las frases que dicen el piso viejo como vigente, solas y entre frases legítimas", () => {
    for (const m of MENTIRAS) {
      expect(viejasEn(m), `sola: ${m}`).not.toEqual([]);
      expect(viejasEn(`${LEGITIMAS.join("\n")}\n${m}\n${LEGITIMAS.join("\n")}`), `entre legítimas: ${m}`).not.toEqual([]);
    }
  });

  it("la comprobación deja pasar las frases legítimas que existen hoy", () => {
    for (const l of LEGITIMAS) expect(viejasEn(l), l).toEqual([]);
    expect(viejasEn(LEGITIMAS.join("\n"))).toEqual([]);
  });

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
// lo reservado por las compras con QR cargadas: `margen` por debajo de la cuenta de las tarjetas no pausa nada. Ningún documento
// puede prometer ese freno, ni pedir una cuenta con un dato que `estado` no trae (lo que le queda por gastar a una tarjeta
// ya canjeada). La regla práctica es la misma en la hoja de operación y en el README del portero.
describe("el piso en 0: qué frena y la cuenta de cada hora", () => {
  // Las frases enteras, con sus signos, su orden y su cola: la cuenta de cada hora es la parte más cara de equivocar.
  const REGLA = "cada tarjeta del evento cuenta 165, canjeada o no, hasta que el evento termine";
  const CUENTA =
    "**`margen` ≥ 165 × tarjetas del evento, canjeadas o no, + " + costoDelRegalo + " × personas esperadas con el regalo + 45 × personas esperadas que activan sin el regalo + 15 × curiosos que solo miran + 20 × (reintentos + pagos de premios y retiros con cuenta de Google) + 40 × sorteos admitidos a mano (más 30 por cada cuenta admitida que todavía no se activó) + 50 × ganadores con cuenta nueva (más lo que cobre el proveedor por cada línea y 15 por cada ganador que nunca entró a Oficial) + 20 × ganadores que ya tenían cuenta y todavía no tienen la línea del dólar (más lo que cobre el proveedor por abrirla) + lo que sumen las campañas, los paquetes (20 más por cada uno pagado con el saldo de la cuenta de Google) y las compras con QR**";
  const SOLO_300 = "solo pausa los canjes nuevos si los créditos bajan de 300 más lo reservado por las compras con QR cargadas";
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

// Todo lo que gasta créditos de Pollar, con su costo por unidad, leído del código: los canjes y el ingreso (`rutas-altas.ts`),
// el regalo de bienvenida (`BIENVENIDA_SORTEOS`), lo admitido a mano, el alta de quien ganó (la activación y el voto de la
// línea, dos firmas distintas como en `FIRMAS_POR_COMPRA`), las campañas (`ORGANIZADORA_SORTEOS`), los paquetes, el pago con
// el saldo de la cuenta de Google (una firma, como en `ComprasQr.firmas`) y la compra con QR (`compras.ts`,
// `RESERVA_QR_PRIMERA` hasta que la persona paga su primera compra, `pagoLaPrimera`, y `RESERVA_QR_SIGUIENTE` desde ahí).
// Con las dos variables en "0" el piso no reserva nada de eso: la lista es la misma, palabra por palabra, en la hoja de
// operación, en el README del portero y en el comentario del piso de `wrangler.toml`.
describe("lo que gasta créditos de Pollar: la misma lista en los tres lugares", () => {
  const LISTA = [
    "Cada ingreso con Google en Oficial (la billetera se crea al entrar): 15.",
    "Cada cuenta que se activa (con tarjeta, con el regalo, admitida a mano, por una campaña o con el alta de quien ganó): 30.",
    "Cada sorteo que se usa (el sello y el sorteo, dos firmas de 20): 40.",
    'Cada evento del contrato v3 (apagado hoy, `CONTRATO_V3` en `"0"`): 20 por cada paso que se firme, no 40 por el sorteo que gasta. Una noche de tres tandas son 140 y el tope de un evento son 960.',
    "Cada reintento de una firma: 20.",
    "Cada tarjeta del evento, canjeada o no, hasta que el evento termine: 165 (el ingreso, el alta y sus 3 sorteos).",
    `Cada persona que entra sin tarjeta: 15 si solo mira, 45 si activa sin el regalo y ${costoDelRegalo} si recibe el regalo de bienvenida (el ingreso, el alta y los sorteos del regalo, a 40 cada uno: \`BIENVENIDA_SORTEOS\` vale ${sorteosDelRegalo} en la red principal, con 3 serían 165).`,
    "Cada sorteo admitido a mano con `cupones.mjs admitir`: 40, más 30 si la cuenta todavía no se activó.",
    "Cada ganador con cuenta nueva, con el alta de quien ganó o admitido a mano: 50 al activarse y votar la línea (30 de la activación y 20 del voto de la línea), más lo que cobre el proveedor por abrir la línea y 15 del ingreso si nunca entró a Oficial.",
    "Cada ganador que ya tenía cuenta y todavía no tiene la línea del dólar: 20 del voto de la línea, más lo que cobre el proveedor por abrirla.",
    "Cada pago de un premio o retiro firmado con una cuenta de Google: 20.",
    "Cada campaña que le da acceso sola a quien organiza (`ORGANIZADORA_SORTEOS`, hoy 3 sorteos): 120, más 30 si la cuenta es nueva.",
    "Cada paquete pagado en dólares (la venta por unidad, de 1 a 50 sorteos por pago, prendida desde el 13 de diciembre de 2026): 40 por sorteo del paquete, más 30 si la cuenta es nueva.",
    "Cada paquete pagado con el saldo de la cuenta de Google, fuera de una compra con QR (apagado hoy en el sitio, sin `VITE_PAGO_CON_SALDO`): 20 de la firma del pago, más lo del paquete.",
    'Cada compra con QR (apagada hoy, `COMPRAS_QR` en `"0"`): hasta 380 de la carga mientras la persona no pagó su primera compra con QR y hasta 150 desde ahí, más lo del paquete.',
  ];
  const NO_RESERVA =
    'Con `CREDITOS_POR_SORTEO` y `CREDITOS_POR_ALTA` en `"0"` el servicio no reserva nada de esto, salvo la carga de cada compra con QR en curso (380 o 150): el piso queda en 300 y lo ya dado se paga con lo que haya cuando se usa.';
  const FRENOS =
    "El margen del regalo (`RESERVA_REGALO_CREDITOS`, 3.000) frena solo los regalos nuevos y `RESERVA_CARGA_CREDITOS` solo la venta: ninguno de los dos guarda lo ya dado.";

  const wrangler = leer("workers/patrocinio/wrangler.toml");
  /** El comentario pegado encima de `CREDITOS_POR_SORTEO` en mainnet, en una sola línea. */
  const comentarioDelPiso = (() => {
    const lineas = wrangler.slice(wrangler.indexOf("[env.mainnet.vars]")).split("\n");
    const fin = lineas.findIndex((l) => l.startsWith("CREDITOS_POR_SORTEO = "));
    let inicio = fin;
    while (inicio > 0 && (lineas[inicio - 1] ?? "").startsWith("#")) inicio--;
    return lineas
      .slice(inicio, fin)
      .map((l) => l.replace(/^#\s?/, "").trim())
      .join(" ");
  })();
  const antes = hoja.slice(hoja.indexOf("## Antes del evento"), hoja.indexOf("## Durante el evento"));
  const durante = hoja.slice(hoja.indexOf("## Durante el evento, cada hora"), hoja.indexOf("**Si a alguien le sale"));
  /** El punto del README con sus subpuntos, hasta el punto siguiente del mismo nivel. */
  const cuantoCargar = (() => {
    const resto = readme.slice(readme.indexOf("- **Cuánto cargar y qué mirar el día de un evento.**")).split("\n");
    const fin = resto.findIndex((l, i) => i > 0 && !l.startsWith("  "));
    return resto.slice(0, fin).join("\n");
  })();

  for (const [nombre, texto] of [
    ["docs/operacion.md, Antes del evento", antes],
    ["workers/patrocinio/README.md, Cuánto cargar", cuantoCargar],
    ["workers/patrocinio/wrangler.toml, el piso", comentarioDelPiso],
  ] as const) {
    it(`${nombre} trae la lista entera, el costo de cada cosa y que el piso en 0 no reserva nada de eso`, () => {
      expect(texto.length, nombre).toBeGreaterThan(0);
      for (const cosa of LISTA) expect(texto, `${nombre}: ${cosa}`).toContain(cosa);
      expect(texto, nombre).toContain(NO_RESERVA);
      expect(texto, nombre).toContain(FRENOS);
    });
  }

  it("en los dos documentos la lista va de a un punto por cosa, en el orden de la lista", () => {
    for (const [nombre, texto, sangria] of [
      ["hoja", antes, "   - "],
      ["README", cuantoCargar, "  - "],
    ] as const) {
      const puntos = texto
        .split("\n")
        .filter((l) => l.startsWith(sangria))
        .map((l) => l.slice(sangria.length));
      expect(puntos, nombre).toEqual(LISTA);
    }
  });

  // El regalo no cuesta lo que una tarjeta: con los sorteos de `BIENVENIDA_SORTEOS` de mainnet cuesta 15 + 30 + 40 por cada
  // uno. El número de la lista, el de la cuenta de cada hora y el del ejemplo salen de esa variable.
  it("el costo del regalo de la lista, de la cuenta y del ejemplo sale de BIENVENIDA_SORTEOS de mainnet", () => {
    expect(Number.isInteger(sorteosDelRegalo) && sorteosDelRegalo > 0, "BIENVENIDA_SORTEOS de [env.mainnet.vars]").toBe(true);
    const puntos = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
    const reintentos = 300;
    const ejemplo = `**${puntos(300 + 40 * 165 + 100 * costoDelRegalo + reintentos)}** (300 + ${puntos(40 * 165)} + ${puntos(100 * costoDelRegalo)} + ${reintentos})`;
    for (const [nombre, texto] of [
      ["docs/operacion.md, Antes del evento", antes],
      ["workers/patrocinio/README.md, Cuánto cargar", cuantoCargar],
      ["workers/patrocinio/wrangler.toml, el piso", comentarioDelPiso],
    ] as const) {
      const regalo = /(\d+) si recibe el regalo de bienvenida \([^)]*`BIENVENIDA_SORTEOS` vale (\d+) en la red principal/.exec(texto);
      expect(regalo, `${nombre}: la lista dice lo que cuesta el regalo`).not.toBeNull();
      expect(Number(regalo?.[1]), `${nombre}: el costo del regalo es 15 + 30 + 40 × ${sorteosDelRegalo}`).toBe(costoDelRegalo);
      expect(Number(regalo?.[2]), `${nombre}: los sorteos del regalo`).toBe(sorteosDelRegalo);
    }
    for (const [nombre, texto] of [["README", cuantoCargar], ["hoja, durante", durante]] as const) {
      const cuenta = /\+ (\d+) × personas esperadas con el regalo/.exec(texto);
      expect(cuenta, `${nombre}: la cuenta separa a las personas con el regalo`).not.toBeNull();
      expect(Number(cuenta?.[1]), `${nombre}: la cuenta cuenta el regalo a ${costoDelRegalo}`).toBe(costoDelRegalo);
    }
    for (const [nombre, texto] of [["README", cuantoCargar], ["hoja, antes", antes]] as const) {
      expect(texto, `${nombre}: el ejemplo de los cien curiosos con el regalo`).toContain(ejemplo);
      expect(texto, nombre).not.toContain("cada uno cuenta como una tarjeta");
    }
    // Quien renueva el gratis del mes gasta solo sus sorteos. La cuenta de cada hora lo cuenta como a quien recibe el
    // regalo por primera vez, y la línea de Los créditos dice cuánto sobra: sus números salen de la misma variable.
    const renueva = 40 * sorteosDelRegalo;
    expect(hoja, "docs/operacion.md, Los créditos del gratis por mes").toContain(
      `Con \`BIENVENIDA_SORTEOS\` en ${sorteosDelRegalo}, quien renueva gasta como mucho ${renueva} (sus ${sorteosDelRegalo} sorteos a 40). ` +
        `La cuenta de cada hora lo cuenta a ${costoDelRegalo}, como a quien recibe el regalo por primera vez: le sobran ${costoDelRegalo - renueva}, que es el lado seguro.`,
    );
  });

  it("la cuenta de cada hora de la hoja manda a la lista y dice que el piso en 0 no reserva nada de eso", () => {
    expect(durante).toContain("con los costos de la lista de Antes del evento");
    expect(durante).toContain(NO_RESERVA);
  });

  // Lo que se reserva por una compra con QR lleva lo del paquete solo con las variables por encima de 0: donde una copia
  // diga que suma lo que promete el paquete, lo que sigue aclara que con las dos en "0" no se reserva.
  for (const [nombre, texto] of [
    ["docs/operacion.md", hoja],
    ["workers/patrocinio/README.md", readme],
    ["workers/patrocinio/wrangler.toml", wrangler.split("\n").map((l) => l.replace(/^#\s?/, "").trim()).join(" ")],
  ] as const) {
    it(`${nombre} no dice que una compra reserva lo que promete el paquete sin aclarar el 0`, () => {
      const frase = "más lo que promete el paquete";
      for (let i = texto.indexOf(frase); i >= 0; i = texto.indexOf(frase, i + 1)) {
        const resto = texto.slice(i, i + 400);
        expect(resto, `${nombre}: ${texto.slice(i, i + 120)}`).toMatch(/en `?"0"`?, como en mainnet, (la reserva es )?solo (la|lo de la|la de la) carga/);
      }
    });
  }

  it("ninguna de las tres copias deja los costos viejos del ganador, de la compra con QR o del piso en 0", () => {
    const VIEJAS = [
      "unos 40 al activarse",
      "con los 30 de la activación adentro",
      "unos 40 por cada ganador",
      "40 créditos por ganadora",
      "ganadora con cuenta nueva como 40",
      "la primera vez de la persona o 150",
      "380 la primera compra",
      "Con el piso en 0",
      'con el piso en "0"',
      'Con el piso en "0"',
      "`margen` no alcanza para un paquete",
      "Cualquiera que entre a Oficial y toque",
      "deja sin margen a unas 2 tarjetas.",
    ];
    for (const [nombre, texto] of [["hoja", hoja], ["README", readme], ["wrangler.toml", wrangler]] as const) {
      for (const v of VIEJAS) expect(texto, `${nombre}: ${v}`).not.toContain(v);
    }
  });

  it("el regalo se puede cerrar antes de abrir el stand, y la hoja dice con qué ajuste", () => {
    const paso2 = antes.slice(antes.indexOf("2. **Los créditos de Pollar.**"), antes.indexOf("\n3. "));
    expect(paso2).toContain('{"clave":"bienvenida_cerrada","valor":1}');
    expect(paso2).toContain("antes de abrir el stand");
  });

  // La mirada de cada media hora lleva el mismo alta (50) y el mismo ingreso (15) de la ganadora con cuenta nueva que la cuenta de
  // cada hora y que la lista de Antes del evento: las cifras se leen de ahí, no de una cadena fija.
  it("la mirada de cada media hora suma el alta y el ingreso de la ganadora con cuenta nueva, los de la cuenta de cada hora", () => {
    const ingreso = /Cada ingreso con Google en Oficial \([^)]*\): (\d+)\./.exec(antes)?.[1];
    const alta = /Cada ganador con cuenta nueva, [^:]*: (\d+) al activarse/.exec(antes)?.[1];
    const cuenta = /(\d+) × ganadores con cuenta nueva \(más lo que cobre el proveedor por cada línea y (\d+) por cada ganador que nunca entró a Oficial\)/.exec(durante);
    expect(ingreso, "la lista dice lo que cuesta el ingreso").toBeDefined();
    expect(cuenta, "la cuenta de cada hora dice el alta y el ingreso del ganador").not.toBeNull();
    expect(cuenta?.[1], "el alta de la cuenta de cada hora es la de la lista").toBe(alta);
    expect(cuenta?.[2], "el ingreso de la cuenta de cada hora es el de la lista").toBe(ingreso);
    const linea = hoja.split("\n").find((l) => l.startsWith("- `estado` del portero, como en Durante el evento, y el bloque `pagos`.")) ?? "";
    expect(linea.length, "la línea de cada media hora").toBeGreaterThan(0);
    expect(linea).toContain(`cada ganadora con cuenta nueva como ${alta}, más lo que cobre el proveedor por su línea y ${ingreso} por cada una que nunca entró a Oficial`);
  });
});

// Los comentarios del código y de `wrangler.toml` dicen lo que hace cada reserva con las dos variables en "0", sin prometer
// que el piso o el margen del regalo guardan lo ya dado.
describe("los comentarios dicen lo que corre con el piso en 0", () => {
  const compras = leer("workers/patrocinio/src/compras.ts");
  const rutas = leer("workers/patrocinio/src/rutas-altas.ts");
  const cobros = leer("workers/patrocinio/src/cobros.ts");
  const wrangler = leer("workers/patrocinio/wrangler.toml");
  /** El comentario JSDoc que termina justo antes de `firma`, en una sola línea. */
  const comentarioDe = (codigo: string, firma: string) => {
    const hasta = codigo.indexOf(firma);
    expect(hasta, firma).toBeGreaterThan(-1);
    const desde = codigo.lastIndexOf("/**", hasta);
    return codigo
      .slice(desde, hasta)
      .replace(/\s*\n\s*\*\s?/g, " ")
      .replace(/\s+/g, " ");
  };
  const comentarioToml = (variable: string) => {
    const lineas = wrangler.slice(wrangler.indexOf("[env.mainnet.vars]")).split("\n");
    const fin = lineas.findIndex((l) => l.startsWith(`${variable} = `));
    let inicio = fin;
    while (inicio > 0 && (lineas[inicio - 1] ?? "").startsWith("#")) inicio--;
    return lineas
      .slice(inicio, fin)
      .map((l) => l.replace(/^#\s?/, "").trim())
      .join(" ");
  };

  it("reservaDe dice que con las dos variables en 0 una compra reserva solo la carga, 380 o 150", () => {
    const c = comentarioDe(compras, "  reservaDe(p:");
    expect(c).not.toContain("como el piso");
    expect(c).toContain("380 mientras la persona no pagó su primera compra con QR, 150 desde ahí");
    expect(c).not.toContain("la primera vez de la persona");
    expect(c).toContain('Con las dos en "0", como en mainnet, reserva solo lo de la carga: 380 o 150');
  });

  it("las reservas de las compras y de las órdenes dicen qué guardan con el 0", () => {
    expect(comentarioDe(rutas, "  reservasCompras(ahora: number)")).toContain('con las dos variables en "0", solo lo de la carga');
    expect(comentarioDe(rutas, "  private reservaDeVenta(")).toContain('Con `CREDITOS_POR_SORTEO` en "0" las órdenes no reservan nada');
    expect(comentarioDe(cobros, "  sorteosEnOrdenesVivas(")).toContain('Con `CREDITOS_POR_SORTEO` en "0" solo informa');
  });

  it("reservasCompras no dice que toda reserva de compra frena los canjes y las órdenes", () => {
    const c = comentarioDe(rutas, "  reservasCompras(ahora: number)");
    expect(c).not.toContain("para todo lo nuevo");
    expect(c).toContain("cargadas o no");
    expect(c).toContain("Van encima del piso para la carga y para empezar otra compra");
    expect(c).toContain("cuentan solo las de las compras cargadas (`pausa`)");
  });

  it("los plazos de la reserva distinguen la hora sin cargar de los 7 días cargada, y el permiso de terminar vale mientras reserva", () => {
    const reserva = readme.split("\n").find((l) => l.startsWith("  - **La reserva**:")) ?? "";
    expect(reserva).toContain("sin cargar, una hora desde el permiso o su renovación");
    expect(reserva).not.toContain("Cuenta mientras la compra sigue y no pasaron 7 días");
    const aviso = readme.split("\n").find((l) => l.startsWith("  - **El aviso de carga**")) ?? "";
    expect(aviso).toContain("sin cargar, pasada la hora del permiso o de su renovación");
    expect(aviso).not.toContain("cuando la compra ya no reserva, pasados los 7 días");
    const terminar = readme.split("\n").find((l) => l.startsWith("  - **El permiso de terminar**")) ?? "";
    expect(terminar).not.toContain("**El permiso de terminar** no vence");
    expect(terminar).toContain("Pasado eso, la orden pasa por la pausa y el piso como cualquier otra");
    expect(rutas).not.toContain("Mientras reserva (7 días desde el permiso o desde la carga)");
    expect(rutas).not.toContain("reserve (7 días desde el permiso o desde el primer aviso)");
    expect(rutas).not.toContain("el permiso de terminar, que no vence)");
    expect(comentarioDe(compras, "  tuvo(usuario: string)")).toContain("sale solo mientras su compra cargada reserva");
  });

  it("el regalo y activar no dicen que el piso protege a quienes ya tienen sorteos ni que guardan diez altas de premio con el 0", () => {
    const freno = comentarioDe(rutas, "  private frenoDelRegalo(");
    expect(freno).not.toContain("protege a quienes ya tienen sorteos");
    expect(freno).toContain('con las dos variables en "0" el piso no guarda los sorteos ya dados');
    expect(comentarioDe(rutas, "export const ALTAS_PREMIO_GUARDADAS")).toContain('con `CREDITOS_POR_ALTA` en "0" no guarda nada');
    const gratis = rutas.slice(rutas.indexOf("// Activar sin cupón pide su alta"), rutas.indexOf("const reserva = Math.min(this.reservaRegalo()"));
    expect(gratis.length).toBeGreaterThan(0);
    expect(gratis).not.toContain("que ya cuenta los sorteos sin usar");
    expect(gratis).toContain('con `CREDITOS_POR_ALTA` en "0" ese lugar es 0');
    const cabecera = rutas.slice(0, rutas.indexOf("*/"));
    expect(cabecera).toContain('con `CREDITOS_POR_ALTA` en "0" no guarda ninguno');
  });

  it("wrangler.toml no dice que el margen del regalo cuida los sorteos ya dados ni que activar guarda diez altas de premio", () => {
    const margen = comentarioToml("RESERVA_REGALO_CREDITOS");
    expect(margen).not.toContain("así no deja sin firma a quienes ya tienen sorteos");
    expect(margen).toContain("Cuida los créditos que hay, no los sorteos ya dados");
    expect(margen).toContain('con CREDITOS_POR_ALTA en "0" no guarda ninguno');
    const regalo = comentarioToml("BIENVENIDA");
    expect(regalo).not.toContain("Si el piso de créditos no deja pasar el regalo");
    expect(regalo).toContain("la cuenta se activa igual, sin el regalo");
  });

  it("el README no dice que activar choca con el lugar de diez altas de premio cuando ese lugar es 0", () => {
    const fila = readme.split("\n").find((l) => l.startsWith("| 503 | `bienvenida-llena` |")) ?? "";
    expect(fila).not.toContain("el piso y el lugar de diez altas de premio no dejan otra alta");
    expect(fila).toContain('con `CREDITOS_POR_ALTA` en `"0"`, como en mainnet, ese lugar es 0');
  });
});
