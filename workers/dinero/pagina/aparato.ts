/**
 * Qué aparato y qué navegador es, para el resultado que se manda. Sale de lo que el navegador dice de sí mismo, sin red. Lo
 * que no se sabe, no se escribe: un iPhone no dice su modelo, y su versión del sistema dejó de ser la verdadera.
 */

/** Cómo se lo nombra en la página: "este celular", "esta compu" o "este aparato". */
export type Tipo = "celular" | "compu" | "aparato";

export interface Aparato {
  tipo: Tipo;
  sistema: "android" | "ios" | "otro";
  /** "Android 14, SM-A546E", "iPhone", "Windows". Vacío si no se sabe. */
  nombre: string;
  /** "Chrome 143", "Safari 26.1". Vacío si no se sabe. */
  navegador: string;
  /** El navegador que viene adentro de otra aplicación, como el de una red social. */
  adentroDeOtraApp: boolean;
  /** Chrome en Android y Safari en iPhone: lo que mejor anda en cada uno. Si ahí no se puede, en ese celular no se puede. */
  navegadorDeReferencia: boolean;
}

/** Lo que Chrome cuenta aparte del texto de siempre: el modelo, la versión de Android y las marcas del navegador. */
export interface MasDatos {
  brands?: readonly { brand: string; version: string }[];
  model?: string;
  platformVersion?: string;
}

/** En orden: casi todos dicen también "Chrome" o "Safari", así que el propio nombre va antes. */
const NAVEGADORES: readonly (readonly [RegExp, string])[] = [
  [/SamsungBrowser\/(\d+)/, "Samsung Internet"],
  [/(?:EdgA|EdgiOS|Edg)\/(\d+)/, "Edge"],
  [/(?:OPR|OPT|OPX)\/(\d+)/, "Opera"],
  [/MiuiBrowser\/(\d+)/, "Mi Browser"],
  [/HuaweiBrowser\/(\d+)/, "Huawei Browser"],
  [/HeyTapBrowser\/(\d+)/, "HeyTap Browser"],
  [/VivoBrowser\/(\d+)/, "vivo Browser"],
  [/UCBrowser\/(\d+)/, "UC Browser"],
  [/(?:Firefox|FxiOS)\/(\d+)/, "Firefox"],
  [/(?:Chrome|CriOS)\/(\d+)/, "Chrome"],
  [/Version\/(\d+(?:\.\d+)?).* Safari\//, "Safari"],
];
const ADENTRO = /; wv\)|FBAN|FBAV|FB_IAB|Instagram|Line\/|MicroMessenger|TikTok|musical_ly|Snapchat|LinkedInApp|Twitter/;
/** Lo único que dicen de sí mismos Chrome y Safari después de "like Gecko". Lo que sobre es de otro navegador. */
const DE_SIEMPRE = new Set(["Version", "Chrome", "CriOS", "Mobile", "Safari"]);

/**
 * El navegador que se presenta como Chrome o Safari sin serlo, con el nombre que dice él: "DuckDuckGo 5". Vacío si no dice
 * cuál es, y null si no hay nada que haga dudar.
 */
function elDeVerdad(ua: string, android: boolean, marcas: MasDatos["brands"] = []): string | null {
  const palabras = (ua.split("like Gecko) ")[1] ?? "").split(" ");
  const nombres = palabras.map((p) => p.split("/")[0] ?? "");
  const ajena = palabras.find((_, i) => !DE_SIEMPRE.has(nombres[i] ?? ""));
  if (ajena) return /^[A-Za-z][\w.-]*\/\d+/.exec(ajena)?.[0].replace("/", " ") ?? "";
  // En Android, Chrome no dice "Version": lo dice lo que está armado sobre el navegador del sistema.
  if (android && nombres.includes("Version") && nombres.includes("Chrome")) return "";
  // Hay navegadores con el mismo texto que Chrome, letra por letra. Las marcas traen además una inventada, "Not A(Brand".
  const suyas = marcas.filter((m) => !/not.*brand/i.test(m.brand));
  if (!nombres.includes("Chrome") || !suyas.length || suyas.some((m) => m.brand === "Google Chrome")) return null;
  const suya = suyas.find((m) => m.brand !== "Chromium") ?? suyas[0];
  return suya ? `${suya.brand} ${suya.version}` : "";
}

export function leerAparato(ua: string, toques: number, mas: MasDatos = {}): Aparato {
  const android = ua.includes("Android");
  const iphone = ua.includes("iPhone");
  // Un iPad se presenta como una Mac: la diferencia es que se toca con más de un dedo.
  const ipad = ua.includes("iPad") || (ua.includes("Macintosh") && toques > 1);
  const ios = iphone || ipad;
  // Un Android que pide la página de escritorio se presenta como un Linux: tampoco se puede decir que es una compu.
  const escritorio = !android && !ios && (ua.includes("Windows") || ua.includes("Macintosh") || (ua.includes("Linux") && toques === 0));
  const tipo: Tipo = iphone || (android && ua.includes("Mobile")) ? "celular" : escritorio ? "compu" : "aparato";

  const version = (mas.platformVersion ?? "").split(".")[0];
  const nombre = android
    ? [version && version !== "0" ? `Android ${version}` : "Android", mas.model].filter(Boolean).join(", ")
    : iphone
      ? "iPhone"
      : ipad
        ? "iPad"
        : (["Windows", "Macintosh", "Linux"].find((x) => ua.includes(x)) ?? "").replace("Macintosh", "Mac");

  const adentroDeOtraApp = ADENTRO.test(ua) || (ios && !ua.includes("Safari/"));
  let marca = "";
  let navegador = "";
  for (const [forma, suNombre] of NAVEGADORES) {
    const v = forma.exec(ua)?.[1];
    if (!v) continue;
    marca = suNombre;
    navegador = `${suNombre} ${v}`;
    break;
  }
  const otro = !adentroDeOtraApp && (marca === "Chrome" || marca === "Safari") ? elDeVerdad(ua, android, mas.brands) : null;
  if (otro !== null) {
    marca = "";
    navegador = otro;
  }
  const navegadorDeReferencia = !adentroDeOtraApp && ((android && marca === "Chrome") || (ios && marca === "Safari"));
  return { tipo, sistema: android ? "android" : ios ? "ios" : "otro", nombre, navegador, adentroDeOtraApp, navegadorDeReferencia };
}
