import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Lo que dicen en público la guía de contribución, la política de seguridad, la plantilla
 * de pedido y los formularios de issue tiene que ser cierto. Estas pruebas leen los archivos
 * como texto y cuidan hechos: que lo nombrado exista, que lo prometido se pueda cumplir y que
 * dos textos no se contradigan. No fijan frases.
 */
const raiz = (ruta: string): URL => new URL(`../${ruta}`, import.meta.url);
const existe = (ruta: string): boolean => existsSync(raiz(ruta));
const leer = (ruta: string): string => readFileSync(raiz(ruta), "utf8").split(String.fromCharCode(13)).join("");

/**
 * Se leen la primera vez que un caso los pide y no al cargar el módulo: un archivo ilegible hace
 * fallar solo los casos que lo usan y no tumba el resto de la suite.
 */
const perezoso = <V>(cargar: () => V): (() => V) => {
  let listo = false;
  let valor: V;
  return () => {
    if (!listo) {
      valor = cargar();
      listo = true;
    }
    return valor;
  };
};
const contribuir = perezoso(() => leer("CONTRIBUTING.md"));
const seguridad = perezoso(() => leer("SECURITY.md"));
const plantilla = perezoso(() => leer(".github/pull_request_template.md"));
const config = perezoso(() => leer(".github/ISSUE_TEMPLATE/config.yml"));
const ci = perezoso(() => leer(".github/workflows/ci.yml"));
const paquete = perezoso(() => JSON.parse(leer("package.json")) as { scripts: Record<string, string> });
const guiaRamas = perezoso(() => leer("docs/git/workflow.md"));
const conducta = perezoso(() => leer("CODE_OF_CONDUCT.md"));

const URL_REPARTO = "https://github.com/nema1502/tinkazo/blob/main/CONTRIBUTING.md#las-zonas";
const REPO = "https://github.com/nema1502/tinkazo";
const SITIO = "https://tinkazo.app/";
/** El reporte privado de fallas de seguridad de GitHub, prendido en el repositorio. */
const REPORTE_PRIVADO = `${REPO}/security/advisories/new`;

