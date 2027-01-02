/**
 * Los packs de eventos en la herramienta (#486): cuándo se ofrecen, cómo se retoma una compra y cómo se entera la página.
 *
 * - **Se ofrece en Sumar eventos**, que ya existe: desde Tu cuenta, desde la tecla de quien se quedó sin eventos y desde `/?sumar=1#sortear`,
 *   que si hace falta pide entrar primero y vuelve acá. Solo con la bandera y si el servicio dice que está abierto para esa persona. Si no,
 *   Sumar eventos es el de siempre.
 * - **Al volver** de su banco, de recargar o de otro día, la compra se abre sola donde está. En otro aparato aparece al tocar Sumar eventos.
 * - **Nada se abre en el momento del sorteo**, ni encima de otra ventana, ni mientras la persona escribe. Si el pago llega con la sala
 *   mirando, se espera callado hasta que se arma la lista siguiente (docs/ux.md, principio 9).
 *
 * Lo baja `main.ts` con `import()`, detrás del literal de `VITE_PACKS_QR`. La ventana y sus estilos bajan recién cuando se abre.
 */
import { getLang } from "../i18n";
import { enPlenoMomento } from "../ingreso/resultado-cerrado";
import { enElMomento, hacerDeLaTecla } from "../ingreso/tecla";
import { olvidarElAparato, revisarAparato, tipoDeAparato } from "../llave/dispositivo";
import { configDelPortero } from "../stellar/patrocinio-config";
import { tocaronLaCuentaQueSalio } from "../ui/cuenta-tapada";
import { esCelular } from "../ui/mandar";
import { laSalaMira } from "../ui/tapa-la-sala";
import { trasLaRetoma } from "../ui/wallet-ui";
import { anotarElPilotoDePacks, packsALaVista } from "./bandera";
import { type FormaDePagar, type QueSeVe, queSeVe } from "../precios/primera-forma";
import { recordarForma, senalesDeAca } from "../precios/senales";
import { gratisMesEnElBuild, sorteosDelGratisMes } from "../alta-textos-con-cobro";
import { CUENTA_DEL_DEPOSITO } from "../cuenta-para-pagar/redes";
import { type LugarConAlgo, type OfertaDePacks, type PackALaVenta, precioEn } from "./contrato";
import { lugarDe, llegoAlgo, pagadoPorStellar } from "./lugar";
import { type MarcaDeLaCompra, anotarLaCompra, leerMarca, olvidarMarca } from "./marca";
import { type QuienCompra, quienCompra } from "./quien";
import { type ServicioDePacks, servicioDePacks } from "./servicio";
import { type Idioma, textoDePacks } from "./textos";
import type { CompraViva } from "./vista";

const idioma = (): Idioma => (getLang() === "en" ? "en" : "es");
const pausa = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** Lo que está por encima de la página: con algo abierto, nada se abre solo. */
const VENTANAS = ".modal-back, .cuenta-lista, .in-ventana, dialog[open]";
/** Cuánto tiene que estar quieta la página para que una compra se abra sola. */
export const QUIETA_MS = 1_500;
/** Lo más que Sumar eventos espera al servicio antes de abrir lo de siempre. */
export const TOPE_MS = 6_000;
/** Cuánto vale lo que se leyó de lo que se vende. */
const MEMORIA_MS = 60_000;
/** Un QR que venció hace más que esto ya no se cuenta solo: la persona está en otra cosa. */
const VENCIDA_RECIENTE_MS = 60 * 60_000;
/** Cuánto sigue siendo lo que está haciendo una dirección a la que no le llegó nada. Después, quien toca Sumar eventos elige de nuevo. */
export const DEPOSITO_RECIENTE_MS = 30 * 60_000;
/** Cada cuánto, y hasta cuándo, se mira con la ventana cerrada si llegó lo que se paga por Stellar. */
export const STELLAR_DE_FONDO_MS = 10_000;
const STELLAR_HASTA_MS = 60 * 60_000;

const conTope = <T>(p: Promise<T>, ms: number, sino: T): Promise<T> => Promise.race([p.catch(() => sino), pausa(ms).then(() => sino)]);

