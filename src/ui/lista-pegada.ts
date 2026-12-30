import { comasPorJuntar, dicenOtraCosa, pareceNombre } from "../comas";
import { stripInvisibles } from "../invisibles";
import { type Motivo, type Table, cleanName, dropListHeader, empiezaNumerada, esEncabezado, isHeaderCell, nameKey, parseTable, quitarNumeracion } from "./csv";
import { conVariasComas, traeVarias } from "./cuidado-lista";
import { empiezaConNombreDePila, nombreDePilaSeguro, traeNombreDePila } from "./nombres-de-pila";

/**
 * Lo que la gente pega cuando tiene una lista (#593): los nombres en un renglón, un chat copiado o el texto de una página. A nadie
 * se le pide que escriba una coma ni que acomode nada.
 *
 * - Cada renglón es una persona, como siempre. Se parte solo cuando todo lo pegado es un único renglón de tres o más y se ve que son
 *   personas (`enDuda`). En los demás casos lo elige la persona con un toque: en la ventana de importar (`cadaCelda`) o debajo del
 *   cuadro (`separarPersonas`).
 * - De un chat entra quien escribió, sin su mensaje, o la lista de personas si vino adentro de un mensaje. Una hora suelta no alcanza
 *   para que algo sea un chat, y lo que pueda ser alguien adentro de un mensaje queda a la vista.
 * - Lo que seguro no es una persona queda aparte y sin marcar en la ventana, con un toque para sumarlo. Ante la duda queda marcado, y
 *   una lista sin nada de una página entra igual que siempre, sin ventana.
 *
 * Una tabla, y «Apellido, Nombre» por renglón, siguen por `parseTable` y por la pregunta de la coma. Es puro, sin pantalla, y pasa
 * antes de la lista canónica, que no cambia (docs/protocolo.md §1). Las expresiones son cortas a propósito: lo que se pega puede ser
 * cualquier cosa y de cualquier largo.
 */
export interface Leida {
  /** Un nombre por renglón, para seguir por el camino de siempre. */
  texto: string;
  /** Lo que hay que mostrar antes de sumarlo: un chat, o un texto con algo que no parece un nombre. */
  tabla: Table | null;
}

interface Entrada {
  nombre: string;
  motivo?: Motivo;
}

const palabrasDe = (s: string): string[] => s.split(/\s+/).filter(Boolean);
const juntoDe = (s: string): Set<string> => new Set(palabrasDe(s));
const hayLetra = (s: string): boolean => /\p{L}/u.test(s);
/** Los espacios raros (el angosto que pone el teléfono antes de «a. m.») como uno común. */
const limpio = (s: string): string => stripInvisibles(s).replace(/\s/g, " ").trim();

/* ------------------------------------------------------------------ los dibujos de un mensaje */

/** Un dibujo de los que se ponen al lado de un nombre. «©» y «™» son de una marca, y «🔟» es el número de la lista. */
const DIBUJO = /(?![©®™\u{1F51F}])[\p{Extended_Pictographic}\p{Regional_Indicator}\u2713\u2717]/u;
/** Lo que va pegado a un dibujo: el tono de piel, lo que une a dos y los espacios. */
const DEL_DIBUJO = /[\p{Emoji_Modifier}\u200d\ufe0f\s]/u;
/** «Ana 🎉», «✅ Ana» y «*Ana*», sin lo que las adorna en las puntas. Lo de adentro queda, y lo que no diría nada sin su dibujo también. */
function sinDibujo(renglon: string): string {
  const negrita = /^\s*\*[^*]+\*\s*$/;
  if (!DIBUJO.test(renglon) && !negrita.test(renglon)) return renglon;
  const pelar = (s: string): string => {
    const c = [...s], es = (x = ""): boolean => DIBUJO.test(x) || DEL_DIBUJO.test(x);
    let a = 0, b = c.length;
    while (a < b && es(c[a])) a++;
    while (b > a && es(c[b - 1])) b--;
    return c.slice(a, b).join("");
  };
  const s = pelar(renglon), van = negrita.test(s) ? pelar(s.slice(1, -1)) : s;
  return /\p{L}/u.test(van) && van.length > 1 ? van : renglon;
}
/** Los que dicen algo de alguien, y no lo adornan: quién pagó, quién no va, a quién se espera, cuántas entradas tiene. */
const MARCA_DE_ALGUIEN =
  /[\u2705\u2714\u2611\u2713\u2717\u274c\u2716\u274e\u26d4\u26a0\u23f3\u231b\u2753-\u2755\u2757\u26aa\u26ab\u{1f6ab}\u{1f534}\u{1f535}\u{1f7e0}-\u{1f7eb}\u{1f4b0}\u{1f4b2}-\u{1f4b5}\u{1f4b8}\u{1f39f}\u{1f3ab}\u{1f44d}\u{1f44e}\u{1f645}\u{1f937}\u{1f197}]/u;
const marcasDe = (r: string): string => [...r].filter((c) => MARCA_DE_ALGUIEN.test(c)).join("");
/** Un renglón que es solo un dibujo: «👍». */
const esSoloDibujo = (r: string): boolean => DIBUJO.test(r) && !/[\p{L}\p{N}]/u.test(r);
/**
 * Una lista de un chat sin los dibujos que se le pusieron a cada uno, para que el nombre salga limpio (#593). Queda el que dice algo:
 * si dos quedarían iguales («Ana» y «Ana 🌸»), porque es lo que las distingue, y si es una marca que no llevan todos («Beto ❌»), porque
 * es lo que quien organiza necesita ver. `estan`: los renglones que ya había, que también cuentan. Si lo pegado es la misma lista otra
 * vez, con más gente, los que ya estaban no entran de nuevo.
 */
export function sinDibujos(texto: string, estan = ""): string {
  const crudos = texto.split("\n"), nombres = crudos.filter((r) => hayLetra(r) && !esDespedida(r));
  const todosIgual = nombres.length > 1 && new Set(nombres.map(marcasDe)).size < 2;
  const van = crudos.map((r) => (todosIgual || !marcasDe(r) ? sinDibujo(r) : r));
  if (van.every((r, i) => r === crudos[i])) return texto;
  const porNombre = (rs: readonly string[], crudo: (i: number) => string): Map<string, Set<string>> => {
    const m = new Map<string, Set<string>>();
    for (const [i, r] of rs.entries()) m.set(nameKey(r), (m.get(nameKey(r)) ?? new Set<string>()).add(crudo(i).trim()));
    return m;
  };
  const quienes = porNombre(van, (i) => crudos[i] ?? ""), habia = estan.split("\n").filter((r) => r.trim());
  const ya = porNombre(habia.map(sinDibujo), (i) => habia[i] ?? ""), repetidos = van.filter((r) => r.trim() && ya.has(nameKey(r))).length;
  const otraVez = repetidos > 1 && repetidos * 2 > nombres.length;
  return van.map((r, i) => {
    const crudo = crudos[i] ?? "", ahi = ya.get(nameKey(r));
    return (quienes.get(nameKey(r))?.size ?? 0) > 1 || (ahi && (!otraVez || ahi.has(crudo.trim()))) ? crudo : r;
  }).join("\n");
}

/* ------------------------------------------------------------------ qué no es un nombre */

/** Palabras que arman frases y que no son parte de un nombre en ningún lado, en español, inglés y portugués. */
const DE_FRASE = juntoDe(
  "que qué quien quién para por con sin como cómo una más mas este esta estos estas esto nos sus hay habrá está están son somos ser soy yo quiero queremos quisiera " +
    "también tambien muy mucha muchas mucho muchos todo todos toda todas desde hasta sobre cuando cuándo donde dónde pero porque ganar participar participo participen " +
    "gracias hola bienvenidos bienvenidas bienvenido aquí acá ver hacé tocá suerte éxitos anoto anotame anótame sumame súmame " +
    "the and of with your our is are this that these you we for from how what have has not more want please thanks hello welcome click here " +
    "não voce você com uma seu sua mais também quero são isso essa esse obrigado obrigada muito aqui sorte",
);

const rotulos = (s: string): Set<string> => new Set(s.split("|"));
/** Lo que dice entero un botón de una página, y no es el nombre ni el apodo de nadie: sin tildes ni mayúsculas. */
const BOTONES = rotulos(
  "leer mas|ver mas|ver menos|ver todo|ver todos|ver traduccion|ver respuestas|mostrar mas|seguir leyendo|me gusta|mas relevantes|iniciar sesion|cerrar sesion|politica de privacidad|" +
    "terminos y condiciones|mapa del sitio|read more|see more|show more|see all|view all|see translation|view replies|log in|log out|sign in|sign up|privacy policy|terms of service|" +
    "terms and conditions|ler mais|ver mais|mostrar mais|ver traducao",
);
/** Lo que se escribe al cerrar una lista. No es una persona, y tampoco dice que lo pegado sea de una página. */
const CIERRES = rotulos("etc|etcetera|y mas|y otros|and more|and others");
/** Cómo termina un mensaje que trae una lista: «¡Gracias!», «Saludos», «Enviado desde mi celular». Vale solo al final: en el medio puede ser un apodo. */
const DESPEDIDA = /^(?:(?:muchas |mil )?gracias\b|saludos\b|atentamente\b|(?:many )?thanks\b|thank you\b|(?:best |kind )?regards\b|obrigad[oa]\b|enviado (?:desde|do)\b|sent from\b)/;
/** Lo que sigue cuando de verdad se despide: «Saludos cordiales», «Gracias amigos». «Gracias Condori» es alguien. */
const SE_DESPIDE = /^(?:a tod|para tod|to all|to every|cordial|total|infinit|atent|amig|chic|gente|profe|equipo|companer|famil|bendic|very|so much|all|every|guys|team|pessoal|muito)/;
function esDespedida(s: string, como = DESPEDIDA): boolean {
  const k = claveDe(s), m = palabrasDe(s).length < 7 ? como.exec(k) : null;
  if (!m) return false;
  const resto = k.slice(m[0].length).trim();
  return /^(?:enviado|sent)/.test(k) || !pareceNombre(resto) || SE_DESPIDE.test(resto) || palabrasDe(resto).some((p) => DE_FRASE.has(p));
}
/** Los botones que van debajo de cada comentario. Repetidos, o con hace cuánto se comentó, dicen que se copió de una red. */
const DE_COMENTARIO = rotulos("responder|responda|reply|comentar|comment|curtir|me gusta|me encanta");
/** Lo que un correo trae encima además de a quién se mandó. */
const SOBRE = /^\s*(?:de|from|enviado(?: el)?|sent|asunto|subject|fecha|date)\s*:/i;
/** Lo que también puede ser un apodo («Share», «Home»): no es una persona solo si lo que se pegó es de una página. */
const ROTULOS = rotulos(
  "compartir|inicio|contacto|contactanos|nosotros|quienes somos|me encanta|responder|comentar|comentarios|seguir|siguiendo|seguidores|seguidos|editado|autor|fijado|destacado|registrarse|registrate|" +
    "suscribirse|suscribite|siguiente|anterior|menu|buscar|aceptar|cancelar|enviar|volver|publicidad|anuncio|yo|yo quiero|quiero|participo|presente|listo|hola|gracias|saludos|anotame|sumame|suerte|vos|usted|" +
    "disponible|ocupado|en linea|share|home|contact|contact us|about|about us|like|likes|reply|comment|comments|follow|following|followers|edited|author|pinned|login|subscribe|next|previous|search|cancel|submit|" +
    "invited|waitlist|waitlisted|pending approval|not going|maybe|en lista de espera|lista de espera|tal vez|" +
    "me|i want|thanks|you|available|busy|online|compartilhar|contato|sobre nos|curtir|responda|seguindo|entrar|sair|proximo|pesquisar|eu|eu quero|obrigado|obrigada|voce",
);
/** «2 h», «hace 3 días», «1 sem»: hace cuánto se comentó. Con mayúscula no: «5 D» puede ser un curso. */
const HACE = /^(?:[Hh]ace |[Hh]á )?\d{1,3} ?(?:h|min|d|sem|s|w|hrs?|horas?|d[ií]as?|semanas?|minutos?|hours?|days?|weeks?|minutes?)(?: ago)?\.?$/;
/** «3 Going», «12 invitados»: cuántos son en la página de un evento. */
const CUANTOS = /^\d+ (?:going|invited|guests|attending|pending|approved|asisten|asistentes|invitados|confirmados)$/;
/** «ejemplo.com/feria», sin el principio de una dirección. Sin la barra puede ser un usuario: «ana.me». */
const esDireccion = (s: string): boolean => {
  const barra = s.indexOf("/"), punto = s.lastIndexOf(".", barra);
  return punto > 2 && barra - punto > 2 && barra - punto < 8 && !s.includes("@");
};
const DERECHOS = /derechos reservados|rights reserved|direitos reservados/;
/** Más palabras o letras que esto no las tiene el nombre de nadie. */
const PALABRAS_MAX = 25, LARGO_MAX = 150;
const esLargo = (s: string): boolean => s.length > LARGO_MAX || palabrasDe(s).length > PALABRAS_MAX;

const MESES = juntoDe(
  "enero febrero marzo abril mayo junio julio agosto septiembre setiembre octubre noviembre diciembre january february march april may june july august september october november december " +
    "janeiro fevereiro março marco maio junho julho setembro outubro novembro dezembro",
);
/** Lo demás que trae el sello de un mensaje además de los números: meses y días cortos, y las palabras que los unen. */
const DE_FECHA = juntoDe(
  "ene feb mar abr may jun jul ago sep sept set oct nov dic jan apr aug dec fev mai out dez lun mie mié jue vie sab sáb dom mon tue wed thu fri sat sun seg ter qua qui sex " +
    "lunes martes miércoles miercoles jueves viernes sábado sabado domingo monday tuesday wednesday thursday friday saturday sunday segunda terça terca quarta quinta sexta " +
    "de del of at a às as las la hoy ayer today yesterday hoje ontem",
);

