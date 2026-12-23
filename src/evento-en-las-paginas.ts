/**
 * Precios y Términos cuando el servicio cuenta el evento entero como uno (`evento-cuenta.ts`).
 *
 * Lo dice el servicio, en `GET /v1/alta/precios` (`evento`), y no una variable del sitio que se pueda desfasar: con un servicio de
 * antes, con la regla apagada o sin respuesta, las páginas quedan como están escritas. Con la regla, las frases que contaban sorteos
 * dicen eventos, y las dos páginas suman lo que es un evento, con los números que manda el servicio.
 *
 * Va en su propio `<script>` de `precios.html` y `terminos.html`, y no adentro de `pagina.ts`: ese lo importa también la página del
 * celular de quien se anota, que está en su tope de peso.
 */
import { leerNumerosDelEvento } from "./evento-cuenta";
import { EVENTO_COMO_UNO_DESDE_S } from "./evento-desde";
import { conPalabrasDeEvento } from "./evento-palabras";
import { type Lang, getLang, onLangChange, setLang, textos } from "./idioma";
import { senalConPlazo } from "./senal-con-plazo";
import { configDelPortero } from "./stellar/patrocinio-config";
import "./version-nueva";

/** La regla, como la manda el servicio. */
export interface ReglaDelEvento {
  horas: number;
  tandas: number;
  tandasSinLlave: number;
  premios: number;
  /** Lo que cuesta un evento, en dólares digitales, si se vende por unidad. */
  usdc: string | null;
}

/** La regla de una respuesta de `/v1/alta/precios`, o null si no vino o no se entiende. */
export function leerRegla(x: unknown): ReglaDelEvento | null {
  const o = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
  const numeros = leerNumerosDelEvento(o.evento);
  if (o.red !== "mainnet" || !numeros) return null;
  const u = (o.unidad && typeof o.unidad === "object" ? o.unidad : null) as Record<string, unknown> | null;
  const usdc = o.pago === true && typeof u?.usdc === "string" && /^\d{1,4}(?:\.\d{1,2})?$/.test(u.usdc) ? u.usdc : null;
  return { ...numeros, usdc };
}

type Cambio = readonly [RegExp, string];

