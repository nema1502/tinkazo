import { hayPalabraFea } from "../sala/filtro";

/**
 * Qué nombre vale en `tinkazo.app/<nombre>` (#535).
 *
 * El servicio no sabe qué nombre guarda, así que estas reglas las cumple el sitio, dos veces: al elegirlo, para decirlo ahí mismo, y al
 * abrirlo (`src/n.ts`), que es la que cuida. Un nombre reservado o de una marca que alguien guarde por su cuenta no abre en ningún lado.
 */

export const MINIMO = 3;
export const MAXIMO = 30;

/** Las páginas del sitio y sus carpetas. Una prueba lee los archivos y pide sumar acá la que nazca. */
export const PAGINAS_DE_HOY: readonly string[] = [
  ".well-known", "index", "404", "assets", "banderas", "blog", "blog-en", "confirmar", "como-funciona", "costos", "crear-campana", "en", "entrada", "emblemas", "equipos", "errores",
  "escucha", "evento", "historia", "juegos", "figuras", "kit-clips", "kit-organizador", "lista", "marca", "mundos", "participar", "precios", "prueba", "robots",
  "ruleta-de-nombres", "seguridad", "sitemap", "sonidos", "sorteo-en-clase", "sorteo-para-eventos", "sorteo-para-meetup", "sorteo-verificable",
  "terceros", "terminos", "verificado", "verificar", "videos", "vivo", "cosas", "gente", "iconos", "llama", "lugares", "micro", "premios-grandes", "manifest", "favicon", "icon", "icon-96", "icon-192", "icon-512", "apple-touch-icon", "og-enlace",
  "og-verificar", "og-juegos",
];

/** Las que se van a usar, y las que darían a entender que del otro lado está Tinkazo. En las dos lenguas. */
const PAGINAS_DE_MANANA: readonly string[] = [
  "premio", "premios", "cupon", "cupones", "ayuda", "cuenta", "cuentas", "entrar", "ingresar", "salir", "registro", "api", "admin", "app", "panel", "empresas",
  "empresa", "soporte", "pago", "pagos", "pagar", "cobro", "cobros", "factura", "facturas", "oficial", ..."ganaste ganador ganadora ganadores".split(" "), "prensa",
  "contacto", "bases", "descargas", "descargar", "estado", "equipo", "nosotros", "precio", "planes", "plan", "sorteo", "sorteos", "sortear", "eventos",
  "campana", "campanas", "nombre", "nombres", "enlaces", "noche", "en-vivo", "mis-sorteos", "seguro", "legal", "privacidad", "cookies", "docs", "documentacion",
  "desarrolladores", "tienda", "billetera", "retiro", "retiros", "regalo", "recibir", "reclamar", "codigo", "clave", "contrasena", "llave",
  "prize", "prizes", "coupon", "help", "account", "accounts", "login", "logout", "signin", "signup", "sign-up", "dashboard", "company", "business", "support",
  "payment", "payments", "pay", "billing", "official", "winner", "winners", "you-won", "press", "contact", "rules", "downloads", "download", "status", "team",
  "about", "pricing", "plans", "draw", "draws", "event", "events", "campaign", "campaigns", "names", "links", "live", "security", "privacy", "terms", "developers",
  "shop", "store", "wallet", "withdraw", "gift", "claim", "code", "password", "home", "inicio", "preguntas", "faq", "quienes-somos", "about-us", "blogs", "test", "demo", "www", "mail", "correo", "email", "static",
  "public", "null", "undefined", "how-it-works", "games", "history", "brand", "verify", "comprobar", "comprobante", "verificacion", "list", "teams", "confirm", "join",
];

