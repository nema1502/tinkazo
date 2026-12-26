import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { PAGINAS_QUE_SE_ADELANTAN } from "../scripts/lib/adelantar-lectura.mjs";
import { TEXTOS_COSTOS } from "./costos-textos";
import { T } from "./i18n";

/**
 * La página de costos (costos.html), que entra al sitio solo con la llave de quien organiza prendida (`VITE_LLAVE`), sin enlaces y
 * sin que los buscadores la muestren: que no se publique antes, que no se enlace ni se indexe sin querer, que lea su archivo y no la red, que sus textos cumplan las reglas de lo visible y que esté en
 * los dos idiomas. Al mostrarla, esta prueba se reemplaza por la de las páginas públicas (ver el comentario del HTML).
 */
const RAIZ = fileURLToPath(new URL("..", import.meta.url));
const leer = (ruta: string): string => readFileSync(join(RAIZ, ruta), "utf8").replace(/\r\n/g, "\n");
const html = leer("costos.html");
const D = TEXTOS_COSTOS;
const claves = Object.keys(D.es);
const largo = (s: string): number => [...s].length;

/** Los archivos de una carpeta, en todos sus niveles, como rutas desde la raíz. */
const archivosDe = (carpeta: string): string[] =>
  readdirSync(join(RAIZ, carpeta), { encoding: "utf8", recursive: true })
    .map((r) => join(carpeta, r).replace(/\\/g, "/"))
    .filter((r) => statSync(join(RAIZ, r)).isFile());

