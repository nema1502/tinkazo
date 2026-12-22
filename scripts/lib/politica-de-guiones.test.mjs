// La política de contenido del sitio (la cabecera Content-Security-Policy de vercel.json), leída con
// scripts/lib/politica-de-guiones.mjs: cada página recibe una sola, los guiones vienen solo del sitio y del botón de
// Google, y ningún origen nuevo entra al código sin que alguien diga si el sitio lo carga (va en la política) o es solo
// un enlace (va en ORIGENES_QUE_NO_SE_CARGAN). Sin red: lee vercel.json, las páginas, el código y el kit de cuentas.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { textoDeLasReglas } from "./adelantar-lectura.mjs";
import {
  clasificar,
  DIRECTIVAS_DE_CARGA,
  direccionesEnTexto,
  directivas,
  fuentesConNombre,
  fuentesPara,
  guionesEnLinea,
  hashDeGuion,
  LO_QUE_LLEGA_CON_LOS_DATOS,
  LO_QUE_PIDEN_LOS_GUIONES_DE_AFUERA,
  leerVercel,
  ORIGENES_QUE_NO_SE_CARGAN,
  permite,
  politicasDe,
  problemasDeLaPagina,
  renglonDe,
  rutaDeVercel,
  todasLasPoliticas,
  variablesQueLaPoliticaNoDeja,
} from "./politica-de-guiones.mjs";

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const vercel = leerVercel(join(raiz, "vercel.json"));
const leer = (ruta) => readFileSync(join(raiz, ruta), "utf8");

/** Las páginas de la raíz (las que arma Vite) y las de public/ (que Vercel sirve tal cual). */
const PAGINAS_DE_LA_RAIZ = readdirSync(raiz).filter((f) => f.endsWith(".html"));
const PAGINAS_DE_PUBLIC = readdirSync(join(raiz, "public")).filter((f) => f.endsWith(".html"));

/** Lo que el botón de Google suma a la política general, solo en las páginas que lo muestran. */
const LO_DE_GOOGLE = {
  "script-src": ["https://accounts.google.com/gsi/client"],
  "style-src": ["https://accounts.google.com/gsi/style"],
  "connect-src": ["https://accounts.google.com/gsi/"],
  "frame-src": ["https://accounts.google.com/gsi/"],
};
/** La herramienta, donde quien organiza confirma su cuenta para preparar su aparato, y las dos páginas de las campañas. */
const PAGINAS_CON_GOOGLE = ["/", "/index.html", "/participar.html", "/crear-campana.html"];

describe("rutaDeVercel: el source de vercel.json como lo compila Vercel", () => {
  it("texto, grupos y parámetros, estricto y sin barra opcional al final", () => {
    expect(rutaDeVercel("/assets/(.*)").test("/assets/index-abc.js")).toBe(true);
    expect(rutaDeVercel("/assets/(.*)").test("/juegos/race.webp")).toBe(false);
    expect(rutaDeVercel("/c/:id").test("/c/abc123")).toBe(true);
    expect(rutaDeVercel("/c/:id").test("/c/abc/def")).toBe(false);
    // El punto fuera de un grupo es un punto: no cualquier carácter.
    expect(rutaDeVercel("/(participar|crear-campana).html").test("/participarxhtml")).toBe(false);
    expect(rutaDeVercel("/(participar|crear-campana).html").test("/participar.html/")).toBe(false);
    expect(rutaDeVercel("/escucha.html").test("/Escucha.html")).toBe(false);
  });

  it("las miradas adelante dejan afuera las rutas que nombran", () => {
    const general = rutaDeVercel("/((?!$|(?:index|participar|crear-campana)\\.html$).*)");
    for (const r of ["/juegos.html", "/c/abc", "/prueba/llave/index.html", "/assets/a.js", "/participar.html.map"]) expect(general.test(r), r).toBe(true);
    for (const r of ["/", "/index.html", "/participar.html", "/crear-campana.html"]) expect(general.test(r), r).toBe(false);
  });

  it("lo que esta lectura no entiende lanza, en lugar de adivinar", () => {
    expect(() => rutaDeVercel("/a*")).toThrow();
    expect(() => rutaDeVercel("/:id?")).toThrow();
    expect(() => rutaDeVercel("/((a)b)")).toThrow();
    expect(() => rutaDeVercel("/(?:a)")).toThrow();
  });
});

