import { readFileSync, readdirSync, statSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { rutaDeVercel } from "../../scripts/lib/politica-de-guiones.mjs";
import { PAGINAS_DE_HOY, comoDireccion, esDeMarca, esReservada, motivoDe, otras, paraBuscar, proponer, seLee } from "./reglas";

describe("lo que alguien escribe, como dirección", () => {
  it.each([
    ["DevFest La Paz", "devfest-la-paz"],
    ["Peña Ñandú", "pena-nandu"],
    ["  ¡Café del Centro!  ", "cafe-del-centro"],
    ["cumple--de__Ana", "cumple-de-ana"],
    ["3M Bolivia", "3m-bolivia"],
    ["🎉🎉", ""],
    ["ÁÉÍÓÚ", "aeiou"],
  ])("%s es %s", (escrito, dir) => expect(comoDireccion(escrito)).toBe(dir));

  it("una larga se acorta por palabra entera, y primero se van las de relleno", () => {
    expect(proponer("Panadería y Pastelería Santa Rosa del Centro")).toBe("panaderia-pasteleria-santa");
    expect(proponer("Feria de Ciencias del Colegio San Juan")).toBe("feria-ciencias-colegio-san");
    expect(proponer("a".repeat(60))).toHaveLength(30);
    expect(proponer("Feria de ciencias")).toBe("feria-de-ciencias");
  });

  it("con o sin guion, con cero o con o, es la misma: nadie se queda con una que se lee como la de otro", () => {
    for (const x of ["dev-fest", "de-v-fest"]) expect(paraBuscar(x)).toBe(paraBuscar("devfest"));
    expect(paraBuscar("expo-10")).toBe(paraBuscar("expolo"));
    expect(paraBuscar("feria")).not.toBe(paraBuscar("ferias"));
  });
});

describe("las que no se pueden elegir", () => {
  it("ninguna página de hoy, ni sus carpetas, ni lo que nombra vercel.json: si nace una, esta prueba la pide", () => {
    const vercel = JSON.parse(readFileSync("vercel.json", "utf8")) as { redirects: { source: string }[]; rewrites: { source: string; destination: string }[]; headers: { source: string }[] };
    const sin = (f: string): string => f.replace(/\.[a-z0-9]+$/i, "");
    const delSitio = [
      ...readdirSync(".").filter((f) => f.endsWith(".html")).map(sin),
      ...readdirSync("public").map((f) => (statSync(`public/${f}`).isDirectory() ? f : sin(f))),
      ...readdirSync(".").filter((f) => statSync(f).isDirectory() && ["prueba", "en", "blog"].includes(f)),
      ...vercel.redirects.flatMap((r) => /\(([^)]*)\)/.exec(r.source)?.[1]?.split("|") ?? [r.source.slice(1).split("/")[0]!.replace(/\..*$/, "")]),
      ...vercel.rewrites.filter((r) => !r.source.startsWith("/:nombre")).map((r) => r.source.split("/")[1] as string),
      // Las carpetas que nombran las cabeceras: /juegos/(.*) o /(mundos|figuras)/(.*). La regla de todas las páginas no nombra ninguna.
      ...vercel.headers.flatMap((r) => (/^\/\(?([a-z0-9|-]+)\)?(?:[/.]|$)/.exec(r.source)?.[1] ?? "").split("|")).filter(Boolean),
      "assets", "banderas", "errores",
    ];
    // Las de una o dos letras (`c`, `n`) no llegan al mínimo.
    const faltan = [...new Set(delSitio)].filter((p) => p.length > 2 && motivoDe(p) === null);
    expect(faltan, "hay que sumarlas a PAGINAS_DE_HOY en src/nombre/reglas.ts").toEqual([]);
    for (const p of PAGINAS_DE_HOY) expect(seLee(p), p).toBe(false);
  });

  it("cada página del sitio abre la suya también sin .html, y no la que dice que ahí no hay ningún evento", () => {
    const { redirects } = JSON.parse(readFileSync("vercel.json", "utf8")) as { redirects: { source: string; destination: string }[] };
    const sin = new Set(redirects.filter((r) => r.destination === "/:pagina.html").flatMap((r) => /\(([^)]*)\)/.exec(r.source)?.[1]?.split("|") ?? []));
    // `c`, `n` y `vivo` son las de los enlaces, que se abren con lo que llevan.
    const paginas = readdirSync(".").filter((f) => f.endsWith(".html")).map((f) => f.slice(0, -5)).filter((p) => !["index", "c", "n", "vivo"].includes(p));
    expect(paginas.filter((p) => !sin.has(p))).toEqual([]);
  });

  it("la reescritura de los nombres va última y no toca un archivo, una carpeta ni un enlace corto", () => {
    const vercel = JSON.parse(readFileSync("vercel.json", "utf8")) as { rewrites: { source: string; destination: string }[] };
    expect(vercel.rewrites.at(-1)).toEqual({ source: "/:nombre([^/.]+)", destination: "/n.html" });
    const llega = (ruta: string): boolean => vercel.rewrites.filter((r) => r.source.startsWith("/:nombre")).some((r) => r.destination === "/n.html" && rutaDeVercel(r.source).test(ruta));
    for (const no of ["/precios.html", "/c/Ab3dE6gH", "/blog/luma", "/en/blog", "/assets/a.js", "/", "/favicon.ico"]) expect(llega(no), no).toBe(false);
    // Con la barra del final, o con el punto que le queda pegado en un mensaje, es la misma dirección.
    for (const si of ["/devfest", "/devfest/", "/devfest.", "/Pe%C3%B1a"]) expect(llega(si), si).toBe(true);
  });

  it("lo que suena a premio falso o a insulto no se da ni abre, con guion, pegado o con cifras", () => {
    const enganos = ["tu-premio", "tupremio", "reclama-tu-premio", "cobra-tu-bono", "retiratupremio", "reclama-premio", "reclama-el-premio", "reclama-aqui-premio", "cobra-premio", "cobra-el-bono", "reclama-regalo", "premio-gratis", "premi0-gratis", "regalos-gratis", "dinero-gratis", "plata-gratis",
      "has-ganado", "felicidades-ganaste", "felicidadesganaste", "ganaste-hoy", "ganaste100", "eres-el-ganador", "usted-gano", "gana-plata", "gana-dinero-2026", "duplica-tu-plata",
      "verifica-tu-cuenta", "you-won-a-prize", "you-are-the-winner", "claim-your-prize", "your-reward", "free-money", "freemoney", "free-gift", "win-cash", "usdt-gratis"];
    const insultos = ["concha-de-tu-madre", "conchatumadre", "chupala", "muerete", "kill-yourself", "putazo", "tetona", "cagada", "cagon", "estupidos", "idiotas", "imbeciles", "orgia", "esto-sucks"];
    for (const x of [...enganos, ...insultos]) {
      expect(motivoDe(x), x).toBe("no");
      expect(seLee(x), x).toBe(false);
    }
  });

  it("y los nombres de todos los días que se les parecen, sí", () => {
    for (const x of ["premios-de-la-feria", "gran-sorteo-de-premios", "instituto-premios", "institutopremios", "tu-regalo-ideal", "sorteo-gratis", "entrada-gratis", "cafe-gratis",
      "gana-stellar", "expo-ganadera", "club-ganadero", "premio-mayor", "sorteo-oficial-del-club", "gana-platanos", "free-hugs", "free-entry", "you-wonder", "win-cashew",
      "concha-y-toro", "la-conchita", "sucre-fest", "suculentas", "feria-cero-basura", "show-de-payasos", "moron-2026", "jerk-chicken", "hormigas-culonas", "kermesse-su-premia",
      "estupendos", "caganet-navidad", "cagayan", "cobra-kai", "retiro-de-jovenes", "intercambio-de-regalos", "entrega-de-premios"]) expect(motivoDe(x), x).toBeNull();
  });

  it("las que se van a usar y las que dan a entender que del otro lado está Tinkazo, también escritas de otra forma", () => {
    for (const x of ["premio", "cupon", "ganaste", "oficial", "login", "prec-ios", "prem1o", "tinkazo", "t1nkaz0", "tinkazo-premios", "soporte-tinkazo", "tin-kazo"]) expect(motivoDe(x), x).toBe("no");
    expect(esReservada("devfest")).toBe(false);
  });

  it("las de comprobar un sorteo son de Tinkazo: nadie arma con ellas un evento que se haga pasar", () => {
    for (const n of ["comprobar", "comprobante", "verificacion", "verificar", "verify"]) expect(motivoDe(n), n).not.toBeNull();
  });

  it("los bancos, las telefónicas, los entes públicos y las marcas grandes no se dan solos", () => {
    for (const x of ["banco-tal", "bancotal-premios", "b4nco-tal", "bnb", "premios-bnb", "entel", "premios-3ntel", "ministerio-de-salud", "whatsapp-premios", "visa", "v1sa", "mis-whatsapp5", "viva", "google"]) expect(motivoDe(x), x).toBe("marca");
    // Y las que son una palabra de todos los días dentro de otra cosa, sí.
    for (const x of ["viva-la-musica", "sol-de-mayo", "union-de-vecinos", "devfest", "bandas-en-vivo-2026", "cafe-del-centro", "abanico"]) expect(motivoDe(x), x).toBeNull();
    expect(esDeMarca("feria-de-la-union")).toBe(false);
  });

  it("pegadas a otra palabra también, y sin llevarse por delante a las que se parecen", () => {
    for (const x of ["premiosentel", "entelbolivia", "tigosorteos", "sorteostigo", "premiosbnb", "bcpbolivia", "mibancotal", "premiosvisa", "whatsappregalos", "premios3ntel", "promosbanco"]) expect(motivoDe(x), x).toBe("marca");
    for (const x of ["contigo", "gente-linda", "somos-gente", "club-nba", "antigona", "amigos-del-barrio", "cafe-contigo", "clubdelibros", "previa-de-abril"]) expect(motivoDe(x), x).toBeNull();
  });

  it("partidas o pegadas con otra palabra también, y las de todos los días que las traen adentro, no", () => {
    for (const x of ["gestorapublica", "gestora-bolivia", "gestorabolivia", "serecibolivia", "senadobolivia", "senado-de-bolivia", "policeboliviana", "mi-ban-co", "minuevobanco", "tarjetavisa", "cuentavisa", "yape", "yape-premios"]) expect(motivoDe(x), x).toBe("marca");
    // Dos palabras de todos los días que al juntarse arman una de esas, con guion o sin él.
    for (const x of ["mascotas-en-adopcion", "mascotasenadopcion", "cursos-en-adobe", "gestor-ambiental", "gestorambiental", "poli-cerrado", "ese-recinto", "comunidad-autogestora", "disenado-bolivia"]) expect(motivoDe(x), x).toBeNull();
    for (const x of ["amazonico", "expo-amazonica", "investigo", "yo-investigo", "en-telares", "arte-en-telas", "urban-coffee", "esteban-cordero", "club-ancon", "bien-disenado", "se-recibe", "se-recicla", "cogestora-cultural", "nos-avisa"]) expect(motivoDe(x), x).toBeNull();
  });

  it("Gestora, Senado, SERECI, Police y Yape pegadas a un número o a una palabra de gancho tampoco se dan", () => {
    for (const x of ["gestorapremios", "premiosgestora", "gestora2026", "gestora10", "gestorapagos", "bonogestora", "rentagestora", "gestoraoficial", "premios-de-la-gestora", "gestoralapaz", "g3stora-pagos"]) expect(motivoDe(x), x).toBe("marca");
    for (const x of ["senadopremios", "premiossenado", "senado2026", "elsenado", "bonodelsenado", "serecipagos", "sereci2026", "pagosereci", "policepay", "policeprizes", "police2026"]) expect(motivoDe(x), x).toBe("marca");
    for (const x of ["yapepremios", "premiosyape", "yapebolivia", "sorteosyape", "yapeoficial", "yape2026", "yape10", "y4pe10", "miyape", "ganaconyape", "fiesta-yapepremios-hoy"]) expect(motivoDe(x), x).toBe("marca");
    // Lo de todos los días, también cuando al juntarse queda un número o un gancho cerca.
    for (const x of ["premios-en-adopcion", "pagos-en-adobe", "bono-disenado", "ensenado", "ensenado-2026", "lo-ensenado-en-bolivia", "poli-cerrado-2026", "sorteo-poli-centro", "gestorambiental2026", "autogestora-bolivia", "premio-se-recibe", "ese-recinto-2026"]) expect(motivoDe(x), x).toBeNull();
    for (const x of ["ya-pedimos", "ya-perdimos-2026", "ya-pegamos", "guayape", "yapeyu", "la-yapa"]) expect(motivoDe(x), x).toBeNull();
  });

  it("un nombre conocido que trae una palabra fea adentro se puede elegir y abre", () => {
    for (const dir of ["cono-sur", "encuentro-cono-sur", "hackathon-cono-sur-2026", "stellar-cono-sur", "cono-norte", "nigeria-day", "shiitake", "cum-laude", "pussycat", "paja-brava", "chupa-chups"]) {
      expect([motivoDe(dir), seLee(dir)], dir).toEqual([null, true]);
    }
    // La palabra suelta sigue afuera, y una fea al lado de un nombre conocido también.
    for (const dir of ["cono", "cum", "paja", "puta-cono-sur", "cono-sur-mierda", "nigeria-nazi", "cum-laude-cum"]) expect(motivoDe(dir), dir).toBe("no");
    // Escrita de corrido es la misma dirección, y abre. Al elegirla de corrido sigue el filtro de siempre.
    for (const dir of ["nigeriaday", "fiestanigeria", "pussycatdolls", "tallershiitake", "nigeria2026"]) expect([motivoDe(dir), seLee(dir)], dir).toEqual(["no", true]);
    for (const dir of ["nigerianazi", "putaconosur", "conosurmierda", "niger", "pussy"]) expect(seLee(dir), dir).toBe(false);
    // Las que ofrecen plata o un premio siguen afuera: esa regla cuida a quien abre.
    for (const dir of ["taller-ganar-dinero", "aprende-a-ganar-dinero", "tu-bono-navideno", "tu-premio-maya", "ganaste-fest", "free-gift-wrapping"]) expect(motivoDe(dir), dir).toBe("no");
  });

  it("una mala palabra contesta lo mismo que una ocupada", () => {
    expect(motivoDe("fiesta-de-mierda")).toBe("no");
    expect(motivoDe("p-u-t-a")).toBe("no");
    expect(motivoDe("vergara")).toBeNull();
  });

  it("de 3 a 30, con una letra al principio o un número que se lee como nombre", () => {
    expect(motivoDe("ab")).toBe("corta");
    expect(motivoDe("a-b")).toBe("corta");
    expect(motivoDe("2026")).toBe("letra");
    expect(motivoDe("4k7m2q9")).toBe("letra");
    expect(motivoDe("3m-bolivia")).toBeNull();
    expect(motivoDe("15-de-abril")).toBeNull();
  });

  it("al abrir se vuelve a mirar: una guardada a la fuerza no abre, y la de una marca se busca para saber si se dio", () => {
    for (const x of ["precios", "tinkazo-premios", "ab", ""]) expect(seLee(x), x).toBe(false);
    for (const x of ["devfest", "dev-fest", "3mbolivia", "banco-tal"]) expect(seLee(x), x).toBe(true);
  });
});