/** Los enlaces relativos de un Markdown, sin el ancla. */
const enlacesRelativos = (texto: string): string[] =>
  [...texto.matchAll(/\]\((?!https?:|mailto:|#)([^)\s]+)\)/g)].map((m) => m[1]!.split("#")[0]!);

/** El texto entre un encabezado de segundo nivel y el siguiente. */
const seccion = (texto: string, titulo: string): string => {
  const desde = texto.indexOf(`## ${titulo}`);
  expect(desde).toBeGreaterThanOrEqual(0);
  const resto = texto.slice(desde + titulo.length + 3);
  const hasta = resto.search(/\n## /);
  return hasta === -1 ? resto : resto.slice(0, hasta);
};

const archivosDeFormularios = (): string[] => readdirSync(raiz(".github/ISSUE_TEMPLATE")).filter((n) => n.endsWith(".yml"));

describe("CONTRIBUTING.md", () => {
  it("el ejemplo de commit cumple el límite de 72 caracteres que pide", () => {
    const ejemplo = /Por ejemplo: `([^`]+)`/.exec(contribuir());
    expect(ejemplo).not.toBeNull();
    expect([...ejemplo![1]!].length).toBeLessThanOrEqual(72);
  });

  it("cada comando de pnpm que nombra existe en package.json", () => {
    const nombrados = [...contribuir().matchAll(/pnpm ([a-z][\w:-]*)/g)].map((m) => m[1]!);
    const propios = new Set(["install"]);
    const faltan = nombrados.filter((n) => !propios.has(n) && !(n in paquete().scripts));
    expect(nombrados.length).toBeGreaterThan(0);
    expect(faltan).toEqual([]);
  });

  it("cada guion de scripts/ que nombra existe", () => {
    const nombrados = [...contribuir().matchAll(/node (scripts\/[\w.-]+)/g)].map((m) => m[1]!);
    expect(nombrados.filter((r) => !existe(r))).toEqual([]);
  });

  it("los enlaces relativos apuntan a archivos que existen", () => {
    const enlaces = enlacesRelativos(contribuir());
    expect(enlaces.length).toBeGreaterThan(0);
    expect(enlaces.filter((r) => !existe(r))).toEqual([]);
  });

  it("trae el reparto del trabajo entero: cada zona con quien la lleva, y ya no manda a leer un issue", () => {
    const zonas = seccion(contribuir(), "Las zonas");
    for (const [zona, cuenta] of [["Frente", "GuidoSV7"], ["Servicios", "muimui69"], ["Dirección", "nema1502"]] as const) {
      const fila = zonas.split("\n").find((linea) => linea.startsWith(`| ${zona} |`));
      expect(fila, `la fila de ${zona}`).toBeDefined();
      expect(fila, `quien lleva ${zona}`).toContain(`[@${cuenta}](https://github.com/${cuenta})`);
    }
    expect(zonas).not.toMatch(/Esta semana/);
    expect(contribuir()).not.toMatch(/issues\/277|issue #?277/);
  });

  it("cada ruta de la tabla de zonas existe", () => {
    const rutas = [...seccion(contribuir(), "Las zonas").matchAll(/`((?:[\w.-]+\/)*[\w.-]+\.(?:html|ts|mjs|json|md|yml|toml)|(?:[\w.-]+\/)+)`/g)].map((m) => m[1]!);
    expect(rutas.length).toBeGreaterThan(10);
    expect(rutas.filter((r) => !existe(r))).toEqual([]);
  });

  it("los demás textos públicos mandan al reparto de la guía y no al issue", () => {
    for (const archivo of ["README.md", "README.es.md", "docs/git/workflow.md", ".github/ISSUE_TEMPLATE/trabajo.yml"]) {
      const texto = leer(archivo);
      expect(texto, archivo).not.toMatch(/issues\/277/);
      expect(texto, archivo).toMatch(/CONTRIBUTING\.md#las-zonas/);
    }
  });

  it("las comprobaciones que exige para unir existen en la integración continua", () => {
    const exigidas = [...seccion(contribuir(), "La revisión automática").matchAll(/^- La comprobación `([^`]+)`/gm)].map((m) => m[1]!);
    expect(exigidas.length).toBeGreaterThan(0);
    expect(exigidas.filter((nombre) => !ci().includes(`name: ${nombre}`))).toEqual([]);
  });

  it("las revisiones que solo avisan existen con ese nombre y ninguna figura entre las que se exigen para unir", () => {
    const seccionDeRevision = seccion(contribuir(), "La revisión automática");
    const parrafo = seccionDeRevision.split("\n\n").find((p) => /solo avisan/.test(p));
    expect(parrafo).toBeDefined();
    const nombradas = [...parrafo!.matchAll(/`([^`]+)`/g)].map((m) => m[1]!);
    expect(nombradas.length).toBeGreaterThanOrEqual(3);
    const flujos = leer(".github/workflows/pedido.yml") + leer(".github/workflows/dependencias.yml");
    expect(nombradas.filter((nombre) => !flujos.includes(`name: ${nombre}`))).toEqual([]);
    const exigidas = [...seccionDeRevision.matchAll(/^- La comprobación `([^`]+)`/gm)].map((m) => m[1]!);
    expect(exigidas.filter((nombre) => nombradas.includes(nombre))).toEqual([]);
  });

  it("dice qué lleva el título de un issue y nombra el tipo que pone cada formulario", () => {
    const antes = seccion(contribuir(), "Antes de empezar");
    expect(antes).toMatch(/título del issue/);
    expect(antes).toMatch(/80 caracteres/);
    const tipos = archivosDeFormularios()
      .filter((n) => n !== "config.yml")
      .map((n) => /^type: (\w+)$/m.exec(leer(`.github/ISSUE_TEMPLATE/${n}`))?.[1]);
    expect(tipos.length).toBe(3);
    for (const tipo of tipos) {
      expect(tipo).toBeDefined();
      expect(antes, tipo).toMatch(new RegExp(`\\b${tipo}\\b`));
    }
  });

  it("enlaza el código de conducta", () => {
    expect(enlacesRelativos(contribuir())).toContain("CODE_OF_CONDUCT.md");
  });

  it("al decir cómo se une nombra las tres cosas y no dice que frenen solo las comprobaciones", () => {
    const unir = seccion(contribuir(), "Cómo se revisa y se une");
    expect(unir).toMatch(/comprobaciones/);
    expect(unir).toMatch(/al día/);
    expect(unir).toMatch(/revisión de la dirección/);
    expect(unir).not.toMatch(/lo (único|que) (que )?frena/i);
  });

  it("tomar un issue con responsable tiene salida y esperar una respuesta es un consejo", () => {
    const antes = seccion(contribuir(), "Antes de empezar");
    expect(antes).toMatch(/la dirección decide quién sigue/);
    expect(antes).not.toMatch(/sin respuesta no se empieza/i);
    expect(antes).not.toMatch(/esperá (una|la) respuesta/i);
  });

  it("la plantilla de pedido nombra comandos y guiones que existen", () => {
    const comandos = [...plantilla().matchAll(/pnpm ([a-z][\w:-]*)/g)].map((m) => m[1]!);
    expect(comandos.filter((n) => n !== "install" && !(n in paquete().scripts))).toEqual([]);
    const guiones = [...plantilla().matchAll(/node (scripts\/[\w.-]+)/g)].map((m) => m[1]!);
    expect(guiones.filter((r) => !existe(r))).toEqual([]);
  });

  it("los textos públicos solo ofrecen el correo permitido", () => {
    const textos = [contribuir(), seguridad(), plantilla(), conducta()];
    const correos = new Set(textos.flatMap((t) => [...t.matchAll(/[\w.+-]+@[\w.-]+\.\w+/g)].map((m) => m[0])));
    expect([...correos].filter((c) => c !== "hola@tinkazo.app")).toEqual([]);
  });
});

describe("SECURITY.md", () => {
  const resumenIngles = (): string => seguridad().split("\n")[0]!;

  it("los enlaces relativos apuntan a archivos que existen", () => {
    const enlaces = enlacesRelativos(seguridad());
    expect(enlaces.length).toBeGreaterThan(0);
    expect(enlaces.filter((r) => !existe(r))).toEqual([]);
  });

  it("no dice que falte el reporte privado, que está prendido", () => {
    expect(seguridad()).not.toMatch(/no hay (un )?reporte privado|no private (vulnerability )?report/i);
  });

  it("no trae cifras de plazo ni montos", () => {
    expect(seguridad()).not.toMatch(/\b\d+\s*(días|dias|horas|semanas|days|hours|weeks)\b/i);
    expect(seguridad()).not.toMatch(/\b(recompensa|premio|bounty) de\b/i);
    expect(seguridad()).not.toMatch(/[$€]\s*\d|\d\s*(USD|USDC|XLM|dólares|bolivianos)\b/i);
  });

  it("cada carpeta y archivo que pone en alcance existe", () => {
    // Lo que la política nombra como alcance son rutas del repositorio: tienen que existir.
    const alcance = seccion(seguridad(), "Qué está en alcance");
    const rutas = [...alcance.matchAll(/\]\((?!https?:|mailto:|#)([^)\s]+)\)/g)].map((m) => m[1]!.split("#")[0]!);
    expect(rutas.length).toBeGreaterThan(0);
    expect(rutas.filter((r) => !existe(r))).toEqual([]);
  });

  it("el resumen en inglés enlaza un documento que existe", () => {
    const enlaces = enlacesRelativos(resumenIngles());
    expect(enlaces.length).toBeGreaterThan(0);
    expect(enlaces.filter((r) => !existe(r))).toEqual([]);
  });

  it("el resumen en inglés no usa palabras que el proyecto evita en lo visible", () => {
    // La lista es la del auditor de palabras: el grupo que huele a apuesta, en inglés.
    const lista = JSON.parse(leer("scripts/lib/palabras-prohibidas.json")) as { apuesta: { en: string[] } };
    expect(lista.apuesta.en.length).toBeGreaterThan(0);
    const patron = new RegExp(`\\b(?:${lista.apuesta.en.join("|")})\\b`, "i");
    expect(patron.exec(resumenIngles())?.[0]).toBeUndefined();
  });

  it("el resumen en inglés pide y permite lo mismo que el español", () => {
    // Cada hecho tiene que estar en las dos versiones: el pedido de tiempo como pedido y no como
    // condición, que la decisión de publicar es de quien reporta y cómo se prueba.
    const hechos: [string, RegExp, RegExp][] = [
      ["el pedido de tiempo", /Te pedimos que nos des tiempo/, /We ask you to give us time/],
      ["que es un pedido y no una condición", /Es un pedido, no una condición/, /request, not a condition/],
      ["que decide quien reporta", /siempre tuya/, /always yours/],
      ["la forma de probar", /red de prueba o con sorteos tuyos/, /test network or with your own draws/],
      ["no entrar a datos ajenos", /sin entrar a datos de otras personas/, /without (accessing|entering|reaching) (other people's|anyone else's) data/],
      ["el reporte privado de GitHub", new RegExp(REPORTE_PRIVADO), new RegExp(REPORTE_PRIVADO)],
      ["el correo", /hola@tinkazo\.app/, /hola@tinkazo\.app/],
    ];
    const cuerpo = seguridad().split("\n").slice(1).join("\n");
    for (const [que, es, en] of hechos) {
      expect(es.test(cuerpo), `español: ${que}`).toBe(true);
      expect(en.test(resumenIngles()), `inglés: ${que}`).toBe(true);
    }
  });
});

describe("CODE_OF_CONDUCT.md", () => {
  it("se puede contactar por el correo del proyecto", () => {
    expect(conducta()).toContain("hola@tinkazo.app");
  });

  it("dice de qué texto viene, con su versión y su dirección, como pide la licencia del original", () => {
    expect(conducta()).toMatch(/Contributor Covenant/);
    expect(conducta()).toContain("https://www.contributor-covenant.org/version/2/1/code_of_conduct.html");
    expect(conducta()).toMatch(/2\.1/);
  });

  it("trae las cuatro consecuencias de la guía de aplicación del original", () => {
    for (const paso of ["Corrección", "Advertencia", "Expulsión temporal", "Expulsión permanente"]) {
      expect(conducta(), paso).toMatch(new RegExp(`^### \\d\\. ${paso}$`, "m"));
    }
  });

  it("los enlaces relativos apuntan a archivos que existen", () => {
    expect(enlacesRelativos(conducta()).filter((r) => !existe(r))).toEqual([]);
  });
});

describe("docs/git/workflow.md", () => {
  /** Se arma con repetición para no escribir tres acentos graves a mano en las pruebas. */
  const CERCA = "`".repeat(3);

  /** Los tipos de rama de la tabla, cada uno con su ejemplo. */
  const tipos = (): { tipo: string; ejemplo: string }[] =>
    [...seccion(guiaRamas(), "Los tipos").matchAll(/^\| `([a-z]+)\/` \|.*\| `([^`]+)` \|$/gm)].map((m) => ({ tipo: m[1]!, ejemplo: m[2]! }));
  const FORMATO = /^[a-z]+\/issue-\d+-[a-z0-9]+(-[a-z0-9]+)*$/;
  /** Cuántas palabras lleva un nombre de rama después del número. */
  const palabras = (rama: string): number => rama.replace(/^[a-z]+\/issue-\d+-/, "").split("-").length;

  /** Las filas de datos de la tabla de tipos: sin el encabezado ni el renglón que lo separa. */
  const filasDeTipos = (): string[] =>
    seccion(guiaRamas(), "Los tipos")
      .split("\n")
      .filter((l) => l.startsWith("|"))
      .slice(2);

  /**
   * Las órdenes de los bloques para copiar de un texto Markdown, una por una: un renglón con varias encadenadas
   * cuenta por cada una. Se leen todos los bloques, cercados con tres acentos graves o con tildes y lleven la
   * etiqueta que lleven. Del renglón se saca el signo de la consola (el peso, el mayor o PS y su ruta delante del mayor).
   */
  const ordenesDe = (texto: string): string[] =>
    [...texto.matchAll(/(```|~~~)[^\n]*\n([\s\S]*?)\1/g)]
      .flatMap((m) => m[2]!.split("\n"))
      .map((l) => l.trim().replace(/^(\$|>|PS[^>]*>)\s*/, ""))
      .flatMap((l) => l.split(/&&|\|\||;/))
      .map((l) => l.trim())
      .filter((l) => l !== "");
  const ordenes = (): string[] => ordenesDe(guiaRamas());

  /** Una orden de git que borra o pisa sin comprobar, se escriba con la carpeta delante (`-C`) o sin ella. */
  const peligrosa = (orden: string): boolean => {
    const resto = /^git(?: -C \S+)? (.*)$/.exec(orden)?.[1];
    if (resto === undefined) return false;
    return /^(branch\b.*\s-D\b|reset\b.*--hard\b|clean\b|checkout -- |add (\.|-A|--all)(\s|$)|push\b.*\s(-[a-zA-Z]*[fd][a-zA-Z]*|--force|--delete|--mirror|--prune)(\s|$)|push\b.*\s['"]?[+:]\S)/.test(resto);
  };

  /** Si la orden es un `git push`, escrito con la carpeta delante (`-C`) o sin ella. */
  const esSubida = (orden: string): boolean => /^git(?: -C \S+)? push\b/.test(orden);
  /** Las subidas que llevan alguna forma de `--force`, incluida `--force-with-lease`. */
  const forzadasDe = (lista: string[]): string[] => lista.filter((o) => esSubida(o) && o.includes("--force"));

  /** El ancla que GitHub le pone a un encabezado. */
  const ancla = (titulo: string): string =>
    titulo
      .trim()
      .toLowerCase()
      .replace(/[^\p{L}\p{N} -]/gu, "")
      .replace(/ /g, "-");

  it("cada tipo de la tabla trae un ejemplo con su prefijo y con el formato del nombre", () => {
    expect(tipos().length).toBeGreaterThan(0);
    // Una fila mal armada no puede quedar afuera sin que se note: se leen todas las que hay.
    expect(tipos().length).toBe(filasDeTipos().length);
    // La guía pide de tres a cinco palabras después del número, y sus ejemplos lo cumplen.
    expect(tipos().filter((t) => palabras(t.ejemplo) < 3 || palabras(t.ejemplo) > 5)).toEqual([]);
    expect(tipos().filter((t) => !t.ejemplo.startsWith(`${t.tipo}/`) || !FORMATO.test(t.ejemplo))).toEqual([]);
  });

  it("el ejemplo de rama de CONTRIBUTING.md usa un tipo de la guía y su formato", () => {
    const ejemplo = /por ejemplo `([^`]+)`/.exec(seccion(contribuir(), "Ramas"));
    expect(ejemplo).not.toBeNull();
    expect(ejemplo![1]).toMatch(FORMATO);
    expect(tipos().map((t) => t.tipo)).toContain(ejemplo![1]!.split("/")[0]);
  });

  it("los enlaces relativos apuntan a archivos que existen", () => {
    const enlaces = enlacesRelativos(guiaRamas());
    expect(enlaces.length).toBeGreaterThan(0);
    expect(enlaces.filter((r) => !existsSync(new URL(r, raiz("docs/git/workflow.md"))))).toEqual([]);
  });

  it("los enlaces a una sección de otro documento llevan a un encabezado que existe", () => {
    const conAncla = [...guiaRamas().matchAll(/\]\((?!https?:|mailto:|#)([^)\s#]+)#([^)\s]+)\)/g)].map((m) => ({ ruta: m[1]!, destino: m[2]! }));
    expect(conAncla.length).toBeGreaterThan(0);
    const rotos = conAncla.filter(({ ruta, destino }) => {
      const archivo = new URL(ruta, raiz("docs/git/workflow.md"));
      if (!existsSync(archivo)) return true;
      const texto = readFileSync(archivo, "utf8").split(String.fromCharCode(13)).join("");
      return ![...texto.matchAll(/^#{1,6} (.+)$/gm)].some((m) => ancla(m[1]!) === destino);
    });
    expect(rotos).toEqual([]);
  });

  it("los enlaces a sus propias secciones llevan a un encabezado que existe", () => {
    const anclas = new Set([...guiaRamas().matchAll(/^#{2,3} (.+)$/gm)].map((m) => ancla(m[1]!)));
    const internos = [...guiaRamas().matchAll(/\]\(#([^)\s]+)\)/g)].map((m) => m[1]!);
    expect(internos.length).toBeGreaterThan(0);
    expect(internos.filter((a) => !anclas.has(a))).toEqual([]);
  });

  it("la única subida forzada lleva las dos comprobaciones, y es la misma que nombra CONTRIBUTING.md", () => {
    const forzadas = forzadasDe(ordenes());
    expect(forzadas.length).toBeGreaterThan(0);
    expect(new Set(forzadas).size).toBe(1);
    expect(forzadas.filter((o) => !(o.includes("--force-with-lease") && o.includes("--force-if-includes")))).toEqual([]);
    expect(seccion(contribuir(), "Ramas")).toContain(forzadas[0]!);
  });

  it("ninguna orden para copiar borra ni pisa sin comprobar", () => {
    expect(ordenes().length).toBeGreaterThan(0);
    expect(ordenes().filter(peligrosa)).toEqual([]);
  });

  it("la lista de órdenes que borran o pisan reconoce las que tiene que reconocer", () => {
    const malas = [
      "git branch -D una-rama",
      "git -C otra/carpeta branch -D una-rama",
      "git reset --hard origin/main",
      "git clean -fd",
      "git checkout -- archivo.ts",
      "git add .",
      "git add -A",
      "git push --force",
      "git push -f origin una-rama",
      "git push origin una-rama --force",
      "git -C . push -f",
      "git push origin +una-rama",
      "git push origin :una-rama",
      "git push origin --delete una-rama",
      "git push -d origin una-rama",
      "git push --mirror",
      "git push --prune origin",
      "git push origin +HEAD:una-rama",
      "git push -fu origin una-rama",
      "git push -uf origin una-rama",
      "git push -df origin una-rama",
      "git push origin ':una-rama'",
      "git push origin \"+una-rama\"",
    ];
    const buenas = [
      "git branch -d una-rama",
      "git push --force-with-lease --force-if-includes",
      "git push -u origin una-rama",
      "git add .github/CODEOWNERS",
      "git rebase --abort",
      "git pull --ff-only",
      "git push --set-upstream origin una-rama",
      "git push origin HEAD:una-rama",
      "git -C . push --force-with-lease --force-if-includes",
    ];
    expect(malas.filter((o) => !peligrosa(o))).toEqual([]);
    expect(buenas.filter(peligrosa)).toEqual([]);
  });

  it("la lectura de subidas reconoce git push con la carpeta delante", () => {
    expect(esSubida("git push -u origin una-rama")).toBe(true);
    expect(esSubida("git -C . push --force-with-lease")).toBe(true);
    expect(esSubida("git pull --rebase")).toBe(false);
    expect(forzadasDe(["git -C . push --force-with-lease", "git pull --rebase", "git push -u origin una-rama"])).toEqual([
      "git -C . push --force-with-lease",
    ]);
  });

  it("la lectura de bloques entiende todas las cercas, etiquetas y signos de consola", () => {
    const casos: { que: string; texto: string; esperado: string[] }[] = [
      { que: "la cerca de tildes", texto: `~~~bash\ngit push --force\n~~~`, esperado: ["git push --force"] },
      {
        que: "la etiqueta powershell",
        texto: `${CERCA}powershell\ngit branch -D rama\n${CERCA}`,
        esperado: ["git branch -D rama"],
      },
      {
        que: "una etiqueta con título",
        texto: `${CERCA}bash title="x"\ngit reset --hard\n${CERCA}`,
        esperado: ["git reset --hard"],
      },
      {
        que: "un bloque con sangría de lista",
        texto: `   ${CERCA}bash\n   git clean -fd\n   ${CERCA}`,
        esperado: ["git clean -fd"],
      },
      {
        que: "el signo del peso en una consola",
        texto: `${CERCA}console\n$ git branch -D rama\n${CERCA}`,
        esperado: ["git branch -D rama"],
      },
      {
        que: "el signo de PowerShell",
        texto: `${CERCA}powershell\nPS> git branch -D rama\n${CERCA}`,
        esperado: ["git branch -D rama"],
      },
      {
        que: "el signo de PowerShell con ruta",
        texto: `${CERCA}powershell\nPS C:\\repo> git branch -D rama\n${CERCA}`,
        esperado: ["git branch -D rama"],
      },
      {
        que: "los signos de la consola pegados a la orden, sin espacio",
        texto: `${CERCA}powershell\nPS>git branch -D rama\n$git reset --hard\n${CERCA}`,
        esperado: ["git branch -D rama", "git reset --hard"],
      },
      {
        que: "las órdenes encadenadas",
        texto: `${CERCA}bash\ngit fetch origin && git branch -D rama\n${CERCA}`,
        esperado: ["git fetch origin", "git branch -D rama"],
      },
      { que: "la prosa suelta sin cerca", texto: "git branch -D rama", esperado: [] },
    ];
    for (const caso of casos) {
      expect(ordenesDe(caso.texto), caso.que).toEqual(caso.esperado);
      // Cuando el caso trae órdenes, alguna cae en la lista de peligrosas: así se sabe que el lector la entendió.
      if (caso.esperado.length > 0) {
        expect(caso.esperado.filter(peligrosa), caso.que).not.toEqual([]);
      }
    }
  });

  it("la guía dice de dónde se trae main desde una copia propia", () => {
    const paso = seccion(guiaRamas(), "Paso a paso");
    for (const pieza of ["git remote add upstream", "git fetch upstream", "upstream/main", "git pull --ff-only upstream main"]) {
      expect(paso, pieza).toContain(pieza);
    }
    const negada = seccion(guiaRamas(), "Si la subida se niega");
    expect(negada).toContain("git fetch upstream");
    expect(negada).toContain("upstream/main");
    expect(seccion(guiaRamas(), "Cuando el pedido se une")).toContain("git pull --ff-only upstream main");
  });

  it("la guía y CONTRIBUTING.md dicen que un pedido unido en paquete figura como cerrado y se confirma en el issue", () => {
    const unida = seccion(guiaRamas(), "Cuando el pedido se une");
    expect(unida).toMatch(/paquete/);
    expect(unida).toMatch(/cerrado/);
    expect(unida).toMatch(/confirme en el issue/);
    // El aviso llega antes de la orden que borra la rama.
    expect(unida.indexOf("paquete")).toBeGreaterThanOrEqual(0);
    expect(unida.indexOf("paquete")).toBeLessThan(unida.indexOf("git branch -d"));
    // El botón de borrar la rama de GitHub también contempla el pedido cerrado.
    expect(unida).toMatch(/Delete branch[^\n]*cerrado/);
    const revisa = seccion(contribuir(), "Cómo se revisa y se une");
    expect(revisa).toMatch(/paquete/);
    expect(revisa).toMatch(/cerrado/);
    expect(revisa).toMatch(/confirma en el issue/);
  });

  it("todo nombre de rama de la guía y de CONTRIBUTING.md tiene el formato y de tres a cinco palabras", () => {
    const NOMBRE = /\b[a-z]+\/issue-\d+(?:-[a-z0-9]+)+/g;
    const enGuia = guiaRamas().match(NOMBRE) ?? [];
    const enContribuir = contribuir().match(NOMBRE) ?? [];
    // La tabla ya trae uno por tipo: con los del Paso a paso, el nombre y el de CONTRIBUTING.md hay bastante más.
    expect(enGuia.length).toBeGreaterThan(tipos().length);
    expect(enContribuir.length).toBeGreaterThan(0);
    const todos = [...enGuia, ...enContribuir];
    expect(todos.filter((r) => !FORMATO.test(r))).toEqual([]);
    expect(todos.filter((r) => palabras(r) < 3 || palabras(r) > 5)).toEqual([]);
    // El rango sale del renglón de la guía que lo pide: si ese renglón cambia, esta prueba avisa.
    expect(seccion(guiaRamas(), "El nombre")).toContain("de tres a cinco palabras");
  });

  it("el texto no lleva punto y coma, comillas angulares ni rayas largas", () => {
    const prosa = guiaRamas()
      .replace(/(```|~~~)[\s\S]*?\1/g, "")
      .replace(/`[^`\n]*`/g, "");
    expect(prosa).not.toMatch(/[;«»—–]/);
  });
});

describe("textos públicos de gobierno", () => {
  const todos = (): { archivo: string; texto: string }[] => [
    { archivo: "CONTRIBUTING.md", texto: contribuir() },
    { archivo: "SECURITY.md", texto: seguridad() },
    { archivo: ".github/pull_request_template.md", texto: plantilla() },
    { archivo: "docs/git/workflow.md", texto: guiaRamas() },
    { archivo: "CODE_OF_CONDUCT.md", texto: conducta() },
    ...archivosDeFormularios().map((n) => ({ archivo: n, texto: leer(`.github/ISSUE_TEMPLATE/${n}`) })),
  ];

  it("ninguno promete cuánto tarda la atención", () => {
    const promesas = /\b(más rápido|a la brevedad|en menos de \d+|en \d+ (horas|días|semanas)|dentro de \d+ )/i;
    expect(todos().filter((t) => promesas.test(t.texto)).map((t) => t.archivo)).toEqual([]);
  });

  it("ninguno usa palabras que el proyecto evita en lo visible", () => {
    const evitadas = /\b(plata|rifa|rifas|lotería|apuesta|apuestas)\b/i;
    expect(todos().filter((t) => evitadas.test(t.texto)).map((t) => t.archivo)).toEqual([]);
  });
});

/** Un campo de un formulario de issue, con lo que la prueba necesita mirar. */
type Campo = {
  type: string;
  id?: string;
  label?: string;
  value?: string;
  opciones: string[];
  /** Si el campo trae su bloque `attributes`. GitHub lo exige en todos los tipos. */
  atributos?: boolean;
  /** Cómo está escrita cada opción: texto simple, mapa con `label` u otra cosa (un número, un booleano, otro mapa). */
  formas?: ("texto" | "label" | "otro")[];
};
type Formulario = { archivo: string; error?: string; claves: Record<string, string>; labels: string[]; campos: Campo[] };

const TIPOS = new Set(["markdown", "input", "textarea", "dropdown", "checkboxes"]);

const sinComillas = (valor: string): string => {
  const t = valor.trim();
  const entre = t.length >= 2 && ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'")));
  return entre ? t.slice(1, -1) : t;
};

/** Una lista de una línea, con o sin comillas: `[bug, enhancement]` o `["bug", "enhancement"]`. */
const listaDeUnaLinea = (valor: string): string[] =>
  valor
    .trim()
    .replace(/^\[/, "")
    .replace(/\]$/, "")
    .split(",")
    .map(sinComillas)
    .filter((x) => x !== "");

/**
 * Lee el subconjunto de YAML que usan los formularios: claves de primer nivel, `labels` en una
 * línea y los campos de `body`, cada uno con `type`, `id`, `label`, `value` (el texto fijo de un
 * markdown) y `options`. No hay un lector de YAML entre las dependencias y no se suma uno por
 * esto. Lo que no sabe leer lanza un error: quien llama lo convierte en la falla de ese archivo.
 */
const leerFormularioDeTexto = (archivo: string, texto: string): Formulario => {
  const claves: Record<string, string> = {};
  const campos: Campo[] = [];
  let labels: string[] = [];
  let enBody = false;
  let enOpciones = false;
  const lineas = texto.split("\n");
  const sangria = (l: string): number => l.length - l.trimStart().length;
  for (let i = 0; i < lineas.length; i++) {
    const linea = lineas[i]!;
    const clave = /^([a-z_]+):\s*(.*)$/.exec(linea);
    if (clave) {
      enBody = clave[1] === "body";
      enOpciones = false;
      claves[clave[1]!] = clave[2]!;
      if (clave[1] === "labels") {
        const valor = clave[2]!.trim();
        if (valor === "" || (valor.startsWith("[") && !valor.endsWith("]"))) {
          throw new Error(`labels no está en una línea: ${valor || "vacío"}`);
        }
        labels = listaDeUnaLinea(valor);
      }
      continue;
    }
    if (!enBody) continue;
    const campo = /^ {2}- type:\s*(\S+)\s*$/.exec(linea);
    if (campo) {
      campos.push({ type: campo[1]!, opciones: [], atributos: false, formas: [] });
      enOpciones = false;
      continue;
    }
    const actual = campos[campos.length - 1];
    if (!actual) continue;
    if (/^ {4}attributes:\s*$/.test(linea)) {
      actual.atributos = true;
      continue;
    }
    const id = /^ {4}id:\s*(\S+)\s*$/.exec(linea);
    if (id) {
      actual.id = id[1]!;
      continue;
    }
    const etiqueta = /^ {6}label:\s*(.*)$/.exec(linea);
    if (etiqueta) {
      actual.label = sinComillas(etiqueta[1]!);
      enOpciones = false;
      continue;
    }
    const valor = /^ {6}value:\s*(.*)$/.exec(linea);
    if (valor) {
      enOpciones = false;
      if (/^[|>][+-]?$/.test(valor[1]!.trim())) {
        const partes: string[] = [];
        while (i + 1 < lineas.length && (lineas[i + 1]!.trim() === "" || sangria(lineas[i + 1]!) > 6)) {
          partes.push(lineas[++i]!.trim());
        }
        actual.value = partes.join(" ").trim();
      } else {
        actual.value = sinComillas(valor[1]!);
      }
      continue;
    }
    if (/^ {6}options:\s*$/.test(linea)) {
      enOpciones = true;
      continue;
    }
    if (enOpciones) {
      const opcion = /^ {8}- (.*)$/.exec(linea);
      if (opcion) {
        const crudo = opcion[1]!.trim();
        const conEtiqueta = /^label:\s*(.*)$/.exec(crudo);
        actual.opciones.push(sinComillas(conEtiqueta ? conEtiqueta[1]! : crudo));
        const entreComillas = /^(".*"|'.*')$/.test(crudo);
        const noEsTexto = /^(true|false|null|yes|no|on|off|~|[-+]?\d[\d_.,]*)$/i.test(crudo) || /^[\w-]+:(\s|$)/.test(crudo);
        actual.formas!.push(conEtiqueta ? "label" : !entreComillas && noEsTexto ? "otro" : "texto");
      } else if (linea.trim() !== "" && sangria(linea) <= 6) {
        enOpciones = false;
      }
    }
  }
  return { archivo, claves, labels, campos };
};

/** Lo lee o, si no puede, devuelve el motivo para que falle solo el caso de ese archivo. */
const leerSeguro = (archivo: string, texto: () => string): Formulario => {
  try {
    return leerFormularioDeTexto(archivo, texto());
  } catch (e) {
    return { archivo, error: (e as Error).message, claves: {}, labels: [], campos: [] };
  }
};

const leerFormulario = (archivo: string): Formulario => leerSeguro(archivo, () => leer(`.github/ISSUE_TEMPLATE/${archivo}`));

/** Todo lo que está mal en la estructura de un formulario. Vacío si está bien armado. */
const problemasDeEstructura = (f: Formulario): string[] => {
  const p: string[] = [];
  const en = (mensaje: string): number => p.push(`${f.archivo}: ${mensaje}`);
  if (f.error) {
    en(`no se pudo leer (${f.error})`);
    return p;
  }
  if (!f.claves["name"]) en("falta name");
  if (!f.claves["description"]) en("falta description");
  if (!("body" in f.claves) || f.campos.length === 0) en("falta body con campos");
  else if (f.campos.every((c) => c.type === "markdown")) en("no tiene ningún campo para rellenar, solo markdown");
  const ids: string[] = [];
  f.campos.forEach((c, n) => {
    const donde = `campo ${n + 1} (${c.type})`;
    if (!TIPOS.has(c.type)) en(`${donde} tiene un tipo inválido`);
    if (c.atributos === false) en(`${donde} no tiene el bloque attributes`);
    if (c.type === "markdown") {
      if (!c.value) en(`${donde} no tiene value`);
      return;
    }
    if (!c.id) en(`${donde} no tiene id`);
    else if (ids.includes(c.id)) en(`${donde} repite el id ${c.id}`);
    else ids.push(c.id);
    if (c.id && !/^[A-Za-z0-9_-]+$/.test(c.id)) en(`${donde} tiene un id con caracteres no permitidos (${c.id})`);
    if (!c.label) en(`${donde} no tiene label`);
    if (c.type === "dropdown" || c.type === "checkboxes") {
      if (c.opciones.length === 0) en(`${donde} no tiene opciones`);
      if (c.opciones.some((o) => o === "")) en(`${donde} tiene una opción vacía`);
      if (new Set(c.opciones).size !== c.opciones.length) en(`${donde} repite una opción`);
      const formas = c.formas ?? [];
      if (c.type === "dropdown" && formas.some((x) => x !== "texto")) en(`${donde} tiene una opción que no es texto simple`);
      if (c.type === "checkboxes" && formas.some((x) => x !== "label")) en(`${donde} tiene una opción sin label`);
    }
  });
  return p;
};

describe("lector de formularios", () => {
  const ejemplo = (labels: string): string =>
    [
      "name: Algo",
      "description: Un formulario",
      labels,
      "body:",
      "  - type: markdown",
      "    attributes:",
      "      value: |",
      "        Gracias por avisar.",
      "        Otra línea.",
      "  - type: dropdown",
      "    id: zona",
      "    attributes:",
      '      label: "Zona"',
      "      options:",
      "        - Frente",
      "        - 'Servicios'",
      "    validations:",
      "      required: true",
      "  - type: checkboxes",
      "    id: cuidado",
      "    attributes:",
      "      label: Antes de enviar",
      "      options:",
      "        - label: Sin secretos",
      "          required: true",
      "",
    ].join("\n");

  it.each([
    { forma: "sin comillas", linea: "labels: [bug, enhancement]" },
    { forma: "con comillas dobles", linea: 'labels: ["bug", "enhancement"]' },
    { forma: "con comillas simples", linea: "labels: ['bug', 'enhancement']" },
    { forma: "mezcladas", linea: "labels: [bug, \"enhancement\"]" },
  ])("lee las etiquetas de una línea $forma", ({ linea }) => {
    expect(leerFormularioDeTexto("x.yml", ejemplo(linea)).labels).toEqual(["bug", "enhancement"]);
  });

  it("lee el texto fijo, la etiqueta y las opciones de cada campo", () => {
    const f = leerFormularioDeTexto("x.yml", ejemplo("labels: [bug]"));
    expect(f.campos.map((c) => c.type)).toEqual(["markdown", "dropdown", "checkboxes"]);
    expect(f.campos[0]!.value).toBe("Gracias por avisar. Otra línea.");
    expect(f.campos[1]!.label).toBe("Zona");
    expect(f.campos[1]!.opciones).toEqual(["Frente", "Servicios"]);
    expect(f.campos[2]!.opciones).toEqual(["Sin secretos"]);
    expect(problemasDeEstructura(f)).toEqual([]);
  });

  it("lee si cada campo trae su bloque attributes y cómo está escrita cada opción", () => {
    const f = leerFormularioDeTexto("x.yml", ejemplo("labels: [bug]"));
    expect(f.campos.map((c) => c.atributos)).toEqual([true, true, true]);
    expect(f.campos[1]!.formas).toEqual(["texto", "texto"]);
    expect(f.campos[2]!.formas).toEqual(["label"]);
    const roto = [
      "name: Algo",
      "description: Un formulario",
      "labels: [bug]",
      "body:",
      "  - type: dropdown",
      "    id: zona",
      "    attributes:",
      "      label: Zona",
      "      options:",
      "        - Frente",
      "        - true",
      "        - 3",
      "        - label: Otra",
      "  - type: input",
      "    id: sin-bloque",
      "    label: Suelto",
      "  - type: checkboxes",
      "    id: cuidado",
      "    attributes:",
      "      label: Antes",
      "      options:",
      "        - Sin label",
      "        - label: Con label",
      "",
    ].join("\n");
    const g = leerFormularioDeTexto("y.yml", roto);
    expect(g.campos[0]!.formas).toEqual(["texto", "otro", "otro", "label"]);
    expect(g.campos[1]!.atributos).toBe(false);
    expect(g.campos[2]!.formas).toEqual(["texto", "label"]);
  });

  it("una lectura que falla lanza en el caso que la pide y no al cargar el módulo", () => {
    let lecturas = 0;
    const ilegible = perezoso((): string => {
      lecturas++;
      throw new Error("ilegible");
    });
    expect(lecturas).toBe(0);
    expect(ilegible).toThrow("ilegible");
    const sana = perezoso(() => ++lecturas);
    expect([sana(), sana()]).toEqual([2, 2]);
  });

  it("un formulario que no se puede leer falla con el nombre del archivo y no tumba lo demás", () => {
    const textos = ["name: A\nlabels: [bug\nbody:\n", "name: A\nlabels:\n  - bug\nbody:\n"];
    for (const texto of textos) {
      const f = leerSeguro("roto.yml", () => texto);
      expect(f.error).toBeTruthy();
      expect(problemasDeEstructura(f).join("\n")).toContain("roto.yml: no se pudo leer");
    }
  });
});

describe("estructura de los formularios de issue", () => {
  const buenoBase = (): Formulario => ({
    archivo: "memoria.yml",
    claves: { name: "Algo", description: "Un formulario", body: "" },
    labels: ["bug"],
    campos: [
      { type: "markdown", value: "Gracias", opciones: [], atributos: true },
      { type: "textarea", id: "que-pasa", label: "Qué pasa", opciones: [], atributos: true },
      { type: "dropdown", id: "zona", label: "Zona", opciones: ["Frente", "Servicios"], formas: ["texto", "texto"], atributos: true },
      { type: "checkboxes", id: "cuidado", label: "Antes de enviar", opciones: ["Sin secretos"], formas: ["label"], atributos: true },
    ],
  });

  it("el formulario de ejemplo no tiene problemas", () => {
    expect(problemasDeEstructura(buenoBase())).toEqual([]);
  });

  const rotos: { caso: string; romper: (f: Formulario) => void; dice: string }[] = [
    { caso: "sin name", romper: (f) => void (f.claves["name"] = ""), dice: "falta name" },
    { caso: "sin description", romper: (f) => void delete f.claves["description"], dice: "falta description" },
    {
      caso: "sin body",
      romper: (f) => {
        delete f.claves["body"];
        f.campos = [];
      },
      dice: "falta body",
    },
    { caso: "con un tipo desconocido", romper: (f) => void (f.campos[1]!.type = "select"), dice: "tipo inválido" },
    { caso: "con un id repetido", romper: (f) => void (f.campos[2]!.id = "que-pasa"), dice: "repite el id que-pasa" },
    { caso: "con un campo sin id", romper: (f) => void delete f.campos[1]!.id, dice: "no tiene id" },
    { caso: "con un campo sin label", romper: (f) => void delete f.campos[1]!.label, dice: "no tiene label" },
    { caso: "con un label vacío", romper: (f) => void (f.campos[2]!.label = ""), dice: "no tiene label" },
    { caso: "con un markdown sin value", romper: (f) => void (f.campos[0]!.value = ""), dice: "no tiene value" },
    { caso: "con un dropdown sin opciones", romper: (f) => void (f.campos[2]!.opciones = []), dice: "no tiene opciones" },
    { caso: "con un checkboxes sin opciones", romper: (f) => void (f.campos[3]!.opciones = []), dice: "no tiene opciones" },
    { caso: "con una opción vacía", romper: (f) => void (f.campos[2]!.opciones = ["Frente", ""]), dice: "opción vacía" },
    { caso: "con una opción repetida", romper: (f) => void (f.campos[2]!.opciones = ["Frente", "Frente"]), dice: "repite una opción" },
    { caso: "con un campo sin el bloque attributes", romper: (f) => void (f.campos[1]!.atributos = false), dice: "el bloque attributes" },
    { caso: "con un markdown sin el bloque attributes", romper: (f) => void (f.campos[0]!.atributos = false), dice: "el bloque attributes" },
    {
      caso: "con solo markdown y nada para rellenar",
      romper: (f) => void (f.campos = [f.campos[0]!]),
      dice: "ningún campo para rellenar",
    },
    { caso: "con un id con espacios", romper: (f) => void (f.campos[1]!.id = "que pasa"), dice: "id con caracteres no permitidos" },
    { caso: "con un id con tildes", romper: (f) => void (f.campos[1]!.id = "qué-pasa"), dice: "id con caracteres no permitidos" },
    { caso: "con un id con puntos", romper: (f) => void (f.campos[2]!.id = "zona.uno"), dice: "id con caracteres no permitidos" },
    {
      caso: "con un dropdown con una opción que no es texto simple",
      romper: (f) => void (f.campos[2]!.formas = ["texto", "otro"]),
      dice: "opción que no es texto simple",
    },
    {
      caso: "con un dropdown con una opción escrita como label",
      romper: (f) => void (f.campos[2]!.formas = ["label", "label"]),
      dice: "opción que no es texto simple",
    },
    { caso: "con un checkboxes con una opción sin label", romper: (f) => void (f.campos[3]!.formas = ["texto"]), dice: "opción sin label" },
    { caso: "que no se pudo leer", romper: (f) => void (f.error = "labels vacío"), dice: "no se pudo leer" },
  ];

  it.each(rotos)("rechaza un formulario $caso", ({ romper, dice }) => {
    const f = buenoBase();
    romper(f);
    const problemas = problemasDeEstructura(f);
    expect(problemas.length).toBeGreaterThan(0);
    expect(problemas.join("\n")).toContain(dice);
    expect(problemas.join("\n")).toContain("memoria.yml");
  });
});

describe("formularios de issue", () => {
  const archivos = ["falla.yml", "mejora.yml", "trabajo.yml"];
  const casos = archivos.map((archivo) => ({ archivo }));
  // Las etiquetas que el repositorio usa de verdad (gh label list). Se actualiza a mano cuando se
  // crea o se borra una. Si algún día el repositorio versiona su lista, esa manda.
  const ARCHIVO_DE_ETIQUETAS = ".github/labels.yml";
  const ETIQUETAS_DEL_REPOSITORIO = [
    "accessibility",
    "bug",
    "documentation",
    "duplicate",
    "enhancement",
    "good first issue",
    "help wanted",
    "invalid",
    "question",
    "wontfix",
    "type:feature",
    "prioridad",
    "zona:frente",
    "zona:dirección",
    "zona:servicios",
    "en integración",
    "espera otra rama",
    "dependencias",
  ];
  const etiquetas = (): Set<string> =>
    new Set(
      existe(ARCHIVO_DE_ETIQUETAS)
        ? [...leer(ARCHIVO_DE_ETIQUETAS).matchAll(/^- name:\s*"?([^"\n]+?)"?\s*$/gm)].map((m) => m[1]!)
        : ETIQUETAS_DEL_REPOSITORIO,
    );

  it("la prueba cubre todos los formularios del directorio", () => {
    const hay = archivosDeFormularios().filter((n) => n !== "config.yml");
    expect(hay.sort()).toEqual([...archivos].sort());
  });

  it.each(casos)("$archivo se puede leer y está bien armado", ({ archivo }) => {
    expect(problemasDeEstructura(leerFormulario(archivo))).toEqual([]);
  });

  it.each(casos)("$archivo solo pone etiquetas que existen", ({ archivo }) => {
    const permitidas = etiquetas();
    expect(leerFormulario(archivo).labels.filter((e) => !permitidas.has(e))).toEqual([]);
  });

  it("el formulario del equipo enlaza el reparto con su dirección completa", () => {
    expect(leer(".github/ISSUE_TEMPLATE/trabajo.yml")).toContain(URL_REPARTO);
  });

  // El tipo de issue de GitHub reemplaza a las etiquetas que decían lo mismo en inglés. Los tipos
  // que existen en el repositorio (gh api graphql, repository.issueTypes) se actualizan a mano.
  const TIPOS_DEL_REPOSITORIO = ["Task", "Bug", "Feature"];
  const TIPO_DE_CADA_FORMULARIO: Record<string, string> = { "falla.yml": "Bug", "mejora.yml": "Feature", "trabajo.yml": "Task" };
  const ETIQUETAS_QUE_EL_TIPO_REEMPLAZA = ["bug", "enhancement", "type:feature"];

  it("cada formulario tiene su tipo asignado en la prueba", () => {
    expect(Object.keys(TIPO_DE_CADA_FORMULARIO).sort()).toEqual([...archivos].sort());
  });

  it.each(casos)("$archivo pone el tipo de issue que le toca, y el tipo existe", ({ archivo }) => {
    const tipo = sinComillas(leerFormulario(archivo).claves["type"] ?? "");
    expect(tipo).toBe(TIPO_DE_CADA_FORMULARIO[archivo]);
    expect(TIPOS_DEL_REPOSITORIO).toContain(tipo);
  });

  it.each(casos)("$archivo no pone las etiquetas que el tipo reemplaza", ({ archivo }) => {
    expect(leerFormulario(archivo).labels.filter((e) => ETIQUETAS_QUE_EL_TIPO_REEMPLAZA.includes(e))).toEqual([]);
  });
});

describe("sintaxis de los YAML de .github/ISSUE_TEMPLATE", () => {
  /**
   * Busca valores que un lector de YAML rechaza o entiende distinto. No reemplaza a un lector
   * completo: revisa lo que en estos archivos ya falló una vez. En un valor plano, dos puntos
   * seguidos de un espacio abren otro mapeo y un espacio antes de la almohadilla empieza un
   * comentario. Un valor entre comillas tiene que cerrarlas y una lista o un mapa de una línea
   * tiene que cerrar su corchete o su llave. El contenido de un bloque con barra vertical o mayor
   * que se saltea.
   */
  const problemasDeSintaxis = (archivo: string, texto: string): string[] => {
    const problemas: string[] = [];
    let sangriaDeBloque: number | null = null;
    texto.split("\n").forEach((linea, i) => {
      const sangria = linea.length - linea.trimStart().length;
      if (sangriaDeBloque !== null) {
        if (linea.trim() === "" || sangria > sangriaDeBloque) return;
        sangriaDeBloque = null;
      }
      if (/\t/.test(linea.slice(0, sangria))) problemas.push(`${archivo}:${i + 1} sangría con tabulador`);
      const m = /^(\s*)(- )?([A-Za-z_][\w-]*):(?: +(.*))?$/.exec(linea);
      if (!m) return;
      const valor = (m[4] ?? "").trim();
      const donde = `${archivo}:${i + 1}`;
      if (/^[|>]/.test(valor)) {
        sangriaDeBloque = m[1]!.length + (m[2] ? 2 : 0);
      } else if (valor.startsWith('"')) {
        if (valor.length < 2 || !valor.endsWith('"')) problemas.push(`${donde} comillas sin cerrar`);
      } else if (valor.startsWith("'")) {
        if (valor.length < 2 || !valor.endsWith("'")) problemas.push(`${donde} comillas sin cerrar`);
      } else if (valor.startsWith("[")) {
        if (!valor.endsWith("]")) problemas.push(`${donde} lista de una línea sin cerrar`);
      } else if (valor.startsWith("{")) {
        if (!valor.endsWith("}")) problemas.push(`${donde} mapa de una línea sin cerrar`);
      } else {
        if (/: /.test(valor) || /:$/.test(valor)) problemas.push(`${donde} dos puntos dentro de un valor plano`);
        if (/ #/.test(valor)) problemas.push(`${donde} almohadilla dentro de un valor plano`);
        if (/^[@`%*&!?]/.test(valor)) problemas.push(`${donde} un valor plano no puede empezar con ${valor[0]}`);
      }
    });
    return problemas;
  };

  it("acepta una lista de una línea con o sin comillas y rechaza la que no cierra", () => {
    expect(problemasDeSintaxis("x.yml", "labels: [bug, enhancement]")).toEqual([]);
    expect(problemasDeSintaxis("x.yml", 'labels: ["bug", "enhancement"]')).toEqual([]);
    expect(problemasDeSintaxis("x.yml", "labels: [bug, enhancement").join("\n")).toContain("sin cerrar");
  });

  it("rechaza dos puntos dentro de un valor plano", () => {
    expect(problemasDeSintaxis("x.yml", "description: Una cosa: otra").join("\n")).toContain("dos puntos");
  });

  // La lista se pide al armar los casos: si la carpeta no se puede leer, no hay casos y falla "hay archivos que revisar".
  const todos = (): string[] => {
    try {
      return archivosDeFormularios();
    } catch {
      return [];
    }
  };

  it("hay archivos que revisar", () => {
    expect(archivosDeFormularios().length).toBeGreaterThan(1);
  });

  it.each(todos().map((archivo) => ({ archivo })))("$archivo no tiene valores planos que rompan el YAML", ({ archivo }) => {
    expect(problemasDeSintaxis(archivo, leer(`.github/ISSUE_TEMPLATE/${archivo}`))).toEqual([]);
  });
});

