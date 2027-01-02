/**
 * La cuenta con la que se sella un evento de empresa, preparada al abrir su panel y no al tocar Sellar (docs/ux.md, principio 9). Se
 * baja solo con `VITE_PRECIO_EMPRESA`.
 *
 * El panel la mira con la inscripción abierta o la lista cerrada: que esté puesta la cuenta del evento, que su sesión no haya vencido,
 * que esta compu pueda firmar con ella y que le queden sorteos. Mirar no abre nada. Lo que falta se arregla ahí, con el toque de la
 * persona (`arreglarLoQueFalta`), con tiempo. Al sellar (`freeze.ts`) se mira lo mismo, y si algo falta se dice en una línea: desde el
 * toque hasta el show no se abre ninguna ventana.
 */
import { entradaDelEvento, salaDeCampanaActiva } from "../campana/en-curso";
import type { PorQueNoCierra } from "../sala/campana-org";
import { consultarAcceso } from "../stellar/acceso-oficial";
import type { DetalleDelPatrocinio } from "../stellar/chequeo-red";
import { cobroPorUso } from "../stellar/cobro-oficial";
import { network } from "../stellar/config";
import { VENTANA_TOKEN_MS } from "../stellar/pollar-config";
import { activeWallet } from "../stellar/wallet-lite";
import { laCuentaYaSalio } from "./cuenta-tapada";
import { leerPendiente } from "./sello-seguro";

/**
 * Lo que falta para sellar: `entrar` con la cuenta del evento (no hay ninguna puesta, es otra o su sesión venció), un `paso` de la
 * cuenta en esta compu, `sorteos` que alcancen, o `sin-ver` si no se pudo mirar. Las otras no son de la cuenta, las dice el servicio:
 * `sin-lugar` por hoy, `cerrado`, o el `tope` de sellos. `escribir` es solo de una empresa con su cuenta de Tinkazo: su evento ya no se
 * cierra solo, y hay que escribirnos.
 */
export type LoQueFalta = "entrar" | "paso" | "sorteos" | "sin-ver" | "sin-lugar" | "cerrado" | "tope" | "escribir";

/** Si el botón de esa falta la arregla. Solo entonces el panel lo ofrece en lugar de Sellar: con las otras, Sellar queda a la vista. */
export const seArreglaAca = (falta: LoQueFalta): boolean => falta === "entrar" || falta === "paso" || falta === "sorteos";

/** Para qué evento se mira: la cuenta que nombra (null si no nombra a nadie) y cuántas personas ganan. */
export interface ParaElEvento {
  duena: string | null;
  /** Qué evento es, si lo que se mira es de ese evento y no de la cuenta: lo que se supo de uno no se dice de otro. */
  evento?: string;
  ganadores: number;
  /** Solo de una empresa con su cuenta de Tinkazo: si el servicio pagaría ahora cerrar su lista. De la cuenta del proveedor no se mira nada. */
  suya?: () => Promise<LoQueDiceElCierre>;
}

/** Lo que dice el servicio de cerrar ahora la lista de una empresa con su cuenta de Tinkazo. `caro`: la red cuesta más de lo que paga. */
export type LoQueDiceElCierre = "si" | "caro" | PorQueNoCierra | "red";
const FALTA_DEL_CIERRE: Record<LoQueDiceElCierre, LoQueFalta | null> = {
  si: null,
  // Ya tiene su sello, o está en camino: no falta nada.
  usado: null,
  red: "sin-ver",
  caro: "cerrado",
  pausa: "cerrado",
  bolsa: "sin-lugar",
  "sin-permiso": "escribir",
  intentos: "escribir",
};

/** Lo más que se espera a medir cuánto cuesta ahora: sin ese dato, lo que dijo el servicio alcanza. */
const TOPE_DEL_COSTO_MS = 6_000;
/**
 * Si ahora se pagaría cerrar la lista de una empresa: lo que dice el servicio y, si dice que sí, lo que cuesta la red contra lo más que paga.
 * Se mide con o sin la lista en el cuadro, para que se sepa antes de cerrarla.
 */
