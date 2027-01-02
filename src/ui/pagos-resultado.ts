import { roundTime } from "../protocol/quicknet";
import { app } from "../state";
import { sinGrabar } from "../ensayo-modo";
import { getLang, onLangChange, textos } from "../idioma";
import { network } from "../stellar/config";
import {
  activoDePagos,
  cuentasDescartadasDe,
  cuentasQuePagan,
  esDireccionG,
  pagosActivos,
} from "../stellar/pagos";
import { crearLectorDePagos } from "../stellar/pagos-red";
import { hayCuentas, montarGanadores, type FilaPagable, type ManejadorDePagar, type PanelDeGanadores } from "./panel-ganadores";
import { pagarPremioEn } from "./pagar-premio";
import { currentSession, entrar } from "./wallet-ui";
import { laCuentaYaSalio, tocaronLaCuentaQueSalio } from "./cuenta-tapada";
import { esSesionPropia, hacerDeLaTecla } from "../ingreso/tecla";
import { textoDelIngreso } from "../ingreso/textos";
import { loDeAntes } from "../ingreso/las-de-antes";
import { numeroEnLaV2 } from "../sorteo-clave";
import { CAMBIO_QUIEN_NO_ESTA, mirarLosPagos, noEsta } from "./quien-no-esta";
import { deVisitaEnLosDolares, esLaRetomadaParaPagar, hayLaQuePaga, retomarLaQuePaga, volverALaPropia } from "./cuenta-que-paga";

/**
 * El panel de ganadores en la pantalla del resultado, para quien organiza.
 *
 * Solo con la bandera prendida, con un sorteo anclado (el número del sorteo va en la nota del pago) y cuando entre los
 * ganadores hay cuentas de Stellar: con una lista de nombres no hay a quién pagarle desde acá. Con una cuenta abierta,
 * cada fila con cuenta trae "Pagar premio"; sin ella, el panel solo muestra el estado, como en el comprobante.
 */

/** Un solo lector para la página: lo que ya se leyó no se vuelve a pedir enseguida. */
const lector = crearLectorDePagos();

/**
 * La cuenta de quien ganó en un puesto, releída de la lista sellada en este momento (`app.frozen` y `app.drawn`): nunca de
 * lo que quedó pintado en la pantalla ni de un campo que se pueda editar. Es `null` si el sorteo que está en la página ya
 * no es el de `raffleId`, si el puesto no existe o si lo que dice la lista en ese puesto no es una cuenta de Stellar.
 */
export function destinoDeLaLista(raffleId: string, puesto: number): string | null {
  const { frozen, drawn } = app;
  const numero = numeroEnLaV2(frozen);
  if (!frozen || !drawn || numero === undefined || String(numero) !== raffleId) return null;
  const indice = drawn.winners[puesto];
  if (indice === undefined) return null;
  const entrada = frozen.names[indice];
  return typeof entrada === "string" && esDireccionG(entrada) ? entrada : null;
}

/** El panel a la vista, y de qué resultado es. */
let elPanel: { drawn: typeof app.drawn; panel: PanelDeGanadores } | null = null;
/** Los puestos con cuenta de ese resultado que todavía no tienen su pago. Uno en duda, o que no se pudo mirar, cuenta como que falta. */
export function puestosSinPagar(frozen: NonNullable<typeof app.frozen>, drawn: NonNullable<typeof app.drawn>): number[] {
  const panel = elPanel?.drawn === drawn ? elPanel.panel : null;
  const falta = (i: number, k: number): boolean => esDireccionG(frozen.names[i] ?? "") && !noEsta(k) && drawn.pagos?.[k] !== "pagado" && panel?.pagado(k) !== true;
  return drawn.winners.flatMap((i, k) => (falta(i, k) ? [k] : []));
}
// Y al revés: un premio con su pago no se sortea de nuevo.
mirarLosPagos((k) => elPanel !== null && elPanel.drawn === app.drawn && elPanel.panel.conPago(k));
/**
 * Anota en el resultado qué premios tienen su pago. Uno pagado queda para siempre: los pagos no se deshacen, y sin la cuenta que lo pagó
 * adentro el panel no lo reconoce. Uno en duda, hasta que la red contesta que no está.
 */
