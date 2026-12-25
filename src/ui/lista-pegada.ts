import { comasPorJuntar, dicenOtraCosa, pareceNombre } from "../comas";
import { stripInvisibles } from "../invisibles";
import { type Motivo, type Table, cleanName, dropListHeader, empiezaNumerada, esEncabezado, nameKey, parseTable, quitarNumeracion } from "./csv";
import { conVariasComas } from "./cuidado-lista";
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
const esDespedida = (s: string): boolean => palabrasDe(s).length < 7 && DESPEDIDA.test(claveDe(s));
/** Los botones que van debajo de cada comentario. Repetidos, o con hace cuánto se comentó, dicen que se copió de una red. */
const DE_COMENTARIO = rotulos("responder|responda|reply|comentar|comment|curtir|me gusta|me encanta");
/** Lo que un correo trae encima además de a quién se mandó. */
const SOBRE = /^\s*(?:de|from|enviado(?: el)?|sent|asunto|subject|fecha|date)\s*:/i;
/** Lo que también puede ser un apodo («Share», «Home»): no es una persona solo si lo que se pegó es de una página. */
const ROTULOS = rotulos(
  "compartir|inicio|contacto|contactanos|nosotros|quienes somos|me encanta|responder|comentar|comentarios|seguir|siguiendo|seguidores|seguidos|editado|autor|fijado|destacado|registrarse|registrate|" +
    "suscribirse|suscribite|siguiente|anterior|menu|buscar|aceptar|cancelar|enviar|volver|publicidad|anuncio|yo|yo quiero|quiero|participo|presente|listo|hola|gracias|saludos|anotame|sumame|suerte|vos|usted|" +
    "disponible|ocupado|en linea|share|home|contact|contact us|about|about us|like|likes|reply|comment|comments|follow|following|followers|edited|author|pinned|login|subscribe|next|previous|search|cancel|submit|" +
    "me|i want|thanks|you|available|busy|online|compartilhar|contato|sobre nos|curtir|responda|seguindo|entrar|sair|proximo|pesquisar|eu|eu quero|obrigado|obrigada|voce",
);
/** «2 h», «hace 3 días», «1 sem»: hace cuánto se comentó. Con mayúscula no: «5 D» puede ser un curso. */
const HACE = /^(?:[Hh]ace |[Hh]á )?\d{1,3} ?(?:h|min|d|sem|s|w|hrs?|horas?|d[ií]as?|semanas?|minutos?|hours?|days?|weeks?|minutes?)(?: ago)?\.?$/;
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
const partesDelSello = (crudo: string): string[] => limpio(crudo).toLowerCase().split(/[\s,]+/).filter(Boolean);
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
    if (antes.length > 1 && !parrafo && !deFrase(antes) && !ROTULOS.has(claveDe(antes))) s = antes;
  }
  if (!/[\p{L}\p{N}]/u.test(s)) return false;
  const n = palabrasDe(s).length, k = claveDe(s);
  if (n === 1 && (s.includes("://") || /^www\./i.test(s) || esDireccion(s))) return true;
  if (s.startsWith("©") || BOTONES.has(k) || DERECHOS.test(k) || esDeAlLado(s, k) || (s.endsWith(":") && presenta(s))) return true;
  // El chino y el japonés no separan las palabras: ahí lo que delata a una frase es su punto.
  if (esLargo(s) || (n > 7 && deFrase(s) > 2) || (/[。！？]/.test(s) && s.length > 8)) return true;
  return enPagina && (s.endsWith(":") || HACE.test(s) || ROTULOS.has(k) || dicenOtraCosa(s, true) || esFecha(s) || esFrase(s) || (/[?¿]/.test(s) && deFrase(s) > 0) ||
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

/** Las partes de un renglón. Lo que va entre paréntesis no se parte: «Ana (5to, paralelo B)». */
function partes(s: string, sep: RegExp): string[] {
  const salida: string[] = [];
  let desde = 0, dentro = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i] as string;
    if (c === "(") dentro = s.includes(")", i) ? 1 : 0;
    else if (c === ")") dentro = 0;
    else if (!dentro && sep.test(c)) {
      salida.push(s.slice(desde, i));
      desde = i + 1;
    }
  }
  return [...salida, s.slice(desde)].map((p) => p.trim()).filter(Boolean);
}