export async function siSePagaria(d: { dice: () => Promise<"si" | PorQueNoCierra | "red">; costo: () => Promise<number | null>; tope: number | null }): Promise<LoQueDiceElCierre> {
  const [dice, costo] = await Promise.all([d.dice(), d.tope === null ? null : conTope(d.costo(), TOPE_DEL_COSTO_MS)]);
  return dice === "si" && d.tope !== null && costo !== null && costo > d.tope ? "caro" : dice;
}

/** Lo más que espera cada lectura: con la página quieta sobra, y en el toque nunca lo deja colgado. */
const TOPE_MS = 8_000;
/**
 * Lo que se espera a que el proveedor verifique la sesión: una recién creada tarda más con la red lenta, y darla por vencida pide entrar de
 * nuevo a quien ya entró. Con la sesión ya verificada no se espera nada.
 */
const TOPE_DE_LA_SESION_MS = VENTANA_TOKEN_MS + 1_000;
/** Cuánto vale lo que se miró: el toque de Sellar no vuelve a leer lo que el panel leyó hace un rato. */
export const VIDA_DE_LO_VISTO_MS = 5 * 60_000;
/** Cuánto antes de que deje de valer se vuelve a mirar, y cada cuánto si la última vez no contestó. */
const MARGEN_DE_LA_MIRADA_MS = 30_000;
const SI_NO_CONTESTO_MS = 20_000;

export const TEXTOS_DE_LA_CUENTA = {
  es: {
    entrar: "Para sortear hace falta la cuenta de este evento. Entrá ahora, así después no se abre nada.",
    paso: "A tu cuenta le falta un paso en este aparato. Hacelo ahora, así después no se abre nada.",
    sorteos: "A tu cuenta no le alcanza para cerrar esta lista. Resolvelo ahora, así después no se abre nada.",
    "sin-ver": "No pudimos revisar tu cuenta. Probá de nuevo antes de sortear.",
    "sin-lugar": "Hoy no entra otro sorteo. No es por tu cuenta. Probá más tarde.",
    cerrado: "Ahora no podemos grabar sorteos. No es por tu cuenta. Probá en unos minutos.",
    tope: "Tu cuenta llegó a su tope de sorteos por ahora.",
    escribir: "Este sorteo no se puede cerrar solo. Escribinos y lo vemos con vos.",
    boton: "Dejar mi cuenta lista",
    alSellar: "Todavía no se selló nada.",
  },
  en: {
    entrar: "To run the draw you need this event's account. Sign in now, so nothing pops up later.",
    paso: "Your account needs one more step on this device. Do it now, so nothing pops up later.",
    sorteos: "Your account does not have enough left to close this list. Sort it out now, so nothing pops up later.",
    "sin-ver": "We could not check your account. Try again before the draw.",
    "sin-lugar": "No room for another draw today. It is not your account. Try later.",
    cerrado: "We cannot record draws now. It is not your account. Try in a few minutes.",
    tope: "Your account has reached its limit of draws for now.",
    escribir: "This draw cannot be closed on its own. Write to us and we will look into it with you.",
    boton: "Get my account ready",
    alSellar: "Nothing has been sealed yet.",
  },
} as const;

type DelProveedor = {
  submitsItself?: boolean;
  tokenDeSesion?: (tope?: number) => Promise<string | null>;
  sesionPerdida?: () => boolean;
  estadoOficialLocal?: () => { activacion: string; proteccion: string };
  estadoOficial?: (fresco?: boolean) => Promise<{ activacion: string; proteccion: string }>;
  olvidarQueEstaLista?: () => void;
};

async function conTope<T>(p: Promise<T>, ms = TOPE_MS): Promise<T | null> {
  let reloj: ReturnType<typeof setTimeout> | undefined;
  const tope = new Promise<null>((r) => (reloj = setTimeout(() => r(null), ms)));
  return Promise.race([p.catch(() => null), tope]).finally(() => clearTimeout(reloj));
}

const lista = (e: { activacion: string; proteccion: string }): boolean => e.activacion === "lista" && e.proteccion === "lista";