function servicio(): ServicioDePacks | null {
  const { url } = configDelPortero();
  return url ? servicioDePacks(url) : null;
}

/* ------------------------------------------------------------ lo que se ofrece */

interface LoQueSeVende {
  packs: PackALaVenta[];
  /** Con qué se puede pagar, y cuál se ve primero (`src/precios/primera-forma.ts`). `segun`: lo mismo después de tocar otra. */
  formas: FormaDePagar[];
  ve: QueSeVe;
  segun: (tocada: string) => QueSeVe;
  /** Cómo se pagan los dólares digitales para esa persona. */
  dolares: "deposito" | "stellar" | "mis-dolares" | null;
  /** Los eventos que le quedan de lo que compró. */
  quedan: number;
}
const SIN_FORMAS: QueSeVe = { primera: null, otra: null, mas: false, frenada: null, deOtroPais: false };
const NADA: LoQueSeVende = { packs: [], formas: [], ve: SIN_FORMAS, segun: () => SIN_FORMAS, dolares: null, quedan: 0 };

let leido: { persona: string; ms: number; que: LoQueSeVende } | null = null;

/**
 * Lo que esa persona puede comprar ahora, y con qué. `dolares`: si hoy se atienden por el camino de Mis dólares. `propia`: entró con la cuenta de
 * Tinkazo. Si el servicio los recibe, manda ese camino, y quien entró con la cuenta de antes los manda por Stellar.
 */
export function loQueSeVende(o: OfertaDePacks, dolares: boolean, persona: string | null, propia = true): LoQueSeVende {
  const quedan = (o.tuyos ?? []).reduce((n, t) => n + t.eventos, 0);
  if (!o.packs.length) return { ...NADA, quedan };
  // Una forma sin ningún precio no se puede pagar, diga lo que diga.
  const formas = o.formas.map((f) => ({ ...f, abierta: (f.abierta || (f.id === "dolares" && dolares)) && o.packs.some((p) => precioEn(p, f.id) !== null) }));
  const segun = (tocada: string | null): QueSeVe => queSeVe(formas, senalesDeAca(o.desde, persona, tocada));
  const recibe = o.formas.some((f) => f.id === "dolares" && f.abierta);
  return { packs: o.packs, formas, ve: segun(null), segun, dolares: recibe ? (propia ? "deposito" : "stellar") : dolares ? "mis-dolares" : null, quedan };
}

async function leerLoQueSeVende(q: QuienCompra, s: ServicioDePacks): Promise<LoQueSeVende> {
  if (leido?.persona === q.persona && Date.now() - leido.ms < MEMORIA_MS) return leido.que;
  const [o, dolares] = await Promise.all([
    q.token().then((t) => s.oferta(t)),
    import.meta.env.VITE_COMPRA_CON_DOLARES === "1" ? import("./con-mis-dolares").then((m) => m.seAtiendeConDolares(q, () => avisarQueHay(q))).catch(() => false) : false,
  ]);
  if (!o.ok) return NADA;
  const que = loQueSeVende(o.datos, dolares, q.persona, q.propia);
  leido = { persona: q.persona, ms: Date.now(), que };
  return que;
}

/** La compra que hay que mostrarle al abrir: la que sigue en marcha, o la que terminó y todavía no vio. */
async function laQueSigue(q: QuienCompra, s: ServicioDePacks): Promise<CompraViva | null> {
  const t = await q.token();
  // Volvió a mirar: el servicio se fija también si mandó otra cosa.
  const r = t ? await s.estado(t, null, true) : null;
  if (!r?.ok || r.datos.estado === "ninguna") return null;
  const c = r.datos;
  const m = leerMarca(q.persona);
  const suya = m?.orden === c.orden ? m : null;
  if (c.estado === "listo") return suya && c.eventos > 0 ? c : null;
  // El precio que miró y no siguió no es una compra en marcha.
  if (c.estado === "firmar") return null;
  if (c.estado === "vencida" || c.estado === "menos") return suya && Date.now() - suya.desde < VENCIDA_RECIENTE_MS ? c : null;
  return c;
}