describe("cuando está ocupada", () => {
  it("ofrece dos que se arman acá: con el país y con el año, enteras para poder dictarlas", () => {
    expect(otras("feria-san-juan", "America/La_Paz", 2026)).toEqual(["feria-san-juan-bolivia", "feria-san-juan-2026"]);
    expect(otras("navidad-en-el-barrio", "America/La_Paz", 2026)).toEqual(["navidad-en-el-barrio-bolivia", "navidad-en-el-barrio-2026"]);
    expect(otras("devfest", "America/La_Paz", 2026)).toEqual(["devfest-bolivia", "devfest-2026"]);
    expect(otras("devfest", "Asia/Tokyo", 2026)).toEqual(["devfest-2026", "devfest-en-vivo"]);
    for (const o of otras("a".repeat(28), "America/La_Paz", 2026)) expect(o.length).toBeLessThanOrEqual(30);
  });

  it("a un nombre largo también le ofrece dos: se acorta por palabra entera, y una sola palabra no se corta", () => {
    expect(otras("panaderia-y-pasteleria-santa", "America/La_Paz", 2026)).toEqual(["panaderia-pasteleria-bolivia", "panaderia-pasteleria-2026"]);
    expect(otras("feria-ciencias-colegio-san", "America/La_Paz", 2026)).toEqual(["feria-ciencias-colegio-bolivia", "feria-ciencias-colegio-2026"]);
    // Entre las que entran enteras y las acortadas, primero las enteras.
    expect(otras("campeonato-de-cueca-2ro", "America/La_Paz", 2026)).toEqual(["campeonato-de-cueca-2ro-2026", "campeonato-cueca-2ro-bolivia"]);
    expect(otras("a".repeat(28), "America/La_Paz", 2026)).toEqual([]);
  });
});
