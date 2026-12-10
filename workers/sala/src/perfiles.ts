/**
 * El perfil de quien se anota con Google en una campaña de personas: su correo, su nombre y la dirección de su foto de
 * perfil, tal como los trae el token que la sala ya verificó. Es un registro de esa persona y no una cuenta: ninguna ruta deja
 * entrar con él. Vive en la tabla `perfiles` del objeto de cupos, que no se borra con las salas: por eso dura más que la sala
 * donde se anotó.
 *
 * Nace apagado y pide dos permisos a la vez. Uno es de la sala: la variable `PERFILES` en "1", con las campañas de personas
 * prendidas. El otro viaja en cada pedido: el celular manda `perfil: true` solo si su página mostró los textos que dicen que
 * se guarda. Sin los dos no se guarda nada. Una campaña de cuentas nunca guarda un perfil. Tampoco una campaña de personas
 * cuyas bases firmadas dicen que Tinkazo no guarda el correo (`basesDicenQueNoSeGuarda`): se arman así las de antes de que
 * existiera el perfil, y lo firmado no se contradice.
 *
 * Este archivo solo decide si está prendido, lee las bases firmadas, limpia y guarda. No tiene ninguna función que lea,
 * liste, cuente ni borre perfiles, y ninguna ruta de la sala los devuelve. No depende de Cloudflare: se prueba en Node con
 * un SQLite en memoria.
 */
import { personasPrendido } from "./personas";
import type { VariablesDePersonas } from "./personas";
import type { Ejecutar } from "./registro";

/** La variable del Worker que prende guardar el perfil. */
export interface VariablesDePerfiles {
  /** Solo con "1", y con las campañas de personas prendidas, la sala guarda el perfil de quien se anota. Por defecto "0". */
  PERFILES?: string;
}

/** Si la sala guarda perfiles: la variable en "1" exacto y las campañas de personas prendidas. Falta una cosa y no guarda. */
export function perfilesPrendido(env: VariablesDePerfiles & VariablesDePersonas): boolean {
  return env.PERFILES === "1" && personasPrendido(env);
}

/**
 * Cómo se leen las frases de las bases, ya en minúsculas. Una frase habla de lo que se guarda si nombra el correo, si trae un
 * verbo de guardar o de juntar datos, o si nombra los datos de la persona, en español, en inglés, en portugués o en francés.
 * Una frase así frena el guardado salvo que esté hecha entera con las palabras de `SE_ADMITE`, una lista cerrada con la que
 * solo se puede decir que Tinkazo guarda (Tinkazo guarda tu correo para tu cuenta, your email is stored for your account,
 * lo que guarda Tinkazo está en sus Términos). Si nombra el correo, además tiene que traer un verbo de guardar. No se busca
 * una lista de las formas de negarlo ni de ponerle un límite: cualquier otra palabra en esa frase la frena (no, tampoco,
 * evita, deja de, se abstiene, avoids, stops, solo hasta, se borra), también en unas bases escritas a mano. Lo que pasa
 * con las demás frases de las bases lo dice `frenanElCorreo`. Ante la duda vale más no guardar: también frena una frase que
 * nombra el correo para otra cosa (tu correo se usa solo para avisarte). Unas bases que no hablan de lo que se guarda no lo
 * frenan.
 */
const CORREO = /correo|e-?mail|mail|electr[oó]nic|courriel/u;
const GUARDAR =
  /(?:^|[^\p{L}\p{N}])(?:guard|almacen|conserv|stor|keep|kept|sav|retain|recopil|recolect|collect|armazen|gard|enregistr|stock)/u;
const DATOS = /(?:^|[^\p{L}\p{N}])(?:dato|dados(?![\p{L}\p{N}])|data|donn[eé]e|informaci|informa[cç][aã]o|information|perfil|profil)/u;
/** Las únicas palabras con que una frase que habla de lo que se guarda no lo frena. Ninguna niega ni pone un límite. */
const SE_ADMITE = new Set(
  (
    "tinkazo guarda guardamos guardan guardar guardará guardaremos guardado guardada guardados guardadas almacena almacenamos " +
    "almacenado almacenados conserva conservamos conservado conservados se queda quedan está están es son el la los las lo " +
    "que de del en para y con su sus tu tus correo correos electrónico dirección nombre foto cuenta google perfil datos " +
    "términos we keep keeps kept store stores stored save saves saved is are will be it your its the what in for and with " +
    "of email e-mail mail address name photo picture account profile data terms"
  ).split(" "),
);
/** Las palabras que solas, en una frase aparte, dan vuelta a la anterior (Tinkazo guarda tu correo? No). */
const SOLO_NIEGA = new Set("no nunca jamás jamas ni nada not never nor nothing none nope non não nao".split(" "));