describe("costos.html entra al sitio solo con la llave, sin enlaces y sin que los buscadores la muestren", () => {
  it("lleva noindex, nofollow, y su encabezado en vercel.json", () => {
    expect(html).toMatch(/<meta name="robots" content="noindex, nofollow"/);
    const vercel = JSON.parse(leer("vercel.json")) as { headers: Array<{ source: string; headers: Array<{ key: string; value: string }> }> };
    const regla = vercel.headers.find((h) => h.source === "/costos.html");
    expect(regla?.headers).toContainEqual({ key: "X-Robots-Tag", value: "noindex" });
  });

  it("no está en el mapa del sitio", () => {
    expect(leer("public/sitemap.xml")).not.toContain("costos");
  });

  it("ninguna otra página HTML la enlaza, ni el pie ni el menú, y no se adelanta al pasar el mouse", () => {
    const otras = readdirSync(RAIZ).filter((f) => f.endsWith(".html") && f !== "costos.html");
    expect(otras.length).toBeGreaterThan(10);
    const enlazan = otras.filter((f) => /costos(\.html)?["'#?/]/.test(leer(f)) || /navCostos/.test(leer(f)));
    expect(enlazan).toEqual([]);
    expect(PAGINAS_QUE_SE_ADELANTAN).not.toContain("costos");
    expect(PAGINAS_QUE_SE_ADELANTAN).toContain("seguridad");
  });

  it("ningún código del sitio ni página de public/ la enlaza ni nombra su clave del pie", () => {
    // Menos lo suyo (costos*.ts), las pruebas, que la nombran para comprobar justamente esto, y la lista de las páginas que se
    // arman con la cara nueva: corre al armar, no llega al navegador, y que ninguna la enlace lo mira `src/sitio/puertas.test.ts`.
    const codigo = archivosDe("src").filter((r) => r.endsWith(".ts") && !r.endsWith(".test.ts") && !/\/costos[^/]*\.ts$/.test(r) && r !== "src/sitio/en-el-build.ts");
    expect(codigo.length).toBeGreaterThan(100);
    const publicas = archivosDe("public").filter((r) => r.endsWith(".html"));
    expect(publicas.length).toBeGreaterThan(0);
    const nombran = [...codigo, ...publicas].filter((r) => /costos\.html|["'`]\/costos["'`]|navCostos/.test(leer(r)));
    expect(nombran).toEqual([]);
  });

  it("no está entre las entradas de siempre: la suma el armado con la llave prendida, y ahí se mira como las otras", () => {
    // Cuenta un camino que con la llave apagada no existe: sin ella, el sitio no la trae. La carpeta armada la mira
    // `scripts/check-sin-prueba-de-llave.mjs`.
    const config = leer("vite.config.ts");
    expect(config.match(/resolve\(__dirname, "costos\.html"\)/g)).toHaveLength(1);
    const deSiempre = config.slice(config.indexOf('index: resolve(__dirname, "index.html")'));
    expect(deSiempre).toContain('terminos: resolve(__dirname, "terminos.html")');
    expect(deSiempre).not.toContain("costos.html");
    expect(config).toMatch(/if \(prendida\) return \{ build: \{ rollupOptions: \{ input: \{ costos: resolve\(__dirname, "costos\.html"\) \} \} \} \};/);
    expect(leer("scripts/check-paginas.mjs")).toMatch(/SIN_ENLACE = \["costos"\]/);
    const ci = leer(".github/workflows/ci.yml");
    expect(ci).toMatch(/vite preview --outDir dist-con-llave --port 4174/);
    expect(ci).toMatch(/check-paginas\.mjs --base http:\/\/localhost:4174 --sin-enlace/);
    expect(html).toContain('<script type="module" src="/src/costos.ts"></script>');
  });

  it("su cabecera y su pie son los de las otras páginas de lectura, sin su propio enlace", () => {
    const seguridad = leer("seguridad.html");
    const parte = (h: string, desde: string, hasta: string): string => h.slice(h.indexOf(desde), h.indexOf(hasta));
    expect(parte(html, "<header>", "<main>")).toBe(parte(seguridad, "<header>", "<main>"));
    // Precios marca su propio enlace como la página actual: acá no se marca ninguno y el plegado va cerrado.
    const pie = parte(html, "<footer>", "</footer>");
    expect(pie).toContain("pies-mas");
    expect(pie).toBe(parte(leer("precios.html"), "<footer>", "</footer>").replace(' aria-current="page"', ""));
  });

  it("lee el archivo generado y no pide nada a la red ni importa el módulo de prueba de la llave", () => {
    for (const f of ["src/costos.ts", "src/costos-vista.ts"]) {
      const codigo = leer(f);
      expect(codigo, f).not.toMatch(/prueba-llave/);
      expect(codigo, f).not.toMatch(/\bfetch\(|XMLHttpRequest|WebSocket|sendBeacon/);
    }
    for (const archivo of ["costos-mainnet", "linea-de-base-mainnet", "medicion"]) expect(leer("src/costos.ts")).toContain(`"../docs/metricas/${archivo}.json"`);
  });

  it("no tiene imágenes (nada que se pueda romper) ni hashes escritos a mano", () => {
    expect(html).not.toMatch(/<img\b/);
    expect(html).not.toMatch(/\b[0-9a-f]{64}\b/);
  });

  it("el título y la descripción piden su clave, y miden lo que muestra un buscador en los dos idiomas", () => {
    // Con la marca de las campañas, como las demás: sin ella la cabecera y el pie mostrarían la entrada de las empresas aunque estén cerradas.
    expect(html).toMatch(/<html lang="es" data-campanas="%VITE_CAMPANAS%" data-titulo-clave="titCostos" data-desc-clave="descCostos">/);
    expect(html.match(/<title>([^<]*)<\/title>/)?.[1]).toBe(D.es.titCostos);
    expect(html.match(/<meta name="description" content="([^"]*)"/)?.[1]).toBe(D.es.descCostos);
    for (const l of ["es", "en"] as const) {
      expect(largo(D[l].titCostos as string), `título ${l}`).toBeGreaterThanOrEqual(50);
      expect(largo(D[l].titCostos as string), `título ${l}`).toBeLessThanOrEqual(60);
      expect(largo(D[l].descCostos as string), `descripción ${l}`).toBeGreaterThanOrEqual(140);
      expect(largo(D[l].descCostos as string), `descripción ${l}`).toBeLessThanOrEqual(160);
    }
  });
});

describe("los textos de costos viven aparte del diccionario grande", () => {
  it("ninguna clave de costos está en el diccionario que baja toda la herramienta", () => {
    expect(claves.length).toBeGreaterThan(40);
    for (const k of claves) {
      expect(k in T.es, `T.es.${k}`).toBe(false);
      expect(k in T.en, `T.en.${k}`).toBe(false);
    }
    expect(leer("src/i18n.ts")).not.toMatch(/\bcos[A-Z][A-Za-z0-9]*:|titCostos|descCostos/);
  });

  it("el armado las suma solo al armar las páginas: costos.ts no importa el archivo de textos", () => {
    expect(leer("vite.config.ts")).toContain('resolve(raiz, "src/costos-textos.ts")');
    for (const f of ["src/costos.ts", "src/costos-vista.ts"]) expect(leer(f), f).not.toMatch(/costos-textos/);
  });
});

describe("los textos de costos", () => {
  it("hay textos, y cada clave está en español y en inglés con los mismos {nombres}", () => {
    const nombres = (s: unknown): string[] => [...String(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1] as string).sort();
    expect(Object.keys(D.en).sort()).toEqual([...claves].sort());
    for (const k of claves) {
      expect(typeof D.es[k], `es.${k}`).toBe("string");
      expect(typeof D.en[k], `en.${k}`).toBe("string");
      expect(nombres(D.en[k]), k).toEqual(nombres(D.es[k]));
    }
  });

  it("todo texto que pide el HTML o el código existe en los dos idiomas, y todo lo que se define se usa", () => {
    const delHtml = [...html.matchAll(/\bdata-(?:i|i-html|titulo-clave|desc-clave)="([^"]+)"/g)].map((m) => m[1] as string);
    const delCodigo = ["src/costos.ts", "src/costos-vista.ts"].flatMap((f) => [...leer(f).matchAll(/"(cos[A-Z][A-Za-z0-9]*)"/g)].map((m) => m[1] as string));
    const usadas = new Set([...delHtml, ...delCodigo]);
    for (const k of usadas) {
      if (!/^(cos|titCostos|descCostos)/.test(k)) continue;
      expect(typeof D.es[k], `es.${k}`).toBe("string");
      expect(typeof D.en[k], `en.${k}`).toBe("string");
    }
    // Una clave que nadie pide es un texto que no se ve: se saca.
    expect(claves.filter((k) => !usadas.has(k))).toEqual([]);
  });

  it("sin punto y coma, rayas largas, flechas, comillas angulares ni punto medio, y el inglés sin acentos ni eñes", () => {
    for (const k of claves) {
      for (const l of ["es", "en"] as const) {
        const t = D[l][k] as string;
        expect(t, `${l}.${k}`).not.toMatch(/[;—–→←↗↘⇒«»‹›·•]/);
        if (l === "en") expect(t, `en.${k}`).not.toMatch(/[À-ſ]/);
      }
    }
  });

  it("sin jerga a la vista, y sin prometer un costo fijo ni una cantidad de XLM", () => {
    for (const k of claves) {
      for (const l of ["es", "en"] as const) {
        const t = D[l][k] as string;
        expect(t, `${l}.${k}`).not.toMatch(/\b(drand|bytes?|hash(es)?|BLS|firmas?|signatures?|wasm|fee bump)\b/i);
        expect(t, `${l}.${k}`).not.toMatch(/\d[\d.,]*\s*XLM/);
        expect(t, `${l}.${k}`).not.toMatch(/\bgarantiz|\bguarantee/i);
      }
    }
  });

  it("el camino de hoy sigue y se compara: nunca se dice que se deja al proveedor de billeteras", () => {
    const todo = claves.flatMap((k) => [D.es[k] as string, D.en[k] as string]).join("\n");
    expect(todo).not.toMatch(/\b(dejar|dejamos|dejás|abandon\w*|reemplaz\w*|sustitu\w*|sin el proveedor)\b/i);
    expect(todo).not.toMatch(/\b(leave|leaving|drop|dropping|replace\w*|without the (wallet )?provider)\b/i);
    // El proveedor confirma el sello y nada más: el sorteo lo manda el servicio.
    expect(D.es.cosHoyB).toMatch(/proveedor de billeteras confirma el sello y el sorteo lo manda Tinkazo/);
    expect(D.en.cosHoyB).toMatch(/wallet provider confirms the seal and Tinkazo sends the draw/);
  });

  it("cada cifra va con su fecha, se dice que se midió y que los créditos son un máximo", () => {
    expect(D.es.cosLead).toMatch(/medidas/);
    for (const l of ["es", "en"] as const) {
      expect(D[l].cosFecha).toContain("{fecha}");
      // Con el día solo no alcanza para recalcular: hace falta el ledger del corte. Sin él no se promete que dé lo mismo.
      expect(D[l].cosComo1).toMatch(/\{fecha\}.*\{ledger\}/);
      expect(D[l].cosComo1SinFecha).not.toMatch(/lo mismo|same result/);
      expect(D[l].cosComo1SinFecha).not.toContain("{fecha}");
      expect(D[l].cosPeriodo).toMatch(/\{desde\}.*\{hasta\}/);
    }
    // La comparación dice desde cuándo se mide, de cuándo es el precio, que hay un solo sorteo si es uno y en qué hora están las fechas.
    for (const l of ["es", "en"] as const) {
      expect(D[l].cosDesde).toContain("{desde}");
      expect(D[l].cosPrecio).toMatch(/\{precio\}.*\{fecha\}/);
      for (const k of ["cosMenos", "cosMas"]) expect(D[l][k]).toContain("{p}");
    }
    expect(D.es.cosHora).toMatch(/hora de Bolivia/);
    expect(D.en.cosHora).toMatch(/Bolivia time/);
    expect(D.es.cosComo3).toMatch(/no es un precio fijo ni una promesa/);
    expect(D.en.cosComo3).toMatch(/not a fixed price or a promise/);
    expect(D.es.cosMaximo).toMatch(/cobraría el proveedor.*Pueden ser menos/);
    expect(D.en.cosMaximo).toMatch(/would charge.*can be less/i);
  });

  it("no promete de más ni dice de menos: la cuenta de la llave sigue pagando, y cada camino y cada sorteo se nombran como son", () => {
    // La red cobra por mantener la cuenta: crearla se paga una vez, pero no es lo último que se paga.
    expect(D.es.cosCrearB).toMatch(/Crearla se paga una vez\..*la red cobra .*no está en estas cifras/);
    expect(D.en.cosCrearB).toMatch(/Creating it is paid once\..*the network charges .*not in these figures/);
    for (const k of claves) {
      expect(D.es[k], `es.${k}`).not.toMatch(/no se paga más|nunca más|único camino|nada medido/i);
      expect(D.en[k], `en.${k}`).not.toMatch(/never again|only path|nothing has been measured/i);
    }
    // Con cantidad par no hay una del medio.
    expect(D.es.cosMediana).toMatch(/promedio de las dos del medio/);
    expect(D.en.cosMediana).toMatch(/average of the two middle ones/);
    // Un sorteo que terminó, pero lo mandó quien organiza, tampoco entra: los tres motivos se dicen.
    for (const k of ["cosFuera1", "cosFuera", "cosFueraOtras1", "cosFueraOtras"]) {
      expect(D.es[k], `es.${k}`).toMatch(/no termin(ó|aron), no l[oa]s? sorteó el servicio de Tinkazo o no se sabe/);
      expect(D.en[k], `en.${k}`).toMatch(/did not finish, the Tinkazo service did not run (it|them), or it is not known/);
    }
  });

  it("el texto de cada elemento del HTML es el de la clave, en español", () => {
    // El HTML trae el texto de la clave: es lo que se ve antes de que cargue el script y lo que lee un buscador.
    const elementos = [...html.matchAll(/<(\w+)[^>]*\bdata-i="([^"]+)"[^>]*>([^<]*)<\/\1>/g)];
    expect(elementos.length).toBeGreaterThan(10);
    const distintos = elementos.filter(([, , clave, texto]) => D.es[clave as string] !== texto && T.es[clave as string] !== texto).map(([, , clave]) => clave);
    expect(distintos).toEqual([]);
  });

  it("el diccionario de costos existe en el disco y las claves del pie son las que ya usa el sitio", () => {
    expect(existsSync(join(RAIZ, "src/costos-textos.ts"))).toBe(true);
    for (const k of [...html.matchAll(/\bdata-i="(nav[A-Za-z]+|foot[LR]|backHome)"/g)].map((m) => m[1] as string)) expect(typeof T.es[k], k).toBe("string");
  });
});
