/**
 * Los packs de eventos en la herramienta (#486): cuándo se ofrecen, cómo se retoma una compra y cómo se entera la página.
 *
 * - **Se ofrece en Sumar eventos**, que ya existe: desde Tu cuenta, desde la tecla de quien se quedó sin eventos y desde `/?sumar=1#sortear`,
 *   que si hace falta pide entrar primero y vuelve acá. Solo con la bandera y si el servicio dice que está abierto para esa persona. Si no,
 *   Sumar eventos es el de siempre.
 * - **Al volver** de su banco, de recargar o de otro día, la compra se abre sola donde está. En otro aparato aparece al tocar Sumar eventos.
 * - **Nada se abre en el momento del sorteo**, ni encima de otra ventana, ni con una lista armada o mientras la persona escribe. Si el pago llega
 *   ahí, se espera callado hasta la lista siguiente (docs/ux.md, principio 9): la tecla y Tu cuenta ya lo dicen.
 *
 * Lo baja `main.ts` con `import()`, detrás del literal de `VITE_PACKS_QR`. La ventana y sus estilos bajan recién cuando se abre.
 */
import { sinGrabar } from "../ensayo-modo";
import { getLang } from "../i18n";
import { enPlenoMomento } from "../ingreso/resultado-cerrado";
import { enElMomento, hacerDeLaTecla, loQueLeQueda, seEstaArmandoLaLista } from "../ingreso/tecla";
import { olvidarElAparato, revisarAparato, tipoDeAparato } from "../llave/dispositivo";
import { configDelPortero } from "../stellar/patrocinio-config";
import { tocaronLaCuentaQueSalio } from "../ui/cuenta-tapada";
import { esCelular } from "../ui/mandar";
import { laSalaMira } from "../ui/tapa-la-sala";
import { trasLaRetoma } from "../ui/wallet-ui";
import { anotarElPilotoDePacks, packsALaVista } from "./bandera";
import { type FormaDePagar, type QueSeVe, queSeVe } from "../precios/primera-forma";
import { recordarForma, senalesDeAca } from "../precios/senales";
import { type OfertaDePacks, type PackALaVenta, type Topes, precioEn, sonSueltos } from "./contrato";
import { type MarcaDeLaCompra, anotarElEnvio, anotarLaCompra, esperabaElEnvio, leerMarca, olvidarElEnvio, olvidarMarca } from "./marca";
import { type QuienCompra, quienCompra } from "./quien";
import { type ServicioDePacks, servicioDePacks } from "./servicio";
import { type Idioma, textoDePacks } from "./textos";
import type { ComoAbre } from "./ventana";
import type { CompraViva } from "./vista";

const idioma = (): Idioma => (getLang() === "en" ? "en" : "es");
const pausa = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** Lo que está por encima de la página: con algo abierto, nada se abre solo. */
const VENTANAS = ".modal-back, .cuenta-lista, .in-ventana, dialog[open]";
/** Cuánto tiene que estar quieta la página para que una compra se abra sola. */
export const QUIETA_MS = 1_500;
/** Lo más que Sumar eventos espera a saber qué se vende antes de abrir lo de siempre, y desde cuándo se ve que está esperando. Su compra se espera más. */
export const TOPE_MS = 4_000;
export const SE_VE_QUE_CARGA_MS = 250;
/** Lo más que se espera a saber qué tiene esperándolo quien entra. */
const LO_ESPERA_MS = 2_000;
/** Cuánto vale lo que se leyó de lo que se vende. */
const MEMORIA_MS = 60_000;
/** Lo más que se espera a saber si se atienden los dólares: no atrasa lo demás. */
const DOLARES_MS = 3_000;
/** Cuánto vale que hoy no se vende nada, o que el servicio no contestó: en ese rato Sumar eventos abre en el acto. */
const NADA_MS = 30_000;
/** Los motivos que no se van solos en un momento. Los demás pueden ser que el servicio todavía no leyó algo: se pregunta otra vez. */
const CERRADO_DE_VERDAD: ReadonlySet<string> = new Set(["apagado", "venta-pausada", "altas-pausadas", "fuera-del-piloto", "tope-semanal"]);
/** Un QR que venció hace más que esto ya no se cuenta solo: la persona está en otra cosa. */
const VENCIDA_RECIENTE_MS = 60 * 60_000;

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
  /** Los eventos que le quedan de lo que compró. */
  quedan: number;
  /** Cuántos sorteos entran por día y por mes, si se sabe. */
  topes?: Topes | null;
}
const SIN_FORMAS: QueSeVe = { primera: null, otra: null, mas: false, frenada: null, deOtroPais: false };
const NADA: LoQueSeVende = { packs: [], formas: [], ve: SIN_FORMAS, segun: () => SIN_FORMAS, quedan: 0 };
/** Lo mismo, porque el servicio no contestó. */
const SIN_RESPUESTA: LoQueSeVende = { ...NADA };