/** Un texto para comparar: en minúsculas, con el apóstrofo recto y un solo espacio entre palabras. */
const paraComparar = (texto: string): string => texto.toLowerCase().replace(/[\u2018\u2019\u02bc]/gu, "'").replace(/\s+/gu, " ");

/** Las palabras de una frase ya comparable: e-mail y doesn't quedan enteras, sin los signos de los bordes. */
const palabras = (dicho: string): string[] =>
  dicho
    .split(/[^\p{L}\p{N}'-]+/u)
    .map((palabra) => palabra.replace(/^['-]+|['-]+$/gu, ""))
    .filter((palabra) => palabra.length > 0);

/**
 * La frase que se escribe sola en las bases de una campaña de personas, en sus dos idiomas, ya en palabras: no dice qué se
 * guarda, remite a los Términos. Es la única frase sobre lo que se guarda que convive con frases de cualquier otra cosa.
 */
const REMITE_A_LOS_TERMINOS = new Set(["lo que guarda tinkazo está en sus términos", "what tinkazo keeps is in its terms"]);
/**
 * Las palabras de borrar o de plazo, en los cuatro idiomas, al comienzo de una palabra. Una sola fuera de la marca y del
 * premio frena el guardado, hable o no esa frase del correo: contradice lo que dice la pantalla. Es una lista, y no una lista
 * cerrada: después de la frase que remite a los Términos, una promesa de borrar escrita sin ninguna de estas palabras no se
 * detecta. Las frases fijas que se escriben solas no usan ninguna.
 */
const BORRA_O_PLAZO = new RegExp(
  "(?:^|[^\\p{L}\\p{N}])(?:" +
    [
      "borr", "elimin", "suprim", "destru", "descart", "purg", "olvid", "anonim", "expir", "caduc", "venc", "hasta", "durante",
      "mientras", "tempor", "delet", "eras", "remov", "destroy", "discard", "forget", "forgot", "anonym", "until", "till",
      "during", "while", "apag", "exclu", "até", "efface", "oubli", "jusqu", "pendant",
    ].join("|") +
    ")",
  "u",
);

/**
 * Si las bases frenan el guardado. Se leen enteras: todos sus textos, en todos sus idiomas, cortados en frases en cada punto
 * o signo de cierre y no en los saltos de línea (una frase partida en dos renglones sigue siendo una). Frenan si una frase es
 * una negación suelta, si una frase habla de lo que se guarda sin decir solo que Tinkazo lo guarda (ver `CORREO`), o si
 * aparece una palabra de borrar o de plazo (`BORRA_O_PLAZO`). Y si una frase dice con sus palabras que Tinkazo guarda, y no es
 * la que remite a los Términos, todas las demás frases de las bases tienen que estar hechas con las palabras de `SE_ADMITE`:
 * una frase de otra cosa podría ponerle un límite sin nombrar el correo (Tinkazo guarda tu correo. Solo un día.).
 */
function frenanElCorreo(textos: readonly string[]): boolean {
  const frases = textos
    .flatMap((texto) => texto.split(/[.!?]+/u))
    .map((frase) => {
      const dicho = paraComparar(frase);
      return { dicho, suyas: palabras(dicho) };
    });
  let diceQueGuardaConSusPalabras = false;
  for (const { dicho, suyas } of frases) {
    if (suyas.length > 0 && suyas.every((palabra) => SOLO_NIEGA.has(palabra))) return true;
    if (BORRA_O_PLAZO.test(dicho)) return true;
    const nombraElCorreo = CORREO.test(dicho);
    const hablaDeGuardar = GUARDAR.test(dicho);
    if (!nombraElCorreo && !hablaDeGuardar && !DATOS.test(dicho)) continue;
    const soloDiceQueSeGuarda = suyas.every((palabra) => SE_ADMITE.has(palabra)) && (!nombraElCorreo || hablaDeGuardar);
    if (!soloDiceQueSeGuarda) return true;
    if (!REMITE_A_LOS_TERMINOS.has(suyas.join(" "))) diceQueGuardaConSusPalabras = true;
  }
  return diceQueGuardaConSusPalabras && !frases.every(({ suyas }) => suyas.every((palabra) => SE_ADMITE.has(palabra)));
}

/** Las palabras de negar, sueltas o pegadas a un verbo (doesn't), para juzgar un valor leído solo. */
const NEGACION =
  /(?:^|[^\p{L}\p{N}])(?:no|nunca|jam[aá]s|ni|nada|tampoco|nadie|ningun[ao]?s?|ning[uú]n|not|never|nor|nothing|none|nobody|neither|n[aã]o|nao|jamais|rien|aucun[e]?)(?![\p{L}\p{N}])|n't/u;

/** El valor que se pone en lugar de la marca o del premio: una palabra que no está en ninguna de las listas de arriba. */
const NEUTRA = "valor";
/** Un valor más corto que esto no se aparta: una marca de una o dos letras (no, se, s) borraría palabras ajenas. */
const LARGO_MINIMO = 3;

/**
 * Si un valor, leído solo, es una frase sobre los datos: nombra el correo o los datos de la persona y además borra, pone un
 * plazo, niega o guarda (Tu correo se borra en 24 horas, Tinkazo no guarda tu correo). Un nombre como Datos Bolivia (datos,
 * sin borrar) o Hasta la Vista Café (plazo, sin correo) no lo es.
 */
function esFraseSobreLosDatos(valor: string): boolean {
  const dicho = paraComparar(valor);
  const nombraLosDatos = CORREO.test(dicho) || DATOS.test(dicho);
  return nombraLosDatos && (BORRA_O_PLAZO.test(dicho) || NEGACION.test(dicho) || GUARDAR.test(dicho));
}

/** Todos los textos de un valor del archivo firmado, sea uno solo o uno por idioma. La pila evita suponer una forma. */
function textosDe(valor: unknown): string[] {
  const hallados: string[] = [];
  const pendientes: unknown[] = [valor];
  while (pendientes.length > 0) {
    const parte = pendientes.pop();
    if (typeof parte === "string") {
      hallados.push(parte);
    } else if (typeof parte === "object" && parte !== null) {
      for (const interior of Object.values(parte)) pendientes.push(interior);
    }
  }
  return hallados;
}

/**
 * La marca y el premio en mano son datos que el armador interpola en las bases, no frases sobre lo que se guarda. Se apartan
 * antes de leerlas para que un nombre como Datos Bolivia o un premio válido hasta marzo no apague el perfil, con tres
 * cuidados. Un valor que leído solo ya es una frase sobre los datos no se aparta (`esFraseSobreLosDatos`). Se aparta por
 * palabra completa y sin importar mayúsculas, nunca por pedazos de otra palabra, y no si tiene menos de `LARGO_MINIMO`
 * letras. Y las frases fijas del armador (`REMITE_A_LOS_TERMINOS`) se dejan como están. Lo apartado se reemplaza por una
 * palabra neutra y no por un espacio, para que no se junten las palabras de los lados. El resto de las bases conserva la guarda
 * de siempre, también cuando se escribió a mano.
 */
function sinMarcaNiPremio(campana: Record<string, unknown>, textos: readonly string[]): string[] {
  const empresa = campana.empresa;
  const marca = typeof empresa === "object" && empresa !== null && !Array.isArray(empresa) ? (empresa as Record<string, unknown>).nombre : undefined;
  const libres = [...new Set([...textosDe(marca), ...textosDe(campana.premio_en_mano)].map((valor) => valor.trim()))]
    .filter((valor) => valor.length >= LARGO_MINIMO && !esFraseSobreLosDatos(valor))
    .sort((a, b) => b.length - a.length);
  if (libres.length === 0) return [...textos];
  // Los espacios del valor valen por cualquier cantidad de espacios, como en la lectura de las frases.
  const pedazos = libres.map((valor) => valor.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&").replace(/\s+/gu, "\\s+"));
  const apartar = new RegExp(`(?<![\\p{L}\\p{N}])(?:${pedazos.join("|")})(?![\\p{L}\\p{N}])`, "giu");
  return textos.map((texto) => {
    // Las frases fijas se comparan primero, con los mismos cortes que usa la lectura, y no se tocan.
    const fijas = [...texto.matchAll(/[^.!?]+/gu)]
      .filter((frase) => REMITE_A_LOS_TERMINOS.has(palabras(paraComparar(frase[0])).join(" ")))
      .map((frase) => [frase.index, frase.index + frase[0].length] as const);
    return texto.replace(apartar, (hallado, desde: number) =>
      fijas.some(([inicio, fin]) => desde < fin && desde + hallado.length > inicio) ? hallado : NEUTRA,
    );
  });
}

/**
 * Si las bases firmadas de una campaña dicen, en cualquiera de sus idiomas, que no se guarda el correo, o hablan de él sin
 * decir sin vueltas que se guarda (ver `frenanElCorreo`). Recibe el texto firmado entero y lee juntos todos los textos que haya
 * dentro de su campo `bases`, sin importar mayúsculas. La marca y el premio en mano se apartan como datos (`sinMarcaNiPremio`).
 * Una campaña así no guarda perfiles ni le dice al celular que se guardan: se porta como con el perfil apagado. Un texto que no
 * se puede leer cuenta como si trajera la frase, porque ante la duda no se guarda. Nunca lanza.
 */
export function basesDicenQueNoSeGuarda(textoFirmado: string): boolean {
  try {
    const campana: unknown = JSON.parse(textoFirmado);
    if (typeof campana !== "object" || campana === null || Array.isArray(campana)) return true;
    // Las bases son un texto por idioma. Se recorren con una pila y no con llamadas, para que ninguna forma rara las frene.
    const pendientes: unknown[] = [(campana as Record<string, unknown>).bases];
    const textos: string[] = [];
    while (pendientes.length > 0) {
      const parte = pendientes.pop();
      if (typeof parte === "string") {
        textos.push(parte);
      } else if (typeof parte === "object" && parte !== null) {
        for (const valor of Object.values(parte)) pendientes.push(valor);
      }
    }
    return frenanElCorreo(sinMarcaNiPremio(campana as Record<string, unknown>, textos));
  } catch {
    return true;
  }
}

/**
 * La tabla de perfiles: una fila por cuenta de Google. `primera_ms` es la primera vez que se guardó, `ultima_ms` la última
 * y `veces` en cuántas campañas se anotó la persona. Se crea junto con las demás tablas del objeto de cupos.
 */
export function crearTablaDePerfiles(sql: Ejecutar): void {
  sql(
    "CREATE TABLE IF NOT EXISTS perfiles (id TEXT PRIMARY KEY, correo TEXT NOT NULL, nombre TEXT NOT NULL, foto TEXT NOT NULL, " +
      "primera_ms INTEGER NOT NULL, ultima_ms INTEGER NOT NULL, veces INTEGER NOT NULL)",
  );
}

/** Lo que se sabe de la persona cuando su token pasó la verificación (ver `identidad-google.ts`). */
export interface DatosDePerfil {
  usuario: string;
  correo: string;
  nombre: string;
  foto: string;
}

/** El perfil ya limpio: lo único que se guarda. */
export interface PerfilLimpio {
  id: string;
  correo: string;
  nombre: string;
  foto: string;
}

const PREFIJO_DE_GOOGLE = "google:";
/** El prefijo y un identificador de cuenta de Google de hasta 255 caracteres. */
const MAX_ID = 262;
const MIN_CORREO = 3;
const MAX_CORREO = 254;
/** En puntos de código, no en unidades: un emoji cuenta uno. */
const MAX_NOMBRE = 120;
const MAX_FOTO = 600;

/**
 * Lo que no va en un correo ni en una dirección: espacios, controles, invisibles de formato, mitades sueltas de un par,
 * caracteres de uso privado y los que Unicode todavía no asignó.
 */
const NO_VA = /[\s\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Cn}]/u;

/**
 * Lo que se borra del nombre, con lo que se queda aparte. Se borran los invisibles de formato, las mitades sueltas de un par,
 * los caracteres de uso privado y los que Unicode no asignó: se dibujan como cuadros o no se ven. Se quedan, en el primer
 * grupo, los invisibles que son parte de lo que se ve. La unión de un emoji compuesto (una familia, una profesión, una
 * bandera con su color), las etiquetas de la bandera de una región y la unión o la separación entre letras de una escritura
 * que las usa para dibujar la palabra (el árabe, el persa, las de la India). Entre letras latinas no cambian nada y se borran.
 */
const SE_BORRA_DEL_NOMBRE =
  /(\u{1F3F4}[\u{E0020}-\u{E007E}]+\u{E007F}|(?<=\p{Extended_Pictographic}[\u{FE0F}\u{1F3FB}-\u{1F3FF}]?)‍(?=\p{Extended_Pictographic})|(?<=[\p{L}\p{M}])(?<!\p{Script=Latin})[‌‍](?=[\p{L}\p{M}])(?!\p{Script=Latin}))|[\p{Cf}\p{Cs}\p{Co}\p{Cn}]/gu;

/** El correo sin espacios alrededor, o null si no tiene la forma mínima de un correo. */
function limpiarCorreo(correo: unknown): string | null {
  if (typeof correo !== "string") return null;
  const limpio = correo.trim();
  if (limpio.length < MIN_CORREO || limpio.length > MAX_CORREO || NO_VA.test(limpio)) return null;
  // Una sola arroba, y con algo de cada lado.
  const arroba = limpio.indexOf("@");
  if (arroba <= 0 || arroba === limpio.length - 1 || arroba !== limpio.lastIndexOf("@")) return null;
  return limpio;
}

/**
 * El nombre para mostrar: sin controles ni invisibles de formato (salvo los que son parte de lo que se ve, ver
 * `SE_BORRA_DEL_NOMBRE`), sin caracteres de uso privado ni sin asignar, con un solo espacio entre palabras, sin espacios
 * alrededor y de hasta 120 puntos de código. Lo que no es un texto, o no deja nada, queda vacío.
 */
function limpiarNombre(nombre: unknown): string {
  if (typeof nombre !== "string") return "";
  const limpio = nombre
    .replace(SE_BORRA_DEL_NOMBRE, (_todo, seQueda: string | undefined) => seQueda ?? "")
    // Un salto de línea o una tabulación separan palabras: quedan como un espacio antes de sacar los demás controles.
    .replace(/\s+/gu, " ")
    .replace(/\p{Cc}/gu, "")
    .replace(/ {2,}/g, " ")
    .trim();
  // El corte va por puntos de código: nunca deja la mitad de un par sustituto.
  return Array.from(limpio).slice(0, MAX_NOMBRE).join("").trimEnd();
}

/** La dirección de la foto si es https, bien formada, sin usuario ni clave y de hasta 600 caracteres. Si no, vacía. */
function limpiarFoto(foto: unknown): string {
  if (typeof foto !== "string" || foto.length > MAX_FOTO || !foto.startsWith("https://") || NO_VA.test(foto)) return "";
  try {
    const direccion = new URL(foto);
    return direccion.protocol === "https:" && direccion.username === "" && direccion.password === "" ? foto : "";
  } catch {
    return "";
  }
}

/**
 * Lo que se guarda de una persona, o null si no hay nada que guardar. El identificador es el usuario que dio la
 * verificación (`google:` y el identificador de su cuenta). Sin un correo con forma de correo no se guarda nada. El nombre y
 * la foto pueden quedar vacíos. Nunca lanza.
 */
export function limpiarPerfil(datos: DatosDePerfil): PerfilLimpio | null {
  if (datos === null || typeof datos !== "object") return null;
  const id = datos.usuario;
  if (typeof id !== "string" || !id.startsWith(PREFIJO_DE_GOOGLE) || id.length <= PREFIJO_DE_GOOGLE.length || id.length > MAX_ID) return null;
  const correo = limpiarCorreo(datos.correo);
  if (correo === null) return null;
  return { id, correo, nombre: limpiarNombre(datos.nombre), foto: limpiarFoto(datos.foto) };
}

/** La sentencia que guarda, en tres partes: guardar o poner al día, sumar una vez y devolver cómo quedó la fila. */
const GUARDAR_LA_FILA =
  "INSERT INTO perfiles (id, correo, nombre, foto, primera_ms, ultima_ms, veces) VALUES (?, ?, ?, ?, ?, ?, 1) " +
  "ON CONFLICT(id) DO UPDATE SET correo = excluded.correo, nombre = excluded.nombre, foto = excluded.foto, " +
  "ultima_ms = excluded.ultima_ms";
const Y_SUMAR_UNA_VEZ = ", veces = veces + 1";
const Y_DEVOLVERLA = " RETURNING veces, primera_ms";

/**
 * Guarda el perfil con una sola sentencia y con los datos como parámetros, nunca dentro de su texto. La primera vez deja la
 * fila con `ahora` en las dos horas y una vez. Las siguientes cambian el correo, el nombre, la foto y la última hora, y la
 * primera hora no cambia nunca. `sumar` dice si esto es un alta nueva en una campaña: solo entonces se suma una vez. Así
 * `veces` cuenta las campañas donde la persona se anotó, que es lo que dicen los Términos, y no los reintentos del celular
 * ni las vueltas a la misma campaña desde otro celular. `nueva` dice si la fila no existía.
 */
export function guardarPerfil(sql: Ejecutar, perfil: PerfilLimpio, ahora: number, sumar = true): { nueva: boolean } {
  const fila = sql<{ veces: number; primera_ms: number }>(
    `${GUARDAR_LA_FILA}${sumar ? Y_SUMAR_UNA_VEZ : ""}${Y_DEVOLVERLA}`,
    perfil.id,
    perfil.correo,
    perfil.nombre,
    perfil.foto,
    ahora,
    ahora,
  )[0];
  // Recién creada: una vez y con la primera hora en este instante. Puesta al día sin sumar, la primera hora es la de antes.
  return { nueva: fila?.veces === 1 && fila.primera_ms === ahora };
}
