import { gratisMesEnElBuild } from "../alta-textos-con-cobro";
import { sinGrabar } from "../ensayo-modo";
import { AVISO_CAMBIO_SOLO, type QueHace, cuandoPreguntar, proximoCambio, puedeSellar } from "../evento-cuenta";
import { hablarDeEventos } from "../evento-textos";
import { hastaDelGratisMes } from "../plazo-del-gratis-mes";
import { getLang, onLangChange, t } from "../i18n";
import { app } from "../state";
import { altaPagoActivo } from "../stellar/alta-config";
import { leerOferta } from "../stellar/alta-oferta";
import { cobroPorUso } from "../stellar/cobro-oficial";
import { avisoDePremiosDeAUno, GANADORES_DE_UN_SORTEO, lineaDeSiguientePremio, lineaDelCupoOficial, notaDeUsoOficial, vencenPronto, vencimientoCorto } from "../stellar/cupo-oficial";
import { avisarQueNoCargo } from "./aviso-no-cargo";
import { eventoDeHoy, lineaDeHoy, lineaDelSiguiente, loDelEstado } from "./evento-de-hoy";
import type { ReciboDelRegalo } from "./cuenta-lista-flujo";
import { hacerDeLaTecla, sellaConOtraCuenta } from "../ingreso/tecla";
import { type EstadoDelPatrocinio, estadoDelPatrocinio, textoDelCupo, urlDelPortero } from "../stellar/patrocinador";
import { sumarConCualquierCupo } from "../stellar/venta-piloto";
import { practicarEnPrueba, puedeCambiarDeModo } from "./modo-ui";
import { CUENTA_TAPADA, laCuentaEstaTapada } from "./cuenta-tapada";
import { CAMBIO_MOSTRADO, ganadoresMostrados } from "./ganadores";
import { seTocoSellar } from "./logo-a-tiempo";
import { mostrarPieza } from "./pieza-fuera";
import { hayToqueQueEspera } from "./toque-que-espera";
import { currentSession } from "./wallet-ui";

/**
 * Lo que le queda a la cuenta, junto a "Sellar la lista", y solo cuando importa: con uno o con ninguno (16 de diciembre de
 * 2026), o cuando algunos vencen dentro de una semana. Con más de uno y sin vencimiento cerca no se dice nada, porque no
 * hay nada que decidir.
 *
 * Solo cuando paga el portero del patrocinio (`patrocinador.ts`) y hay una cuenta que no paga la suya (Google o
 * correo). Sin el portero configurado, con Freighter, en el ensayo, en la demo y en el stand no hay línea. Se
 * actualiza al entrar, después de cada sello (el portero dice cuántos quedan) y al cambiar de idioma. Con el
 * cupo agotado dice cuándo vuelve, y se calla si el panel de la red ya lo está diciendo.
 *
 * Con el cobro por uso del modo Oficial (`cobro-oficial.ts`) la línea habla de sorteos oficiales, no de sellos del mes
 * (`stellar/cupo-oficial.ts`): cuántos quedan y el próximo vencimiento. Suma dos líneas más: antes de sellar, que con más de
 * 50 ganadores el sorteo usa dos, y con la lista sellada, cuántos quedan junto al botón del premio que sigue.
 * Como el portero no dice cuántos sorteos oficiales gasta un sello, al sellar se vuelve a preguntar.
 *
 * Con cero sorteos y el regalo de quien entra con su cuenta todavía sin recibir, la línea lo ofrece con «Recibirlos» en
 * lugar de sumar (`cuenta-lista-flujo.ts`, `leerElRegalo` y `recibirRegalo`). Sin el regalo en el servidor, como
 * siempre. Con el gratis por mes (`VITE_GRATIS_MES=1`, `alta-textos-con-cobro.ts`) es igual: los de este mes se ofrecen
 * recién cuando hacen falta, con cero sorteos y sin haberlos pedido. Si cambia el mes de Bolivia con la página abierta, se
 * vuelve a preguntar al llegar el mes nuevo, al volver a la pestaña y la próxima vez que se pinta. El mes nuevo llega
 * cuando lo dice el servidor (`gratisMes` del estado), no el reloj del aparato. Recién recibidos, la línea dice cuántos hay
 * aunque sean varios: es la respuesta al toque.
 *
 * Si Recibirlos no lo da (el servidor contesta que ahora no hay para dar, o que ya los recibió), la línea propia lo dice y
 * deja de ofrecerlo en esa carga y en ese mes.
 *
 * Antes de sellar, si los premios que se van a sortear de a uno piden más sorteos oficiales de los que quedan, el aviso
 * «Tu sorteo tiene 5 premios y te quedan 3.» va en lugar de la nota de cuánto gasta cada premio: con la venta abierta,
 * con el botón Sumar sorteos al lado; sin ella, con el enlace chico Sortear en Prueba. Con cero sorteos y el regalo a la
 * vista, el aviso se calla: una sola acción junto a la línea, y es el botón Recibirlos.
 *
 * Si el servicio cuenta el evento entero como uno (`evento-de-hoy.ts`), la línea dice siempre qué hace el sorteo que se está armando:
 * si entra en el evento de hoy, si abre otro y cuántos quedan, o cuándo vuelve el tope de la persona. También con el ingreso propio,
 * que no tiene otra línea: lo que le falta para sellar lo sigue diciendo su tecla. Así nadie se entera en el toque. Si ese sorteo no
 * puede salir (no alcanza, el tope está lleno o el servicio no tiene lugar hoy), la línea dice por qué y al lado hay una salida: Recibirlos, Sumar o Sortear en Prueba.
 */