describe("config.yml", () => {
  const enlacesDeConfig = (): { nombre: string; url: string; texto: string }[] =>
    [...config().matchAll(/name: (.+)\n\s+url: (\S+)\n\s+about: (.+)/g)].map((m) => ({
      nombre: m[1]!,
      url: m[2]!,
      texto: m[3]!,
    }));

  it("el enlace de seguridad abre el reporte privado y nombra la política, que existe", () => {
    const seguridadEnlace = enlacesDeConfig().find((e) => /seguridad/i.test(e.nombre));
    expect(seguridadEnlace).toBeDefined();
    expect(seguridadEnlace!.url).toBe(REPORTE_PRIVADO);
    expect(seguridadEnlace!.texto).toContain("SECURITY.md");
    expect(existe("SECURITY.md")).toBe(true);
  });

  it("no dice que falte el reporte privado, que está prendido", () => {
    expect(config()).not.toMatch(/no hay (un )?reporte privado/i);
  });

  it("cada enlace lleva al reporte privado, a un archivo del repositorio que existe o a una página del sitio que existe", () => {
    const enlaces = enlacesDeConfig();
    expect(enlaces.length).toBeGreaterThan(0);
    for (const e of enlaces) {
      if (e.url === REPORTE_PRIVADO) continue;
      if (e.url.startsWith(`${REPO}/blob/main/`)) {
        expect(existe(e.url.slice(`${REPO}/blob/main/`.length)), e.url).toBe(true);
      } else {
        expect(e.url.startsWith(SITIO), e.url).toBe(true);
        // Las páginas del sitio son los .html de la raíz del repositorio. La raíz sola vale.
        const pagina = e.url.slice(SITIO.length).split(/[?#]/)[0]!;
        expect(pagina, e.url).toMatch(/^[\w-]+\.html$/);
        expect(existe(pagina), e.url).toBe(true);
      }
    }
  });

  it("el correo que ofrece es el único permitido", () => {
    const correos = new Set([...config().matchAll(/[\w.+-]+@[\w.-]+\.\w+/g)].map((m) => m[0]));
    expect([...correos].filter((c) => c !== "hola@tinkazo.app")).toEqual([]);
  });
});