const ES_HORA = /^\d{1,2}[:h]\d{2}(?::\d{2})?(?:[ap]\.?m?\.?)?$/;
/** Como los escribe un teléfono en chino, japonés, coreano o árabe: «2026年12月24日 上午10:21», «٢٤/١٢/٢٠٢٦، ١٠:٢١ ص». */
const enCifras = (s: string): string => s.replace(/[\u0660-\u0669]/g, (c) => String(c.charCodeAt(0) - 0x660));
const partesDelSello = (crudo: string): string[] =>
  enCifras(limpio(crudo)).toLowerCase().replace(/[年月]/g, "/").replace(/[日，،]|[上下]午|午[前後]|오[전후]/g, " ").split(/[\s,]+/).filter((p) => p && p !== "\u0635" && p !== "\u0645");
/** ¿Dice también el día? «10:00» solo puede ser el horario de una charla. */
const conDia = (sello: string): boolean => partesDelSello(sello).some((p) => !ES_HORA.test(p) && !/^(?:[ap]\.?m?\.?|m\.?)$/.test(p));

/** ¿Es la fecha y la hora de un mensaje? Tiene que haber una hora, y nada que no sea de una fecha. Con cualquier orden y separador. */
function esSello(crudo: string): boolean {
  let hora = false;
  const partes = partesDelSello(crudo);
  if (!partes.length || partes.length > 12) return false;
  for (const p of partes) {
    if (ES_HORA.test(p)) hora = true;
    else if (!/^(?:\d{1,4}(?:[./-]\d{1,4}){0,2}\.?|[ap]\.?m?\.?|m\.?)$/.test(p) && !DE_FECHA.has(p.replace(".", "")) && !MESES.has(p)) return false;
  }
  return hora;
}

/** Un renglón que es solo una fecha con su año, o una hora. «25 de Mayo» no: así se llaman un colegio y un barrio. */
const esFecha = (s: string): boolean =>
  esSello(s) || (/\b\d{4}\b/.test(s) && palabrasDe(s.toLowerCase()).every((p) => /^\d{1,4}(?:[./-]\d{1,4}){0,2}[.,]?$/.test(p) || DE_FECHA.has(p.replace(/[.,]/g, "")) || MESES.has(p.replace(/[.,]/g, ""))) && /\p{L}|[./-]/u.test(s));

/** Cuántas palabras de las que arman frases trae, escritas en minúscula, que en un nombre van con mayúscula («Todo Para Tu Hogar»). */
const deFrase = (s: string): number =>
  palabrasDe(s).filter((p, i) => {
    const letras = /\p{L}+/u.exec(p)?.[0] ?? "";
    return DE_FRASE.has(i ? letras : letras.toLowerCase());
  }).length;
const claveDe = (s: string): string => nameKey(s).replace(/[.!¡?¿…]/g, "").trim();
/** Una frase: varias de esas palabras, o una en un renglón largo. */
const esFrase = (s: string): boolean => {
  const n = deFrase(s);
  return n > 1 || (n > 0 && palabrasDe(s).length > 4);
};

/** «Se levanta la sesión a horas 20:00.»: varias palabras y un punto al final, sin nada que se lea como un nombre. */
const esOracion = (s: string): boolean => /[\p{L}\p{N}]\.$/u.test(s) && palabrasDe(s).length > 3 && !conMayusculas(s) && !pareceNombre(s) && !traeNombreDePila(s);

/** Con las mayúsculas de un nombre: «Ana de la Paz». */
const conMayusculas = (s: string): boolean => palabrasDe(s).every((p) => /^\p{Lu}/u.test(p) || p.length < 4);
/** Lo que cierra una lista o encabeza un correo: «etc», «Total: 3», «Asunto: el sorteo». */
const esDeAlLado = (s: string, k = claveDe(s)): boolean => CIERRES.has(k) || /^total(?:\s*:\s*\d+(?: \p{L}+)?|\s+\d+ \p{L}+)$/u.test(k) || SOBRE.test(s);

/**
 * ¿Esto no es el nombre de nadie? Solo lo que seguro no lo es: un enlace, un botón, un párrafo. Ante la duda es un nombre: los hay de
 * una letra y de veinte palabras, de cualquier lugar, y también juegan negocios y apodos. `enPagina`: lo que se pegó trae cosas de una
 * página, y ahí una frase corta, un rótulo suelto o una fecha tampoco son una persona.
 */
export function noEsNombre(crudo: string, enPagina = false): boolean {
  const entero = limpio(crudo), coma = entero.indexOf(",");
  let s = entero;
  if (coma > 1) {
    const antes = entero.slice(0, coma).trim(), resto = entero.slice(coma + 1);
    // De «Ana Paz, viene con su hermano» entra Ana Paz: lo que sigue a la coma no cuenta. Un párrafo entero sí.
    const parrafo = palabrasDe(resto).length > 7 && deFrase(resto) > 2 && !(antes.includes(" ") && conMayusculas(antes));
    if (esLargo(entero) && !pareceNombre(antes)) return true;
    // «En la ciudad de Oruro, a los veinte días del mes…» tampoco: lo de antes no se lee como un nombre, y lo que sigue es largo.
    const deUnaFrase = palabrasDe(resto).length > 7 && !pareceNombre(antes) && !conMayusculas(antes);
    if (enPagina && deUnaFrase) return true;
    if (antes.length > 1 && !parrafo && !deUnaFrase && !deFrase(antes) && !ROTULOS.has(claveDe(antes))) s = antes;
  }
  if (!/[\p{L}\p{N}]/u.test(s)) return false;
  const n = palabrasDe(s).length, k = claveDe(s);
  if (n === 1 && (s.includes("://") || /^www\./i.test(s) || esDireccion(s))) return true;
  // «Me gusta · Responder · 2 h»: todo lo de debajo de un comentario, en un solo renglón.
  const juntos = s.split(/[|\u2022\u00b7]/).map((p) => p.trim()).filter(Boolean);
  if (juntos.length > 1 && juntos.every((p) => HACE.test(p) || /^\d+$/.test(p) || [BOTONES, DE_COMENTARIO, ROTULOS].some((de) => de.has(claveDe(p)))) && juntos.some(hayLetra)) return true;
  if (s.startsWith("©") || BOTONES.has(k) || DERECHOS.test(k) || esDeAlLado(s, k) || (s.endsWith(":") && presenta(s))) return true;
  // El chino y el japonés no separan las palabras: ahí lo que delata a una frase es su punto.
  if (esLargo(s) || (n > 7 && deFrase(s) > 2) || (/[。！？]/.test(s) && s.length > 8)) return true;
  return enPagina && (s.endsWith(":") || HACE.test(s) || CUANTOS.test(k) || ROTULOS.has(k) || /^Se \p{Ll}/u.test(s) || dicenOtraCosa(s, true) || esFecha(s) || esFrase(s) || (/[?¿]/.test(s) && deFrase(s) > 0) || esOracion(entero) ||
    (s.includes("|") && s.split("|").some((p) => ROTULOS.has(claveDe(p)))));
}

/** Un correo solo, sin nombre al lado. */
const esCorreo = (s: string): boolean => {
  const at = s.indexOf("@");
  return at > 0 && !/\s/.test(s) && s.indexOf(".", at) > at + 1;
};
/** Un número de teléfono, como lo muestra el chat de quien no está agendado. */
export const esTelefono = (s: string): boolean => {
  const cifras = s.replace(/\D/g, "").length;
  // El chat los parte con un guion que no corta el renglón, que es otro carácter.
  return cifras >= 7 && cifras <= 15 && /^[+(\d][\d\s().+\u2010-\u2013-]*$/.test(s);
};

/* ------------------------------------------------------------------ los nombres en un renglón */

const COMAS = /[,，、،]/;
/** Lo que separa sin duda, del más al menos seguro. La coma va última: adentro de los otros puede ser «Apellido, Nombre». */
const SEPARAN = [/\t/, /[;；؛]/, /[|\u2022\u00b7]/, COMAS] as const;
const separadorDe = (s: string): RegExp | undefined => SEPARAN.find((d) => d.test(s));

/** Con qué se cierra lo que no se parte: un paréntesis, o las comillas que pone un correo («"Paz, Ana" <ana@example.org>»). */
const CIERRA: Record<string, string> = { "(": ")", '"': '"', "\u201c": "\u201d" };
/** Las partes de un renglón. Lo que va entre paréntesis o entre comillas no se parte: «Ana (5to, paralelo B)». */
function partes(s: string, sep: RegExp): string[] {
  const salida: string[] = [];
  let desde = 0, hasta = "";
  for (let i = 0; i < s.length; i++) {
    const c = s[i] as string, cierra = CIERRA[c];
    if (hasta) hasta = c === hasta ? "" : hasta;
    else if (cierra) hasta = s.includes(cierra, i + 1) ? cierra : "";
    else if (sep.test(c)) {
      salida.push(s.slice(desde, i));
      desde = i + 1;
    }
  }
  return [...salida, s.slice(desde)].map((p) => p.trim()).filter(Boolean);
}

/** «Carla y sus hijos», «Dani y familia»: vienen más, y no se sabe quiénes. */
const LOS_SUYOS = /^(?:sus?|mis?|tod[oa]s|otr[oa]s|familia|amig[oa]s|compan\p{L}*|his|her|their|family|friends|others|mas|more)\b/u;
/** «Dani Flores y Eva Vega», al final de una lista con comas, son dos. «José Ortega y Gasset» es uno. */
function ultimosDos(p: string): string[] {
  const m = / (?:y|e|and|&) /.exec(p);
  if (!m) return /^(?:y|and) /.test(p) && !LOS_SUYOS.test(nameKey(p.slice(p.indexOf(" ")))) ? [p.slice(p.indexOf(" ") + 1).trim()] : [p];
  const a = p.slice(0, m.index).trim(), b = p.slice(m.index + m[0].length).trim();
  if (LOS_SUYOS.test(nameKey(b))) return [p];
  const uno = !b.includes(" ") && a.includes(" ");
  return (!uno && pareceNombre(a) && pareceNombre(b)) || (esDireccionDe(a) && esDireccionDe(b)) ? [a, ...ultimosDos(b)] : [p];
}

/** Una carita o una risa al final: «Dani :)», «Dani jaja». */
const CARITA = /(?: ?[:;=]-?[)DPp]| <3| (?:xd|(?:ja){2,}j?|(?:ha){2,}))$/i;
/** «Karen porfa», detrás del último. */
const POR_FAVOR = /[ ,](?:porfa(?:s|vor)?|porfis|por favor|please|pls)[.!]*$/i;
/** Sin él, ni los dibujos que lo siguen: «porfa 🙏». */
function sinPorFavor(cola: string): string {
  const c = [...cola];
  while (c.length && (DIBUJO.test(c[c.length - 1] as string) || DEL_DIBUJO.test(c[c.length - 1] as string))) c.pop();
  const s = c.join("");
  return POR_FAVOR.test(s) ? s.replace(POR_FAVOR, "") : cola;
}
/** Lo que se desea al cerrar, en su propia oración: «Dani. Suerte!». */
const DESEO = /^(?:(?:mucha |buena )?suerte|(?:muchos )?exitos|bendiciones|(?:un )?abrazos?|besos|nos vemos|eso es todo|chau|good luck|cheers|boa sorte|abracos)\b/;
/** El último renglón de una lista: se despide o desea suerte. */
const esCierre = (s: string): boolean => esDespedida(s) || esDespedida(s, DESEO);
/** Lo que se escribe detrás del último nombre de un renglón no es parte de él: «Dani. Gracias!», «Dani, gracias», «Dani!», «Dani.». */
function sinDespedida(entero: string): string {
  let s = entero.trim();
  for (let vez = 0; vez < 4; vez++) {
    const cola = s.slice(-24), limpia = sinPorFavor(cola).replace(CARITA, "");
    s = s.slice(0, s.length - cola.length) + limpia;
    let n = s.length;
    while (n > 1 && "!\u00a1\u2026,; ".includes(s[n - 1] as string)) n--;
    s = s.slice(0, n);
    // El punto de «Jr.», «Gtz.» y «J.» es del nombre.
    if (/(?:\p{L}{4}|\p{L}[aeiouáéíóú]\p{L}|\p{L}{2}[aeiouáéíóú])\.$/iu.test(s.slice(-6))) s = s.slice(0, -1);
    const punto = Math.max(s.lastIndexOf(". "), s.lastIndexOf("! ")), corte = Math.max(punto, s.lastIndexOf(", "), s.lastIndexOf("; "), s.lastIndexOf(" - "));
    const ultimo = corte > 0 ? s.slice(corte + 1).replace(/^[ -]+/, "") : "";
    if (!ultimo || !(esDespedida(ultimo) || (corte === punto && esCierre(ultimo)))) break;
    s = s.slice(0, corte);
  }
  return s;
}
/** Una parte donde quedó algo más que un nombre: «Carla y sus hijos», «Dani. Avisen». El renglón no se parte solo. */
function quedaEnDuda(p: string): boolean {
  if (p.length > LARGO_MAX) return true;
  const s = p.replace(/\([^()]*\)/g, " ").trim();
  const y = /(?:^| )(?:y|e|and|&) /.exec(s);
  return (y !== null && (!pareceNombre(s) || LOS_SUYOS.test(nameKey(s.slice(y.index + y[0].length))))) || (!pareceNombre(s) && /[.!?] \p{L}/u.test(s));
}