let leido: { persona: string; ms: number; que: LoQueSeVende } | null = null;
/** El servicio contestó que a esa persona hoy no se le vende nada, o no contestó. */
let sinVenta: { persona: string; ms: number } | null = null;

/** Lo que esa persona puede comprar ahora, y con qué. `dolares`: si hoy se atienden por el camino de Mis dólares. */
export function loQueSeVende(o: OfertaDePacks, dolares: boolean, persona: string | null): LoQueSeVende {
  const quedan = (o.tuyos ?? []).reduce((n, t) => n + t.eventos, 0);
  if (!o.packs.length) return { ...NADA, quedan };
  // Una forma sin ningún precio no se puede pagar, diga lo que diga.
  const formas = o.formas.map((f) => ({ ...f, abierta: (f.abierta || (f.id === "dolares" && dolares)) && o.packs.some((p) => precioEn(p, f.id) !== null) }));
  const segun = (tocada: string | null): QueSeVe => queSeVe(formas, senalesDeAca(o.desde, persona, tocada));
  return { packs: o.packs, formas, ve: segun(null), segun, quedan, topes: o.topes ?? null };
}

async function leerLoQueSeVende(q: QuienCompra, s: ServicioDePacks): Promise<LoQueSeVende> {
  if (leido?.persona === q.persona && Date.now() - leido.ms < MEMORIA_MS) return leido.que;
  const [o, dolares] = await Promise.all([
    q.token().then((t) => s.oferta(t)),
    import.meta.env.VITE_COMPRA_CON_DOLARES === "1" ? conTope(import("./con-mis-dolares").then((m) => m.seAtiendeConDolares(q, () => avisarQueHay(q))), DOLARES_MS, false) : false,
  ]);
  if (!o.ok) return SIN_RESPUESTA;
  const que = loQueSeVende(o.datos, dolares, q.persona);
  // Que hoy no se venda nada se recuerda poco, y solo si no pudo ser un rato del servicio.
  sinVenta = que.ve.primera === null && (!o.datos.packs.length || (!o.datos.qr.abierto && CERRADO_DE_VERDAD.has(o.datos.qr.motivo))) ? { persona: q.persona, ms: Date.now() } : null;
  if (que.ve.primera !== null) leido = { persona: q.persona, ms: Date.now(), que };
  return que;
}

/** Los motivos con que no se sabe si tiene una compra: no es lo mismo que no tenerla. */
const SIN_SABER: ReadonlySet<string> = new Set(["sin-red", "interno", "red", "cupo-ip"]);

/** La compra que hay que mostrarle al abrir: la que sigue en marcha, o la que terminó y todavía no vio. */
async function laQueSigue(q: QuienCompra, s: ServicioDePacks): Promise<CompraViva | null | "no-se-sabe"> {
  const t = await q.token();
  const r = t ? await s.estado(t, null) : null;
  if (r && !r.ok && SIN_SABER.has(r.motivo)) return "no-se-sabe";
  if (!r?.ok || r.datos.estado === "ninguna") return null;
  const c = r.datos;
  const m = leerMarca(q.persona);
  const suya = m?.orden === c.orden ? m : null;
  if (c.estado === "listo") return suya && c.eventos > 0 ? c : null;
  // El precio que miró y no siguió no es una compra en marcha.
  if (c.estado === "firmar") return null;
  if (c.estado === "vencida" && c.devuelta) return suya && suya.vio !== "devuelta" ? c : null;
  if (c.estado === "vencida" || c.estado === "menos") return suya && Date.now() - suya.desde < VENCIDA_RECIENTE_MS ? c : null;
  return c;
}

/* ------------------------------------------------------------ la ventana */

let abierta = false;
let abriendo: Promise<boolean | null> | null = null;