function anotarLosPagos(drawn: NonNullable<typeof app.drawn>, panel: PanelDeGanadores): void {
  const estados = panel.estados(), antes = drawn.pagos ?? {}, van: NonNullable<typeof drawn.pagos> = {};
  drawn.winners.forEach((_, k) => {
    const como = estados.get(k)?.tipo;
    if (panel.pagado(k) || antes[k] === "pagado") van[k] = "pagado";
    else if (panel.conPago(k) || (antes[k] && (como === "cargando" || como === "sin-consulta"))) van[k] = "en-duda";
  });
  if (Object.keys(van).length) drawn.pagos = van;
  else delete drawn.pagos;
}
/**
 * El premio de quien no está se sortea de nuevo, y pagarlo acá sería pagarlo dos veces. Sin nadie más a quien pagarle, el panel no se ve.
 * Cuando un premio pasa a tener su pago, o deja de tenerlo, su No está cambia en toda la página.
 */
const sinQuienesNoEstan = (caja: HTMLElement): { fuera: (puesto: number) => boolean; alRepasar: (quedan: boolean) => void } => {
  const { drawn } = app;
  const cuales = (): string => Object.keys(drawn?.pagos ?? {}).join();
  let conSuPago = cuales();
  return {
    fuera: (puesto) => app.drawn === drawn && noEsta(puesto),
    alRepasar: (quedan) => {
      if (app.drawn !== drawn || !drawn) return;
      caja.style.display = quedan ? "block" : "none";
      if (elPanel?.drawn === drawn) anotarLosPagos(drawn, elPanel.panel);
      const son = cuales();
      if (son === conSuPago) return;
      conSuPago = son;
      document.dispatchEvent(new CustomEvent(CAMBIO_QUIEN_NO_ESTA, { detail: drawn }));
    },
  };
};
/**
 * Marcaron que alguien no está, o apareció: su fila sale del panel, o vuelve. El panel no se arma de nuevo: otra fila puede tener el pago
 * abierto, con su monto escrito, o estar pagando.
 */
export function mirarQuienesNoEstan(): void {
  if (elPanel && elPanel.drawn === app.drawn) elPanel.panel.repasar();
}

export function mostrarPagosDelResultado(): void {
  // El panel de la sesión propia de antes no sigue debajo del nuevo: suelta sus filas y la cuenta que paga.
  if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto")) soltarElPanelPropio?.();
  dejarDeEsperarLaEntrada?.();
  const caja = document.getElementById("pagos-box");
  const { frozen, drawn } = app;
  if (!caja || !pagosActivos() || sinGrabar() || !frozen || !drawn) return;
  // El número va en la nota del pago. Una tanda de un evento de la v3 no lo tiene: sus premios no se pagan desde acá.
  const numero = numeroEnLaV2(frozen);
  if (numero === undefined) return;
  const entradas = drawn.winners.map((i) => frozen.names[i] ?? "");
  if (!hayCuentas(entradas)) return;

  // Con el ingreso propio, una sesión sin cuenta que pague: su panel, sin Pagar premio.
  if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && esSesionPropia(currentSession())) {
    pagosConLaSesionPropia(caja);
    return;
  }
  const raffleId = String(numero);
  const sesion = currentSession();
  // Valen los pagos de la cuenta con que se selló (la que está abierta) y de las cuentas de evento configuradas.
  const pagadoras = new Set<string>(cuentasQuePagan());
  if (sesion && esDireccionG(sesion.address)) pagadoras.add(sesion.address);
  // La ronda nace en un instante fijo y público: de ahí se cuentan los 7 días.
  const sorteoEn = roundTime(drawn.beacon.round);
  const activo = activoDePagos(network.name);
  const desde = sorteoEn - 600;

  const destinoDe = (puesto: number): string | null => destinoDeLaLista(raffleId, puesto);
  // Con la cuenta de quien ya salió en otra pestaña no se paga nada (#718): el panel muestra el estado y dice cómo seguir.
  const yaSalio = (import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && sesion !== null && laCuentaYaSalio();
  caja.style.display = "block";
  const panel = montarGanadores(caja, {
    ...sinQuienesNoEstan(caja),
    red: network.name,
    raffleId,
    premio: frozen.prize,
    activo,
    ganadores: drawn.winners.map((i, puesto) => ({ puesto, entrada: frozen.names[i] ?? "" })),
    sorteoEn,
    desde,
    pagadoras,
    lector,
    ...(sesion && !yaSalio ? { pagar: pagarPremioEn({ red: network.name, raffleId, premio: frozen.prize, activo, pagadoras, desde, destinoDe, faltan: () => puestosSinPagar(frozen, drawn) }) } : {}),
  });
  elPanel = { drawn, panel };
  // Un typo en la lista de cuentas que pagan no se paga solo: si la bandera está prendida y la
  // configuración trae algo que no es una dirección, se dice en el panel (montarGanadores rellena
  // la caja: el aviso va después, para que no lo borre). Avisa también cuando se descarta solo una de varias.
  if (cuentasDescartadasDe() > 0) {
    const ninguna = cuentasQuePagan().length === 0;
    const aviso = document.createElement("p");
    aviso.dataset.pagos = ninguna ? "sin-cuentas" : "cuentas-descartadas";
    const texto = textos(getLang())[ninguna ? "pgSinCuentas" : "pgCuentasDescartadas"];
    aviso.textContent = typeof texto === "string" ? texto : "";
    caja.append(aviso);
  }
  if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && yaSalio) caja.append(comoPagarSiYaSalio(drawn));
}