/**
 * Si la sesión sirve. `perdida` solo cuando el proveedor dice que ya no tiene ninguna: una abierta que todavía se está verificando, o que
 * recién se está leyendo, se espera, y si no llega a tiempo es `sin-saber`. Entrar de nuevo cerraría la que sí servía.
 */
async function laSesion(w: DelProveedor): Promise<"sirve" | "perdida" | "sin-saber"> {
  if (!w.tokenDeSesion) return "sirve";
  let sigue = true;
  const esperar = async (): Promise<"sirve" | "perdida" | "sin-saber"> => {
    while (sigue) {
      if (await w.tokenDeSesion?.().catch(() => null)) return "sirve";
      if (w.sesionPerdida?.() === true) return "perdida";
      await new Promise<void>((r) => setTimeout(r, 1_000));
    }
    return "sin-saber";
  };
  const r = await conTope(esperar(), TOPE_DE_LA_SESION_MS);
  sigue = false;
  return r ?? "sin-saber";
}

/** Lo que dijo el servicio la última vez que no dejó seguir por algo suyo, para decirlo en el toque con la misma caja de siempre. */
let delServicio: DetalleDelPatrocinio | null = null;

/** Mira, sin abrir nada y sin pedir ninguna firma. Nunca lanza. */
async function mirar(e: ParaElEvento): Promise<LoQueFalta | null> {
  if (e.suya) return FALTA_DEL_CIERRE[(await conTope(e.suya())) ?? "red"];
  const w = activeWallet() as (DelProveedor & { address: string | null }) | null;
  const cuenta = w?.address ?? null;
  if (cuenta === null || laCuentaYaSalio() || (e.duena !== null && e.duena !== cuenta)) return "entrar";
  // Una billetera propia aprueba en su aplicación: acá no hay nada que preparar.
  if (w?.submitsItself !== true) return null;
  const sesion = await laSesion(w);
  if (sesion === "perdida") return "entrar";
  // En Prueba se sella igual aunque no se haya podido verificar: no hay nada más que mirar.
  if (network.name !== "mainnet") return null;
  if (sesion === "sin-saber") return "sin-ver";
  if (w.estadoOficialLocal && w.estadoOficial && !lista(w.estadoOficialLocal())) {
    const estado = await conTope(w.estadoOficial(true));
    if (estado === null || estado.activacion === "no-se-sabe" || estado.proteccion === "no-se-sabe") return "sin-ver";
    if (!lista(estado)) return "paso";
  }
  if (!cobroPorUso()) return null;
  const acceso = await conTope(consultarAcceso(cuenta, "sello", e.ganadores, { forzar: true }));
  if (acceso === null || (acceso.que === "cerrado" && acceso.motivo === "sin-respuesta")) return "sin-ver";
  if (acceso.que === "cerrado") {
    const falta = acceso.motivo === "sin-lugar" ? "sin-lugar" : "cerrado";
    delServicio = { motivo: falta };
    return falta;
  }
  if (acceso.que === "tope-mes") {
    delServicio = { motivo: "cupo-cuenta", que: "sellos", ...(acceso.liberaEn !== undefined ? { liberaEn: acceso.liberaEn } : {}) };
    return "tope";
  }
  return acceso.que === "sigue" ? null : "sorteos";
}

/** Si lo que falta no es de la cuenta sino del servicio, cómo decirlo en la caja de la red, que trae cómo seguir. Si no, `null`. */
export const loQueDiceElServicio = (falta: LoQueFalta): DetalleDelPatrocinio | null =>
  falta === "sin-lugar" || falta === "cerrado" || falta === "tope" ? delServicio : null;

let visto: { clave: string; falta: LoQueFalta | null; desde: number } | null = null;
/** La última mirada no contestó. */
let noContesto = false;
/**
 * El sello no salió porque a la cuenta le falta un paso, aunque lo que se recuerda de ella diga que está lista: vale hasta que la persona lo
 * termine. Sin esto, mirar de nuevo contesta que no falta nada y el toque siguiente falla igual, sin salida.
 */
