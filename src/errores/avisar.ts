/**
 * Avisa que algo falló (issue 525). Baja solo cuando hay un error: busca su código, lo deja a la vista junto al mensaje y
 * manda un aviso con campos de listas cerradas a `c.tinkazo.app/v1/errores` (`workers/enlaces/src/errores.ts`).
 *
 * Qué sale: el código, la página, el paso, la versión del sitio, el idioma, el modo, si había conexión, el tipo del error,
 * una palabra conocida y en qué guion del sitio pasó. Nunca el mensaje, ni nombres, la lista, correos, cuentas o enlaces.
 * Los Términos lo cuentan (`tmErrores`): si esto cambia, cambian ellos.
 *
 * Las reglas de quién avisa son las del contador (`puedeContar`): solo en tinkazo.app, sin navegadores automatizados y sin
 * quien pide que no lo sigan. El código a la vista sale siempre.
 *
 * Todo va adentro de un `try` y nada espera la respuesta: si el aviso no sale, no pasa nada, y nunca provoca otro.
 */
import { type Aviso, type Codigo, PAGINAS, PASOS, claseDe, esUrgente, validarAviso } from "../../workers/enlaces/src/errores";
import { puedeContar } from "../contar";
import { sinGrabar } from "../ensayo-modo";
import { getLang } from "../idioma";
import { network } from "../stellar/config";
import type { Pendiente } from "./aviso";
import { codigoDe } from "./codigo-de";
import { esCorteDeRed, esIgnorable, firmaDe, guionesCargados, lugarDe, pistaDe, tipoDe } from "./limpiar";

/**
 * Adónde va el aviso. Vacío, no sale nada y el código se ve igual.
 *
 * El servicio de antes contesta 404 a esta dirección: el sitio puede salir primero, y ahí no insiste en esa pestaña. Para
 * apagarlo, vaciarla y sacar `tmErrores` de los Términos en el mismo cambio: una prueba vigila que digan lo mismo.
 */
export const ERRORES_URL: string = "https://c.tinkazo.app/v1/errores";

/** Avisos por pestaña: uno queda reservado para lo urgente. */
const MAX = 5;
const GUARDADO = "tinkazo.avisos";

interface Memoria {
  /** Lo ya avisado en esta pestaña: el código y su lugar. */
  ya: string[];
  /** Los que todavía no salieron, ya limpios. */
  cola: string[];
  /** El servicio no conoce los avisos (es el de antes): no se manda más desde esta pestaña. */
  apagado?: true;
}

/**
 * Lo de esta pestaña. Se lee del almacenamiento una sola vez y desde ahí manda la de la página: si el almacenamiento está
 * lleno, lo que quedó escrito es viejo, y leerlo otra vez volvería a mandar lo que ya salió.
 */
let memoria: Memoria | null = null;

function guardada(): Memoria | null {
  try {
    const x = JSON.parse(sessionStorage.getItem(GUARDADO) ?? "null") as Partial<Memoria> | null;
    if (x && Array.isArray(x.ya) && Array.isArray(x.cola)) return { ya: x.ya, cola: x.cola, ...(x.apagado ? { apagado: true as const } : {}) };
  } catch {
    /* bloqueado, o no se entiende: se sigue con la de la página */
  }
  return null;
}

const leer = (): Memoria => (memoria ??= guardada() ?? { ya: [], cola: [] });

function guardar(m: Memoria): void {
  memoria = m;
  // Sin lugar para todo, va solo lo ya avisado. Si tampoco entra, se borra: al recargar no puede quedar una cola vieja.
  for (const x of [m, { ...m, cola: [] }]) {
    try {
      sessionStorage.setItem(GUARDADO, JSON.stringify(x));
      return;
    } catch {
      /* se prueba con menos */
    }
  }
  try {
    sessionStorage.removeItem(GUARDADO);
  } catch {
    /* bloqueado: no hay nada escrito */
  }
}

const enLinea = (): boolean => navigator.onLine !== false;

/** Cómo se lee el código: `Código RED 01`. Va escrito acá y no en el diccionario, que cada página trae recortado. */
const ROTULO = { es: "Código", en: "Code" } as const;
const ATRIBUTO = "data-codigo-de-error";
const decir = (c: string): string => `${ROTULO[getLang()]} ${c.replace("-", " ")}`;

/** Los mensajes que tienen un código a la vista, en qué idioma se escribió y quién mira si el mensaje cambia. */
const aLaVista = new Map<Element, { codigo: string; idioma: string; mirando: MutationObserver }>();

let conEstilo = false;
/** El renglón chico debajo del mensaje. La regla se agrega acá para que ninguna página la baje sin un error. */
function ponerEstilo(): void {
  if (conEstilo) return;
  conEstilo = true;
  const regla = `[${ATRIBUTO}]::after{content:attr(${ATRIBUTO});display:block;margin-top:4px;font-size:14px;font-weight:400}`;
  try {
    const hoja = new CSSStyleSheet();
    hoja.replaceSync(regla);
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, hoja];
  } catch {
    // Un navegador de antes de las hojas armadas en la página.
    const estilo = document.createElement("style");
    estilo.textContent = regla;
    document.head.append(estilo);
  }
}