/** Deja de esperar a que alguien entre para pagar (`comoPagarSiYaSalio`): el panel se vuelve a pintar, o ya es de otro sorteo. */
let dejarDeEsperarLaEntrada: (() => void) | null = null;

/**
 * Cómo pagar cuando la cuenta con que se sorteó ya salió en otra pestaña (#718): una línea debajo del panel, con el botón que la vuelve a
 * abrir. La página la suelta sola con el resultado cerrado. Si la tocan antes, contesta qué hacer (`tocaronLaCuentaQueSalio`). Cuando
 * alguien entra, con el mismo sorteo en la página, el panel se vuelve a pintar para esa cuenta, sin recargar. Solo detrás del literal de
 * `VITE_INGRESO_PROPIO`.
 */
function comoPagarSiYaSalio(drawn: NonNullable<typeof app.drawn>): HTMLParagraphElement {
  const aviso = document.createElement("p");
  aviso.dataset.pagos = "cuenta-cerrada";
  const texto = document.createTextNode("");
  const seguir = document.createElement("button");
  seguir.type = "button";
  seguir.className = "ghost mini";
  seguir.addEventListener("click", () => {
    if (!tocaronLaCuentaQueSalio()) void entrar({ soloGoogle: true });
  });
  aviso.append(texto, " ", seguir);
  const escribir = (): void => {
    const idioma = getLang() === "en" ? "en" : "es";
    texto.data = textoDelIngreso("inPagarConTuCuenta", idioma);
    seguir.textContent = textoDelIngreso("inAbrirTuCuenta", idioma);
  };
  escribir();
  reescribirConElIdioma(escribir);
  const alEntrar = (): void => {
    if (app.drawn !== drawn) return dejar();
    // Todavía es la cuenta que salió, o la página recién la soltó: la línea sigue.
    if (currentSession() === null || laCuentaYaSalio()) return;
    mostrarPagosDelResultado();
  };
  const dejar = (): void => {
    document.removeEventListener("tinkazo:sesion", alEntrar);
    if (reescribirElPanelPropio === escribir) reescribirElPanelPropio = null;
    dejarDeEsperarLaEntrada = null;
  };
  document.addEventListener("tinkazo:sesion", alEntrar);
  dejarDeEsperarLaEntrada = dejar;
  return aviso;
}

/**
 * Lo más que una fila espera a que vuelva la cuenta que paga (#647). Pasado esto dice qué pasó, con Probar de nuevo y el botón que
 * abre la cuenta: nunca se queda en Un momento sin salida. Si la cuenta vuelve después y la fila sigue con ese aviso, abre su pago
 * igual, sin otro toque. Si ya nadie la espera (la fila se cerró o se eligió otra cuenta), no se pone. Probar de nuevo la vuelve a
 * esperar (la misma retoma si sigue en curso, o una nueva).
 */