/** Bancos, telefónicas, entes públicos y marcas grandes: como palabra suelta, en cualquier lugar del nombre. */
const MARCAS_EN_PALABRA = new Set([
  "banco", "bancos", "bank", "bnb", "bcp", "bisa", "fie", "prodem", "bancosol", "bancounion", "mercantil", "asfi", "entel", "tigo", "movistar", "cotel", "comteco",
  "cotas", "ypfb", "ende", "segip", "impuestos", "aduana", "ministerio", "gobierno", "alcaldia", "gobernacion", "policia", "presidencia", "senado", "fiscalia",
  "sereci", "gestora", "visa", "mastercard", "paypal", "binance", "yape", "western-union", "google", "gmail", "whatsapp", "instagram", "facebook", "tiktok", "youtube",
  "microsoft", "netflix", "amazon", "spotify", "samsung", "huawei", "xiaomi", "iphone", "pepsi", "cocacola", "mcdonalds", "toyota", "government", "police",
]);
/** Las que también son una palabra de todos los días: solo si son el nombre entero. */
const MARCAS_ENTERAS = new Set([
  "viva", "claro", "sol", "union", "cre", "apple", "meta", "stellar", "luma", "nike", "adidas", "sony", "disney", "uber", "fifa", "unicef", "onu", "vaticano",
  "cocacola", "burgerking", "pilandina", "pacena", "boa", "embol", "farmacorp", "hipermaxi", "ketal", "tesla",
]);
/** Las que no son parte de ninguna otra palabra, salvo las de `NO_SON_MARCAS`: también pegadas o partidas con un guion, en cualquier lugar. */
const MARCAS_PEGADAS = [
  "banco", "mastercard", "whatsapp", "instagram", "facebook", "paypal", "microsoft", "cocacola", "bancosol", "netflix", "youtube", "movistar", "mcdonald", "westernunion", "ypfb",
  "segip", "impuestos", "aduana", "ministerio", "gobierno", "alcaldia", "gobernacion", "policia", "presidencia", "fiscalia", "binance", "google", "gmail", "tiktok",
  "amazon", "spotify", "samsung", "huawei", "xiaomi", "iphone", "pepsi", "toyota", "government", "mercantil", "comteco",
  // Estas van con lo que las sigue. Lo demás que se les pega lo mira `CON_GANCHO`.
  "senadobolivia", "senadodebolivia", "senadoplurinacional", "serecibolivia", "gestorapublica", "gestorabolivia", "policebolivia",
];
/**
 * Las que salen solas al juntar dos palabras de todos los días (mascotas en adopción, gestor ambiental, poli cerrado, se recibe, ya
 * pedimos): pegadas, no se dan cuando a los dos lados no queda nada, o queda un número o una palabra con la que se hace creer que
 * escribe la institución. `yape` tampoco al final, que ahí no es parte de ninguna otra: miyape, pagayape.
 */
const GANCHO =
  "(?:[0-9]|premios?|bonos?|rentas?|pagos?|pagar|pay|cobros?|cobrar|sorteos?|regalos?|promos?|promocion(?:es)?|ganaste|gana|ganador(?:es)?|cupon(?:es)?|cuentas?|creditos?|" +
  "prestamos?|aportes?|jubilacion|tramites?|recargas?|codigos?|gratis|oficial|soporte|ayuda|app|web|online|prizes?|gifts?|draws?|win|official|help|support|" +
  "bolivia|lapaz|elalto|santacruz|cochabamba|oruro|potosi|tarija|sucre|chuquisaca|beni|pando)";
const CON_GANCHO = new RegExp(`(?:^|${GANCHO})(?:del|de|la|el|mi|tu|su)*(?:gestora|senado|sereci|police|yape)(?:de|en|con|por|y)?(?:$|${GANCHO})|(?:^|[^a]|(?:^|[^u])a|(?:^|[^g])ua)yape$`);
/**
 * Las cortas, que en el medio pueden caer entre dos palabras (gente linda, club NBA): pegadas, al principio o al final. `entelpremios` no
 * se da, y `gentelinda` sí. `bisa`, `fie`, `ende`, `cre`, `cotas` y las que son el principio o el final de muchas palabras quedan solo sueltas.
 */
