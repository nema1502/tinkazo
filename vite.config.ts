/// <reference types="vitest/config" />
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, dirname, relative, resolve } from "node:path";
import { defineConfig, loadEnv, runnerImport, type IndexHtmlTransformContext, type Plugin } from "vite";
import { configDefaults } from "vitest/config";
import { problemasDeAlta } from "./src/stellar/alta-build";
import { VARIABLES_DE_LA_SALA_DEL_COBRO, avisosDelRetiro, problemasDeComprarConDolares, problemasDeLaComision, problemasDePagarConGoogle, problemasDePremios, problemasDelRetiro, problemasDelVoto } from "./src/stellar/premios-build";
import { comisionDelBuild, costoDelRetiroDelToml, cuentasDelPorteroEnElToml, retirosDelToml, variablesDelPorteroEnElToml } from "./src/stellar/comision-config";
import { precioDeEmpresaPrendido, problemasDelPrecioConLosServicios, VARIABLES_DE_LA_SALA_DEL_PRECIO, VARIABLES_DEL_PORTERO_DEL_PRECIO } from "./src/stellar/empresa-config";
import { VARIABLES_DE_LOS_COSTOS, costosDelPortero, problemasDeLosDosCostos } from "./src/stellar/costos-config";
import { cuentaDeCobrosDelPortero } from "./src/stellar/retiro-config";
import { ES_LA_LISTA, sinElSobreDeLaCreacion } from "./src/stellar/lista-en-el-build";
import { ARCHIVO_DE_BANDERAS, banderasDelArmado } from "./scripts/lib/banderas.mjs";
import { textoDeLasReglas } from "./scripts/lib/adelantar-lectura.mjs";
import { fotosConHuella, fotosEnElCodigo } from "./scripts/lib/fotos-con-huella.mjs";
import { siteHeaderProblems } from "./scripts/lib/cabeceras-sitio.mjs";
import { leerVercel, problemasDeLaPagina, variablesQueLaPoliticaNoDeja } from "./scripts/lib/politica-de-guiones.mjs";
import { PruebasParejas } from "./scripts/lib/pruebas-parejas.mjs";
import { sinSangria } from "./scripts/lib/sin-sangria.mjs";
import { trozosEnCirculo } from "./scripts/lib/trozos-en-circulo.mjs";
import { loQueTrae, sinLoQueYaBajo } from "./scripts/lib/lo-que-ya-baja.mjs";
import { conVigia } from "./scripts/lib/vigia-de-carga.mjs";
import {
  aplicarGratisMes,
  conGratisMesEnLaPagina,
  gratisMesEnElBuild,
  problemasDeLasPaginasConCobro,
  problemasDeLasPaginasEnOficial,
  VARIABLES_DEL_PORTERO_DE_LA_VENTA,
  VARIABLES_DEL_PORTERO_DEL_GRATIS_MES,
  problemasDelGratisMes,
  problemasDeLaVentaConElPortero,
  problemasDelGratisMesConElPortero,
  problemasDelNumeroDelGratisMes,
  problemasDelRegaloSinDar,
  sorteosDelGratisMes,
} from "./src/alta-textos-con-cobro";
import { problemasDeLaPortadaConRetiro } from "./src/costo-del-retiro-portada";
import { sinLaComisionEnLaPagina } from "./src/comision-en-textos";
import { CLAVE_DE_LA_CUENTA, conLaCuentaDelPremio } from "./src/cuenta-en-terminos";
import { conElPermisoEnLaPagina, ponerElPermisoEnLosTextos } from "./src/permiso-en-terminos";
import { aplicarCobroAlDiccionario, paginaConCobro, paginasConCobro, textosDeLasPaginasConCobro } from "./src/paginas-con-cobro-build";
import { esModuloDeLaPrueba, esModuloQueTraeElKit, incluirPruebaDeLlave, problemasDePruebaDeLlave, rutaNormal } from "./src/prueba-llave/en-el-build";
import { esDeLaLlaveFueraDeLaCarpeta, esDelModuloDeLaLlave, esModuloDeLaLlave, llaveEnElArmado, problemasDeLaLlave } from "./src/llave/en-el-build";
import { FILA_PRINCIPAL } from "./src/llave/fila-principal";
import { esModuloDeLaHuella, esModuloDelIngreso, huellaEnElArmado, ingresoEnElArmado, problemasDeLaHuella, problemasDelIngreso } from "./src/ingreso/en-el-build";
import { problemasDelVideo, videoEnElArmado } from "./src/video/en-el-build";
import { pedirEnElArmado, pedirQueViajo, problemasDePedir } from "./src/pedir-eventos-en-el-build";
import { packsEnElArmado, packsQueViajaron, problemasDeLosPacks } from "./src/packs/en-el-build";
import { conLosPacks, sumarLosPacksAlDiccionario } from "./src/packs/terminos";
import { BAJAN_CON_LOS_TEXTOS_DE_LA_PAGINA } from "./src/campana/partes-del-celular";
import { caraNuevaEnElArmado, enLugarDe, paginaConLaCara, problemasDeLaCaraNueva } from "./src/campana/cara/en-el-build";
import { TEXTOS_DE_LA_NOCHE, TEXTOS_SIN_LA_NOCHE } from "./src/noche-textos";
import { TEXTOS_EN_MARCHA } from "./src/en-marcha-textos";
import { TEXTOS_DE_OTRO_SORTEO } from "./src/otro-sorteo-textos";
import { AL_ARRANCAR, clavesDeOtrasPaginas, DICCIONARIOS_QUE_SE_SUMAN, lasQueLoBajanSinEstar, leerElSitio, loQueCorreConEl, noContados, pideSacadas, SE_RECORTA, sinEsasClaves } from "./src/textos-de-la-herramienta-en-el-build";
import { conElEntorno, problemasDelSitioNuevo, problemasDeLasTres, sitioNuevoEnElArmado } from "./src/sitio/prendido";
import { comoSeLeen, TEXTOS_SITIO } from "./src/sitio/textos";
import { canalDelBlog, conElEnlaceAlBlog, conLasGuias, direccionDelCanal, estaEnIngles, entradasDelArmado, idiomaDelBlog, leerElBlog, mapaConElBlog, paginaDelBlog } from "./src/blog/en-el-build";

type Dict = Record<string, unknown>;

/**
 * Los textos de cada página, adentro de su HTML.
 *
 * El diccionario de `src/i18n.ts` tiene ~870 claves, casi todas de la
 * herramienta y de los relatores de los juegos, y era el 94 % del código común
 * que bajaba cada página: precios o verificar cargaban 140 KB para pintar unos
 * cuantos títulos. Al construir (y en `pnpm dev`), cada página que no es la
 * herramienta recibe en un `<script type="application/json" id="textos">` solo
 * las cadenas que usa, en español y en inglés, y `src/idioma.ts` las pinta.
 *
 * Qué usa una página sale de dos lugares: los atributos `data-i*` de su HTML (y
 * `data-titulo-clave` y `data-desc-clave`, el título y la descripción), y
 * las cadenas entre comillas de su código (la entrada y lo que importa sin
 * `import()`) que son claves del diccionario. Sobra alguna, no falta ninguna:
 * así entran también las que el código pone a mano, como `t("vCheckList")`.
 * Lo que la página baja aparte con `import()` y pinta con estos mismos textos
 * suma también sus claves, de la lista de `src/campana/partes-del-celular.ts`:
 * las pantallas de después del sorteo del celular bajan en su propio trozo y
 * sus textos siguen llegando con la página.
 *
 * La herramienta (`index.html`) importa `i18n.ts` y sigue con el diccionario,
 * porque los juegos lo usan con `T[getLang()]` y `t()`. Le llega sin los textos
 * que son solo de otras páginas (`textosDeLaHerramienta`).
 *
 * Acá se escriben también los números de precios y términos (`src/numeros-en-las-paginas-build.ts`), en el HTML y en estos
 * textos: lo prendido sale con su número y lo apagado no viaja. Van juntos porque los dos salen del mismo diccionario. Son dos
 * complementos: el que pone los números en el HTML va antes de que Vite lo procese y el de los textos, después.
 */