/** Un depósito que empezó hace rato y al que no le llegó nada no es lo que vino a hacer: puede estar por sellar, y con un cupón en la mano. */
const quedoDeAntes = (c: CompraViva | null): boolean => c?.estado === "deposito" && !llegoAlgo(c) && Date.now() - c.desde > DEPOSITO_RECIENTE_MS;

/* ------------------------------------------------------------ la ventana */

let abierta = false;
let abriendo: Promise<boolean | null> | null = null;

/** Los eventos ya están: que la tecla y lo que queda lo digan. En el momento del sorteo no: ahí la tecla no cambia. */
function avisarQueHay(q: QuienCompra): void {
  leido = null;
  if (enElMomento() || !q.sigue()) return;
  if (q.propia) return hacerDeLaTecla("releer");
  void import("../stellar/patrocinador")
    .then((m) => {
      m.olvidarElEstado();
      return m.estadoDelPatrocinio(q.persona, { forzar: true });
    })
    .catch(() => undefined);
}

/** Lo que, visto una vez, no se abre solo de nuevo. */
const YA_LO_VIO: ReadonlySet<CompraViva["estado"]> = new Set(["mirando", "toque"]);

async function laLlaveDeLaPagina() {
  const [ls] = await Promise.all([import("../ui/llave-sello"), import("../llave/carga").then((m) => m.cargarLlave())]);
  return { lp: ls.laLlave(), acciones: ls.accionesSinLista(document.getElementById("btn-freeze")) };
}

/** Prepara este aparato con la pantalla de siempre, que dice para qué, y vuelve al mismo pack. */
async function prepararParaPagar(producto: string, conDolares: boolean): Promise<void> {
  const { lp, acciones } = await laLlaveDeLaPagina();
  if (enPlenoMomento()) return;
  const compu = tipoDeAparato(navigator.userAgent, navigator.maxTouchPoints) === "compu";
  lp?.abrirAparato({ ...acciones, para: { titulo: textoDePacks(compu ? "prepararCompu" : "prepararCelular", idioma()), linea: textoDePacks(compu ? "tuyaCompu" : "tuyoCelular", idioma()) }, alQuedarListo: () => void comprarUnPack(producto, conDolares) });
}

/** `true`: ya tiene su pack. `false`: la cerró. `null`: quiere sumar de otra forma. */
async function abrir(q: QuienCompra, s: ServicioDePacks, que: LoQueSeVende, compra: CompraViva | null, cupon: boolean, elegido?: string, conDolares = false, esperaba: CompraViva | null = null): Promise<boolean | null> {
  const m = await import("./ventana");
  if (abierta || enPlenoMomento() || !q.sigue()) return false;
  abierta = true;
  let pedida: { id: string; pack: PackALaVenta } | null = null;
  const r = await m
    .abrirVentanaDePacks(
      { ...que, compra, cupon, elegido, conDolares, esperaba },
      {
        idioma,
        celular: esCelular(),
        servicio: s,
        token: q.token,
        olvidar: q.olvidar,
        persona: q.persona,
        // Los precios de ahora, con la ventana abierta: nunca los de hace un rato.
        releer: async () => {
          leido = null;
          const hoy = await leerLoQueSeVende(q, s);
          return hoy.packs.length ? hoy : null;
        },
        empezoAPagar: (forma) => recordarForma(forma, q.persona),
        porStellar: () => import("./por-stellar").then((x) => x.ordenYPago(q)),
        alPedirPorStellar: (id, pack) => void (pedida = { id, pack }),
        dejar: (orden) => olvidarMarca(orden, q.persona),
        gratis: gratisMesEnElBuild() ? sorteosDelGratisMes() : null,
        correo: q.correo,
        huellas: q.huellas,
        aparato: (otraVez) => {
          if (otraVez) olvidarElAparato();
          return revisarAparato();
        },
        alSaber(c) {
          if (c.estado !== "listo") return anotarLaCompra(c.orden, q.persona, { cerrada: false });
          olvidarMarca(c.orden, q.persona);
          avisarQueHay(q);
        },
      },
    )
    .finally(() => (abierta = false));
  const c = r.compra;
  if (c?.estado === "listo") mirandoStellar = null;
  else if (pedida) void mirarLaDeStellar(q, s, que, pedida).catch(() => undefined);
  if (c && c.estado !== "listo") {
    if (r.fin !== "momento") anotarLaCompra(c.orden, q.persona, { cerrada: true, mirando: YA_LO_VIO.has(c.estado), ...vioDe(c) });
    void vigilar(q);
  }
  switch (r.fin) {
    case "armar":
      if (location.hash !== "#sortear") location.hash = "#sortear";
      return true;
    case "cupon":
      return null;
    case "aparato":
      void prepararParaPagar(r.producto, r.conDolares).catch((e: unknown) => console.warn("[tinkazo] no se pudo preparar el aparato", e));
      return false;
    case "app":
      void laLlaveDeLaPagina().then(({ lp, acciones }) => lp?.mostrarFallo("F2a", acciones)).catch(() => undefined);
      return false;
    case "mandar":
      void mandarLoDe(q, s, r.conDolares).catch(() => undefined);
      return false;
    case "dolares":
      if (import.meta.env.VITE_COMPRA_CON_DOLARES === "1" && r.pack && !enPlenoMomento()) {
        const d = await import("./con-mis-dolares");
        const pago = await d.comprarConDolares(r.pack, q, () => avisarQueHay(q), () => {
          leido = null;
          void comprarUnPack();
        });
        if (pago) recordarForma("dolares", q.persona);
        return pago;
      }
      return false;
    default:
      return c?.estado === "listo";
  }
}