const MARCAS_EN_LA_ORILLA = ["entel", "tigo", "bnb", "bcp", "cotel", "asfi", "prodem", "visa"];
/** Las palabras de todos los días que traen una de las de arriba adentro, enteras o al juntarse dos: urban coffee, Esteban Cordero, se recibe. */
const NO_SON_MARCAS = new RegExp(
  [
    "contigo|testigo|castigo|latigo|vertigo|postigo|vestigo|investigo|entele|entelar|entelad|entelas(?!orteo)|asfixia|amazona|amazoni|prodemocracia",
    "avisa|revisa|divisa|supervisa|televisa|improvisa|visado|visaje|visagis",
    "urbanco|cubanco|estebanco|clubancon|disenado|ensenado|resenado|serecib(?!olivia)|serecic|serecie|serecit|autogestora|cogestora|digestora|ingestora|policent|policef|policel",
  ].join("|"),
  "g",
);
/** Sin esas palabras. En tarjetavisa y cuentavisa es la marca, no avisa. */
const sinPalabras = (x: string): string => x.replace(NO_SON_MARCAS, (p, desde: number) => (p === "avisa" && /(?:tarjet|cuent)$/.test(x.slice(0, desde)) ? p : " "));
/** Lo que se lee como Tinkazo. */
const COMO_TINKAZO = ["tinkazo", "tincazo", "tinkaso", "tincaso"];

/**
 * Lo que le habla a quien abre como si ya hubiera ganado o le ofrece plata, y los insultos que en la sala, con nombres de personas, no
 * se miran. Desde el principio de una palabra, con guion o sin él, para no llevarse por delante a las que lo traen adentro.
 */
const ENGANO_O_INSULTO = new RegExp(
  "ganaste(?=-|$)|(?:^|-)(?:" +
    [
      "ganaste(?!llar)|has-?ganado|usted-?(?:ha-?)?gan(?:o|ado)(?=-|$)|(?:eres|sos)-?(?:el-?|la-?)?ganador",
      "(?:reclama|cobra|retira|recoge|canjea)-?(?:aqui-?)?(?:tu|su)-?(?:premio|regalo|bono|plata|dinero|pago)",
      "(?:reclama|cobra|retira)-?(?:aqui-?)?(?:(?:el|los)-?)?(?:premio|regalo|bono)|(?:tu|su)-?(?:premio|bono)s?(?=-|$)",
      "(?:premios?|regalos?|bonos?|dinero|plata|saldo|iphones?|celular(?:es)?|criptos?|bitcoin|usdt|xlm)-?gratis",
      "(?:gana|ganar|duplica)-?(?:tu-?)?(?:plata|dinero)(?=-|$)|verifica-?(?:tu|su)-?cuenta|verify-?your-?account",
      "you-?(?:have-?|ve-?)?won(?=-|$)|you-?are-?(?:the-?|a-?)?winner|claim-?(?:your-?|the-?)?(?:prize|gift|reward|money)|your-?(?:prize|reward)s?(?=-|$)",
      "free-?(?:money|cash|gifts?|iphones?|bitcoin|crypto|usdt|robux)(?=-|$)|(?:win-?(?:free-?)?|double-?your-?)(?:money|cash)(?=-|$)",
      "conch[ae]-?(?:de-?)?tu-?(?:madre|mare|vieja|hermana)|muerete(?=-|$)|kill-?your-?self|chupa(?:la|mela)(?=-|$)|puta[sz]o|tetonas?(?=-|$)",
      "cag(?:ada|ado|on|ona)(?:s|es)?(?=-|$)|(?:estupid[oa]s|idiotas|imbeciles|tarad[oa]s|orgias?|sucks?|dumbass)(?=-|$)",
    ].join("|") +
    ")",
);

const sinTildes = (s: string): string => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const sinGuiones = (dir: string): string => dir.replaceAll("-", "");