/** Comprar un pack desde adentro de esto. Si no corresponde, o trae un cupón, sigue Sumar eventos de siempre: ningún botón queda sin hacer nada. */
async function comprarOLoDeSiempre(q: QuienCompra, elegido?: string): Promise<void> {
  if ((await comprarUnPack(elegido)) !== null || enPlenoMomento() || !q.sigue()) return;
  yaSePregunto();
  if (q.propia) return hacerDeLaTecla("abrir-sumar");
  await import("../ui/cuenta-lista-flujo").then((m) => m.abrirSumarSorteos({ desde: "cuenta" })).catch(() => undefined);
}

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

/** Lo que, visto una vez, no se abre solo de nuevo mientras siga igual. */
const loQueVio = (c: CompraViva): MarcaDeLaCompra["vio"] => (c.estado === "mirando" || c.estado === "toque" ? c.estado : c.estado === "vencida" && c.devuelta ? "devuelta" : null);

/** Por el camino de siempre hoy se pueden pedir eventos sin pagar: a quien no le queda ninguno se le dice. */
const sePidenEventos = (q: QuienCompra): boolean => (import.meta.env.VITE_PEDIR_EVENTOS === "1" || !!import.meta.env.VITE_WHATSAPP_EVENTOS) && (!q.propia || loQueLeQueda(q.persona) === 0);

async function laLlaveDeLaPagina() {
  const [ls] = await Promise.all([import("../ui/llave-sello"), import("../llave/carga").then((m) => m.cargarLlave())]);
  return { lp: ls.laLlave(), acciones: ls.accionesSinLista(document.getElementById("btn-freeze")) };
}

/** Prepara este aparato con la pantalla de siempre, que dice para qué, y vuelve al mismo pack. */
async function prepararParaPagar(q: QuienCompra, producto: string): Promise<void> {
  const { lp, acciones } = await laLlaveDeLaPagina();
  if (enPlenoMomento()) return;
  const compu = tipoDeAparato(navigator.userAgent, navigator.maxTouchPoints) === "compu";
  lp?.abrirAparato({ ...acciones, para: { titulo: textoDePacks(compu ? "prepararCompu" : "prepararCelular", idioma()), linea: textoDePacks(compu ? "tuyaCompu" : "tuyoCelular", idioma()) }, alQuedarListo: () => void comprarOLoDeSiempre(q, producto) });
}

/** Con qué se abre, además de lo que se vende: lo que tocó Usarlos, o que no se pudo ver su compra. */
type Mas = Pick<ComoAbre, "usar" | "sinVer">;

/** `true`: ya tiene su pack. `false`: la cerró. `null`: quiere sumar de otra forma. */
async function abrir(q: QuienCompra, s: ServicioDePacks, que: LoQueSeVende, compra: CompraViva | null, cupon: boolean, elegido?: string, sigue: () => boolean = () => true, mas: Mas = {}): Promise<boolean | null> {
  const m = await import("./ventana");
  if (abierta || enPlenoMomento() || !q.sigue() || !sigue()) return false;
  abierta = true;
  const r = await m
    .abrirVentanaDePacks(
      { ...que, ...mas, compra, cupon, elegido, pedir: cupon && sePidenEventos(q) },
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
        yaNoSigue: (orden) => olvidarMarca(orden, q.persona),
      },
    )
    .finally(() => (abierta = false));
  const c = r.compra;
  if (c && c.estado !== "listo") {
    if (r.fin !== "momento") anotarLaCompra(c.orden, q.persona, { cerrada: true, vio: loQueVio(c) });
    void vigilar(q);
  } else if (!c && compra?.estado === "firmar" && r.fin !== "momento") anotarLaCompra(compra.orden, q.persona, { cerrada: true, vio: "firmar" });
  switch (r.fin) {
    case "armar":
      if (location.hash !== "#sortear") location.hash = "#sortear";
      return true;
    case "cupon":
      return null;
    case "aparato":
      void prepararParaPagar(q, r.producto).catch((e: unknown) => console.warn("[tinkazo] no se pudo preparar el aparato", e));
      return false;
    case "app":
      void laLlaveDeLaPagina().then(({ lp, acciones }) => lp?.mostrarFallo("F2a", acciones)).catch(() => undefined);
      return false;
    case "mandar":
      void import("./lo-que-quedo").then((x) => x.abrirMandar(q, s, () => (leido = null), c?.estado === "toque" ? c.producto : null, undefined, c?.sueltos)).catch(() => undefined);
      return false;
    case "otra-vez":
      // Cuando este pedido ya terminó: antes, el nuevo sería el mismo.
      setTimeout(() => void comprarOLoDeSiempre(q), 0);
      return false;
    case "dolares":
      if (import.meta.env.VITE_COMPRA_CON_DOLARES === "1" && r.pack && !enPlenoMomento()) {
        const d = await import("./con-mis-dolares");
        const pago = await d.comprarConDolares(r.pack, q, () => avisarQueHay(q), () => {
          leido = null;
          // Cuando este pedido ya terminó: antes, el nuevo sería el mismo, y no se abriría nada.
          setTimeout(() => void comprarOLoDeSiempre(q), 0);
        });
        if (pago) recordarForma("dolares", q.persona);
        return pago;
      }
      return false;
    default:
      return c?.estado === "listo";
  }
}