/** «Dani Flores y Eva Vega», al final de una lista con comas, son dos. «José Ortega y Gasset» es uno. */
function ultimosDos(p: string): string[] {
  const m = / (?:y|e|and|&) /.exec(p);
  if (!m) return /^(?:y|and) /.test(p) ? [p.slice(p.indexOf(" ") + 1).trim()] : [p];
  const a = p.slice(0, m.index).trim(), b = p.slice(m.index + m[0].length).trim();
  const uno = !b.includes(" ") && a.includes(" ");
  return !uno && pareceNombre(a) && pareceNombre(b) ? [a, b] : [p];
}

/** Lo que presenta una lista: «Participantes», «les paso la lista», «Los anotados son». */
const presenta = (s: string): boolean => esEncabezado(s) || /\b(?:listas?\b|list\b|sorteo|sorteio|draw\b|participa|anotad|inscri|asisten|invitad|attend|guests)/.test(nameKey(s));
/** Un renglón que es solo el título de una lista. */
const esTitulo = (s: string): boolean => esEncabezado(s) || (presenta(s) && (s.trim().endsWith(":") || /^(?:la |los |las |el |the )?(?:lista|list|sorteo|sorteio|draw|participa|anotad|inscri|asisten|invitad|attend|guests)/.test(nameKey(s))));

/** Un saludo encima de la lista: «Buenas, les paso la lista». */
const esSaludo = (s: string): boolean => palabrasDe(s).length > 2 && /^(?:hola|buenas|buenos dias|buen dia|estimad[oa]s|querid[oa]s|hello|good morning|bom dia|boa tarde|boa noite|(?:hi|hey|ola|oi)(?:,| all| every| team| guys| gente| pessoal))\b/.test(nameKey(s));
/** Un saludo de cualquier largo, también «Hola, equipo» o «Buenas, chicos, les paso la lista». */
const saluda = (s: string): boolean => esSaludo(s) || /^(?:hola|buenas|hello|hi|hey|ola|oi)(?:,|$)/.test(claveDe(s));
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
const DE_TITULO = /^(?:la |los |las |el |the )?(?:lista|list|sorteo|sorteio|draw|participantes|participants|anotad[oa]s|inscrip?t[oa]s|asistentes|invitad[oa]s|alumn[oa]s|estudiantes|students|guests|attendees)\b/;
/** ¿El primer renglón es el título de los demás? Solo si los demás son nombres: «Invitado 1» con «Invitado 2» juegan los dos. */
function llevaTitulo(rs: readonly string[]): boolean {
  const [primero = "", ...demas] = rs, esDeTitulo = (r: string): boolean => DE_TITULO.test(nameKey(r)) || esSaludo(r);
  const nombres = demas.filter((r) => !esDeAlLado(r) && !esDespedida(r));
  return nombres.length > 1 && (saluda(primero) || esDeTitulo(primero)) && !nombres.some(esDeTitulo) && nombres.filter((r) => pareceNombre(r)).length * 5 >= nombres.length * 4;
}

/** «Ana Paz <ana@example.org>», como lo copia un correo, sin la dirección: el nombre se publica y ella no. */
function sinCorreo(renglon: string): string {
  if (!renglon.includes("<")) return renglon;
  const [antes = "", ...resto] = renglon.split("<");
  const s = resto.reduce((va, p) => {
    const fin = p.indexOf(">");
    return fin > 0 && esCorreo(p.slice(0, fin)) ? va.trimEnd() + p.slice(fin + 1) : `${va}<${p}`;
  }, antes);
  return s.trim() ? s : renglon;
}

/** «Participantes: Ana, Beto» sin el rótulo. Con dos comas o más detrás, cualquier rótulo es el de la lista. */
function sinTitulo(s: string): string {
  const at = s.indexOf(":"), rotulo = s.slice(0, at), resto = s.slice(at + 1);
  return at > 0 && at < 60 && (!separadorDe(rotulo) || esSaludo(rotulo)) && !resto.includes(":") && (presenta(rotulo) || resto.split(COMAS).length > 2) ? resto.trim() : s;
}

/** Lo que nombra a la gente de una lista, y las palabras que la acompañan. */
const DE_CABEZA = juntoDe("lista listado list participantes participan participants anotados anotadas inscritos inscritas inscriptos inscriptas asistentes asisten invitados invitadas attendees guests alumnos alumnas estudiantes students nombres names sorteo sorteio anote");
const DE_RELLENO = juntoDe("la las el los the de del of draw para for a y and son es are is estos estas hoy today final completa oficial hasta ahora aca aqui va van les paso que");
/**
 * «Participantes Ana, Beto», «Los anotados son Ana, Beto»: el rótulo sin sus dos puntos no es parte del primer nombre. Con la misma
 * palabra en otro lado («Lista Azul, Lista Roja») sí es su nombre.
 */