/** Lo que presenta una lista: «Participantes», «les paso la lista», «Los anotados son». */
const presenta = (s: string): boolean => esEncabezado(s) || /\b(?:listas?\b|list\b|sorteo|sorteio|draw\b|participa|anotad|inscri|asisten|invitad|attend|guests)/.test(nameKey(s));
/** Un renglón que es solo el título de una lista. */
const esTitulo = (s: string): boolean => esEncabezado(s) || (presenta(s) && (s.trim().endsWith(":") || /^(?:la |los |las |el |the )?(?:lista|list|sorteo|sorteio|draw|participa|anotad|inscri|asisten|invitad|attend|guests)/.test(nameKey(s))));

/** Un saludo encima de la lista: «Buenas, les paso la lista». */
const esSaludo = (s: string): boolean => palabrasDe(s).length > 2 && /^(?:ho+la+|holis|feliz (?:navidad|ano)|felices fiestas|merry christmas|happy (?:new year|holidays)|buenas|buenos dias|buen dia|saludos|estimad[oa]s|querid[oa]s|hello|good morning|bom dia|boa tarde|boa noite|(?:hi|hey|ola|oi)(?:,| all| every| team| guys| gente| pessoal))\b/.test(nameKey(s));
/** Un saludo de cualquier largo, también «Hola, equipo», «Buenas chicos» o «Buenas, chicos, les paso la lista». */
const saluda = (s: string): boolean => (esSaludo(s) || /^(?:ho+la+|holis|feliz navidad|felices fiestas|buenas(?: tardes| noches| dias)?|buenos dias|buen dia|saludos|hello|hi|hey|ola|oi|good morning|bom dia|boa tarde|boa noite)(?:,|$)/.test(claveDe(s)) || (SALUDO.test(s) && A_TODOS.test(nameKey(s.replace(SALUDO, ""))))) && !seLlamaOla(s);
/** A quiénes se saluda, sin nombrar a nadie. */
const A_TODOS = /^(?:a )?(?:tod[oa]s|gente|chic[oa]s|equipo|amig[oa]s|companer[oa]s|buen[oa]s?|grupo|familia|vecin[oa]s|pessoal|galera|all|every|team|guys|folks)\b/;
const SALUDO = /^[¡\s]*(?:ho+la+|holis|buenas(?: tardes| noches| d[ií]as)?|buenos d[ií]as|buen d[ií]a|saludos|hello|hi|hey|ol[áa]|oi|good morning|bom dia|boa tarde|boa noite)(?![\p{L}])[\s!]*/iu;
/** «anoten a Juan», «somos Ana»: el nombre viene detrás. */
const NOMBRA_A = /^(?:por favor |porfa |please )?(?:anot(?:en|ar|emos|[aá])|sum(?:en|ar|[aá])|agreg(?:uen|ar|[aá])|pongan|participan|participamos|juegan|jugamos|van|somos|son|add|we are)\s+(?:a\s+)?/i;
/** El que se lee como alguien: con sus mayúsculas, o con un nombre de pila conocido adelante. */
const esAlguien = (p: string): boolean => pareceNombre(p) && !A_TODOS.test(nameKey(p)) && !presenta(p) && ((/^\p{Lu}/u.test(p) && conMayusculas(p)) || empiezaConNombreDePila(p));
/**
 * Los nombres que vienen en el mismo renglón que el saludo («Buenas, anoten a Juan Pérez, María López»), sin él. Vacío si solo saluda:
 * en «Buenas, Ana» se le habla a Ana.
 */