/** Mandar lo que le quedó, de un lugar por vez: el primero donde haya algo, y antes el de los depósitos si viene de ahí. */
async function mandarLoDe(q: QuienCompra, s: ServicioDePacks, delDeposito: boolean, ya?: readonly LugarConAlgo[]): Promise<void> {
  const t = ya ? null : await q.token();
  const r = t ? await s.cuenta(t) : null;
  const lugares = ya ?? (r?.ok ? r.datos.lugares : []);
  const de = (delDeposito ? lugares.find((l) => l.cual === CUENTA_DEL_DEPOSITO) : null) ?? lugares[0] ?? null;
  const m = await import("./lo-que-quedo");
  if (!enPlenoMomento()) m.abrirMandar(q, s, () => (leido = null), undefined, de);
}

/** Si ahora se puede abrir algo por un toque: no hay un sorteo en marcha y la cuenta sigue adentro. */
const sePuedeAbrir = (): boolean => !abierta && !enPlenoMomento() && !tocaronLaCuentaQueSalio();

/**
 * Sumar eventos con un pack. `null` si acá no corresponde (la bandera, quien está adentro, el servicio cerrado) o si la persona quiere usar un
 * cupón: quien llama sigue como siempre. `false` también si empezó un sorteo: ahí no se abre nada. Dos toques son uno. `elegido`: vuelve con ese
 * pack, sin elegir otra vez. Nunca lanza.
 */
export function comprarUnPack(elegido?: string, conDolares = false): Promise<boolean | null> {
  abriendo ??= (async () => {
    if (!packsALaVista()) return null;
    if (!sePuedeAbrir()) return false;
    const q = quienCompra();
    const s = servicio();
    if (!q || !s) return null;
    const [que, compra] = await Promise.all([conTope(leerLoQueSeVende(q, s), TOPE_MS, NADA), conTope(laQueSigue(q, s), TOPE_MS, null)]);
    // Mientras se preguntaba empezó un sorteo, salió, o se abrió otra cosa: no va nada encima.
    if (!sePuedeAbrir() || !q.sigue()) return false;
    // Ya eligió: la compra vieja que venció no le cambia el camino.
    const deAntes = que.ve.primera !== null && quedoDeAntes(compra);
    const sigue = deAntes || (elegido !== undefined && (compra?.estado === "vencida" || compra?.estado === "deposito")) ? null : compra;
    return sigue || que.ve.primera !== null ? abrir(q, s, que, sigue, true, sigue ? undefined : elegido, !sigue && conDolares, deAntes ? compra : null) : null;
  })()
    .catch((e: unknown) => {
      console.warn("[tinkazo] no se pudo abrir la compra del pack", e);
      return null;
    })
    .finally(() => {
      abriendo = null;
    });
  return abriendo;
}