const ID = "cupo-linea";
const ID_USO = "cupo-uso";
const ID_SIGUIENTE = "cupo-siguiente";
/** El botón de lo que sigue en el resultado (`draw.ts`): Siguiente premio u Otro sorteo. */
const ID_OTRO = "btn-again-sin";
const ID_SUMAR = "cupo-sumar";
const ID_RECIBIR = "cupo-recibir";
const ID_REGALO = "cupo-regalo";
const ID_PREMIOS = "cupo-premios";
const ID_PREMIOS_PRUEBA = "cupo-premios-prueba";

/**
 * Cuántos ganan en cada sello que se va a hacer, si alguien lo anotó (`anotarSellosDeAUno`). Sin dato, el sello de
 * ahora y nada más: cada «Sellar la lista» es un solo sello, con los premios de todos sus lugares adentro, y la página
 * no sabe cuántos premios más se van a sortear después con «Siguiente premio». Con un solo sello el aviso no sale.
 */
let sellosDeAUno: readonly number[] | null = null;
/** Vuelve a pintar las líneas de la página abierta (lo deja `iniciarCupo`). */
let repintar: (() => void) | null = null;

/** Anota cuántos ganan en cada sello que se va a hacer (`null`: solo el de ahora) y vuelve a pintar. */
export function anotarSellosDeAUno(sellos: readonly number[] | null): void {
  sellosDeAUno = sellos === null ? null : [...sellos];
  repintar?.();
}

/**
 * Una línea chica como la del cupo, después del elemento `ancla`: se crea la primera vez que hay algo que decir, así con el
 * cobro por uso apagado la página queda como siempre. Con `null` la esconde (si existe).
 */
function mostrar(id: string, ancla: string, texto: string | null): void {
  let el = document.getElementById(id);
  if (!el) {
    const junto = document.getElementById(ancla);
    if (texto === null || !junto) return;
    el = document.createElement("p");
    el.id = id;
    el.className = "note cupo-linea";
    junto.after(el);
  }
  el.textContent = texto ?? "";
  mostrarPieza(el, texto !== null);
}

/** El portero dice que la cuenta tiene acceso y ya no le quedan sorteos oficiales. */
const sinSorteosOficiales = (e: EstadoDelPatrocinio | null): boolean => !!e && e.rige !== "cerrado" && !!e.oficial?.acceso && !!e.oficial.sorteos && e.oficial.sorteos.quedan <= 0;

/** Desde cuántos sorteos se dice cuántos quedan: el último y ninguno. */
const ULTIMO = 1;

/** El portero dice que la cuenta tiene acceso y le queda un sorteo oficial, o ninguno. */
const pocosOficiales = (e: EstadoDelPatrocinio | null): boolean => !!e && e.rige !== "cerrado" && !!e.oficial?.acceso && !!e.oficial.sorteos && e.oficial.sorteos.quedan <= ULTIMO;

/** A la cuenta le queda un sello este mes, o ninguno: en Prueba es su cupo, y en Oficial, el tope del mes ya alcanzado. */
const pocosDelMes = (e: EstadoDelPatrocinio | null, hasta: number): boolean => !!e && e.rige === "portero" && e.cupo.sellos.quedan <= hasta;

/** El portero dice que la cuenta tiene acceso y cuántos sorteos oficiales le quedan, sean los que sean. */
const conSorteosOficiales = (e: EstadoDelPatrocinio | null): boolean => !!e && e.rige !== "cerrado" && !!e.oficial?.acceso && !!e.oficial.sorteos;

/**
 * Si se ofrecen los sorteos gratis del mes. Con el gratis por mes, con cualquier cantidad: si no se piden en su mes, se pierden,
 * aunque la cuenta tenga sorteos de un cupón o de una compra. Sin él (el regalo de una sola vez), solo con cero.
 */
const puedeOfrecerElGratis = (e: EstadoDelPatrocinio | null): boolean => (gratisMesEnElBuild() ? conSorteosOficiales(e) : sinSorteosOficiales(e));

/**
 * Si va Sumar sorteos: con uno o ninguno. Con la marca del piloto de la venta en esta pestaña (`venta-piloto.ts`),
 * con cualquier cantidad: quienes prueban la compra no tienen que gastar sorteos para llegar al botón.
 */
const ofrecerSumar = (e: EstadoDelPatrocinio | null): boolean => pocosOficiales(e) || (conSorteosOficiales(e) && sumarConCualquierCupo());

/**
 * «Sumar sorteos», junto a la línea del cupo cuando queda uno o ninguno, o junto al aviso de premios con la venta
 * abierta: un botón secundario (la principal de la pantalla sigue siendo «Sellar la lista»). Va después de `ancla`. Abre
 * la ventana de los paquetes; al llegar el pago, la línea se entera sola.
 */
function botonDeSumar(ancla: HTMLElement, ver: boolean): void {
  let b = document.getElementById(ID_SUMAR) as HTMLButtonElement | null;
  if (!b) {
    if (!ver) return;
    const nuevo = document.createElement("button");
    nuevo.type = "button";
    nuevo.id = ID_SUMAR;
    nuevo.className = "mini cupo-sumar";
    nuevo.dataset.accion = "comprar";
    // El más de la familia de íconos (iconos.css), como Sumar sorteos en Tu cuenta: abre la hoja con todas las formas.
    nuevo.dataset.ico = "mas";
    nuevo.addEventListener("click", () => void sumarSorteos(nuevo));
    b = nuevo;
  }
  b.textContent = t("cupoOfSumar");
  mostrarPieza(b, ver);
  if (ver && ancla.nextElementSibling !== b) ancla.after(b);
}