function trasElSaludo(s: string): string {
  const dicho = sinTitulo(s), sep = separadorDe(dicho);
  if (dicho !== s) return partes(dicho, sep ?? COMAS).some(esAlguien) ? dicho : "";
  const ps = sep ? partes(s.replace(SALUDO, ""), sep) : [], van = ps.map((p) => p.replace(NOMBRA_A, ""));
  // «Buenos Días Oruro, Los Andes»: sin una coma ni un nombre conocido detrás del saludo, es el nombre de un equipo. «Buenos Días Rosa, Los Andes», con sus mayúsculas, también.
  const [junto = ""] = ps;
  const conNombre = / \p{Lu}/u.test(SALUDO.exec(s)?.[0] ?? "") ? ps.every(empiezaConNombreDePila) : empiezaConNombreDePila(junto);
  if (sep && junto === van[0] && !/[!,]\s*$/.test(s.slice(0, s.indexOf(junto))) && /^\p{Lu}/u.test(junto) && !conNombre && !A_TODOS.test(nameKey(junto)) && !presenta(junto) && !deFrase(junto)) return "";
  const nombra = van.some((p, i) => p !== ps[i] && esAlguien(p)), cuantos = van.filter(esAlguien).length;
  if (!sep || !cuantos || (cuantos < 2 && !nombra)) return "";
  return van.filter((p) => esAlguien(p) || !(A_TODOS.test(nameKey(p)) || presenta(p) || esFrase(p) || deFrase(p) > 0)).join(`${sep.exec(s)?.[0] ?? ","} `);
}
/** «Ola, Beto, Carla»: sin su tilde y con más gente detrás, Ola es una persona. */
function seLlamaOla(s: string): boolean {
  return /^\s*ola\s*(?:,|$)/i.test(s) && (!s.includes(",") || partes(s, COMAS).slice(1).some(esAlguien));
}
/** «Chicos, la lista», «Van los nombres, gracias»: le habla a alguien. */
const leHabla = (s: string): boolean => /^(?:chic[oa]s|gente|amig[oa]s|companer[oa]s|guys|everyone|van|ahi van|aca van|aqui van),? /.test(nameKey(s)) || /,\s*(?:gracias|thanks|obrigad[oa])[.!]*$/.test(nameKey(s));
/** ¿Este renglón presenta la lista de abajo? Su título, un saludo o una frase. Una fila de encabezados no: es de una tabla. */
function encabeza(s: string): boolean {
  if (saluda(s)) return true;
  const sep = separadorDe(s);
  if (!sep) return esTitulo(s) || esSaludo(s) || esFrase(s) || (presenta(s) && palabrasDe(s).length > 3);
  if (leHabla(s) && (presenta(s) || partes(s, sep).length < 3)) return true;
  return !partes(s, sep).some(esEncabezado) && (esFrase(s) || (presenta(s) && palabrasDe(s).length > 3)) && !delRenglon(s);
}
/** El primer renglón puede empezar igual que el título de una lista. */
const DE_TITULO = /^(?:la |los |las |el |the |gran )?(?:lista|list|guest list|sorteo|sorteio|draw|anotense|apuntense|quienes (?:van|vienen|juegan|participan)|who(?: i|')s (?:in|going|coming)|confirmad[oa]s|confirmed|participantes|participants|anotad[oa]s|inscrip?t[oa]s|asistentes|invitad[oa]s|alumn[oa]s|estudiantes|students|guests|attendees)\b/;
/** Lo que sigue a esa palabra en un título: nada, un número, «de hoy», «del curso», «final». «Lista Azul» y «Alumnos Unidos» son equipos. */
function siguenDeTitulo(s: string): boolean {
  const k = claveDe(s), resto = palabrasDe(k.replace(DE_TITULO, "").replace(/^[\s:,.!-]+/, ""));
  if (s.trim().endsWith(":") || /^(?:el |the |gran )?(?:sorteo|sorteio|draw|anotense|apuntense|quienes|who)\b/.test(k) || resto.every((p) => /[\d()]/.test(p) || p.length < 2 || DE_RELLENO.has(p) || DE_CABEZA.has(p))) return true;
  // «Estudiantes de La Plata» es un club, y «Estudiantes del curso» un título.
  if (/^(?:l[oa]s )?(?:alumn|estudiant|student)/.test(k)) return resto.some((p) => /^(?:curso|clase|grado|paralelo|grupo|taller|materia|semestre|colegio|escuela|class|course)$/.test(p));
  return /^(?:de|del|para|of|for|que|con)$/.test(resto[0] ?? "");
}
/** «Les paso la lista para el sorteo», «Quien quiera sumarse al sorteo que se anote»: una frase que la presenta. */
const pasaLaLista = (s: string): boolean => presenta(s) && esFrase(s);
/** ¿El primer renglón es el título de los demás? Solo si los demás son nombres: «Invitado 1» con «Invitado 2» juegan los dos. */
function llevaTitulo(rs: readonly string[], enPagina: boolean): boolean {
  const [primero = "", ...demas] = rs.map(sinDibujo);
  if (!presenta(primero) && !saluda(primero) && !DE_TITULO.test(claveDe(primero))) return false;
  const esDeTitulo = (r: string): boolean => DE_TITULO.test(claveDe(r)) || esSaludo(r);
  // Lo que seguro no es un nombre (un enlace, una frase larga, la despedida) no cuenta para saber si los demás lo son.
  const todos = demas.filter((r) => !esCierre(r) && !noEsNombre(r, enPagina)), [segundo = ""] = todos;
  // Debajo de un saludo puede venir el título: «Hola a todos», «Lista para el sorteo».
  const nombres = !DE_TITULO.test(claveDe(primero)) && (esTitulo(segundo) || pasaLaLista(segundo)) ? todos.slice(1) : todos;
  return nombres.length > 1 && (saluda(primero) || pasaLaLista(primero) || (esDeTitulo(primero) && (esSaludo(primero) || siguenDeTitulo(primero)))) && !nombres.some((r, i) => esDeTitulo(r) && !(i === 0 && esEncabezado(r))) && nombres.filter((r) => pareceNombre(r.split("(")[0] ?? "") || esCorreo(r) || empiezaNumerada(r)).length * 5 >= nombres.length * 4;
}
/** Cuántos renglones de arriba presentan la lista: su saludo, su título y lo que se diga entre los dos. `enPagina`, el mismo con que se mira cada renglón. */
function titulosDe(rs: readonly string[], enPagina: boolean): number {
  let n = 0;
  // Un enlace, una fecha o un botón arriba del título no lo esconden.
  for (let i = 0; i < 6; i++) {
    if (llevaTitulo(rs.slice(i), enPagina)) n = i + 1;
    else if (!noEsNombre(rs[i] ?? "", enPagina)) break;
  }
  return n;
}

/** «Ana Paz <ana@example.org>», como lo copia un correo, sin la dirección: el nombre se publica y ella no. */
function sinCorreo(renglon: string): string {
  if (!renglon.includes("<")) return renglon;
  const [antes = "", ...resto] = renglon.split("<");
  const s = resto.reduce((va, p) => {
    const fin = p.indexOf(">");
    return fin > 0 && esCorreo(p.slice(0, fin)) ? va.trimEnd() + p.slice(fin + 1) : `${va}<${p}`;
  }, antes);
  // El correo pone entre comillas el nombre que trae una coma.
  return !s.trim() ? renglon : s === renglon ? s : s.replace(/^\s*(["'])([^"]*)\1\s*$/, "$2");
}
/** «Ana Paz <ana@example.org>»: una parte que termina con su dirección. */
const traeDireccion = (p: string): boolean => p.endsWith(">") && esCorreo(p.slice(p.lastIndexOf("<") + 1, -1));
/** Cada persona de un renglón donde todas traen su dirección o son solo un correo. Null si alguna no: no se sabe de quién es. */
function porDireccion(renglon: string): string[] | null {
  const sep = renglon.includes("@") ? separadorDe(renglon) : undefined, ps = sep ? partes(renglon, sep) : [];
  return ps.length > 1 && ps.every((p) => traeDireccion(p) || esCorreo(p)) ? ps.flatMap((p) => porDireccion(p) ?? [sinCorreo(p).trim()]) : null;
}

/** «Participantes: Ana, Beto» sin el rótulo. Con dos comas o más detrás, cualquier rótulo es el de la lista. */
function sinTitulo(s: string): string {
  const at = s.indexOf(":"), rotulo = s.slice(0, at), resto = s.slice(at + 1);
  return at > 0 && at < 60 && (!separadorDe(rotulo) || esSaludo(rotulo)) && !resto.includes(":") && (presenta(rotulo) || resto.split(COMAS).length > 2) ? resto.trim() : s;
}

/** Lo que nombra a la gente de una lista, y las palabras que la acompañan. */
const DE_CABEZA = juntoDe("lista listado list participantes participan participants anotados anotadas inscritos inscritas inscriptos inscriptas asistentes asisten invitados invitadas attendees guests alumnos alumnas estudiantes students nombres names sorteo sorteio anote");
const DE_RELLENO = juntoDe("la las el los the de del of draw para for a y and son es are is estos estas hoy today final completa oficial hasta ahora aca aqui va van les paso que");
/** De esas, las que dicen que lo que sigue son varias personas. */
const DE_PERSONAS = juntoDe("participantes participan participants anotados anotadas inscritos inscritas inscriptos inscriptas asistentes asisten invitados invitadas attendees guests alumnos alumnas estudiantes students");
/** Y las que también empiezan el nombre de un equipo: «Alumnos Unidos», «Estudiantes de La Plata». Sin dos puntos, detrás tienen que venir varios y todos con un nombre conocido: «Alumnos Simón Bolívar» es un colegio. */
const TAMBIEN_EQUIPO = /^(?:list|nombre|names|sorte|asisten|invitad|guests|alumn|estudiante|student)/;
/**
 * «Participantes Ana, Beto», «Los anotados son Ana, Beto»: el rótulo sin sus dos puntos no es parte del primer nombre. Con la misma
 * palabra en otro lado («Lista Azul, Lista Roja») sí es su nombre.
 */
function sinPreambulo(s: string, sep: RegExp | string): string {
  const dicho = s.replace(NOMBRA_A, "");
  if (dicho !== s && nombreDePilaSeguro(dicho.split(sep)[0] ?? "")) return dicho;
  const primera = s.split(sep)[0] ?? "", palabras = palabrasDe(primera);
  let i = 0, cabeza = "";
  for (; i < palabras.length; i++) {
    const p = palabras[i] ?? "", k = nameKey(p);
    if (DE_CABEZA.has(k)) cabeza = k;
    // Con mayúscula y después del rótulo ya es el nombre: «Participantes De la Cruz».
    else if (!/^[-–—]+$/.test(p) && !(DE_RELLENO.has(k) && (!cabeza || p === k))) break;
  }
  if (!cabeza || nameKey(s.slice(primera.length)).split(/[^\p{L}]+/u).includes(cabeza)) return s;
  const queda = palabras.slice(i).join(" ");
  if (queda) {
    const sin = queda + s.slice(primera.length), ps = sin.split(sep).filter((p) => p.trim());
    // Uno solo que se lee como el encabezado de una columna («Asistentes Ana Paz») se sacaría entero.
    return TAMBIEN_EQUIPO.test(cabeza) && !(ps.every(empiezaConNombreDePila) && (ps.length > 1 || esEncabezado(s))) ? s : sin;
  }
  // El rótulo entero, con una coma o un guion en lugar de sus dos puntos.
  return s.slice(primera.length).replace(sep, "").trim();
}

/**
 * Los nombres de un renglón que empieza con su rótulo («Participantes Juan Pérez, María López», «Participantes: Ana, Beto»), sin él. Null
 * si es un título, o puede ser la fila de encabezados de los de abajo.
 */
function trasElRotulo(r: string, demas: readonly string[]): string | null {
  const dicho = sinTitulo(r), sep = separadorDe(dicho), s = dicho === r ? sinPreambulo(r, sep ?? /\t/) : dicho;
  if (s === r || !s || (!sep && demas.length > 0 && !esEncabezado(r))) return null;
  const ps = sep ? partes(s, sep) : ultimosDos(s);
  if (!ps.every((p) => pareceNombre(p) && !esEncabezado(p) && !presenta(p))) return null;
  // Sin dos puntos y encima de otros renglones puede ser el nombre de un evento («Invitados Boda Carla, Salón Imperial»): todos tienen que ser conocidos.
  const encima = dicho === r && sep !== undefined && demas.length > 0;
  const seguro = encima ? ps.every(empiezaConNombreDePila) : sep || ps.length > 1 ? ps.some(traeNombreDePila) : nombreDePilaSeguro(s);
  // «Sorteo: Licuadora, Plancha» dice qué se sortea. Con nombres que no se conocen, el rótulo tiene que ser de personas.
  const rotulo = palabrasDe(r.slice(0, Math.max(r.indexOf(":"), 0)) || (r.split(sep ?? /\t/)[0] ?? ""));
  if (!seguro && (encima || !rotulo.some((p) => DE_PERSONAS.has(nameKey(p))) || ps.length < 2 || demas.some(separadorDe) || !ps.every((p) => /^\p{Lu}/u.test(p) && conMayusculas(p)))) return null;
  return sep ? s : ps.join("\n");
}

/**
 * «Participantes Wayra, Inti» o «Participantes Feria Navidad, Stand Central», encima de renglones sin comas: puede ser gente con su rótulo o
 * el título de la lista, y no se sabe. Sus partes, para dejarlas a la vista y sin marcar. Vacío si no es eso.
 */
function rotuloConComa(primero: string, demas: readonly string[]): string[] {
  const [antes = "", ...otras] = partes(primero, COMAS);
  if (!otras.length || !demas.length || demas.some((r) => COMAS.test(r)) || palabrasDe(antes).length < 2 || !DE_CABEZA.has(nameKey(palabrasDe(antes)[0] ?? "")) || otras.some((p) => DE_CABEZA.has(nameKey(palabrasDe(p)[0] ?? "")))) return [];
  return partes(sinPreambulo(primero, COMAS), COMAS);
}

/** ¿Más de la mitad, y el primero, empiezan con un nombre de pila conocido? O todos lo traen junto a su apellido: «Mamani Juan, Quispe Ana». */
const conNombresDePila = (ps: readonly string[]): boolean => ps.every((p) => p.includes(" ") && traeNombreDePila(p)) || nombreDePilaSeguro(ps[0] ?? "") && ps.filter(empiezaConNombreDePila).length * 2 >= Math.max(ps.length, 3);
/**
 * ¿Las partes de un renglón pueden ser los datos de una sola persona («Mamani Quispe, Juan, 5to B», «Flores - Paz - Asociados»)? Con
 * tres o cuatro no se sabe si no son nombres de pila claros: el renglón queda entero y se ofrece separarlo. Los de otro alfabeto no
 * están en esa lista, y los que terminan en número («Mesa 4») se cuentan solos.
 */
function enDuda(ps: readonly string[]): boolean {
  if (ps.every((p) => /\d$/.test(p)) || !/[a-z]/i.test(ps.join(""))) return false;
  if (ps.some((p) => /^\d/.test(p))) return true;
  if (ps.length > 4) return !nombreDePilaSeguro(ps[0] ?? "") && empiezaConNombreDePila(ps[1] ?? "") && !ps.slice(2).some(empiezaConNombreDePila);
  return !conNombresDePila(ps);
}

/** Cada nombre con los dibujos que lo siguen, o con los que tiene delante si el renglón empieza con uno. */
function conSusDibujos(s: string): string[] {
  const van: string[] = [], delante = DIBUJO.test([...s][0] ?? "");
  let antes = false;
  for (const c of s) {
    const es: boolean = c === " " ? antes : DIBUJO.test(c) || DEL_DIBUJO.test(c);
    if (!van.length || (es !== antes && es === delante)) van.push(c);
    else van[van.length - 1] += c;
    antes = es;
  }
  return van.map((p) => p.trim());
}
/** Con un guion, una barra o un dibujo: solo si de verdad separan nombres. «Ana-María», «24/12» y «Ana Paz - Ventas» quedan como están. `dicho`: ya se sabe que son varias personas. */
function porGuionOBarra(entero: string, dicho: boolean): string[] | null {
  if (entero.includes("://")) return null;
  const van = (ps: string[]): boolean => ps.length > 2 && ps.every((p) => pareceNombre(p) && !esFrase(p)) && (dicho || conNombresDePila(ps));
  // «Ana 🎉 Beto 🔥 Carla»: el dibujo que va detrás de cada nombre, o delante, los separa. El que dice algo (✅, ❌) queda con el suyo.
  const conDibujo = DIBUJO.test(entero) ? conSusDibujos(entero) : [];
  if (van(conDibujo.map(sinDibujo))) return sinDibujos(conDibujo.join("\n")).split("\n");
  for (const sep of [/ [-–—] /, "/", "-"]) {
    const ps = sinPreambulo(entero, sep).split(sep).map((p) => p.trim()).filter(Boolean);
    if (van(ps) && (sep !== "-" || ps.length > 3 || ps.every((p) => p.includes(" ")))) return ps;
  }
  return null;
}

/** «1) Ana, 2) Beto, 3) Carla», «1. Ana 2. Beto»: cada persona sin su número, si van de corrido desde el 1. */
function porNumero(s: string): string[] | null {
  const de = [...s.matchAll(/(?:^|[\s,;])\(?(\d{1,3})(?:\.-?|[)\u00ba\u00b0]|-)\s*(?=\p{L})/gu)];
  if (de.length < 2 || de[0]?.index !== 0 || de.some((m, i) => Number(m[1]) !== i + 1)) return null;
  return de.map((m, i) => s.slice(m.index + m[0].length, de[i + 1]?.index).replace(/[\s,;]+$/, ""));
}
/** «Equipo rojo: Ana, Beto» en cada renglón: la gente de todos, sin el rótulo de cada equipo. «Ana: pan, queso» dice qué trae Ana. */
function porEquipos(renglones: readonly string[]): string[] | null {
  if (renglones.length < 2 || !renglones.every((r) => /^\s*\p{L}[^:]{0,60}:[^:]+$/u.test(r) && !SOBRE.test(r) && !PARA.test(r) && !empiezaConNombreDePila(r))) return null;
  const van = renglones.map((r) => partes(sinDespedida(r.slice(r.indexOf(":") + 1)), COMAS).flatMap(ultimosDos));
  return van.every((ps) => ps.length > 1 && ps.every(pareceNombre) && ps.some(empiezaConNombreDePila)) ? van.flat() : null;
}

/** El dato que acompaña a un nombre: un correo, un teléfono, un número. */
const esDato = (p: string): boolean => p.includes("@") || !hayLetra(p);
/** Lo que cierra un nombre y no es otra persona: «Rojas, Mateo, Jr.». */
const SUFIJO = /^(?:jr|sr|ii|iii|iv)\.?$/i;
const sonNumeros = (ps: readonly string[]): boolean => ps.every((p) => /^\d+$/.test(p));
/** Un correo o un usuario, «@ana_paz». */
const esDireccionDe = (s: string): boolean => esCorreo(s) || /^@[^\s@]+$/.test(s);
/** ¿Ese correo puede ser de esa persona? «ana.paz@…» sí de Ana Paz, «beto@…» no. */
function esSuCorreo(correo: string, nombre: string): boolean {
  const at = correo.indexOf("@"), usuario = nameKey(at ? correo.slice(0, at) : correo.slice(1));
  return nameKey(nombre).split(/[^\p{L}\p{N}]+/u).some((p) => p.length > 2 && usuario.includes(p));
}

/** «"Rojas, Beto"» sin las comillas que le puso una planilla. Las de un apodo se quedan. */
const sinComillas = (p: string): string => (p.length > 2 && p.startsWith('"') && p.endsWith('"') && p.includes(",") && p.indexOf('"', 1) === p.length - 1 ? p.slice(1, -1).trim() : p);

/** Alguien de un renglón, y si trae detrás de su coma un dato suyo. */
interface Parte {
  dice: string;
  conDato: boolean;
}

/**
 * Las personas de un renglón. El correo o el número que sigue a un nombre es de esa persona, y va detrás de su coma: la lista toma solo
 * el nombre. Un correo solo es alguien si ya venía otro, si el nombre de adelante trae su dirección o si no es de quien está adelante.
 */
function repartir(entero: string, sep: RegExp): Parte[] {
  const s = sinDespedida(entero);
  let ps = partes(s, sep);
  // «Ana, Beto; Carla» mezcla los dos separadores. «Mamani, Juan; Quispe, Ana» no: ahí cada parte es una persona.
  if (sep !== COMAS && ps.some((p) => COMAS.test(p)) && !ps.every((p) => partes(p, COMAS).length === 2)) ps = ps.flatMap((p) => partes(p, COMAS));
  if (sonNumeros(ps)) return ps.map((dice) => ({ dice, conDato: false }));
  if (ps.length > 1) ps = [...ps.slice(0, -1), ...ultimosDos(ps[ps.length - 1] ?? "")];
  // Con un correo detrás de cada nombre, cada uno es del que tiene adelante aunque no se parezcan.
  const deADos = ps.length % 2 === 0 && ps.every((p, i) => esDireccionDe(p) === (i % 2 === 1));
  const van: Parte[] = [];
  let conDireccion = false;
  for (const crudo of ps) {
    // «Ana, "Rojas, Beto", Carla»: la celda con una coma adentro, sin sus comillas.
    const dice = sinComillas(sinCorreo(crudo).trim()), ultimo = van[van.length - 1], suelto = esDireccionDe(dice);
    const esOtro = suelto && !deADos && (!ultimo || conDireccion || esDireccionDe(ultimo.dice) || !esSuCorreo(dice, ultimo.dice));
    if (ultimo && SUFIJO.test(dice)) ultimo.dice += ` ${dice}`;
    else if (ultimo && esDato(dice) && !esOtro) Object.assign(ultimo, { dice: `${ultimo.dice}, ${dice}`, conDato: true });
    else {
      van.push({ dice, conDato: false });
      conDireccion = dice !== crudo;
    }
  }
  return van;
}
const personasDe = (s: string, sep: RegExp): string[] => repartir(s, sep).map((p) => p.dice);

/**
 * Los nombres de un renglón, si de verdad son varios: tres o más, y sin nada que diga que son los datos de una sola persona. Con dos
 * no se sabe («Mamani, Juan»), y se pregunta. `dicho`: ya se sabe que son varias personas, porque lo dice su título o lo eligió quien
 * organiza.
 */
function delRenglon(crudo: string, dicho = false): string[] | null {
  const entero = crudo.trim(), conSuDireccion = porDireccion(sinTitulo(entero));
  if (conSuDireccion) return conSuDireccion;
  // Una fila de una planilla con comillas es de una tabla.
  if (entero.startsWith('"')) return null;
  const rotulado = sinTitulo(entero), sep = separadorDe(rotulado), s = sep ? sinDespedida(sinPreambulo(rotulado, sep)) : sinCorreo(rotulado);
  const conRotulo = dicho || rotulado !== entero || (sep !== undefined && sinPreambulo(rotulado, sep) !== rotulado && palabrasDe(rotulado.split(sep)[0] ?? "").some((p) => DE_PERSONAS.has(nameKey(p))));
  if (!sep) {
    return porGuionOBarra(s, conRotulo) ?? (rotulado !== entero && s ? ultimosDos(s) : null);
  }
  const ps = partes(s, sep).map(sinCorreo), otraCosa = ps.filter((p) => dicenOtraCosa(p)).length;
  if (ps.length > 1 && ps.every(esDireccionDe)) return ps;
  // Una fila de encabezados, «Ana Paz, Contadora, La Paz» y una frase con comas no son una lista de nombres. «Mesa 1, Mesa 2, Mesa 3» sí.
  if (partes(rotulado, sep).filter(esEncabezado).length > 1 || (otraCosa > 0 && otraCosa < ps.length) || ps.some(esFrase)) return null;
  // Una fila copiada de una planilla puede ser una sola persona: se pregunta.
  if (!conRotulo && sep === SEPARAN[0] && !ps.every((p) => p.includes(" ") && empiezaConNombreDePila(p))) return null;
  const repartidas = repartir(s, sep), van = repartidas.map((p) => p.dice);
  if (van.length > 1 && (van.every((p) => COMAS.test(p)) || partes(rotulado, sep).every((p) => p.includes("<")))) return van;
  if (van.length > 1 && van.every(esDireccionDe)) return van;
  if (van.length < 3 || repartidas.some((p) => p.conDato) || van.some(quedaEnDuda)) return null;
  return conRotulo || sonNumeros(ps) || !enDuda(van) ? van : null;
}

/** A quién se mandó un correo. */
const PARA = /^\s*(?:para|to|cc|cco|bcc)\s*:\s*/i;
/** Lo copiado del encabezado de un correo: cada persona de Para y de Cc en su renglón, sin el rótulo ni la dirección. Null si no es eso: «Para: todos» en el medio de una lista es de quien lo escribió. */
function deUnCorreo(renglones: readonly string[]): string[] | null {
  const llenos = renglones.filter((r) => r.trim()), deCorreo = llenos.filter((r) => PARA.test(r));
  if (!deCorreo.length || !(deCorreo.length === llenos.length || deCorreo.some((r) => r.includes("@")) || llenos.some((r) => SOBRE.test(r)))) return null;
  return renglones.flatMap((r) => {
    if (SOBRE.test(r) || (!PARA.test(r) && !(r.includes("<") && r.includes("@")))) return [sinCorreo(r)];
    const s = r.replace(PARA, "").trim(), sep = separadorDe(s);
    if (!sep) return [sinCorreo(s)];
    const ps = partes(s, sep);
    // «Paz, Ana <ana@example.org>» es una sola: con comas son varias si cada una trae su dirección.
    return sep !== COMAS || ps.every((p) => p.includes("<") || esCorreo(p)) ? ps.map(sinCorreo) : (delRenglon(s, true) ?? [sinCorreo(s)]);
  });
}

/** Todos se leen como nombres («Ana Paz»), o todos son de los que juegan con un número («Mesa 4»). */
const sonTodasPersonas = (ps: readonly string[]): boolean => ps.every(pareceNombre) || ps.every((p) => /\p{L} ?\d+$/u.test(p));

/** ¿Esta tabla puede ser una lista partida en columnas, con una persona en cada celda? Sin encabezado y con nombres en todas: la ventana pregunta. */
export function personaPorColumna(t: Table): boolean {
  const llenas = t.columns.filter((_, c) => t.rows.some((r) => limpio(r[c] ?? ""))).length;
  if (t.suelta || t.headerDetected || t.unida !== undefined || llenas < (t.rows.length > 1 ? 3 : 2)) return false;
  return sonTodasPersonas(t.rows.flat().map(limpio).filter(Boolean));
}

/** La misma tabla, con cada celda como una persona. Guarda la de antes, para poder volver. */
export const cadaCelda = (t: Table): Table => ({
  ...tablaDe(t.rows.flatMap((r) => (t.partes ? t.partes.map((c) => r[c] ?? "") : r.slice(0, t.unida))).map(limpio).filter(Boolean).map((celda) => (noEsNombre(celda) ? { nombre: cleanName(celda), motivo: "frase" } : { nombre: cleanName(celda) })), "texto"),
  skipped: t.skipped,
  columnas: t,
});

/** ¿Son renglones con varias personas en cada uno? */
function dePersonas(texto: string): boolean {
  const t = parseTable(texto);
  return t !== null && (vanDesparejos(t, texto) || personaPorColumna(t));
}

/** Lo que se pegó, con un nombre por renglón si todo era un único renglón largo, con su título encima o sin él. Lo demás vuelve igual. `dicho`: quien organiza ya dijo que son varias personas. */
export function enRenglones(texto: string, dicho = false): string {
  const renglones = texto.split(/\r\n?|\n/), llenos = renglones.filter((r) => r.trim());
  const [primero = "", segundo = "", ...otros] = llenos, demas = llenos.slice(1);
  // El saludo no es de la lista, y los nombres que trae al lado sí. Con dos puntos y en un solo renglón los lee `delRenglon`.
  const saludo = saluda(primero) && (demas.length || sinTitulo(primero) === primero) ? trasElSaludo(primero) : "";
  if (saludo && !saluda(saludo)) return enRenglones([saludo, ...demas].join("\n"), dicho);
  const conTitulo = llenos.length === 2 && encabeza(primero), unico = llenos.length === 1 && !PARA.test(primero) ? primero : conTitulo ? segundo : "";
  // Debajo de «Nombre» hay una columna, y su fila puede ser «Mamani, Quispe, Juan». Debajo de «Participantes», personas.
  const van = porEquipos(llenos) ?? (unico && porNumero(sinTitulo(unico.trim()))) ?? (unico ? delRenglon(unico, dicho || (conTitulo && (!esEncabezado(primero) || DE_TITULO.test(claveDe(primero))))) : null);
  if (van) return van.join("\n");
  // Un saludo con comas encima de otros renglones con comas parecía una fila más.
  if (otros.length && saluda(primero) && llenos.every((r) => separadorDe(r))) return enRenglones(demas.join("\n"));
  // Un título encima de renglones con varias personas tampoco: «Invitados:» sobre «Ana, Beto, Carla».
  if (otros.length && !separadorDe(primero) && (esTitulo(primero) || primero.trim().endsWith(":")) && demas.every((r) => separadorDe(r)) && dePersonas(demas.join("\n"))) return enRenglones(demas.join("\n"));
  const nombres = PARA.test(primero) ? null : trasElRotulo(primero.trim(), demas);
  if (nombres) return enRenglones([nombres, ...demas].join("\n"), dicho);
  // Una dirección por persona dice cuántas son. Solo correos, si todos los renglones lo son: pueden ser dos columnas de una planilla.
  const soloCorreos = llenos.every((r) => partes(r, separadorDe(r) ?? COMAS).every(esCorreo));
  const sin = deUnCorreo(renglones) ?? renglones.flatMap((r) => ((soloCorreos || r.includes("<")) && porDireccion(r.trim())) || [sinCorreo(r)]);
  return sin.length !== renglones.length || sin.some((r, i) => r !== renglones[i]) ? sin.join("\n") : texto;
}

/** El rótulo que se le sacó al primer nombre y también puede ser parte del de un equipo («Alumnos Ana, Beto»), para decirlo. Vacío si no se sacó, o si sus dos puntos ya lo dicen. */
export function rotuloSacado(crudo: string, van: string): string {
  const primero = (crudo.split(/\r\n?|\n/).find((r) => r.trim()) ?? "").trim(), k = nameKey(palabrasDe(primero)[0] ?? "");
  if (!DE_CABEZA.has(k) || !TAMBIEN_EQUIPO.test(k) || primero.includes(":")) return "";
  return primero.slice(0, Math.max(0, primero.indexOf(van.trim().split("\n")[0] ?? ""))).trim();
}

/** Los renglones con comas del cuadro, cada persona en el suyo: lo eligió quien organiza, y lo puede deshacer. `saltar`: por los que ya dijo que no. */
export function separarPersonas(texto: string, saltar: (renglon: string) => boolean = () => false): string {
  const todo = enRenglones(texto, true);
  if (!texto.trim().includes("\n")) {
    if (todo.includes("\n")) return todo;
    // «Ana Paz y Beto Luna y Carla», «Ana. Beto. Carla.», o cinco palabras o más y casi todas nombres de pila.
    const varios = [/ (?:y|e|and|&) /, /\. +/].map((sep) => texto.trim().replace(/\.$/, "").split(sep)).find((ps) => ps.length > 2 && ps.every((p) => p.length > 1 && pareceNombre(p)));
    const palabras = palabrasDe(texto), dos = texto.includes(",") ? [] : varios ?? ultimosDos(texto.trim());
    if (dos.length > 1) return dos.join("\n");
    if (palabras.length > 4 && palabras.every(pareceNombre) && palabras.filter(nombreDePilaSeguro).length * 3 >= palabras.length * 2) return palabras.join("\n");
  }
  // Si ya se ve que en todos hay personas, «Fito, La Chela» son dos aunque el segundo no se lea como un nombre.
  const tabla = parseTable(texto), enTodos = tabla !== null && vanDesparejos(tabla, texto);
  // Con otros renglones que sí son de personas («Dani, Eva» también), «Ana Paz, La Paz, Bolivia» y «Ana Paz, Caja, 70012345» son los datos de Ana. Si es lo único que hay, se separa: para eso se tocó.
  const sonVarias = (r: string): boolean => traeVarias(r) || comasPorJuntar(r).renglones.length > 0, hayOtros = texto.split("\n").some((r) => !saltar(r) && sonVarias(r));
  return texto.split("\n").flatMap((r) => (!saltar(r) && ((enTodos && COMAS.test(r)) || (hayOtros ? sonVarias(r) : conVariasComas(r).length > 0)) ? personasDe(sinPreambulo(sinTitulo(r.trim()), COMAS), COMAS) : [r])).join("\n");
}

/**
 * ¿Los renglones por los que se pregunta la coma pueden ser varias personas? «Dani, Eva» sí. Solo si todos empiezan con un nombre de
 * pila conocido y ninguno se repite: con «Mamani, Wayra» el apellido entraría al sorteo como si fuera alguien.
 */
export function puedenSerVarias(preguntados: readonly string[], texto: string): boolean {
  const antesDe = (r: string): string => (r.split(",")[0] ?? "").trim(), veces = new Map<string, number>();
  for (const r of texto.split("\n")) veces.set(antesDe(r), (veces.get(antesDe(r)) ?? 0) + 1);
  return preguntados.length > 0 && preguntados.every((r) => nombreDePilaSeguro(antesDe(r)) && (veces.get(antesDe(r)) ?? 0) < 2);
}

/**
 * ¿Son renglones de nombres con comas y cada uno con otra cantidad? No es una planilla: leída así, el renglón más largo queda afuera.
 * Va al cuadro como está, que pregunta. «Rojas, Mateo, Jr» no es de tres.
 */
export function vanDesparejos(t: Table, texto: string): boolean {
  // Unas comillas en el medio son de un apodo. Al principio de una celda, de una planilla.
  if (t.headerDetected || /\t|;(?!\s*(?:\n|$))|(?:^|[,\n])[^\S\n]*"/.test(texto)) return false;
  const llenos = texto.split(/\r\n?|\n/).filter((r) => r.trim()), filas = quitarNumeracion(llenos.join("\n")).text.split("\n").map((r) => partes(r, COMAS).filter((p) => !SUFIJO.test(p)));
  // Con la misma cantidad de comas en todos, lo que falta es una celda vacía.
  if (new Set(llenos.map((r) => r.split(",").length)).size < 2) return false;
  const mas = filas.reduce((n, f) => Math.max(n, f.length), 0);
  if (mas < 3 || !filas.some((f) => f.length < mas)) return false;
  // Con un título encima, las personas son las de los demás. Alguna puede no leerse como un nombre: «La Chela», «Gabi (5to B)».
  const celdas = (filas[0]?.length === 1 && filas.slice(1).every((f) => f.length > 1) ? filas.slice(1) : filas).flat().map(limpio);
  return sonTodasPersonas(celdas) || (!celdas.some((c) => /^\d/.test(c) || esDato(c) || dicenOtraCosa(c) || esEncabezado(c)) && celdas.filter(pareceNombre).length * 3 >= celdas.length * 2);
}

/** «Ana; Beto; Carla», escrito a mano y sin ninguna coma: todo el cuadro es un renglón con varias personas. */
export const unRenglonDeVarias = (texto: string): boolean => !texto.trim().includes("\n") && !texto.includes(",") && separarPersonas(texto).includes("\n");

/** Lo que se escribe en el lugar de un nombre: con comas siempre son varios, y con otro separador si se leen como nombres. */
export function enPartes(escrito: string): string[] {
  const ps = escrito.includes(",") ? escrito.split(",") : (delRenglon(escrito) ?? [escrito]);
  return ps.map((p) => p.trim().replace(/\s+/g, " ")).filter(Boolean);
}

/* ------------------------------------------------------------------ un chat copiado */

/** Un mensaje: quién y qué dijo. El primer renglón es el del sello. Sin autor es un aviso del chat, o un renglón con hora que no dice de quién es. */
interface Mensaje {
  autor: string | null;
  dice: string[];
}

/** Lo que cuenta un aviso del chat, sin tildes ni mayúsculas y entre espacios. */
const AVISOS = (
  " se unio | creo el grupo | creo este grupo | cambio el | cambio la | cambio su | cambio este | cambiaste | anadio a | agrego a | anadiste a | agregaste a | elimino a | eliminaste a | salio | saliste | ahora es admin| fijo un | cifrados de extremo a extremo|" +
  " joined | created group | created this | changed the | changed this | changed their | changed to | you changed | added | removed | left | was added | is now an admin | pinned a | end-to-end encrypted|" +
  " entrou | criou o grupo | criou este | mudou o | mudou a | mudou de | mudou para | alterou | adicionou | removeu | saiu | fixou uma | criptografia de ponta a ponta| criptografadas de ponta"
).split("|");
const esAviso = (s: string): boolean => {
  const k = ` ${nameKey(s)} `;
  return AVISOS.some((a) => k.includes(a));
};

/** Lo que sigue al sello de un mensaje, y qué tan seguro es que sea de un chat: con la hora sola también se escribe un horario. */
interface Sellado {
  resto: string;
  seguro: "hora" | "fecha" | "chat";
}

/** «[10:21, 24/12/2026] …», «24/12/26, 10:21 a. m. - …», «10:21 - …», el de Zoom y el de Telegram. */
function trasElSello(renglon: string): Sellado | null {
  const l = renglon.replace(/^\s+/, "").replace(/^[\u200e\u200f\ufeff]+/, "");
  if (l.startsWith("[")) {
    const j = l.indexOf("]"), sello = l.slice(1, j);
    return j > 0 && j < 45 && esSello(sello) ? { resto: l.slice(j + 1), seguro: conDia(sello) ? "chat" : "hora" } : null;
  }
  // El de Telegram lleva el nombre adelante y el mensaje debajo: «Ana Paz, [24/12/2026 10:21]».
  const fin = l.trimEnd(), j = fin.endsWith("]") ? fin.lastIndexOf(", [") : -1;
  if (j > 0 && fin.length - j < 45 && conDia(fin.slice(j + 3, -1)) && esSello(fin.slice(j + 3, -1))) return { resto: `${fin.slice(0, j).replace(/:/g, " ")}: `, seguro: "chat" };
  // El que guarda Zoom: «10:21:33 From Ana Paz to Everyone: yo», con el mensaje al lado o debajo.
  const zoom = /^\d{1,2}:\d{2}:\d{2}\s(?:\s?From|\s?De)\s/.exec(l), hastaAca = zoom ? l.indexOf(":", zoom[0].length) : -1;
  if (zoom && hastaAca > 0) {
    const quien = l.slice(zoom[0].length, hastaAca).replace(/\s+/g, " "), hasta = Math.max(...[" to ", " To ", " a ", " para "].map((a) => quien.lastIndexOf(a)));
    if (hasta > 0) return { resto: `${quien.slice(0, hasta)}: ${l.slice(hastaAca + 1)}`, seguro: "chat" };
  }
  const m = /\s[-–—]\s/.exec(l.slice(0, 50)), sello = m ? l.slice(0, m.index) : "";
  return m && esSello(sello) ? { resto: l.slice(m.index + 3), seguro: conDia(sello) ? "fecha" : "hora" } : null;
}

function mensajeDe(resto: string): Mensaje {
  const at = resto.indexOf(":"), crudo = at < 0 ? "" : resto.slice(at + 1).replace(/^ /, "");
  // Quien no está agendado sale con una virgulilla delante del nombre que se puso.
  const autor = cleanName(limpio(at < 0 ? "" : resto.slice(0, at)).replace(/^~\s*/, ""));
  if (!autor || (at + 1 < resto.length && !/\s/.test(resto[at + 1] ?? "")) || autor.length > 80 || esAviso(autor)) return { autor: null, dice: [at < 0 && !esAviso(resto) ? limpio(resto) : ""] };
  // «imagen omitida», «<Multimedia omitido>»: lo escribe la aplicación en lugar de lo que se mandó.
  const dice = /^<[^>]*>$|\b(?:omitid[oa]|omitted)$/.test(nameKey(crudo)) ? "" : limpio(crudo);
  // El teléfono marca con un carácter que no se ve lo que escribió la aplicación y no la persona.
  const deLaAplicacion = crudo.startsWith("\u200e") || nameKey(dice).startsWith(nameKey(autor)) || nameKey(dice).includes("extremo a extremo") || nameKey(dice).includes("end-to-end") || nameKey(dice).includes("ponta a ponta");
  return deLaAplicacion && esAviso(dice) ? { autor: null, dice: [""] } : { autor, dice: [dice] };
}

/** La lista que vino adentro de un mensaje, con lo que decía encima. */
interface ListaDeUnMensaje {
  van: string[];
  aparte: string[];
  titulos: string[];
}

/** Un renglón que puede ser alguien: no es una frase ni un rótulo. */
const puedeSerAlguien = (r: string): boolean => pareceNombre(r) && !noEsNombre(r, true);
/** Un renglón que puede ser alguien aunque tenga cinco palabras, una coma o un número: queda a la vista. «si falta alguien me avisan» no. */
const quizasAlguien = (r: string): boolean =>
  hayLetra(r) && !noEsNombre(r, true) && !esTitulo(r) && !esDespedida(r) && (pareceNombre(r) || traeNombreDePila(r) || palabrasDe(r).length < 3 || /\s\p{Lu}/u.test(r));

/** Numerada o con viñetas, o un renglón para cada uno debajo de su título. */
function listaDelMensaje(dice: readonly string[]): ListaDeUnMensaje | null {
  const rs = dice.map(limpio).filter(Boolean);
  const primero = rs.findIndex(empiezaNumerada), ultimo = rs.map(empiezaNumerada).lastIndexOf(true);
  if (primero >= 0 && ultimo > primero) {
    const num = quitarNumeracion(rs.slice(primero, ultimo + 1).join("\n"));
    if (num.lineas >= 2) {
      const sueltas = new Set(num.sueltas), van = num.text.split("\n").map((r) => r.trim()).filter((r) => r && !sueltas.has(r));
      // Quien se sumó sin poner su número no se pierde: queda a la vista.
      const resto = [...rs.slice(0, primero), ...num.sueltas, ...rs.slice(ultimo + 1)].filter((r) => quizasAlguien(r) && !deQueEs(r));
      if (van.length >= 2) return { van, aparte: resto, titulos: rs.slice(0, primero) };
    }
  }
  const [titulo = "", ...resto] = rs;
  const conTitulo = titulo.endsWith(":") || presenta(titulo);
  const nombres = conTitulo ? resto : rs, titulos = conTitulo ? [titulo] : [];
  const completo = (r: string): boolean => puedeSerAlguien(r) && r.includes(" ") && conMayusculas(r);
  const deNombre = conTitulo ? puedeSerAlguien : completo, van = nombres.filter(deNombre);
  // Uno que no se lea como un nombre no esconde a los demás: queda a la vista.
  if (van.length >= (conTitulo ? 2 : 3) && van.length * 5 >= nombres.length * 4) return { van, aparte: nombres.filter((r) => !deNombre(r)), titulos };
  if (!conTitulo && resto.length > 1 && !completo(titulo) && resto.every(completo)) return { van: resto, aparte: puedeSerAlguien(titulo) ? [titulo] : [], titulos: [titulo] };
  // «Lista: Ana, Beto y Carla», todo en un renglón.
  const enUno = rs.length === 1 && conTitulo ? delRenglon(titulo) : conTitulo && resto.length === 1 ? delRenglon(resto[0] as string, true) : null;
  return enUno && enUno.length > 2 ? { van: enUno, aparte: [], titulos } : null;
}

/** Los premios, las reglas y lo que hay que llevar también se escriben como una lista. */
const DE_COSAS =
  /\b(?:premios?|prizes?|reglas?|rules?|regras?|bases|requisitos?|condicion(?:es)?|pasos|steps|instruccion(?:es)?|instructions?|(?:como|para) participar|how to|traer|traemos|llevar|llevamos|bring|compras?|comprar|traiga[ns]?|cosas|menu|horarios?|programa|temas|regalos?|gifts?|sorteamos|se sortean?)\b/;
const DE_GENTE =
  /\b(?:participantes?|participants?|participan|anotad[oa]s?|inscrip?t[oa]s?|asistentes?|asisten|invitad[oa]s?|comprador(?:es|as?)?|jugador(?:es|as?)?|concursantes?|personas|gente|nombres?|attendees?|attending|guests?|players?|people|names?)\b/;
/** Quiénes están en la lista. «Gente» y «personas» no: también saludan («Hola gente») y cuentan («Para 20 personas»). */
const LOS_DE_LA_LISTA =
  /\b(?:participantes|participants|participan|anotad[oa]s|inscrip?t[oa]s|asistentes|asisten|invitad[oa]s|comprador(?:es|as)|jugador(?:es|as)|concursantes|nombres|attendees|attending|guests|players|names)\b/;
/** «Para los participantes:», «Cada participante debe:», «Los inscritos reciben:» dicen algo de ellos, y no quiénes son. */
const ANTES_DE_OTRA_COSA = /\b(?:para|cada|for|each|every)(?: (?:l[oa]s|the|todos l[oa]s|all))? $/;
/** Un título nombra a los de su lista y nada más: «Los anotados del sábado», «Participantes (3)». «Los invitados van a necesitar» es una frase. */
const CIERRA_EL_TITULO = /^(?:$|[\d(:.!]|(?:de|del|por|para|al|of|for|from|hoy|turno|son|are)\b|[-–]|(?:confirmad|inscri|anotad|aprobad|final|oficial))/;
const HACEN_ALGO = /\b(?:recib\p{L}*|gan\p{L}*|pued\p{L}*|deb\p{L}*|tien\p{L}*|llev\p{L}*|tra(?:er|en|igan)|elig\p{L}*|get|win|must|can|will|should|need|receive|necesit\p{L}*|olvid\p{L}*)\b/u;
/** De qué dice un título que es su lista. Con las dos cosas manda la primera: «Premios para los participantes», «Anotados para los premios». */
function deQueEs(titulo: string): "gente" | "cosas" | "quizas" | null {
  const k = nameKey(titulo), cosas = k.search(DE_COSAS), gente = k.search(DE_GENTE), estos = k.search(LOS_DE_LA_LISTA);
  if (cosas >= 0 && (gente < 0 || cosas < gente)) return "cosas";
  if (gente >= 0) return cosas < 0 && estos >= 0 && !ANTES_DE_OTRA_COSA.test(k.slice(0, estos)) && !HACEN_ALGO.test(k.slice(estos)) && CIERRA_EL_TITULO.test(k.slice(estos).replace(/^\p{L}+\s*/u, "")) ? "gente" : "quizas";
  return presenta(titulo) ? "quizas" : null;
}
/** «ana», «ana paz», «ana paz luna»: el nombre y cada uno de sus principios, para buscar sin recorrer a todos. */
const principiosDe = (nombre: string): string[] => nameKey(nombre).split(" ").map((_, i, ps) => ps.slice(0, i + 1).join(" "));
const esElMismo = (a: string, b: string): boolean => a === b || a.startsWith(`${b} `) || b.startsWith(`${a} `);

/** ¿Es una lista de personas? Está quien escribió, o lo dice su título. Si puede ser y no se sabe, sus renglones se tienen que leer como nombres. */
function esDePersonas(l: ListaDeUnMensaje, autores: readonly string[], listas: readonly ListaDeUnMensaje[]): boolean {
  const claves = l.van.map((n) => nameKey(n));
  if (claves.some((k) => autores.some((a) => esElMismo(a, k)))) return true;
  const es = l.titulos.map(deQueEs).filter((x) => x !== null).pop();
  if (es === "gente") return true;
  // «Sorteo de premios:» encima de Ana Paz, Beto Luna y Carla: son personas, diga lo que diga el título.
  if (es === "cosas") return l.van.filter((r) => traeNombreDePila(r) && puedeSerAlguien(r)).length * 5 >= l.van.length * 4;
  if (!es && autores.length > 1 && !listas.some((otra) => otra !== l && otra.van.some((n) => claves.includes(nameKey(n))))) return false;
  // «Lista:» presenta nombres de cualquier lugar. «En el sorteo de hoy:» también puede presentar lo que se sortea.
  const conPila = l.van.some(traeNombreDePila) || l.titulos.some((t) => /\blist[ae]?\b/.test(nameKey(t)));
  return conPila && l.van.filter((r) => traeNombreDePila(r) || (r.includes(" ") && conMayusculas(r))).length * 2 >= l.van.length;
}

type Escrito = Mensaje & { autor: string };

/** ¿Escribió una persona? Un teléfono o un nombre conocido. «Taller», «Grupo A» y «Nota» son el rótulo de un horario. */
const firmaAlguien = (m: Escrito): boolean => esTelefono(m.autor) || (traeNombreDePila(m.autor) && !dicenOtraCosa(m.autor));

/**
 * ¿Es un chat de verdad? Con el sello de uno, sí. Con la fecha adelante, si hay más de un mensaje o si empieza así. Con la hora sola tiene
 * que empezar así, los que escriben tienen que ser personas y lo que dicen no pueden ser nombres: «10:00 - Taller: Ana Paz» es un horario.
 */
function esUnChat(sellos: readonly Sellado[], escribieron: readonly Escrito[], antes: number): boolean {
  if (sellos.some((s) => s.seguro === "chat")) return true;
  if (sellos.some((s) => s.seguro === "fecha")) return sellos.length > 1 || !antes;
  // «Ana Paz y Beto Ruiz», «Ana Paz (5to)» y «Beto Ruiz - Ventas» también son nombres.
  const nombra = (dice: string): boolean => {
    const quienes = ultimosDos((dice.split(/ [-–—(]|\(/)[0] ?? "").trim());
    return (conMayusculas(dice) && puedeSerAlguien(dice)) || quienes.every((q) => conMayusculas(q) && puedeSerAlguien(q)) || delRenglon(dice, true) !== null;
  };
  const nombran = escribieron.filter((m) => nombra(m.dice[0] ?? "")).length;
  return !antes && escribieron.length > 1 && escribieron.filter(firmaAlguien).length * 2 >= escribieron.length && nombran * 2 < escribieron.length;
}

/** Para comparar a quien escribió con quien está en la lista con su ✅. */
const sinMarcas = (n: string): string => nameKey(marcasDe(n) ? sinDibujo(n) : n);
/** Para comparar a alguien en dos copias de la misma lista: sin el tilde ni el dibujo que se le agregó. */
const claveEnLista = (n: string): string => nameKey(n.replace(/[\p{Extended_Pictographic}\ufe0f\u200d]/gu, " "));

/**
 * Las listas de un chat, de la primera a la última. En un grupo cada uno copia la lista y se suma al final: las que comparten más de la
 * mitad son la misma, vale la última, y quien estaba en una de antes y ya no está queda a la vista. Con parte de la gente y nadie
 * nuevo («Ya pagaron») vale la entera. Las que comparten poco son otra lista (el otro turno), y entran las dos.
 */
function juntarListas(listas: readonly (readonly string[])[]): { van: (readonly string[])[]; anteriores: string[] } {
  const van: { nombres: readonly string[]; claves: Set<string> }[] = [], anteriores: string[] = [];
  for (const nombres of [...listas].reverse()) {
    const claves = new Set(nombres.map(claveEnLista));
    const comunes = (otras: Set<string>): number => [...claves].filter((k) => otras.has(k)).length;
    const igual = van.find((l) => comunes(l.claves) * 2 > Math.min(l.claves.size, claves.size));
    if (!igual) {
      van.unshift({ nombres, claves });
      continue;
    }
    const faltan = nombres.filter((n) => !igual.claves.has(claveEnLista(n)));
    if (faltan.length > 1 && comunes(igual.claves) === igual.claves.size) Object.assign(igual, { nombres, claves });
    else anteriores.push(...faltan);
  }
  return { van: van.map((l) => l.nombres), anteriores };
}

/** Los nombres que alguien dice de otros adentro de una frase: «yo y mi mamá Rosa Luna». */
const nombrados = (dice: string): string[] =>
  (dice.match(/\p{Lu}[\p{L}'’-]*(?: (?:(?:del|de|de la|de los) )?\p{Lu}[\p{L}'’-]*)*/gu) ?? []).filter((n) => traeNombreDePila(n) && puedeSerAlguien(n));
const RISA = /^(?:j[aei]|ha)+j?$/;
/** Lo que une a quien escribe con quien anota: «yo y Wayra», «mi hijo Inti», «para mi primo Tupac». */
const DE_LOS_SUYOS = juntoDe("y e a mi mis con para por va van tambien anoto anota anoten anotenme anotame pongan sumen sumenme hijo hija hijos hijas hermano hermana hermanos hermanas primo prima primos primas tio tia tios tias mama papa mami papi abuela abuelo amigo amiga amigos amigas novio novia esposo esposa suegra suegro sobrino sobrina companero companera");
/** Lo que queda de «yo y Wayra porfa» sin las palabras de siempre de las puntas: puede ser alguien, aunque su nombre no se conozca. Vacío si no parece nadie. */
function loQueNombra(p: string): string {
  const ps = palabrasDe(p).map((dice) => ({ dice, k: claveDe(dice).replace(/[^\p{L}\p{N}]/gu, "") })), suelta = ({ k }: { k: string }): boolean => !k || RISA.test(k) || DE_CHARLA.has(k) || DE_FRASE.has(k) || DE_LOS_SUYOS.has(k);
  let a = 0, b = ps.length;
  while (a < b && suelta(ps[a] as { k: string })) a++;
  while (b > a && suelta(ps[b - 1] as { k: string })) b--;
  const van = ps.slice(a, b).map((x) => x.dice).join(" ").replace(/[,.!]+$/, "");
  // «ya pagué» no nombra a nadie. En minúscula, algo tiene que decir que es otra persona: «yo y wayra», «wayra porfa».
  return ps.length < 8 && (/^\p{Lu}/u.test(van) || (b - a < 3 && van.length > 2 && (!a || DE_LOS_SUYOS.has(ps[a - 1]?.k ?? "")))) ? van : "";
}
/** Lo que se contesta en un grupo, sin nombrar a nadie. */
const DE_CHARLA = juntoDe(
  "si no ok oka okey dale va voy vamos se me mi mis te ya ahi es la lo al el un listo lista bueno buena buenisimo genial perfecto claro excelente lindo bien igual entro juego participo cuenten conmigo presente adentro sumo porfa " +
    "que tambien quiero feliz navidad yes yeah sure in am my count nice great cool lol sim nao beleza",
);
/**
 * A quiénes anota lo que alguien escribió, uno por uno: «wayra», «anoten a Beto Ruiz y Carla», «mi mamá rosa». Nadie se pierde callado: lo
 * que no es una respuesta de siempre queda a la vista, sin marcar.
 */
function anotados(dice: string): string[] {
  return partes(dice, COMAS).flatMap((parte) => {
    const s = parte.replace(SALUDO, ""), p = s.replace(/^y (?:a )?/i, "").replace(NOMBRA_A, ""), k = palabrasDe(claveDe(p));
    if (saluda(p)) return nombrados(p);
    const nombra = loQueNombra(p), otros = nombra ? ultimosDos(nombra) : [];
    if (!quizasAlguien(p)) return nombrados(p).length ? nombrados(p) : otros.filter(puedeSerAlguien);
    if (!k.some((x) => DE_CHARLA.has(x) || DE_FRASE.has(x) || RISA.test(x))) return ultimosDos(p).map((x) => x.replace(/^a /, ""));
    const dichos = nombrados(p);
    return dichos.length ? dichos : p !== s || traeNombreDePila(p) ? [p] : otros;
  });
}

/** Teams, Slack y Discord ponen a quien escribió y la hora en un renglón, y lo que dijo debajo: «[10:21] Ana Paz», «Ana Paz — hoy a las 10:21». */
function autorConSuHora(renglon: string): string | null {
  const l = limpio(renglon);
  if (l.length > 90 || !/\d[:h]\d{2}/.test(l)) return null;
  const j = l.startsWith("[") ? l.indexOf("]") : -1;
  if (j > 0) return esSello(l.slice(1, j)) && !l.includes(":", j) ? l.slice(j + 1).trim() || null : null;
  for (let i = l.indexOf(" "); i > 0; i = l.indexOf(" ", i + 1)) {
    if (!esSello(l.slice(i).replace(/^ [-–—] /, " ").replace(/[[\]]/g, ""))) continue;
    // Con otra hora adelante es un mensaje que termina en una: «10:21 - Ana Paz: llego a las 10:30».
    const quien = l.slice(0, i).replace(/[-–—,]$/, "").trim();
    return quien && !quien.includes(":") ? quien : null;
  }
  return null;
}
/** Un chat de esos, como el de Telegram. Igual que estaba si no lo es: hacen falta dos, con algo escrito debajo y firmados por personas. Un horario no lo cumple. */
function conAutorArriba(renglones: readonly string[]): string[] {
  // La hora sola debajo del nombre es del nombre.
  const juntos = renglones.filter((r) => r.trim()).reduce<string[]>((van, r) => {
    const antes = van[van.length - 1];
    if (antes !== undefined && esSello(r) && pareceNombre(antes)) van[van.length - 1] = `${antes} ${limpio(r)}`;
    else van.push(r);
    return van;
  }, []);
  const quienes = juntos.map(autorConSuHora), firman = quienes.filter((q) => q !== null);
  const conMensaje = quienes.every((q, i) => q === null || (i + 1 < quienes.length && quienes[i + 1] === null));
  if (firman.length < 2 || !conMensaje || quienes[0] === null || firman.filter((q) => traeNombreDePila(q) && !dicenOtraCosa(q)).length * 2 < firman.length) return [...renglones];
  return juntos.map((r, i) => (quienes[i] ? `${quienes[i]}, [1/1 10:00]` : r));
}

/** Las personas de un chat, o null si no es un chat. */
function leerChat(texto: string): Entrada[] | null {
  if (!/[\d\u0660-\u0669][:h][\d\u0660-\u0669]{2}/.test(texto)) return null;
  const renglones = conAutorArriba(texto.split(/\r\n?|\n/)).map((r) => ({ r, sello: trasElSello(r) }));
  // Con mensajes que dicen su fecha, un renglón con la hora sola es de adentro de un mensaje.
  const conFecha = renglones.some(({ sello }) => sello && sello.seguro !== "hora");
  const mensajes: Mensaje[] = [], sellos: Sellado[] = [], antes: string[] = [];
  for (const { r, sello } of renglones) {
    if (sello && !(conFecha && sello.seguro === "hora")) {
      sellos.push(sello);
      mensajes.push(mensajeDe(sello.resto));
    } else if (mensajes.length) mensajes[mensajes.length - 1]?.dice.push(r);
    else if (r.trim()) antes.push(limpio(r));
  }
  const escribieron = mensajes.filter((m): m is Escrito => m.autor !== null);
  if (!escribieron.length || !esUnChat(sellos, escribieron, antes.length) || esUnaPlanilla(texto)) return null;

  const van = new Map<string, Entrada>();
  /** Quienes entran, y el principio de cada uno: «Ana» ya está si escribió Ana Paz. */
  const estan = new Set<string>(), empiezan = new Set<string>();
  const poner = (nombre: string, motivo?: Motivo, vez = 0): void => {
    const k = vez ? `${sinMarcas(nombre)}\n${vez}` : sinMarcas(nombre);
    if (!nombre || van.has(k)) return;
    van.set(k, motivo ? { nombre, motivo } : { nombre });
    if (motivo) return;
    const suyas = principiosDe(nombre);
    estan.add(suyas[suyas.length - 1] ?? "");
    for (const p of suyas) empiezan.add(p);
  };
  const yaEsta = (nombre: string): boolean => {
    const suyas = principiosDe(nombre);
    return empiezan.has(suyas[suyas.length - 1] ?? "") || suyas.some((p) => estan.has(p));
  };
  const sinLosSuyos = (nombres: readonly string[]): string[] => sinDibujos(nombres.join("\n")).split("\n");
  /** Dos iguales en la misma lista pueden ser dos personas: entran los dos renglones, y la ventana lo pregunta. */
  const ponerLista = (nombres: readonly string[]): void => {
    const veces = new Map<string, number>();
    for (const n of sinLosSuyos(nombres)) {
      const k = sinMarcas(n), vez = veces.get(k) ?? 0;
      veces.set(k, vez + 1);
      poner(n, undefined, vez);
    }
  };
  const leidos = mensajes.map((m) => ({ m, lista: m.autor === null ? null : listaDelMensaje(m.dice) }));
  const todas = leidos.map((x) => x.lista).filter((l) => l !== null);
  const autores = [...new Set(escribieron.map((m) => nameKey(m.autor)))];
  // Los renglones que no dicen de quién son, sin el número de la lista: arriba del primer mensaje y adentro de cada uno.
  const sinNumeros = quitarNumeracion([...antes, ...mensajes.flatMap((m) => m.dice.slice(1)).map(limpio)].join("\n")).text.split("\n");
  const arriba = sinNumeros.slice(0, antes.length), escritos = sinNumeros.filter((r) => r.trim()), firmaron = escribieron.some(firmaAlguien);
  // Un renglón como «[24/12/2026 10:00] Nota: traer carnet» no es de nadie, y no aparta a la lista donde se copió, también si está numerada.
  const esUnaNota = escribieron.length === 1 && !firmaron && escritos.filter((r) => traeNombreDePila(r) && puedeSerAlguien(r)).length * 2 > escritos.length && (antes.length > 0 || !todas.some((l) => esDePersonas(l, autores, todas)));
  const listas = esUnaNota ? [] : todas.filter((l) => esDePersonas(l, autores, todas));
  if (listas.length) {
    const { van: buenas, anteriores } = juntarListas(listas.map((l) => l.van));
    for (const nombres of buenas) ponerLista(nombres);
    for (const n of anteriores) poner(sinDibujo(n), "anterior");
    for (const n of listas.flatMap((l) => l.aparte)) poner(sinDibujo(n), "mensaje");
  }
  // Con el rótulo de un horario adelante de la hora, las personas son las de los renglones.
  const sonRotulos = esUnaNota || (!todas.length && autores.length < 3 && !firmaron && escritos.filter(puedeSerAlguien).length > 1);
  // Lo de arriba del primer mensaje: el principio de otro mensaje cortado, o nombres que ya estaban. Una frase en el medio no los desmarca.
  const nombresDeAntes = arriba.filter(puedeSerAlguien).length;
  const estaban = !listas.length && nombresDeAntes > 1 && nombresDeAntes * 2 > antes.length;
  if (sonRotulos) ponerLista(escritos.filter(quizasAlguien));
  else if (estaban) ponerLista(arriba.filter(puedeSerAlguien));
  for (const r of arriba) poner(r, "frase");
  for (const autor of sinLosSuyos([...new Set(escribieron.map((m) => m.autor))])) poner(autor, esTelefono(autor) ? "telefono" : listas.length || sonRotulos ? "autor" : undefined);
  // La de los premios queda a la vista, sin marcar.
  for (const l of todas) if (!listas.includes(l)) for (const n of [...l.van, ...l.aparte]) poner(sinDibujo(n), "otraLista");
  // Lo que pueda ser alguien adentro de un mensaje no se pierde callado.
  for (const { m, lista } of leidos) {
    if (lista) continue;
    // En algunos chats el mensaje va debajo de quien lo escribió.
    const dice = m.autor !== null && !m.dice[0] ? m.dice.slice(1).map(limpio) : m.dice;
    const primero = dice[0] ?? "", nombres = sonRotulos ? [] : quitarNumeracion(dice.slice(1).map(limpio).join("\n")).text.split("\n").filter(quizasAlguien);
    if (m.autor === null ? quizasAlguien(primero) : sonRotulos && primero.includes(" ") && conMayusculas(primero) && puedeSerAlguien(primero)) nombres.unshift(primero);
    else if (m.autor !== null && !sonRotulos) nombres.unshift(...anotados(primero).filter((n) => !yaEsta(n)));
    for (const n of nombres) poner(sinDibujo(n), "mensaje");
  }
  return [...van.values()];
}

/** ¿Es una planilla con un chat adentro de una celda, como la respuesta de un formulario? Tiene su encabezado o sus comillas, y sus filas no empiezan con el sello de un mensaje. */
function esUnaPlanilla(texto: string): boolean {
  const t = parseTable(texto);
  if (!t || t.columns.length < 2 || trasElSello(texto.trimStart().split(/\r\n?|\n/)[0] ?? "")) return false;
  const conSello = t.rows.filter((r) => trasElSello(r.join(", ").split("\n")[0] ?? "")).length;
  return t.headerDetected && t.columns.some(esEncabezado) ? conSello * 2 < t.rows.length : conSello === 0 && /(?:^|[,;\t])"/m.test(texto);
}

/* ------------------------------------------------------------------ todo junto */

/** Las entradas como una tabla de una sola columna, para la misma ventana de importar que un archivo. */
function tablaDe(entradas: readonly Entrada[], suelta: "chat" | "texto"): Table {
  return {
    columns: ["Nombre"],
    rows: entradas.map((e) => [e.nombre]),
    headerDetected: false,
    suggested: 0,
    skipped: [],
    suelta,
    aparte: new Map(entradas.flatMap((e, i) => (e.motivo ? [[i, e.motivo] as const] : []))),
  };
}

/** Sin el correo ni el teléfono que venían detrás de la coma. Lo demás queda como está: por esa coma pregunta el cuadro, como siempre. */
const sinSuDato = (r: string): string => {
  const ps = r.split(","), van = ps.filter((p, i) => !i || !(esCorreo(p.trim()) || esTelefono(p.trim())));
  return van.length === ps.length ? r : van.join(",").trim();
};

/** ¿Son los comentarios de una red? Hace cuánto se comentó con un botón de los de abajo, o el mismo botón dos veces. */
function deUnaRed(renglones: readonly string[]): boolean {
  const vistos = new Set<string>();
  let hace = false, otraVez = false;
  for (const r of renglones) {
    if (r.length > 16) continue;
    if (HACE.test(r)) hace = true;
    const k = claveDe(r);
    if (!DE_COMENTARIO.has(k)) continue;
    otraVez ||= vistos.has(k);
    vistos.add(k);
  }
  return vistos.size > 0 && (hace || otraVez);
}

/**
 * Los invitados copiados de una página: qué renglones son el correo de quien está encima. Hace falta que se repita: dos o más, y que todos
 * estén debajo de un nombre o que dos digan el de su dueño. Un correo suelto en la lista es una persona.
 */
function correosDeOtro(renglones: readonly string[]): Set<number> {
  if (!renglones.some(esCorreo)) return new Set();
  const rs = renglones.flatMap((r, i) => (noEsNombre(r, true) ? [] : [{ r, i }]));
  const suyos = rs.map((x, n) => ({ ...x, de: rs[n - 1]?.r ?? "" })).filter(({ r, de }) => de && esCorreo(r) && !esCorreo(de));
  const todos = suyos.length > 1 && suyos.every(({ de }) => pareceNombre(de)) && rs.filter(({ r }) => esCorreo(r)).length === suyos.length;
  return new Set(todos || suyos.filter(({ r, de }) => esSuCorreo(r, de)).length > 1 ? suyos.map(({ i }) => i) : []);
}

/** Un texto con algo que seguro no es una persona: los nombres, marcados, y lo demás, aparte. Null si es una lista, o si no quedaría nadie. */
function conFrases(texto: string): Entrada[] | null {
  const { text, header } = dropListHeader(texto);
  const crudos = stripInvisibles(text).split(/\r\n?|\n/).filter((r) => r.trim()), traeDePagina = (rs: readonly string[]): boolean => rs.some((r) => noEsNombre(r) && !esDeAlLado(limpio(r))) || deUnaRed(rs);
  const titulos = titulosDe(crudos, traeDePagina(crudos));
  // Lo que se escribió arriba no cuenta para saber si la lista está numerada.
  const renglones = [...crudos.slice(0, titulos).map(sinDibujo), ...sinDibujos(quitarNumeracion(crudos.slice(titulos).join("\n")).text).split("\n")].map((r) => r.trim()).filter(Boolean);
  const correos = new Set([...correosDeOtro(renglones.slice(titulos))].map((i) => i + titulos)), seguras = renglones.filter((r) => noEsNombre(r));
  // «etc» lo escribe cualquiera al final de su lista: solo eso no hace dudar de un apodo como «Share».
  const enPagina = correos.size > 0 || traeDePagina(renglones);
  // «Nombre», debajo de «Sorteo de la feria», es el encabezado de la columna.
  const [arriba = "", segundo = "", ...resto] = renglones;
  const encabezado = resto.length > 1 && esEncabezado(segundo) && !traeNombreDePila(segundo) && palabrasDe(segundo).length < 5 && !esEncabezado(resto[0] ?? "");
  const rotulo = (i: number): boolean => i < titulos || (i === 0 && (encabezado || (correos.size > 0 && !correos.has(1))) && !pareceNombre(arriba)) || (i === 1 && encabezado);
  const unDibujo = renglones.filter(esSoloDibujo).length === 1;
  const cierra = (r: string, i: number): boolean => i > 0 && i >= renglones.length - 2 && (esCierre(r) || (unDibujo && esSoloDibujo(r)));
  const deLado = titulos ? [] : rotuloConComa(header ?? renglones[0] ?? "", renglones.slice(header ? 0 : 1));
  if (!enPagina && !seguras.length && !titulos && !encabezado && !deLado.length && !renglones.some(cierra)) return null;
  const vistas = new Set<string>();
  const entradas = renglones.flatMap((r, i): Entrada[] => {
    if (i === 0 && !header && deLado.length) return deLado.map((nombre) => ({ nombre, motivo: "frase" }));
    const motivo: Motivo | undefined = rotulo(i) || cierra(r, i) || noEsNombre(r, enPagina) ? "frase" : correos.has(i) ? "correo" : undefined;
    if (!motivo) return [{ nombre: sinSuDato(r) }];
    // El mismo botón debajo de cada comentario se dice una vez.
    if (vistas.has(nameKey(r))) return [];
    vistas.add(nameKey(r));
    return [{ nombre: r, motivo }];
  });
  if (entradas.every((e) => e.motivo)) return null;
  const arribaDeTodo = deLado.length ? deLado : [stripInvisibles(header ?? "")];
  return header ? [...arribaDeTodo.map((nombre): Entrada => ({ nombre, motivo: "frase" })), ...entradas] : entradas;
}

/** Renglones con comas y, entre ellos, uno que seguro no es de una planilla: «Ver más». Con encabezado, o con otro separador, es una tabla. «Total: 2» no hace un encabezado de la persona de arriba. */
function conAlgoDeMas(t: Table, texto: string): boolean {
  if (/[\t;"]/.test(texto) || (t.headerDetected && t.columns.some(esEncabezado))) return false;
  const renglones = texto.split("\n"), sin = renglones.filter((r) => r.includes(",") || !noEsNombre(r));
  return sin.length < renglones.length && (!t.headerDetected || !parseTable(sin.join("\n"))?.headerDetected);
}

/**
 * Una planilla sin encabezado y con un renglón de más, donde los nombres no están en la primera columna («1, Ana Paz» y al final
 * «Total: 2»): leída como texto entrarían los números. Sigue siendo la tabla, con esos renglones aparte.
 */
function conSusColumnas(t: Table): Table | null {
  if (t.headerDetected || t.suggested === 0) return null;
  // «Mamani, Juan» sigue siendo un texto con su coma. Con el equipo adelante («Blanco, Ana Paz»), la segunda columna ya trae los nombres enteros.
  const enteros = t.rows.filter((r) => (r[t.suggested] ?? "").trim().includes(" ") && traeNombreDePila(r[t.suggested] ?? "")).length;
  if (t.rows.filter((r) => pareceNombre(r[0] ?? "")).length * 2 >= t.rows.length && enteros * 2 < t.rows.length) return null;
  const aparte = new Map<number, Motivo>();
  const rows = t.rows.map((r, i) => {
    const [solo = "", ...demas] = r.slice(0, t.unida);
    if (demas.some((c) => c.trim()) || !noEsNombre(solo)) return r;
    aparte.set(i, "frase");
    return r.map((_, c) => (c === t.suggested || c === t.unida ? solo : ""));
  });
  return aparte.size ? { ...t, rows, aparte } : null;
}

/** El encabezado de una columna que nadie escribe al lado de un nombre. «Ana, invitado» y «Ana, estado» sí se escriben. */
const COLUMNA_SEGURA = /^(?:nombres?|(?:full |first |last )?names?|nombres? completo|apellidos?|correo|e-?mail|mail|telefono|phone)\b/;
/**
 * Una planilla con su título en las primeras filas, solo en una celda, y los encabezados debajo: desde dónde empieza. Leída con el título,
 * «Nombre» era una persona. Cero si no es eso: la fila tiene que ser de encabezados, y arriba no puede haber nadie.
 */
function filasDeTitulo(rs: readonly string[]): number {
  const celdas = rs.slice(0, 4).map((r) => partes(r, /[\t;,]/)), at = celdas.findIndex((c) => c.length > 1), cabeza = celdas[at] ?? [];
  const esCabeza = cabeza.every(isHeaderCell) || cabeza.some((c) => isHeaderCell(c) && COLUMNA_SEGURA.test(nameKey(c)));
  return at > 0 && esCabeza && !cabeza.some(traeNombreDePila) && !celdas.slice(0, at).flat().some((r) => traeNombreDePila(r) && !presenta(r)) ? at : 0;
}
/** Una planilla con encabezado, y lo que no es de nadie a la vista y sin marcar: su fila de total al pie y lo que tenía encima. Null si no trae nada de eso. */
function conSuTotal(t: Table, encima: readonly string[]): Table | null {
  const pie = t.rows.length - 1, fila = t.rows[pie] ?? [], aparte = new Map<number, Motivo>();
  if (!t.headerDetected) return null;
  if (pie > 0 && /^(?:sub)?total(?:es)?:?$/.test(nameKey(fila[t.suggested] || (fila[0] ?? "")))) aparte.set(pie, "frase");
  const rows = [...t.rows, ...encima.map((r, i) => {
    aparte.set(t.rows.length + i, "frase");
    return t.columns.map((_, c) => (c === t.suggested || c === t.unida ? r : ""));
  })];
  return aparte.size ? { ...t, rows, aparte } : null;
}

/** «1. Paz, Ana»: el número de la lista y su nombre. Con la fecha o el curso adelante («24-12», «5 B») no. */
const NUMERADA = /^\s*\(?(\d{1,3})\s?(?:\.-?|[)\u00ba\u00b0]|-\s)\s*\p{L}/u;
/** Una lista numerada con comas, sin sus números: «1. Paz, Ana» se lee como «Paz, Ana». Solo si van de corrido, uno por renglón. */
export function sinNumerar(texto: string): string {
  if (!texto.includes(",") || /[\t;"]/.test(texto)) return texto;
  const n = texto.split(/\r\n?|\n/).filter((r) => r.trim()).map((r) => Number(NUMERADA.exec(r)?.[1] ?? Number.NaN));
  return n.length > 1 && n.every((x, i) => i === 0 || x === (n[i - 1] ?? 0) + 1) && n[0] !== undefined && !Number.isNaN(n[0]) ? quitarNumeracion(texto).text : texto;
}

/** Lo último que se leyó: un mismo pegado se mira desde varios lados, y puede tener miles de nombres. */
let ultima: { crudo: string; leida: Leida } | null = null;

/** Entiende lo que se pegó o se subió. */
export function leerLista(crudo: string): Leida {
  if (ultima?.crudo !== crudo) ultima = { crudo, leida: leer(crudo) };
  return ultima.leida;
}

function leer(crudo: string): Leida {
  const chat = leerChat(crudo);
  if (chat) return { texto: crudo, tabla: tablaDe(chat, "chat") };
  const rs = sinNumerar(enRenglones(crudo)).split(/\r\n?|\n/), desde = filasDeTitulo(rs), texto = rs.slice(desde).join("\n");
  const planilla = parseTable(texto);
  if (planilla && planilla.columns.length > 1) {
    const deMas = conAlgoDeMas(planilla, texto), tabla = deMas ? conSusColumnas(planilla) : conSuTotal(planilla, rs.slice(0, desde).map((r) => limpio(partes(r, /[\t;,]/).join(" "))).filter(Boolean));
    if (tabla || !deMas) return { texto, tabla };
  }
  const entradas = conFrases(texto);
  return { texto, tabla: entradas && tablaDe(entradas, "texto") };
}

/** ¿Es más que un nombre? Para el lugar donde se escribe uno: lo demás va por el camino de una lista. */
export function sonVarios(texto: string): boolean {
  if (/[\n\t]/.test(texto.trim())) return true;
  const leida = leerLista(texto);
  return leida.tabla !== null || leida.texto !== texto;
}