function textosPorPagina(): Plugin[] {
  const raiz = __dirname;
  const i18n = resolve(raiz, "src/i18n.ts");
  // Los textos de páginas que todavía no se publican viven aparte del diccionario grande, para no sumarle peso a la herramienta.
  // Acá se suman al diccionario con que se arman las páginas: solo viajan al HTML de la página que los usa.
  const textosDeCostos = resolve(raiz, "src/costos-textos.ts");
  let cache: { cuando: number; T: Record<"es" | "en", Dict> } | null = null;
  /**
   * El gratis por mes en este build (`VITE_GRATIS_MES=1`), con su número (`VITE_GRATIS_MES_SORTEOS`), o `null`: los textos de
   * cada página dicen lo mismo que su HTML.
   */
  let gratisMes: number | null = null;
  /** El entorno del build: con la venta abierta a todos, el diccionario de cada página dice la compra. */
  let entorno: Record<string, string> = {};

  const diccionario = async (): Promise<Record<"es" | "en", Dict>> => {
    const cuando = Math.max(statSync(i18n).mtimeMs, statSync(textosDeCostos).mtimeMs, statSync(resolve(raiz, "src/idioma.ts")).mtimeMs);
    if (cache?.cuando !== cuando) {
      const cargar = () => runnerImport<{ T: Record<"es" | "en", Dict> }>(i18n, { configFile: false, logLevel: "silent" });
      const { module } = await (sitioNuevoEnElArmado(entorno) ? conElEntorno(entorno, process.env, cargar) : cargar());
      const extra = await runnerImport<{ TEXTOS_COSTOS: Record<"es" | "en", Dict> }>(textosDeCostos, { configFile: false, logLevel: "silent" });
      for (const l of ["es", "en"] as const) Object.assign(module.T[l], extra.module.TEXTOS_COSTOS[l], TEXTOS_SIN_LA_NOCHE[l], TEXTOS_DE_OTRO_SORTEO[l], TEXTOS_EN_MARCHA[l]);
      if (sitioNuevoEnElArmado(entorno)) for (const l of ["es", "en"] as const) Object.assign(module.T[l], TEXTOS_SITIO[l]);
      if (precioDeEmpresaPrendido(entorno)) {
        const nuevos = await runnerImport<typeof import("./src/sitio/precios-nueva-textos")>(resolve(raiz, "src/sitio/precios-nueva-textos.ts"), { configFile: false, logLevel: "silent" });
        const textos = nuevos.module.textosDePreciosNueva(entorno);
        for (const l of ["es", "en"] as const) Object.assign(module.T[l], textos?.[l]);
      }
      // El diccionario ya lo trae si el entorno llegó a la importación. Si no, se pone acá: aplicarlo dos veces no cambia nada.
      // Primero la compra y después el gratis por mes, en el mismo orden que `i18n.ts`. Sin la venta abierta, nada.
      aplicarCobroAlDiccionario(module.T, entorno);
      sumarLosPacksAlDiccionario(module.T, entorno);
      if (gratisMes !== null) aplicarGratisMes(module.T, gratisMes);
      ponerElPermisoEnLosTextos(entorno, module.T);
      cache = { cuando, T: module.T };
    }
    return cache.T;
  };

  /**
   * Lo que escribe los números se carga como el diccionario y no con un `import` de arriba: usa las mismas funciones que el
   * navegador, que llegan hasta la lista de idiomas y su hoja de estilos, y esta configuración no puede llevar estilos adentro.
   */
  let deLosNumeros: Promise<typeof import("./src/numeros-en-las-paginas-build")> | null = null;
  const conNumeros = () =>
    (deLosNumeros ??= runnerImport<typeof import("./src/numeros-en-las-paginas-build")>(resolve(raiz, "src/numeros-en-las-paginas-build.ts"), {
      configFile: false,
      logLevel: "silent",
    }).then((r) => r.module));

  /** Resuelve un import relativo a un archivo del proyecto, o null si no es código nuestro. */
  const resolver = (desde: string, spec: string): string | null => {
    const base = resolve(dirname(desde), spec);
    for (const f of [base, `${base}.ts`, resolve(base, "index.ts")]) {
      if (existsSync(f) && statSync(f).isFile()) return f;
    }
    return null;
  };

  /** La entrada y todo lo que importa de forma estática (no `import()`, no `import type`). */
  const alcanzables = (entrada: string): string[] => {
    const vistos = new Set<string>();
    const pendientes = [entrada];
    while (pendientes.length) {
      const f = pendientes.pop() as string;
      if (vistos.has(f) || f === i18n || !f.endsWith(".ts")) continue;
      vistos.add(f);
      const codigo = readFileSync(f, "utf8");
      for (const m of codigo.matchAll(AL_ARRANCAR)) {
        const r = resolver(f, m[1] as string);
        if (r) pendientes.push(r);
      }
    }
    return [...vistos];
  };

  textosParaLaCaraNueva = diccionario;

  /** Si una página trae algún bloque con números: si no, no hace falta el diccionario. */
  const llevaNumeros = (html: string): boolean => /\sdata-(?:i-)?con-(?:comision|retiro)\b/.test(html);

  const numeros: Plugin = {
    name: "tinkazo:numeros-en-las-paginas",
    transformIndexHtml: {
      order: "pre",
      handler: async (html) => (llevaNumeros(html) ? (await conNumeros()).paginaConNumeros(entorno, html, (await diccionario()).es).html : html),
    },
  };

  // La portada comparte HTML con la herramienta, pero no necesita sus textos. Cada idioma sale en un módulo aparte.
  const portada: Plugin = {
    name: "tinkazo:idioma-de-portada",
    resolveId: (id) => /^virtual:portada-(es|en)$/.test(id) ? `\0${id}` : null,
    async load(id) {
      const idioma = /^\0virtual:portada-(es|en)$/.exec(id)?.[1];
      if (idioma !== "es" && idioma !== "en") return;
      const T = await diccionario();
      const original = readFileSync(resolve(raiz, "index.html"), "utf8");
      const nueva = sitioNuevoEnElArmado(entorno);
      const html = nueva ? (await caraDelSitio()).paginaNueva("index.html", original, entorno, T.es)! : original;
      const visible = html.slice(0, html.indexOf('<p class="demo-banner')) + html.match(/<footer\b[\s\S]*?<\/footer>/)?.[0];
      const claves = new Set(["navComoUsa", "cuentaEntrar", "cuentaEntrarAria", "cuentaRetomando", "gateRetomando", "ctaHero", "netTest", "netMain", "netMainHint", "netTestHint", "grifoOffTag", "grifoOffHint", "nuevaVersionAviso", "nuevaVersionBoton", "nuevaVersionCerrar"]);
      for (const m of visible.matchAll(/\bdata-(?:i|i-html|i-ph|i-title|i-aria|i-alt|titulo-clave|desc-clave)="([^"]+)"/g)) claves.add(m[1]!);
      const textos = Object.fromEntries([...claves].map((k) => [k, T[idioma][k]]));
      return `export default ${JSON.stringify(comoSeLeen(nueva, textos))}`;
    },
    transformIndexHtml: {
      order: "post",
      async handler(html, ctx) {
        if (resolve(ctx.filename) !== resolve(raiz, "index.html")) return;
        // El menú ya funciona mientras baja el idioma. Dejar su primera opción escrita como las demás.
        const como = (await diccionario()).es.navComoUsa;
        html = html.replace('id="mas-lista">', `$&<a href="/#como-se-usa" data-i="navComoUsa">${como}</a>`);
        // Primero las hojas y el picture (elige una sola fuente); luego el código y sus precargas.
        const modulos = /<script type="module"[^>]*src="[^"]+"><\/script>|<link rel="modulepreload"[^>]*>/g;
        const etiquetas = html.match(modulos) ?? [];
        return html.replace(modulos, "").replace("</body>", () => `${etiquetas.join("\n")}\n</body>`);
      },
    },
  };

  const porPagina: Plugin = {
    name: "tinkazo:textos-por-pagina",
    configResolved(c) {
      const env = loadEnv(c.mode, __dirname, ["VITE_"]);
      gratisMes = gratisMesEnElBuild(env) ? sorteosDelGratisMes(env) : null;
      entorno = env;
    },
    transformIndexHtml: {
      order: "post",
      async handler(_html, ctx) {
        if (resolve(ctx.filename) === resolve(raiz, "index.html")) return;
        // El HTML de origen: en `post` el que llega ya tiene los scripts reescritos.
        const delBlog = idiomaDelBlog(raiz, ctx.filename);
        const deHoy = delBlog ? await paginaArmadaDelBlog(ctx.filename, entorno, await diccionario()) : conLosPacks(entorno, readFileSync(leerDe(ctx.filename), "utf8"));
        // Con el sitio nuevo, las claves y el código salen de la página como quedó escrita. El blog ya vino con la suya.
        const fuente = (!delBlog && sitioNuevoEnElArmado(entorno) ? (await caraDelSitio()).paginaNueva(basename(ctx.filename), deHoy, entorno, (await diccionario()).es) : null) ?? deHoy;
        const entradas = [...fuente.matchAll(/<script[^>]*\bsrc="\/(src\/[^"]+\.ts)"/g)].map((m) => resolve(raiz, m[1] as string));
        if (entradas.length === 0) return;
        // La herramienta importa el diccionario entero: no necesita el suyo.
        const usaElEntero = entradas.some((e) => /^\s*import\s+(?!type\b)[^;]*?from\s*["']\.\/i18n["']/m.test(readFileSync(e, "utf8")));
        if (usaElEntero) return;

        const T = await diccionario();
        const claves = new Set<string>();
        // Con los bloques que este armado publica: las claves de lo apagado no viajan.
        const { paginaConNumeros, textosConSusNumeros } = await conNumeros();
        const pagina = paginaConNumeros(entorno, fuente, T.es);
        const delHtml = [...pagina.html.matchAll(/\bdata-(?:i|i-html|i-ph|i-title|i-aria|i-alt|i-con-comision|label-i|titulo-clave|desc-clave)="([^"]+)"/g)].map((m) => m[1] as string);
        for (const k of delHtml) {
          if (typeof T.es[k] !== "string" || typeof T.en[k] !== "string") {
            this.warn(`${ctx.path}: la clave "${k}" no es una cadena en los dos idiomas de src/i18n.ts`);
            continue;
          }
          claves.add(k);
        }
        // Lo que la página baja aparte y pinta con estos textos aporta sus claves como si lo importara la entrada.
        const aparte = entradas.flatMap((e) =>
          (BAJAN_CON_LOS_TEXTOS_DE_LA_PAGINA[relative(raiz, e).split("\\").join("/")] ?? []).map((f) => resolve(raiz, f)),
        );
        for (const archivo of new Set([...entradas, ...aparte].flatMap(alcanzables))) {
          for (const m of readFileSync(archivo, "utf8").matchAll(/(["'`])([A-Za-z][A-Za-z0-9]*)\1/g)) {
            const k = m[2] as string;
            if (typeof T.es[k] === "string" && typeof T.en[k] === "string") claves.add(k);
          }
        }
        // Los textos de la noche completa a la vista no van en la página: bajan con su código (`src/noche-textos.ts`). Con la noche
        // apagada (`?noche=0`), la página no los usa y no tiene que cargarlos.
        for (const k of Object.keys(TEXTOS_DE_LA_NOCHE.es)) claves.delete(k);
        // Una página nueva ya abrió sus bloques: qué textos llevan números lo dice la de siempre.
        const conNumero = fuente === deHoy ? pagina.claves : new Map([...paginaConNumeros(entorno, deHoy, T.es).claves, ...pagina.claves]);
        if (!conLaCuentaDelPremio(entorno, deHoy).includes(CLAVE_DE_LA_CUENTA)) claves.delete(CLAVE_DE_LA_CUENTA);
        // Una página del blog está en un solo idioma y no lleva los textos del otro: para eso está su par.
        const elegir = (l: "es" | "en"): Dict => (delBlog && delBlog !== l ? {} : comoSeLeen(fuente !== deHoy || (delBlog !== null && sitioNuevoEnElArmado(entorno)), textosConSusNumeros(entorno, l, Object.fromEntries([...claves].sort().map((k) => [k, T[l][k]])), conNumero)));
        // `<` escapado: el JSON va adentro de un <script> y nada puede cerrarlo.
        const json = JSON.stringify({ es: elegir("es"), en: elegir("en") }).replace(/</g, "\\u003c");
        return [{ tag: "script", attrs: { type: "application/json", id: "textos" }, children: json, injectTo: "body" }];
      },
    },
  };
  return [numeros, portada, porPagina];
}

/**
 * La página que no existe vive en `public/`, que se copia tal cual. Con el sitio nuevo se arma como las demás: su entrada es
 * `404.html` en la raíz, que no está en el disco, y se lee de ahí.
 */
const PAGINA_QUE_NO_EXISTE = resolve(__dirname, "404.html");
const leerDe = (archivo: string): string => (resolve(archivo) === PAGINA_QUE_NO_EXISTE ? resolve(__dirname, "public", "404.html") : archivo);

/** El diccionario con que se escriben las páginas nuevas: el mismo de `textosPorPagina`, con lo que haya prendido este armado. */
let textosParaLaCaraNueva: () => Promise<Record<"es" | "en", Dict>> = () => Promise.reject(new Error("El diccionario de las páginas todavía no está listo."));
/** Lo que escribe las páginas nuevas. Se carga una vez y solo si hace falta: así la configuración no arrastra código del navegador. */
let conCaraNueva: Promise<typeof import("./src/sitio/en-el-build")> | undefined;
const caraDelSitio = (): Promise<typeof import("./src/sitio/en-el-build")> =>
  (conCaraNueva ??= runnerImport<typeof import("./src/sitio/en-el-build")>(resolve(__dirname, "src/sitio/en-el-build.ts"), { configFile: false, logLevel: "silent" }).then((r) => r.module));

/** Lo que viste al blog con la cara nueva (`src/blog/cara-nueva.ts`), cargado igual y solo si hace falta. */
let conBlogNuevo: Promise<typeof import("./src/blog/cara-nueva")> | undefined;
const caraDelBlog = (): Promise<typeof import("./src/blog/cara-nueva")> =>
  (conBlogNuevo ??= runnerImport<typeof import("./src/blog/cara-nueva")>(resolve(__dirname, "src/blog/cara-nueva.ts"), { configFile: false, logLevel: "silent" }).then((r) => r.module));
/** Una página del blog, con la cara que lleva este armado. */
const paginaArmadaDelBlog = async (archivo: string, entorno: Record<string, string>, textos: Record<"es" | "en", Dict>): Promise<string> =>
  sitioNuevoEnElArmado(entorno) ? (await caraDelBlog()).paginaNuevaDelBlog(__dirname, archivo, textos) : paginaDelBlog(__dirname, archivo, textos);

/**
 * El sitio con la cara nueva (`src/sitio/en-el-build.ts`), solo con `VITE_SITIO_NUEVO=1`: cada página que ya la tiene sale con su
 * cuerpo nuevo, y las demás piden la hoja de siempre, que deja de venir con `src/pagina.ts`. Sin la variable no cambia nada, y el
 * armado se frena si un módulo de `src/sitio/` se cuela en algún trozo.
 */
function caraNueva(): Plugin[] {
  const SIN_HOJA = "\0tinkazo-sin-la-hoja-de-siempre.css", MUNDOS = resolve(__dirname, "src/sitio/mundos");
  const FOTOS = readdirSync(MUNDOS).filter((f) => f.endsWith(".webp"));
  let entorno: Record<string, string> = {}, prendido = false;
  const loQueTrae = (ruta: string): Buffer => readFileSync(ruta.startsWith("mundos/") ? resolve(MUNDOS, basename(ruta)) : resolve(__dirname, "public", ruta));
  const marca = (ruta: string): string => createHash("sha256").update(loQueTrae(ruta)).digest("hex").slice(0, 8);
  return [{
    name: "tinkazo:la-hoja-del-blog",
    // El blog se escribe en su propio paso (`blog`), después del de abajo. Sus figuras llevan la marca de lo que traen con la cara nueva y sin ella: las dos muestran las mismas.
    transformIndexHtml: { order: "pre", handler: (html, ctx) => (idiomaDelBlog(__dirname, ctx.filename) ? caraDelSitio().then((c) => c.conVersion(html, marca)) : html) },
  }, {
    name: "tinkazo:la-hoja-primero",
    transformIndexHtml: {
      order: "post",
      handler: (html, ctx) => (prendido && !/<body class="sitio /.test(html) && basename(ctx.filename) !== "index.html" ? caraDelSitio().then((c) => c.laHojaPrimero(html)) : html),
    },
  }, {
    name: "tinkazo:cara-nueva",
    enforce: "pre",
    config(_config, { mode, command }) {
      const env = loadEnv(mode, __dirname, ["VITE_", "VERCEL_ENV"]), problemas = [...problemasDelSitioNuevo(env), ...problemasDeLasTres(env)];
      if (problemas.length) throw new Error(problemas.join("\n"));
      if (command === "build" && sitioNuevoEnElArmado(env)) return { build: { rollupOptions: { input: { "no-esta": PAGINA_QUE_NO_EXISTE } } } };
    },
    configResolved(c) {
      entorno = loadEnv(c.mode, __dirname, ["VITE_"]);
      prendido = sitioNuevoEnElArmado(entorno);
    },
    resolveId: {
      order: "pre",
      filter: { id: /^\.\/(?:styles|blog)\.css$|[\\/]404\.html$/ },
      handler: (fuente, desde) => (fuente.endsWith("404.html") ? (resolve(fuente) === PAGINA_QUE_NO_EXISTE ? fuente : null) : prendido && desde && /\/src\/(?:pagina|blog\/blog)\.ts$/.test(rutaNormal(desde)) ? SIN_HOJA : null),
    },
    load: { filter: { id: /tinkazo-sin-la-hoja-de-siempre|[\\/]404\.html$/ }, handler: (id) => (id === SIN_HOJA ? "" : resolve(id) === PAGINA_QUE_NO_EXISTE ? readFileSync(leerDe(id), "utf8") : null) },
    // El portugués de la portada suma sus textos nuevos en el mismo archivo que baja al elegirlo.
    transform: {
      filter: { id: /\/src\/idiomas\/pt\.ts$/ },
      handler: (codigo) => (prendido ? { code: `import { TEXTOS_SITIO_PT } from "../sitio/textos-pt";\n${codigo}\nObject.assign(PT, TEXTOS_SITIO_PT);\n`, map: null } : null),
    },
    transformIndexHtml: {
      order: "pre",
      async handler(html, ctx) {
        const archivo = basename(ctx.filename);
        if (!prendido) return html;
        // La prueba de la llave vive en su carpeta y no usa nada del sitio.
        if (relative(__dirname, ctx.filename) !== archivo) return html;
        const cara = await caraDelSitio();
        if (!cara.tieneCaraNueva(archivo)) return cara.paginaDeSiempre(html, archivo);
        const nueva = cara.paginaNueva(archivo, html, entorno, (await textosParaLaCaraNueva()).es) ?? html;
        return cara.conVersion(nueva, marca);
      },
    },
    // Las fotos de los mundos viven con su código: viajan solo con la variable, y en desarrollo se sirven desde ahí.
    configureServer(servidor) {
      if (prendido) servidor.middlewares.use("/mundos", (pedido, respuesta, sigue) => {
        const foto = FOTOS.find((f) => f === basename((pedido.url ?? "").split("?")[0] ?? ""));
        if (!foto) return void sigue();
        respuesta.setHeader("Content-Type", "image/webp");
        respuesta.end(readFileSync(resolve(MUNDOS, foto)));
      });
    },
    generateBundle(_salida, bundle) {
      if (prendido) {
        for (const foto of FOTOS) this.emitFile({ type: "asset", fileName: `mundos/${foto}`, source: readFileSync(resolve(MUNDOS, foto)) });
        return;
      }
      const sueltos = Object.values(bundle).flatMap((t) => (t.type === "chunk" ? Object.keys(t.modules) : [])).filter((id) => rutaNormal(id).includes("/src/sitio/"));
      if (sueltos.length) this.error(`El sitio nuevo viajó en un armado sin VITE_SITIO_NUEVO: ${sueltos.slice(0, 3).map((m) => rutaNormal(m).split("/src/")[1] ?? m).join(", ")}`);
    },
  }];
}

/**
 * El build no sale con las banderas del cobro por uso a medio poner (`src/stellar/alta-build.ts`): `VITE_ALTA=1` sin
 * la dirección del portero de la red principal dejaría el acceso sin a quién preguntar. Y la publicación de producción
 * (`VERCEL_ENV=production`) no sale sin `VITE_ALTA=1`, porque las páginas dicen que con un cupón el modo Oficial es
 * gratis. Falla antes de armar nada y sin escribir los valores de las variables. Solo al construir: `pnpm dev` y las
 * pruebas no se frenan.
 */
function validarBanderasDeAlta(): Plugin {
  return {
    name: "tinkazo:banderas-de-alta",
    apply: "build",
    config(_config, { mode }) {
      const problemas = problemasDeAlta(loadEnv(mode, __dirname, ["VITE_", "VERCEL_ENV"]));
      if (problemas.length) throw new Error(`Las banderas del cobro por uso están a medio poner:\n- ${problemas.join("\n- ")}`);
    },
  };
}

/**
 * El build no sale con el modo premios (`VITE_RAMPA=premios`) junto con el pago con el saldo o la compra con QR
 * (`src/stellar/premios-build.ts`): esos dos firman con la cuenta que guarda el premio o le traen dinero, y el modo
 * promete que solo ve su saldo y recibe. No toca ninguna bandera: obliga a elegir cuál va. Falla antes de armar nada y
 * sin escribir los valores de las variables. Solo al construir: `pnpm dev` y las pruebas no se frenan.
 *
 * Con la misma lectura del entorno frena también el voto por contenido (`VITE_VOTO_POR_CONTENIDO`, issue 180): un valor
 * que no es 1 ni 0, o el 1 junto con el pago con el saldo, la compra con QR o la carga con bolivianos. Y pagar con Google
 * (`VITE_PAGAR_CON_GOOGLE`): un valor que no es 1 ni 0, o el 1 sin el voto por contenido, sin el modo premios, sin los premios
 * pagados, sin el portero de la red principal o junto con la venta que paga con el saldo o con QR. Y comprar eventos con Mis dólares
 * (`VITE_COMPRA_CON_DOLARES`), con un valor que no es 1 ni 0 o sin lo que su regla necesita.
 */
function validarModoPremios(): Plugin {
  return {
    name: "tinkazo:modo-premios",
    apply: "build",
    config(_config, { mode }) {
      const env = loadEnv(mode, __dirname, ["VITE_"]);
      const problemas = [...problemasDePremios(env), ...problemasDelVoto(env), ...problemasDePagarConGoogle(env), ...problemasDeComprarConDolares(env)];
      const dicen = "Hay banderas del modo premios, del voto por contenido o de pagar con Google que no van juntas";
      if (problemas.length) throw new Error(`${dicen}:\n- ${problemas.join("\n- ")}`);
    },
  };
}

/**
 * Los diccionarios cuyos textos se leen en las páginas aunque el sitio abra en Prueba: el base, el del modo Oficial, los
 * textos sin la comisión de las campañas, que se ponen encima de los dos mientras la comisión no está configurada, y la
 * respuesta de la portada con el costo del retiro, que va encima de todos.
 */
const DICCIONARIOS_DEL_REGALO = ["src/i18n.ts", "src/i18n-modo-oficial.ts", "src/comision-en-textos.ts", "src/costo-del-retiro-portada.ts"];

/**
 * La publicación de producción con la venta de sorteos abierta no sale mientras las páginas, como salen construidas
 * (`compraEnLasPaginas`), digan lo de antes: que es gratis para todos, que los precios se publican pronto o que no se venden
 * paquetes, o con lo de la compra todavía en un `<template data-con-cobro>`, o sin `FECHA_DEL_COBRO`
 * (`src/alta-textos-con-cobro.ts`). Las vistas previas, la CI y los builds locales no se frenan: ahí se prueba la compra.
 *
 * Con la misma lectura frena la publicación de producción que abre en Oficial (`VITE_STELLAR_NETWORK`) mientras las
 * páginas que ve primero quien llega digan que Oficial pide el cupón de tu evento (`problemasDeLasPaginasEnOficial`).
 *
 * Y frena toda publicación de producción cuyas páginas o diccionarios prometan los primeros 3 sorteos oficiales gratis
 * sin `VITE_REGALO=1` (`problemasDelRegaloSinDar`): esas frases se leen aunque el sitio abra en Prueba, y no pueden salir
 * antes de que el portero dé el regalo.
 *
 * Y frena todo build (no solo el de producción) con `VITE_GRATIS_MES=1` sin `VITE_GRATIS_MES_SORTEOS` de 1 a 10, el número
 * que dicen las páginas (`problemasDelNumeroDelGratisMes`). La publicación de producción con `VITE_GRATIS_MES=1` tampoco
 * sale si el portero de la red principal, como está en `workers/patrocinio/wrangler.toml`, no tiene `GRATIS_MES = "1"` y
 * `BIENVENIDA_SORTEOS` igual a `VITE_GRATIS_MES_SORTEOS` (`problemasDelGratisMesConElPortero`).
 *
 * Y la publicación de producción con la venta abierta a todos tampoco sale si el portero de la red principal, como está en el
 * mismo archivo, todavía no vende por unidad: `PRECIOS` tiene que ser el producto por unidad solo y `ALTAS_PAGO` tiene que ser
 * `"1"` (`problemasDeLaVentaConElPortero`). Ese freno lee el archivo del repositorio, no el portero que está desplegado: lo que
 * asegura que el portero ya vende es el orden de despliegue de `docs/operacion.md` (primero el portero y después el sitio).
 *
 * Con la página de precios nueva (`VITE_PRECIO_EMPRESA=1`) la publicación de producción tampoco sale si el portero o la sala, como
 * están en sus archivos, no dicen los mismos números que la página (`problemasDelPrecioConLosServicios`).
 */
function validarPaginasConCobro(): Plugin {
  return {
    name: "tinkazo:paginas-con-cobro",
    apply: "build",
    config(_config, { mode }) {
      const entorno = loadEnv(mode, __dirname, ["VITE_", "VERCEL_ENV"]);
      // Las páginas como salen construidas: con la venta abierta a todos, con la compra (`compraEnLasPaginas`).
      const paginas = paginasConCobro(
        entorno,
        Object.fromEntries(
          readdirSync(__dirname)
            .filter((f) => f.endsWith(".html"))
            .map((f) => [f, readFileSync(resolve(__dirname, f), "utf8")]),
        ),
      );
      const problemas = problemasDeLasPaginasConCobro(entorno, paginas, undefined, textosDeLasPaginasConCobro(entorno) ?? undefined);
      if (problemas.length) throw new Error(`Las páginas todavía dicen lo de antes de la compra de sorteos:\n- ${problemas.join("\n- ")}`);
      const oficial = problemasDeLasPaginasEnOficial(loadEnv(mode, __dirname, ["VITE_", "VERCEL_ENV"]), paginas);
      if (oficial.length) throw new Error(`Las páginas todavía dicen lo de antes de abrir en Oficial:\n- ${oficial.join("\n- ")}`);
      const diccionarios = Object.fromEntries(
        DICCIONARIOS_DEL_REGALO.map((f) => [f, readFileSync(resolve(__dirname, f), "utf8")]),
      );
      const regalo = problemasDelRegaloSinDar(loadEnv(mode, __dirname, ["VITE_", "VERCEL_ENV"]), { ...paginas, ...diccionarios });
      if (regalo.length) throw new Error(`Las páginas prometen el regalo antes de que se dé:\n- ${regalo.join("\n- ")}`);
      const envGratisMes = loadEnv(mode, __dirname, ["VITE_", "VERCEL_ENV"]);
      const toml = wranglerDelPortero();
      const delPortero = toml === null ? null : variablesDelPorteroEnElToml(toml, VARIABLES_DEL_PORTERO_DEL_GRATIS_MES);
      const gratisMes = [
        ...problemasDelNumeroDelGratisMes(envGratisMes),
        ...problemasDelGratisMes(envGratisMes, { ...paginas, ...diccionarios }),
        ...problemasDelGratisMesConElPortero(envGratisMes, delPortero),
      ];
      if (gratisMes.length) throw new Error(`El gratis por mes está a medio poner:\n- ${gratisMes.join("\n- ")}`);
      const delPorteroVenta = toml === null ? null : variablesDelPorteroEnElToml(toml, VARIABLES_DEL_PORTERO_DE_LA_VENTA);
      const venta = problemasDeLaVentaConElPortero(envGratisMes, delPorteroVenta);
      if (venta.length) throw new Error(`La venta por unidad está a medio poner:\n- ${venta.join("\n- ")}`);
      const sala = wranglerDeLaSala();
      const precio = problemasDelPrecioConLosServicios(
        entorno,
        toml === null ? null : variablesDelPorteroEnElToml(toml, VARIABLES_DEL_PORTERO_DEL_PRECIO),
        sala === null ? null : variablesDelPorteroEnElToml(sala, VARIABLES_DE_LA_SALA_DEL_PRECIO, "vars"),
      );
      if (precio.length) throw new Error(`La página de precios y los servicios no dicen lo mismo:\n- ${precio.join("\n- ")}`);
    },
  };
}

/**
 * La compra en el HTML de las páginas (`src/paginas-con-cobro-build.ts`): con la venta abierta a todos (`VITE_ALTA=1`, el
 * portero de la red principal, `VITE_ALTA_PAGO=1` y `VITE_VENTA_ABIERTA=1`), lo de los `<template data-con-cobro>` sale del
 * template y las claves de `textosConCobro()`, la descripción y los datos para buscadores dicen la compra, lo mismo que el
 * diccionario. Va antes del gratis por mes, que cambia después la frase de los sorteos gratis, como en `i18n.ts`. Sin la
 * venta abierta el HTML sale tal cual: el HTML de origen nunca cambia.
 */
function compraEnLasPaginas(): Plugin {
  let entorno: Record<string, string> = {};
  return {
    name: "tinkazo:compra-en-las-paginas",
    configResolved(c) {
      entorno = loadEnv(c.mode, __dirname, ["VITE_"]);
    },
    transformIndexHtml: {
      order: "pre",
      handler: (html) => paginaConCobro(entorno, html),
    },
  };
}

/**
 * El gratis por mes en el HTML de las páginas (`src/alta-textos-con-cobro.ts`): con `VITE_GRATIS_MES=1`, las frases de hoy
 * (los primeros 3 sorteos, que valen 60 días) se cambian al construir por las del gratis por mes, las mismas que pone el
 * diccionario. Así lo que se ve antes de que cargue el JavaScript y lo que leen los buscadores dice lo mismo que la página ya
 * cargada. Sin la compuerta, el HTML sale tal cual. El HTML de origen nunca cambia: apagar la compuerta vuelve a lo de hoy.
 */
function gratisPorMesEnLasPaginas(): Plugin {
  let sorteos: number | null = null;
  return {
    name: "tinkazo:gratis-por-mes",
    configResolved(c) {
      const env = loadEnv(c.mode, __dirname, ["VITE_"]);
      sorteos = gratisMesEnElBuild(env) ? sorteosDelGratisMes(env) : null;
    },
    transformIndexHtml: {
      order: "pre",
      handler: (html) => (sorteos !== null ? conGratisMesEnLaPagina(html, sorteos) : html),
    },
  };
}

/**
 * La `CUENTA_COBROS` de la red principal del portero, leída de `workers/patrocinio/wrangler.toml`, o `null` si el
 * archivo no está o no la trae. Es contra la que el control del costo del retiro compara `VITE_RETIRO_CUENTA`.
 */
function cuentaDeCobrosDelWrangler(): string | null {
  try {
    return cuentaDeCobrosDelPortero(readFileSync(resolve(__dirname, "workers/patrocinio/wrangler.toml"), "utf8"));
  } catch {
    return null;
  }
}

/**
 * El build no sale con el costo del retiro a medio poner (`VITE_RETIRO_COSTO` y `VITE_RETIRO_CUENTA`): una de las dos
 * mal escrita, la cuenta sin el costo, o un costo que se cobra sin las demás piezas que lo sostienen
 * (`src/stellar/premios-build.ts`), o los dos costos sin que el portero los acepte (`src/stellar/costos-config.ts`). La publicación
 * de producción con el costo prendido tampoco sale mientras la portada
 * diga que Tinkazo no cobra nada (`src/costo-del-retiro-portada.ts`). Con el costo puesto y sin la cuenta el build sale,
 * no cobra nada, y lo deja dicho en la bitácora. Falla antes de armar nada y sin escribir los valores de las variables.
 * Solo al construir: `pnpm dev` y las pruebas no se frenan.
 */
function validarCostoDelRetiro(): Plugin {
  let avisos: string[] = [];
  return {
    name: "tinkazo:costo-del-retiro",
    apply: "build",
    config(_config, { mode }) {
      const env = loadEnv(mode, __dirname, ["VITE_", "VERCEL_ENV"]);
      // La portada como sale construida: con la venta abierta, con la respuesta de la compra (`paginaConCobro`), y sin la
      // comisión configurada, sin su anuncio (`sinLaComisionEnLaPagina`). Así este freno solo mira lo del retiro: sin la
      // comisión no puede parar una publicación.
      const conLaCompra = paginaConCobro(env, readFileSync(resolve(__dirname, "index.html"), "utf8"));
      const portada = { "index.html": sinLaComisionEnLaPagina(env, "index.html", conLaCompra).html };
      const toml = wranglerDelPortero();
      const problemas = [
        ...problemasDelRetiro(env, { cuentaDeCobros: cuentaDeCobrosDelWrangler() }),
        ...problemasDeLosDosCostos(env, toml === null ? null : variablesDelPorteroEnElToml(toml, VARIABLES_DE_LOS_COSTOS)),
        ...problemasDeLaPortadaConRetiro(env, portada),
      ];
      if (problemas.length) throw new Error(`El costo del retiro está a medio poner:\n- ${problemas.join("\n- ")}`);
      avisos = avisosDelRetiro(env);
    },
    buildStart() {
      for (const aviso of avisos) this.warn(aviso);
    },
  };
}

/** El texto de `workers/patrocinio/wrangler.toml` (solo se lee), o `null` si el archivo no está. */
function wranglerDelPortero(): string | null {
  try {
    return readFileSync(resolve(__dirname, "workers/patrocinio/wrangler.toml"), "utf8");
  } catch {
    return null;
  }
}

/** El `wrangler.toml` de la sala, o `null` si no se pudo leer. */
function wranglerDeLaSala(): string | null {
  try {
    return readFileSync(resolve(__dirname, "workers/sala/wrangler.toml"), "utf8");
  } catch {
    return null;
  }
}

/**
 * El build no sale con lo que paga una empresa a medio poner (`VITE_EVENTO_EMPRESA_PRECIO`, `VITE_EVENTO_EMPRESA_PERSONAS` y
 * `VITE_COMISION_CUENTA`): las tres van juntas, bien escritas, con el costo del retiro cobrándose y pagar con Google
 * prendido, con la cuenta común (no la de cobros ni otra del portero) y con el mismo costo y los retiros prendidos del lado
 * del portero (`src/stellar/premios-build.ts`). Ningún mensaje escribe el valor de una variable. Con la comisión prendida
 * el build deja además `comision.json` en la carpeta publicada, con los datos públicos que usa el guion de quien activa
 * campañas para comprobar que lo que calcula es lo mismo que muestra el sitio.
 */
function validarComision(): Plugin {
  let publicar: Record<string, string> | null = null;
  return {
    name: "tinkazo:comision",
    apply: "build",
    config(_config, { mode }) {
      const env = loadEnv(mode, __dirname, ["VITE_", "VERCEL_ENV"]);
      const toml = wranglerDelPortero(), sala = wranglerDeLaSala();
      const problemas = problemasDeLaComision(env, {
        cuentasDelPortero: toml === null ? null : cuentasDelPorteroEnElToml(toml),
        costoDelPortero: toml === null ? null : costoDelRetiroDelToml(toml),
        // Mientras dura un cambio, el portero acepta también el de antes: un sitio que todavía no cambió sale igual.
        costoDeAntesDelPortero: toml === null ? null : (costosDelPortero(variablesDelPorteroEnElToml(toml, VARIABLES_DE_LOS_COSTOS)).retiro[1] ?? null),
        retirosDelPortero: toml === null ? null : retirosDelToml(toml),
        sala: sala === null ? null : variablesDelPorteroEnElToml(sala, VARIABLES_DE_LA_SALA_DEL_COBRO, "vars"),
      });
      if (problemas.length) throw new Error(`Lo que paga una empresa está a medio poner:\n- ${problemas.join("\n- ")}`);
      const c = comisionDelBuild(env);
      publicar = c
        ? { precio: String(c.precio), personas: String(c.personas), cuenta: c.cuenta, costo: String(c.costo), ...(c.costoPremio === undefined ? {} : { costoPremio: String(c.costoPremio) }), ...(c.costoAntes === undefined ? {} : { costoAntes: String(c.costoAntes) }) }
        : null;
    },
    generateBundle() {
      if (publicar) this.emitFile({ type: "asset", fileName: "comision.json", source: `${JSON.stringify(publicar)}\n` });
    },
  };
}

/**
 * El HTML de la ruleta y de Precios sin el anuncio de la comisión cuando el build no la tiene configurada
 * (`src/comision-en-textos.ts`): ese build no la cobra, y el HTML es lo que leen los buscadores y la vista previa al
 * compartir. Reescribe las frases con las mismas que dice el diccionario sin la comisión. Con la comisión configurada el
 * HTML sale tal cual. Nunca frena una publicación: si la frase no está, avisa y sigue. Va después de la compra y antes del
 * gratis por mes, como en `i18n.ts`.
 */
function sinLaComisionEnLasPaginas(): Plugin {
  let entorno: Record<string, string> = {};
  return {
    name: "tinkazo:sin-la-comision",
    configResolved(c) {
      entorno = loadEnv(c.mode, __dirname, ["VITE_"]);
    },
    transformIndexHtml: {
      order: "pre",
      handler(html, ctx) {
        const { html: nuevo, avisos } = sinLaComisionEnLaPagina(entorno, basename(ctx.filename), html);
        for (const aviso of avisos) console.warn(`[tinkazo:sin-la-comision] ${aviso}`);
        return nuevo;
      },
    },
  };
}

/**
 * Los Términos sin el párrafo de la cuenta de quien gana mientras su bandera esté apagada (`src/cuenta-en-terminos.ts`), y con lo del
 * permiso para todo el evento cuando la suya está prendida (`src/permiso-en-terminos.ts`).
 */
function cuentaDelPremioEnTerminos(): Plugin {
  let entorno: Record<string, string> = {};
  return {
    name: "tinkazo:cuenta-en-terminos",
    configResolved(c) {
      entorno = loadEnv(c.mode, __dirname, ["VITE_"]);
    },
    transformIndexHtml: { order: "pre", handler: (html) => conElPermisoEnLaPagina(entorno, conLaCuentaDelPremio(entorno, html)) },
  };
}

/**
 * Comprar un pack de eventos (`src/packs/`, #486): una bandera mal puesta frena el armado, los Términos lo cuentan solo con ella, y apagada
 * ningún trozo trae un módulo de esa carpeta.
 */
function packsDeEventos(): Plugin {
  let entorno: Record<string, string> = {};
  return {
    name: "tinkazo:packs-de-eventos",
    config(_config, { mode, command }) {
      const problemas = command === "build" ? problemasDeLosPacks(loadEnv(mode, __dirname, ["VITE_"])) : [];
      if (problemas.length) throw new Error(`Los packs de eventos están mal puestos:\n- ${problemas.join("\n- ")}`);
    },
    configResolved(c) {
      entorno = loadEnv(c.mode, __dirname, ["VITE_"]);
    },
    transformIndexHtml: { order: "pre", handler: (html) => conLosPacks(entorno, html) },
    generateBundle(_salida, bundle) {
      const trozos = Object.values(bundle).flatMap((t) => (t.type === "chunk" ? [{ fileName: t.fileName, modulos: Object.entries(t.modules).map(([id, m]) => ({ id, largo: m.renderedLength })) }] : []));
      const sueltos = packsQueViajaron(trozos, packsEnElArmado(entorno));
      if (sueltos.length) this.error(`Los packs de eventos viajaron en un armado sin VITE_PACKS_QR: ${sueltos.slice(0, 3).join(", ")}`);
    },
  };
}

/**
 * Deja `banderas.json` en la carpeta publicada, en todo armado: cada variable `VITE_` del entorno de ese armado, menos las
 * del sistema de publicación. El código del sitio lee por su nombre solo lo que usa (issue 341), así que ya no queda escrito
 * el entorno entero, y la vigilancia de banderas (`pnpm check:banderas`) lee de este archivo lo que antes sacaba del código.
 * El valor va escrito solo si es una bandera conocida (`1`, `mainnet`, `premios`...). De un monto, una cuenta o una llave va
 * solo `definida`: el archivo es público. Ninguna página lo carga, así que no suma peso al sitio. Qué entra y qué se escribe
 * lo decide `banderasDelArmado`, con sus pruebas.
 */
function publicarBanderas(): Plugin {
  let contenido: Record<string, string> = {};
  return {
    name: "tinkazo:banderas",
    apply: "build",
    config(_config, { mode }) {
      contenido = banderasDelArmado(loadEnv(mode, __dirname, ["VITE_"]));
    },
    generateBundle() {
      this.emitFile({ type: "asset", fileName: ARCHIVO_DE_BANDERAS, source: `${JSON.stringify(contenido, null, 2)}\n` });
    },
  };
}

/**
 * La versión publicada y el nombre de la página, en el HTML (`<meta name="version" content="abc1234 precios">`), y
 * `errores.json`, con la versión y los nombres de los guiones de ese armado (issue 525). Con la etiqueta, un aviso de error
 * dice de qué publicación y de qué página viene sin mirar la dirección. Con el archivo, el servicio que junta los avisos
 * comprueba que lo que dicen existe de verdad (`workers/enlaces/src/libro-errores.ts`).
 *
 * Van afuera del código a propósito: una versión adentro cambiaría el nombre de los guiones en cada publicación, y la
 * cinta de versión nueva saldría siempre. Son los siete primeros del commit, que ya es público.
 */
function versionEnLasPaginas(): Plugin {
  const commit = (process.env.VERCEL_GIT_COMMIT_SHA ?? "").toLowerCase();
  const version = /^[0-9a-f]{40}$/.test(commit) ? commit.slice(0, 7) : "local";
  return {
    name: "tinkazo:version-en-las-paginas",
    // Las entradas del blog van como `otra`: el servicio de los avisos conoce las páginas por su nombre, y las entradas se suman solas.
    transformIndexHtml: (_html, ctx) => [{ tag: "meta", attrs: { name: "version", content: `${version} ${idiomaDelBlog(__dirname, ctx.filename) ? "otra" : basename(ctx.filename, ".html")}` }, injectTo: "head" }],
    generateBundle(_salida, bundle) {
      const guiones = Object.keys(bundle).filter((f) => f.startsWith("assets/") && f.endsWith(".js")).map((f) => f.slice("assets/".length)).sort();
      this.emitFile({ type: "asset", fileName: "errores.json", source: `${JSON.stringify({ v: version, guiones })}\n` });
    },
  };
}

/** El módulo que reemplaza al par opcional del kit (`@creit-tech/stellar-wallets-kit`), que la prueba nunca usa. */
const SIN_WALLETS_KIT = "\0tinkazo-sin-wallets-kit";

/**
 * La página de prueba de la llave (`prueba/llave/index.html`, issue 301) y todo lo que trae (el kit de cuentas de contrato,
 * su SDK y su librería de passkeys) entran al armado solo con `VITE_PRUEBA_LLAVE=1` en una vista previa de Vercel o en la
 * revisión automática de GitHub (`src/prueba-llave/en-el-build.ts`). Con la variable en una publicación de producción, la
 * construcción falla. Sin la variable, y en cualquier armado que no la pida, `generateBundle` falla si algún trozo trae un
 * módulo que es solo de la prueba. Con la prueba incluida, ninguna otra entrada puede alcanzar un módulo de la prueba ni lo
 * que trae el kit (el SDK 16, base64url), ni por imports estáticos ni por `import()`.
 *
 * El kit trae un `import()` de un par opcional que la prueba no instala: acá se resuelve a un módulo que falla al usarse,
 * solo para los imports que hace el kit. No se toca nada global.
 */
function pruebaDeLlave(): Plugin {
  let incluida = false;
  const esDeLaPagina = (id: string | null | undefined): boolean => !!id && rutaNormal(id).endsWith("/prueba/llave/index.html");
  return {
    name: "tinkazo:prueba-de-llave",
    apply: "build",
    enforce: "pre",
    config(_config, { mode }) {
      const env = loadEnv(mode, __dirname, ["VITE_", "VERCEL_ENV", "GITHUB_ACTIONS"]);
      const problemas = problemasDePruebaDeLlave(env);
      if (problemas.length) throw new Error(`La prueba de la llave está mal puesta:\n- ${problemas.join("\n- ")}`);
      incluida = incluirPruebaDeLlave(env);
      if (!incluida) return;
      return { build: { rollupOptions: { input: { "prueba-llave": resolve(__dirname, "prueba/llave/index.html") } } } };
    },
    // Los dos ganchos llevan filtro: el armado los llama solo por el par opcional del kit y no por cada módulo del sitio, y
    // con la prueba apagada no devuelven nada.
    resolveId: {
      order: "pre",
      filter: { id: /^@creit-tech\/stellar-wallets-kit/ },
      handler(source, importer) {
        if (!incluida || !source.startsWith("@creit-tech/stellar-wallets-kit")) return null;
        if (!importer || !/\/smart-account-kit@|\/node_modules\/smart-account-kit\//.test(rutaNormal(importer))) return null;
        return SIN_WALLETS_KIT;
      },
    },
    load: {
      filter: { id: /^\0tinkazo-sin-wallets-kit$/ },
      handler(id) {
        if (!incluida || id !== SIN_WALLETS_KIT) return null;
        return [
          'const falla = () => { throw new Error("stellar-wallets-kit no se usa en la prueba de la llave"); };',
          "export const StellarWalletsKit = { init: falla };",
          "export const sep43Modules = falla;",
        ].join("\n");
      },
    },
    generateBundle(_salida, bundle) {
      const trozos = Object.values(bundle).filter((t) => t.type === "chunk");
      const conMarcas = (t: (typeof trozos)[number]): string[] => (t.type === "chunk" ? Object.keys(t.modules).filter(esModuloDeLaPrueba) : []);
      if (!incluida) {
        const sueltos = trozos.flatMap(conMarcas);
        const archivos = Object.keys(bundle).filter((f) => f.startsWith("prueba/"));
        if (sueltos.length || archivos.length) {
          this.error("La prueba de la llave se coló en un armado que no la pidió: " + [...sueltos.slice(0, 3), ...archivos.slice(0, 3)].join(", "));
        }
        return;
      }
      // Con la prueba incluida: lo que alcanza cualquier entrada que no sea la suya no puede traer nada de la prueba.
      const porNombre = new Map(trozos.map((t) => [t.fileName, t]));
      for (const entrada of trozos) {
        if (entrada.type !== "chunk" || !entrada.isEntry || esDeLaPagina(entrada.facadeModuleId)) continue;
        const vistos = new Set<string>();
        const pendientes = [entrada.fileName];
        while (pendientes.length) {
          const nombre = pendientes.pop() as string;
          if (vistos.has(nombre)) continue;
          vistos.add(nombre);
          const t = porNombre.get(nombre);
          if (!t || t.type !== "chunk") continue;
          const marcados = conMarcas(t);
          if (marcados.length) this.error(`La entrada ${entrada.fileName} alcanza un módulo de la prueba de la llave: ${marcados[0] ?? ""}`);
          const delKit = Object.keys(t.modules).filter(esModuloQueTraeElKit);
          if (delKit.length) {
            this.error(
              `La entrada ${entrada.fileName} alcanza ${delKit[0] ?? ""}, que trae el kit de la prueba de la llave. Si ahora lo trae también ` +
                "otra dependencia del sitio, se saca de MARCAS_DE_LO_QUE_TRAE_EL_KIT en src/prueba-llave/en-el-build.ts.",
            );
          }
          pendientes.push(...t.imports, ...t.dynamicImports);
        }
      }
    },
  };
}

/**
 * El celular de quien sigue el sorteo (`vivo.html`) corre el mismo show que la herramienta (`src/ui/draw.ts`), y desde ahí se llega a
 * la llave y al ingreso, como cuando esa vista vivía en `index.html`. Acá nadie abre una sesión ni firma: solo mira. Lo que se cuida
 * es que no lo baje al abrir, así que de esta entrada se miran los imports estáticos. Con la noche abierta sí bajan unos archivos
 * sueltos que trae el código del sorteo: cuáles, y que nunca sea el módulo, lo fija `src/llave/aislamiento.test.ts`.
 */
const esElCelularQueMira = (id: string | null | undefined): boolean => !!id && rutaNormal(id).toLowerCase() === rutaNormal(resolve(__dirname, "vivo.html")).toLowerCase();

/**
 * El módulo de la llave de quien organiza (`src/llave/`, issue 301) viaja solo con `VITE_LLAVE` (`1` o `prueba`), y solo
 * para la herramienta (`src/llave/en-el-build.ts`):
 *
 * - Una bandera mal puesta frena el armado antes de armar nada (`problemasDeLaLlave`). Con `1`, también el desplegador de la
 *   red principal en hueco (`src/llave/fila-principal.ts`): la llave viajaría apagada.
 * - Apagada, ningún trozo trae un módulo de `src/llave/` fuera de la puerta (`carga.ts` lee el literal de la bandera y el
 *   armado borra su `import()`).
 * - Ninguna entrada que no sea `index.html` alcanza un módulo de `src/llave/`, ni por imports estáticos ni por `import()`:
 *   participar, verificar, crear-campana, c.html, las páginas de lectura y la página de prueba quedan como están. De `vivo.html` se
 *   miran solo los estáticos (`esElCelularQueMira`).
 * - Prendida, lo que `index.html` baja al abrir no trae el módulo: se baja con `import()` desde `carga.ts`.
 * - Prendida, se suma la página de costos (`costos.html`), que cuenta ese camino. Apagada, el sitio no la trae.
 * - Los archivos de la llave que viven en `src/ui/` (el botón, `llave-sello.ts`, y la grabación, `llave-grabar.ts`) cuentan como el
 *   módulo en las tres: viven fuera de la carpeta, pero son de la llave.
 *
 * La revisión de `dist` (`scripts/check-sin-prueba-de-llave.mjs`, con `--con-llave`) mira además los textos.
 */
function llaveDelSitio(): Plugin {
  let prendida = false;
  const herramienta = rutaNormal(resolve(__dirname, "index.html")).toLowerCase();
  const esLaHerramienta = (id: string | null | undefined): boolean => !!id && rutaNormal(id).toLowerCase() === herramienta;
  return {
    name: "tinkazo:llave-del-sitio",
    apply: "build",
    config(_config, { mode }) {
      const env = loadEnv(mode, __dirname, ["VITE_", "VERCEL_ENV"]);
      const problemas = problemasDeLaLlave(env, FILA_PRINCIPAL.desplegador);
      if (problemas.length) throw new Error(`La llave de quien organiza está mal puesta:\n- ${problemas.join("\n- ")}`);
      prendida = llaveEnElArmado(env);
      // La página de costos cuenta cómo se sella con la llave: entra al sitio con ella, sin enlaces, fuera del mapa y con noindex.
      if (prendida) return { build: { rollupOptions: { input: { costos: resolve(__dirname, "costos.html") } } } };
    },
    generateBundle(_salida, bundle) {
      const trozos = Object.values(bundle).filter((t) => t.type === "chunk");
      const porNombre = new Map(trozos.map((t) => [t.fileName, t]));
      const modulos = (t: (typeof trozos)[number], cual: (id: string) => boolean): string[] => (t.type === "chunk" ? Object.keys(t.modules).filter(cual) : []);
      /** Los trozos que alcanza una entrada: por imports estáticos y, si se pide, también por `import()`. */
      const alcanzados = (desde: string, conImport: boolean): Array<(typeof trozos)[number]> => {
        const vistos = new Set<string>();
        const salida: Array<(typeof trozos)[number]> = [];
        const pendientes = [desde];
        while (pendientes.length) {
          const nombre = pendientes.pop() as string;
          if (vistos.has(nombre)) continue;
          vistos.add(nombre);
          const t = porNombre.get(nombre);
          if (!t || t.type !== "chunk") continue;
          salida.push(t);
          pendientes.push(...t.imports, ...(conImport ? t.dynamicImports : []));
        }
        return salida;
      };
      if (!prendida) {
        const sueltos = trozos.flatMap((t) => modulos(t, (id) => esDelModuloDeLaLlave(id) || esDeLaLlaveFueraDeLaCarpeta(id)));
        if (sueltos.length) this.error(`La llave viajó en un armado sin VITE_LLAVE: ${sueltos.slice(0, 3).map((m) => rutaNormal(m).split("/src/")[1] ?? m).join(", ")}`);
      }
      for (const entrada of trozos) {
        if (entrada.type !== "chunk" || !entrada.isEntry || esLaHerramienta(entrada.facadeModuleId)) continue;
        for (const t of alcanzados(entrada.fileName, !esElCelularQueMira(entrada.facadeModuleId))) {
          const deLaLlave = modulos(t, (id) => esModuloDeLaLlave(id) || esDeLaLlaveFueraDeLaCarpeta(id));
          if (deLaLlave.length) this.error(`La entrada ${entrada.fileName} alcanza la llave (${rutaNormal(deLaLlave[0] ?? "").split("/src/")[1] ?? ""}): solo la herramienta puede.`);
        }
      }
      const deLaHerramienta = trozos.find((t) => t.type === "chunk" && t.isEntry && esLaHerramienta(t.facadeModuleId));
      if (deLaHerramienta) {
        for (const t of alcanzados(deLaHerramienta.fileName, false)) {
          const alAbrir = modulos(t, (id) => esDelModuloDeLaLlave(id) || esDeLaLlaveFueraDeLaCarpeta(id));
          if (alAbrir.length) this.error(`La herramienta baja el módulo de la llave al abrirse (${rutaNormal(alAbrir[0] ?? "").split("/src/")[1] ?? ""}): tiene que bajarse con import() desde src/llave/carga.ts.`);
        }
      }
    },
  };
}

/**
 * El ingreso propio de quien organiza (`src/ingreso/`, #557) viaja solo con `VITE_INGRESO_PROPIO` (`piloto` o `1`):
 *
 * - Una bandera mal puesta, o prendida sin la llave o sin el cliente de Google, frena el armado (`problemasDelIngreso`).
 * - Apagada, ningún trozo trae un módulo de `src/ingreso/`: los lugares del sitio que lo usan leen el literal de la bandera y
 *   el armado los borra. El sitio queda igual byte por byte.
 * - Ninguna entrada que no sea `index.html` alcanza un módulo de `src/ingreso/`.
 */
function ingresoDelSitio(): Plugin {
  let prendido = false;
  const herramienta = rutaNormal(resolve(__dirname, "index.html")).toLowerCase();
  const esLaHerramienta = (id: string | null | undefined): boolean => !!id && rutaNormal(id).toLowerCase() === herramienta;
  return {
    name: "tinkazo:ingreso-del-sitio",
    apply: "build",
    config(_config, { mode }) {
      const env = loadEnv(mode, __dirname, ["VITE_", "VERCEL_ENV"]);
      const problemas = problemasDelIngreso(env);
      if (problemas.length) throw new Error(`El ingreso propio está mal puesto:\n- ${problemas.join("\n- ")}`);
      prendido = ingresoEnElArmado(env);
    },
    generateBundle(_salida, bundle) {
      const trozos = Object.values(bundle).filter((t) => t.type === "chunk");
      const porNombre = new Map(trozos.map((t) => [t.fileName, t]));
      // El que quedó sin una sola letra no viajó: el armado lo nombra igual cuando importa a otro que sí va (`src/evento-textos.ts`).
      const delIngreso = (t: (typeof trozos)[number]): string[] =>
        t.type === "chunk" ? Object.entries(t.modules).flatMap(([id, m]) => (esModuloDelIngreso(id) && m.renderedLength > 0 ? [id] : [])) : [];
      if (!prendido) {
        const sueltos = trozos.flatMap(delIngreso);
        if (sueltos.length) this.error(`El ingreso propio viajó en un armado sin VITE_INGRESO_PROPIO: ${sueltos.slice(0, 3).map((m) => rutaNormal(m).split("/src/")[1] ?? m).join(", ")}`);
        return;
      }
      for (const entrada of trozos) {
        if (entrada.type !== "chunk" || !entrada.isEntry || esLaHerramienta(entrada.facadeModuleId)) continue;
        const vistos = new Set<string>();
        const pendientes = [entrada.fileName];
        while (pendientes.length) {
          const nombre = pendientes.pop() as string;
          if (vistos.has(nombre)) continue;
          vistos.add(nombre);
          const t = porNombre.get(nombre);
          if (!t || t.type !== "chunk") continue;
          const suyos = delIngreso(t);
          if (suyos.length) this.error(`La entrada ${entrada.fileName} alcanza el ingreso propio (${rutaNormal(suyos[0] ?? "").split("/src/")[1] ?? ""}): solo la herramienta puede.`);
          pendientes.push(...t.imports, ...(esElCelularQueMira(entrada.facadeModuleId) ? [] : t.dynamicImports));
        }
      }
    },
  };
}

/**
 * Entrar con la huella (`src/entrar-con-la-huella/`, #557) viaja solo con `VITE_HUELLA_ENTRA` (`piloto` o `1`). Una bandera mal puesta frena el
 * armado, y apagada no viaja ni un archivo de esa carpeta: el sitio se comporta como antes, aunque no quede igual byte por byte.
 */
function huellaDelSitio(): Plugin {
  let prendida = false;
  return {
    name: "tinkazo:huella-del-sitio",
    apply: "build",
    config(_config, { mode }) {
      const env = loadEnv(mode, __dirname, "VITE_");
      const problemas = problemasDeLaHuella(env);
      if (problemas.length) throw new Error(`Entrar con la huella está mal puesto:\n- ${problemas.join("\n- ")}`);
      prendida = huellaEnElArmado(env);
    },
    generateBundle(_salida, bundle) {
      if (prendida) return;
      const sueltos = Object.values(bundle).flatMap((t) => (t.type === "chunk" ? Object.entries(t.modules).flatMap(([id, m]) => (esModuloDeLaHuella(id) && m.renderedLength > 0 ? [id] : [])) : []));
      if (sueltos.length) this.error(`Entrar con la huella viajó en un armado sin VITE_HUELLA_ENTRA: ${sueltos.slice(0, 3).map((m) => rutaNormal(m).split("/src/")[1] ?? m).join(", ")}`);
    },
  };
}

/**
 * Las páginas de lectura se adelantan: cuando el mouse se posa 200 ms sobre un
 * enlace a otra (o al tocarlo, en el celular), Chrome la prerenderiza y al
 * hacer clic se muestra al instante. Solo esas once
 * (`scripts/lib/adelantar-lectura.mjs`): son livianas y no tienen efectos. Las
 * tres de sorteo (meetup, clase y verificable) son de lectura como las demás.
 * La herramienta no, que arranca audio, sesiones y miniaturas, y el contador de
 * visitas espera a que la página se muestre (`analytics.ts`). Los navegadores
 * sin speculation rules ignoran el bloque. Va en línea, como el vigía de la carga:
 * la política de `vercel.json` lleva el hash de su texto, y `politicaDeGuiones`
 * frena el armado si no coinciden.
 */
function adelantarLectura(): Plugin {
  return {
    name: "tinkazo:adelantar-lectura",
    transformIndexHtml: () => [{ tag: "script", attrs: { type: "speculationrules" }, children: textoDeLasReglas(), injectTo: "head" }],
  };
}

/**
 * El vigía de la carga (`src/vigia-de-carga.js`): si una hoja de estilos o un módulo no baja, la página lo dice con un
 * aviso y Recargar, y nunca se ve cruda. Va en línea y antes del primer archivo de cada página armada, menos la del celular
 * de quien participa. Solo al construir: en `pnpm dev` los estilos llegan con el JavaScript y no hay hojas que vigilar.
 */
function vigiaDeCarga(): Plugin {
  const alArrancar: string[] = [];
  return {
    name: "tinkazo:vigia-de-carga",
    apply: "build",
    configResolved(c) {
      if (loadEnv(c.mode, __dirname, ["VITE_"]).VITE_MUNDO === "1") alArrancar.push("src/ui/mundo/mundo.ts");
    },
    // Después de los demás: las hojas y los módulos ya están en la página con su nombre final.
    enforce: "post",
    transformIndexHtml: { order: "post", handler: (html, ctx) => conVigia(html, ctx.path, ...loQueBajaAparte(html, ctx.filename, ctx.bundle, alArrancar)) },
  };
}

/**
 * Los archivos de la herramienta (`src/main.ts`, todo lo que trae con ella y sus hojas) que `index.html` no pide, y los que ella pide al
 * arrancar. La portada los baja con `import()`, y en una dirección que va directo a la herramienta el vigía los pide desde el primer
 * momento. Si uno de esos módulos dejara de ser un trozo aparte, el armado se frena: sin esta lista esas direcciones tardarían más y nadie
 * se enteraría. Van también sus hojas (`src/herramienta-estilos.ts`, que
 * son solo estilos y no dejan código), y `alArrancar` es la pantalla del mundo, si el sitio sale con ella.
 */
function loQueBajaAparte(html: string, pagina: string, bundle: IndexHtmlTransformContext["bundle"], alArrancar: readonly string[]): [string[], string[]] {
  // La de la raíz: las listas del blog también se llaman index.html, y no abren la herramienta.
  if (resolve(pagina) !== resolve(__dirname, "index.html") || !bundle) return [[], []];
  const trozos = Object.values(bundle).filter((s) => s.type === "chunk");
  const ya = new Set<string>();
  const loDe = (modulo: string): string[] => {
    const trozo = trozos.find((c) => c.facadeModuleId?.replace(/\\/g, "/").endsWith(`/${modulo}`));
    if (!trozo) throw new Error(`El armado no dejó ${modulo} en su propio trozo, y la portada lo baja aparte.`);
    const van = new Set([trozo.fileName]);
    // Un conjunto se recorre también con lo que se le agrega en el camino.
    for (const f of van) {
      const este = trozos.find((c) => c.fileName === f);
      for (const otro of [...(este?.imports ?? []), ...(este?.viteMetadata?.importedCss ?? [])]) van.add(otro);
    }
    const nuevos = [...van].filter((f) => !ya.has(f) && !html.includes(`/${f}"`));
    for (const f of nuevos) ya.add(f);
    return nuevos.map((f) => basename(f));
  };
  const hojas = Object.keys(bundle).map((f) => basename(f)).filter((f) => /^herramienta-estilos-[\w-]+\.css$/.test(f));
  if (hojas.length !== 1) throw new Error(`Las hojas de la herramienta (src/herramienta-estilos.ts) tienen que salir en un archivo, y salieron en ${hojas.length}.`);
  return [loDe("src/main.ts"), [...hojas, ...alArrancar.flatMap(loDe)]];
}

/**
 * Cada página que sale del armado tiene una sola política de contenido en `vercel.json` (la cabecera
 * `Content-Security-Policy`, ver `scripts/lib/politica-de-guiones.mjs`), y esa política deja correr cada guion en línea
 * de la página: su `script-src` trae el hash del texto. La política no deja correr ningún guion en línea sin su hash,
 * así que uno nuevo, o uno que cambió, se apagaría en producción sin avisar: acá el armado se frena y dice qué hash falta.
 * Mira el HTML tal como queda escrito, después de todo lo que le agregan los demás complementos.
 *
 * Antes de armar mira también si una variable que trae la dirección de un servicio (`VITE_CUENTA_URL`, el portero, los
 * enlaces cortos) apunta a uno que la política no deja usar: la prueba mira el código, no el entorno de cada publicación.
 * La publicación de producción (`VERCEL_ENV=production`) no sale así. Las vistas previas y los armados de esta compu
 * salen con un aviso en el registro del armado: ahí ese servicio queda frenado. El mensaje nombra la variable y nunca su
 * valor.
 */
function politicaDeGuiones(): Plugin {
  let avisos: string[] = [];
  return {
    name: "tinkazo:politica-de-guiones",
    apply: "build",
    enforce: "post",
    config(_config, { mode }) {
      const env = loadEnv(mode, __dirname, ["VITE_", "VERCEL_ENV"]);
      const vercel = leerVercel(resolve(__dirname, "vercel.json"));
      const problemas = siteHeaderProblems(vercel);
      if (problemas.length) throw new Error(`Cabeceras de vercel.json incorrectas:\n- ${problemas.join("\n- ")}`);
      avisos = variablesQueLaPoliticaNoDeja(vercel, env);
      if (avisos.length && env.VERCEL_ENV === "production") {
        throw new Error(`La política de contenido de vercel.json no deja usar lo que pide el entorno:\n- ${avisos.join("\n- ")}`);
      }
    },
    buildStart() {
      for (const aviso of avisos) this.warn(aviso);
    },
    writeBundle(_salida, bundle) {
      const vercel = leerVercel(resolve(__dirname, "vercel.json"));
      const paginas = Object.values(bundle).filter((a) => a.type === "asset" && a.fileName.endsWith(".html"));
      if (paginas.length === 0) this.error("La política de guiones no encontró ninguna página en el armado: no se pudo comprobar nada.");
      const texto = (fuente: string | Uint8Array): string => (typeof fuente === "string" ? fuente : new TextDecoder().decode(fuente));
      const problemas = paginas.flatMap((a) => (a.type === "asset" ? problemasDeLaPagina(vercel, `/${a.fileName}`, texto(a.source)) : []));
      if (problemas.length) this.error(`La política de guiones de vercel.json no deja correr lo que el armado puso en las páginas:\n- ${problemas.join("\n- ")}`);
    },
  };
}

/**
 * Los enlaces cortos de los comprobantes: `tinkazo.app/c/<id>` sirve `c.html`,
 * que abre el comprobante guardado y va a su página (`src/c.ts`). En Vercel lo
 * hace la reescritura de `vercel.json`; esto es lo mismo para `pnpm dev` y
 * `pnpm preview`. La consulta (`?lang=`, `?theme=`) se conserva; el fragmento,
 * con la clave, nunca llega al servidor. Lo mismo para `/v/<id>`, el celular de quien sigue el sorteo (`vivo.html`).
 */
function enlacesCortos(): Plugin {
  const reescribir = (req: { url?: string }, _res: unknown, next: () => void): void => {
    const url = req.url ?? "";
    if (/^\/[cv]\/[^/?#]+\/?(?:\?.*)?$/.test(url)) {
      const q = url.indexOf("?");
      req.url = `/${url.startsWith("/v/") ? "vivo" : "c"}.html${q >= 0 ? url.slice(q) : ""}`;
    }
    next();
  };
  return {
    name: "tinkazo:enlaces-cortos",
    configureServer: (server) => void server.middlewares.use(reescribir),
    configurePreviewServer: (server) => void server.middlewares.use(reescribir),
  };
}

/**
 * Las direcciones con nombre (`tinkazo.app/devfest`, #535), solo con `VITE_NOMBRES=1`: `n.html` entra al armado, y una dirección de una
 * sola parte que no es de ninguna página la abre ella. En Vercel lo hace la última reescritura de `vercel.json`, después de buscar el
 * archivo: sin la variable, `n.html` no está y sale el 404 de siempre. Vale también con la barra del final, o con el punto que le queda
 * pegado cuando cierra una frase de un mensaje. Acá es lo mismo para `pnpm dev` y `pnpm preview`.
 */
function direccionesConNombre(): Plugin {
  let prendidas = false;
  const reescribir = (req: { url?: string }, _res: unknown, next: () => void): void => {
    const [ruta = "", ...consulta] = (req.url ?? "").split("?");
    const nombre = /^\/([^/.@]+)[/.]?$/.exec(ruta)?.[1];
    if (prendidas && nombre && nombre !== "blog" && nombre !== "en" && !existsSync(resolve(__dirname, `${nombre}.html`))) req.url = ["/n.html", ...consulta].join("?");
    next();
  };
  return {
    name: "tinkazo:direcciones-con-nombre",
    config(_config, { mode }) {
      prendidas = loadEnv(mode, __dirname, ["VITE_"])["VITE_NOMBRES"] === "1";
      if (prendidas) return { build: { rollupOptions: { input: { n: resolve(__dirname, "n.html") } } } };
    },
    configureServer: (server) => void server.middlewares.use(reescribir),
    configurePreviewServer: (server) => void server.middlewares.use(reescribir),
  };
}

/**
 * El blog (`src/blog/en-el-build.ts`): cada archivo de `blog/` son dos páginas, una por idioma, sin nombrarlas en ningún lado. Le
 * pone a cada una lo que es igual en todas, suma el enlace al blog en Más y en el pie de las páginas de lectura y sus guías en las que
 * cada una nombra, cada dirección al mapa del sitio, y arma el canal de cada idioma. `/blog/<entrada>` y `/en/blog/<entrada>` los sirve la reescritura de `vercel.json`, y acá es lo mismo para
 * `pnpm dev` y `pnpm preview`. Lo demás de `/en` no existe todavía: contesta 404 y no la herramienta.
 */
function blog(): Plugin {
  let textos: Promise<Record<"es" | "en", Dict>> | undefined;
  /** Los textos del sitio, para la cabecera y el pie en inglés. */
  const leerTextos = () => (textos ??= runnerImport<{ T: Record<"es" | "en", Dict> }>(resolve(__dirname, "src/i18n.ts"), { configFile: false, logLevel: "silent" }).then(({ module }) => module.T));
  let entorno: Record<string, string> = {};
  type Pedido = { url?: string };
  type Respuesta = { statusCode: number; setHeader: (n: string, v: string) => unknown; end: (t: string) => unknown };
  const noEsta = (res: Respuesta): void => {
    res.statusCode = 404;
    res.setHeader("content-type", "text/html; charset=utf-8");
    res.end(readFileSync(resolve(__dirname, "public", "404.html"), "utf8"));
  };
  const reescribir = (req: Pedido, res: Respuesta, next: () => void): void => {
    const [ruta = "", ...consulta] = (req.url ?? "").split("?");
    const m = /^(\/en)?\/blog(?:\/([a-z0-9-]+))?\/?$/.exec(ruta);
    if (m) req.url = [`${m[1] ?? ""}/blog/${m[2] ?? "index"}.html`, ...consulta].join("?");
    const enIngles = /^\/en(?:\/|$)/.test(ruta);
    if (enIngles && !estaEnIngles(__dirname, (req.url ?? "").split("?")[0] ?? "")) noEsta(res);
    else next();
  };
  return {
    name: "tinkazo:blog",
    config: () => ({ build: { rollupOptions: { input: entradasDelArmado(__dirname) } } }),
    configResolved: (c) => void (entorno = loadEnv(c.mode, __dirname, ["VITE_"])),
    // Las páginas en inglés no están en el disco: salen del mismo archivo que la española.
    resolveId: { order: "pre", handler: (id) => (idiomaDelBlog(__dirname, id) === "en" ? id : null) },
    load: (id) => (idiomaDelBlog(__dirname, id) === "en" ? "<!doctype html>" : null),
    configureServer(server) {
      server.middlewares.use(reescribir);
      server.middlewares.use((req, res, next) => {
        const ruta = (req.url ?? "").split("?")[0] ?? "";
        if (!ruta.endsWith(".html") || idiomaDelBlog(__dirname, resolve(__dirname, `.${ruta}`)) !== "en") return next();
        server.transformIndexHtml(ruta, "<!doctype html>", req.originalUrl).then((html) => {
          res.setHeader("content-type", "text/html; charset=utf-8");
          res.end(html);
        }, next);
      });
    },
    configurePreviewServer: (server) => void server.middlewares.use(reescribir),
    transformIndexHtml: {
      order: "pre",
      async handler(html, ctx) {
        const suya = idiomaDelBlog(__dirname, ctx.filename);
        // Lo que se abre desde un enlace (el comprobante, el evento, el registro de un equipo, el Amigo secreto) no lo lleva, tampoco con la cara nueva, donde su pie es el completo.
        if (/<body class="sitio s-(?:comprobar|evento|equipos|confirmar|escucha)\b/.test(html)) return html;
        // Con la cara nueva la página del blog llega entera, con su enlace puesto.
        if (suya && sitioNuevoEnElArmado(entorno)) return paginaArmadaDelBlog(ctx.filename, entorno, await textosParaLaCaraNueva());
        if (suya) return conElEnlaceAlBlog(paginaDelBlog(__dirname, ctx.filename, await leerTextos()), suya);
        return conLasGuias(conElEnlaceAlBlog(html), basename(ctx.filename, ".html"), leerElBlog(__dirname));
      },
    },
    generateBundle() {
      const mapa = readFileSync(resolve(__dirname, "public/sitemap.xml"), "utf8");
      const entradas = leerElBlog(__dirname);
      this.emitFile({ type: "asset", fileName: "sitemap.xml", source: mapaConElBlog(mapa, entradas) });
      for (const i of ["es", "en"] as const) this.emitFile({ type: "asset", fileName: direccionDelCanal(i).slice(1), source: canalDelBlog(entradas, i) });
    },
  };
}

/**
 * El aviso de trozos de más de 500 kB, con una sola excepción con nombre: el SDK
 * de Stellar.
 *
 * El SDK pesa unos 690 kB minificado (138 kB con gzip) y 431 kB de eso son las
 * definiciones XDR que genera Stellar. No se achica importándolo de otra forma:
 * `contract.Client` y `rpc.Server` usan casi todas por dentro, y con cualquier
 * manera de importarlo sale del mismo tamaño (medido el 21 de octubre de 2026).
 * Tampoco se puede partir en trozos de menos de 500 kB: las definiciones con lo
 * que usan suman 516 kB, y un corte más fino deja dos trozos que se importan el
 * uno al otro, y entonces que el SDK arranque depende del orden en que el
 * navegador los evalúe, que nadie controla. Y no hace falta: se baja recién
 * cuando se usa (con la página quieta después de entrar con una cuenta, al
 * sellar, al sortear o al verificar un sorteo anclado). La portada, los juegos y
 * la verificación de un comprobante sin anclar no lo piden.
 *
 * Por eso el aviso de Vite queda para lo enorme (`chunkSizeWarningLimit`, 1 MB)
 * y este avisa desde 500 kB por cualquier otro trozo, por el del SDK si se
 * mezcla con código nuestro y también si alguna página lo baja al abrirse (un
 * import estático en la portada): la excepción vale mientras se pida cuando se
 * usa, que es lo que la justifica.
 */
function avisoDeTrozosGrandes(limiteKb = 500): Plugin {
  // El SDK y lo que usa solo él (con pnpm, el último node_modules de la ruta).
  const delSdk = /[\\/]node_modules[\\/](?:@stellar[\\/](?:stellar-sdk|js-xdr)|bignumber\.js|feaxios|@noble[\\/]ed25519|@exodus[\\/]bytes|uint8array-extras)[\\/]/;
  return {
    name: "tinkazo:aviso-de-trozos-grandes",
    apply: "build",
    // Después de Vite, que todavía les agrega a los trozos la lista de lo que precargan.
    enforce: "post",
    generateBundle(_salida, bundle) {
      // Lo que baja una página al abrirse: su entrada y lo que importa sin import().
      const alAbrir = new Set<string>();
      const pendientes: string[] = [];
      for (const t of Object.values(bundle)) if (t.type === "chunk" && t.isEntry) pendientes.push(t.fileName);
      while (pendientes.length) {
        const f = pendientes.pop() as string;
        const t = bundle[f];
        if (alAbrir.has(f) || t?.type !== "chunk") continue;
        alAbrir.add(f);
        pendientes.push(...t.imports);
      }
      for (const trozo of Object.values(bundle)) {
        if (trozo.type !== "chunk") continue;
        const kb = Buffer.byteLength(trozo.code) / 1000;
        if (kb <= limiteKb) continue;
        const ids = Object.keys(trozo.modules);
        const soloSdk = ids.length > 0 && ids.every((id) => delSdk.test(id));
        // three.js (el 3D de src/games/tres/) pesa unos 505 kB y se baja solo con el 3D prendido: mientras ninguna página lo pida al abrirse, no se avisa.
        const soloTres = ids.length > 0 && ids.every((id) => /[\\/]node_modules[\\/]three[\\/]/.test(id));
        if ((soloSdk || soloTres) && !alAbrir.has(trozo.fileName)) continue;
        this.warn(
          soloSdk || soloTres
            ? soloTres
              ? `${trozo.fileName} es three.js (${kb.toFixed(0)} kB) y una página lo baja al abrirse: tiene que pedirse con import() recién cuando se use el 3D.`
              : `${trozo.fileName} es el SDK de Stellar (${kb.toFixed(0)} kB) y una página lo baja al abrirse: tiene que pedirse con import() recién cuando se use.`
            : `${trozo.fileName} pesa ${kb.toFixed(0)} kB minificado, más de ${limiteKb} kB: si no hace falta al abrir la página, que se baje con import() cuando se use.`,
        );
      }
    },
  };
}

/**
 * La cara nueva de las páginas de quien participa (`src/campana/cara/en-el-build.ts`), solo con `VITE_ANOTARSE_NUEVO=1`: unos pocos
 * imports de `participar.html` y `lista.html` salen de su carpeta. Sin la variable no cambia nada, y con otro valor el armado frena.
 */
function caraDeQuienParticipa(): Plugin {
  let prendida = false;
  return {
    name: "tinkazo:cara-de-quien-participa",
    enforce: "pre",
    config(_c, { mode }) {
      const env = loadEnv(mode, __dirname, ["VITE_"]);
      const problemas = problemasDeLaCaraNueva(env);
      if (problemas.length) throw new Error(problemas.join("\n"));
      prendida = caraNuevaEnElArmado(env);
    },
    resolveId: (pedido, quien) => (prendida ? enLugarDe(quien, pedido, __dirname) : null),
    transformIndexHtml: { order: "pre", handler: (html, ctx) => (prendida ? paginaConLaCara(html, ctx.filename) : html) },
  };
}

// El sitio, que es la herramienta y nada más; la verificación pública, que se
// abre desde el QR o el enlace del comprobante y no necesita cuenta; y las
// páginas de lectura (precios, juegos, historia, seguridad, términos), que
// salieron de la principal para no meterle nada de eso a quien solo quiere
// sortear.
/** El video del sorteo (#31), prendido salvo con `VITE_VIDEO_DESCARGA=0`. Las reglas están en `src/video/en-el-build.ts`. */
function videoDelSorteo(): Plugin {
  let prendido = false;
  return {
    name: "tinkazo:video-del-sorteo",
    apply: "build",
    config(_config, { mode }) {
      prendido = videoEnElArmado(loadEnv(mode, __dirname, ["VITE_"]));
      // El cuarto donde el juego se vuelve a jugar baja cada juego cuando lo necesita: para eso tiene que ser un módulo.
      if (prendido) return { worker: { format: "es" } };
    },
    generateBundle(_salida, bundle) {
      const trozos = Object.values(bundle).flatMap((t) => (t.type === "chunk" ? [{ fileName: t.fileName, isEntry: t.isEntry, modulos: Object.keys(t.modules), imports: t.imports }] : []));
      const problemas = problemasDelVideo(trozos, prendido);
      if (problemas.length) this.error(`El video del sorteo está mal armado:\n- ${problemas.join("\n- ")}`);
    },
  };
}

/** Quiero más eventos (#775), apagado por defecto. Las reglas están en `src/pedir-eventos-en-el-build.ts`. */
function pedirMasEventos(): Plugin {
  let prendido = false;
  return {
    name: "tinkazo:pedir-eventos",
    apply: "build",
    config(_config, { mode }) {
      const env = loadEnv(mode, __dirname, ["VITE_"]);
      const problemas = problemasDePedir(env);
      if (problemas.length) throw new Error(`Quiero más eventos está mal puesto:\n- ${problemas.join("\n- ")}`);
      prendido = pedirEnElArmado(env);
    },
    generateBundle(_salida, bundle) {
      const trozos = Object.values(bundle).flatMap((t) => (t.type === "chunk" ? [{ fileName: t.fileName, modulos: Object.entries(t.modules).map(([id, m]) => ({ id, largo: m.renderedLength })) }] : []));
      const conCodigo = pedirQueViajo(trozos, prendido);
      if (conCodigo.length) this.error(`Quiero más eventos viajó en un armado sin VITE_PEDIR_EVENTOS ni VITE_WHATSAPP_EVENTOS: ${conCodigo.slice(0, 3).join(", ")}`);
    },
  };
}

/** La lista de contratos sin lo que ninguna página usa. El porqué está en `src/stellar/lista-en-el-build.ts`. */
function listaDeContratos(): Plugin {
  return {
    name: "tinkazo:lista-de-contratos",
    apply: "build",
    enforce: "pre",
    transform: { filter: { id: ES_LA_LISTA }, handler: (texto) => ({ code: sinElSobreDeLaCreacion(texto), map: null }) },
  };
}

/** El diccionario que baja la herramienta, sin los textos que son solo de otras páginas (`src/textos-de-la-herramienta-en-el-build.ts`). */
function textosDeLaHerramienta(): Plugin {
  let sitio: ReturnType<typeof leerElSitio> | undefined;
  let sacadas: Set<string> | undefined;
  const elSitio = () => (sitio ??= leerElSitio(__dirname));
  const lasQueSeSacan = () => (sacadas ??= clavesDeOtrasPaginas(elSitio().paginas, elSitio().codigo));
  const ruta = (id: string): string => rutaNormal(relative(__dirname, id));
  return {
    name: "tinkazo:textos-de-la-herramienta",
    apply: "build",
    enforce: "pre",
    transform: {
      filter: { id: SE_RECORTA },
      handler: (codigo, id) => ({ code: sinEsasClaves(codigo, lasQueSeSacan(), DICCIONARIOS_QUE_SE_SUMAN[ruta(id)], ruta(id)), map: null }),
    },
    transformIndexHtml: {
      order: "post",
      handler: (html, ctx) => {
        const faltan = resolve(ctx.filename) === resolve(__dirname, "index.html") ? pideSacadas(html, lasQueSeSacan()) : [];
        if (faltan.length) throw new Error(`index.html pide ${faltan.join(", ")}, que el diccionario de la herramienta ya no trae: sumá lo que lo escribe a ESCRIBE_LA_PORTADA, en src/textos-de-la-herramienta-en-el-build.ts.`);
      },
    },
    generateBundle(_salida, bundle) {
      const faltan = lasQueLoBajanSinEstar(bundle, ruta);
      if (faltan.length) this.error(`${faltan.join(", ")} ahora baja el diccionario de la herramienta, que va sin los textos que son solo de otras páginas. Sumala a CON_EL_DICCIONARIO, en src/textos-de-la-herramienta-en-el-build.ts.`);
      const { paginas, codigo } = elSitio();
      const pide = (f: string): { importa: string[]; baja: string[] } => {
        const m = this.getModuleInfo(rutaNormal(resolve(__dirname, f)));
        return { importa: (m?.importedIds ?? []).map(ruta), baja: (m?.dynamicallyImportedIds ?? []).map(ruta) };
      };
      const sinContar = noContados(paginas, loQueCorreConEl(paginas, codigo), pide);
      if (sinContar.length) this.error(`${sinContar.join(", ")} corre con el diccionario de la herramienta y no se miró qué textos nombra: src/textos-de-la-herramienta-en-el-build.ts no encontró el import que lo trae.`);
    },
  };
}

/**
 * Los trozos con nombre propio.
 *
 *  - three.js: todos los juegos en 3D (src/games/tres/) comparten el mismo y se baja una sola vez.
 *  - El dibujo de la gente y el de los premios: siempre bajan juntas todas sus piezas, y sueltas son cinco archivos que se comprimen
 *    peor. Los lleva la página del celular, que tiene su tope (scripts/lib/peso-participar.mjs).
 *  - Lo que limpia un nombre: lo usan todas las páginas al abrir, y sin nombre propio se iba adentro del de la gente.
 *  - Lo que se cobra al retirar y al mandar un premio, con la comprobación de una dirección: bajan juntas, y sueltas sumaban archivos
 *    chicos a la portada y a la entrada del celular.
 *  - Las banderas de campañas viajan con los formatos para no sumar pedidos a la entrada del celular de quien se anota.
 */
function trozoConNombre(id: string): string | undefined {
  const ruta = id.replace(/\\/g, "/");
  if (ruta.includes("/node_modules/three/")) return "three";
  if (ruta.endsWith("/src/invisibles.ts")) return "invisibles";
  if (/\/src\/campana\/(?:bandera|persona-bandera|formato)\.ts$/.test(ruta)) return "formato";
  if (/\/src\/stellar\/(?:retiro-config|costos-config|direccion-g|venta-piloto)\.ts$/.test(ruta)) return "retiro";
  if (/\/src\/personajes\/(?:celdas|dibujos|figuras|genero|lienzo|memoria|motor|paleta|partes|piezas|poses|semilla|tonos)\.ts$/.test(ruta)) return "personas";
  return /\/src\/premios-vivos\/(?:catalogo|cual|dibujos|grilla|svg)\.ts$/.test(ruta) ? "premios" : undefined;
}

/** Las páginas salen sin la sangría de su HTML, que no se ve y pesa (`scripts/lib/sin-sangria.mjs`). Después de los que escriben la página y antes de la política. */
function paginasSinSangria(): Plugin {
  return { name: "tinkazo:sin-sangria", apply: "build", enforce: "post", transformIndexHtml: { order: "post", handler: (html) => sinSangria(html) } };
}

/** Si dos trozos se importan en círculo, uno arranca con cosas sin definir y nadie avisa (`scripts/lib/trozos-en-circulo.mjs`): el armado se frena. */
function sinTrozosEnCirculo(): Plugin {
  return {
    name: "tinkazo:sin-trozos-en-circulo",
    apply: "build",
    generateBundle(_opciones, bundle) {
      const grupos = trozosEnCirculo(Object.fromEntries(Object.values(bundle).flatMap((t) => (t.type === "chunk" ? [[t.fileName, t.imports]] : []))));
      if (grupos.length) this.error(`Estos trozos se importan en círculo: ${grupos.map((g) => g.join(", ")).join(" | ")}. Casi siempre es un import() de más hacia algo que la herramienta ya trae.`);
    },
  };
}

/** Lo que la entrada de la página del celular ya bajó cuando corre: se anota antes de que el armado escriba qué baja con cada `import()`. */
const YA_BAJO = new Map<string, Set<string>>();
function loQueYaBajoElCelular(): Plugin {
  return {
    name: "tinkazo:lo-que-ya-bajo-el-celular",
    apply: "build",
    generateBundle: {
      order: "pre",
      handler(_opciones, bundle) {
        const trozos = Object.values(bundle).flatMap((t) => (t.type === "chunk" ? [t] : []));
        const imports = Object.fromEntries(trozos.map((t) => [t.fileName, t.imports]));
        for (const t of trozos) if (t.isEntry && t.name === "participar") YA_BAJO.set(t.fileName, loQueTrae(imports, t.fileName));
      },
    },
  };
}

export default defineConfig({
  plugins: [
    pruebaDeLlave(),
    llaveDelSitio(),
    listaDeContratos(),
    textosDeLaHerramienta(),
    ingresoDelSitio(),
    huellaDelSitio(),
    videoDelSorteo(),
    pedirMasEventos(),
    caraDeQuienParticipa(),
    validarBanderasDeAlta(),
    validarModoPremios(),
    validarCostoDelRetiro(),
    validarComision(),
    publicarBanderas(),
    validarPaginasConCobro(),
    // Antes que los que cambian el HTML: les entrega la página del blog ya entera.
    blog(),
    compraEnLasPaginas(),
    sinLaComisionEnLasPaginas(),
    gratisPorMesEnLasPaginas(),
    cuentaDelPremioEnTerminos(),
    packsDeEventos(),
    ...textosPorPagina(),
    ...caraNueva(),
    versionEnLasPaginas(),
    adelantarLectura(),
    vigiaDeCarga(),
    // Las fotos de los juegos con su huella: su paso por el HTML va después de todo lo que escribe las páginas.
    ...fotosConHuella(__dirname),
    enlacesCortos(),
    direccionesConNombre(),
    avisoDeTrozosGrandes(),
    paginasSinSangria(),
    politicaDeGuiones(),
    sinTrozosEnCirculo(),
    loQueYaBajoElCelular(),
  ],
  // Los trabajadores se arman aparte, con sus propios complementos: el video dibuja los juegos en uno.
  worker: { plugins: () => [fotosEnElCodigo(__dirname)] },
  build: {
    target: "es2022",
    sourcemap: true,
    // El de 500 kB lo da `avisoDeTrozosGrandes`, que sabe cuál es el SDK de Stellar.
    chunkSizeWarningLimit: 1000,
    modulePreload: { resolveDependencies: sinLoQueYaBajo(YA_BAJO) },
    rollupOptions: {
      output: { manualChunks: trozoConNombre },
      input: {
        index: resolve(__dirname, "index.html"),
        verificar: resolve(__dirname, "verificar.html"),
        precios: resolve(__dirname, "precios.html"),
        juegos: resolve(__dirname, "juegos.html"),
        historia: resolve(__dirname, "historia.html"),
        marca: resolve(__dirname, "marca.html"),
        seguridad: resolve(__dirname, "seguridad.html"),
        "como-funciona": resolve(__dirname, "como-funciona.html"),
        "sorteo-para-meetup": resolve(__dirname, "sorteo-para-meetup.html"),
        "sorteo-en-clase": resolve(__dirname, "sorteo-en-clase.html"),
        "sorteo-verificable": resolve(__dirname, "sorteo-verificable.html"),
        "ruleta-de-nombres": resolve(__dirname, "ruleta-de-nombres.html"),
        "sorteo-para-eventos": resolve(__dirname, "sorteo-para-eventos.html"),
        lista: resolve(__dirname, "lista.html"),
        equipos: resolve(__dirname, "equipos.html"),
        participar: resolve(__dirname, "participar.html"),
        "crear-campana": resolve(__dirname, "crear-campana.html"),
        evento: resolve(__dirname, "evento.html"),
        confirmar: resolve(__dirname, "confirmar.html"),
        c: resolve(__dirname, "c.html"),
        vivo: resolve(__dirname, "vivo.html"),
        terminos: resolve(__dirname, "terminos.html"),
        escucha: resolve(__dirname, "escucha.html"),
      },
    },
  },
  server: { port: 5173 },
  preview: { port: 4173 },
  test: {
    // Las copias de trabajo de git (worktrees) no se prueban: sin esto,
    // `pnpm test` corría también las pruebas a medias de otra copia y
    // fallaba por trabajo ajeno (18 de octubre de 2026).
    exclude: [...configDefaults.exclude, "**/worktrees/**"],
    // El módulo de los objetos de Cloudflare no existe fuera de sus máquinas: las pruebas que corren un servicio entero usan este.
    alias: { "cloudflare:workers": resolve(__dirname, "workers/enlaces/src/objeto-falso.ts") },
    // Las pruebas corren siempre con el sitio abriendo en Prueba: un `.env.local` traído de Vercel con
    // `VITE_STELLAR_NETWORK=mainnet` no puede cambiar la red de cientos de pruebas que hoy dan Prueba por sentado.
    // Lo mismo con la cuenta al primer sorteo, que en producción está prendida: cada prueba la prende cuando la mira.
    env: { VITE_STELLAR_NETWORK: "", VITE_CUENTA_AL_SORTEO: "" },
    // Con la máquina cargada, las pruebas que verifican firmas reales o cargan el SDK de Stellar pasan de 5 segundos,
    // y las que simulan cientos de carreras enteras pasan de 30 cuando el procesador trabaja en modo silencioso o
    // hay otras tareas al lado. Subir el margen no esconde fallas: deja de confundir la carga con un error.
    testTimeout: 60000,
    // Lo mismo con `vi.waitFor`, que se rinde al segundo y no tiene su ajuste acá: el margen se lo pone este archivo.
    setupFiles: ["./src/esperas-de-las-pruebas.ts", "./src/sin-red-en-las-pruebas.ts", "./src/cerrar-la-pagina-de-las-pruebas.ts"],
    // Las partes de la revisión de GitHub (`--shard`) tardan parecido: se reparten por lo que tarda cada archivo. Sin partes, el orden
    // es el de Vitest, que saca primero lo que falló la última vez.
    ...(process.argv.some((a) => a.startsWith("--shard")) && { sequence: { sequencer: PruebasParejas } }),
  },
});
