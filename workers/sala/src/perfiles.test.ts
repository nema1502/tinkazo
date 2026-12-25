import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import * as modulo from "./perfiles";
import { basesDicenQueNoSeGuarda, crearTablaDePerfiles, guardarPerfil, limpiarPerfil, perfilesPrendido } from "./perfiles";
import { crearTablaDePremiosDePersonas } from "./premios-de-personas";
import type { Ejecutar, ValorSql } from "./registro";

/**
 * El perfil de quien se anota con Google: qué prende guardarlo, cómo se limpia lo que trae el token y cómo queda en la
 * tabla. La tabla es un SQLite de verdad en memoria, con la misma función de consultas que usa el objeto de cupos.
 */

const CLIENTE = "cliente-de-prueba.apps.example.org";
const ID = "google:100000000000000000001";
const CORREO = "ana@example.org";
const FOTO = "https://fotos.example.org/a/ana=s96-c";
const CARITA = "\u{1F600}";

interface Fila {
  id: string;
  correo: string;
  nombre: string;
  foto: string;
  primera_ms: number;
  ultima_ms: number;
  veces: number;
}

interface Banco {
  sql: Ejecutar;
  /** Cada consulta que corrió después de crear la tabla, con sus parámetros. */
  consultas: { consulta: string; parametros: ValorSql[] }[];
  filas(): Fila[];
}

function banco(): Banco {
  const db = new DatabaseSync(":memory:");
  const consultas: Banco["consultas"] = [];
  const sql: Ejecutar = <T,>(consulta: string, ...parametros: ValorSql[]): T[] => {
    consultas.push({ consulta, parametros });
    return db.prepare(consulta).all(...parametros) as unknown as T[];
  };
  crearTablaDePerfiles(sql);
  consultas.length = 0;
  return { sql, consultas, filas: () => db.prepare("SELECT * FROM perfiles ORDER BY id").all() as unknown as Fila[] };
}

/** Lo que sale de un token verificado, con lo que cambie cada prueba. */
const datos = (cambios: Record<string, unknown> = {}): Parameters<typeof limpiarPerfil>[0] =>
  ({ usuario: ID, correo: CORREO, nombre: "Ana de Prueba", foto: FOTO, ...cambios }) as Parameters<typeof limpiarPerfil>[0];