let pasoDelFallo: string | null = null;
let enCurso: { clave: string; p: Promise<LoQueFalta | null> } | null = null;
const oyentes = new Set<() => void>();
const claveDe = (e: ParaElEvento): string => `${activeWallet()?.address ?? ""}|${e.duena ?? ""}|${e.ganadores}|${e.evento ?? ""}`;

/** Avisa cada vez que se supo algo de la cuenta. Devuelve con qué dejar de escuchar. */
export function alSaberDeLaCuenta(f: () => void): () => void {
  oyentes.add(f);
  return () => void oyentes.delete(f);
}

/**
 * Si la lista de este evento tiene un sello que se mandó y no se sabe si entró (la página se recargó en el medio). Ese sello pudo gastar el
 * último sorteo, y Sellar es lo único que averigua si entró: no falta nada de la cuenta hasta saberlo. `freeze.ts` hace lo mismo en el toque.
 */
function haySelloPorConfirmar(): boolean {
  const cuenta = activeWallet()?.address;
  const sala = cuenta ? salaDeCampanaActiva(network.name) : null;
  const huella = sala ? entradaDelEvento(network.name, sala.evento)?.huella : undefined;
  return !!cuenta && !!huella && leerPendiente(cuenta, huella, network.name, network.contractId ?? "") !== null;
}

/** Lo último que se miró de esta cuenta para este evento, o `undefined` si no se miró, ya es viejo o es de otra cuenta. */
export function loUltimoVisto(e: ParaElEvento): LoQueFalta | null | undefined {
  if (haySelloPorConfirmar()) return null;
  return visto !== null && visto.clave === claveDe(e) && Date.now() - visto.desde < VIDA_DE_LO_VISTO_MS ? visto.falta : undefined;
}

/** Lo visto ya no vale: cambió la sesión. */
export function olvidarLoVisto(): void {
  visto = null;
}

/** En cuánto conviene volver a mirar: antes de que lo visto deje de valer, o enseguida si la última vez no contestó. */
export const hastaOtraMirada = (): number => (noContesto ? SI_NO_CONTESTO_MS : VIDA_DE_LO_VISTO_MS - MARGEN_DE_LA_MIRADA_MS);

/** Qué le falta a la cuenta para sellar este evento. Con `deNuevo` no usa lo que ya se miró. No abre nada. */
export async function queFaltaParaSellar(e: ParaElEvento, deNuevo = false): Promise<LoQueFalta | null> {
  const antes = deNuevo ? undefined : loUltimoVisto(e);
  if (antes === null) return null;
  const clave = claveDe(e);
  if (enCurso === null || enCurso.clave !== clave) {
    const esta = {
      clave,
      p: mirar(e)
        .catch((): LoQueFalta => "sin-ver")
        .then((visto1) => {
          if (enCurso === esta) enCurso = null;
          const falta = visto1 ?? (pasoDelFallo === clave ? "paso" : null);
          // Si mientras se miraba entró otra cuenta, lo que se supo es de la de antes.
          if (claveDe(e) === clave) {
            noContesto = falta === "sin-ver";
            // Un corte no borra que recién estaba todo bien: vale lo que valía, y se vuelve a mirar enseguida.
            if (!noContesto || loUltimoVisto(e) !== null) visto = { clave, falta, desde: Date.now() };
          }
          for (const f of [...oyentes]) f();
          return falta;
        }),
    };
    enCurso = esta;
  }
  return enCurso.p;
}

/** Arregla lo que falta, con el toque de la persona en el panel, y vuelve a mirar. Es el único lugar de acá que abre algo. */
export async function arreglarLoQueFalta(falta: LoQueFalta, e: ParaElEvento, entrar: () => void | Promise<void>): Promise<void> {
  if (falta === "entrar") await entrar();
  else if (falta === "paso") {
    // Con Volver, y termina en Seguir: el evento ya está pagado y el sello sale con otro toque. Se abre siempre, también con la cuenta
    // recordada como lista.
    const siguio = await (await import("./cuenta-lista-flujo")).abrirDesdeTusDolares();
    if (siguio && pasoDelFallo === claveDe(e)) pasoDelFallo = null;
  } else if (falta === "sorteos") await (await import("./sin-sorteos")).accesoParaSellar(e.ganadores, { desdeElPanel: true });
  await queFaltaParaSellar(e, true);
}