/** Un pack se gasta solo cerrando con la huella: a la cuenta de Google o de correo de siempre no se le ofrece, y Sumar eventos abre en el acto. */
const puedeComprar = (q: QuienCompra): boolean => q.propia;

/** Si tarda, se ve que está esperando. `fin` la saca, y dice si la persona la cerró antes. `alCerrar`: la cerró ahora. */
function seVeSiTarda(alCerrar: () => void): { fin: () => boolean } {
  let hoja: import("./cargando").Cargando | null = null;
  let termino = false;
  const reloj = setTimeout(
    () =>
      void import("./cargando")
        .then((m) => void (!termino && sePuedeAbrir() && (hoja = m.mostrarQueCarga(idioma(), alCerrar))))
        .catch(() => undefined),
    SE_VE_QUE_CARGA_MS,
  );
  return {
    fin() {
      termino = true;
      clearTimeout(reloj);
      const laCerro = hoja?.cerrada() === true;
      hoja?.cerrar();
      return laCerro;
    },
  };
}

/** Quien llama ya preguntó y acá no corresponde: el próximo pedido pasa de largo, sin preguntar otra vez. */
let deLargo = false;
export function yaSePregunto(): void {
  deLargo = true;
  setTimeout(() => (deLargo = false), 2_000);
}

/** Si ahora se puede abrir algo por un toque: no hay un sorteo en marcha y la cuenta sigue adentro. */
const sePuedeAbrir = (): boolean => !abierta && !enPlenoMomento() && !tocaronLaCuentaQueSalio();

/**
 * Sumar eventos con un pack. `null` si acá no corresponde (la bandera, quien está adentro, el servicio cerrado) o si la persona quiere usar un
 * cupón: quien llama sigue como siempre. `false` también si empezó un sorteo: ahí no se abre nada. Dos toques son uno. `elegido`: vuelve con ese
 * pack, sin elegir otra vez. `vale`: para quien llegó por un enlace y no tocó nada acá. Se mira justo antes de abrir, y si dice que no, no se abre.
 * Nunca lanza.
 */
export function comprarUnPack(elegido?: string, vale?: () => boolean): Promise<boolean | null> {
  if (deLargo && !vale) {
    deLargo = false;
    return Promise.resolve(null);
  }
  if (abriendo) return abriendo;
  let carga: ReturnType<typeof seVeSiTarda> | null = null;
  /** Este pedido ya no es el de ahora: el toque que sigue empieza otro. */
  const soltar = (): void => void (abriendo === este && (abriendo = null));
  const este = (async () => {
    if (!packsALaVista()) return null;
    if (!sePuedeAbrir()) return false;
    const q = quienCompra();
    const s = servicio();
    if (!q || !s || !puedeComprar(q)) return null;
    // Recién dijo que hoy no se vende, y no hay ninguna compra anotada acá: lo de siempre abre en el acto.
    if (sinVenta?.persona === q.persona && Date.now() - sinVenta.ms < NADA_MS && !leerMarca(q.persona)) return null;
    if (!vale) carga = seVeSiTarda(() => soltar());
    const suCompra = laQueSigue(q, s).catch((): "no-se-sabe" => "no-se-sabe");
    const que = await conTope(leerLoQueSeVende(q, s), TOPE_MS, SIN_RESPUESTA);
    // Su compra se espera todo el plazo del servicio: abrir antes sería ofrecerle pagar otra vez. Si tampoco contestó qué se vende, y acá no hay ninguna
    // anotada, el servicio está caído: no se espera más.
    const compra = que === SIN_RESPUESTA && !leerMarca(q.persona) ? await conTope(suCompra, 0, "no-se-sabe") : await suCompra;
    // El toque que sigue, en este rato, abre lo de siempre en el acto.
    if (que === SIN_RESPUESTA && (compra === null || compra === "no-se-sabe") && !leerMarca(q.persona)) sinVenta = { persona: q.persona, ms: Date.now() };
    if (carga?.fin()) return false;
    // Mientras se preguntaba empezó un sorteo, salió, o se abrió otra cosa: no va nada encima.
    if (!sePuedeAbrir() || !q.sigue()) return false;
    if (compra === "no-se-sabe") return leerMarca(q.persona) || que.ve.primera !== null ? abrir(q, s, que, null, true, undefined, vale, { sinVer: true }) : null;
    // Ya eligió: la compra vieja que venció no le cambia el camino.
    const sigue = elegido !== undefined && compra?.estado === "vencida" ? null : compra;
    return sigue || que.ve.primera !== null ? abrir(q, s, que, sigue, true, sigue ? undefined : elegido, vale) : null;
  })()
    .catch((e: unknown) => {
      console.warn("[tinkazo] no se pudo abrir la compra del pack", e);
      return null;
    })
    .finally(() => {
      carga?.fin();
      soltar();
    });
  abriendo = este;
  return este;
}

