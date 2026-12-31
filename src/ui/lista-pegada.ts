import { comasPorJuntar, dicenOtraCosa, pareceNombre } from "../comas";
import { stripInvisibles, stripInvisiblesByLine } from "../invisibles";
import { type Motivo, type Table, cleanName, dropListHeader, empiezaNumerada, esEncabezado, isHeaderCell, nameKey, parseTable, quitarNumeracion } from "./csv";
import { conVariasComas, traeVarias } from "./cuidado-lista";
import { empiezaConNombreDePila, nombreDePilaSeguro, traeApellido, traeNombreDePila } from "./nombres-de-pila";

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
const frase = (nombre: string): Entrada => ({ nombre, motivo: "frase" });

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

/** Lo que una videollamada pone detrás del nombre: «(Host, me)», «(Anfitrión, yo)». «(Guest)» no: puede ser quien viene con alguien. */
const DE_VIDEOLLAMADA = juntoDe("host co-host cohost anfitrion anfitriona coanfitrion coanfitriona organizador organizadora organizer me yo eu you tu vos");
/** La lista de quienes están en una videollamada, sin eso. Tiene una coma, y el nombre quedaba cortado ahí. Si dos quedarían iguales, se deja. */
function sinSuRol(texto: string): string {
  const crudos = texto.split("\n");
  if (crudos.length < 2 || !texto.includes(")")) return texto;
  const van = crudos.map((r) => {
    const s = r.trimEnd(), en = s.endsWith(")") ? s.lastIndexOf(" (") : -1;
    return en > 0 && s.slice(en + 2, -1).split(",").every((p) => DE_VIDEOLLAMADA.has(nameKey(p))) ? s.slice(0, en).trimEnd() : r;
  });
  const veces = new Map<string, number>();
  for (const r of van) veces.set(nameKey(r), (veces.get(nameKey(r)) ?? 0) + 1);
  return van.map((r, i) => ((veces.get(nameKey(r)) ?? 0) > 1 ? crudos[i] : r)).join("\n");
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
    "terms and conditions|ler mais|ver mais|mostrar mais|ver traducao|" +
    // En una videollamada, al lado de quien la organiza.
    "organizador de la reunion|organizadora de la reunion|anfitrion de la reunion|anfitriona de la reunion|meeting host|meeting organizer",
);
/** Los rótulos de una videollamada, encima de quienes están: «En esta llamada (3)». */
const DE_LLAMADA = rotulos(
  "en esta llamada|en la llamada|en la reunion|en esta reunion|agregar personas|agregar participantes|invitar a alguien|personas|in this call|in call|add people|add others|in the meeting|in this meeting|invite someone|people",
);
const esDeLlamada = (k: string): boolean => DE_LLAMADA.has(k.replace(/ ?\(\d{1,4}\)$/, ""));
/** Lo que se escribe al cerrar una lista. No es una persona, y tampoco dice que lo pegado sea de una página. */
const CIERRES = rotulos("etc|etcetera|y mas|y otros|and more|and others");
/** Cómo termina un mensaje que trae una lista: «¡Gracias!», «Saludos», «Enviado desde mi celular». Vale solo al final: en el medio puede ser un apodo. */
const DESPEDIDA = /^(?:(?:muchas |mil )?gracias\b|saludos\b|atentamente\b|(?:many )?thanks\b|thank you\b|(?:best |kind )?regards\b|obrigad[oa]\b|enviado (?:desde|do)\b|sent from\b|(?:hope to )?see you\b|(?:l[oa]s|te) esper(?:o|amos)\b)/;
/** Lo que sigue cuando de verdad se despide: «Saludos cordiales», «Gracias amigos». «Gracias Condori» es alguien. */
const SE_DESPIDE = /^(?:a tod|para tod|to all|to every|cordial|total|infinit|atent|amig|chic|gente|profe|equipo|companer|famil|bendic|very|so much|all|every|guys|team|pessoal|muito)/;
function esDespedida(s: string, como = DESPEDIDA): boolean {
  const k = claveDe(s), m = palabrasDe(s).length < 7 ? como.exec(k) : null;
  if (!m) return false;
  const resto = k.slice(m[0].length).trim();
  return /^(?:enviado|sent|hope|see|l[oa]s|te )/.test(k) || !pareceNombre(resto) || SE_DESPIDE.test(resto) || palabrasDe(resto).some((p) => DE_FRASE.has(p));
}
/** Los botones que van debajo de cada comentario. Repetidos, o con hace cuánto se comentó, dicen que se copió de una red. */
const DE_COMENTARIO = rotulos("responder|responda|reply|comentar|comment|curtir|me gusta|me encanta");
/** Lo que un correo trae encima además de a quién se mandó. */
const SOBRE = /^\s*(?:de|from|enviado(?: el)?|sent|asunto|subject|fecha|date)\s*:/i;
/** Lo que también puede ser un apodo («Share», «Home»): no es una persona solo si lo que se pegó es de una página. */
const ROTULOS = rotulos(
  "firma|firmas|signature|signatures|compartir|inicio|contacto|contactanos|nosotros|quienes somos|me encanta|responder|comentar|comentarios|seguir|siguiendo|seguidores|seguidos|editado|autor|fijado|destacado|registrarse|registrate|" +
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
/** «Página 1 de 2», al pie de una hoja. */
const DE_HOJA = /^(?:pag(?:ina)?|page|hoja) ?\d+ ?(?:de|of|\/) ?\d+$/;
/** El renglón para firmar de una hoja, o el que separa dos partes: «_______», «-----». */
const esRaya = (s: string): boolean => s.length > 2 && /^[-_=.*~\s\u2013\u2014]+$/.test(s);
/** «Ana Paz ______» y «Ana Paz ......», de una hoja para firmar pasada a texto: sin la raya. Con tabuladores es la celda de una planilla. */
function sinRayaParaFirmar(r: string): string {
  const raya = r.trimEnd().slice(-1);
  if (raya !== "_" && raya !== ".") return r;
  let hasta = r.length, rayas = 0;
  for (; hasta > 0 && (r[hasta - 1] === raya || /\s/.test(r[hasta - 1] ?? "")); hasta--) if (r[hasta - 1] === raya) rayas++;
  return rayas > 2 && hasta > 0 && /\s/.test(r[hasta] ?? "") && !r.includes("\t") ? r.slice(0, hasta) : r;
}
/** «Nombre: Ana Paz», «*Invitado 2:* Beto»: el rótulo de una ficha y lo que dice. */
const DE_FICHA = /^[\s*_]*(\p{L}[\p{L} .()\/'\u2019-]{0,50}?)(?: ?\d{1,3})?[*_ ]*[:\uff1a][\s*_]*(\S.*)$/u;
/** Lo que se pide en una ficha además del nombre: el teléfono, el correo, el curso. */
const DATO_DE_FICHA =
  /^(?:(?:nro|numero|n)\.? (?:de )?)?(?:cel|celular|tel|telefonos?|whatsapp|phone(?: number)?|mobile|correo(?: electronico)?|e-?mail|email address|mail|ci|c\.i\.?|dni|carnet|cedula|documento|edad|age|direccion|address|curso|talla|size|ciudad|city|pais|country|instagram|facebook|fecha de nacimiento|ocupacion|profesion|cargo)$/;
/** «Nombre de la empresa», «Nombre del curso»: el nombre de otra cosa. «Nombre para el sorteo» es el de la persona. */
const NOMBRE_DE_OTRO =
  /^(?:(?:tu|su|your) )?(?:nombres?|names?|nome)(?: (?:del?|de la|de tu|de su|of|of the|do|da))? (?:empresa|company|negocio|curso|colegio|school|equipo|team|grupo|padre|madre|papa|mama|tutora?|apoderad[oa]|responsable|contacto|organizadora?|sorteo|evento|event|producto|mascota|pet|usuario|artistico|banco|universidad|carrera|ciudad|barrio)\b/;
/** Los que en otra lista pueden ir delante de alguien («Turno: Ana»): son un dato solo si lo que se pegó ya trae otros. */
const QUIZAS_DATO = /^(?:empresa|company|colegio|school|carrera|sede|turno|estado|status|pago|monto|cantidad|zona|barrio|comentarios?|observaciones?|notes?)$/;
/** «Celular: 70012345» sin su rótulo, o el mismo renglón. */
function suDato(r: string): string {
  const m = r.length < 200 && /[:\uff1a]/.test(r) ? DE_FICHA.exec(r) : null;
  const k = nameKey(m?.[1] ?? "");
  return m && (DATO_DE_FICHA.test(k) || NOMBRE_DE_OTRO.test(k)) ? (m[2] ?? "").trim() : r;
}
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
/** Las columnas de una hoja para firmar, que al pasarla de una foto a texto quedan en un renglón: «N° Nombre Firma». */
const DE_HOJA_FIRMADA = juntoDe("no n n° nº nro num numero nombre nombres apellido apellidos y completo firma firmas ci dni carnet cedula cargo curso celular telefono correo name names first last full signature phone email");
const esCabezaDeHoja = (k: string): boolean => /\b(?:nombre|name)/.test(k) && k.includes(" ") && palabrasDe(k).every((p) => DE_HOJA_FIRMADA.has(p));
/** «Total: 3», «Total 3 personas». «Total 90» puede ser un equipo. */
const TOTAL = /^total(?:\s*:\s*\d+(?: \p{L}+)?|\s+\d+ \p{L}+)$/u;
/** Lo que cierra una lista o encabeza un correo: «etc», «Total: 3», «Asunto: el sorteo». */
const esDeAlLado = (s: string, k = claveDe(s)): boolean => CIERRES.has(k) || esCabezaDeHoja(k) || TOTAL.test(k) || SOBRE.test(s);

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
  if (!/[\p{L}\p{N}]/u.test(s)) return esRaya(s);
  const n = palabrasDe(s).length, k = claveDe(s);
  if (suDato(entero) !== entero || DE_HOJA.test(k)) return true;
  if (n === 1 && (s.includes("://") || /^www\./i.test(s) || esDireccion(s))) return true;
  // «Me gusta · Responder · 2 h»: todo lo de debajo de un comentario, en un solo renglón.
  const juntos = s.split(/[|\u2022\u00b7]/).map((p) => p.trim()).filter(Boolean);
  if (juntos.length > 1 && juntos.every((p) => HACE.test(p) || /^\d+$/.test(p) || [BOTONES, DE_COMENTARIO, ROTULOS].some((de) => de.has(claveDe(p)))) && juntos.some(hayLetra)) return true;
  if (s.startsWith("©") || BOTONES.has(k) || esDeLlamada(k) || DERECHOS.test(k) || esDeAlLado(s, k) || (s.endsWith(":") && presenta(s))) return true;
  // El chino y el japonés no separan las palabras: ahí lo que delata a una frase es su punto.
  if (esLargo(s) || (n > 7 && deFrase(s) > 2) || (/[。！？]/.test(s) && s.length > 8)) return true;
  return enPagina && (s.endsWith(":") || HACE.test(s) || CUANTOS.test(k) || ROTULOS.has(k) || /^Se \p{Ll}/u.test(s) || dicenOtraCosa(s, true) || esFecha(s) || esFrase(s) || (/[?¿]/.test(s) && deFrase(s) > 0) || esOracion(entero) ||
    (s.includes("|") && s.split("|").some((p) => ROTULOS.has(claveDe(p)))) || QUIZAS_DATO.test(nameKey(DE_FICHA.exec(entero)?.[1] ?? "")));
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
const presenta = (s: string): boolean => esEncabezado(s) || /\b(?:(?:listas?|list|rifas?|tombola|raffle|presentes|draw)\b|sorteo|sorteio|participa|anotad|inscri|asisten|invitad|attend|guests)/.test(nameKey(s));
/** Un renglón que es solo el título de una lista. */
const esTitulo = (s: string): boolean => esEncabezado(s) || (presenta(s) && (s.trim().endsWith(":") || /^(?:la |los |las |el |the )?(?:lista|list|(?:rifas?|tombola|raffle|presentes)\b|sorteo|sorteio|draw|participa|anotad|inscri|asisten|invitad|attend|guests)/.test(nameKey(s))));

/** Un saludo encima de la lista: «Buenas, les paso la lista». */
const esSaludo = (s: string): boolean => palabrasDe(s).length > 2 && /^(?:ho+la+|holis|feliz (?:navidad|ano)|felices fiestas|merry christmas|happy (?:new year|holidays)|buenas|buenos dias|buen dia|saludos|estimad[oa]s|querid[oa]s|hello|good morning|bom dia|boa tarde|boa noite|(?:hi|hey|ola|oi)(?:,| all| every| team| guys| gente| pessoal))\b/.test(nameKey(s));
/** Un saludo de cualquier largo, también «Hola:», «Estimados,», «Hola, equipo», «Buenas chicos» o «Buenas, chicos, les paso la lista». */
const saluda = (s: string): boolean => (esSaludo(s) || /^(?:(?:ho+la+|holis|feliz navidad|felices fiestas|buenas(?: tardes| noches| dias)?|buenos dias|buen dia|saludos|hello|hi|hey|ola|oi|good morning|bom dia|boa tarde|boa noite|caros)(?:,|:?$)|(?:estimad[oa]s|querid[oa]s|prezad[oa]s|dear)(?:(?: [^,:]{0,40})?[,:]|$))/.test(claveDe(s)) || (SALUDO.test(s) && A_TODOS.test(nameKey(s.replace(SALUDO, ""))))) && !seLlamaOla(s);
/** A quiénes se saluda, sin nombrar a nadie. */
const A_TODOS = /^(?:a )?(?:tod[oaex@]s|gente|chic[oa]s|equipo|amig[oa]s|companer[oa]s|buen[oa]s?|grupo|familia|vecin[oa]s|pessoal|galera|all|every(?:one|body)?|team|guys|folks)\b/;
const SALUDO = /^[¡\s]*(?:ho+la+|holis|feliz navidad|felices fiestas|merry christmas|buenas(?: tardes| noches| d[ií]as)?|buenos d[ií]as|buen d[ií]a|saludos|hello|hi|hey|ol[áa]|oi|good morning|bom dia|boa tarde|boa noite|(?:estimad|querid|prezad)[oa]s|dear)(?![\p{L}])[\s!]*/iu;
/** De a quiénes se saluda, las palabras que los nombran: «a todos y todas», «chicos del curso». */
const DEL_SALUDO = juntoDe("todos todas todes todxs tod@s ustedes gente chicos chicas chic@s equipo amigos amigas amig@s companeros companeras grupo familia vecinos vecinas buen buenos buenas dia dias tarde tardes noches curso all every everyone everybody team guys folks there pessoal galera");
/** «a todos», «chicos del curso». «Familia Pérez» y «Equipo Rojo», con mayúscula, son un nombre. */
const aTodos = (p: string): boolean => A_TODOS.test(nameKey(p)) && !/^(?:Familia|Grupo|Equipo|Team) \p{Lu}/u.test(p);
/** «anoten a Juan», «somos Ana»: el nombre viene detrás. */
const NOMBRA_A = /^(?:por favor |porfa |please )?(?:anot(?:en|ar|emos|[aá])|sum(?:en|ar|[aá])|agreg(?:uen|ar|[aá])|pongan|participan|participamos|juegan|jugamos|van|somos|son|add|we are)\s+(?:a\s+)?/i;
/** «anoten a Juan, a Pedro y a María»: la «a» de cada uno no es de su nombre. */
function sinLaA(r: string): string {
  if (!/(?:^|[\s,!.\u00a1])(?:anot|sum|agreg|apunt|pong)\p{L}* a /iu.test(r)) return r;
  const van = r.replace(/([,;]\s?|\s[ye] )a (?=\p{L})/giu, "$1");
  return van === r ? r : van.replace(NOMBRA_A, "");
}
/** El que se lee como alguien: con sus mayúsculas, o con un nombre de pila conocido adelante. */
const esAlguien = (p: string): boolean => pareceNombre(p) && !aTodos(p) && !presenta(p) && ((/^\p{Lu}/u.test(p) && conMayusculas(p)) || empiezaConNombreDePila(p));
/** Quien puede ser alguien en una parte de lo que se dijo antes de la lista: lo que sigue a quienes se saluda, o lo último con sus mayúsculas. Solo para poder sumarlo sin la frase. */
function quizasEn(p: string): string[] {
  const ps = palabrasDe(p.replace(SALUDO, "")), saluda = (x = ""): boolean => ((k) => !k || [DEL_SALUDO, DE_CABEZA, DE_FRASE].some((de) => de.has(k)))(claveDe(x).replace(/\/[oa]s?$|[^\p{L}@]/gu, "")), mayuscula = (x = ""): boolean => /^\p{Lu}/u.test(x);
  let i = 0;
  while (i < ps.length && (saluda(ps[i]) || /^\p{Ll}{1,3}$/u.test(ps[i] ?? ""))) i++;
  if (!mayuscula(ps[i]) || p === p.toUpperCase() || deFrase(ps.slice(i).join(" "))) for (i = ps.length; mayuscula(ps[i - 1]) && !saluda(ps[i - 1]);) i--;
  const quien = ps.slice(i).join(" ");
  return quien && !presenta(quien) && !dicenOtraCosa(quien) ? [quien] : [];
}
/**
 * Lo que se dijo antes de la lista, aparte y a la vista, y la lista. No se adivina a quién nombra una frase: el saludo llega hasta el
 * primero que se lee como alguien, si no es el único o si se pide anotarlo, y lo que queda de ese lado se ve sin marcar. Null si no hay
 * nada que separar.
 */
function loDeArriba(rs: readonly string[]): { aparte: Entrada[]; resto: string[] } | null {
  const [crudo = "", ...demas] = rs, [segundo = ""] = demas;
  if (!saluda(crudo)) {
    if (seRepite(crudo, demas)) return null;
    // Debajo de «Nombre» hay una columna, y su fila puede ser «Mamani, Quispe, Juan». Debajo de «Participantes», personas.
    const van = demas.length === 1 && encabeza(crudo) && !(rotuloDe(segundo) && nombraConRotulo(crudo)) ? porNumero(sinTitulo(segundo.trim())) ?? delRenglon(segundo, !esEncabezado(crudo) || DE_TITULO.test(claveDe(crudo))) : null;
    if (van) return { aparte: [frase(crudo)], resto: van };
    // Un título encima de renglones con varias personas parecía una fila más: «Invitados:» sobre «Ana, Beto, Carla».
    const titula = demas.length > 1 && !separadorDe(crudo) && (esTitulo(crudo) || crudo.trim().endsWith(":") || presentaALosDeAbajo(crudo));
    return titula && demas.every(separadorDe) && dePersonas(demas.join("\n")) ? { aparte: [frase(crudo)], resto: demas } : null;
  }
  if (demas.length && rs.every((r) => partes(r, separadorDe(r) ?? COMAS).length === 2) && esApellidoYNombre(crudo, segundo)) return null;
  const s = sinLaA(crudo.trim()), cortes = [0, ...[...s.matchAll(/[,\uff0c\u3001\u060c;\uff1b\u061b|\t:\uff1a!\u2026]|\.(?=\s)/gu)].filter((m) => m[0] !== "." || /\p{L}{4}$/u.test(s.slice(Math.max(0, m.index - 4), m.index))).map((m) => m.index + 1)];
  const dichas = cortes.map((desde, i) => {
    const p = s.slice(desde, cortes[i + 1] === undefined ? s.length : (cortes[i + 1] ?? 0) - 1), sin = p.trimStart().replace(NOMBRA_A, "");
    return { desde: desde + p.length - sin.length, dice: sin.trim(), pide: sin !== p.trimStart(), es: desde > 0 && esAlguien(sinCorreo(sin).split("(")[0]?.trim() ?? "") };
  });
  const en = dichas.findIndex((p, i) => p.es && (p.pide || dichas.slice(i + 1).some((otra) => otra.es) || dichas.slice(0, i).some((otra) => quizasEn(otra.dice).length))), desde = en < 0 ? s.length : dichas[en]?.desde ?? s.length, dicho = s.slice(0, desde).trim(), ps = en < 0 ? [] : dichas.slice(en).map((p) => p.dice);
  // Dos solos, y los dos con un nombre conocido, no son un apellido y su nombre: «somos Ana, Beto, Carla» sin Ana.
  const resto = [...(!ps.length ? [] : !demas.length && ps.length === 2 && ps.every(empiezaConNombreDePila) ? ps.flatMap(ultimosDos) : [s.slice(desde)]), ...demas];
  return resto.length ? { aparte: [frase(sinDibujo(en < 0 ? dicho : dicho.replace(/[,;]$/, ""))), ...(en < 0 ? dichas : dichas.slice(0, en)).flatMap((p) => quizasEn(p.dice)).map((nombre): Entrada => ({ nombre, motivo: "mensaje" }))], resto } : null;
}
/** «Ola, Beto, Carla»: sin su tilde y con más gente detrás, Ola es una persona. */
function seLlamaOla(s: string): boolean {
  return /^\s*ola\s*(?:,|$)/i.test(s) && (!s.includes(",") || partes(s, COMAS).slice(1).some(esAlguien));
}
/** «Chicos, la lista», «Van los nombres, gracias»: le habla a alguien. */
const leHabla = (s: string): boolean => /^(?:chic[oa]s|gente|amig[oa]s|companer[oa]s|guys|everyone|van|ahi van|aca van|aqui van),? /.test(nameKey(s)) || /,\s*(?:gracias|thanks|obrigad[oa])[.!]*$/.test(nameKey(s));
/** «Hola Juan,», «Estimada Rosa:», solo en el primer renglón y con la lista debajo: se le habla a quien recibe el mensaje. Si el de abajo también termina en coma, es uno más. */
const leHablaAUno = (s: string, segundo: string): boolean => {
  const quien = /^[¡\s]*(?:estimad|querid|prezad|car)[oa] /i.test(s) ? s.slice(s.indexOf(" ", s.search(/\S/)) + 1) : SALUDO.test(s) ? s.replace(SALUDO, "") : "";
  return /[,:]\s*$/.test(s) && !/,\s*$/.test(segundo) && palabrasDe(quien).length < 4 && pareceNombre(quien.replace(/[\s,:]+$/, ""));
};
/** ¿Este renglón presenta la lista de abajo? Su título o una frase. Una fila de encabezados no: es de una tabla. */
function encabeza(s: string): boolean {
  const sep = separadorDe(s);
  if (!sep) return esTitulo(s) || esSaludo(s) || esFrase(s) || (presenta(s) && palabrasDe(s).length > 3);
  if (leHabla(s) && (presenta(s) || partes(s, sep).length < 3)) return true;
  return !partes(s, sep).some(esEncabezado) && (esFrase(s) || (presenta(s) && palabrasDe(s).length > 3)) && !delRenglon(s);
}
/** El primer renglón puede empezar igual que el título de una lista. */
const DE_TITULO = /^(?:la |los |las |el |the |gran )?(?:lista|list|acta|minutes|(?:aqui|aca|ahi)(?: les)? van?|(?:les )?adjunto|est[oa]s son|here (?:is|are)|these are|guest list|sorteo|sorteio|draw|rifa|tombola|raffle|presentes|anotense|apuntense|quienes (?:van|vienen|juegan|participan)|who(?: i|')s (?:in|going|coming)|you(?: are|'re) invited|estan invitad[oa]s|confirmad[oa]s|confirmed|participantes|participants|anotad[oa]s|inscrip?t[oa]s|asistentes|invitad[oa]s|alumn[oa]s|estudiantes|students|guests|attendees)\b/;
/** Lo que sigue a esa palabra en un título: nada, un número, «de hoy», «del curso», «final». «Lista Azul» y «Alumnos Unidos» son equipos. */
function siguenDeTitulo(s: string): boolean {
  const k = claveDe(s), resto = palabrasDe(k.replace(DE_TITULO, "").replace(/^[\s:,.!-]+/, ""));
  if (s.trim().endsWith(":") || /^(?:el |the |gran )?(?:sorteo|sorteio|draw|rifa|tombola|raffle|anotense|apuntense|quienes|who)\b/.test(k) || resto.every((p) => /[\d()]/.test(p) || p.length < 2 || DE_RELLENO.has(p) || DE_CABEZA.has(p))) return true;
  // «Estudiantes de La Plata» es un club, y «Estudiantes del curso» un título.
  if (/^(?:l[oa]s )?(?:alumn|estudiant|student)/.test(k)) return resto.some((p) => /^(?:curso|clase|grado|paralelo|grupo|taller|materia|semestre|colegio|escuela|class|course)$/.test(p));
  return /^(?:de|del|para|of|for|que|con)$/.test(resto[0] ?? "");
}
/** «Van estos», «anoten a:», «estos son los que van»: dice que abajo viene la lista, sin nombrar a nadie. «mi mamá» encima de «mi papá» es alguien. */
function presentaALosDeAbajo(crudo: string): boolean {
  const s = crudo.trim().replace(/[:\uff1a.\u2026]{1,3}$/, ""), ps = palabrasDe(s), k = nameKey(s);
  if (!ps.length || ps.length > 9 || (ps.length < 2 && s === crudo.trim()) || ps.slice(1).some((p) => /^\p{Lu}/u.test(p))) return false;
  return (/\b(?:van|estos|estas|participan|juegan|vamos|these|are)\b/.test(k) || ANOTA_A.test(k)) && ps.map(soloLetras).every((p) => suelta(p) || DE_RELLENO.has(p) || DE_CABEZA.has(p) || DEL_SALUDO.has(p) || DE_FECHA.has(p) || /^(?:siguientes?|personas|following|people|juegan|participan)$/.test(p));
}
/** «Les paso la lista para el sorteo», «Quien quiera sumarse al sorteo que se anote»: una frase que la presenta. */
const pasaLaLista = (s: string): boolean => presenta(s) && esFrase(s);
/** ¿El primer renglón es el título de los demás? Solo si los demás son nombres: «Invitado 1» con «Invitado 2» juegan los dos. */
function llevaTitulo(rs: readonly string[], enPagina: boolean): boolean {
  const [primero = "", ...demas] = rs.map(sinDibujo), conDosPuntos = (r: string): boolean => /[:：]$/.test(r.trim()) && !/[a-z]/i.test(r), rotulado = conDosPuntos(primero), deAbajo = presentaALosDeAbajo(primero);
  const aUno = leHablaAUno(primero, demas[0] ?? "");
  if (!rotulado && !aUno && !deAbajo && !presenta(primero) && !saluda(primero) && !DE_TITULO.test(claveDe(primero))) return false;
  const esDeTitulo = (r: string): boolean => DE_TITULO.test(claveDe(r)) || esSaludo(r);
  // Lo que seguro no es un nombre (un enlace, una frase larga, la despedida, el cargo de quien firma) no cuenta para saber si los demás lo son.
  const firmas = firmasEn(demas), todos = demas.filter((r, i) => !esCierre(r) && !noEsNombre(r, enPagina) && !esCargo(r, i, firmas)), [segundo = ""] = todos;
  // Debajo de un saludo puede venir el título: «Hola a todos», «Lista para el sorteo». En otro alfabeto lo dicen sus dos puntos: «参加者：».
  const nombres = !DE_TITULO.test(claveDe(primero)) && (esTitulo(segundo) || pasaLaLista(segundo) || (!deAbajo && presentaALosDeAbajo(segundo))) ? todos.slice(1) : todos;
  // «Participantes (4)» encima de cuatro es su título. Si no, uno de cada cinco puede no leerse como un nombre: «Redmi Note 9».
  const raros = nombres.filter((r) => !(pareceNombre(sinCorreo(r).split("(")[0] ?? "") || esCorreo(r) || empiezaNumerada(r))).length;
  return nombres.length > (aUno ? 2 : 1) && (rotulado || aUno || deAbajo || saluda(primero) || pasaLaLista(primero) || (esDeTitulo(primero) && (esSaludo(primero) || siguenDeTitulo(primero)))) && !nombres.some((r, i) => conDosPuntos(r) || (esDeTitulo(r) && !(i === 0 && esEncabezado(r)))) &&
    (raros * 5 <= nombres.length || (raros === 1 && nombres.length > 2) || Number(/\((\d+)\)/.exec(primero)?.[1]) === nombres.length);
}
/** «Participantes», «Lista de inscritos»: debajo empieza la lista, y lo que tiene encima es de quién es. */
const dicePersonas = (s: string): boolean => siguenDeTitulo(s) && palabrasDe(claveDe(s)).some((p) => DE_PERSONAS.has(p.replace(/[^a-z]/g, "")));
/** Cuántos renglones de arriba presentan la lista: su saludo, su título y lo que se diga entre los dos. `enPagina`, el mismo con que se mira cada renglón. */
function titulosDe(rs: readonly string[], enPagina: boolean): number {
  let n = 0, evento = false;
  // Un enlace, una fecha o un botón arriba del título no lo esconden, y el nombre del evento o de la institución tampoco.
  for (let i = 0; i < 6; i++) {
    if (llevaTitulo(rs.slice(i), enPagina)) n = i + 1;
    else if (!noEsNombre(rs[i] ?? "", enPagina)) {
      if (evento || !dicePersonas(rs[i + 1] ?? "") || traeNombreDePila(rs[i] ?? "")) break;
      evento = true;
    }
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
  return !s.trim() ? renglon : s === renglon ? s : s.trimEnd().replace(/[,;]$/, "").replace(/^\s*(["'])([^"]*)\1\s*$/, "$2");
}
/**
 * Se mira al final, sobre los nombres como quedaron: a los que son iguales y venían con otra dirección, o sin ninguna, se les devuelve la
 * suya, que es lo único que los distingue. `sueltos`: también cuenta quien vino sin dirección. En un correo no: quien lo recibió y está en
 * la lista de abajo es la misma persona.
 */
function conLoQueDistingue(van: readonly string[], crudo: string, sueltos = true): string[] {
  if (!crudo.includes("<")) return [...van];
  const clave = (p: string): string => nameKey(p).replace(/^[^\p{L}]+|[^\p{L}\p{N})]{1,20}$/gu, ""), partido = van.map((r) => (partes(r, COMAS).length > 2 ? r.split(",") : [r]));
  const veces = new Map<string, number>(), de = new Map<string, string[]>();
  for (const k of partido.flat().map(clave)) veces.set(k, (veces.get(k) ?? 0) + 1);
  for (const m of crudo.matchAll(/([^<>\r\n]{0,200})<([^<>\s]{3,254})>/g)) {
    if (!esCorreo(m[2] ?? "")) continue;
    // De quién es: el nombre más largo que termina justo delante.
    const ps = palabrasDe(m[1] ?? ""), k = ps.map((_, i) => clave(ps.slice(i).join(" "))).find((x) => veces.has(x));
    if (k) de.set(k, [...(de.get(k) ?? []), m[2] ?? ""]);
  }
  const dos = new Set([...de].filter(([k, suyas]) => new Set(suyas).size + (sueltos && suyas.length < (veces.get(k) ?? 0) ? 1 : 0) > 1).map(([k]) => k));
  const vuelve = (p: string): string => {
    const una = dos.has(clave(p)) && (veces.get(clave(p)) ?? 0) > 1 ? de.get(clave(p))?.shift() : undefined;
    return una ? `${p} <${una}>` : p;
  };
  return partido.map((ps) => ps.map(vuelve).join(","));
}
/** «Ana Paz <ana@example.org>»: una parte que termina con su dirección. */
const traeDireccion = (p: string): boolean => p.endsWith(">") && esCorreo(p.slice(p.lastIndexOf("<") + 1, -1));
/** Cada persona de un renglón donde todas traen su dirección o son solo un correo, con ella. Con «Paz, Ana <…>, Luna, Beto <…>» cada dos son una. Null si no se sabe de quién es cada una. */
function porDireccion(renglon: string): string[] | null {
  const sep = renglon.includes("@") ? separadorDe(renglon) : undefined, ps = sep ? partes(renglon, sep) : [];
  if (sep === COMAS && ps.length > 3 && ps.length % 2 === 0 && ps.every((p, i) => traeDireccion(p) === (i % 2 === 1) && !esCorreo(p))) return ps.flatMap((p, i) => (i % 2 ? [`${ps[i - 1]}, ${p}`] : []));
  return ps.length > 1 && ps.every((p) => traeDireccion(p) || esCorreo(p)) ? ps.flatMap((p) => porDireccion(p) ?? [p]) : null;
}

/** «Participantes: Ana, Beto» sin el rótulo. Con dos comas o más detrás, cualquier rótulo es el de la lista. */
function sinTitulo(s: string): string {
  const at = s.search(/[:：]/), rotulo = s.slice(0, at), resto = s.slice(at + 1);
  return at > 0 && at < 60 && (!separadorDe(rotulo) || esSaludo(rotulo)) && !resto.includes(":") && (presenta(rotulo) || resto.split(COMAS).length > 2) ? resto.trim() : s;
}

/** Lo que nombra a la gente de una lista, y las palabras que la acompañan. */
const DE_CABEZA = juntoDe("lista listado list participantes participan participants anotados anotadas inscritos inscritas inscriptos inscriptas asistentes asisten invitados invitadas attendees guests alumnos alumnas estudiantes students nombres names presentes sorteo sorteio rifa tombola raffle anote");
const DE_RELLENO = juntoDe("la las el los the de del of draw para for a y and son es are is estos estas hoy today final completa oficial hasta ahora aca aqui va van les paso que");
/** De esas, las que dicen que lo que sigue son varias personas. */
const DE_PERSONAS = juntoDe("presentes participantes participan participants anotados anotadas inscritos inscritas inscriptos inscriptas asistentes asisten invitados invitadas attendees guests alumnos alumnas estudiantes students");
/** Y las que también empiezan el nombre de un equipo: «Alumnos Unidos», «Estudiantes de La Plata». Sin dos puntos, detrás tienen que venir varios y todos con un nombre conocido: «Alumnos Simón Bolívar» es un colegio. */
const TAMBIEN_EQUIPO = /^(?:list|nombre|names|sorte|rifa|tombola|raffle|presentes|asisten|invitad|guests|alumn|estudiante|student)/;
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
  if (seRepite(r, demas)) return null;
  // «Lista, Ana» encima de «Paz, Beto» es un apellido.
  const apellido = nameKey(r.split(",")[0] ?? "");
  if (DE_CABEZA.has(apellido) && !DE_PERSONAS.has(apellido) && demas.length && [r, ...demas].every((d) => partes(d, COMAS).length === 2)) return null;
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
/** «Equipo rojo: Ana, Beto» en cada renglón: cada equipo y su gente. «Ana: pan, queso» dice qué trae Ana. */
function porEquipos(renglones: readonly string[]): { equipo: string; gente: string[] }[] | null {
  if (renglones.length < 2 || !renglones.every((r) => /^\s*\p{L}[^:]{0,60}:[^:]+$/u.test(r) && !SOBRE.test(r) && !PARA.test(r) && !empiezaConNombreDePila(r))) return null;
  const van = renglones.map((r) => partes(sinDespedida(r.slice(r.indexOf(":") + 1)), COMAS).flatMap(ultimosDos));
  // Con «Participantes:» en cada uno son personas aunque su nombre no se conozca.
  const dicho = renglones.every((r) => DE_VARIOS.test(rotuloDe(r)));
  return van.some((ps) => ps.length > 1) && van.every((ps) => ps.length > 0 && ps.every(pareceNombre) && (ps.some(empiezaConNombreDePila) || (dicho && ps.every(conMayusculas)))) ? van.map((gente, i) => ({ equipo: limpio((renglones[i] ?? "").split(":")[0] ?? ""), gente })) : null;
}
/** Los de `porEquipos`, si los rótulos nombran equipos: «Participantes: Ana, Beto» encima de «Invitados: Carla, Dani» son dos partes de la misma lista. */
function losEquipos(renglones: readonly string[]): { equipo: string; gente: string[] }[] | null {
  const de = porEquipos(renglones);
  // El mismo rótulo dos veces no son dos equipos.
  if (de && new Set(de.map((e) => nameKey(e.equipo))).size < 2) return null;
  return de?.every((e) => DE_TITULO.test(claveDe(e.equipo)) && siguenDeTitulo(e.equipo)) ? null : de;
}
/** Los equipos con su gente como una tabla, con el equipo en la primera columna: la ventana pregunta si se sortea entre las personas o entre los equipos. */
function tablaDeEquipos(de: readonly { equipo: string; gente: string[] }[]): Table {
  const ancho = de.reduce((n, e) => Math.max(n, e.gente.length), 0) + 1;
  return { columns: Array.from({ length: ancho }, (_, i) => `Columna ${i + 1}`), rows: de.map((e) => Array.from({ length: ancho }, (_, i) => (i ? e.gente[i - 1] : e.equipo) ?? "")), headerDetected: false, suggested: 0, skipped: [], equipos: true };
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
  for (const [i, limpia] of ps.map(sinCorreo).entries()) {
    // «Ana, "Rojas, Beto", Carla»: la celda con una coma adentro, sin sus comillas.
    const dice = sinComillas(limpia.trim()), ultimo = van[van.length - 1], suelto = esDireccionDe(dice);
    const esOtro = suelto && !deADos && (!ultimo || conDireccion || esDireccionDe(ultimo.dice) || !esSuCorreo(dice, ultimo.dice));
    if (ultimo && SUFIJO.test(dice)) ultimo.dice += ` ${dice}`;
    else if (ultimo && esDato(dice) && !esOtro) Object.assign(ultimo, { dice: `${ultimo.dice}, ${dice}`, conDato: true });
    else {
      van.push({ dice, conDato: false });
      conDireccion = dice !== ps[i] || traeDireccion(dice);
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
  if (conSuDireccion) return conSuDireccion.map((p) => sinCorreo(p).trim());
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
/** Lo copiado del encabezado de un correo: cada persona de Para y de Cc en su renglón, sin el rótulo y con su dirección. Null si no es eso: «Para: todos» en el medio de una lista es de quien lo escribió. */
function deUnCorreo(renglones: readonly string[]): string[] | null {
  const llenos = renglones.filter((r) => r.trim()), deCorreo = llenos.filter((r) => PARA.test(r));
  if (!deCorreo.length || !(deCorreo.length === llenos.length || deCorreo.some((r) => r.includes("@")) || llenos.some((r) => SOBRE.test(r)))) return null;
  return renglones.flatMap((r) => {
    if (SOBRE.test(r) || (!PARA.test(r) && !(r.includes("<") && r.includes("@")))) return [r];
    const s = r.replace(PARA, "").trim(), sep = separadorDe(s);
    if (!sep) return [s];
    const ps = partes(s, sep);
    // «Paz, Ana <ana@example.org>» es una sola: con comas son varias si cada una trae su dirección.
    return sep !== COMAS || ps.every((p) => p.includes("<") || esCorreo(p)) ? ps : (delRenglon(s, true) ?? [s]);
  });
}

/** A quiénes se mandó un correo que trae su propia lista en el cuerpo: recibieron la lista, y no están en ella. Vacío si no trae otra. */
function losDelCorreo(renglones: readonly string[]): string[] {
  const llenos = renglones.map(limpio).filter(Boolean), esDelSobre = (r: string): boolean => PARA.test(r) || SOBRE.test(r), hasta = llenos.map(esDelSobre).lastIndexOf(true) + 1;
  const sobre = llenos.slice(0, hasta), cuerpo = llenos.slice(hasta).map((r) => r.replace(NUMERADA, "")), firma = firmaEn(cuerpo, -2);
  // La firma puede ser lo único que trae: «Saludos», «Nora Vega», «Ventas».
  const suyos = (firma >= 0 ? cuerpo.slice(0, firma) : cuerpo).filter((r) => puedeSerAlguien(sinCorreo(r)) && !saluda(r) && !esCierre(r) && !presenta(r));
  return suyos.length > 1 && sobre.some((r) => PARA.test(r)) ? (deUnCorreo(sobre) ?? []).map(sinCorreo).filter((r) => !esDelSobre(r)).map((r) => nameKey(r)) : [];
}

/** Los rótulos de una ficha que dicen quién es. */
const QUIEN_ES =
  /^(?:nombres?(?: completos?| y apellidos?)?|apellidos? y nombres?|nome(?: completo)?|(?:full |first )?names?|participantes?|participants?|invitad[oa]s?|guests?|asistentes?|attendees?|alumn[oa]s?|estudiantes?|students?|jugador(?:a|es|as)?|players?|concursantes?|personas?|integrantes?|inscrip?t[oa]s?|anotad[oa]s?)$/;
const SU_APELLIDO = /^(?:(?:tu|su|your) )?(?:apellidos?|last names?|surnames?|sobrenome)\b(?!.*\bnombres?\b)/;
/** Un rótulo más largo que empieza diciendo quién es: «Nombre del participante», «Tu nombre», «Participante nuevo». Vale si se repite, o si otro renglón también trae uno. */
const EMPIEZA_CON_QUIEN =
  /^(?:(?:tu|su|mi|el|la|l[oa]s|your|the|my) )?(?:nombres?|(?:full |first )?names?|nome|participantes?|participants?|invitad[oa]s?|guests?|asistentes?|attendees?|alumn[oa]s?|estudiantes?|students?|jugador(?:a|es|as)?|players?|concursantes?|personas?|integrantes?|inscrip?t[oa]s?|anotad[oa]s?)\b/;
/** Los que nombran a varios: detrás puede venir una lista entera. */
const DE_VARIOS = /\b(?:participantes|participants|invitad[oa]s|guests|asistentes|attendees|alumn[oa]s|estudiantes|students|jugador[ea]s|players|concursantes|personas|integrantes|inscrip?t[oa]s|anotad[oa]s)\b/;
/** Lo que va antes de los dos puntos de un renglón, sin sus números. Vacío si no trae. */
const rotuloDe = (r: string): string => {
  const at = r.slice(0, 80).search(/[:\uff1a]/);
  return at > 0 ? nameKey(r.slice(0, at).replace(NUMERADA, "")).replace(/\d+/g, "").trim() : "";
};
/** ¿Los de abajo también traen su rótulo? Entonces el del primero no es el título de la lista, y sacárselo solo a él la dejaría despareja. */
const seRepite = (primero: string, demas: readonly string[]): boolean => {
  const suyo = rotuloDe(primero);
  return suyo !== "" && demas.some((r) => rotuloDe(r) === suyo);
};
/** «Sorteo de Navidad: Ana Paz»: detrás de los dos puntos hay alguien. */
const nombraConRotulo = (r: string): boolean => ((dice) => pareceNombre(dice) && traeNombreDePila(dice))(rotuloDe(r) ? r.slice(r.search(/[:\uff1a]/) + 1) : "");
/** «Participante Ana Paz» en cada renglón, sin los dos puntos: el primero parecía el encabezado de los demás. */
const PALABRA_DE_CADA_UNO = /^\s*(?:nombre|name|participante|participant|asistente|attendee) +(?=\p{L})/iu;
/**
 * «Nombre: Ana Paz», «Nombre: Beto Luna»: cada uno sin su rótulo, si se repite, y el nombre con el apellido que se pidió aparte. Con uno
 * solo es el título de la lista. «Participantes: Ana, Beto» dos veces son dos partes de la lista, y las lee `porEquipos`.
 */
function sinFichas(texto: string): string {
  const rs = texto.split(/\r\n?|\n/).filter((r) => r.trim());
  if (!/[:\uff1a]/.test(texto)) {
    const sin = rs.map((r) => r.replace(PALABRA_DE_CADA_UNO, ""));
    return rs.length > 1 && sin.every((r, i) => r !== rs[i] && pareceNombre(r) && traeNombreDePila(r)) ? sin.join("\n") : texto;
  }
  const veces = new Map<string, number>();
  const leidos = rs.map((crudo) => {
    const r = crudo.replace(NUMERADA, ""), m = r.length < 200 ? DE_FICHA.exec(r) : null, dice = (m?.[2] ?? "").trim(), rotulo = nameKey(m?.[1] ?? "");
    // «Participantes inscritos: 40» cuenta, y no nombra a nadie.
    const k = QUIEN_ES.test(rotulo) || hayLetra(dice) ? rotulo : "";
    if (k) veces.set(k, (veces.get(k) ?? 0) + 1);
    return { k, dice: r.trimStart().startsWith("*") && dice.endsWith("*") ? dice.slice(0, -1) : dice };
  });
  const repetidos = [...veces.keys()].filter((k) => (veces.get(k) ?? 0) > 1);
  // «Participantes que pagaron: Ana» y «Participantes que no pagaron: Beto»: cada uno el suyo, si lo que sigue es alguien.
  const esPersona = (k: string, dice: string): boolean => QUIEN_ES.test(k) || (EMPIEZA_CON_QUIEN.test(k) && !NOMBRE_DE_OTRO.test(k) && ((veces.get(k) ?? 0) > 1 || (pareceNombre(dice) && (traeNombreDePila(dice) || conMayusculas(dice)))));
  const personas = new Set(leidos.filter(({ k, dice }) => esPersona(k, dice)).map(({ k }) => k));
  // Sin el de ninguna persona, se sortea entre lo que se nombra: «Nombre del equipo: Rojo», o «Lista nueva: Ana» en todos.
  const [solo = ""] = repetidos;
  if (!personas.size && ((repetidos.filter((k) => NOMBRE_DE_OTRO.test(k)).length === 1 && NOMBRE_DE_OTRO.test(solo) && leidos.every(({ k }) => k)) || (veces.get(solo) === rs.length && presenta(solo)))) personas.add(solo);
  const fichas = leidos.map(({ k, dice }) => ({ es: personas.has(k) ? "nombre" : SU_APELLIDO.test(k) ? "apellido" : "", varios: QUIEN_ES.test(k) ? /s$/.test(k) && !/^(?:nombres|apellidos)/.test(k) : DE_VARIOS.test(k) || !EMPIEZA_CON_QUIEN.test(k), dice }));
  const suyas = fichas.filter((f) => f.es === "nombre");
  if (suyas.length < 2 || suyas.some((f) => f.varios && separadorDe(f.dice))) return texto;
  const van: string[] = [];
  for (let i = 0; i < rs.length; i++) {
    const f = fichas[i], otra = fichas[i + 1];
    if (f?.es && otra?.es && f.es !== otra.es) {
      van.push(f.es === "nombre" ? `${f.dice} ${otra.dice}` : `${otra.dice} ${f.dice}`);
      i++;
    } else van.push(f?.es === "nombre" ? f.dice : (rs[i] ?? ""));
  }
  return van.join("\n");
}

/** Todos se leen como nombres («Ana Paz»), o todos son de los que juegan con un número («Mesa 4»). */
const sonTodasPersonas = (ps: readonly string[]): boolean => ps.every(pareceNombre) || ps.every((p) => /\p{L} ?\d+$/u.test(p));

/** ¿Esta tabla puede ser una lista partida en columnas, con una persona en cada celda? Sin encabezado y con nombres en todas: la ventana pregunta. */
export function personaPorColumna(t: Table): boolean {
  if (t.equipos) return true;
  const suyas = t.rows.filter((_, i) => !t.aparte?.has(i)), llenas = t.columns.filter((_, c) => suyas.some((r) => limpio(r[c] ?? ""))).length;
  if (t.suelta || t.headerDetected || t.unida !== undefined || llenas < (suyas.length > 1 ? 3 : 2)) return false;
  return sonTodasPersonas(suyas.flat().map(limpio).filter(Boolean));
}

/** La misma tabla, con cada celda como una persona, y el nombre de cada equipo aparte. Guarda la de antes, para poder volver. */
export const cadaCelda = (t: Table): Table => ({
  ...tablaDe(t.rows.flatMap((r, i) => t.aparte?.has(i) ? [{ nombre: r[t.suggested] ?? "", motivo: t.aparte.get(i) ?? "frase" }] : (t.partes ? t.partes.map((c) => r[c] ?? "") : r.slice(0, t.unida)).map(limpio).flatMap((celda, c): Entrada[] => {
    const motivo: Motivo | undefined = t.equipos && !c ? "equipo" : noEsNombre(celda) ? "frase" : undefined;
    return !celda ? [] : motivo ? [{ nombre: cleanName(celda), motivo }] : [{ nombre: cleanName(celda) }];
  })), "texto"),
  skipped: t.skipped,
  columnas: t,
});

/** ¿Son renglones con varias personas en cada uno? */
function dePersonas(texto: string): boolean {
  const t = parseTable(texto);
  return t !== null && (vanDesparejos(t, texto) || personaPorColumna(t));
}

/** «Saludos, Juan» encima de «Mamani, Ana» puede ser alguien de apellido Saludos: queda como los demás, a la vista. «Hola, equipo» no. En minúscula, si los de abajo también van así. */
function esApellidoYNombre(primero: string, segundo: string): boolean {
  const nombre = (r: string): string => partes(r, separadorDe(r) ?? COMAS)[1] ?? "", suyo = nombre(primero);
  return esAlguien(suyo) || (pareceNombre(suyo) && !aTodos(suyo) && !presenta(suyo) && !deFrase(suyo) && /^\p{Ll}/u.test(nombre(segundo)));
}

/** Lo que se pegó, con un nombre por renglón si todo era un único renglón largo. Lo demás vuelve igual. `dicho`: quien organiza ya dijo que son varias personas. */
export function enRenglones(crudo: string, dicho = false): string {
  const texto = sinSuRol(sinFichas(crudo)).split("\n").map((r) => sinRayaParaFirmar(sinLaA(r))).join("\n"), renglones = texto.split(/\r\n?|\n/), llenos = renglones.filter((r) => r.trim());
  const [primero = ""] = llenos, demas = llenos.slice(1);
  // De unos equipos con su gente se pregunta entre quiénes se sortea (`tablaDeEquipos`), y lo que se dijo antes de la lista se ve en la ventana (`leer`).
  if (losEquipos(llenos) || loDeArriba(llenos)) return crudo;
  const unico = !demas.length && !PARA.test(primero) ? primero : "";
  const van = porEquipos(llenos)?.flatMap((e) => e.gente) ?? (unico && porNumero(sinTitulo(unico.trim()))) ?? (unico ? delRenglon(unico, dicho) : null);
  if (van) return conLoQueDistingue(van, crudo).join("\n");
  const nombres = PARA.test(primero) ? null : trasElRotulo(primero.trim(), demas);
  if (nombres) return enRenglones([nombres, ...demas].join("\n"), dicho);
  // Una dirección por persona dice cuántas son. Solo correos, si todos los renglones lo son: pueden ser dos columnas de una planilla.
  const soloCorreos = llenos.every((r) => partes(r, separadorDe(r) ?? COMAS).every(esCorreo));
  const deCorreo = deUnCorreo(renglones), sueltos = deCorreo ?? renglones.flatMap((r) => ((soloCorreos || r.includes("<")) && porDireccion(r.trim())) || [r]), sin = conLoQueDistingue(sueltos.map(sinCorreo), crudo, !deCorreo);
  return sin.length !== renglones.length || sin.some((r, i) => r !== renglones[i]) ? sin.join("\n") : texto;
}

/** Lo que se le sacó de adelante al primer nombre («Participantes:», «Alumnos», «Equipo de Ana:»), para decirlo: nada se va callado. Vacío si no se sacó nada, o si es el Para de un correo. */
export function rotuloSacado(crudo: string, van: string): string {
  const delante = (crudo.slice(0, Math.max(0, crudo.indexOf(van.trim().split("\n")[0] ?? ""))).split(/[\r\n]/).pop() ?? "").trimStart();
  return hayLetra(delante) && !/\p{L}$/u.test(delante) && !PARA.test(delante) ? delante.replace(/[\s:\uff1a,;-]{1,9}$/, "") : "";
}

/** Los renglones con comas del cuadro, cada persona en el suyo: lo eligió quien organiza, y lo puede deshacer. `saltar`: por los que ya dijo que no. */
export function separarPersonas(texto: string, saltar: (renglon: string) => boolean = () => false): string {
  const solo = texto.trim();
  if (!solo.includes("\n")) {
    const todo = enRenglones(solo, true);
    if (todo.includes("\n")) return todo;
    // «Ana Paz y Beto Luna y Carla», «Ana. Beto. Carla.», o cinco palabras o más y casi todas nombres de pila.
    const varios = [/ (?:y|e|and|&) /, /\. +/].map((sep) => solo.replace(/\.$/, "").split(sep)).find((ps) => ps.length > 2 && ps.every((p) => p.length > 1 && pareceNombre(p)));
    const palabras = palabrasDe(solo), dos = solo.includes(",") ? [] : varios ?? ultimosDos(solo);
    if (dos.length > 1) return dos.join("\n");
    if (palabras.length > 4 && palabras.every(pareceNombre) && palabras.filter(nombreDePilaSeguro).length * 3 >= palabras.length * 2) return palabras.join("\n");
  }
  // Si ya se ve que en todos hay personas, «Fito, La Chela» son dos aunque el segundo no se lea como un nombre.
  const tabla = parseTable(texto), enTodos = tabla !== null && vanDesparejos(tabla, texto);
  // Con otros renglones que sí son de personas («Dani, Eva» también), «Ana Paz, La Paz, Bolivia» y «Ana Paz, Caja, 70012345» son los datos de Ana. Si es lo único que hay, se separa: para eso se tocó.
  const sonVarias = (r: string): boolean => traeVarias(r) || comasPorJuntar(r).renglones.length > 0, hayOtros = texto.split("\n").some((r) => !saltar(r) && sonVarias(r));
  return conLoQueDistingue(texto.split("\n").flatMap((r) => (!saltar(r) && ((enTodos && COMAS.test(r)) || (hayOtros ? sonVarias(r) : conVariasComas(r).length > 0)) ? personasDe(sinPreambulo(sinTitulo(r.trim()), COMAS), COMAS) : [r])), texto).join("\n");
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

/**
 * Una tabla para elegir quiénes entran en la ventana de importar. «Mamani, Juan» solo es un renglón de la lista: por su coma se pregunta
 * debajo del cuadro. «12, Ana Paz» no: ahí el nombre no está primero. En una `planilla` que se subió, una fila con menos celdas es de
 * alguien sin ese dato. Rearmar pregunta lo mismo, para seguir el mismo camino.
 */
export const paraElegir = (t: Table | null, texto: string, planilla = false): t is Table =>
  t !== null && t.columns.length > 1 && (planilla || !vanDesparejos(t, texto)) && (t.rows.length !== 1 || (t.headerDetected && t.columns.some(esEncabezado)) || /[\t;]/.test(texto) || !hayLetra(t.rows[0]?.[0] ?? ""));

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

/** «anoten a», «pongan a estos»: con la «a», lo de abajo son personas. */
const ANOTA_A = /\b(?:anot|sum|apunt|agreg|inscrib|pong|incluy)\p{L}* a\b/u;
/** Los que ya ganaron o los que no van también se mandan en una lista: no son los de este sorteo. */
const NO_ENTRAN = /\b(?:gan(?:ador\p{L}*|aron)|winners?|won|premiad[oa]s|no (?:va|van|viene|vienen|puede|pueden|juegan|participan|asisten|asistiran)|not (?:coming|going)|cancel\p{L}*|baja|bajas|faltan?|deben)\b/u;
/** Un nombre con su apellido, con sus mayúsculas. */
const completo = (r: string): boolean => puedeSerAlguien(r) && r.includes(" ") && conMayusculas(r);
/** Numerada o con viñetas, o un renglón para cada uno debajo de su título. */
function listaDelMensaje(dice: readonly string[]): ListaDeUnMensaje | null {
  const rs = dice.map(limpio).filter(Boolean);
  // «anoten a», «Van estos», «no van»: lo que se dice encima de la lista no es uno más.
  const dicho = palabrasDe(rs[0] ?? "").every((p) => suelta(soloLetras(p))), soloPresenta = (r: string): boolean => dicho && r === rs[0];
  const primero = rs.findIndex(empiezaNumerada), ultimo = rs.map(empiezaNumerada).lastIndexOf(true);
  if (primero >= 0 && ultimo > primero) {
    const tramo = rs.slice(primero, ultimo + 1), num = quitarNumeracion(tramo.join("\n"));
    if (num.lineas >= 2) {
      const van = num.text.split("\n").filter((_, i) => empiezaNumerada(tramo[i] ?? "")).map((r) => r.trim()).filter(Boolean);
      // Quien se sumó sin poner su número no se pierde, se diga como se diga: queda a la vista. El título y la despedida no son de nadie.
      const encima = rs.slice(0, primero).filter(diceAlguienMas);
      const resto = [...encima, ...[...num.sueltas, ...rs.slice(ultimo + 1)].filter(puedeNombrar)].filter((r) => !soloPresenta(r));
      if (van.length >= 2) return { van, aparte: resto, titulos: rs.slice(0, primero) };
    }
  }
  const [titulo = "", ...resto] = rs;
  const conTitulo = titulo.endsWith(":") || presenta(titulo) || (dicho && ANOTA_A.test(nameKey(titulo)));
  const nombres = conTitulo ? resto : rs, titulos = conTitulo ? [titulo] : [];
  const deNombre = (r: string): boolean => (conTitulo ? puedeSerAlguien(r) : completo(r) && !(r === titulo && NO_ENTRAN.test(nameKey(r)))), van = nombres.filter(deNombre);
  // Uno que no se lea como un nombre no esconde a los demás: queda a la vista.
  if (van.length >= (conTitulo ? 2 : 3) && van.length * 5 >= nombres.length * 4) return { van, aparte: [...titulos.filter(diceAlguienMas), ...nombres.filter((r) => !deNombre(r))].filter((r) => !soloPresenta(r)), titulos: deNombre(titulo) ? titulos : [titulo] };
  if (!conTitulo && resto.length > 1 && !completo(titulo) && resto.every(completo)) return { van: resto, aparte: puedeNombrar(titulo) && !soloPresenta(titulo) ? [titulo] : [], titulos: [titulo] };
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

/** Una lista que mandó alguien en un grupo, sin un título que diga de qué es: con nombres y apellidos conocidos, o debajo de «anoten a», es de personas. */
function seLeenComoPersonas(l: ListaDeUnMensaje): boolean {
  const titulo = nameKey(l.titulos.join(" ")), son = l.van.filter((r) => puedeSerAlguien(r) && (traeNombreDePila(r) || completo(r))).length;
  if (NO_ENTRAN.test(titulo) || son * 5 < l.van.length * 4 && !ANOTA_A.test(titulo)) return false;
  return ANOTA_A.test(titulo) ? l.van.every(puedeSerAlguien) : l.van.filter((r) => traeNombreDePila(r) || (completo(r) && traeApellido(r))).length * 2 >= l.van.length;
}

/** ¿Es una lista de personas? Está quien escribió, o lo dice su título. Si puede ser y no se sabe, sus renglones se tienen que leer como nombres. «grupo»: la mandó uno de varios y nada más lo dice. */
function esDePersonas(l: ListaDeUnMensaje, autores: readonly string[], listas: readonly ListaDeUnMensaje[]): boolean | "grupo" {
  const claves = l.van.map((n) => nameKey(n));
  if (claves.some((k) => autores.some((a) => esElMismo(a, k)))) return true;
  const es = l.titulos.map(deQueEs).filter((x) => x !== null).pop();
  if (es === "gente") return true;
  // «Sorteo de premios:» encima de Ana Paz, Beto Luna y Carla: son personas, diga lo que diga el título.
  if (es === "cosas") return l.van.filter((r) => traeNombreDePila(r) && puedeSerAlguien(r)).length * 5 >= l.van.length * 4;
  if (!es && autores.length > 1 && !listas.some((otra) => otra !== l && otra.van.some((n) => claves.includes(nameKey(n))))) return seLeenComoPersonas(l) && "grupo";
  // «Lista:» presenta nombres de cualquier lugar. «En el sorteo de hoy:» también puede presentar lo que se sortea.
  const conPila = l.van.some(traeNombreDePila) || l.titulos.some((t) => /\blist[ae]?\b/.test(nameKey(t)));
  return conPila && l.van.filter((r) => traeNombreDePila(r) || (r.includes(" ") && conMayusculas(r))).length * 2 >= l.van.length;
}

type Escrito = Mensaje & { autor: string };
/** «yo», «me anoto», «count me in»: quien lo escribió también quiere entrar, aunque otro haya mandado una lista. */
const SE_ANOTA = /^(?:(?:y |and )?(?:yo|eu)\b(?! (?:no|te|les?)\b)|(?:ya )?me (?:anoto|sumo|anote|apunto)\b|(?:anot|sum|apunt|agreg|inclu)\p{L}*me\b|participo\b|presente\b|quiero\b|cuenten conmigo|me(?: too)?$|i'?m in\b|i want\b|(?:count|sign|add) me\b)/u;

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
  // Lo que se escribe desde un número no agendado suele ser el nombre de quien escribe.
  const nombran = escribieron.filter((m) => !esTelefono(m.autor) && nombra(m.dice[0] ?? "")).length;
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
const DE_LOS_SUYOS = juntoDe("y e a mi mis con para por va van and also my with for plus son daughter sister brother mom dad mother father wife husband friend friends cousin tambien anoto anota anoten anotenme anotame pongan sumen sumenme hijo hija hijos hijas hermano hermana hermanos hermanas primo prima primos primas tio tia tios tias mama papa mami papi abuela abuelo amigo amiga amigos amigas novio novia esposo esposa suegra suegro sobrino sobrina companero companera en");
/** «agregame a mi y a Wayra», «podés anotar a mi primo»: pide que sumen a alguien, y hasta ahí. */
const PIDE = /^(?:.*[\s¡])?(?:(?:anot|sum|apunt|agregu?|inscrib|pong?|met|incl[uú]y?)(?:en|ar|er|ir|an|as|es|[aáeéií])|cuenten|add|put|count|include|register|sign(?: up)?)(?:me|nos)?(?!\p{L})\s*/iu;
/** «Chicos», «anótense», «Chicas apúntense»: le habla a todos, o les pide que se anoten, y no nombra a nadie. */
const leHablaATodos = (n: string): boolean => palabrasDe(n).every((p, i) => (aTodos(n) && (DEL_SALUDO.has(soloLetras(p)) || (i > 0 && suelta(soloLetras(p))))) || /^(?:anot|apunt|sum|inscrib)(?:ense|en|ate)$/.test(soloLetras(p)));
/** Lo que une un mensaje con el de antes: «y mi hijo Wayra», «oh and Wayra». */
const CONECTOR = /^(?:(?:y|e|and|also|plus|oh|ah|tambi[eé]n) +(?:a +)?)+/i;
/** «y mi hijo wayra», «my son wayra»: en minúscula, lo que dice que se habla de otra persona. */
const ANOTA_A_OTRO = /^(?:y|e|and|also|plus|oh|ah|tambien|va|van|para|for|con|with|mi|mis|my) /;
/** «mi primo Juan»: es otra persona, aunque ya haya un Juan. */
const DE_ALGUIEN = /\b(?:mis?|my) \p{L}/u;
/** «anoten a mi mamá»: no dice cómo se llama. «anotame a mí también» habla de quien escribe. */
const LE_FALTA_EL_NOMBRE = /\b(?:mis?|my) (?!tambien|por|para|con|too)\p{L}{3}/u;
/** «anoten a Juan», «Juan y María», «falta Juan»: puede ser otro que el Juan Mamani que ya está. */
const anotaAOtro = (dicho: string): boolean => /[,&]| (?:y|e|and|con|with) |\b(?:mis?|my|faltan?|missing)\b/.test(nameKey(dicho)) || PIDE.test(dicho) || ANOTA_A_OTRO.test(claveDe(dicho));
/** Una palabra que no nombra a nadie, con su `claveDe`. */
const suelta = (k: string): boolean => !k || RISA.test(k) || DE_CHARLA.has(k) || DE_FRASE.has(k) || DE_LOS_SUYOS.has(k) || PIDE.test(k);
const soloLetras = (dice: string): string => claveDe(dice).replace(/[^\p{L}\p{N}]/gu, "");
/** Lo que queda de «yo y Wayra porfa» sin las palabras de siempre de las puntas: puede ser alguien, aunque su nombre no se conozca. Vacío si no parece nadie. */
function loQueNombra(p: string): string {
  const ps = palabrasDe(p).map((dice) => ({ dice, k: soloLetras(dice) }));
  let a = 0, b = ps.length;
  while (a < b && suelta(ps[a]?.k ?? "")) a++;
  while (b > a && suelta(ps[b - 1]?.k ?? "")) b--;
  const van = ps.slice(a, b).map((x) => x.dice).join(" ").replace(/[,.!]+$/, "");
  // «ya pagué» no nombra a nadie. En minúscula, algo tiene que decir que es otra persona: «yo y wayra», «wayra porfa».
  return ps.length < 8 && (/^\p{Lu}/u.test(van) || (b - a < 3 && van.length > 2 && (!a || DE_LOS_SUYOS.has(ps[a - 1]?.k ?? "")))) ? van : "";
}
/** «No puedo», «no voy a poder», «yo no», «paso», «I can't»: que no va, dicho de cualquiera de esas formas. */
const NIEGA =
  /\bno (?:puedo|podre|voy|ire|participo|juego|entro|asisto|asistire|alcanzo|llego)\b|^(?:yo |hoy |esta vez )+no$|^(?:yo |esta vez )*paso(?: (?:por )?esta(?: vez)?)?$|^yo paso hoy$|\b(?:cant|cannot|wont)\b|\bnot (?:in|going|coming)\b|\bcount me out\b|\bim out\b|\bnao (?:posso|vou|participo|consigo)\b|^eu nao$/;
const NIEGAN = new RegExp(NIEGA, "g");
/** Con qué se lo acompaña sin decir otra cosa: «no voy a poder ir esta vez». Con cualquier otra palabra («no voy solo», «no puedo ir, anoten a mi hermana») queda como los demás. */
const DE_QUIEN_NIEGA = juntoDe(
  "yo no ya hoy esta vez al final creo que puedo podre voy ire participo juego entro asisto asistire alcanzo llego paso por a ir poder asistir participar jugar entrar estar llegar " +
    "i im am cant cannot wont be able to make it go come attend join play not in going coming this time today tonight count me out eu nao posso vou consigo desta hoje",
);
/** Y las que solo son amables. */
const DE_CORTESIA = juntoDe("hola uy ay perdon disculpen lo siento gracias muchas chicos chicas gente todos suerte hi sorry thanks guys all good luck obrigado obrigada");
/** Y las que, sacada la negación, dicen que entra: «no llego, yo participo», «can't make it, count me in». */
const AFIRMA = /\b(?:juego|participo|entro|asisto|asistire|voy|ire|puedo|podre|llego|alcanzo|vou|posso|consigo|count me|me in|im (?:in|going|coming)|i (?:play|join|attend|go|come))\b/;
/** Una coma o un punto separan: «No, voy» no es «no voy». */
const afirma = (r: string): boolean => AFIRMA.test(nameKey(limpio(r)).replace(/['’´`]/g, "").replace(/[^\p{L} ]+/gu, " , ").replace(/\s+/g, " ").replace(NIEGAN, ","));
const enPalabras = (r: string): string[] => palabrasDe(nameKey(limpio(r)).replace(/[^\p{L} ]+/gu, "")).filter((p) => !DE_CORTESIA.has(p));
const niega = (r: string): boolean => NIEGA.test(enPalabras(r).join(" "));
/** Un pedazo de ese mensaje («can't make it», «poder ir») no nombra a nadie. */
const esDeQuienNiega = (r: string): boolean => ((ps) => ps.length > 0 && ps.every((p) => DE_QUIEN_NIEGA.has(p)))(enPalabras(r));
/** ¿Dijo entero, y nada más, que no va? «No puedo», y después «suerte», también. */
function dijoQueNo(dice: readonly string[]): boolean {
  if (dice.some(afirma)) return false;
  const dichos = dice.filter((r) => enPalabras(r).length);
  return dichos.length > 0 && dichos.every((r) => niega(r) && esDeQuienNiega(r));
}
/** Lo que se contesta en un grupo, sin nombrar a nadie. */
const DE_CHARLA = juntoDe(
  "si no ok oka okey dale va voy vamos se me mi mis te ya ahi es la lo al el un listo lista bueno buena buenisimo genial perfecto claro excelente lindo bien igual entro juego participo cuenten conmigo presente adentro sumo porfa " +
    "que tambien quiero feliz navidad yes yeah sure in am my count nice great cool lol sim nao beleza i im too on list to down up",
);
/** Lo que se pregunta o se cuenta en el grupo de un sorteo. Ninguna es el nombre ni el apodo de nadie. */
const DE_GRUPO = juntoDe(
  "hora horas cuanto cuanta cuantos cual cuesta empieza empiece llega pague pago pagaron pagado comprobante deposito mando premio premios saludos cordiales juegan falta faltan alguien avisan avisen avisame " +
    "podes puedes puede pueden podrian todavia ese dia manana favor nombre pasen pasan organiza organizar ayudar anotense apuntense sumense inscribanse reglas menu cosas personas llevar lleven traigan traer olviden jugadores elimino mensaje message was deleted oh ah too can",
);
/** Las palabras de lo que se dijo que no se sabe qué son, y que por eso pueden ser de alguien. Un mes o un día que también es un nombre («julio», «domingo») cuenta. */
const sinSaber = (dice: string): string[] =>
  palabrasDe(dice).filter((p) => hayLetra(p) && !p.includes("://")).map(soloLetras)
    .filter((k) => !suelta(k) && ![DE_CABEZA, DE_RELLENO, DEL_SALUDO, DE_CORTESIA, DE_QUIEN_NIEGA, DE_GRUPO].some((de) => de.has(k)) && (traeNombreDePila(k) || !(DE_FECHA.has(k) || MESES.has(k))));
/** Un renglón de un mensaje que puede hablar de alguien, con su nombre o sin él. De una despedida, lo que la sigue: «gracias, sumen a wayra». */
function puedeNombrar(r: string): boolean {
  const dice = esDespedida(r) ? r.split(/[,.;!]/).slice(1).join(" ") : r;
  return quizasAlguien(r) || sinSaber(dice).length > 0 || LE_FALTA_EL_NOMBRE.test(nameKey(dice));
}
/** Lo de encima de una lista: un título no es de nadie, salvo lo que nombra: «Invitada: wayra», «Invitada wayra». «Sumen al sorteo a wilson» no es un título. */
function diceAlguienMas(r: string): boolean {
  if (!esTitulo(r)) return deQueEs(r) || r.endsWith(":") ? sinSaber(r).length > 0 : puedeNombrar(r);
  const at = r.search(/[:\uff1a]/);
  return (at >= 0 && hayLetra(r.slice(at + 1))) || /^(?:invitad[oa]|participante|asistente|guest) ./i.test(r);
}
/**
 * A quiénes anota lo que alguien escribió, uno por uno: «wayra», «anoten a Beto Ruiz y Carla», «mi mamá rosa». Nadie se pierde callado: si
 * queda una sola palabra que no se sabe qué es («que vaya también wilson, el de la tienda»), o se pide anotar a alguien sin decir su nombre,
 * queda también la frase entera, a la vista y sin marcar. No se adivina cuál es el nombre.
 */
function anotados(dice: string): string[] {
  return partes(dice, COMAS).flatMap((parte) => {
    const dice = sinPorFavor(parte).replace(SALUDO, "").replace(/[!?]+$/, ""), s = dice.replace(CONECTOR, "").replace(/ too$/i, ""), sin = s.replace(NOMBRA_A, ""), pide = PIDE.test(s), resto = pide && sin === s ? s.replace(PIDE, "") : sin;
    const van = (pide ? resto.split(/ y a | con | and | with /i) : [resto]).flatMap((p) => losDeUnaParte(p, sin !== dice)).filter((p) => p !== "a" && (sinSaber(p).length > 0 || traeNombreDePila(p)));
    const dichas = new Set(van.flatMap(palabrasDe).map(soloLetras));
    return sinSaber(parte).some((k) => !dichas.has(k)) || (pide && !van.length && LE_FALTA_EL_NOMBRE.test(nameKey(dice))) ? [...van, parte] : van;
  });
}
function losDeUnaParte(p: string, conRotulo: boolean): string[] {
  const k = palabrasDe(claveDe(p));
  if (saluda(p)) return nombrados(p);
  const nombra = loQueNombra(p), otros = nombra ? ultimosDos(nombra) : [];
  if (!quizasAlguien(p)) return nombrados(p).length ? nombrados(p) : otros.filter(puedeSerAlguien);
  if (!k.some((x) => DE_CHARLA.has(x) || DE_FRASE.has(x) || RISA.test(x) || PIDE.test(x))) return ultimosDos(p).map((x) => x.replace(/^a /, ""));
  const dichos = nombrados(p);
  return dichos.length ? dichos : traeNombreDePila(p) || (conRotulo && !otros.length && !k.every(suelta)) ? [p] : otros;
}

/** «Soy Ana Paz», «Nombre: Ana Paz». */
const SE_PRESENTA = /^(?:(?:yo )?soy|yo|me llamo|mi nombre(?: es)?|nombre(?: completo)?|i'?m|i am|my name is|name)(?:[,:] ?| )/i;
/** El nombre de quien escribe desde un número no agendado, si es lo único que dice. Vacío si dice otra cosa. */
function nombreQueDijo(renglon: string): string {
  const n = sinPorFavor(sinDibujo(renglon).replace(SALUDO, "").replace(/^[,.\s]{1,3}/, "").replace(SE_PRESENTA, "")).replace(/[.!]$/, "").trim();
  if (!puedeSerAlguien(n) || !(completo(n) || nombreDePilaSeguro(n)) || presenta(n) || esCierre(n)) return "";
  const dichos = anotados(n);
  return dichos.length === 1 && dichos[0] === n ? n : "";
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
  /**
   * ¿Lo dicho nombra a quien ya está? Solo si no hay duda, porque lo que se saca acá no se ve en ningún lado: quien escribió dijo su nombre
   * y nada más («Juan Mamani», de Juan), o se le habla a alguien de la lista («dale Juan!»). «Juan Mamani», dicho por otra persona, puede
   * ser otro Juan, y «mi primo Juan» también.
   */
  const yaEstaEn = (dicho: string, autor: string | null): ((nombre: string) => boolean) => {
    const todo = claveDe(sinPorFavor(sinDibujo(dicho)).replace(SALUDO, "").replace(/^[,.\s]{1,3}/, "").replace(SE_PRESENTA, "")), deAlguien = DE_ALGUIEN.test(nameKey(dicho)), aOtro = anotaAOtro(dicho), suya = nameKey(autor ?? "");
    return (nombre) => {
      const k = nameKey(nombre);
      if (estan.has(k)) return !deAlguien;
      return todo === claveDe(nombre) ? autor !== null && esElMismo(k, suya) : empiezan.has(k) && !aOtro;
    };
  };
  /** «Juan Pérez y María» se lee como un solo nombre. Si Juan ya está, son dos. */
  const cadaUno = (n: string): string[] => {
    const m = / (?:y|e|and|&) /.exec(n), antes = m ? n.slice(0, m.index) : "", otro = m ? n.slice(m.index + m[0].length) : "";
    return m && principiosDe(antes).some((p) => estan.has(p)) && !LOS_SUYOS.test(nameKey(otro)) && puedeSerAlguien(otro) ? [antes, otro] : [n];
  };
  const dichosEn = (r: string, autor: string | null): string[] => {
    const van = anotados(r).flatMap(cadaUno), yaEsta = van.length ? yaEstaEn(r, autor) : () => true;
    return van.filter((n) => !yaEsta(n));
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
  const autores = [...new Set(escribieron.map((m) => nameKey(m.autor)))], juicio = new Map(todas.map((l) => [l, esDePersonas(l, autores, todas)] as const));
  // Los renglones que no dicen de quién son, sin el número de la lista: arriba del primer mensaje y adentro de cada uno.
  const sinNumeros = quitarNumeracion([...antes, ...mensajes.flatMap((m) => m.dice.slice(1)).map(limpio)].join("\n")).text.split("\n");
  const arriba = sinNumeros.slice(0, antes.length), escritos = sinNumeros.filter((r) => r.trim()), firmaron = escribieron.some(firmaAlguien);
  // Un renglón como «[24/12/2026 10:00] Nota: traer carnet» no es de nadie, y no aparta a la lista donde se copió, también si está numerada.
  const esUnaNota = escribieron.length === 1 && !firmaron && escritos.filter((r) => traeNombreDePila(r) && puedeSerAlguien(r)).length * 2 > escritos.length && (antes.length > 0 || !todas.some((l) => juicio.get(l)));
  const listas = esUnaNota ? [] : todas.filter((l) => juicio.get(l));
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
  if (sonRotulos) for (const r of escritos.filter(puedeNombrar)) poner(sinDibujo(r), "mensaje");
  // A una lista sin título, en un grupo, se le suma quien escribió que también entra.
  const deUnGrupo = listas.length > 0 && listas.every((l) => juicio.get(l) === "grupo");
  const seAnotaron = new Set(deUnGrupo ? leidos.flatMap(({ m, lista }) => (m.autor !== null && (lista ? m.dice.slice(0, 1) : m.dice).some((d) => SE_ANOTA.test(claveDe(d))) ? [sinMarcas(m.autor)] : [])) : []);
  // En un grupo donde cada uno escribe su nombre, de un número no agendado entra el nombre que dijo y no su teléfono, que es de la misma persona.
  const seLlama = new Map<string, string>(), veces = new Map<string, number>();
  if (!listas.length && !sonRotulos) for (const m of escribieron) {
    const dijo = m.dice.map(limpio).find(Boolean) ?? "";
    if (!dijo || seLlama.has(m.autor) || !esTelefono(m.autor)) continue;
    const n = nombreQueDijo(dijo);
    if (n || !saluda(dijo)) seLlama.set(m.autor, n);
  }
  // Quien solo escribió que no puede queda a la vista, sin marcar. Si así no entraría nadie, no se saca a ninguno.
  const dijeron = new Map<string, string[]>();
  for (const m of escribieron) dijeron.set(m.autor, [...(dijeron.get(m.autor) ?? []), ...m.dice]);
  const quienes = [...dijeron.keys()], noVan = new Set(quienes.filter((a) => !esTelefono(a) && dijoQueNo(dijeron.get(a) ?? [])).map(sinMarcas));
  if (noVan.size === quienes.length && !listas.length) noVan.clear();
  for (const autor of sinLosSuyos(quienes)) if (seLlama.get(autor)) {
    // Dos números con el mismo nombre pueden ser dos personas: van los dos, y la ventana lo pregunta.
    const nombre = seLlama.get(autor) ?? "", k = sinMarcas(nombre), vez = veces.get(k) ?? 0;
    veces.set(k, vez + 1);
    poner(nombre, undefined, vez);
  } else poner(autor, noVan.has(sinMarcas(autor)) ? "noVa" : esTelefono(autor) ? "telefono" : (listas.length && !seAnotaron.has(sinMarcas(autor))) || sonRotulos ? "autor" : undefined);
  // La de los premios queda a la vista, sin marcar.
  for (const l of todas) if (!listas.includes(l)) for (const n of [...l.van, ...l.aparte]) poner(sinDibujo(n), "otraLista");
  // Lo que pueda ser alguien adentro de un mensaje no se pierde callado.
  for (const { m, lista } of leidos) {
    // Quien solo dijo que no puede no nombró a nadie, tampoco desde un número no agendado.
    if (lista || dijoQueNo(m.dice) || (m.autor !== null && noVan.has(sinMarcas(m.autor)))) continue;
    // En algunos chats el mensaje va debajo de quien lo escribió.
    const dice = m.autor !== null && !m.dice[0] ? m.dice.slice(1).map(limpio) : m.dice;
    const primero = dice[0] ?? "", nombres = sonRotulos ? [] : quitarNumeracion(dice.slice(1).map(limpio).join("\n")).text.split("\n").flatMap((r) => (quizasAlguien(r) ? [r] : dichosEn(r, m.autor)));
    if (m.autor === null ? quizasAlguien(primero) : sonRotulos && puedeNombrar(primero)) nombres.unshift(primero);
    else if (!sonRotulos) nombres.unshift(...dichosEn(primero, m.autor));
    // El primo que se llama igual que quien ya está se ve aparte, como otro.
    const deAlguien = nombres.length > 0 && dice.some((r) => DE_ALGUIEN.test(nameKey(r))), seNego = m.autor !== null && dice.some(niega);
    for (const n of nombres) if (!leHablaATodos(n) && !(seNego && esDeQuienNiega(n) && !traeNombreDePila(n))) poner(sinDibujo(n), "mensaje", deAlguien && estan.has(nameKey(n)) ? 1 : 0);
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

/** El correo o el teléfono de alguien, en su propio renglón. */
const contactoDe = (r: string): "correo" | "telefono" | null => {
  const dato = suDato(r);
  // «CI: 1234567» tiene la forma de un teléfono y no lo es.
  return esCorreo(dato) ? "correo" : esTelefono(dato) && (dato === r || /cel|tel|whats|phone|mobile/i.test(r)) ? "telefono" : null;
};
/** Cómo está cada invitado, en su propio renglón: «Asistirá», «Going», «Confirmado». «Invitado» no: debajo de Ana Paz es quien viene con ella. */
const COMO_ESTA = /^(?:asistira|asistire|asiste|going|attending|maybe|tal vez|quizas|confirmad[oa]|confirmed|aprobad[oa]|approved|pagad[oa]|paid|unpaid|asistio|presente|ausente|checked in|invited|pendiente|pending(?: approval)?|waitlist(?:ed)?|(?:en )?lista de espera|registrad[oa]|registered)$/;
/** «No asistirá», «Not going», «Rechazado»: esa persona no va. */
const DIJO_QUE_NO = /^(?:no (?:asistira|asistire|asiste|va|ira|puede)|not (?:going|attending)|declined|rechazad[oa]|cancelad[oa]|cancell?ed)$/;
/** Lo mismo, cuando otro renglón ya lo dijo de alguna de esas formas: solos pueden ser un apodo. */
const COMO_ESTA_TAMBIEN = /^(?:va|(?:co-?)?(?:anfitrion|anfitriona|host))$/;
/**
 * Los invitados copiados de una página, o los contactos de un teléfono: qué renglones son el correo o el número de quien está encima, y
 * cuáles dicen cómo está («Going», «Asistirá»). Hace falta que se repita: dos o más, y que casi todos estén debajo de un nombre o que dos
 * correos digan el de su dueño. Uno suelto es de alguien. Si dice cómo está cada uno es una página, y ahí alguien puede venir solo con su
 * correo, o sin ninguno. Quien dijo que no va queda aparte, con su porqué.
 */
function deLosInvitados(renglones: readonly string[]): Map<number, Motivo> {
  const van = new Map<number, Motivo>(), de = renglones.map(contactoDe), claves = renglones.map(claveDe), como = new Map<string, number[]>();
  const conocido = (i: number): boolean => COMO_ESTA.test(claves[i] ?? "") || DIJO_QUE_NO.test(claves[i] ?? "");
  // Cada uno debajo de alguien: dos o más. Uno solo, o dos seguidos, pueden ser apodos.
  const dichos = renglones.map((_, i) => i).filter(conocido), tambien = renglones.map((_, i) => i).filter((i) => i > 0 && COMO_ESTA_TAMBIEN.test(claves[i] ?? ""));
  const sabidos = dichos.length > 0 && dichos.length + tambien.length > 1 && dichos.every((i) => i > 0 && !conocido(i - 1)) ? [...dichos, ...tambien] : [];
  if (!sabidos.length && !de.some(Boolean)) return van;
  // Cómo está cada uno se escribe igual en varios, detrás de su correo. Un nombre que se repite tiene el suyo debajo, casi siempre: también el último.
  const veces = new Map<string, number>();
  for (const [i, r] of renglones.entries()) {
    veces.set(nameKey(r), (veces.get(nameKey(r)) ?? 0) + 1);
    if (!de[i] && de[i - 1] && !traeNombreDePila(r)) como.set(nameKey(r), [...(como.get(nameKey(r)) ?? []), i]);
  }
  const esEstado = (k: string, donde: readonly number[]): boolean => donde.length > 1 && (donde.filter((i) => de[i + 1]).length * 2 <= donde.length || (donde.length > 2 && veces.get(k) === donde.length && !de[(donde[donde.length - 1] ?? 0) + 1]));
  const estados = [...new Set([...sabidos, ...[...como].flatMap(([k, donde]) => (esEstado(k, donde) ? donde : []))])], sonEstados = new Set(estados);
  const suyos: { i: number; r: string; de: string }[] = [], dijeronQueNo: number[] = [];
  let quien = "", ultimo = -1, ya: (string | null)[] = [];
  for (const [i, r] of renglones.entries()) {
    const tipo = de[i] ?? null;
    if (sonEstados.has(i)) {
      if (ultimo >= 0 && DIJO_QUE_NO.test(claves[i] ?? "")) dijeronQueNo.push(ultimo);
      // Con el estado delante del correo, el correo sigue siendo de quien está encima. Detrás, el que sigue es de otro.
      if (de[i - 1]) quien = "";
    } else if (!tipo) {
      if (!noEsNombre(r, true) && !(presenta(r) && !traeNombreDePila(r))) [quien, ultimo, ya] = [r, i, []];
    } else if (quien && !ya.includes(tipo)) {
      suyos.push({ i, r, de: quien });
      ya.push(tipo);
    } else [quien, ultimo] = ["", i];
  }
  const casiTodos = suyos.length > 1 && suyos.every((x) => pareceNombre(x.de) || traeNombreDePila(x.de)) && (estados.length > 0 || suyos.length * 4 >= de.filter(Boolean).length * 3);
  if (!sabidos.length && !casiTodos && suyos.filter((x) => esCorreo(x.r) && esSuCorreo(x.r, x.de)).length < 2) return van;
  for (const { i } of suyos) van.set(i, de[i] ?? "correo");
  for (const i of estados) van.set(i, "frase");
  // Si no va nadie, no es lo que se quiso pegar: quedan marcados, y se ve.
  const nadieVa = renglones.every((r, i) => sonEstados.has(i) || van.has(i) || dijeronQueNo.includes(i) || noEsNombre(r, true));
  if (!nadieVa) for (const i of dijeronQueNo) van.set(i, "noVa");
  return van;
}
/** La despedida de un correo, con la firma debajo: «Saludos cordiales,», «Atentamente». */
const DE_FIRMA = /^(?:saludos cordiales|cordialmente|atentamente|atte|(?:best |kind |warm )regards|sincerely|atenciosamente)\b/;

/** Las que también pueden ser un apodo: son la despedida si ese renglón es el único que termina en coma y trae la firma debajo. */
const FIRMA_CON_COMA = /^(?:(?:un |muchos )?(?:fuerte |gran )?abrazos?|(?:muchos )?besos|carinos|cheers|best|warmly|all the best|cordial saludo|(?:un )?(?:cordial |afectuoso )?saludo|bendiciones|abracos?|abraco)$/;
/** Lo que se escribe en un acta y no en una lista de nombres: una oración con su mayúscula y su punto, o una frase larga. */
const deUnActa = (r: string): boolean => /^\p{Lu}/u.test(r) && ((palabrasDe(r).length > 4 && /^(?:siendo las|en la (?:ciudad|localidad) de) /.test(nameKey(r))) || (esOracion(r) && (palabrasDe(r).length > 4 || deFrase(r) > 0)) || (palabrasDe(r).length > 7 && deFrase(r) > 1 && !traeNombreDePila(r)));

/** El cargo de quien firma, debajo de su nombre: «Presidenta», «Secretario de actas», «Vocal 1». */
const CARGO = /^(?:(?:el|la) )?(?:(?:vice|pro) ?)?(?:president[ea]|secretari[oa]|tesorer[oa]|vocal)(?: (?:general|titular|suplente|de (?:actas|hacienda|finanzas)|\d))?$/;
/** Dónde empiezan las firmas de un acta: debajo de «Firmas:» o de la raya para firmar. Sin ninguna, al final. */
const firmasEn = (rs: readonly string[]): number => ((i) => (i < 0 ? rs.length : i))(rs.findIndex((r) => esRaya(r) || /^firmas?(?: de .*)?:?$/.test(claveDe(r))));
const esCargo = (r: string, i: number, firmas: number): boolean => i > firmas && CARGO.test(claveDe(r));

/** Se lee como una persona sin dudar: trae un nombre de pila conocido, o un nombre con un apellido conocido. */
const conocido = (r: string): boolean => traeNombreDePila(r) || (completo(r) && traeApellido(r));

/** Dónde empieza la firma de un correo, o -1. De ahí en más el nombre y el cargo son de quien mandó la lista. */
function firmaEn(rs: readonly string[], titulos: number): number {
  const unaComa = rs.filter((r, i) => i >= Math.max(titulos, 1) && r.endsWith(",")).length === 1, red = deUnaRed(rs);
  // Sin coma también: «Thanks!» y debajo uno a tres renglones, con el nombre primero y ningún otro después («Nora Vega», «Ventas»).
  const sinComa = (r: string, i: number): boolean => !red && i < rs.length - 1 && i > rs.length - 5 && esCierre(r) && !rs.slice(i + 2).some(conocido);
  return rs.findIndex((r, i) => i > titulos + 1 && i > rs.length - 7 && (DE_FIRMA.test(claveDe(r)) || sinComa(r, i) || (r.endsWith(",") && (esDespedida(r.slice(0, -1)) || (unaComa && i < rs.length - 1 && FIRMA_CON_COMA.test(claveDe(r.slice(0, -1))))))));
}

/** El número con los dibujos de las teclas: «1️⃣». */
const DE_DIBUJO = /^\s*((?:\d\ufe0f?\u20e3){1,2})\s*/;
/** El número de un renglón de la lista, también con los de dibujo («1️⃣ Ana») o con el lugar libre («5.»). Cero si no trae. */
const numeroDe = (r: string): number => Number(NUMERADA.exec(r)?.[1] ?? LIBRE.exec(r)?.[1] ?? DE_DIBUJO.exec(r)?.[1]?.replace(/\D/g, "") ?? 0);
/**
 * Qué renglones rodean a una lista numerada: su título, las reglas y cuándo se sortea. Quien se sumó debajo sin su número (`seSumo`) no.
 * Vacío si no hay tres seguidos desde el 1, o si lo numerado puede ser el orden del día o los premios y las personas están afuera. `rs`, con
 * sus números; `van`, los mismos sin ellos.
 */
function alrededorDeLosNumeros(rs: readonly string[], van: readonly string[]): Set<number> {
  const numeros = rs.map(numeroDe), conNumero = rs.map((_, i) => i).filter((i) => numeros[i]), nadie = new Set<number>();
  const desde = conNumero.find((i, vez) => [1, 2, 3].every((n, k) => numeros[conNumero[vez + k] ?? i] === n)) ?? -1;
  if (desde < 0) return nadie;
  const hasta = conNumero[conNumero.length - 1] ?? desde, afuera = rs.map((_, i) => i).filter((i) => (i < desde || i > hasta) && van[i]);
  const numerados = van.filter((r, i) => numeros[i] && r), dudosos = afuera.map((i) => van[i] ?? "").filter((r) => conMayusculas(r) && puedeSerAlguien(r) && !conocido(r) && !esTitulo(r));
  const sonPersonas = numerados.filter(conocido).length * 2 >= numerados.length ? dudosos.length <= Math.max(3, numerados.length / 2) : !dudosos.length && !afuera.some((i) => conocido(van[i] ?? ""));
  return sonPersonas ? new Set(afuera.filter((i) => !(conocido(van[i] ?? "") && quizasAlguien(van[i] ?? "")) && !(i > hasta && seSumo(van[i] ?? "")))) : nadie;
}
/** Un renglón corto debajo del último número: es alguien que se sumó sin ponerse el suyo, se conozca o no su nombre. Una frase, una fecha y un aviso («Traer carnet») no. */
function seSumo(r: string): boolean {
  const ps = palabrasDe(r), deFecha = (p: string): boolean => ((k) => ES_HORA.test(p) || MESES.has(k) || (DE_FECHA.has(k) && !DE_RELLENO.has(k)))(soloLetras(p));
  return ps.length < 4 && hayLetra(r) && !deFrase(r) && !noEsNombre(r, true) && !contactoDe(r) && !esCierre(r) && !deQueEs(r) && !(/\d/.test(r) && ps.some(deFecha));
}

/** El título de una parte de lo pegado: «Participantes:» o «Premios:». Sin los dos puntos, solo los que nadie se pone de nombre. */
function tituloDeParte(r: string): "gente" | "cosas" | null {
  const k = claveDe(r).replace(/ ?:$/, ""), cerrado = r.endsWith(":");
  if (separadorDe(r) || (!cerrado && r.includes(":"))) return null;
  if (/^(?:l[oa]s |the )?(?:premios|prizes|orden del dia|agenda|reglas|rules)$/.test(k) || (cerrado && deQueEs(r) === "cosas")) return "cosas";
  return deQueEs(r) === "gente" && (cerrado || dicePersonas(r)) ? "gente" : null;
}
/** Los renglones que están debajo de «Premios:» o de «Orden del día:» cuando la gente tiene su propio título, con ese título. Vacío si no hay de los dos. */
function deOtraParte(rs: readonly string[]): Set<number> {
  const de = rs.map(tituloDeParte), van = new Set<number>();
  if (!de.includes("gente") || !de.includes("cosas")) return van;
  let enCosas = false;
  for (const [i, r] of rs.entries()) {
    enCosas = de[i] ? de[i] === "cosas" : enCosas;
    if (enCosas && !conocido(r)) van.add(i);
  }
  return van;
}

/** Un texto con algo que seguro no es una persona: los nombres, marcados, y lo demás, aparte. Null si es una lista, o si no quedaría nadie. `delCorreo`: a quiénes se mandó, si la lista es otra. `dicho`: lo que ya se separó de arriba. */
function conFrases(texto: string, delCorreo: readonly string[], dicho: readonly Entrada[]): Entrada[] | null {
  const { text, header } = dropListHeader(texto);
  const crudos = stripInvisibles(text).split(/\r\n?|\n/).filter((r) => r.trim()), traeDePagina = (rs: readonly string[]): boolean => rs.some((r) => noEsNombre(r) && !esDeAlLado(limpio(r))) || deUnaRed(rs);
  const deCrudos = deLosInvitados(crudos), deNadie = crudos.filter((_, i) => !deCrudos.has(i)).map((r) => r.trim()), hastaLaFirma = firmaEn(deNadie, 0);
  const titulos = titulosDe(hastaLaFirma > 0 ? deNadie.slice(0, hastaLaFirma) : deNadie, deCrudos.size > 0 || traeDePagina(crudos));
  // Lo que se escribió arriba no cuenta para saber si la lista está numerada.
  const sinNumero = [...crudos.slice(0, titulos).map(sinDibujo), ...(crudos.length > titulos ? sinDibujos(sinVinetasPorTramo(sinNumerosPorTramo(quitarNumeracion(crudos.slice(titulos).join("\n")).text))).split("\n") : [])].map((r) => r.trim());
  const rodean = alrededorDeLosNumeros(crudos, sinNumero), quedan = sinNumero.map((_, i) => i).filter((i) => sinNumero[i]), renglones = quedan.map((i) => sinNumero[i] ?? "");
  const rodea = (i: number): boolean => rodean.has(quedan[i] ?? -1);
  const invitados = new Map([...deLosInvitados(renglones.slice(titulos))].map(([i, m]) => [i + titulos, m] as const)), seguras = renglones.filter((r) => noEsNombre(r));
  // «etc» lo escribe cualquiera al final de su lista: solo eso no hace dudar de un apodo como «Share».
  // Una oración entre nombres es de un acta, aunque no traiga un enlace. Entre negocios y frases puede ser uno más.
  const firmas = firmasEn(renglones);
  const dichas = renglones.filter(deUnActa), otras = dichas.length ? renglones.filter((r, i) => i >= titulos && !deUnActa(r) && !noEsNombre(r, true) && !esCargo(r, i, firmas)) : [];
  const enActa = otras.length > 1 && otras.filter((r) => pareceNombre(r) || traeNombreDePila(r)).length * 5 >= otras.length * 4;
  const enPagina = invitados.size > 0 || traeDePagina(renglones) || enActa;
  // «Nombre», debajo de «Sorteo de la feria», es el encabezado de la columna. «Invitado», debajo de Ana Paz, es quien viene con ella.
  const [arriba = ""] = renglones, inicio = titulos || (header ? 0 : 1);
  const esColumna = (r: string): boolean => !traeNombreDePila(r) && palabrasDe(r).length < 5 && (esEncabezado(r) || isHeaderCell(r));
  // Copiados de una tabla vienen todos los de sus columnas, uno debajo del otro: «Name», «Status».
  let columnas = 0;
  while (columnas < 8 && esColumna(renglones[inicio + columnas] ?? "")) columnas++;
  const deColumnas = renglones.slice(inicio, inicio + columnas);
  // Más de uno, si el primero no es un encabezado seguro, pueden ser apodos: «Invitado», «Participante».
  const encabezado = columnas > 0 && renglones.length > inicio + columnas + 1 && (COLUMNA_SEGURA.test(nameKey(deColumnas[0] ?? "")) || (columnas < 2 && !header && (presenta(arriba) || !pareceNombre(arriba))) || (header !== null && deColumnas.every((r) => DATO_DE_COLUMNA.test(nameKey(r)))));
  const rotulo = (i: number): boolean => i < titulos || (i === 0 && (encabezado || (invitados.size > 0 && !invitados.has(1))) && !pareceNombre(arriba)) || (encabezado && i >= inicio && i < inicio + columnas);
  const unDibujo = renglones.filter(esSoloDibujo).length === 1;
  // «Organizador», debajo de quien hizo la reunión. Sin ningún otro rótulo de una videollamada puede ser un apodo.
  const enLlamada = [header ?? "", ...renglones].some((r) => esDeLlamada(claveDe(r)));
  // «Para: Equipo de Ventas», arriba de todo y sin su dirección: a quién se mandó la lista.
  const cuerpo = renglones.findIndex((r) => !PARA.test(r) || separadorDe(r)), paraQuienes = renglones.length > cuerpo + 1 ? cuerpo : 0;
  const firma = firmaEn(renglones, titulos);
  const cierra = (r: string, i: number): boolean => i === firma || i > 0 && i >= renglones.length - 2 && (esCierre(r) || (unDibujo && esSoloDibujo(r)));
  // «Participantes:» dice dónde empieza la gente. Con un saludo, una fecha o un aviso encima, lo demás que esté ahí es de lo mismo: el evento, el lugar.
  const empieza = renglones.findIndex((r) => /^(?:l[oa]s )?participant(?:e)?s(?: ?\(\d+\))? ?:$/.test(claveDe(r))), deArriba = empieza > 0 && empieza < 7 && empieza < renglones.length - 2 ? renglones.slice(0, empieza) : [];
  const encima = (dicho.length > 0 || deArriba.some((r) => /\d/.test(r) || saluda(r) || noEsNombre(r, true))) && !deArriba.some(conocido) ? empieza : 0;
  const conCabeza = header ? 1 : 0, otraParte = deOtraParte(header ? [limpio(header), ...renglones] : renglones);
  const deLado = titulos ? [] : rotuloConComa(header ?? renglones[0] ?? "", renglones.slice(header ? 0 : 1));
  if (!enPagina && !seguras.length && !titulos && !encabezado && !deLado.length && !rodean.size && !otraParte.size && !delCorreo.length && !dicho.length && !renglones.some(cierra)) return null;
  const vistas = new Set<string>(), recibieron = [...delCorreo], cuantos = new Map<string, number>();
  // A dos que quedan iguales sin su dato no se les saca.
  for (const k of renglones.map((r) => nameKey(sinSuDato(r)))) cuantos.set(k, (cuantos.get(k) ?? 0) + 1);
  const entradas = renglones.flatMap((r, i): Entrada[] => {
    if (i < paraQuienes) return [conocido(r.replace(PARA, "")) ? { nombre: r.replace(PARA, ""), motivo: "destinatario" } : { nombre: r, motivo: "frase" }];
    if (i === 0 && !header && deLado.length) return deLado.map(frase);
    const enElSobre = recibieron.indexOf(nameKey(sinCorreo(r)));
    if (enElSobre >= 0) recibieron.splice(enElSobre, 1);
    const motivo: Motivo | undefined = enElSobre >= 0 ? "destinatario" : firma > 0 && i > firma ? "mensaje" : rotulo(i) || cierra(r, i) || (enActa && (deUnActa(r) || esCargo(r, i, firmas))) || (enLlamada && DE_VIDEOLLAMADA.has(claveDe(r))) ? "frase" : otraParte.has(i + conCabeza) ? (tituloDeParte(r) ? "frase" : "otraLista")
      : (invitados.get(i) ?? (noEsNombre(r, enPagina) ? "frase" : rodea(i) || i < encima ? (contactoDe(r) ?? "mensaje") : undefined));
    if (!motivo) return [{ nombre: (cuantos.get(nameKey(sinSuDato(r))) ?? 0) > 1 ? r : sinSuDato(r) }];
    // El mismo botón debajo de cada comentario se dice una vez.
    if (motivo !== "noVa" && vistas.has(nameKey(r))) return [];
    vistas.add(nameKey(r));
    return [{ nombre: r, motivo }];
  });
  if (entradas.every((e) => e.motivo)) return null;
  const arribaDeTodo = !header ? [] : deLado.length ? deLado : [stripInvisibles(header)];
  return [...dicho, ...arribaDeTodo.map(frase), ...entradas];
}

/** Renglones con comas y, entre ellos, uno que seguro no es de una planilla: «Ver más». Con encabezado, o con otro separador, es una tabla. «Total: 2» no hace un encabezado de la persona de arriba. */
function conAlgoDeMas(t: Table, texto: string): boolean {
  if (/[\t;"]/.test(texto) || (t.headerDetected && t.columns.some(esEncabezado))) return false;
  const renglones = texto.split("\n"), sin = renglones.filter((r) => r.includes(",") || !noEsNombre(r));
  return sin.length < renglones.length && (!t.headerDetected || !parseTable(sin.join("\n"))?.headerDetected);
}

/** ¿Los nombres están en la primera columna? «Mamani, Juan» sigue siendo un texto con su coma. Con el equipo adelante («Blanco, Ana Paz»), la segunda ya los trae enteros. */
function nombresAdelante(t: Table): boolean {
  if (t.suggested === 0) return true;
  const enteros = t.rows.filter((r) => (r[t.suggested] ?? "").trim().includes(" ") && traeNombreDePila(r[t.suggested] ?? "")).length;
  return t.rows.filter((r) => pareceNombre(r[0] ?? "")).length * 2 >= t.rows.length && enteros * 2 < t.rows.length;
}

/**
 * Una planilla sin encabezado y con un renglón de más, donde los nombres no están en la primera columna («1, Ana Paz» y al final
 * «Total: 2»): leída como texto entrarían los números. Sigue siendo la tabla, con esos renglones aparte.
 */
function conSusColumnas(t: Table): Table | null {
  if (t.headerDetected || t.suggested === 0) return null;
  if (nombresAdelante(t)) return null;
  const aparte = new Map<number, Motivo>();
  const rows = t.rows.map((r, i) => {
    const [solo = "", ...demas] = r.slice(0, t.unida);
    if (demas.some((c) => c.trim()) || !noEsNombre(solo)) return r;
    aparte.set(i, "frase");
    return r.map((_, c) => (c === t.suggested || c === t.unida ? solo : ""));
  });
  return aparte.size ? { ...t, rows, aparte } : null;
}

/** «Bingo solidario» encima de «1. Ana Paz, 70012345»: con los nombres adelante es una lista numerada con lo que la rodea, y no una planilla que empieza en su título. */
function rodeadaDeOtraCosa(t: Table, conNumeros: string, sinNumeros: readonly string[]): boolean {
  if (t.headerDetected || /[\t;"]/.test(conNumeros) || !nombresAdelante(t)) return false;
  // «1. Azul, Ana Paz»: los nombres enteros están detrás, y la ventana deja elegir la columna.
  if (t.rows.filter((r) => r.slice(1, t.unida).some((c) => c.trim().includes(" ") && traeNombreDePila(c))).length * 2 >= t.rows.length) return false;
  return alrededorDeLosNumeros(conNumeros.split(/\r\n?|\n/).map((r) => r.trim()), sinNumeros.map((r) => r.trim())).size > 0;
}

/** Los de las otras columnas, enteros. */
const DATO_DE_COLUMNA = /^(?:id|order|ticket|e-?mail|email address|correo(?: electronico)?|mail|phone|telefono|date|fecha|status|estado|amount|monto|url|codigo|apellidos?|last name|surname)$/;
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
/** Una planilla con lo que tenía encima, a la vista y sin marcar. */
const conEncima = (t: Table, encima: readonly Entrada[]): Table => ({
  ...t, rows: [...t.rows, ...encima.map((e) => t.columns.map((_, c) => (c === t.suggested || c === t.unida ? e.nombre : "")))],
  aparte: new Map<number, Motivo>([...(t.aparte ?? []), ...encima.map((e, i) => [t.rows.length + i, e.motivo ?? "frase"] as const)]),
});
/** Una planilla con encabezado, con su fila de total al pie y lo que tenía encima aparte. Null si no trae nada de eso. */
function conSuTotal(t: Table, encima: readonly Entrada[]): Table | null {
  const pie = t.rows.length - 1, fila = t.rows[pie] ?? [];
  if (!t.headerDetected) return null;
  const cierra = nameKey(fila[t.suggested] || (fila[0] ?? "")), total = pie > 0 && (/^(?:sub)?total(?:es)?:?$/.test(cierra) || TOTAL.test(cierra));
  if (!total) return encima.length ? conEncima(t, encima) : null;
  // El total puede estar en la primera columna, y los nombres en otra: se ve igual.
  const rows = t.rows.map((r, i) => (i === pie && !r[t.suggested]?.trim() ? r.map((c, en) => (en === t.suggested ? (r[0] ?? "") : c)) : r));
  return conEncima({ ...t, rows, aparte: new Map([[pie, "frase"]]) }, encima);
}

/** «1. Paz, Ana»: el número de la lista y su nombre. Con la fecha o el curso adelante («24-12», «5 B») no. */
const NUMERADA = /^\s*\(?(\d{1,3})\s?(?:\.-?|[)\u00ba\u00b0]|-\s)\s*(?=\p{L})/u;
/** Un lugar libre de la lista: «5.». */
const LIBRE = /^\s*\(?(\d{1,3})\s?(?:\.-?|[)\u00ba\u00b0]|-)\s*$/;
/** Una lista numerada con comas, sin sus números: «1. Paz, Ana» se lee como «Paz, Ana». Solo si van de corrido, uno por renglón, o si son tres o más desde el 1 con un título encima. */
export function sinNumerar(texto: string): string {
  if (!texto.includes(",") || /[\t;"]/.test(texto)) return texto;
  const n = texto.split(/\r\n?|\n/).filter((r) => r.trim()).map((r) => Number(NUMERADA.exec(r)?.[1] ?? Number.NaN));
  return n.length > 1 && n.every((x, i) => i === 0 || x === (n[i - 1] ?? 0) + 1) && n[0] !== undefined && !Number.isNaN(n[0]) ? quitarNumeracion(texto).text : sinNumerosPorTramo(texto);
}

/** Una lista numerada adentro de otro texto («1. Ana», «2. Beto», «3. Carla» en un acta), sin sus números: tres o más de corrido desde el 1. El teléfono de cada uno puede ir en el medio. */
function sinNumerosPorTramo(texto: string): string {
  const van = texto.split("\n");
  let tramo: number[] = [];
  const cerrar = (): void => {
    if (tramo.length > 2) for (const i of tramo) van[i] = LIBRE.test(van[i] ?? "") ? "" : (van[i] ?? "").replace(NUMERADA, "").replace(DE_DIBUJO, "");
    tramo = [];
  };
  for (const [i, r] of texto.split("\n").entries()) {
    const n = numeroDe(r);
    if (n !== tramo.length + 1 && !contactoDe(r.trim())) cerrar();
    if (n && n === tramo.length + 1) tramo.push(i);
  }
  cerrar();
  return van.join("\n");
}

/** La viñeta de un renglón: «- Ana», «• Ana». */
const VINETA = /^\s*(?:([\u2022\u00b7\u25aa\u25e6\u2023\u2043\u25cf\u25a0\u25ba\u25b8\u27a4])\s*|([-*\u2013\u2014])\s+)(?=\S)/u;
/** Lo mismo con las viñetas: dos renglones seguidos o más con la misma, aunque la firma y los avisos sean más que los nombres. También con el teléfono de cada uno en el medio. */
function sinVinetasPorTramo(texto: string): string {
  const rs = texto.split("\n"), de = rs.map((r) => ((m) => m?.[1] ?? m?.[2] ?? "")(VINETA.exec(r))), sinContactos = rs.map((_, i) => i).filter((i) => !contactoDe((rs[i] ?? "").trim()));
  for (const [n, i] of sinContactos.entries()) if (de[i] && [sinContactos[n - 1], sinContactos[n + 1]].some((j) => j !== undefined && de[j] === de[i])) rs[i] = (rs[i] ?? "").replace(VINETA, "");
  return rs.join("\n");
}

/** Lo último que se leyó: un mismo pegado se mira desde varios lados, y puede tener miles de nombres. */
let ultima: { crudo: string; leida: Leida } | null = null;

/** Entiende lo que se pegó o se subió. */
export function leerLista(crudo: string): Leida {
  if (ultima?.crudo !== crudo) ultima = { crudo, leida: leer(crudo) };
  return ultima.leida;
}

function leer(pegado: string): Leida {
  const chat = leerChat(pegado);
  if (chat) return { texto: pegado, tabla: tablaDe(chat, "chat") };
  const crudo = sinFichas(pegado), equipos = losEquipos(crudo.split(/\r\n?|\n/).filter((r) => r.trim()));
  if (equipos) return { texto: equipos.flatMap((e) => e.gente).join("\n"), tabla: tablaDeEquipos(equipos) };
  // Lo que se dijo antes de la lista se ve en la ventana, sin marcar.
  const aparte: Entrada[] = [];
  let quedan = crudo.split(/\r\n?|\n/).filter((r) => r.trim());
  for (let hay = loDeArriba(quedan); hay; hay = loDeArriba(quedan)) {
    aparte.push(...hay.aparte);
    quedan = hay.resto;
  }
  const conNumeros = enRenglones(aparte.length ? quedan.join("\n") : crudo), rs = sinNumerar(conNumeros).split(/\r\n?|\n/), desde = filasDeTitulo(rs), texto = rs.slice(desde).join("\n");
  const planilla = parseTable(texto);
  if (planilla && planilla.columns.length > 1 && !rodeadaDeOtraCosa(planilla, conNumeros, rs)) {
    const encima = [...aparte, ...rs.slice(0, desde).map((r) => limpio(partes(r, /[\t;,]/).join(" "))).filter(Boolean).map(frase)];
    const deMas = conAlgoDeMas(planilla, texto), sola = deMas ? conSusColumnas(planilla) : conSuTotal(planilla, encima), tabla = deMas ? sola && conEncima(sola, encima) : sola;
    if (tabla || (!deMas && !aparte.length)) return { texto, tabla };
    if (!deMas && (planilla.rows.length > 1 || planilla.headerDetected) && !vanDesparejos(planilla, texto)) return { texto, tabla: conEncima(planilla, encima) };
  }
  // Con sus números, que dicen dónde empieza y termina la lista: `sinNumerar` los saca si hay una coma en cualquier lado, y el título, la fecha y las reglas entraban como personas.
  const entradas = conFrases(conNumeros.split(/\r\n?|\n/).slice(desde).join("\n"), losDelCorreo(crudo.split(/\r\n?|\n/)), aparte);
  return { texto: aparte.length && !entradas ? crudo : texto, tabla: entradas && tablaDe(entradas, "texto") };
}

/** Una lista suelta como entra al cuadro, con lo que se le sacó. `estan`: lo que ya había. */
export function comoEntra(texto: string, estan = ""): { van: string; header: string | null; limpio: ReturnType<typeof stripInvisiblesByLine>; num: ReturnType<typeof quitarNumeracion> } {
  const { text, header } = dropListHeader(texto), limpio = stripInvisiblesByLine(text), num = quitarNumeracion(limpio.text);
  return { van: sinDibujos(num.text, estan), header, limpio, num };
}

/** ¿Es más que un nombre? Para el lugar donde se escribe uno: lo demás va por el camino de una lista. */
export function sonVarios(texto: string): boolean {
  if (/[\n\t]/.test(texto.trim())) return true;
  const leida = leerLista(texto);
  return leida.tabla !== null || leida.texto !== texto;
}