/**
 * Con Sumar sorteos pegado a la línea, la etiqueta corta («Queda 1 sorteo», «Sin sorteos») viaja adentro del botón: en la
 * ficha se ve un solo botón con el más y cuántos quedan (ficha.css), y la línea queda para el lector de pantalla. El nombre
 * del botón sigue siendo Sumar sorteos.
 *
 * Cuántos entran (`caben`) no es del botón: con él, la línea se sigue viendo y dice eso solo (`data-caben`, ficha.css).
 */
function llevarLaEtiqueta(linea: HTMLElement, etiqueta: string | null, caben: string | undefined): void {
  const b = document.getElementById(ID_SUMAR);
  if (b && etiqueta) b.dataset.corta = etiqueta;
  else delete b?.dataset.corta;
  if (b && etiqueta && caben) linea.dataset.caben = caben;
  else delete linea.dataset.caben;
}

/**
 * «Sortear en Prueba», el enlace chico del aviso de premios sin la venta: pasa a Prueba y entra solo con la cuenta de
 * prueba, con la lista intacta. Nunca gris: con el cambio de modo cerrado no se muestra.
 */
function enlaceAPrueba(aviso: HTMLElement | null, ver: boolean): void {
  let b = document.getElementById(ID_PREMIOS_PRUEBA) as HTMLButtonElement | null;
  if (!b) {
    if (!ver) return;
    const nuevo = document.createElement("button");
    nuevo.type = "button";
    nuevo.id = ID_PREMIOS_PRUEBA;
    nuevo.className = "login-link cupo-premios-prueba";
    nuevo.dataset.accion = "prueba";
    nuevo.addEventListener("click", () => void practicarEnPrueba());
    b = nuevo;
  }
  b.textContent = t("pagoSortearEnPrueba");
  mostrarPieza(b, ver);
  if (ver && aviso && aviso.nextElementSibling !== b) aviso.after(b);
}

/**
 * El botón Recibirlos, después de `ancla`: junto a la línea del cupo cuando la cuenta se quedó sin sorteos y el regalo
 * está disponible (en lugar de Sumar sorteos: una sola acción al lado). Pide el regalo y la línea se entera sola por `tinkazo:patrocinio`.
 */
function botonDeRecibir(ancla: HTMLElement, ver: boolean, alTocar: () => void): void {
  let b = document.getElementById(ID_RECIBIR) as HTMLButtonElement | null;
  if (!b) {
    if (!ver) return;
    const nuevo = document.createElement("button");
    nuevo.type = "button";
    nuevo.id = ID_RECIBIR;
    nuevo.className = "mini cupo-sumar";
    nuevo.dataset.accion = "recibir";
    nuevo.addEventListener("click", alTocar);
    b = nuevo;
  }
  b.textContent = t("cupoOfRecibir");
  mostrarPieza(b, ver);
  if (ver && ancla.nextElementSibling !== b) ancla.after(b);
}

/** Lo que dice el regalo de los textos: «Ya podés recibir tus 3 sorteos gratis.», con el número del servidor. */
const lineaDelRegalo = (n: number): string => t("cupoOfRegaloListo").replace("{n}", String(n));

/** Lo que dice la línea cuando Recibirlos no lo dio: ahora no hay para dar, o ya los había recibido. */
const lineaDelAviso = (aviso: "lleno" | "ya"): string => t(aviso === "ya" ? "cupoOfRegaloYa" : "altaBienvenidaLlena");

/**
 * Lo que no llegó de Recibirlos, para decirlo en la línea propia: solo con el gratis por mes. Sin él, nada: la línea es la de
 * siempre, como antes del gratis por mes.
 */
function avisoDe(como: ReciboDelRegalo | "no-cargo"): "lleno" | "ya" | null {
  if (!gratisMesEnElBuild()) return null;
  if (como === "lleno" || como === "lleno-con-sorteos") return "lleno";
  return como === "ya" || como === "ya-con-sorteos" ? "ya" : null;
}

/** Pone `el` justo después de `ancla`, si no está ahí. */
function ponerDespues(el: HTMLElement, ancla: HTMLElement): void {
  if (ancla.nextElementSibling !== el) ancla.after(el);
}

/** Cada cuánto, como mucho, se mira si cambió el mes: un día (los temporizadores no aguantan un mes entero). */
const MIRAR_EL_MES_MS = 24 * 60 * 60 * 1000;

/** Cada cuánto se le vuelve a preguntar al servicio si ya tiene lugar, cuando dijo que no. */
const MIRAR_EL_LUGAR_MS = 2 * 60 * 1000;

async function sumarSorteos(b: HTMLButtonElement): Promise<void> {
  b.disabled = true;
  try {
    const flujo = await import("./cuenta-lista-flujo");
    await flujo.abrirSumarSorteos();
  } catch {
    avisarQueNoCargo();
  } finally {
    b.disabled = false;
  }
}

/** Cuántos ganan, lo mismo que dice el contador: lo pedido sin pasar de la lista. */
const ganadores = (): number => ganadoresMostrados();

/**
 * La etiqueta corta de la línea, que es lo que se ve en la ficha: «Queda 1 sorteo» o «Sin sorteos». La frase entera, con cuándo
 * vence o cuándo vuelven, sigue siendo el texto de la línea: la lee el lector de pantalla y sale como ayuda al pasar el mouse.
 * `null` si lo que hay que decir no es cuántos quedan.
 */