/** Usarlos: paga ese pack con lo que tiene en su cuenta. Anda también con el QR cerrado, así que no pregunta qué se ofrece. Nunca lanza. */
async function usarLoQueTiene(q: QuienCompra, producto: string, tiene: number): Promise<void> {
  const s = servicio();
  if (!s || !sePuedeAbrir()) return;
  try {
    const que = await conTope(leerLoQueSeVende(q, s), SE_VE_QUE_CARGA_MS, NADA);
    await abrir(q, s, que, null, false, undefined, undefined, { usar: { producto, tiene } });
  } catch (e) {
    console.warn("[tinkazo] no se pudo abrir la compra del pack", e);
  }
}

/**
 * Los sorteos de packs que alguien tiene sin usar, para decírselos cuando entra desde un aparato sin preparar: se gastan solo con la huella. Null si no
 * tiene, o si no se supo enseguida. Nunca lanza.
 */
export async function loQueLoEspera(): Promise<{ titulo: string; linea: string } | null> {
  const q = packsALaVista() ? quienCompra() : null;
  const s = q?.propia ? servicio() : null;
  const t = s ? await conTope(q?.token() ?? Promise.resolve(null), LO_ESPERA_MS, null) : null;
  const r = s && t ? await conTope(s.oferta(t), LO_ESPERA_MS, null) : null;
  const suyos = r?.ok ? (r.datos.tuyos ?? []) : [];
  const n = suyos.reduce((m, x) => m + x.sorteos, 0);
  if (n === 0) return null;
  const compu = tipoDeAparato(navigator.userAgent, navigator.maxTouchPoints) === "compu";
  return { titulo: textoDePacks(n === 1 ? "esperandoUno" : "esperandoT", idioma(), { n: String(n) }), linea: textoDePacks(compu ? "esperandoCompu" : "esperandoCelular", idioma()) };
}

/** Lo que dice el botón de Tu cuenta: Sumar eventos, Ver mi compra si hay una en marcha, o null si no va ninguno. Nunca lanza. */
export async function botonDeTuCuenta(): Promise<string | null> {
  const q = packsALaVista() ? quienCompra() : null;
  const s = q ? servicio() : null;
  if (!q || !s || !puedeComprar(q)) return null;
  const [que, compra] = await Promise.all([leerLoQueSeVende(q, s).catch(() => NADA), laQueSigue(q, s).catch(() => null)]);
  // Sin saberlo no se promete ninguna compra: al tocar se vuelve a mirar.
  return compra !== null && compra !== "no-se-sabe" ? textoDePacks("verMiCompra", idioma()) : que.ve.primera !== null ? textoDePacks("sumar", idioma(), {}, que.packs.every(sonSueltos)) : null;
}