function sacar(donde: Element): void {
  aLaVista.get(donde)?.mirando.disconnect();
  aLaVista.delete(donde);
  donde.removeAttribute(ATRIBUTO);
}

/**
 * El código, chico y debajo del mensaje. Va en un atributo y no en el texto: el mensaje sigue siendo el que escribió cada
 * pantalla, y quien lo lea o lo copie no encuentra algo que no puso. Si el mensaje cambia, el código se va con él, salvo
 * que lo que cambió sea el idioma.
 */
function mostrar(donde: Element, codigo: string): void {
  ponerEstilo();
  sacar(donde);
  const idioma = getLang();
  const texto = donde.textContent;
  const mirando = new MutationObserver(() => {
    // Volver a escribir el mismo mensaje (una pantalla que se repinta sola) no le saca su código.
    if (donde.textContent === texto) return;
    if (getLang() === idioma) sacar(donde);
    else mostrar(donde, codigo);
  });
  donde.setAttribute(ATRIBUTO, decir(codigo));
  mirando.observe(donde, { childList: true, characterData: true, subtree: true });
  aLaVista.set(donde, { codigo, idioma, mirando });
}

/** La versión publicada y la página: las escribe el armado en el HTML. La página nunca se lee de la dirección. */
function deLaPublicacion(): { v: string; p: string } {
  const [v = "", p = ""] = (document.querySelector<HTMLMetaElement>('meta[name="version"]')?.content ?? "").split(" ");
  return { v: v || "local", p: (PAGINAS as readonly string[]).includes(p) ? p : "otra" };
}

/** En qué paso pasó algo inesperado, por lo que hay a la vista. */
function pasoALaVista(pagina: string): string {
  const seVe = (id: string): boolean => document.getElementById(id)?.style.display === "block";
  if (pagina === "index") return seVe("stadium") ? "show" : seVe("winner-box") ? "resultado" : "otro";
  return pagina === "participar" ? "anotarse" : pagina === "verificar" || pagina === "evento" ? "verificar" : "otro";
}

let yendose = false;

/**
 * El celular no dice el paso ni dónde va el código: su página tiene el peso contado y acá se sabe solo, por la clave y por
 * sus dos lugares de error.
 */
function delCelular(clave: string): { paso: string; donde: string } | null {
  if (!/^cel-/i.test(clave)) return null;
  return { paso: clave.startsWith("cel-carga-") ? "abrir" : clave.startsWith("cel-entrar-") ? "entrar" : "anotarse", donde: ".cmp-error, #cmp-estado p" };
}

/** Lo que se sabe de un pendiente sin trabajo: alcanza para mostrar su código y para decidir si vale la pena armar el aviso. */
interface Visto {
  c: Codigo;
  paso: string;
  error: unknown;
  /** Lo atrapó un oyente y no una pantalla: puede ser de cualquiera y repetirse en cada cuadro. */
  inesperado: boolean;
}

/** El código de un pendiente, que queda a la vista si hay dónde, o `null` si no hay nada que avisar. */
function mirar([clave, paso = "", error, donde]: Pendiente): Visto | null {
  const c = codigoDe(clave, error, enLinea());
  if (!c) return null;
  const celular = delCelular(clave);
  paso ||= celular?.paso ?? "";
  donde ??= celular?.donde;
  if (typeof donde === "string") {
    // Quien eligió la frase todavía no la pintó: se busca un instante después.
    setTimeout(() => {
      const el = [...document.querySelectorAll(String(donde))].find((x) => x.textContent);
      if (el) mostrar(el, c);
    }, 0);
  } else if (donde) mostrar(donde, c);
  const inesperado = c === "SITIO-01" || c === "SITIO-02";
  if (inesperado && (esIgnorable(error) || (esCorteDeRed(error) && (yendose || !enLinea() || document.visibilityState === "hidden")))) return null;
  // Un archivo que no bajó sin conexión no es una falla del sitio.
  if (c === "SITIO-04" && !enLinea()) return null;
  return { c, paso, error, inesperado };
}

/**
 * Los intentos de esta página. Un error puede repetirse en cada cuadro de la animación, y armar un aviso mira los guiones
 * cargados, la traza entera y el almacenamiento: eso se hace una vez por error distinto y con un tope que no se pasa nunca.
 * El tope es por código, para que uno ruidoso no calle a otro: los códigos son una lista cerrada, así que el total también.
 */
const INTENTOS = 8;
const intentados = new Set<string>();
const intentos = new Map<Codigo, number>();