function etiquetaCorta(e: EstadoDelPatrocinio | null, oficial: boolean): string | null {
  if (!e || e.rige === "cerrado") return null;
  if (oficial && e.rige === "portero" && e.cupo.sellos.quedan <= 0 && (e.oficial?.sorteos?.quedan ?? 0) > 0) return null;
  const n = oficial ? e.oficial?.sorteos?.quedan : e.rige === "portero" ? e.cupo.sellos.quedan : undefined;
  if (n === undefined) return null;
  // Con varios que vencen esta semana, lo que se ve es cuándo vencen: cuántos quedan no pide nada.
  if (oficial && n > ULTIMO && vencenPronto(e, Date.now())) return vencimientoCorto(e, getLang(), t);
  return n <= 0 ? t("cupoCorto0") : n === 1 ? t("cupoCorto1") : t("cupoCorto").replace("{n}", String(n));
}

/**
 * Si el botón de lo que sigue va a sellar otro premio: está a la vista, y no quedan premios de este mismo sello por mostrar
 * (`app.drawn.revelados`, los premios de a uno).
 */
function sigueOtroSello(): boolean {
  const d = app.drawn;
  if (d && d.revelados !== undefined && d.revelados < d.winners.length) return false;
  return document.getElementById(ID_OTRO)?.style.display !== "none";
}