/** Lo que alguien escribe, como dirección: minúsculas, sin tildes ni eñes, y un guion donde había otra cosa. */
export function comoDireccion(texto: string): string {
  // Partido en palabras y unido: ni guiones dobles, ni al principio, ni al final.
  return sinTildes(texto).split(/[^a-z0-9]+/).filter(Boolean).join("-");
}

/** Las palabras que se sacan primero si no entra. */
const DE_RELLENO = new Set(["de", "del", "la", "las", "los", "el", "y", "e", "of", "the", "and", "for", "para"]);

/** Una dirección en `tope` letras: entera si entra, y si no, sin las palabras de relleno y sin las del final. Una sola palabra queda como es. */
export function acortar(dir: string, tope: number): string {
  if (dir.length <= tope) return dir;
  const palabras = dir.split("-").filter((p) => !DE_RELLENO.has(p));
  while (palabras.length > 1 && palabras.join("-").length > tope) palabras.pop();
  return palabras.join("-");
}

/** La dirección que se propone para un nombre. */
export const proponer = (texto: string): string => acortar(comoDireccion(texto), MAXIMO).slice(0, MAXIMO);

/**
 * La forma con que se busca: sin guiones, y con el cero y la o, y el uno y la ele, como la misma letra. Así `dev-fest` y `devfest` son
 * la misma dirección: quien la escribe de memoria llega igual, y nadie se queda con una que se lee como la de otro.
 */
export const paraBuscar = (dir: string): string => sinGuiones(dir).replaceAll("0", "o").replaceAll("1", "l");

/** Las cifras que se leen como letras, deshechas. El uno se lee de dos maneras. */
const CIFRAS: Record<string, string> = { "0": "o", "3": "e", "4": "a", "5": "s", "7": "t", "8": "b" };
const deshacer = (s: string): string[] => {
  const base = s.replace(/[034578]/g, (c) => CIFRAS[c] as string);
  return base.includes("1") ? [base.replaceAll("1", "i"), base.replaceAll("1", "l")] : [base];
};

const RESERVADAS = new Set([...PAGINAS_DE_HOY, ...PAGINAS_DE_MANANA].map(paraBuscar));

export const esReservada = (dir: string): boolean =>
  RESERVADAS.has(paraBuscar(dir)) || deshacer(sinGuiones(dir)).some((d) => RESERVADAS.has(d) || COMO_TINKAZO.some((x) => d.includes(x)));

/** Si es de una marca o de una institución. A cuál se le dio a mano lo sabe el servicio, y nunca este archivo, que es público (`red.ts`). */
export function esDeMarca(dir: string): boolean {
  // Tal cual, con las cifras como letras, y así pero sin las de las puntas: `yape10` se lee yape, y no yapeio.
  const pegadas = [...dir.split("-"), sinGuiones(dir)].flatMap((x) => [x, ...deshacer(x), ...deshacer(x.replace(/^[0-9]+/, "").replace(/[0-9]+$/, ""))]);
  if (pegadas.some((x) => CON_GANCHO.test(x))) return true;
  return deshacer(dir).some((d) => {
    const junto = sinGuiones(d);
    if (d.split("-").some((p) => MARCAS_EN_PALABRA.has(p)) || MARCAS_EN_PALABRA.has(junto) || MARCAS_ENTERAS.has(junto)) return true;
    return [...d.split("-"), junto].some((x) => {
      const y = sinPalabras(x);
      return MARCAS_PEGADAS.some((m) => y.includes(m)) || MARCAS_EN_LA_ORILLA.some((m) => y.startsWith(m) || y.endsWith(m));
    });
  });
}

/**
 * Nombres conocidos que traen adentro algo que el filtro de la sala no deja pasar (encuentro-cono-sur, nigeria-day). Se sacan antes de mirar, y
 * al elegir solo como palabras enteras: la palabra suelta sigue afuera, y lo que quede alrededor se mira igual. Al abrir también pegados,
 * porque nigeriaday es la misma dirección que nigeria-day y quien la eligió ya pasó por la regla de las enteras.
 */