/** Si ya se intentó uno igual, o demasiados de su código. Solo compara textos: es lo primero que se mira. */
function sobra({ c, paso, error }: Visto): boolean {
  const van = intentos.get(c) ?? 0;
  if (van >= INTENTOS) return true;
  const igual = `${c} ${paso} ${firmaDe(error)}`;
  if (intentados.has(igual)) return true;
  intentados.add(igual);
  intentos.set(c, van + 1);
  return false;
}

/** Arma el aviso, o `null` si el error no es de este sitio. */
function armar({ c, paso, error, inesperado }: Visto): Aviso | null {
  const lugar = lugarDe(error, location.origin, guionesCargados(location.origin));
  // De una extensión, de la aplicación que abrió la página, o un error ajeno del que el navegador no dice nada.
  if (inesperado && (lugar.ajeno || (c === "SITIO-01" && !error))) return null;
  const { v, p } = deLaPublicacion();
  const x: Record<string, string> = {
    c,
    p,
    s: (PASOS as readonly string[]).includes(paso) ? paso : pasoALaVista(p),
    v,
    l: getLang(),
    m: sinGrabar() ? "practica" : network.name === "mainnet" ? "oficial" : "prueba",
    o: enLinea() ? "1" : "0",
    t: tipoDe(error),
  };
  const k = esCorteDeRed(error) ? "red" : pistaDe(error);
  if (k) x.k = k;
  if (lugar.u) x.u = lugar.u;
  // La misma comprobación que hace el servicio: lo que no está en las listas no sale de la página.
  const r = validarAviso(x);
  return r.ok ? r.aviso : null;
}

function cuerpo(a: Aviso): string {
  const { k, u, ...resto } = a;
  return JSON.stringify({ ...resto, ...(k ? { k } : {}), ...(u ? { u } : {}) });
}

/** Manda lo que espera. Lo que no llega vuelve a la cola, y sale con la conexión o con el próximo aviso. */
function mandar(): void {
  const m = leer();
  if (!ERRORES_URL || m.apagado || m.cola.length === 0 || !enLinea()) return;
  const salen = m.cola;
  guardar({ ...m, cola: [] });
  for (const texto of salen) {
    void fetch(ERRORES_URL, { method: "POST", body: texto, keepalive: true, credentials: "omit", mode: "cors" }).then(
      (r) => {
        if (r.status === 404) guardar({ ...leer(), cola: [], apagado: true });
      },
      () => {
        const ahora = leer();
        guardar({ ...ahora, cola: [...ahora.cola, texto].slice(-MAX) });
      },
    ).catch(() => undefined);
  }
}

/** Deja el aviso en la cola. Devuelve si quedó algo nuevo para mandar. */
function avisar(p: Pendiente): boolean {
  const visto = mirar(p);
  if (!visto || claseDe(visto.c) === "prueba" || sobra(visto) || !puedeContar(location, navigator)) return false;
  const m = leer();
  if (m.apagado || m.ya.length >= MAX) return false;
  const a = armar(visto);
  if (!a) return false;
  const id = `${a.c} ${a.s} ${a.u.split(" ")[0] ?? ""}`;
  if (m.ya.includes(id) || m.ya.length >= (esUrgente(a) ? MAX : MAX - 1)) return false;
  guardar({ ...m, ya: [...m.ya, id], cola: [...m.cola, cuerpo(a)].slice(-MAX) });
  return true;
}

let escuchando = false;
/** Devuelve si es la primera vez en esta página. */
function escuchar(): boolean {
  if (escuchando) return false;
  escuchando = true;
  addEventListener("online", () => {
    try {
      mandar();
    } catch {
      /* el aviso nunca molesta */
    }
  });
  addEventListener("pagehide", () => (yendose = true));
  addEventListener("pageshow", (e) => {
    yendose = false;
    // La página vuelve entera de atrás, y otra de esta pestaña pudo mandar lo que acá seguía esperando.
    if (e.persisted) memoria = guardada() ?? memoria;
  });
  // El idioma de la página está en <html lang>: se mira ahí y no con un oyente propio del diccionario.
  new MutationObserver(() => {
    for (const [donde, { codigo, idioma }] of aLaVista) {
      if (!donde.isConnected) sacar(donde);
      else if (idioma !== getLang()) mostrar(donde, codigo);
    }
  }).observe(document.documentElement, { attributes: true, attributeFilter: ["lang"] });
  return true;
}

/** Toma todo lo que espera y lo avisa. Nunca lanza. */
export function vaciar(cola: Pendiente[]): void {
  try {
    // Se manda si hay algo nuevo, o la primera vez, por lo que quedó de antes de recargar. Con la dirección bloqueada por
    // una extensión, un error que se repite volvería a pedirla sin fin.
    let algo = escuchar();
    for (const p of cola.splice(0)) {
      try {
        if (avisar(p)) algo = true;
      } catch {
        /* un error que no se deja leer: se pierde, y la página sigue */
      }
    }
    if (algo) mandar();
  } catch {
    /* el aviso nunca molesta */
  }
}