export const TOPE_DE_LA_QUE_PAGA_MS = 8_000;

/** Lo que espera a que entre la cuenta que paga, del panel de la sesión propia pintado por última vez. */
let alEntrarLaQuePaga: (() => void) | null = null;

/** Suelta el panel de la sesión propia pintado por última vez: sus filas, lo que oye y la cuenta que paga. */
let soltarElPanelPropio: (() => void) | null = null;

/** Vuelve a escribir, en el idioma nuevo, las líneas que el panel a la vista escribió por su cuenta. */
let reescribirElPanelPropio: (() => void) | null = null;
let oyendoElIdioma = false;
function reescribirConElIdioma(f: () => void): void {
  reescribirElPanelPropio = f;
  if (oyendoElIdioma) return;
  oyendoElIdioma = true;
  onLangChange(() => reescribirElPanelPropio?.());
}

/**
 * El panel con la sesión del ingreso propio (#557): esa sesión no tiene una cuenta que pague. Muestra el estado de cada ganador y
 * reconoce como suyos los pagos de sus cuentas de antes.
 *
 * - Si en este navegador quedó guardada la cuenta de Google del proveedor y la persona tiene cuentas de antes, cada fila trae Pagar
 *   premio, como antes de la bandera: el toque retoma esa cuenta sin ninguna ventana (`cuenta-que-paga.ts`), solo si es una de sus
 *   cuentas de antes, y abre el pago ahí mismo. Si no se puede, la fila dice cómo seguir, con el botón que abre la cuenta.
 * - Si no, debajo dice cómo seguir, con un botón que abre la cuenta para pagar (la misma puerta que la tecla). Cuando esa cuenta entra,
 *   con el mismo sorteo en la página, el panel se vuelve a pintar con Pagar premio, sin recargar.
 * - La retoma es una sola para todas las filas: un toque en otra fila mientras tanto dice Un momento y espera su turno. Si tarda más
 *   que `TOPE_DE_LA_QUE_PAGA_MS`, la fila lo dice, con Probar de nuevo y el botón que abre la cuenta. Si la cuenta llega igual con
 *   ese aviso a la vista, la fila abre su pago.
 * - Pagado el premio, o cerrado el pago sin pagar, y sin otra fila pagando, la página vuelve sola a la sesión propia (`volverALaPropia`),
 *   con el resultado a la vista (#647). Un pago que se está mandando o que quedó en duda sigue con la cuenta que paga, aunque se cierre
 *   su formulario: puede volver Pagar, y la fila no dice Pendiente por no poder mirarlo.
 * - Cuando el panel sale de la página (el premio siguiente vacía la caja, o se pinta otro), suelta todas sus filas y la página vuelve
 *   a la sesión propia: el sorteo siguiente nunca se sella con la cuenta que se retomó para pagar.
 * - Si en la página entra la sesión propia de otra persona, el panel se vuelve a pintar para ella: sus cuentas de antes no son las de
 *   quien estaba.
 *
 * Es el resultado: el momento del sorteo ya terminó. Solo detrás del literal de `VITE_INGRESO_PROPIO`.
 */