const CONOCIDOS = "(?:cono-?sur|cono-?norte|nigeria|shiitake|cum-?laude|chupa-?chups|paja-?brava|pussycat)";
const ENTEROS = new RegExp(`(^|-)${CONOCIDOS}(?=-|$)`, "g");
const PEGADOS = new RegExp(`()${CONOCIDOS}`, "g");

/** Una grosería, o algo que suena a premio falso o a insulto. También con cifras por letras y con un número en las puntas. */
const noSeDice = (dir: string, conocidos = ENTEROS): boolean =>
  hayPalabraFea(dir.replace(conocidos, "$1").replaceAll("-", " ")) || [dir, dir.replace(/^[0-9]+-?|-?[0-9]+$/g, "")].some((x) => deshacer(x).some((d) => ENGANO_O_INSULTO.test(d)));

/** Por qué no vale, o null si vale. `no` es la misma respuesta para una ocupada, una reservada y una grosería. */
export type Motivo = "corta" | "letra" | "marca" | "no";
export function motivoDe(dir: string): Motivo | null {
  if (sinGuiones(dir).length < MINIMO) return "corta";
  // Las que empiezan con un número quedan para más adelante, salvo que se lean como un nombre: 3m-bolivia.
  if (!/[a-z]/.test(dir) || (/^[0-9]/.test(dir) && !dir.includes("-"))) return "letra";
  if (esReservada(dir) || noSeDice(dir)) return "no";
  return esDeMarca(dir) ? "marca" : null;
}

/** Lo que alguien escribió o pegó para corregir una dirección: la dirección entera también vale, con su barra final y su idioma. */
export function deLoPegado(texto: string, host: string = location.host): string {
  const partes = (texto.trim().split(/[?#]/)[0] ?? "").split("/").filter(Boolean);
  const ultima = partes.pop() ?? "";
  return ultima === host ? "" : proponer(ultima);
}

/**
 * Si una dirección que alguien abrió puede ser un nombre. No mira cómo está escrita: con o sin guiones es la misma. Una de marca se busca
 * igual, y abre solo si el servicio dice que se dio a mano (`abrirNombre`).
 */
export const seLee = (dir: string): boolean => sinGuiones(dir).length >= MINIMO && dir.length <= MAXIMO && !esReservada(dir) && !noSeDice(dir, PEGADOS);

const PAISES: Record<string, string> = {
  La_Paz: "bolivia", Asuncion: "paraguay", Santiago: "chile", Lima: "peru", Bogota: "colombia", Montevideo: "uruguay", Caracas: "venezuela", Guayaquil: "ecuador",
  Mexico_City: "mexico", Madrid: "espana", Costa_Rica: "costa-rica", Panama: "panama", Guatemala: "guatemala", Sao_Paulo: "brasil",
};

/**
 * Otras dos para cuando está ocupada: con el país, por la zona horaria, y con el año. Una palabra cortada a la mitad no se puede dictar: si
 * el nombre es largo y no entra con lo que se le suma, van las que entran, enteras.
 */
export function otras(dir: string, zona: string = Intl.DateTimeFormat().resolvedOptions().timeZone ?? "", ano = new Date().getFullYear()): string[] {
  const pais = PAISES[zona.split("/").pop() ?? ""] ?? (zona.startsWith("America/Argentina") || zona.endsWith("Buenos_Aires") ? "argentina" : "");
  const finales = [...(pais && !dir.endsWith(pais) ? [pais] : []), String(ano), "en-vivo"];
  const candidatas = [...finales.map((f) => `${dir}-${f}`), ...finales.map((f) => `${acortar(dir, MAXIMO - f.length - 1)}-${f}`)];
  return [...new Set(candidatas)].filter((c) => c !== dir && c.length <= MAXIMO && motivoDe(c) === null).slice(0, 2);
}