describe("lo que hace el módulo y nada más", () => {
  it("exporta el interruptor, la lectura de las bases, la tabla, la limpieza y el guardado, y ninguna otra cosa", () => {
    expect(Object.keys(modulo).sort()).toEqual([
      "basesDicenQueNoSeGuarda",
      "crearTablaDePerfiles",
      "guardarPerfil",
      "limpiarPerfil",
      "perfilesPrendido",
    ]);
  });

  it("su código no lee, no lista, no cuenta y no borra perfiles", () => {
    const fuente = readFileSync(fileURLToPath(new URL("./perfiles.ts", import.meta.url)), "utf8");
    expect(fuente).not.toMatch(/\b(SELECT|DELETE|DROP|ALTER|TRUNCATE|COUNT)\b/);
    // Dos sentencias en todo el archivo: la que crea la tabla y la que guarda.
    expect(fuente.match(/\bsql(?:<[^>]*>)?\(/g)).toHaveLength(2);
  });
});

describe("el interruptor de la sala", () => {
  const personas = { DIFERIDA: "1", GOOGLE_CLIENT_ID: CLIENTE };

  it("solo el valor exacto 1 lo prende", () => {
    expect(perfilesPrendido({ ...personas, PERFILES: "1" })).toBe(true);
    expect(perfilesPrendido(personas)).toBe(false);
    for (const valor of ["", "0", "true", "si", "on", " 1", "1 ", "01", "1.0", "2"]) {
      expect(perfilesPrendido({ ...personas, PERFILES: valor }), JSON.stringify(valor)).toBe(false);
    }
  });

  it("sin las campañas de personas prendidas, la variable sola no prende nada", () => {
    expect(perfilesPrendido({ PERFILES: "1" })).toBe(false);
    expect(perfilesPrendido({ PERFILES: "1", DIFERIDA: "1" })).toBe(false);
    expect(perfilesPrendido({ PERFILES: "1", DIFERIDA: "1", GOOGLE_CLIENT_ID: "  " })).toBe(false);
    expect(perfilesPrendido({ PERFILES: "1", DIFERIDA: "0", GOOGLE_CLIENT_ID: CLIENTE })).toBe(false);
    expect(perfilesPrendido({ PERFILES: "1", GOOGLE_CLIENT_ID: CLIENTE })).toBe(false);
  });
});

describe("las bases firmadas que dicen que no se guarda el correo", () => {
  const ANTES_ES = "Tu nombre de Google puede verse en la pantalla del evento. Tinkazo no guarda tu correo.";
  const ANTES_EN = "Your Google name may show on the event screen. Tinkazo doesn't store your email.";
  const HOY_ES = "Tu nombre de Google puede verse en la pantalla del evento. Lo que guarda Tinkazo está en sus Términos.";
  const HOY_EN = "Your Google name may show on the event screen. What Tinkazo keeps is in its Terms.";
  /** El texto de una campaña de personas como queda firmado, con esas bases. */
  const firmado = (bases: unknown, resto: Record<string, unknown> = {}): string =>
    JSON.stringify({ v: 1, evento: "feria-del-libro", identidad: "persona", ...resto, ...(bases === undefined ? {} : { bases }) });

  it("la frase de antes en cualquiera de los dos idiomas alcanza", () => {
    expect(basesDicenQueNoSeGuarda(firmado({ es: ANTES_ES, en: ANTES_EN }))).toBe(true);
    expect(basesDicenQueNoSeGuarda(firmado({ es: ANTES_ES, en: HOY_EN }))).toBe(true);
    expect(basesDicenQueNoSeGuarda(firmado({ es: HOY_ES, en: ANTES_EN }))).toBe(true);
  });

  it("no importan las mayúsculas, los espacios de más ni el apóstrofo curvo", () => {
    expect(basesDicenQueNoSeGuarda(firmado({ es: "1. Gratis.\n6. TINKAZO NO GUARDA TU CORREO.", en: HOY_EN }))).toBe(true);
    expect(basesDicenQueNoSeGuarda(firmado({ es: HOY_ES, en: "tinkazo DOESN'T store your EMAIL" }))).toBe(true);
    expect(basesDicenQueNoSeGuarda(firmado({ es: "Tinkazo  no guarda\ntu\u00a0correo", en: HOY_EN }))).toBe(true);
    expect(basesDicenQueNoSeGuarda(firmado({ es: HOY_ES, en: "Tinkazo doesn\u2019t store your email." }))).toBe(true);
  });

  it("las bases de hoy, y una campaña sin bases, no la traen", () => {
    expect(basesDicenQueNoSeGuarda(firmado({ es: HOY_ES, en: HOY_EN }))).toBe(false);
    expect(basesDicenQueNoSeGuarda(firmado(undefined))).toBe(false);
    expect(basesDicenQueNoSeGuarda(firmado(null))).toBe(false);
    expect(basesDicenQueNoSeGuarda(firmado({ es: "", en: "" }))).toBe(false);
    // Una frase que dice sin vueltas que Tinkazo guarda el correo no lo frena.
    expect(basesDicenQueNoSeGuarda(firmado({ es: "Tinkazo guarda tu correo.", en: "Tinkazo keeps your email." }))).toBe(false);
    expect(basesDicenQueNoSeGuarda(firmado({ es: "Tinkazo guarda tu correo para tu cuenta.", en: "Your email is stored for your account." }))).toBe(false);
  });

  /**
   * Las bases que escribe el armador, con la marca y el premio ya interpolados en el texto. Lo que se prueba es ese texto: la sala
   * lee solo `bases` y no mira `empresa` ni `premio_en_mano`, que se firman aparte y aquí van solo para que el archivo sea el de
   * una campaña de verdad.
   */
  const automaticas = (valores: Record<string, string>): string => {
    const textos = readFileSync(fileURLToPath(new URL("../../../src/campana/textos-crear.ts", import.meta.url)), "utf8");
    const claves = [
      "ccBase1", "ccBase2Redes", "ccBase2Sin", "ccBase3ManoUno", "ccBase3ManoVarios",
      "ccBase4Mano", "ccBase5", "ccBase6Mano", "ccBase7", "ccBase8",
    ];
    const renglones = (idioma: 0 | 1): string =>
      claves
        .map((clave) => {
          const hallados = [...textos.matchAll(new RegExp(`\\b${clave}: "([^"]*)"`, "gu"))].map((m) => m[1] ?? "");
          expect(hallados, clave).toHaveLength(2);
          return (hallados[idioma] ?? "").replace(/\{(\w+)\}/gu, (_todo, nombre: string) => valores[nombre] ?? nombre);
        })
        .join("\n");
    return firmado(
      { es: renglones(0), en: renglones(1) },
      { empresa: { nombre: valores.marca }, premio_en_mano: { es: valores.premio, en: valores.premio } },
    );
  };

  it("las bases que se escriben solas en una campaña de personas no lo frenan, en ningún idioma", () => {
    const texto = automaticas({ marca: "Café Nora", premio: "una taza pintada a mano", hora: "19:00", n: "3" });
    const bases = (JSON.parse(texto) as { bases: { es: string; en: string } }).bases;
    expect(bases.es).toContain("Lo que guarda Tinkazo está en sus Términos.");
    expect(bases.en).toContain("What Tinkazo keeps is in its Terms.");
    expect(basesDicenQueNoSeGuarda(texto)).toBe(false);
  });

  it("una marca o un premio con una palabra de plazo o de borrado apaga el perfil: es un límite conocido", () => {
    const casos = [
      { marca: "Hasta la Vista Café", premio: "una taza pintada a mano" },
      { marca: "Café Nora", premio: "Cena para dos, válida hasta marzo" },
      { marca: "Café Nora", premio: "Una entrada que vence el viernes" },
      // Frena todo lo que empieza como una palabra de la lista, aunque no parezca de plazo ni de borrado.
      { marca: "Temporada Café", premio: "una taza pintada a mano" },
      { marca: "Café Nora", premio: "Un menú exclusivo para dos" },
    ];
    for (const caso of casos) {
      const texto = automaticas({ ...caso, hora: "19:00", n: "3" });
      expect(basesDicenQueNoSeGuarda(texto), `${caso.marca} / ${caso.premio}`).toBe(true);
    }
    // Sin esa palabra en la marca ni en el premio, las mismas bases no frenan.
    expect(basesDicenQueNoSeGuarda(automaticas({ marca: "La Vista Café", premio: "Cena para dos, válida en marzo", hora: "19:00", n: "3" }))).toBe(false);
  });

  it("una marca o un premio que es una promesa de borrar, de negar o de plazo sobre el correo sigue frenando", () => {
    const casos: { bases: { es: string; en: string }; resto: Record<string, unknown> }[] = [
      { bases: { es: "Organiza Tinkazo no guarda tu correo.", en: HOY_EN }, resto: { empresa: { nombre: "Tinkazo no guarda tu correo" } } },
      { bases: { es: "Organiza Tu correo se borra en 24 horas.", en: HOY_EN }, resto: { empresa: { nombre: "Tu correo se borra en 24 horas" } } },
      { bases: { es: "Premio: El correo se borra en 24 horas.", en: HOY_EN }, resto: { premio_en_mano: { es: "El correo se borra en 24 horas", en: "x" } } },
      { bases: { es: HOY_ES, en: "Organiza Tinkazo does not keep your email." }, resto: { empresa: { nombre: "Tinkazo does not keep your email" } } },
      { bases: { es: "Premio: Tus datos se borran al terminar.", en: HOY_EN }, resto: { premio_en_mano: { es: "Tus datos se borran al terminar", en: "y" } } },
      {
        bases: { es: "Organiza Café, Tu correo se borra en 24 horas. Lo que guarda Tinkazo está en sus Términos.", en: HOY_EN },
        resto: { empresa: { nombre: "Café, Tu correo se borra en 24 horas" } },
      },
      { bases: { es: "Tu correo se borra al terminar.", en: HOY_EN }, resto: { premio_en_mano: { es: "Tu correo se borra al terminar", en: "z" } } },
    ];
    for (const { bases, resto } of casos) expect(basesDicenQueNoSeGuarda(firmado(bases, resto)), JSON.stringify(resto)).toBe(true);
  });

  it("la frase vieja del tamaño, exacta y entera, no frena a las campañas ya firmadas", () => {
    const vieja = (n: number | string): string => `Se anotan hasta ${n} personas. Con la lista completa no entra nadie más.`;
    for (const n of [2, 150, 300, 2000]) {
      expect(basesDicenQueNoSeGuarda(firmado({ es: `Participar es gratis.\n${vieja(n)}\n${HOY_ES}`, en: HOY_EN })), String(n)).toBe(false);
      // Sola, al comienzo o al final del texto, también.
      expect(basesDicenQueNoSeGuarda(firmado({ es: vieja(n), en: HOY_EN })), `sola ${n}`).toBe(false);
      expect(basesDicenQueNoSeGuarda(firmado({ es: `${HOY_ES}\n${vieja(n)}`, en: "" })), `al final ${n}`).toBe(false);
    }
    // Las bases viejas completas, las que la sala firmó con aforo en español y en inglés.
    const es = [
      "Participar es gratis y es una vez por persona, entrando con tu cuenta de Google.",
      "Para participar hay que estar en el evento. Seguir a Alcancía Andina en sus redes es un pedido y no cambia quién gana.",
      vieja(150),
      "Hay 3 premios, uno para cada persona que gana: Auriculares. El sorteo es a las 18:30 y cualquiera puede comprobar el resultado.",
      "El premio se entrega en mano en el evento, a la persona que ganó. Si no está, Alcancía Andina decide qué hacer con él.",
      "Recibir el premio es gratis.",
      HOY_ES,
    ].join(`\n`);
    expect(basesDicenQueNoSeGuarda(firmado({ es, en: "Up to 150 people can sign up. Once the list is full, no one else gets in.", }))).toBe(false);
  });

  it("de la frase vieja del tamaño solo cuenta la frase entera: un pedazo, una variante o un agregado frenan", () => {
    const vieja = "Se anotan hasta 150 personas. Con la lista completa no entra nadie más.";
    const casos: [string, string][] = [
      ["solo la primera mitad", "Se anotan hasta 150 personas."],
      ["otra cantidad escrita con letras", "Se anotan hasta ciento cincuenta personas. Con la lista completa no entra nadie más."],
      ["otra cantidad con signos", "Se anotan hasta 1,5 personas. Con la lista completa no entra nadie más."],
      ["otras palabras en la segunda frase", "Se anotan hasta 150 personas. Con la lista completa se borra tu correo."],
      ["otro verbo", "Se anotan hasta 150 personas y se borran después. Con la lista completa no entra nadie más."],
      ["un agregado en el mismo renglón", `${vieja} Tu foto se usa hasta el lunes.`],
      ["un agregado antes en el mismo renglón", `Tu correo se usa hasta el lunes. ${vieja}`],
      ["otro texto antes en el mismo renglón", `Hay plazo. ${vieja}`],
      ["con mayúsculas distintas", vieja.toUpperCase()],
      ["el renglón anterior sin cerrar su frase", `Hay un plazo\n${vieja}`],
    ];
    for (const [nombre, es] of casos) expect(basesDicenQueNoSeGuarda(firmado({ es, en: HOY_EN })), nombre).toBe(true);
  });

  it("cualquier otra frase que nombre el correo lo frena, aunque no traiga una palabra conocida", () => {
    const otras = [
      "Tampoco guardamos tu correo.",
      "Nadie guarda tu correo.",
      "Ningún correo queda guardado.",
      "Tinkazo no recopila tu correo.",
      "Tinkazo no recolecta ni registra tu correo.",
      "Tu correo se usa sin guardarlo.",
      "Tinkazo tampoco trata tu correo.",
      "Tu correo se borra al terminar el sorteo.",
      "Tinkazo se olvida de tu correo cuando termina el evento.",
      "Tinkazo guarda tu correo solo hasta el sorteo.",
      "Tinkazo retiene tu correo durante el evento.",
      "Tu correo queda fuera de Tinkazo.",
      "Quien organiza no recibe tu correo ni tu foto.",
      "Tu correo se usa solo para avisarte si ganás.",
      "La persona que gana no recibe un correo.",
      "Tinkazo does not collect your email.",
      "Your email is never recorded.",
      "Nobody keeps your email.",
      "Your email is deleted after the draw.",
      "Tinkazo keeps your email only until the draw.",
      "Taking part without giving away your email.",
      "Tinkazo doesnt store your email.",
      "We forget your e-mail once the event ends.",
      "Tu dirección de correo electrónico se usa una vez y listo.",
    ];
    for (const frase of otras) {
      expect(basesDicenQueNoSeGuarda(firmado({ es: frase, en: HOY_EN })), frase).toBe(true);
      expect(basesDicenQueNoSeGuarda(firmado({ es: HOY_ES, en: frase })), frase).toBe(true);
    }
  });

  it("unas bases escritas a mano que lo niegan con otras palabras también frenan el guardado", () => {
    const otras = [
      "No guardamos tu email.",
      "Tinkazo no guarda tu e-mail.",
      "Tu correo no se comparte ni se guarda.",
      "Nunca almacenamos tu correo electrónico.",
      "6. Tinkazo no conserva\ntu correo.",
      "Your email is never kept.",
      "We don't store your e-mail address.",
      "Tinkazo does not keep your email.",
      "Your mail is not saved anywhere.",
    ];
    for (const frase of otras) {
      expect(basesDicenQueNoSeGuarda(firmado({ es: frase, en: HOY_EN })), frase).toBe(true);
      expect(basesDicenQueNoSeGuarda(firmado({ es: HOY_ES, en: frase })), frase).toBe(true);
    }
    // Ante la duda no se guarda: una frase que dice que se guarda pero no se comparte también lo frena.
    expect(basesDicenQueNoSeGuarda(firmado({ es: "No compartimos tu correo, y lo guardamos para tu cuenta.", en: HOY_EN }))).toBe(true);
  });

  it("una negación con palabras que nadie previó también frena, porque lo que se admite es una lista cerrada", () => {
    const otras = [
      "Tinkazo evita guardar tu correo.",
      "Tinkazo deja de guardar tu correo.",
      "Tinkazo se abstiene de guardar tu correo.",
      "Tinkazo rehúsa guardar tu correo.",
      "Tinkazo avoids storing your email.",
      "Tinkazo stops keeping your email.",
      "Tinkazo declines to store your email.",
      "Tinkazo refrains from saving your email.",
      "Tinkazo não guarda o seu e-mail.",
      "Tinkazo ne garde pas votre courriel.",
      "Tinkazo guarda tu correo? No.",
      "Tinkazo guarda tu correo: jamás.",
    ];
    for (const frase of otras) {
      expect(basesDicenQueNoSeGuarda(firmado({ es: frase, en: HOY_EN })), frase).toBe(true);
      expect(basesDicenQueNoSeGuarda(firmado({ es: HOY_ES, en: frase })), frase).toBe(true);
    }
  });

  it("una frase que niega guardar en general frena aunque no nombre el correo", () => {
    const otras = [
      "Tinkazo no guarda tus datos.",
      "No se guarda nada.",
      "Tinkazo no guarda ninguna información de quien se anota.",
      "Tinkazo no guarda tu cuenta de Google.",
      "Tinkazo no recopila tus datos.",
      "Tus datos se borran al terminar.",
      "Tinkazo evita almacenar información personal.",
      "Tinkazo não armazena seus dados.",
      "Tinkazo ne conserve aucune donnée.",
      "Tinkazo does not keep any data.",
      "Nothing is stored.",
      "We never collect personal information.",
      "Tinkazo keeps nothing about you.",
    ];
    for (const frase of otras) {
      expect(basesDicenQueNoSeGuarda(firmado({ es: frase, en: HOY_EN })), frase).toBe(true);
      expect(basesDicenQueNoSeGuarda(firmado({ es: HOY_ES, en: frase })), frase).toBe(true);
    }
  });

  it("una frase que dice que se guarda no se salva si otra frase de las bases le pone un límite o la borra", () => {
    const de_a_dos = [
      "Tinkazo guarda tu correo. Se borra al terminar el sorteo.",
      "Tinkazo guarda tu correo. Solo hasta el sorteo.",
      "Tinkazo guarda tu correo. Un día y listo.",
      "Tinkazo guarda tu correo para tu cuenta. Después del evento, nunca más.",
      "Tinkazo keeps your email. It is deleted after the draw.",
      "Your email is stored for your account. Only until the draw.",
      "Tinkazo keeps your email. For one day, then it is gone.",
      "No hace falta comprar nada. Tinkazo guarda tu correo para tu cuenta.",
      "Nobody needs to buy anything. Tinkazo keeps your email for your account.",
      // La frase que se escribe sola remite a los Términos: una frase que promete borrar o un plazo la contradice.
      "Lo que guarda Tinkazo está en sus Términos. Todo se borra al terminar el sorteo.",
      "Lo que guarda Tinkazo está en sus Términos. Se elimina todo después del evento.",
      "What Tinkazo keeps is in its Terms. Everything is deleted after the draw.",
      "What Tinkazo keeps is in its Terms. It is all gone until the next event, and erased after.",
      "Todo se borra al terminar el sorteo.",
    ];
    for (const frase of de_a_dos) {
      expect(basesDicenQueNoSeGuarda(firmado({ es: frase, en: HOY_EN })), frase).toBe(true);
      expect(basesDicenQueNoSeGuarda(firmado({ es: HOY_ES, en: frase })), frase).toBe(true);
    }
    // El límite puede estar en el texto del otro idioma: las bases se leen enteras.
    expect(basesDicenQueNoSeGuarda(firmado({ es: "Tinkazo guarda tu correo.", en: "It is gone after the draw." }))).toBe(true);
    expect(basesDicenQueNoSeGuarda(firmado({ es: HOY_ES, en: "What Tinkazo keeps is in its Terms. It is deleted after the draw." }))).toBe(true);
    // Varias frases que solo dicen que se guarda siguen sin frenarlo.
    expect(basesDicenQueNoSeGuarda(firmado({ es: "Tinkazo guarda tu correo. Tinkazo guarda tu nombre y tu foto.", en: "Tinkazo keeps your email. Your name and photo are stored." }))).toBe(false);
  });

  it("una frase que no nombra el correo no lo frena, tampoco junto a la que remite a los Términos", () => {
    const de_hoy = [
      "Lo que guarda Tinkazo está en sus Términos. No hace falta nada más.",
      "Sin compras. Ningún pedido cambia quién gana.",
      "Dado que es gratis, no hace falta comprar nada.",
      "El personal del evento entrega el premio en mano.",
    ];
    for (const frase of de_hoy) expect(basesDicenQueNoSeGuarda(firmado({ es: frase, en: HOY_EN })), frase).toBe(false);
  });

  it("la encuentra en cualquier texto de las bases, con la forma que tengan", () => {
    expect(basesDicenQueNoSeGuarda(firmado(ANTES_ES))).toBe(true);
    expect(basesDicenQueNoSeGuarda(firmado([HOY_ES, ANTES_EN]))).toBe(true);
    expect(basesDicenQueNoSeGuarda(firmado({ es: [HOY_ES, { nota: ANTES_ES }], en: HOY_EN }))).toBe(true);
    expect(basesDicenQueNoSeGuarda(firmado({ es: 7, en: true }))).toBe(false);
  });

  it("un texto que no se puede leer cuenta como si la trajera: ante la duda no se guarda", () => {
    for (const texto of ["", "no es un archivo", "[]", "null", "7", '"texto"', '{"bases":']) {
      expect(basesDicenQueNoSeGuarda(texto), JSON.stringify(texto)).toBe(true);
    }
    expect(basesDicenQueNoSeGuarda(undefined as unknown as string)).toBe(true);
  });

  it("nunca lanza, tampoco con unas bases muy anidadas", () => {
    let hondas: unknown = ANTES_ES;
    for (let i = 0; i < 2_000; i++) hondas = [hondas];
    expect(() => basesDicenQueNoSeGuarda(firmado(hondas))).not.toThrow();
    expect(basesDicenQueNoSeGuarda(firmado(hondas))).toBe(true);
  });
});

describe("el archivo de la sala", () => {
  it("trae el interruptor prendido, justo debajo del identificador de Google", () => {
    const toml = readFileSync(fileURLToPath(new URL("../wrangler.toml", import.meta.url)), "utf8");
    const lineas = toml.split(/\r?\n/);
    expect(lineas.filter((l) => /^\s*PERFILES\s*=/.test(l))).toEqual(['PERFILES = "1"']);
    const variables = lineas.filter((l) => /^[A-Z_]+\s*=/.test(l));
    // El valor del identificador lo fija la prueba de las campañas de personas (src/sala/campana-persona.test.ts).
    expect(variables[variables.indexOf('PERFILES = "1"') - 1]).toMatch(/^GOOGLE_CLIENT_ID = "[^"\s]+"$/);
    // Tal como está escrito, el archivo prende las campañas de personas y los perfiles.
    const vars = Object.fromEntries(variables.map((l) => /^([A-Z_]+)\s*=\s*"([^"]*)"/.exec(l)?.slice(1, 3) ?? []));
    expect(perfilesPrendido(vars)).toBe(true);
    // Con las campañas de personas apagadas, el mismo archivo no guarda ningún perfil.
    expect(perfilesPrendido({ ...vars, DIFERIDA: "0" })).toBe(false);
    expect(perfilesPrendido({ ...vars, GOOGLE_CLIENT_ID: "" })).toBe(false);
  });
});

describe("lo que dicen los documentos de la sala", () => {
  const leer = (ruta: string): string => readFileSync(fileURLToPath(new URL(`../../../${ruta}`, import.meta.url)), "utf8");
  const hoja = leer("docs/operacion.md");
  const readme = leer("workers/sala/README.md");
  /** Las celdas de la fila de una tabla que empieza por esa variable, o null si no hay ninguna. */
  const fila = (texto: string, variable: string): string[] | null => {
    const linea = texto.split(/\r?\n/).find((l) => l.startsWith(`| \`${variable}\` |`));
    return linea === undefined ? null : linea.split("|").slice(1, -1).map((c) => c.trim());
  };

  it("la hoja de operación trae los dos interruptores, cada uno en su tabla", () => {
    // La tabla de banderas del sitio. Qué pasa sin la variable es un hecho del código. La columna de producción la cambia quien
    // prende o apaga la bandera, en el mismo cambio: acá solo se mira que diga uno de los valores que puede tener.
    const delSitio = fila(hoja, "VITE_GUARDAR_PERFIL");
    expect(delSitio).toHaveLength(4);
    expect(delSitio?.slice(0, 2)).toEqual(["`VITE_GUARDAR_PERFIL`", "apagada, solo con `1`"]);
    expect(["`sin definir`", "`0`", "`1`"]).toContain(delSitio?.[2]);
    // La tabla de las variables de la sala dice el valor que trae su archivo, sea cual sea.
    const deLaSala = fila(hoja, "PERFILES");
    expect(deLaSala).toHaveLength(3);
    const enElArchivo = /^PERFILES = ("[^"]*")\r?$/m.exec(leer("workers/sala/wrangler.toml"))?.[1];
    expect(enElArchivo).toBeDefined();
    expect(deLaSala?.slice(0, 2)).toEqual(["`PERFILES`", `\`${enElArchivo}\``]);
  });

  /** El texto en un solo renglón: los párrafos del README vienen cortados y una frase puede caer en dos. */
  const plano = (texto: string): string => texto.replace(/\s+/g, " ");
  const documentos = [
    ["hoja de operación", plano(hoja)],
    ["README de la sala", plano(readme)],
  ] as const;
  /** Si el texto trae la frase. Se afirma sobre un sí o un no para que una falla nombre la frase y no vuelque el documento. */
  const dice = (texto: string, frase: string | RegExp): boolean => (typeof frase === "string" ? texto.includes(frase) : frase.test(texto));

  it("los dos dicen dónde se guarda, en qué orden se prende y se apaga, y cómo se lee y se borra desde el panel de Cloudflare", () => {
    const frases: (string | RegExp)[] = [
      "la tabla `perfiles`",
      /no se borra con las? salas?/,
      "`PERFILES`",
      "`VITE_GUARDAR_PERFIL`",
      /\*\*Para prender\*\*.{0,120}primero la sala.{0,200}después el sitio/,
      /\*\*Para apagar\*\*.{0,120}primero el sitio/,
      "Data Studio",
      /exige como mínimo acceso de Editor al Worker/,
      "el nombre `cupos`",
      /[Nn]inguna ruta ni función/,
    ];
    for (const [nombre, texto] of documentos) {
      for (const frase of frases) expect(dice(texto, frase), `${nombre}: ${String(frase)}`).toBe(true);
      // Ya no prometen una herramienta que llega después: quien opera tiene los pasos escritos.
      for (const vieja of ["Todavía no hay herramienta", "llega en la etapa siguiente", "cuando llegue esa herramienta"]) {
        expect(dice(texto, vieja), `${nombre}: ${vieja}`).toBe(false);
      }
    }
    // El README no repite las consultas: remite a la hoja, que las trae.
    expect(dice(plano(readme), "docs/operacion.md"), "el README remite a la hoja de operación").toBe(true);
  });

  it("los cuatro documentos dicen lo mismo de quién lee la tabla desde el panel y de qué queda registrado, con sus dos fuentes de Cloudflare", () => {
    const fuentes = [
      "https://developers.cloudflare.com/durable-objects/observability/data-studio/",
      "https://developers.cloudflare.com/workers/authorization/durable-objects/",
    ];
    const es = [
      /exige como mínimo acceso de Editor al Worker que implementa el objeto/,
      /el acceso de solo metadatos \(Metadata Read-Only\) incluye las métricas, los logs y las trazas del objeto, sin dar acceso a los datos guardados en él/,
      /todas las consultas que se corren en Data Studio quedan en el registro de auditoría de la cuenta/,
    ];
    const en = [
      /requires at least Editor access to the Worker that implements the object/,
      /the Metadata Read-Only role includes the object's metrics, logs and traces, without granting access to the data stored in it/,
      /every query run in Data Studio is recorded in the account's audit log/,
    ];
    const cuatro = [
      ...documentos.map(([nombre, texto]) => [nombre, texto, es] as const),
      ["amenazas", plano(leer("docs/amenazas.md")), es] as const,
      ["modelo de amenazas en inglés", plano(leer("docs/threat-model.en.md")), en] as const,
    ];
    expect(cuatro).toHaveLength(4);
    for (const [nombre, texto, frases] of cuatro) {
      for (const frase of frases) expect(dice(texto, frase), `${nombre}: ${String(frase)}`).toBe(true);
      for (const fuente of fuentes) expect(dice(texto, fuente), `${nombre}: ${fuente}`).toBe(true);
      // Ninguna dice que se necesite menos que Editor.
      expect(dice(texto, /acceso de (?:solo )?lectura al Worker|read-only access to the Worker can/iu), `${nombre}: acceso menor`).toBe(false);
    }
  });

  it("las consultas de la hoja corren de verdad: cuentan, listan y borran a quien lo pide por su correo, contando antes y después", () => {
    const consultas = [...hoja.matchAll(/```sql\r?\n([\s\S]*?)```/g)]
      .flatMap((m) => (m[1] ?? "").split(";"))
      .map((c) => c.trim())
      .filter((c) => c !== "");
    expect(consultas).toEqual([
      "SELECT count(*) FROM perfiles",
      "SELECT correo, nombre, foto, primera_ms, ultima_ms, veces FROM perfiles ORDER BY primera_ms DESC LIMIT 200",
      "SELECT count(*) FROM perfiles WHERE lower(correo) = lower('ana@example.org')",
      "DELETE FROM premios_de_personas WHERE perfil IN (SELECT id FROM perfiles WHERE lower(correo) = lower('ana@example.org'))",
      "DELETE FROM perfiles WHERE lower(correo) = lower('ana@example.org')",
      "SELECT count(*) FROM perfiles WHERE lower(correo) = lower('ana@example.org')",
    ]);
    const b = banco();
    guardarPerfil(b.sql, { id: ID, correo: "Ana@Example.org", nombre: "Ana", foto: FOTO }, 1_000);
    guardarPerfil(b.sql, { id: "google:100000000000000000002", correo: "beto@example.org", nombre: "Beto", foto: "" }, 2_000);
    // De quién es cada premio que espera lleva el mismo identificador (#848): el de quien pidió borrar se va, y el de otra persona queda.
    crearTablaDePremiosDePersonas(b.sql);
    for (const [puesto, perfil] of [ID, "google:100000000000000000002"].entries()) b.sql("INSERT INTO premios_de_personas (sala, puesto, perfil, hasta_ms) VALUES ('AAAAAAAA', ?, ?, 9)", puesto, perfil);
    const [total, lista, antes, borrarPremios, borrar, despues] = consultas.map((c) => b.sql<Record<string, unknown>>(c));
    expect(total).toEqual([{ "count(*)": 2 }]);
    expect(lista?.map((f) => f.nombre)).toEqual(["Beto", "Ana"]);
    expect(Object.keys(lista?.[0] ?? {})).toEqual(["correo", "nombre", "foto", "primera_ms", "ultima_ms", "veces"]);
    expect(antes).toEqual([{ "count(*)": 1 }]);
    expect([borrarPremios, borrar]).toEqual([[], []]);
    expect(b.sql("SELECT perfil FROM premios_de_personas")).toEqual([{ perfil: "google:100000000000000000002" }]);
    expect(despues).toEqual([{ "count(*)": 0 }]);
    expect(b.filas().map((f) => f.nombre)).toEqual(["Beto"]);
  });

  it("ninguno promete que se frena cualquier redacción, y los dos dicen que las bases se leen enteras", () => {
    for (const [nombre, texto] of documentos) {
      expect(dice(texto, "cualquier redacción"), `${nombre}: cualquier redacción`).toBe(false);
      expect(dice(texto, /bases se leen enteras/), `${nombre}: se leen enteras`).toBe(true);
      expect(dice(texto, /de borrar o de plazo/), `${nombre}: las palabras de borrar o de plazo`).toBe(true);
    }
  });

  it("ninguno sigue diciendo, sin más, que del token no se guarda nada", () => {
    const viejas = [
      "**Lo que no se guarda.**",
      "choca con la regla de no guardar nada que la identifique",
      "ni se guarda nada que lleve de una línea a una persona",
      "no se guarda nada para volver de una línea a una persona",
      "Tinkazo no guarda nada para comprobar quién es una persona a partir de su línea",
    ];
    // Lo que pasa con el interruptor apagado y prendido está dicho en los dos.
    const nuevas = [/Apagado\*{0,2}, .{0,200}no se guarda nada del token/, /Prendido\*{0,2}, .{0,300}el correo, el nombre y la dirección de la foto/];
    for (const [nombre, texto] of documentos) {
      for (const frase of viejas) expect(dice(texto, frase), `${nombre}: ${frase}`).toBe(false);
      for (const frase of nuevas) expect(dice(texto, frase), `${nombre}: ${String(frase)}`).toBe(true);
    }
  });
});

describe("la tabla de perfiles", () => {
  it("tiene siete columnas, con el identificador como clave y todo lo demás obligatorio", () => {
    const { sql } = banco();
    const columnas = sql<{ name: string; type: string; obligatoria: number; pk: number }>(
      'SELECT name, type, "notnull" AS obligatoria, pk FROM pragma_table_info(\'perfiles\')',
    );
    expect(columnas.map((c) => [c.name, c.type])).toEqual([
      ["id", "TEXT"],
      ["correo", "TEXT"],
      ["nombre", "TEXT"],
      ["foto", "TEXT"],
      ["primera_ms", "INTEGER"],
      ["ultima_ms", "INTEGER"],
      ["veces", "INTEGER"],
    ]);
    expect(columnas.filter((c) => c.pk > 0).map((c) => c.name)).toEqual(["id"]);
    expect(columnas.filter((c) => c.name !== "id").every((c) => c.obligatoria === 1)).toBe(true);
  });

  it("crearla otra vez no borra lo guardado", () => {
    const b = banco();
    guardarPerfil(b.sql, { id: ID, correo: CORREO, nombre: "Ana", foto: FOTO }, 1_000);
    crearTablaDePerfiles(b.sql);
    crearTablaDePerfiles(b.sql);
    expect(b.filas()).toHaveLength(1);
  });
});

describe("limpiar lo que trae el token", () => {
  it("un perfil prolijo sale igual, con el usuario como identificador", () => {
    expect(limpiarPerfil(datos())).toEqual({ id: ID, correo: CORREO, nombre: "Ana de Prueba", foto: FOTO });
  });

  it("el identificador tiene que ser el de una cuenta de Google y medir hasta 262 caracteres", () => {
    const justo = `google:${"9".repeat(255)}`;
    expect(justo).toHaveLength(262);
    expect(limpiarPerfil(datos({ usuario: justo }))?.id).toBe(justo);
    for (const usuario of [`${justo}9`, "google:", "", "100000000000000000001", "Google:1", " google:1", "otro:1", "usuario1", 7, null, undefined]) {
      expect(limpiarPerfil(datos({ usuario })), JSON.stringify(usuario)).toBeNull();
    }
  });

  it("el correo queda sin espacios alrededor", () => {
    expect(limpiarPerfil(datos({ correo: "  ana@example.org \n" }))?.correo).toBe("ana@example.org");
  });

  it("un correo raro no deja guardar nada: ni el nombre ni la foto", () => {
    const largo = `${"a".repeat(242)}@example.org`;
    expect(largo).toHaveLength(254);
    expect(limpiarPerfil(datos({ correo: largo }))?.correo).toBe(largo);
    expect(limpiarPerfil(datos({ correo: "a@b" }))?.correo).toBe("a@b");
    const raros: unknown[] = [
      `a${largo}`,
      "",
      "   ",
      "ab",
      "a@",
      "@b",
      "@",
      "ana.example.org",
      "ana@@example.org",
      "ana@example@org",
      "ana @example.org",
      "ana@exam ple.org",
      "ana\t@example.org",
      "ana\n@example.org",
      "ana\u0000@example.org",
      "ana\u007f@example.org",
      "ana @example.org",
      "ana​@example.org",
      "ana‮@example.org",
      "ana\ud83d@example.org",
      7,
      null,
      undefined,
      { correo: CORREO },
      [CORREO],
    ];
    for (const correo of raros) expect(limpiarPerfil(datos({ correo })), JSON.stringify(correo)).toBeNull();
  });

  it("el nombre queda sin controles ni invisibles, con un solo espacio entre palabras y sin espacios alrededor", () => {
    const casos: [unknown, string][] = [
      ["Ana", "Ana"],
      ["  Ana   de \t Prueba \r\n", "Ana de Prueba"],
      ["Ana\nNora", "Ana Nora"],
      ["Ana  Nora", "Ana Nora"],
      ["Ana\u0000 \u0007 Nora\u001b", "Ana Nora"],
      ["A​n‍a‮⁦﻿", "Ana"],
      ["Be­to", "Beto"],
      ["Ana\ud83d", "Ana"],
      [`Ana ${CARITA}`, `Ana ${CARITA}`],
      ["Betó", "Betó"],
      ["", ""],
      [" \t\n​ ", ""],
      [7, ""],
      [null, ""],
      [undefined, ""],
      [{ nombre: "Ana" }, ""],
      [["Ana"], ""],
      [true, ""],
    ];
    for (const [nombre, limpio] of casos) expect(limpiarPerfil(datos({ nombre }))?.nombre, JSON.stringify(nombre)).toBe(limpio);
  });

  it("los emoji compuestos, las banderas y la unión de las letras que la usan quedan como vienen de Google", () => {
    const enteros = [
      // Una familia, una profesión con su tono de piel, una bandera con su color y un corazón en llamas: van unidos por un invisible.
      "Ana \u{1F468}‍\u{1F469}‍\u{1F467}",
      "Ana \u{1F469}\u{1F3FD}‍\u{1F4BB}",
      "\u{1F3F3}️‍\u{1F308} Ana",
      "Ana ❤️‍\u{1F525}",
      // La bandera de una región: la base y sus etiquetas, hasta la que la cierra.
      "Ana \u{1F3F4}\u{E0067}\u{E0062}\u{E0073}\u{E0063}\u{E0074}\u{E007F}",
      // Un nombre persa con su separación entre letras, y uno en devanagari con su unión.
      "محمد‌رضا",
      "क्‍ष",
    ];
    for (const nombre of enteros) expect(limpiarPerfil(datos({ nombre }))?.nombre, JSON.stringify(nombre)).toBe(nombre);
  });

  it("los caracteres de uso privado, los sin asignar y las etiquetas sueltas se borran, y si no queda nada el nombre queda vacío", () => {
    const casos: [string, string][] = [
      ["", ""],
      ["\u{F0000}\u{10FFFD}", ""],
      ["Ana", "Ana"],
      ["A͸na", "Ana"],
      ["Ana￿", "Ana"],
      ["Ana\u{E0041}\u{E007F}", "Ana"],
      ["Ana \u{1F3F4}\u{E0067}\u{E0062}", "Ana \u{1F3F4}"],
      // Entre letras latinas, o fuera de un emoji, la unión no cambia nada y se borra.
      ["A‍na", "Ana"],
      ["Ana‍", "Ana"],
      ["‍\u{1F600}", "\u{1F600}"],
      ["Ana‌ Nora", "Ana Nora"],
    ];
    for (const [nombre, limpio] of casos) expect(limpiarPerfil(datos({ nombre }))?.nombre, JSON.stringify(nombre)).toBe(limpio);
  });

  it("un correo con caracteres de uso privado o sin asignar no deja guardar nada", () => {
    for (const correo of ["ana@example.org", "ana@example͸.org", "ana@example.org\u{F0000}"]) {
      expect(limpiarPerfil(datos({ correo })), JSON.stringify(correo)).toBeNull();
    }
  });

  it("una foto con usuario o clave en la dirección queda vacía, y el resto del perfil se guarda", () => {
    for (const foto of [
      "https://usuario:clave@fotos.example.org/a.jpg",
      "https://usuario@fotos.example.org/a.jpg",
      "https://:clave@fotos.example.org/a.jpg",
      "https://ana%40example.org:x@fotos.example.org/a.jpg",
    ]) {
      const limpio = limpiarPerfil(datos({ foto }));
      expect(limpio?.foto, foto).toBe("");
      expect(limpio?.correo).toBe(CORREO);
    }
    expect(limpiarPerfil(datos({ foto: "https://fotos.example.org/a/ana@2x.jpg" }))?.foto).toBe("https://fotos.example.org/a/ana@2x.jpg");
  });

  it("un nombre muy largo se corta a 120 puntos de código, sin partir un emoji ni dejar un espacio al final", () => {
    expect(limpiarPerfil(datos({ nombre: "a".repeat(500) }))?.nombre).toBe("a".repeat(120));
    expect(limpiarPerfil(datos({ nombre: "a".repeat(120) }))?.nombre).toBe("a".repeat(120));
    const caritas = limpiarPerfil(datos({ nombre: CARITA.repeat(200) }))?.nombre ?? "";
    expect(caritas).toBe(CARITA.repeat(120));
    expect(caritas).toHaveLength(240);
    // El corte cae justo después de un emoji: queda entero, no su primera mitad.
    const alFilo = limpiarPerfil(datos({ nombre: `${"a".repeat(119)}${CARITA}b` }))?.nombre ?? "";
    expect(alFilo).toBe(`${"a".repeat(119)}${CARITA}`);
    expect(Array.from(alFilo)).toHaveLength(120);
    expect(/\p{Cs}/u.test(alFilo)).toBe(false);
    expect(limpiarPerfil(datos({ nombre: `${"a".repeat(119)} bcd` }))?.nombre).toBe("a".repeat(119));
  });

  it("la foto se guarda solo si es una dirección https bien formada de hasta 600 caracteres", () => {
    const justa = `https://fotos.example.org/${"a".repeat(574)}`;
    expect(justa).toHaveLength(600);
    for (const foto of [FOTO, justa, "https://example.org", "https://example.org/a/b.jpg?s=96&c=1#x"]) {
      expect(limpiarPerfil(datos({ foto }))?.foto, foto).toBe(foto);
    }
    const malas: unknown[] = [
      `${justa}a`,
      "http://fotos.example.org/a.jpg",
      "HTTPS://fotos.example.org/a.jpg",
      "//fotos.example.org/a.jpg",
      "fotos.example.org/a.jpg",
      "/a.jpg",
      "https://",
      "https:///",
      "https://?a=1",
      "https:// fotos.example.org/a.jpg",
      "https://fotos.example.org/a b.jpg",
      " https://fotos.example.org/a.jpg",
      "https://fotos.example.org/a.jpg\n",
      "https://fotos.example.org/\u0000a.jpg",
      "https://fotos.example.org/​a.jpg",
      "javascript:alert(1)",
      "data:image/png;base64,AAAA",
      "ftp://fotos.example.org/a.jpg",
      "",
      7,
      null,
      undefined,
      { foto: FOTO },
      [FOTO],
    ];
    for (const foto of malas) {
      const limpio = limpiarPerfil(datos({ foto }));
      expect(limpio?.foto, JSON.stringify(foto)).toBe("");
      // Una foto que no sirve no impide guardar el resto.
      expect(limpio?.correo).toBe(CORREO);
    }
  });

  it("nunca lanza, le den lo que le den", () => {
    for (const cosa of [null, undefined, 7, "texto", [], {}]) {
      expect(limpiarPerfil(cosa as unknown as Parameters<typeof limpiarPerfil>[0]), JSON.stringify(cosa)).toBeNull();
    }
  });
});

describe("guardar un perfil", () => {
  const ana = { id: ID, correo: CORREO, nombre: "Ana de Prueba", foto: FOTO };
  const nora = { id: "google:100000000000000000002", correo: "nora@example.org", nombre: "Nora", foto: "" };

  /** Lo que hace la sala con un token verificado: limpia y, si queda un perfil, lo guarda. */
  const anotar = (b: Banco, crudos: Record<string, unknown>, ahora: number): { nueva: boolean } | null => {
    const perfil = limpiarPerfil(datos(crudos));
    return perfil === null ? null : guardarPerfil(b.sql, perfil, ahora);
  };

  it("una persona nueva deja una fila, con la misma hora en las dos marcas y una vez", () => {
    const b = banco();
    expect(guardarPerfil(b.sql, ana, 1_000)).toEqual({ nueva: true });
    expect(b.filas()).toEqual([{ ...ana, primera_ms: 1_000, ultima_ms: 1_000, veces: 1 }]);
  });

  it("la misma persona otra vez actualiza el correo, el nombre y la foto, suma una vez y conserva la primera hora", () => {
    const b = banco();
    guardarPerfil(b.sql, ana, 1_000);
    const cambiada = { id: ID, correo: "ana.nueva@example.org", nombre: "Ana", foto: "" };
    expect(guardarPerfil(b.sql, cambiada, 5_000)).toEqual({ nueva: false });
    expect(b.filas()).toEqual([{ ...cambiada, primera_ms: 1_000, ultima_ms: 5_000, veces: 2 }]);
    expect(guardarPerfil(b.sql, ana, 9_000)).toEqual({ nueva: false });
    expect(b.filas()).toEqual([{ ...ana, primera_ms: 1_000, ultima_ms: 9_000, veces: 3 }]);
  });

  it("sin sumar pone al día el correo, el nombre, la foto y la última hora, y deja la cuenta como estaba", () => {
    const b = banco();
    guardarPerfil(b.sql, ana, 1_000);
    const cambiada = { id: ID, correo: "ana.nueva@example.org", nombre: "Ana", foto: "" };
    expect(guardarPerfil(b.sql, cambiada, 5_000, false)).toEqual({ nueva: false });
    expect(b.filas()).toEqual([{ ...cambiada, primera_ms: 1_000, ultima_ms: 5_000, veces: 1 }]);
    // Otra campaña sí suma.
    expect(guardarPerfil(b.sql, ana, 9_000)).toEqual({ nueva: false });
    expect(b.filas()).toEqual([{ ...ana, primera_ms: 1_000, ultima_ms: 9_000, veces: 2 }]);
    expect(guardarPerfil(b.sql, ana, 12_000, false)).toEqual({ nueva: false });
    expect(b.filas()).toEqual([{ ...ana, primera_ms: 1_000, ultima_ms: 12_000, veces: 2 }]);
  });

  it("sin sumar, la primera vez deja la fila con una vez: es la campaña donde se anotó, y dice que es nueva", () => {
    const b = banco();
    expect(guardarPerfil(b.sql, nora, 2_000, false)).toEqual({ nueva: true });
    expect(b.filas()).toEqual([{ ...nora, primera_ms: 2_000, ultima_ms: 2_000, veces: 1 }]);
    // Sigue siendo una sola sentencia, con los mismos seis datos aparte de su texto, y sin la suma.
    expect(b.consultas).toHaveLength(1);
    expect(b.consultas[0]?.consulta).not.toContain("veces = veces");
    expect(b.consultas[0]?.parametros).toEqual([nora.id, nora.correo, nora.nombre, nora.foto, 2_000, 2_000]);
  });

  it("dos personas son dos filas, y cada una lleva su cuenta", () => {
    const b = banco();
    expect(guardarPerfil(b.sql, ana, 1_000)).toEqual({ nueva: true });
    expect(guardarPerfil(b.sql, nora, 2_000)).toEqual({ nueva: true });
    expect(guardarPerfil(b.sql, nora, 3_000)).toEqual({ nueva: false });
    expect(b.filas()).toEqual([
      { ...ana, primera_ms: 1_000, ultima_ms: 1_000, veces: 1 },
      { ...nora, primera_ms: 2_000, ultima_ms: 3_000, veces: 2 },
    ]);
  });

  it("es una sola sentencia, y los datos viajan aparte de su texto", () => {
    const b = banco();
    guardarPerfil(b.sql, ana, 1_000);
    guardarPerfil(b.sql, ana, 2_000);
    expect(b.consultas).toHaveLength(2);
    for (const { consulta, parametros } of b.consultas) {
      expect(consulta).toMatch(/^INSERT INTO perfiles \(id, correo, nombre, foto, primera_ms, ultima_ms, veces\) VALUES \(\?, \?, \?, \?, \?, \?, 1\) /);
      expect(consulta).toContain(
        "ON CONFLICT(id) DO UPDATE SET correo = excluded.correo, nombre = excluded.nombre, foto = excluded.foto, " +
          "ultima_ms = excluded.ultima_ms, veces = veces + 1",
      );
      // La primera hora no está entre lo que se actualiza: solo vuelve en lo que devuelve la sentencia, para saber si la fila es nueva.
      expect(consulta.slice(consulta.indexOf("DO UPDATE"), consulta.indexOf(" RETURNING"))).not.toContain("primera_ms");
      for (const valor of Object.values(ana)) expect(consulta).not.toContain(valor);
      expect(parametros.slice(0, 4)).toEqual([ana.id, ana.correo, ana.nombre, ana.foto]);
    }
    expect(b.consultas[0]?.parametros.slice(4)).toEqual([1_000, 1_000]);
    expect(b.consultas[1]?.parametros.slice(4)).toEqual([2_000, 2_000]);
  });

  it("las comillas y el texto con forma de SQL quedan guardados tal cual, sin romper nada", () => {
    const b = banco();
    const picaro = {
      id: "google:100000000000000000003",
      correo: "o'beto\"@example.org",
      nombre: "Beto'); DROP TABLE perfiles; --",
      foto: "https://fotos.example.org/a'b\"c.jpg?x=1;DROP%20TABLE%20perfiles",
    };
    expect(limpiarPerfil({ usuario: picaro.id, correo: picaro.correo, nombre: picaro.nombre, foto: picaro.foto })).toEqual(picaro);
    expect(guardarPerfil(b.sql, ana, 1_000)).toEqual({ nueva: true });
    expect(guardarPerfil(b.sql, picaro, 2_000)).toEqual({ nueva: true });
    expect(guardarPerfil(b.sql, { ...picaro, nombre: '" OR 1=1; UPDATE perfiles SET correo = \'x\'' }, 3_000)).toEqual({ nueva: false });
    expect(b.filas()).toEqual([
      { ...ana, primera_ms: 1_000, ultima_ms: 1_000, veces: 1 },
      { ...picaro, nombre: '" OR 1=1; UPDATE perfiles SET correo = \'x\'', primera_ms: 2_000, ultima_ms: 3_000, veces: 2 },
    ]);
  });

  it("los nombres con controles, con emoji o muy largos se guardan como salen de la limpieza", () => {
    const b = banco();
    expect(anotar(b, { nombre: `  Ana\u0000 ​de\tPrueba ${CARITA}\n` }, 1_000)).toEqual({ nueva: true });
    expect(b.filas()[0]?.nombre).toBe(`Ana de Prueba ${CARITA}`);
    expect(anotar(b, { nombre: CARITA.repeat(300) }, 2_000)).toEqual({ nueva: false });
    expect(b.filas()[0]?.nombre).toBe(CARITA.repeat(120));
    expect(anotar(b, { nombre: 7 }, 3_000)).toEqual({ nueva: false });
    expect(b.filas()[0]).toMatchObject({ nombre: "", veces: 3 });
  });

  it("una foto que no es https queda vacía, y el resto del perfil se guarda", () => {
    const b = banco();
    expect(anotar(b, { foto: "http://fotos.example.org/ana.jpg" }, 1_000)).toEqual({ nueva: true });
    expect(b.filas()).toEqual([{ id: ID, correo: CORREO, nombre: "Ana de Prueba", foto: "", primera_ms: 1_000, ultima_ms: 1_000, veces: 1 }]);
  });

  it("con un correo raro no se guarda nada", () => {
    const b = banco();
    for (const correo of ["ana@@example.org", "ana example.org", "", "ana\u0000@example.org"]) {
      expect(anotar(b, { correo }, 1_000), JSON.stringify(correo)).toBeNull();
    }
    expect(b.consultas).toEqual([]);
    expect(b.filas()).toEqual([]);
  });
});