function pagosConLaSesionPropia(caja: HTMLElement): void {
  const { frozen, drawn } = app;
  const sesion = currentSession();
  const raffleId = numeroEnLaV2(frozen);
  if (!frozen || !drawn || raffleId === undefined || !sesion) return;
  if (alEntrarLaQuePaga) document.removeEventListener("tinkazo:sesion", alEntrarLaQuePaga);
  const persona = sesion.address;
  /**
   * Las filas que pasaron el tope y siguen con su aviso de que la cuenta tarda: si la retoma vuelve igual con la cuenta, abren su pago
   * (`abrir`). Una fila que se cerró, o en la que se tocó otra cosa, ya no está.
   */
  const tardando = new Map<HTMLElement, { aviso: HTMLElement; abrir: (cuenta: string) => void }>();
  const lasQueTardan = (): { aviso: HTMLElement; abrir: (cuenta: string) => void }[] => {
    for (const [c, t] of tardando) if (c.firstElementChild !== t.aviso) tardando.delete(c);
    return [...tardando.values()];
  };
  const alEntrar = (): void => {
    const ahora = currentSession();
    const mismo = numeroEnLaV2(app.frozen) === raffleId && app.drawn === drawn;
    if (mismo && (!ahora || esSesionPropia(ahora))) return;
    // La cuenta de los dólares está de visita (#725): no vino a pagar premios. El panel queda como está, y la visita vuelve sola.
    if (import.meta.env.VITE_COMPRA_CON_DOLARES === "1" && mismo && deVisitaEnLosDolares()) return;
    // La cuenta retomada que llega tarde para las filas que tardaron: la abren ellas, sin volver a pintar el panel.
    if (mismo && ahora && esLaRetomadaParaPagar(ahora.address) && lasQueTardan().length > 0) return;
    document.removeEventListener("tinkazo:sesion", alEntrar);
    if (alEntrarLaQuePaga === alEntrar) alEntrarLaQuePaga = null;
    if (mismo) mostrarPagosDelResultado();
  };
  alEntrarLaQuePaga = alEntrar;
  document.addEventListener("tinkazo:sesion", alEntrar);
  const deAntes = loDeAntes(persona).cuentas;
  const pagadoras = new Set<string>(cuentasQuePagan());
  for (const g of deAntes) pagadoras.add(g);
  const sorteoEn = roundTime(drawn.beacon.round);
  const activo = activoDePagos(network.name);
  const desde = sorteoEn - 600;
  const conLaGuardada = deAntes.length > 0 && hayLaQuePaga();
  const idioma = (): "es" | "en" => (getLang() === "en" ? "en" : "es");
  /** Lo que el panel escribió fuera de lo que pinta el panel de ganadores: al cambiar de idioma se vuelve a escribir, si sigue a la vista. */
  const escritas = new Map<HTMLElement, () => void>();
  const escribir = <T extends HTMLElement>(el: T, f: () => void): T => {
    f();
    escritas.set(el, f);
    return el;
  };
  const reescribir = (): void => {
    for (const [el, f] of escritas) {
      if (el.isConnected) f();
      else escritas.delete(el);
    }
  };
  reescribirConElIdioma(reescribir);
  /**
   * La línea que dice cómo seguir, con el botón que abre la cuenta para pagar. En una fila, `alTocar` abre su pago si la cuenta que paga
   * ya está en la página.
   */
  const comoSeguir = (alTocar: () => void = () => hacerDeLaTecla("abrir-proveedor")): HTMLParagraphElement => {
    const aviso = document.createElement("p");
    aviso.dataset.pagos = "sesion-propia";
    const texto = document.createTextNode("");
    const seguir = document.createElement("button");
    seguir.type = "button";
    seguir.className = "ghost mini";
    seguir.addEventListener("click", alTocar);
    aviso.append(texto, " ", seguir);
    return escribir(aviso, () => {
      texto.data = textoDelIngreso("inPagarConTuCuenta", idioma());
      seguir.textContent = textoDelIngreso("inAbrirTuCuenta", idioma());
    });
  };

  /** El pago de verdad, una vez retomada la cuenta que paga. Queda para los toques siguientes, con lo que ya sabe de cada fila. */
  let real: ManejadorDePagar | null = null;
  /** La retoma en curso, una sola para todas las filas. */
  let enCurso: Promise<string | null> | null = null;
  /** Las filas que esperan la retoma, cada una con su Un momento. */
  const esperando = new Set<HTMLElement>();
  /** Las filas con el pago abierto con la cuenta que paga. Sin ninguna (ni esperando), la página vuelve a la sesión propia. */
  const pagando = new Map<HTMLElement, FilaPagable>();
  const vigiladas = new WeakSet<HTMLElement>();
  const esElMismo = (): boolean => numeroEnLaV2(app.frozen) === raffleId && app.drawn === drawn;
  /** El panel ya salió de la página (`soltarTodo`): lo que llegue tarde no toca nada. */
  let suelto = false;
  /**
   * El panel vuelve a oír la cuenta que entra, también después de haber abierto un pago: con Elegir mi cuenta de Google se pinta con
   * Pagar premio. Un panel que ya salió de la página no.
   */
  const volverAOir = (): void => {
    if (suelto) return;
    alEntrarLaQuePaga = alEntrar;
    document.addEventListener("tinkazo:sesion", alEntrar);
  };
  /** La página ya está con una cuenta que paga (la retomada), y no con la sesión propia. */
  const conLaQuePaga = (): boolean => {
    const s = currentSession();
    return s !== null && !esSesionPropia(s);
  };
  /**
   * La fila deja de usar la cuenta que paga: si era la última, la página vuelve a la sesión propia. Con el pago mandándose o en duda
   * no la suelta: ese formulario todavía puede pagar con ella, y lo que se lee de la fila (Sin confirmar) también la usa.
   */
  const soltar = (cajaDeLaFila: HTMLElement): void => {
    const fila = pagando.get(cajaDeLaFila);
    if (fila === undefined || real?.enUso?.(fila) === true) return;
    pagando.delete(cajaDeLaFila);
    if (pagando.size > 0 || esperando.size > 0) return;
    volverALaPropia();
  };
  /** La sesión propia de otra persona entró en la página: este panel no es para ella, y se vuelve a pintar con lo suyo. */
  const alCambiarDePersona = (): void => {
    const ahora = currentSession();
    if (!ahora || !esSesionPropia(ahora) || ahora.address === persona) return;
    soltarTodo();
    if (esElMismo()) mostrarPagosDelResultado();
  };
  document.addEventListener("tinkazo:sesion", alCambiarDePersona);
  /** Lo primero del panel en la caja: cuando ya no está ahí, el panel salió de la página y se suelta todo (`soltarTodo`). */
  let delPanel: Element | null = null;
  const vigia = new MutationObserver(() => {
    if (!delPanel || delPanel.parentElement !== caja) soltarTodo();
  });
  /**
   * El panel sale de la página: suelta todas sus filas, deja de oír y la página vuelve a la sesión propia, aunque un pago siga en
   * duda (lo que se mira de un pago en duda ya tiene su cuenta). Así el sorteo siguiente nunca se sella con la cuenta que se retomó.
   */
  const soltarTodo = (): void => {
    if (suelto) return;
    suelto = true;
    vigia.disconnect();
    document.removeEventListener("tinkazo:sesion", alEntrar);
    document.removeEventListener("tinkazo:sesion", alCambiarDePersona);
    if (alEntrarLaQuePaga === alEntrar) alEntrarLaQuePaga = null;
    if (soltarElPanelPropio === soltarTodo) soltarElPanelPropio = null;
    if (reescribirElPanelPropio === reescribir) reescribirElPanelPropio = null;
    esperando.clear();
    tardando.clear();
    pagando.clear();
    volverALaPropia();
  };
  soltarElPanelPropio = soltarTodo;
  /** Cerrar el pago de una fila sin pagar (Cancelar, Escape u otro toque en Pagar premio) también la suelta. */
  const vigilar = (cajaDeLaFila: HTMLElement): void => {
    if (vigiladas.has(cajaDeLaFila)) return;
    vigiladas.add(cajaDeLaFila);
    new MutationObserver(() => {
      if (!cajaDeLaFila.firstElementChild) soltar(cajaDeLaFila);
    }).observe(cajaDeLaFila, { childList: true });
  };
  /** La línea de la fila mientras espera, o cuando la cuenta tarda. */
  const linea = (clave: "inEspera" | "inPagarTarda"): HTMLParagraphElement => {
    const p = document.createElement("p");
    p.className = "note";
    p.setAttribute("role", "status");
    const texto = document.createTextNode("");
    p.append(texto);
    return escribir(p, () => (texto.data = textoDelIngreso(clave, idioma())));
  };
  /** La retoma en curso, o lo que llega primero: la cuenta (o null) o el tope. */
  const conTope = (p: Promise<string | null>): Promise<string | null | "tope"> =>
    new Promise((listo) => {
      const reloj = setTimeout(() => listo("tope"), TOPE_DE_LA_QUE_PAGA_MS);
      void p.then((cuenta) => {
        clearTimeout(reloj);
        listo(cuenta);
      });
    });
  /**
   * La retoma volvió cuando ninguna fila la esperaba (pasó el tope). Ya no pone la cuenta (`sigue`): si igual quedó puesta, nadie paga
   * con ella y la página vuelve a la sesión propia.
   */
  const llegoSinNadie = (cuenta: string | null): void => {
    if (suelto) return;
    if (!cuenta) {
      volverAOir();
      return;
    }
    if (pagando.size === 0) volverALaPropia();
  };

  const pagarLaFila = (fila: FilaPagable, cajaDeLaFila: HTMLElement, alTerminar: (yaEstaba?: boolean) => void, alCambiar?: () => void): void => {
    if (suelto) return;
    /** Pagado: la fila suelta la cuenta que paga. Un pago en duda la sigue usando (`soltar`), hasta saber si salió. */
    const terminar = (yaEstaba?: boolean): void => {
      alTerminar(yaEstaba);
      soltar(cajaDeLaFila);
    };
    /** El pago dejó de estar en duda, o terminó con el formulario cerrado: si ya no está abierto, la fila suelta la cuenta. */
    const cambio = (): void => {
      alCambiar?.();
      if (!cajaDeLaFila.firstElementChild) soltar(cajaDeLaFila);
    };
    const abrirElPago = (pago: ManejadorDePagar): void => {
      pagando.set(cajaDeLaFila, fila);
      pago(fila, cajaDeLaFila, terminar, cambio);
      vigilar(cajaDeLaFila);
      // El toque cerró el pago que estaba abierto: esta fila ya no paga.
      if (!cajaDeLaFila.firstElementChild) soltar(cajaDeLaFila);
    };
    /**
     * El botón que abre la cuenta, en esta fila. Si la cuenta que paga ya está en la página (la trajo otra fila), no hay nada que elegir:
     * abre el pago de esta fila, y la página sigue volviendo sola a la sesión propia.
     */
    const abrirLaCuenta = (): void => {
      // La persona elige: la retoma que llegue tarde ya no abre esta fila.
      tardando.delete(cajaDeLaFila);
      if (!suelto && real && conLaQuePaga() && esElMismo()) {
        cajaDeLaFila.replaceChildren();
        abrirElPago(real);
        return;
      }
      hacerDeLaTecla("abrir-proveedor");
    };
    if (real && conLaQuePaga()) return abrirElPago(real);
    if (esperando.has(cajaDeLaFila)) return;
    if (cajaDeLaFila.firstElementChild) {
      cajaDeLaFila.replaceChildren();
      return;
    }
    // Solo para quien está adentro ahora, que es para quien se pintó el panel: con otra persona o sin nadie, nada se retoma.
    const ahora = currentSession();
    if (!ahora || !esSesionPropia(ahora) || ahora.address !== persona) {
      cajaDeLaFila.replaceChildren(comoSeguir(abrirLaCuenta));
      return;
    }
    esperando.add(cajaDeLaFila);
    cajaDeLaFila.replaceChildren(linea("inEspera"));
    // El panel queda como está mientras se retoma y se abre el pago: no se vuelve a pintar encima.
    document.removeEventListener("tinkazo:sesion", alEntrar);
    // Otra fila que toca mientras tanto espera esta misma retoma, y después abre su pago. La cuenta se pone solo si alguna fila
    // todavía la espera, con este mismo sorteo en la página.
    const para = { sigue: (): boolean => !suelto && (esperando.size > 0 || lasQueTardan().length > 0) && esElMismo(), esElResultado: esElMismo };
    const retoma = (enCurso ??= retomarLaQuePaga((g) => deAntes.includes(g), para).then((cuenta) => {
      enCurso = null;
      const tardas = suelto ? [] : lasQueTardan();
      tardando.clear();
      if (cuenta && tardas.length > 0 && esElMismo() && conLaQuePaga()) {
        // Llegó tarde, con filas que todavía dicen que tarda: abren su pago, y el panel queda como está.
        document.removeEventListener("tinkazo:sesion", alEntrar);
        for (const t of tardas) t.abrir(cuenta);
      } else if (esperando.size === 0) llegoSinNadie(cuenta);
      return cuenta;
    }));
    /** Con la cuenta que paga en la página: abre el pago de esta fila. */
    const abrirConLaCuenta = (cuenta: string): void => {
      if (alEntrarLaQuePaga === alEntrar) alEntrarLaQuePaga = null;
      pagadoras.add(cuenta);
      const destinoDe = (puesto: number): string | null => destinoDeLaLista(String(raffleId), puesto);
      real ??= pagarPremioEn({ red: network.name, raffleId: String(raffleId), premio: frozen.prize, activo, pagadoras, desde, destinoDe, faltan: () => puestosSinPagar(frozen, drawn) });
      cajaDeLaFila.replaceChildren();
      abrirElPago(real);
    };
    void conTope(retoma).then((cuenta) => {
      if (!esperando.delete(cajaDeLaFila)) return;
      if (noEsta(fila.puesto)) {
        // Marcaron que no está mientras esperaba: su premio se sortea de nuevo, y esta fila ya no paga.
        cajaDeLaFila.replaceChildren();
        if (esperando.size > 0) return;
        if (cuenta === "tope") volverAOir();
        else llegoSinNadie(cuenta);
        return;
      }
      if (cuenta === "tope") {
        // Sin ninguna fila esperando, el panel vuelve a oír la cuenta que entra: con Elegir mi cuenta de Google se pinta con Pagar premio.
        if (esperando.size === 0) volverAOir();
        const aviso = linea("inPagarTarda");
        aviso.dataset.pagos = "tarda";
        const probar = document.createElement("button");
        probar.type = "button";
        probar.className = "mini";
        escribir(probar, () => (probar.textContent = textoDelIngreso("inProbar", idioma())));
        probar.addEventListener("click", () => {
          tardando.delete(cajaDeLaFila);
          cajaDeLaFila.replaceChildren();
          pagarLaFila(fila, cajaDeLaFila, alTerminar, alCambiar);
        });
        const elegir = document.createElement("button");
        elegir.type = "button";
        elegir.className = "ghost mini";
        escribir(elegir, () => (elegir.textContent = textoDelIngreso("inAbrirTuCuenta", idioma())));
        elegir.addEventListener("click", abrirLaCuenta);
        aviso.append(" ", probar, " ", elegir);
        cajaDeLaFila.replaceChildren(aviso);
        tardando.set(cajaDeLaFila, { aviso, abrir: abrirConLaCuenta });
        return;
      }
      if (!cuenta || !esElMismo()) {
        volverAOir();
        cajaDeLaFila.replaceChildren(comoSeguir(abrirLaCuenta));
        if (cuenta && pagando.size === 0 && esperando.size === 0) volverALaPropia();
        return;
      }
      abrirConLaCuenta(cuenta);
    });
  };
  const pagar: ManejadorDePagar = Object.assign(pagarLaFila, {
    sinConfirmar: async (fila: FilaPagable): Promise<boolean> => (real?.sinConfirmar ? real.sinConfirmar(fila) : false),
    enUso: (fila: FilaPagable): boolean => real?.enUso?.(fila) === true,
    pagado: (fila: FilaPagable): boolean => real?.pagado?.(fila) === true,
  });

  caja.style.display = "block";
  const panel = montarGanadores(caja, {
    ...sinQuienesNoEstan(caja),
    red: network.name,
    raffleId: String(raffleId),
    premio: frozen.prize,
    activo,
    ganadores: drawn.winners.map((i, puesto) => ({ puesto, entrada: frozen.names[i] ?? "" })),
    sorteoEn,
    desde,
    pagadoras,
    lector,
    ...(conLaGuardada ? { pagar } : {}),
  });
  elPanel = { drawn, panel };
  if (!conLaGuardada) caja.append(comoSeguir());
  delPanel = caja.firstElementChild;
  vigia.observe(caja, { childList: true });
}