/** Lo que dice el botón de Tu cuenta: Sumar eventos, Ver mi compra si hay una en marcha, o null si no va ninguno. Nunca lanza. */
export async function botonDeTuCuenta(): Promise<string | null> {
  const q = packsALaVista() ? quienCompra() : null;
  const s = q ? servicio() : null;
  if (!q || !s) return null;
  const [que, compra] = await Promise.all([leerLoQueSeVende(q, s).catch(() => NADA), laQueSigue(q, s).catch(() => null)]);
  return compra && !(que.ve.primera !== null && quedoDeAntes(compra)) ? textoDePacks("verMiCompra", idioma()) : que.ve.primera !== null ? textoDePacks("sumar", idioma()) : null;
}

/** La línea de Tu cuenta con lo que le quedó de un pago, o null si no quedó nada. `al` cierra Tu cuenta y sigue. Nunca lanza. */
export async function loQueQuedoEnTuCuenta(al: (f: () => void) => void): Promise<HTMLElement | null> {
  const q = packsALaVista() ? quienCompra() : null;
  const s = q?.propia ? servicio() : null;
  const t = s ? await q?.token() : null;
  const r = s && t ? await s.cuenta(t) : null;
  if (!q || !s || !r?.ok || !r.datos.hay) return null;
  const m = await import("./lo-que-quedo");
  return m.lineaDeLoQueQuedo(r.datos, idioma(), {
    usarlos: () => al(() => {
      const de = r.datos.lugares.find((l) => l.alcanza.length > 0);
      void comprarUnPack(de?.alcanza[0] ?? r.datos.alcanza[0], de?.cual === CUENTA_DEL_DEPOSITO);
    }),
    mandarlos: () => al(() => void mandarLoDe(q, s, false, r.datos.lugares).catch(() => undefined)),
  });
}

/* ------------------------------------------------------------ de fondo */

/** La persona está escribiendo su lista, o lo que sea. */
const escribe = (): boolean => document.activeElement instanceof HTMLTextAreaElement || document.activeElement instanceof HTMLInputElement;
const quieta = (): boolean => document.visibilityState !== "hidden" && document.body.dataset.vista === "app" && document.querySelector(VENTANAS) === null && !escribe() && !enElMomento() && !laSalaMira();

/** Espera a que la página lleve un rato quieta. `false` si en el medio cambió quién está adentro o la ventana se abrió de otra forma. */
async function cuandoEsteQuieta(q: QuienCompra): Promise<boolean> {
  for (let desde: number | null = null; ; await pausa(300)) {
    if (!q.sigue() || abierta) return false;
    desde = quieta() ? (desde ?? Date.now()) : null;
    if (desde !== null && Date.now() - desde >= QUIETA_MS) return true;
  }
}

/** Lo que se ve de un depósito, en una palabra: con eso se sabe si cambió algo. */
function vioDe(c: CompraViva): { vio?: string } {
  const suyo = lugarDe(c);
  return suyo ? { vio: c.estado === "ajena" ? `${c.que}|${c.enRed}` : suyo.llego } : {};
}
/** Si esto hay que contárselo sin que lo pida. */
export function hayQueContarlo(c: CompraViva, m: MarcaDeLaCompra, ahora: number): boolean {
  if (c.estado === "listo") return c.eventos > 0;
  // La dirección que sigue esperando se abre sola la primera hora, a quien recargó sin cerrarla. Después, solo si llegó algo que no vio.
  const suyo = lugarDe(c);
  if (suyo) return c.estado === "ajena" || llegoAlgo(suyo) ? vioDe(c).vio !== m.vio : !m.cerrada && ahora - m.desde < 60 * 60_000;
  if (YA_LO_VIO.has(c.estado)) return !m.mirando;
  if (c.estado === "firmar") return false;
  return !m.cerrada && (c.estado !== "vencida" || ahora - m.desde < VENCIDA_RECIENTE_MS);
}

/** Cada cuánto se pregunta con la ventana cerrada. `null`: ya no hay nada que esperar en esta visita. */
const DE_FONDO_MS: Readonly<Record<CompraViva["estado"], number | null>> = { preparando: 10_000, esperando: 10_000, visto: 6_000, mirando: 60_000, toque: 60_000, deposito: 15_000, ajena: 60_000, vencida: null, listo: null, menos: null, firmar: null };
const SIN_RESPUESTA_MS = 15_000;
const SIN_SESION_MS = 2_000;