/** Las frases que cuentan sorteos, y cómo se dicen contando eventos. `{p}` es el precio de un evento. */
const FRASES: Readonly<Record<Lang, readonly Cambio[]>> = {
  es: [
    [/Organizá gratis (\d+) veces cada mes(, mientras haya lugar)?\./g, "Organizá $1 eventos gratis cada mes, con todos sus premios$2."],
    [/Organizá tus primeros (\d+) sorteos oficiales gratis\./g, "Organizá tus primeros $1 eventos gratis, con todos sus premios."],
    [/Quien organiza puede hacerlo gratis (\d+) veces cada mes(, mientras haya lugar)?\./g, "Quien organiza tiene $1 eventos gratis cada mes, con todos sus premios$2."],
    [/Quien organiza puede hacerlo gratis hasta (\d+) veces por mes/g, "Quien organiza recibe hasta $1 eventos gratis por mes"],
    [/^Sorteos oficiales que pedís cada mes, mientras haya lugar\./g, "Cada mes, con todos sus premios, mientras haya lugar."],
    [/^Tus primeros sorteos oficiales, y después con un cupón\./g, "Tus primeros eventos, con todos sus premios. Después, con un cupón."],
    [/^Tus primeros sorteos oficiales\. Después, pagás cada uno\./g, "Tus primeros eventos, con todos sus premios. Después, pagás cada uno."],
    [/^(\d+) gratis(?: por mes)?$/g, "$1 eventos gratis"],
    [/mientras te queden sorteos oficiales/g, "mientras te queden eventos"],
    [/Lo que comprás son sorteos oficiales,/g, "Lo que comprás son eventos,"],
    [/Cada sorteo oficial cubre un sorteo de hasta 50 ganadores, y uno de más ganadores usa 2\./g, "Cada uno cubre un evento entero de hasta 50 premios, y uno de más premios usa 2."],
    [/ese tope puede bajar a 20 ganadores/g, "ese tope puede bajar a 20 premios"],
    // La inscripción no promete todos los sorteos de su evento: cuántos entran en cada uno lo dice el título de `LO_QUE_ES_UN_EVENTO`.
    [/incluye los sorteos oficiales de ese evento/g, "trae eventos para sortear. Cuántos sorteos entran en cada uno está en esta página, en Un evento cuenta como uno"],
    [/corresponde a los sorteos que ya usaste\. Los que no usaste se quitan\./g, "corresponde a lo que ya usaste. Lo que no usaste se quita."],
    // Lo que se compra, lo que se devuelve y lo que se junta: la misma palabra que dice arriba que se compran eventos.
    [/te damos los sorteos que alcanza a pagar/g, "te damos los eventos que alcanza a pagar"],
    [/se suma como sorteos, hasta 50 por pago, y lo que no alcanza para un sorteo/g, "se suma como eventos, hasta 50 por pago, y lo que no alcanza para un evento"],
    [/todavía no te dio ningún sorteo/g, "todavía no te dio ningún evento"],
    [/\(cuántos sorteos, el monto,/g, "(cuántos eventos, el monto,"],
    [/ya podemos juntar tus sorteos/g, "ya podemos juntar tus eventos"],
    // Acá el evento es el del cupón: lo que se da dos veces no se vuelve a llamar evento.
    [/Para no darte dos veces los sorteos de un mismo evento si entrás/g, "Para no darte dos veces lo que trae un cupón del mismo evento si entrás"],
    [/Si canjeás un cupón o comprás sorteos en un aparato/g, "Si canjeás un cupón o comprás eventos en un aparato"],
  ],
  en: [
    [/Run your draws for free (\d+) times a month(, while there's room)?\./g, "Run $1 events free every month, with all their prizes$2."],
    [/Run your first (\d+) Live draws for free\./g, "Run your first $1 events for free, with all their prizes."],
    [/Organizers can run them for free (\d+) times a month(, while there's room)?\./g, "Organizers run $1 events free every month, with all their prizes$2."],
    [/Organizers can run them for free up to (\d+) times a month/g, "Organizers get up to $1 free events a month"],
    [/^Live draws you ask for each month, while there's room\./g, "Every month, with all their prizes, while there's room."],
    [/^Your first Live draws, and after that with a coupon\./g, "Your first events, with all their prizes. After that, with a coupon."],
    [/^Your first Live draws\. After that, you pay for each one\./g, "Your first events, with all their prizes. After that, you pay for each one."],
    [/^(\d+) free(?: a month)?$/g, "$1 free events"],
    [/while you have Live draws left/g, "while you have events left"],
    [/What you buy are Live draws,/g, "What you buy are events,"],
    [/Each Live draw covers a draw of up to 50 winners, and one with more winners uses 2\./g, "Each one covers a whole event of up to 50 prizes, and one with more prizes uses 2."],
    [/that cap may drop to 20 winners/g, "that cap may drop to 20 prizes"],
    [/includes the Live draws for that event/g, "comes with events for your draws. How many draws fit in each one is on this page, under An event counts as one"],
    [/corresponds to the Live draws you already used\. The ones you did not use are removed\./g, "corresponds to what you already used. What you did not use is removed."],
    [/we give you the draws it pays for/g, "we give you the events it pays for"],
    [/is added as draws, up to 50 per payment, and whatever doesn't reach a draw/g, "is added as events, up to 50 per payment, and whatever doesn't reach an event"],
    [/that hasn't given you any draw yet/g, "that hasn't given you any event yet"],
    [/\(how many draws, the amount,/g, "(how many events, the amount,"],
    [/we can now bring your draws together/g, "we can now bring your events together"],
    [/To avoid giving you the draws of the same event twice if you come in another way,/g, "To avoid giving you twice what a coupon for the same event brings if you come in another way,"],
    [/If you redeem a coupon or buy draws on a device/g, "If you redeem a coupon or buy events on a device"],
  ],
};

/** La frase de lo que se paga después de lo gratis: con el precio del servicio o, si no lo mandó, sin número. */
const PARA_MAS: Readonly<Record<Lang, { frase: RegExp; conPrecio: string; sinPrecio: string }>> = {
  es: { frase: /Para más, pagás cada sorteo que organizás\./g, conPrecio: "Después, {p} dólares cada evento.", sinPrecio: "Para más, pagás cada evento." },
  en: { frase: /For more, you pay for each draw you run\./g, conPrecio: "After that, {p} dollars per event.", sinPrecio: "For more, you pay for each event." },
};

/** Los rótulos que cambian enteros, por su clave. */
const ROTULOS: Readonly<Record<Lang, Readonly<Record<string, string>>>> = {
  es: { prPaqT: "Eventos", tmCompraT: "Si comprás eventos" },
  en: { prPaqT: "Events", tmCompraT: "If you buy events" },
};

const montoDe = (usdc: string, l: Lang): string => (l === "es" ? usdc.replace(".", ",") : usdc);

/** Un texto de la página, dicho en eventos: primero las frases enteras, y después el nombre donde haya quedado. Uno que no cuenta sorteos queda igual. */
export function enEventos(texto: string, l: Lang, regla: Pick<ReglaDelEvento, "usdc">): string {
  const { frase, conPrecio, sinPrecio } = PARA_MAS[l];
  const mas = regla.usdc === null ? sinPrecio : conPrecio.replace("{p}", montoDe(regla.usdc, l));
  return conPalabrasDeEvento(FRASES[l].reduce((t, [de, a]) => t.replace(de, a), texto).replace(frase, mas), l);
}

/**
 * Lo que es un evento, para las dos páginas. `{dia}` es desde cuándo, y los demás son los números de la regla. Lo de Términos está
 * también escrito en `terminos.html` (`tmUnoT`, `tmUnoA` y `tmUnoC`), con los números de hoy: una prueba compara los dos.
 */
export const LO_QUE_ES_UN_EVENTO: Readonly<Record<Lang, { titulo: string; precios: readonly string[]; terminos: readonly string[] }>> = {
  es: {
    titulo: "Un evento cuenta como uno",
    precios: [
      "Un evento es todo lo que sorteás en las {horas} horas desde tu primer sello.",
      "Entran hasta {tandas} sorteos si sellás con un aparato preparado, y {tandasSinLlave} si sellás de otra forma.",
      "También entran hasta {tandas} en el primer evento en que usás lo que trae la inscripción paga de una campaña, aunque no sea el de esa campaña.",
      "Entran hasta {premios} premios, contando los suplentes. Con más premios, usa 2.",
      "Si uno no entra, la herramienta te lo dice antes de sellar.",
    ],
    terminos: [
      "Desde el {dia}, un evento es todo lo que sorteás en el modo Oficial en las {horas} horas desde tu primer sello, y usa uno solo de los que tenés. Entran hasta {tandas} sorteos si sellás con un aparato preparado o si es el primer evento en que usás lo que trae la inscripción paga de una campaña, aunque no sea el de esa campaña, y {tandasSinLlave} si sellás de otra forma. Entran hasta {premios} premios, contando los suplentes, y con más premios el evento usa 2. El sorteo que no entra abre otro evento, y la herramienta lo dice antes de sellar.",
      "Para cuidar el servicio, cada persona puede sellar hasta 12 sorteos en 24 horas y 60 por mes. Para llevar la cuenta, nuestro servicio guarda qué sellos son del mismo evento, a qué hora empezó y cuántos premios tenía cada uno, sin nombres ni listas. Se borra a los 35 días, y puede seguir en nuestras copias de respaldo.",
    ],
  },
  en: {
    titulo: "An event counts as one",
    precios: [
      "An event is everything you draw within {horas} hours of your first seal.",
      "It fits up to {tandas} draws if you seal with a device you set up, and {tandasSinLlave} if you seal another way.",
      "Up to {tandas} also fit in the first event where you use what a campaign's paid sign-up brings, even if it is not that campaign's event.",
      "It fits up to {premios} prizes, backups included. With more prizes, it uses 2.",
      "If a draw does not fit, the tool tells you before you seal.",
    ],
    terminos: [
      "Since {dia}, an event is everything you draw in Live mode within {horas} hours of your first seal, and it uses just one of the events you have. It fits up to {tandas} draws if you seal with a device you set up or if it is the first event where you use what a campaign's paid sign-up brings, even if it is not that campaign's event, and {tandasSinLlave} if you seal another way. It fits up to {premios} prizes, backups included, and with more prizes the event uses 2. A draw that does not fit starts another event, and the tool says so before you seal.",
      "To look after the service, each person can seal up to 12 draws in 24 hours and 60 per month. To keep count, our service stores which seals belong to the same event, when it started and how many prizes each one had, with no names or lists. It is deleted after 35 days, and it may stay in our backups.",
    ],
  },
};

/** Desde qué día, como se lee: 23 de diciembre de 2026. */
const diaDeLaRegla = (l: Lang): string =>
  new Intl.DateTimeFormat(l === "es" ? "es-BO" : "en-US", { timeZone: "America/La_Paz", day: "numeric", month: "long", year: "numeric" }).format(EVENTO_COMO_UNO_DESDE_S * 1000);

/** Un texto de `LO_QUE_ES_UN_EVENTO` con los números de la regla y su día. */
export const conNumeros = (texto: string, r: Pick<ReglaDelEvento, "horas" | "tandas" | "tandasSinLlave" | "premios">, l: Lang): string =>
  (["horas", "tandasSinLlave", "tandas", "premios"] as const)
    .reduce((t, k) => t.split(`{${k}}`).join(String(r[k])), texto)
    .replace("{dia}", diaDeLaRegla(l));

/** Dónde va en cada página: debajo de las tarjetas de Precios, o después de lo primero que dicen los Términos. */
const lugarDe = (): Element | null => document.querySelector(".precios-tarjetas") ?? document.querySelector('[data-i="tmQ1T"]')?.closest("article") ?? null;

/** Escribe (o vuelve a escribir, al cambiar el idioma) lo que es un evento, en el lugar de cada página. */
function pintarLoQueEs(regla: ReglaDelEvento): void {
  const l = getLang();
  const t = LO_QUE_ES_UN_EVENTO[l];
  const lugar = lugarDe();
  if (!lugar) return;
  const enPrecios = lugar.classList.contains("precios-tarjetas");
  // Con la cara nueva, las tarjetas de Precios van adentro de la entrada: el panel va debajo de ella, como los demás de la página.
  const entrada = enPrecios ? lugar.closest(".s-esc") : null;
  let caja = document.getElementById("un-evento");
  if (!caja) {
    caja = document.createElement(entrada ? "div" : enPrecios ? "section" : "article");
    caja.id = "un-evento";
    caja.className = entrada ? "s-seccion s-paneles" : enPrecios ? "precios-seccion" : "nota";
    (entrada ?? lugar).after(caja);
  }
  const titulo = document.createElement(enPrecios ? "h2" : "h3");
  if (enPrecios && !entrada) titulo.className = "kicker";
  titulo.textContent = t.titulo;
  const parrafos = (enPrecios ? t.precios : t.terminos).map((x) => {
    const p = document.createElement("p");
    if (enPrecios) p.className = "precios-texto";
    p.textContent = conNumeros(x, regla, l);
    return p;
  });
  if (!entrada) return caja.replaceChildren(titulo, ...parrafos);
  const panel = document.createElement("section");
  panel.className = "s-panel precios-seccion";
  panel.append(titulo, ...parrafos);
  caja.replaceChildren(panel);
}

/** La historia de los Términos queda como pasó: cada día se sumaron sorteos, no eventos. */
const SIN_CONVERTIR: ReadonlySet<string> = new Set(["tmMore4"]);

/** Pone la página en eventos: los textos que ya tiene, en los dos idiomas, y lo que es un evento. */
export function decirEnEventos(regla: ReglaDelEvento): void {
  for (const l of ["es", "en"] as const) {
    const dict = textos(l);
    for (const [clave, valor] of Object.entries(dict)) {
      if (typeof valor === "string" && !SIN_CONVERTIR.has(clave)) dict[clave] = ROTULOS[l][clave] ?? enEventos(valor, l, regla);
    }
  }
  onLangChange(() => pintarLoQueEs(regla));
  // Vuelve a pintar todo lo que la página escribe con sus textos, y con él lo de los avisos de idioma.
  setLang(getLang());
}

/** Lo más que se espera la regla: una respuesta más tarde cambiaría el texto que la persona ya está leyendo. */
const PLAZO_MS = 6_000;

/** Le pregunta la regla al servicio de la red principal. null sin dirección, sin respuesta a tiempo o sin la regla. Nunca lanza. */
export async function preguntarLaRegla(o: { fetch?: typeof fetch; url?: string | null } = {}): Promise<ReglaDelEvento | null> {
  const url = o.url !== undefined ? o.url : configDelPortero({ red: "mainnet" }).url;
  if (!url) return null;
  try {
    const r = await (o.fetch ?? fetch)(`${url}/v1/alta/precios`, { credentials: "omit", signal: senalConPlazo(PLAZO_MS) });
    return r.status === 200 ? leerRegla(await r.json()) : null;
  } catch {
    return null;
  }
}

/** Las dos páginas que lo dicen. */
export async function montar(o: Parameters<typeof preguntarLaRegla>[0] = {}): Promise<boolean> {
  const regla = await preguntarLaRegla(o);
  if (regla) decirEnEventos(regla);
  return regla !== null;
}

// Solo con el acceso por el servicio en el armado: sin él, la página no le pregunta nada a nadie.
if (import.meta.env.VITE_ALTA === "1" && typeof document !== "undefined" && lugarDe()) void montar();
