import { comoDireccion, seLee } from "./nombre/reglas";

/**
 * Adónde lleva lo que alguien pega para comprobar un sorteo. Vale el enlace solo o el mensaje entero, como llegó por el chat. Lo que
 * vuelve es siempre una página de este sitio, armada de nuevo con sus partes: nunca se va a la dirección pegada tal cual.
 */
export type Pegado = { ir: string } | { mal: MotivoDePegado };
/** `otra`: es de Tinkazo y no abre ningún sorteo. */
export type MotivoDePegado = "vacio" | "numero" | "ajeno" | "cortado" | "otra";

const NUESTROS: readonly string[] = ["tinkazo.app", "www.tinkazo.app", "tinkazo.vercel.app"];
const ES_ID = /^[0-9A-Za-z]{8}$/;
/** La clave de un enlace corto. La de la noche entera puede terminar en `.n`. */
const ES_CLAVE = /^[A-Za-z0-9_-]{22}$/, ES_CLAVE_DE_NOCHE = /^[A-Za-z0-9_-]{22}(?:\.n)?$/;
const ES_COMPROBANTE = /^[A-Za-z0-9_-]{8,}$/;

/** Una parte del mensaje, como dirección. Sin `https://` también vale: así se dicta y así la escriben algunos chats. */
function direccion(parte: string, aqui: string): URL | null {
  // Lo que un mensaje le pega al enlace: paréntesis, comillas y el punto del final de la frase.
  let a = 0, b = parte.length;
  while (a < b && "<(\"'*_".includes(parte.charAt(a))) a++;
  while (b > a && ">)\"'.,!?*".includes(parte.charAt(b - 1))) b--;
  const limpia = parte.slice(a, b), desde = limpia.search(/https?:\/\//i);
  const suelta = [...NUESTROS, aqui].some((h) => limpia.toLowerCase() === h || limpia.toLowerCase().startsWith(`${h}/`));
  if (desde < 0 && !suelta) return null;
  try {
    return new URL(desde < 0 ? `https://${limpia}` : limpia.slice(desde));
  } catch {
    return null;
  }
}

function deTinkazo(u: URL): Pegado {
  const pagina = u.pathname.replace(/\/+$/, "").replace(/\.html$/, "") || "/", trae = u.hash.slice(1);
  const [, carpeta = "", id = "", ...mas] = pagina.split("/");
  if ((carpeta === "c" || carpeta === "v") && !mas.length) {
    const entera = ES_ID.test(id) && (carpeta === "c" ? ES_CLAVE : ES_CLAVE_DE_NOCHE).test(trae);
    return entera ? { ir: `/${carpeta}/${encodeURIComponent(id)}#${encodeURIComponent(trae)}` } : { mal: "cortado" };
  }
  if (pagina === "/verificar" || pagina === "/evento") {
    if (!ES_COMPROBANTE.test(trae)) return { mal: "cortado" };
    // Con qué forma se hizo y con qué juego se vio: la página los usa para contarlo igual.
    const q = new URLSearchParams();
    for (const k of ["modo", "juego"]) {
      const v = u.searchParams.get(k);
      if (v && /^[a-z]{2,20}$/.test(v)) q.set(k, v);
    }
    return { ir: `${pagina === "/evento" ? "/evento.html" : "/verificar.html"}${q.size ? `?${q}` : ""}#${encodeURIComponent(trae)}` };
  }
  // Un evento con su nombre: tinkazo.app/mi-fiesta. Su página lo busca y, si no está, deja corregirlo.
  const nombre = id || u.pathname.includes(".") ? "" : comoDireccion(decodificar(carpeta));
  return nombre && seLee(nombre) ? { ir: `/${encodeURIComponent(nombre)}` } : { mal: "otra" };
}

function decodificar(x: string): string {
  try {
    return decodeURIComponent(x);
  } catch {
    return "";
  }
}

export function adondeLleva(texto: string, aqui: string = location.host): Pegado {
  const todo = texto.trim();
  if (!todo) return { mal: "vacio" };
  const suyas = todo
    .split(/\s+/)
    .map((p) => direccion(p, aqui))
    .filter((u): u is URL => u !== null && (NUESTROS.includes(u.host) || u.host === aqui))
    .map(deTinkazo);
  // Un mensaje puede traer también la portada: vale el que abre un sorteo, y si ninguno abre, lo que le pasó al suyo.
  const elegida = suyas.find((x) => "ir" in x) ?? suyas.find((x) => "mal" in x && x.mal === "cortado") ?? suyas[0];
  if (elegida) return elegida;
  // El número que se ve en la espera (Sorteo #1672) no trae la lista: con él solo no hay nada que rehacer.
  return { mal: /^(?:[a-z]+\s*)?(?:n\.?[º°o]\s*)?#?\s*\d{1,9}$/i.test(todo) ? "numero" : "ajeno" };
}