let vigilando = false;

/** Mira la compra anotada en este navegador hasta que haya algo que contar, y ahí la abre sola cuando la página está quieta. Nunca lanza. */
async function vigilar(q: QuienCompra): Promise<void> {
  const s = servicio();
  if (vigilando || !s) return;
  vigilando = true;
  try {
    for (;;) {
      const m = leerMarca(q.persona);
      if (!m || !q.sigue() || abierta) return;
      let espera: number | null = SIN_RESPUESTA_MS;
      // Con la sala mirando o la página escondida no hace falta saber nada.
      if (enPlenoMomento() || document.visibilityState === "hidden") espera = 1_000;
      else {
        const t = await q.token();
        const r = t ? await s.estado(t, m.orden) : null;
        if (!r) espera = SIN_SESION_MS;
        else if (!r.ok && r.motivo === "orden") return olvidarMarca(m.orden, q.persona);
        else if (r.ok) {
          const c = r.datos;
          // La pagó de otra forma, o la dejó por otra: ya no hay nada que esperar.
          if (c.estado === "ninguna") return olvidarMarca(m.orden, q.persona);
          if (hayQueContarlo(c, m, Date.now())) {
            if (!(await cuandoEsteQuieta(q)) || leerMarca(q.persona)?.orden !== m.orden) return;
            return void abrir(q, s, leido?.persona === q.persona ? leido.que : NADA, c, false).catch(() => undefined);
          }
          if (c.estado === "listo") return olvidarMarca(m.orden, q.persona);
          espera = DE_FONDO_MS[c.estado];
        }
      }
      if (espera === null) return;
      await pausa(espera);
    }
  } catch {
    /* se vuelve a mirar en la próxima visita */
  } finally {
    vigilando = false;
  }
}

let mirandoStellar: string | null = null;

/**
 * Pidió pagar por Stellar y cerró la ventana: se sigue mirando mientras la página esté abierta, y cuando llega se le muestra con la página quieta. Si
 * la cierra, el pack llega igual y lo ve al volver.
 */
async function mirarLaDeStellar(q: QuienCompra, s: ServicioDePacks, que: LoQueSeVende, { id, pack }: { id: string; pack: PackALaVenta }): Promise<void> {
  mirandoStellar = id;
  const de = (await import("./por-stellar")).ordenYPago(q);
  for (const fin = Date.now() + STELLAR_HASTA_MS; mirandoStellar === id && q.sigue() && Date.now() < fin; await pausa(STELLAR_DE_FONDO_MS)) {
    if (abierta || enPlenoMomento() || document.visibilityState === "hidden") continue;
    const r = await de.pago(id).catch(() => null);
    if (!r?.ok || !r.datos.pagada || mirandoStellar !== id) continue;
    mirandoStellar = null;
    avisarQueHay(q);
    if (await cuandoEsteQuieta(q)) void abrir(q, s, que, pagadoPorStellar(pack, Date.now()), false).catch(() => undefined);
    return;
  }
}

/**
 * Al abrir la herramienta: anota el piloto, retoma la compra que quedó en este navegador y atiende `/?sumar=1`. `consulta` es la dirección con
 * la que se abrió la página.
 */
export async function arrancarPacks(consulta: URLSearchParams, enPlenoSorteo: () => boolean): Promise<void> {
  anotarElPilotoDePacks(consulta.get("piloto"));
  if (!packsALaVista()) return;
  const retomar = (): void => {
    const q = quienCompra();
    if (q && leerMarca(q.persona)) void vigilar(q);
  };
  document.addEventListener("tinkazo:sesion", retomar);
  // Con la página de precios nueva, ese enlace ya lo atiende `main.ts`.
  if (import.meta.env.VITE_PRECIO_EMPRESA !== "1" && consulta.has("sumar")) void import("../ui/sumar-desde-un-enlace").then((m) => m.sumarDesdeUnEnlace(enPlenoSorteo)).catch(() => undefined);
  await trasLaRetoma();
  retomar();
}