describe("directivas y permite: la política como la lee el navegador", () => {
  it("lee las directivas, toma la primera si una se repite y dice cuál se repitió", () => {
    const d = directivas("default-src 'self'; IMG-SRC data: ;img-src https://a.example.org; ");
    expect([...d.keys()]).toEqual(["default-src", "img-src"]);
    expect(d.get("img-src")).toEqual(["data:"]);
    expect(d.repetidas).toEqual(["img-src"]);
  });

  it("cada clase de carga cae en su respaldo cuando falta la propia", () => {
    const d = directivas("default-src 'self'; script-src 'self' https://g.example.org/x.js");
    expect(fuentesPara(d, "worker-src")).toEqual(["'self'", "https://g.example.org/x.js"]);
    expect(fuentesPara(d, "script-src-elem")).toEqual(["'self'", "https://g.example.org/x.js"]);
    expect(fuentesPara(d, "connect-src")).toEqual(["'self'"]);
    expect(fuentesPara(directivas("img-src *"), "connect-src")).toBeNull();
  });

  it("'self', esquemas, nombres, puertos y rutas", () => {
    expect(permite(["'self'"], "/assets/a.js")).toBe(true);
    expect(permite(["'self'"], "https://tinkazo.app/x")).toBe(true);
    expect(permite(["'self'"], "wss://tinkazo.app/x")).toBe(true);
    expect(permite(["'self'"], "https://otro.example.org/x")).toBe(false);
    expect(permite(["data:"], "data:image/png;base64,AAAA")).toBe(true);
    expect(permite(["'self'"], "data:image/png;base64,AAAA")).toBe(false);
    expect(permite(["blob:"], "blob:https://tinkazo.app/1234")).toBe(true);
    expect(permite(["https://api.example.org"], "https://api.example.org/v1/x?y=1")).toBe(true);
    expect(permite(["https://api.example.org"], "https://api.example.org:8443/v1")).toBe(false);
    expect(permite(["https://api.example.org"], "https://otra.api.example.org/")).toBe(false);
    expect(permite(["https://*.example.org"], "https://otra.example.org/")).toBe(true);
    expect(permite(["https://*.example.org"], "https://example.org/")).toBe(false);
    // Una ruta que termina en barra deja todo lo de adentro; una sin barra, solo esa.
    expect(permite(["https://accounts.google.com/gsi/"], "https://accounts.google.com/gsi/button?x=1")).toBe(true);
    expect(permite(["https://accounts.google.com/gsi/client"], "https://accounts.google.com/gsi/client")).toBe(true);
    expect(permite(["https://accounts.google.com/gsi/client"], "https://accounts.google.com/gsi/clientes")).toBe(false);
    expect(permite(["https://accounts.google.com/gsi/client"], "https://accounts.google.com/o/oauth2")).toBe(false);
    // wss alcanza a https del mismo nombre (CSP nivel 3), y https no alcanza a wss.
    expect(permite(["wss://s.example.org"], "wss://s.example.org/v1/sala/x/pantalla")).toBe(true);
    expect(permite(["wss://s.example.org"], "https://s.example.org/v1")).toBe(true);
    expect(permite(["https://s.example.org"], "wss://s.example.org/v1")).toBe(false);
    expect(permite(["'none'"], "/x")).toBe(false);
    expect(permite(null, "https://cualquiera.example.org/")).toBe(true);
  });

  it("el hash de un guion en línea es el sha256 del texto en UTF-8, en base64", () => {
    expect(hashDeGuion("alert(1)")).toBe("'sha256-bhHHL3z2vDgxUt0W3dWQOrprscmda2Y5pLsLg4GF+pI='");
    expect(hashDeGuion("á")).toBe("'sha256-+5d4cZ2TVRsciN9fGrIp+D6jCvES/FEBfJ8KOD3PbLM='");
  });

  it("de los guiones de una página, solo cuentan los que corren y van en línea", () => {
    const html = [
      '<script type="application/ld+json">{"a":1}</script>',
      '<script type="application/json" id="textos">{"es":{}}</script>',
      '<script type="module" crossorigin src="/assets/index.js"></script>',
      '<script type="speculationrules">{"prerender":[]}</script>',
      "<!-- <script>comentado()</script> -->",
      "<script>uno()</script>",
      '<script type="module">dos()</script>',
    ].join("\n");
    expect(guionesEnLinea(html).map((g) => [g.tipo, g.texto])).toEqual([
      ["speculationrules", '{"prerender":[]}'],
      ["", "uno()"],
      ["module", "dos()"],
    ]);
  });

  it("las direcciones de un texto, hasta la ruta y sin lo que se arma con variables", () => {
    const t = 'a "https://API.Example.org:8443/v1/x?q=1" b wss://s.example.org. c `https://${host}/x` d http://127.0.0.1:8792';
    expect(direccionesEnTexto(t).map((d) => [d.origen, d.direccion])).toEqual([
      ["https://api.example.org:8443", "https://api.example.org:8443/v1/x"],
      ["wss://s.example.org", "wss://s.example.org"],
      ["http://127.0.0.1:8792", "http://127.0.0.1:8792"],
    ]);
    expect(renglonDe("a\nb\nc", 4)).toBe(3);
  });

  it("problemasDeLaPagina encuentra lo que la política apagaría", () => {
    const con = (politica) => ({ headers: [{ source: "/(.*)", headers: [{ key: "Content-Security-Policy", value: politica }] }] });
    const v = con(`default-src 'self'; script-src 'self' ${hashDeGuion("ok()")}; img-src 'self' data:`);
    expect(problemasDeLaPagina(v, "/a.html", "<script>ok()</script><img src='data:image/png;base64,AA'>")).toEqual([]);
    const malos = problemasDeLaPagina(
      v,
      "/a.html",
      '<script>otro()</script><button onclick="x()">x</button><a href="javascript:void 0">y</a><script src="https://cdn.example.org/a.js"></script>',
    );
    expect(malos.join("\n")).toMatch(/guion en línea necesita 'sha256-/);
    expect(malos.join("\n")).toMatch(/onclick/);
    expect(malos.join("\n")).toMatch(/javascript:/);
    expect(malos.join("\n")).toMatch(/cdn\.example\.org/);
    // Un ícono en data: con > adentro de las comillas sigue siendo un solo atributo.
    expect(problemasDeLaPagina(v, "/a.html", `<link rel="icon" href='data:image/svg+xml,<svg viewBox="0 0 1 1"><g fill="%23e93d9c"></g></svg>'>`)).toEqual([]);
    const dos = { headers: [...con("default-src 'self'").headers, ...con("img-src 'self'").headers] };
    expect(problemasDeLaPagina(dos, "/index.html", "")).toEqual([
      "/index.html: le llegan 2 políticas de contenido y tiene que llegarle una sola",
      "/: le llegan 2 políticas de contenido y tiene que llegarle una sola",
    ]);
  });
});

describe("la política de vercel.json", () => {
  const rutas = [
    "/",
    ...PAGINAS_DE_LA_RAIZ.map((f) => `/${f}`),
    ...PAGINAS_DE_PUBLIC.map((f) => `/${f}`),
    "/c/abc123",
    "/blog/luma",
    "/en/blog",
    "/en/blog/luma",
    "/prueba/llave/index.html",
    "/assets/index-abc.js",
    "/verificado.js",
  ];

  it("cada página del sitio recibe exactamente una política: con dos, el navegador cumpliría las dos a la vez", () => {
    expect(PAGINAS_DE_LA_RAIZ).toContain("index.html");
    expect(PAGINAS_DE_PUBLIC).toContain("verificado.html");
    for (const r of rutas) expect(politicasDe(vercel, r), r).toHaveLength(1);
  });

  it("ninguna directiva se repite, y todas las que dicen de dónde se carga algo empiezan por lo propio", () => {
    for (const { source, politica } of todasLasPoliticas(vercel)) {
      const d = directivas(politica);
      expect(d.repetidas, source).toEqual([]);
      expect(d.get("default-src"), source).toEqual(["'self'"]);
      expect(d.get("object-src"), source).toEqual(["'none'"]);
      expect(d.get("base-uri"), source).toEqual(["'self'"]);
      expect(d.get("form-action"), source).toEqual(["'self'"]);
      expect(d.get("worker-src"), source).toEqual(["'self'"]);
      // Nadie de afuera mete una página del sitio en un marco: ni la portada, donde se entra y se firma.
      expect(d.get("frame-ancestors"), source).toEqual(["'self'"]);
      for (const nombre of ["script-src", "style-src", "img-src", "media-src", "font-src", "connect-src", "frame-src", "manifest-src"]) {
        expect(d.get(nombre)?.[0], `${source} ${nombre}`).toBe("'self'");
      }
    }
  });

  it("los guiones: lo propio, el hash de lo que el armado pone en línea y, como mucho, una dirección exacta de un guion", () => {
    const prohibidas = ["'unsafe-inline'", "'unsafe-eval'", "'wasm-unsafe-eval'", "'unsafe-hashes'", "'strict-dynamic'", "'inline-speculation-rules'", "*"];
    for (const { source, politica } of todasLasPoliticas(vercel)) {
      const d = directivas(politica);
      // Una directiva más fina (script-src-elem o script-src-attr) podría abrir lo que script-src cierra.
      expect([...d.keys()].filter((k) => k.startsWith("script-src-")), source).toEqual([]);
      const guiones = d.get("script-src") ?? [];
      for (const f of guiones) {
        expect(prohibidas, `${source}: ${f}`).not.toContain(f.toLowerCase());
        expect(f, `${source}: un esquema solo (https:, data:) deja correr guiones de cualquier lado`).not.toMatch(/^[a-z][a-z0-9+.-]*:$/i);
        if (f.startsWith("'")) continue;
        expect(f, `${source}: un guion de afuera va con su dirección exacta, sin comodines ni carpetas`).toMatch(/^https:\/\/[a-z0-9.-]+\/[^*]*[^/*]$/);
      }
      // Los estilos sí van en línea (los atributos style de las páginas), y eso no deja correr código.
      expect(d.get("style-src"), source).toContain("'unsafe-inline'");
    }
  });

  it("las reglas de adelanto de las páginas de lectura corren con su hash, en todas las políticas", () => {
    const hash = hashDeGuion(textoDeLasReglas());
    for (const { source, politica } of todasLasPoliticas(vercel)) expect(directivas(politica).get("script-src"), source).toContain(hash);
  });

  it("la herramienta y las páginas de las campañas repiten la general y suman solo lo del botón de Google", () => {
    const general = directivas(politicasDe(vercel, "/juegos.html")[0]);
    for (const r of PAGINAS_CON_GOOGLE) {
      const conGoogle = directivas(politicasDe(vercel, r)[0]);
      const esperadas = new Set([...general.keys(), ...Object.keys(LO_DE_GOOGLE)]);
      expect([...conGoogle.keys()].sort(), r).toEqual([...esperadas].sort());
      for (const nombre of esperadas) expect(conGoogle.get(nombre), `${r} ${nombre}`).toEqual([...(general.get(nombre) ?? []), ...(LO_DE_GOOGLE[nombre] ?? [])]);
    }
  });

  it("Google solo entra en la herramienta y en las páginas de las campañas, que son las que bajan su botón", () => {
    for (const r of rutas) {
      // Por las fuentes de cada directiva, leídas como direcciones: el anfitrión entero, no un pedazo del texto.
      const fuentes = [...directivas(politicasDe(vercel, r)[0]).values()].flat();
      const conGoogle = fuentes.some((f) => URL.canParse(f) && new URL(f).hostname === "accounts.google.com");
      expect(conGoogle, r).toBe(PAGINAS_CON_GOOGLE.includes(r));
    }
  });

  it("la llave de quien organiza vive solo en la herramienta: ninguna otra página sin Google arma la cuenta", () => {
    // La herramienta es index.html con src/main.ts. Si otra página pasa a traerlo, tiene que sumar el botón de Google.
    for (const f of PAGINAS_DE_LA_RAIZ) if (leer(f).includes('src="/src/main.ts"')) expect(PAGINAS_CON_GOOGLE, f).toContain(`/${f}`);
    expect(leer("src/llave/ingreso.ts")).toContain("cargarElGuionDeGoogle");
  });

  it("una variable del armado con la dirección de un servicio que la política no deja usar frena el armado, sin decir su valor", () => {
    expect(variablesQueLaPoliticaNoDeja(vercel, {})).toEqual([]);
    expect(variablesQueLaPoliticaNoDeja(vercel, { VITE_CUENTA_URL: "https://cuenta.tinkazo.app", VITE_PATROCINIO_URL_MAINNET: "https://pm.tinkazo.app/" })).toEqual([]);
    // Las de esta compu (wrangler dev) y lo que no es una dirección no cuentan.
    expect(variablesQueLaPoliticaNoDeja(vercel, { VITE_ENLACES: "http://127.0.0.1:8787", VITE_PATROCINIO_URL_TESTNET: "no es una dirección" })).toEqual([]);
    const malos = variablesQueLaPoliticaNoDeja(vercel, { VITE_CUENTA_URL: "https://otro-servicio.tinkazo.app", VITE_PATROCINIO_URL: "https://portero.example.net" });
    expect(malos).toHaveLength(1);
    expect(malos[0]).toMatch(/^VITE_CUENTA_URL /);
    expect(malos[0]).not.toContain("otro-servicio");
  });

  it("las páginas de origen no traen guiones en línea, manejadores en línea ni recursos que su política no deje cargar", () => {
    // Los guiones en línea los pone el armado, con su hash en la política (`politicaDeGuiones` en vite.config.ts lo
    // comprueba). Uno escrito a mano en una página tendría otro hash en una copia de Windows, con otros finales de línea.
    for (const f of PAGINAS_DE_LA_RAIZ) {
      const html = leer(f);
      expect(guionesEnLinea(html), f).toEqual([]);
      expect(problemasDeLaPagina(vercel, `/${f}`, html), f).toEqual([]);
    }
    for (const f of PAGINAS_DE_PUBLIC) {
      const html = leer(`public/${f}`);
      expect(guionesEnLinea(html), `public/${f}`).toEqual([]);
      expect(problemasDeLaPagina(vercel, `/${f}`, html), `public/${f}`).toEqual([]);
    }
  });
});

describe("la integración continua", () => {
  it("mira el sitio armado con la política, después de armarlo y en el mismo trabajo", () => {
    const ci = leer(".github/workflows/ci.yml").split("\r").join("");
    const calidad = ci.slice(ci.indexOf("\n  calidad:"), ci.indexOf("\n  sala:"));
    const armado = calidad.indexOf("- run: pnpm build");
    const revision = calidad.indexOf("run: node scripts/check-politica-de-guiones.mjs dist\n");
    expect(armado).toBeGreaterThan(0);
    expect(revision).toBeGreaterThan(armado);
    const paso = calidad.slice(calidad.lastIndexOf("- name:", revision), revision);
    expect(paso).not.toMatch(/continue-on-error|\bif:/);
  });
});

/** Los archivos del código que se leen buscando direcciones: todo src/ menos las pruebas, las páginas y lo de public/. */
function archivosDelCodigo() {
  const salida = [];
  const recorrer = (dir) => {
    for (const e of readdirSync(join(raiz, dir), { withFileTypes: true })) {
      const ruta = `${dir}/${e.name}`;
      if (e.isDirectory()) recorrer(ruta);
      else if (/\.(?:ts|tsx|mts|js|mjs|json|css|html|svg)$/.test(e.name) && !/\.test\.[a-z]+$/.test(e.name)) salida.push(ruta);
    }
  };
  recorrer("src");
  salida.push(...PAGINAS_DE_LA_RAIZ, ...PAGINAS_DE_PUBLIC.map((f) => `public/${f}`));
  salida.push(...readdirSync(join(raiz, "public")).filter((f) => /\.(?:js|webmanifest)$/.test(f)).map((f) => `public/${f}`));
  return salida;
}

/**
 * El kit de cuentas se conecta por su cuenta a su servicio: su código entra en la búsqueda como el nuestro. Si una versión
 * nueva cambia de servicio, la prueba lo dice antes de que el ingreso con Google se apague en producción.
 */
const BIBLIOTECAS_QUE_SE_CONECTAN = ["node_modules/@pollar/core/dist/index.mjs"];

describe("los orígenes del código y la política", () => {
  const corpus = [...archivosDelCodigo(), ...BIBLIOTECAS_QUE_SE_CONECTAN]
    .filter((ruta) => existsSync(join(raiz, ruta)))
    .map((ruta) => {
      const texto = leer(ruta);
      return { ruta, texto, direcciones: direccionesEnTexto(texto) };
    });

  it("la búsqueda mira de verdad: el código, las páginas y el kit de cuentas", () => {
    for (const b of BIBLIOTECAS_QUE_SE_CONECTAN) expect(corpus.map((a) => a.ruta), `falta ${b}: ¿cambió de lugar en una versión nueva?`).toContain(b);
    expect(corpus.length).toBeGreaterThan(500);
    const todas = new Set(corpus.flatMap((a) => a.direcciones.map((d) => d.origen)));
    for (const o of ["https://api.drand.sh", "https://s.tinkazo.app", "https://accounts.google.com", "https://sdk.api.pollar.xyz"]) expect(todas, o).toContain(o);
  });

  it("cada dirección del código la deja cargar la política, o es solo un enlace con su motivo en ORIGENES_QUE_NO_SE_CARGAN", () => {
    const nuevas = [];
    for (const { ruta, texto, direcciones } of corpus) {
      for (const d of direcciones) {
        if (clasificar(vercel, d) !== "nueva") continue;
        nuevas.push(`${ruta}:${renglonDe(texto, d.indice)} ${d.direccion}`);
      }
    }
    expect(
      nuevas,
      "Un origen nuevo apareció en el código. Si el sitio lo carga (fetch, WebSocket, <img>, un guion, un marco), sumalo a la " +
        "directiva que corresponde de cada política de vercel.json. Si es solo un enlace o un texto, sumalo a " +
        "ORIGENES_QUE_NO_SE_CARGAN en scripts/lib/politica-de-guiones.mjs, con el motivo.",
    ).toEqual([]);
  });

  it("el control de las direcciones no cuenta las políticas de vercel.json: son más de dos y las nombra todas", () => {
    expect(todasLasPoliticas(vercel).length).toBeGreaterThan(2);
    const control = leer("scripts/check-politica-de-guiones.mjs");
    expect(control).not.toMatch(/las dos políticas/);
    expect(control).toContain("de cada política de vercel.json (la general y las dos con el botón de Google)");
  });

  it("cada lugar que nombra la política lo usa algo: el código, el kit de cuentas o el botón de Google", () => {
    const direcciones = corpus.flatMap((a) => a.direcciones.map((d) => d.direccion));
    const sobrantes = [];
    for (const { source, politica } of todasLasPoliticas(vercel)) {
      for (const fuente of fuentesConNombre(politica)) {
        if (LO_QUE_PIDEN_LOS_GUIONES_DE_AFUERA.has(fuente) || LO_QUE_LLEGA_CON_LOS_DATOS.has(fuente)) continue;
        if (!direcciones.some((d) => permite([fuente], d))) sobrantes.push(`${source}: ${fuente}`);
      }
    }
    expect(sobrantes, "La política deja cargar algo que ya nadie usa: sacalo de vercel.json.").toEqual([]);
  });

  it("la foto de la cuenta de Google se ve: su dirección llega con la sesión, no está en el código", () => {
    expect(leer("src/ui/cuenta-chip.ts")).toContain("img.src = e.foto");
    for (const { source, politica } of todasLasPoliticas(vercel)) {
      const imagenes = fuentesPara(directivas(politica), "img-src");
      expect(permite(imagenes, "https://lh3.googleusercontent.com/a/ejemplo=s96-c"), source).toBe(true);
      for (const fuente of LO_QUE_LLEGA_CON_LOS_DATOS.keys()) expect(fuentesConNombre(politica), source).toContain(fuente);
      // Solo como imagen: de ahí no corre ningún guion ni se abre ninguna conexión.
      for (const nombre of DIRECTIVAS_DE_CARGA.filter((d) => d !== "img-src")) expect(permite(fuentesPara(directivas(politica), nombre), "https://lh3.googleusercontent.com/a/ejemplo"), `${source} ${nombre}`).toBe(false);
    }
  });

  it("lo que no se carga no está también en la política, y lo que piden los guiones de afuera sí", () => {
    for (const origen of ORIGENES_QUE_NO_SE_CARGAN.keys()) {
      for (const { source, politica } of todasLasPoliticas(vercel)) {
        const d = directivas(politica);
        for (const nombre of DIRECTIVAS_DE_CARGA) expect(permite(fuentesPara(d, nombre), `${origen}/`), `${source} ${nombre} ${origen}`).toBe(false);
      }
    }
    for (const fuente of LO_QUE_PIDEN_LOS_GUIONES_DE_AFUERA.keys()) {
      expect(todasLasPoliticas(vercel).some(({ politica }) => fuentesConNombre(politica).includes(fuente)), fuente).toBe(true);
    }
  });
});