/** La línea de Tu cuenta con lo que le quedó de un pago o con lo que se está mandando, o null si no hay nada. `al` cierra Tu cuenta y sigue. Nunca lanza. */
export async function loQueQuedoEnTuCuenta(al: (f: () => void) => void): Promise<HTMLElement | null> {
  const q = packsALaVista() ? quienCompra() : null;
  const s = q?.propia ? servicio() : null;
  const t = s ? await q?.token() : null;
  const r = s && t ? await s.cuenta(t) : null;
  if (!q || !s || !r?.ok) return null;
  const { hay, salida } = r.datos;
  const llego = salida?.estado === "listo" && esperabaElEnvio(salida.id);
  if (!hay && salida?.estado !== "cobrando" && !llego) return null;
  if (salida?.estado === "cobrando") anotarElEnvio(salida.id);
  else if (!hay) olvidarElEnvio();
  const m = await import("./lo-que-quedo");
  return m.lineaDeLoQueQuedo(r.datos, idioma(), {
    usarlos: () =>
      al(() => {
        const para = r.datos.espera === null ? r.datos.alcanza[0] : undefined;
        void (para === undefined ? comprarOLoDeSiempre(q, r.datos.espera ?? undefined) : usarLoQueTiene(q, para, r.datos.saldo));
      }),
    mandarlos: () => al(() => void m.abrirMandar(q, s, () => (leido = null), r.datos.espera, undefined, r.datos.sueltos)),
  });
}

/* ------------------------------------------------------------ de fondo */

/** La página no está en nada: tampoco con una lista armada, que quizá está por sortearse, ni en el stand o el ensayo, que son delante de gente. */
const quieta = (): boolean => !sinGrabar() && document.visibilityState !== "hidden" && document.body.dataset.vista === "app" && document.querySelector(VENTANAS) === null && !seEstaArmandoLaLista() && !enElMomento() && !laSalaMira();

/** Espera a que la página lleve un rato quieta. `false` si en el medio cambió quién está adentro o la ventana se abrió de otra forma. */
async function cuandoEsteQuieta(q: QuienCompra): Promise<boolean> {
  for (let desde: number | null = null; ; await pausa(300)) {
    if (!q.sigue() || abierta) return false;
    desde = quieta() ? (desde ?? Date.now()) : null;
    if (desde !== null && Date.now() - desde >= QUIETA_MS) return true;
  }
}

/** Si esto hay que contárselo sin que lo pida. */
export function hayQueContarlo(c: CompraViva, m: MarcaDeLaCompra, ahora: number): boolean {
  if (c.estado === "listo") return c.eventos > 0;
  // Esperaba su QR y el precio se movió: falta otro toque. Lo que solo miró no se cuenta.
  if (c.estado === "firmar") return c.otraVez && m.vio !== "firmar";
  const esto = loQueVio(c);
  if (esto) return m.vio !== esto;
  return !m.cerrada && (c.estado !== "vencida" || ahora - m.desde < VENCIDA_RECIENTE_MS);
}

/** Cada cuánto se pregunta con la ventana cerrada. `null`: ya no hay nada que esperar en esta visita. */
const DE_FONDO_MS: Readonly<Record<CompraViva["estado"], number | null>> = { preparando: 10_000, esperando: 10_000, visto: 6_000, mirando: 60_000, toque: 60_000, vencida: null, listo: null, menos: null, firmar: null };
const VENCIDA_QUE_FALTA_MS = 30_000;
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
        // Se cerró en otro lado: no hay nada más que seguir.
        else if ((!r.ok && r.motivo === "orden") || (r.ok && r.datos.estado === "ninguna")) return olvidarMarca(m.orden, q.persona);
        else if (r.ok && r.datos.estado !== "ninguna") {
          const c = r.datos;
          if (hayQueContarlo(c, m, Date.now())) {
            // Con la lista armada la ventana espera, pero la tecla ya puede decir que tiene con qué sellar.
            if (c.estado === "listo" && seEstaArmandoLaLista()) avisarQueHay(q);
            // Lo que pesa baja antes, y se mira otra vez justo al abrir: mientras bajaba pudo ponerse con otra cosa.
            await import("./ventana");
            // Con los packs a mano: si lo que llegó no alcanza, o venció, puede elegir otro.
            const que = c.estado === "listo" ? NADA : await conTope(leerLoQueSeVende(q, s), TOPE_MS, NADA);
            if (!(await cuandoEsteQuieta(q)) || leerMarca(q.persona)?.orden !== m.orden) return;
            let yaNo = false;
            const sigue = (): boolean => quieta() || !(yaNo = true);
            void abrir(q, s, que, c, false, undefined, sigue)
              .then(() => (yaNo ? vigilar(q) : undefined))
              .catch(() => undefined);
            return;
          }
          if (c.estado === "listo") return olvidarMarca(m.orden, q.persona);
          // Si la pagó sobre la hora falta un toque, y nada más se lo va a decir acá.
          espera = c.estado === "vencida" && c.falta && Date.now() - m.desde < VENCIDA_RECIENTE_MS ? VENCIDA_QUE_FALTA_MS : DE_FONDO_MS[c.estado];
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