function sinPreambulo(s: string, sep: RegExp | string): string {
  const primera = s.split(sep)[0] ?? "", palabras = palabrasDe(primera);
  let i = 0, cabeza = "";
  for (; i < palabras.length; i++) {
    const p = palabras[i] ?? "", k = nameKey(p);
    if (DE_CABEZA.has(k)) cabeza = k;
    // Con mayúscula y después del rótulo ya es el nombre: «Participantes De la Cruz».
    else if (!/^[-–—]+$/.test(p) && !(DE_RELLENO.has(k) && (!cabeza || p === k))) break;
  }
  if (!cabeza || nameKey(s.slice(primera.length)).split(/[^\p{L}]+/u).includes(cabeza)) return s;
  if (i < palabras.length) return palabras.slice(i).join(" ") + s.slice(primera.length);
  // El rótulo entero, con una coma o un guion en lugar de sus dos puntos.
  return s.slice(primera.length).replace(sep, "").trim();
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

/** Con un guion o una barra: solo si de verdad separan nombres. «Ana-María», «24/12» y «Ana Paz - Ventas» quedan como están. `dicho`: ya se sabe que son varias personas. */
function porGuionOBarra(entero: string, dicho: boolean): string[] | null {
  if (entero.includes("://")) return null;
  const van = (ps: string[]): boolean => ps.length > 2 && ps.every((p) => pareceNombre(p) && !esFrase(p)) && (dicho || conNombresDePila(ps));
  for (const sep of [/ [-–—] /, "/", "-"]) {
    const ps = sinPreambulo(entero, sep).split(sep).map((p) => p.trim()).filter(Boolean);
    if (van(ps) && (sep !== "-" || ps.length > 3 || ps.every((p) => p.includes(" ")))) return ps;
  }
  return null;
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

/** Alguien de un renglón, y si trae detrás de su coma un dato suyo. */
interface Parte {
  dice: string;
  conDato: boolean;
}

/**
 * Las personas de un renglón. El correo o el número que sigue a un nombre es de esa persona, y va detrás de su coma: la lista toma solo
 * el nombre. Un correo solo es alguien si ya venía otro, si el nombre de adelante trae su dirección o si no es de quien está adelante.
 */
function repartir(s: string, sep: RegExp): Parte[] {
  let ps = partes(s, sep);
  // «Ana, Beto; Carla» mezcla los dos separadores. «Mamani, Juan; Quispe, Ana» no: ahí cada parte es una persona.
  if (sep !== COMAS && ps.some((p) => COMAS.test(p)) && !ps.every((p) => partes(p, COMAS).length === 2)) ps = ps.flatMap((p) => partes(p, COMAS));
  if (sonNumeros(ps)) return ps.map((dice) => ({ dice, conDato: false }));
  if (ps.length > 1) ps = [...ps.slice(0, -1), ...ultimosDos((ps[ps.length - 1] ?? "").replace(/(\p{L}{4})\.$/u, "$1"))];
  // Con un correo detrás de cada nombre, cada uno es del que tiene adelante aunque no se parezcan.
  const deADos = ps.length % 2 === 0 && ps.every((p, i) => esDireccionDe(p) === (i % 2 === 1));
  const van: Parte[] = [];
  let conDireccion = false;
  for (const crudo of ps) {
    const dice = sinCorreo(crudo).trim(), ultimo = van[van.length - 1], suelto = esDireccionDe(dice);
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
  const entero = crudo.trim();
  // Una fila de una planilla con comillas es de una tabla.
  if (entero.startsWith('"')) return null;
  const rotulado = sinTitulo(entero), conRotulo = dicho || rotulado !== entero;
  const sep = separadorDe(rotulado);
  if (!sep) {
    const s = sinCorreo(rotulado);
    return porGuionOBarra(s, conRotulo) ?? (rotulado !== entero && s ? [s] : null);
  }
  const s = sinPreambulo(rotulado, sep), ps = partes(s, sep).map(sinCorreo), otraCosa = ps.filter((p) => dicenOtraCosa(p)).length;
  if (ps.length > 1 && ps.every(esDireccionDe)) return ps;
  // Una fila de encabezados, «Ana Paz, Contadora, La Paz» y una frase con comas no son una lista de nombres. «Mesa 1, Mesa 2, Mesa 3» sí.
  if (partes(rotulado, sep).filter(esEncabezado).length > 1 || (otraCosa > 0 && otraCosa < ps.length) || ps.some(esFrase)) return null;
  // Una fila copiada de una planilla puede ser una sola persona: se pregunta.
  if (!conRotulo && sep === SEPARAN[0] && !ps.every((p) => p.includes(" ") && empiezaConNombreDePila(p))) return null;
  const repartidas = repartir(s, sep), van = repartidas.map((p) => p.dice);
  if (van.length > 1 && (van.every((p) => COMAS.test(p)) || partes(rotulado, sep).every((p) => p.includes("<")))) return van;
  if (van.length < 3 || repartidas.some((p) => p.conDato)) return null;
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
  if (t.suelta || t.headerDetected || t.unida !== undefined || t.columns.length < (t.rows.length > 1 ? 3 : 2)) return false;
  return sonTodasPersonas(t.rows.flat().map(limpio).filter(Boolean));
}

/** La misma tabla, con cada celda como una persona. Guarda la de antes, para poder volver. */
export const cadaCelda = (t: Table): Table => ({
  ...tablaDe(t.rows.flatMap((r) => r.slice(0, t.unida)).map(limpio).filter(Boolean).map((celda) => (noEsNombre(celda) ? { nombre: cleanName(celda), motivo: "frase" } : { nombre: cleanName(celda) })), "texto"),
  skipped: t.skipped,
  columnas: t,
});

/** Lo que se pegó, con un nombre por renglón si todo era un único renglón largo, con su título encima o sin él. Lo demás vuelve igual. `dicho`: quien organiza ya dijo que son varias personas. */
export function enRenglones(texto: string, dicho = false): string {
  const renglones = texto.split(/\r\n?|\n/), llenos = renglones.filter((r) => r.trim());
  const [primero = "", segundo = ""] = llenos;
  const conTitulo = llenos.length === 2 && encabeza(primero), unico = llenos.length === 1 && !PARA.test(primero) ? primero : conTitulo ? segundo : "";
  // Debajo de «Nombre» hay una columna, y su fila puede ser «Mamani, Quispe, Juan». Debajo de «Participantes», personas.
  const van = unico ? delRenglon(unico, dicho || (conTitulo && (!esEncabezado(primero) || DE_TITULO.test(nameKey(primero))))) : null;
  if (van) return van.join("\n");
  // Un saludo con comas encima de otros renglones con comas parecía una fila más.
  if (llenos.length > 2 && saluda(primero) && llenos.every((r) => separadorDe(r))) return enRenglones(llenos.slice(1).join("\n"));
  const sin = deUnCorreo(renglones) ?? renglones.map(sinCorreo);
  return sin.length !== renglones.length || sin.some((r, i) => r !== renglones[i]) ? sin.join("\n") : texto;
}

/** Los renglones con comas del cuadro, cada persona en el suyo: lo eligió quien organiza, y lo puede deshacer. `saltar`: por los que ya dijo que no. */
export function separarPersonas(texto: string, saltar: (renglon: string) => boolean = () => false): string {
  const todo = enRenglones(texto, true);
  if (!texto.trim().includes("\n") && todo.includes("\n")) return todo;
  return texto.split("\n").flatMap((r) => (!saltar(r) && (conVariasComas(r).length || comasPorJuntar(r).renglones.length) ? personasDe(sinPreambulo(sinTitulo(r.trim()), COMAS), COMAS) : [r])).join("\n");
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
  if (t.headerDetected || /[\t;"]/.test(texto)) return false;
  const llenos = texto.split(/\r\n?|\n/).filter((r) => r.trim()), filas = quitarNumeracion(llenos.join("\n")).text.split("\n").map((r) => partes(r, COMAS).filter((p) => !SUFIJO.test(p)));
  // Con la misma cantidad de comas en todos, lo que falta es una celda vacía.
  if (new Set(llenos.map((r) => r.split(",").length)).size < 2) return false;
  const mas = filas.reduce((n, f) => Math.max(n, f.length), 0);
  return mas > 2 && filas.some((f) => f.length < mas) && sonTodasPersonas(filas.flat().map(limpio));
}

/** «Ana; Beto; Carla», escrito a mano y sin ninguna coma: todo el cuadro es un renglón con varias personas. */
export const unRenglonDeVarias = (texto: string): boolean => !texto.trim().includes("\n") && !texto.includes(",") && enRenglones(texto, true).includes("\n");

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
  const dice = limpio(crudo);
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
const HACEN_ALGO = /\b(?:recib\p{L}*|gan\p{L}*|pued\p{L}*|deb\p{L}*|tien\p{L}*|llev\p{L}*|tra(?:er|en|igan)|elig\p{L}*|get|win|must|can|will|should|need|receive)\b/u;
/** De qué dice un título que es su lista. Con las dos cosas manda la primera: «Premios para los participantes», «Anotados para los premios». */
function deQueEs(titulo: string): "gente" | "cosas" | "quizas" | null {
  const k = nameKey(titulo), cosas = k.search(DE_COSAS), gente = k.search(DE_GENTE), estos = k.search(LOS_DE_LA_LISTA);
  if (cosas >= 0 && (gente < 0 || cosas < gente)) return "cosas";
  if (gente >= 0) return cosas < 0 && estos >= 0 && !ANTES_DE_OTRA_COSA.test(k.slice(0, estos)) && !HACEN_ALGO.test(k.slice(estos)) ? "gente" : "quizas";
  return presenta(titulo) ? "quizas" : null;
}
const esElMismo = (a: string, b: string): boolean => a === b || a.startsWith(`${b} `) || b.startsWith(`${a} `);

/** ¿Es una lista de personas? Está quien escribió, o lo dice su título. Si puede ser y no se sabe, sus renglones se tienen que leer como nombres. */
function esDePersonas(l: ListaDeUnMensaje, autores: readonly string[], listas: readonly ListaDeUnMensaje[]): boolean {
  const claves = l.van.map((n) => nameKey(n));
  if (claves.some((k) => autores.some((a) => esElMismo(a, k)))) return true;
  const es = l.titulos.map(deQueEs).filter((x) => x !== null).pop();
  if (es === "gente" || es === "cosas") return es === "gente";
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
  const nombra = (dice: string): boolean => (conMayusculas(dice) && puedeSerAlguien(dice)) || delRenglon(dice, true) !== null;
  const nombran = escribieron.filter((m) => nombra(m.dice[0] ?? "")).length;
  return !antes && escribieron.length > 1 && escribieron.filter(firmaAlguien).length * 2 >= escribieron.length && nombran * 2 < escribieron.length;
}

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

/** Las personas de un chat, o null si no es un chat. */
function leerChat(texto: string): Entrada[] | null {
  if (!/\d{1,2}[:h]\d{2}/.test(texto)) return null;
  const renglones = texto.split(/\r\n?|\n/).map((r) => ({ r, sello: trasElSello(r) }));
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
  const poner = (nombre: string, motivo?: Motivo, vez = 0): void => {
    const k = vez ? `${nameKey(nombre)}\n${vez}` : nameKey(nombre);
    if (nombre && !van.has(k)) van.set(k, motivo ? { nombre, motivo } : { nombre });
  };
  /** Dos iguales en la misma lista pueden ser dos personas: entran los dos renglones, y la ventana lo pregunta. */
  const ponerLista = (nombres: readonly string[]): void => {
    const veces = new Map<string, number>();
    for (const n of nombres) {
      const k = nameKey(n), vez = veces.get(k) ?? 0;
      veces.set(k, vez + 1);
      poner(n, undefined, vez);
    }
  };
  const leidos = mensajes.map((m) => ({ m, lista: m.autor === null ? null : listaDelMensaje(m.dice) }));
  const todas = leidos.map((x) => x.lista).filter((l) => l !== null);
  const autores = [...new Set(escribieron.map((m) => nameKey(m.autor)))], listas = todas.filter((l) => esDePersonas(l, autores, todas));
  if (listas.length) {
    const { van: buenas, anteriores } = juntarListas(listas.map((l) => l.van));
    for (const nombres of buenas) ponerLista(nombres);
    for (const n of anteriores) poner(n, "anterior");
    for (const n of listas.flatMap((l) => l.aparte)) poner(n, "mensaje");
  }
  // Una lista con un renglón como «[24/12/2026 10:00] Nota: traer carnet»: las personas son las de los renglones, y no Nota.
  const debajo = mensajes.flatMap((m) => m.dice.slice(1)).map(limpio), sueltos = [...antes, ...debajo].filter(puedeSerAlguien).length;
  const sonRotulos = !listas.length && autores.length < 3 && sueltos > 1 && !escribieron.some(firmaAlguien);
  // Lo de arriba del primer mensaje: el principio de otro mensaje cortado, o nombres que ya estaban. Una frase en el medio no los desmarca.
  const nombresDeAntes = antes.filter(puedeSerAlguien).length;
  const estaban = !listas.length && nombresDeAntes > 1 && nombresDeAntes * 2 > antes.length;
  if (sonRotulos) ponerLista([...antes, ...debajo].filter(quizasAlguien));
  else if (estaban) ponerLista(antes.filter(puedeSerAlguien));
  for (const r of antes) poner(r, "frase");
  for (const { autor } of escribieron) poner(autor, esTelefono(autor) ? "telefono" : listas.length || sonRotulos ? "autor" : undefined);
  // La de los premios queda a la vista, sin marcar.
  for (const l of todas) if (!listas.includes(l)) for (const n of [...l.van, ...l.aparte]) poner(n, "otraLista");
  // Lo que pueda ser alguien adentro de un mensaje no se pierde callado.
  for (const { m, lista } of leidos) {
    if (lista) continue;
    const primero = m.dice[0] ?? "", nombres = quitarNumeracion(m.dice.slice(1).map(limpio).join("\n")).text.split("\n").filter(quizasAlguien);
    if (m.autor === null ? quizasAlguien(primero) : primero.includes(" ") && conMayusculas(primero) && puedeSerAlguien(primero)) nombres.unshift(primero);
    for (const n of nombres) poner(n, "mensaje");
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

/** Los invitados copiados de una página: debajo de cada nombre, su correo. Un correo suelto en la lista es una persona. */
function conSuCorreo(renglones: readonly string[]): boolean {
  const rs = renglones.filter((r) => !noEsNombre(r, true));
  return rs.length > 3 && rs.length % 2 === 0 && rs.every((r, i) => esCorreo(r) === (i % 2 === 1));
}

/** Un texto con algo que seguro no es una persona: los nombres, marcados, y lo demás, aparte. Null si es una lista, o si no quedaría nadie. */
function conFrases(texto: string): Entrada[] | null {
  const { text, header } = dropListHeader(texto);
  const renglones = quitarNumeracion(stripInvisibles(text)).text.split("\n").map((r) => r.trim()).filter(Boolean);
  const correos = conSuCorreo(renglones), seguras = renglones.filter((r) => noEsNombre(r)), titulo = llevaTitulo(renglones);
  // «etc» lo escribe cualquiera al final de su lista: solo eso no hace dudar de un apodo como «Share».
  const enPagina = correos || seguras.some((r) => !esDeAlLado(limpio(r))) || deUnaRed(renglones);
  const cierra = (r: string, i: number): boolean => i > 0 && i >= renglones.length - 2 && esDespedida(r);
  if (!enPagina && !seguras.length && !titulo && !renglones.some(cierra)) return null;
  const vistas = new Set<string>();
  const entradas = renglones.flatMap((r, i): Entrada[] => {
    const motivo: Motivo | undefined = (titulo && !i) || cierra(r, i) || noEsNombre(r, enPagina) ? "frase" : correos && esCorreo(r) ? "correo" : undefined;
    if (!motivo) return [{ nombre: sinSuDato(r) }];
    // El mismo botón debajo de cada comentario se dice una vez.
    if (vistas.has(nameKey(r))) return [];
    vistas.add(nameKey(r));
    return [{ nombre: r, motivo }];
  });
  if (entradas.every((e) => e.motivo)) return null;
  return header ? [{ nombre: stripInvisibles(header), motivo: "frase" }, ...entradas] : entradas;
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
  if (t.headerDetected || t.suggested === 0 || t.unida !== undefined || t.rows.filter((r) => pareceNombre(r[0] ?? "")).length * 2 >= t.rows.length) return null;
  const aparte = new Map<number, Motivo>();
  const rows = t.rows.map((r, i) => {
    const [solo = "", ...demas] = r;
    if (demas.some((c) => c.trim()) || !noEsNombre(solo)) return r;
    aparte.set(i, "frase");
    return r.map((_, c) => (c === t.suggested ? solo : ""));
  });
  return aparte.size ? { ...t, rows, aparte } : null;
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
  const texto = enRenglones(crudo);
  const planilla = parseTable(texto);
  if (planilla && planilla.columns.length > 1) {
    const deMas = conAlgoDeMas(planilla, texto), tabla = deMas ? conSusColumnas(planilla) : null;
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