/** El nombre del botón de cada falta. `entrar` y los que solo se vuelven a mirar usan los textos que el panel ya tiene. */
export const botonDe = (falta: LoQueFalta, idioma: "es" | "en"): string => {
  if (falta === "entrar") return idioma === "es" ? "Entrar con Google" : "Sign in with Google";
  if (falta === "paso" || falta === "sorteos") return TEXTOS_DE_LA_CUENTA[idioma].boton;
  return idioma === "es" ? "Probar de nuevo" : "Try again";
};

/**
 * Lo que falta, dicho junto a la tecla de sellar cuando ya se tocó: una línea y su botón, nunca una ventana. El botón lo arregla con
 * otro toque, y si quedó todo listo la línea se va: el sello sale recién cuando la persona vuelve a tocar. El panel muestra lo mismo a la
 * vez: si se arregla ahí, esta línea también se va, y su botón nunca arregla algo que ya está bien (entrar de nuevo cerraría la sesión).
 */
export function decirLoQueFalta(donde: HTMLElement, falta: LoQueFalta, e: ParaElEvento, idioma: "es" | "en", o: { entrar: () => void | Promise<void>; alQuedarLista: () => void }): void {
  const textos = TEXTOS_DE_LA_CUENTA[idioma];
  const boton = document.createElement("button");
  boton.type = "button";
  boton.className = "ghost mini";
  boton.style.display = "block";
  boton.style.marginTop = "10px";
  boton.textContent = botonDe(falta, idioma);
  // Si el sello falló por algo que al mirar no se ve, manda lo que dijo el sello.
  const loVisto = loUltimoVisto(e) === falta;
  let lista = false;
  const alQuedarLista = (): void => {
    if (lista) return;
    lista = true;
    dejar();
    if (boton.isConnected) o.alQuedarLista();
  };
  const dejar = alSaberDeLaCuenta(() => {
    if (!boton.isConnected) dejar();
    else if (loVisto && loUltimoVisto(e) === null) alQuedarLista();
  });
  boton.addEventListener("click", () => {
    boton.disabled = true;
    // Lo último que se supo manda sobre lo que faltaba al dibujar la línea.
    const arreglar = async (): Promise<void> => {
      const sabido = loVisto ? loUltimoVisto(e) : falta;
      const ahora = sabido === undefined ? await queFaltaParaSellar(e, true) : sabido;
      if (ahora !== null) await arreglarLoQueFalta(ahora, e, o.entrar);
    };
    void arreglar()
      .catch(() => undefined)
      .then(() => {
        const queda = loUltimoVisto(e);
        if (queda === null) return alQuedarLista();
        dejar();
        if (boton.isConnected) decirLoQueFalta(donde, queda ?? "sin-ver", e, idioma, o);
      });
  });
  donde.style.display = "block";
  donde.className = "txstatus bad";
  donde.replaceChildren(document.createTextNode(`${textos.alSellar} ${textos[falta]}`), boton);
}

/** Qué le falta a la cuenta si el sello no salió por ella, o `null` si fue por otra cosa. Se dice en una línea, sin abrir nada. */
export async function faltaDelFallo(e: ParaElEvento, error: unknown): Promise<LoQueFalta | null> {
  const x = error as { name?: unknown; motivo?: unknown } | null;
  if (typeof x === "object" && x !== null && x.name === "ErrorPortero" && (x.motivo === "sin-sorteos" || x.motivo === "sin-alta")) return "sorteos";
  if (!(await (await import("./proteger-flujo")).pideProtegerLaCuenta(error).catch(() => false))) return null;
  pasoDelFallo = claveDe(e);
  // Lo que se recordaba de este aparato ya no es cierto: el paso lo vuelve a leer, y no se muestra listo sin arreglar nada.
  (activeWallet() as DelProveedor | null)?.olvidarQueEstaLista?.();
  return "paso";
}