export function iniciarCupo(): void {
  if (!urlDelPortero()) return;
  const linea = document.getElementById(ID);
  if (!linea) return;
  let ultimo: EstadoDelPatrocinio | null = null;
  let de = "";
  let estabaSellada = false;
  /** El servidor vende al menos un paquete para sumar sorteos ahora (`/v1/alta/precios`). Ante la duda, no. */
  let hayPaquete = false;
  /**
   * El regalo que esta cuenta puede recibir, como lo dijo el servidor (`n`, o `null` si no o todavía no se sabe). Se
   * pregunta una sola vez por cuenta (con el gratis por mes, una vez por cuenta hasta `hasta`, el fin del mes para el servidor), y solo cuando
   * le quedan cero sorteos oficiales. `fallo`: el último toque de Recibirlos no se supo
   * cómo salió (sin red, el servicio), y la línea lo dice con el botón a la vista para probar de nuevo.
   */
  let regalo: { cuenta: string; hasta: number | null; n: number | null; fallo: boolean; aviso?: "lleno" | "ya" } | null = null;
  let recibiendo = false;
  /** Recibirlos acaba de andar: la línea dice cuántos hay, aunque sean varios, hasta sellar o cambiar de cuenta. */
  let recienRecibidos = "";
  /**
   * Hasta cuándo vale lo que se sabe del regalo mientras el servidor no dice su plazo: con el gratis por mes, el cambio de mes
   * del servidor (24 horas antes del fin del mes de Bolivia, `hastaDelGratisMes`) con el reloj del aparato. Sin él, `null`:
   * siempre el mismo.
   */
  const hastaDeAhora = (): number | null => (gratisMesEnElBuild() ? hastaDelGratisMes(Date.now()) : null);
  /** El temporizador que mira el cambio de mes, solo con el gratis por mes. */
  let temporizador: ReturnType<typeof setTimeout> | undefined;
  /**
   * Con el gratis por mes, vuelve a pintar un segundo después de que vence lo sabido del regalo (o, sin nada sabido, el cambio
   * de mes del servidor con el reloj del aparato), con un tope de un día. Cada lectura nueva lo vuelve a armar con su plazo.
   */
  const mirarElMes = (): void => {
    if (!gratisMesEnElBuild()) return;
    clearTimeout(temporizador);
    const hasta = regalo?.hasta ?? hastaDelGratisMes(Date.now());
    temporizador = setTimeout(() => {
      pintar();
      mirarElMes();
    }, Math.min(Math.max(hasta - Date.now(), 0) + 1000, MIRAR_EL_MES_MS));
  };

  /** Pregunta el regalo de esta cuenta, una vez: hasta que conteste, la línea es la de siempre. */
  const preguntarElRegalo = async (para: string): Promise<void> => {
    const pregunta = { cuenta: para, hasta: hastaDeAhora(), n: null, fallo: false };
    regalo = pregunta;
    let n: number | null = null;
    let hasta = pregunta.hasta;
    try {
      const l = await (await import("./cuenta-lista-flujo")).leerElRegalo();
      n = l.disponible;
      // Con el gratis por mes, el plazo que dijo el servidor: el mes termina cuando termina para él.
      if (hasta !== null && typeof l.hasta === "number") hasta = l.hasta;
    } catch {
      n = null;
    }
    if (currentSession()?.address !== para || regalo !== pregunta) return;
    regalo = { cuenta: para, hasta, n, fallo: false };
    mirarElMes();
    pintar();
  };

  /**
   * «Recibirlos»: pide el regalo y pregunta el cupo otra vez. Si el servidor contestó (o no cargó), no se ofrece de nuevo
   * en esta carga. Si no se supo, el botón queda a la vista y la línea dice que no se pudo, para probar de nuevo.
   */
  const recibir = async (): Promise<void> => {
    if (recibiendo) return;
    recibiendo = true;
    const para = de;
    // El plazo del mes en que se pidió: si contesta ya en el mes siguiente, lo sabido vence y el mes nuevo se pregunta.
    const hasta = regalo?.cuenta === para ? regalo.hasta : hastaDeAhora();
    const antes = regalo?.cuenta === para ? regalo.n : null;
    const b = document.getElementById(ID_RECIBIR) as HTMLButtonElement | null;
    if (b) b.disabled = true;
    let como: ReciboDelRegalo | "no-cargo" = "error";
    try {
      como = await (await import("./cuenta-lista-flujo")).recibirRegalo();
    } catch {
      avisarQueNoCargo();
      como = "no-cargo";
    } finally {
      recibiendo = false;
      if (b) b.disabled = false;
    }
    // Con el gratis por mes, lleno o ya: no llegó, la línea lo dice y no se vuelve a ofrecer. Sin él, como siempre.
    const queDijo = avisoDe(como);
    const aviso = queDijo ? { aviso: queDijo } : {};
    if (como === "dado" || como === "ya-con-sorteos" || como === "lleno-con-sorteos") recienRecibidos = para;
    regalo = como === "error" && antes !== null ? { cuenta: para, hasta, n: antes, fallo: true } : { cuenta: para, hasta, n: null, fallo: false, ...aviso };
    pintar();
    void actualizar(true);
  };

  const esDePollar = (): boolean => {
    const s = currentSession();
    // La sesión del ingreso propio (#557) no es una cuenta del proveedor: lo que le queda lo dice la tecla (`src/ingreso/tecla.ts`).
    if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && s?.label === "Tinkazo") return false;
    return !!s && s.kind === "external" && !s.aMano;
  };

  /** El evento de hoy se cierra o el tope vuelve con la página quieta: a esa hora toda la página lo vuelve a decir. */
  let relojDelEvento: ReturnType<typeof setTimeout> | undefined;
  const volverAMirar = (cuando: number | null): void => {
    clearTimeout(relojDelEvento);
    if (cuando === null) return;
    relojDelEvento = setTimeout(() => {
      for (const aviso of ["tinkazo:evento", AVISO_CAMBIO_SOLO]) document.dispatchEvent(new CustomEvent(aviso));
    }, Math.min(cuando - Date.now() + 1000, MIRAR_EL_MES_MS));
  };

  /** Desde el toque de Sellar hasta que se arma la lista siguiente. */
  const enElMomento = (): boolean => seTocoSellar() || hayToqueQueEspera() || !!app.frozen;
  /** Una respuesta que no dice nada de la cuenta: el servicio no contestó. */
  const sinDatos = (e: EstadoDelPatrocinio): boolean => (e.rige === "cerrado" ? e.motivo === "sin-respuesta" : e.rige === "pollar" && !e.configurado);
  /**
   * Lo que se pregunta sin que nadie toque nada. Si el servicio no contesta queda lo que ya estaba puesto, y en el momento del sorteo no se
   * pregunta: lo que cambie en la página se vería justo ahí.
   */
  let deFondo = false;
  /** Cuándo una de esas preguntas quedó para después: no hubo respuesta, o era el momento del sorteo. */
  let postergadaEn = -Infinity;
  const preguntarDeFondo = async (): Promise<void> => {
    if (deFondo) return;
    if (enElMomento()) {
      postergadaEn = Date.now();
      return preguntarPorElFinal(!app.frozen);
    }
    deFondo = true;
    try {
      await actualizar(true, true);
    } finally {
      deFondo = false;
    }
  };

  /**
   * El servicio dice al minuto cuándo termina el evento recién en su último rato: ahí se le pregunta otra vez, sin que se note. Si no
   * contesta, se vuelve a probar a los dos minutos. Volver a pintar no lo corre ni lo saca, y si esa hora pasó con el aparato dormido,
   * pregunta enseguida: por eso mira lo que dijo el servicio, y no si al evento todavía le queda tiempo.
   */
  let leidoEn = 0;
  let relojDelFinal: ReturnType<typeof setTimeout> | undefined;
  let armado: { cuando: number | null; vencio: boolean } = { cuando: null, vencio: false };
  const preguntarPorElFinal = (hace: boolean): void => {
    const hora = hace && ultimo && ultimo.rige !== "cerrado" ? cuandoPreguntar(ultimo.oficial?.evento?.abierto ?? null, leidoEn) : null;
    const cuando = hora === null ? null : Math.max(hora, postergadaEn + MIRAR_EL_LUGAR_MS);
    const vencio = cuando !== null && cuando <= Date.now();
    if (cuando === armado.cuando && (!vencio || armado.vencio)) return;
    clearTimeout(relojDelFinal);
    const este = { cuando, vencio };
    armado = este;
    if (cuando === null) return;
    relojDelFinal = setTimeout(() => {
      este.vencio = true;
      void preguntarDeFondo();
    }, Math.max(0, cuando - Date.now()) + 1000);
  };

  /**
   * El servicio sin lugar no dice cuándo vuelve a tenerlo, y el tope de quien solo tiene sorteos gratis se puede levantar antes de su hora:
   * mientras tanto se le pregunta cada tanto, con la página a la vista. Si no, la tecla sigue diciendo que no entra cuando ya entra. Y al
   * revés: si lo que puede sellar depende del lugar que dejen los demás, así se entera antes del toque de que se lo llevaron.
   */
  let relojDelLugar: ReturnType<typeof setInterval> | undefined;
  const preguntarPorElLugar = (falta: boolean): void => {
    if (falta === (relojDelLugar !== undefined)) return;
    clearInterval(relojDelLugar);
    relojDelLugar = falta ? setInterval(() => {
      if (document.visibilityState === "hidden" || enElMomento()) return;
      if (esDePollar()) void preguntarDeFondo();
      else if (import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") hacerDeLaTecla("releer");
    }, MIRAR_EL_LUGAR_MS) : undefined;
  };

  /** Lo que haría el sello que se está armando, según lo último que se pintó. */
  let haria: QueHace | null = null;

  const pintar = (): void => {
    // La cuenta de quien ya salió en otra pestaña (#718): ni cuántos le quedan ni sus botones, como en la cabecera.
    const pollar = esDePollar() && !sinGrabar() && !laCuentaEstaTapada();
    const oficial = pollar && cobroPorUso();
    const caja = document.getElementById("red-estado")?.dataset.caso === "sin-patrocinio";
    const sellada = !!app.frozen;
    // Un sello gasta sorteos oficiales y el portero no dice cuántos quedan: lo de antes del sello ya no vale.
    if (oficial && sellada && !estabaSellada) {
      ultimo = null;
      void actualizar(true);
    }
    estabaSellada = sellada;
    if (sellada || recienRecibidos !== de) recienRecibidos = "";
    // El evento de hoy, si el servicio cuenta así: con la cuenta de siempre lo dijo su cupo, y con el ingreso propio, su lectura.
    const loDeHoy = (premios: number) => (pollar ? (oficial ? loDelEstado(ultimo, premios) : null) : sinGrabar() ? null : eventoDeHoy(currentSession(), premios));
    const hoy = loDeHoy(ganadores());
    haria = hoy?.que ?? null;
    if (hoy) hablarDeEventos(hoy.porEvento);
    volverAMirar(sellada ? null : proximoCambio(hoy));
    // Con la sesión propia el servicio ya dijo la hora justa: solo hace falta con la cuenta de siempre.
    preguntarPorElFinal(oficial && !sellada);
    preguntarPorElLugar(!sellada && (hoy?.que === "sin-lugar" || hoy?.tope?.deRegalo === true || hoy?.caben !== undefined));
    // Con la cuenta de siempre y sin ninguno, la línea de siempre ya dice que se acabaron y qué hacer.
    const delEvento = sellada || caja || (pollar && hoy?.que === "no-alcanza" && hoy.quedan <= 0) ? null : lineaDeHoy(hoy, ganadores(), getLang());
    const pasaSinGastar = delEvento !== null && (hoy?.que === "entra" || hoy?.que === "cortesia");
    const sinNada = sinSorteosOficiales(ultimo) && !pasaSinGastar;
    // Sumar sorteos se ofrece solo con su botón, y el botón solo si el servidor vende un paquete ahora: con uno o ninguno
    // (con la marca del piloto de la venta, con cualquier cantidad). La compra se pregunta de nuevo al pintar: si la marca
    // del piloto vence o se saca con la página abierta, lo leído de la oferta no alcanza y la línea es la de siempre.
    const antesDeSellar = oficial && !sellada && !caja;
    const venta = hayPaquete && altaPagoActivo();
    // Sin sorteos y con el regalo sin recibir: la línea lo ofrece con «Recibirlos», en lugar de sumar. Para saberlo se
    // pregunta una sola vez por cuenta (sin el acceso por el servidor en el build, el flujo contesta que no sin preguntar).
    // Con el gratis por mes, lo sabido vale solo en su mes de Bolivia: al cambiar el mes con la página abierta, se pregunta
    // de nuevo.
    if (regalo && !recibiendo && regalo.hasta !== null && Date.now() >= regalo.hasta) regalo = null;
    // Con el gratis por mes, también con sorteos de un cupón o de una compra: los del mes se pierden si no se piden en su mes.
    const ofrecer = antesDeSellar && puedeOfrecerElGratis(ultimo);
    if (ofrecer && de && regalo?.cuenta !== de) void preguntarElRegalo(de);
    const regaloListo = ofrecer && regalo?.cuenta === de && regalo.n !== null && !recibiendo ? regalo.n : null;
    const sumar = !(regaloListo !== null && sinNada) && antesDeSellar && venta && !pasaSinGastar && hoy?.que !== "tope" && hoy?.que !== "sin-lugar" && ofrecerSumar(ultimo);
    // Cuántos quedan se dice con uno o ninguno. Además, recién recibidos, con Sumar sorteos al lado (la marca del piloto de
    // la venta lo muestra con cualquier cantidad) y, en Oficial, con el tope de sellos del mes alcanzado.
    // Con varios, también si algunos vencen esta semana: si no, se pierden sin que nadie se entere.
    const importa = oficial
      ? delEvento !== null || pocosOficiales(ultimo) || pocosDelMes(ultimo, 0) || sumar || recienRecibidos !== "" || vencenPronto(ultimo, Date.now())
      : pocosDelMes(ultimo, ULTIMO);
    // El ofrecimiento va en lugar de la línea si la línea no tiene nada que decir (con cero, o con varios sin novedad). Si dice
    // algo, el ofrecimiento va aparte, debajo.
    const enLugar = regaloListo !== null && (sinNada || !importa);
    const vence = hoy?.que === "gasta" ? vencimientoCorto(ultimo, getLang(), t) : null;
    // Varios por vencer esta semana se dicen siempre a la vista: si no, se pierden sin que nadie se entere. Al que entra en el de hoy, que
    // no gasta ninguno, le hace falta además cuántos le quedan.
    const seVencen = delEvento !== null && hoy !== null && (hoy.que === "gasta" || hoy.que === "entra") && hoy.quedan > ULTIMO && vencenPronto(ultimo, Date.now()) ? vencimientoCorto(ultimo, getLang(), t) : null;
    const loQueVence = seVencen === null || hoy === null ? null : hoy.que === "entra" ? `${t("cupoCorto").replace("{n}", String(hoy.quedan))}. ${seVencen}` : seVencen;
    const entera = delEvento === null ? null : delEvento.caben ? `${delEvento.entera} ${delEvento.caben}.` : delEvento.entera;
    const deSiempre = (): string | null =>
      !importa ? null : delEvento !== null ? [entera, ...(loQueVence ?? vence ? [`${loQueVence ?? vence}.`] : [])].join(" ") : oficial ? lineaDelCupoOficial(ultimo, getLang(), t, { pago: sumar }) : textoDelCupo(ultimo, getLang(), t);
    const delRegalo = (n: number): string => (regalo?.fallo ? t("cupoOfRegaloError") : lineaDelRegalo(n));
    const texto = sellada || caja ? null : !pollar ? entera : enLugar && regaloListo !== null ? delRegalo(regaloListo) : deSiempre();
    // Si Recibirlos no lo dio, la línea propia lo dice mientras se podría ofrecer.
    const noLlego = gratisMesEnElBuild() && ofrecer && regalo?.cuenta === de && regalo.aviso && !recibiendo ? lineaDelAviso(regalo.aviso) : null;
    const aparte = texto === null ? null : regaloListo !== null && !enLugar ? delRegalo(regaloListo) : noLlego;
    if (texto === null) {
      mostrarPieza(linea, false);
      linea.textContent = "";
    } else {
      linea.textContent = texto;
      mostrarPieza(linea, true);
    }
    // Con el evento que se abre como siempre, lo que se ve es solo cuándo vencen: cuántos usa no pide nada. Si entra en el de hoy, abre
    // otro o usa 2, van las dos cosas.
    const cortaDelEvento = (dice: string): string => (loQueVence === null ? dice : hoy?.que === "entra" ? `${dice}. ${loQueVence}` : hoy?.usa === 1 && hoy.abierto === null ? loQueVence : `${loQueVence}. ${dice}`);
    const etiqueta = texto === null || enLugar ? null : delEvento !== null ? cortaDelEvento(delEvento.corta) : etiquetaCorta(ultimo, oficial);
    const corta = etiqueta !== null && delEvento?.caben ? `${etiqueta}. ${delEvento.caben}` : etiqueta;
    // En la mesa la ficha del modo ya dice qué hace este sorteo: de la línea se ve lo que vence y cuántos entran (ficha.css).
    const enLaMesa = [loQueVence, delEvento?.caben].filter((x) => x != null).join(". ");
    if (corta === null || enLaMesa === "") delete linea.dataset.vence;
    else linea.dataset.vence = enLaMesa;
    if (corta === null) {
      delete linea.dataset.corta;
      linea.removeAttribute("title");
    } else {
      linea.dataset.corta = corta;
      linea.title = texto ?? "";
    }
    // Sin sorteos oficiales es lo más importante de la pantalla: pesa como un aviso, no como una nota gris.
    linea.classList.toggle("cupo-linea--cero", oficial && texto !== null && sinNada);
    // Una línea a la vez junto a Sellar: con el aviso de premios, la nota de los dos sorteos se calla. Con cero sorteos y el
    // regalo a la vista se calla el aviso: la acción de la línea es el botón Recibirlos y, al llegar, el aviso vuelve si hace
    // falta. La nota sale solo con más de 50 ganadores, que es cuando el sorteo usa dos.
    // Contando por evento sobran los dos: la línea ya dice cuántos sorteos entran y cuándo usa 2.
    const aviso = antesDeSellar && delEvento === null && !(enLugar && sinSorteosOficiales(ultimo)) ? avisoDePremiosDeAUno(ultimo, sellosDeAUno ?? [ganadores()], t) : null;
    mostrar(ID_USO, ID, antesDeSellar && delEvento === null && aviso === null && ganadores() > GANADORES_DE_UN_SORTEO ? notaDeUsoOficial(ultimo, ganadores(), t) : null);
    mostrar(ID_PREMIOS, ID, aviso);
    const elQueSigue = sellada ? loDeHoy(1) : null;
    const delQueSigue = lineaDelSiguiente(elQueSigue, getLang());
    // Los premios que ya están adentro de este sello no abren ningún evento: contando por evento, la línea espera a que no quede ninguno.
    const otroSello = !(elQueSigue?.porEvento || delQueSigue !== null) || sigueOtroSello();
    mostrar(ID_SIGUIENTE, "again-acciones", !sellada || !otroSello ? null : (delQueSigue ?? (oficial ? lineaDeSiguientePremio(ultimo, t) : null)));
    const elAviso = aviso === null ? null : document.getElementById(ID_PREMIOS);
    // Con el aviso a la vista, Sumar sorteos va pegado a él (con la venta) o, sin la venta, Sortear en Prueba.
    const sumarConElAviso = elAviso !== null && venta;
    const verSumar = (sumar && texto !== null) || sumarConElAviso;
    botonDeSumar(sumarConElAviso && elAviso ? elAviso : linea, verSumar);
    llevarLaEtiqueta(linea, verSumar && !sumarConElAviso ? etiqueta : null, delEvento?.caben);
    // Contando por evento, un sorteo que no puede salir y sin nada que sumar ni recibir al lado: la salida es Sortear en Prueba.
    const sinSalida = antesDeSellar && texto !== null && hoy !== null && hoy.porEvento && !puedeSellar(hoy.que) && !verSumar && regaloListo === null;
    enlaceAPrueba(elAviso ?? linea, (sinSalida || (elAviso !== null && !venta)) && puedeCambiarDeModo());
    // Lo que dijo el servidor si Recibirlos no lo dio: su línea. Va siempre después de Sumar sorteos cuando Sumar acompaña a
    // la línea, así los botones no cambian de orden al volver a pintar.
    mostrar(ID_REGALO, ID, aparte);
    const elRegalo = aparte === null ? null : document.getElementById(ID_REGALO);
    const elSumar = verSumar && !sumarConElAviso ? document.getElementById(ID_SUMAR) : null;
    const anclaDelRegalo = elSumar ?? linea;
    if (elRegalo && anclaDelRegalo.isConnected) ponerDespues(elRegalo, anclaDelRegalo);
    botonDeRecibir(elRegalo ?? linea, regaloListo !== null && texto !== null, () => void recibir());
  };
  repintar = pintar;

  /** Lo que se vende, para el botón de sumar: solo con la compra en el build y una cuenta de Google o de correo. */
  const leerLoQueSeVende = async (): Promise<void> => {
    if (!altaPagoActivo() || !esDePollar() || sinGrabar() || !cobroPorUso()) {
      hayPaquete = false;
      return;
    }
    try {
      hayPaquete = (await leerOferta()).paquetes.length > 0;
    } catch {
      hayPaquete = false;
    }
  };

  /**
   * Lo que contestó el servicio de esta cuenta, y se vuelve a pintar. Lo que se preguntó de fondo no borra lo sabido si no hubo respuesta, y
   * no cambia nada si mientras tanto se tocó Sellar.
   */
  const anotar = (estado: EstadoDelPatrocinio): void => {
    const callada = deFondo && ultimo !== null;
    if (callada && (enElMomento() || sinDatos(estado))) {
      postergadaEn = Date.now();
      return preguntarPorElFinal(cobroPorUso() && !app.frozen);
    }
    ultimo = estado;
    leidoEn = Date.now();
    pintar();
  };

  const actualizar = async (forzar: boolean, callada = false): Promise<void> => {
    const s = currentSession();
    if (!s || !esDePollar() || sinGrabar()) {
      ultimo = null;
      de = "";
      pintar();
      return;
    }
    // Lo sabido era de otra cuenta.
    if (de !== s.address) ultimo = null;
    de = s.address;
    const para = s.address;
    const [estado] = await Promise.all([estadoDelPatrocinio(para, { forzar, ...(callada ? { callada } : {}) }), leerLoQueSeVende()]);
    if (currentSession()?.address !== para) return;
    anotar(estado);
  };

  document.addEventListener("tinkazo:sesion", () => void actualizar(true));
  // Con el ingreso propio, lo que se leyó del evento de hoy (`ingreso/entrada.ts`).
  document.addEventListener("tinkazo:evento", pintar);
  // El portero dice cuánto queda después de cada sello (y cada vez que se le pregunta): sin otra consulta.
  document.addEventListener("tinkazo:patrocinio", (e) => {
    const d = (e as CustomEvent<{ cuenta: string; estado: EstadoDelPatrocinio }>).detail;
    if (d.cuenta !== de) return;
    anotar(d.estado);
  });
  document.addEventListener(CUENTA_TAPADA, pintar);
  onLangChange(pintar);
  // Con el gratis por mes, la página abierta se entera del mes nuevo sola: al vencer el plazo de lo sabido (el fin del mes
  // para el servidor) y al volver a la pestaña. Pintar descarta lo sabido vencido y vuelve a preguntar.
  if (gratisMesEnElBuild()) {
    mirarElMes();
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState !== "hidden") pintar();
    });
  }
  // Cuántos ganan cambia cuánto gasta el sello (más de 50 ganadores, dos sorteos).
  // Si con eso deja de alcanzar o vuelve a alcanzar, la tecla se escribe de nuevo: dice lo mismo que la línea y que su toque.
  const cambioCuantosGanan = (): void => {
    const antes = haria;
    pintar();
    if (haria !== antes) document.dispatchEvent(new CustomEvent(AVISO_CAMBIO_SOLO));
  };
  const campoGanadores = document.getElementById("nw");
  for (const evento of ["input", "change", CAMBIO_MOSTRADO]) campoGanadores?.addEventListener(evento, cambioCuantosGanan);
  // La lista se cierra y se abre (sellar, "Siguiente premio") y el panel de la red cambia: la línea acompaña.
  const miraAlPanel = document.getElementById("red-estado");
  if (miraAlPanel) new MutationObserver(pintar).observe(miraAlPanel, { attributes: true, attributeFilter: ["data-caso", "style"] });
  const names = document.getElementById("names");
  if (names) new MutationObserver(pintar).observe(names, { childList: true });
  // Al mostrarse el último premio del sello, el botón de lo que sigue cambia de papel: la línea de al lado se entera ahí.
  const otro = document.getElementById(ID_OTRO);
  if (otro) new MutationObserver(pintar).observe(otro, { attributes: true, attributeFilter: ["class", "style"] });
  // Con el ingreso propio, si la tecla pasa a llevar a otra cuenta para sellar (o deja de hacerlo), cambia cuántos entran.
  const laTecla = document.getElementById("btn-freeze");
  if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && laTecla) {
    let conOtra = sellaConOtraCuenta();
    new MutationObserver(() => {
      if (conOtra === sellaConOtraCuenta()) return;
      conOtra = !conOtra;
      pintar();
    }).observe(laTecla, { attributes: true, attributeFilter: ["data-momento"] });
  }
  void actualizar(false);
}
