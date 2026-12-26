import { gratisMesEnElBuild } from "../alta-textos-con-cobro";
import { getLang, t } from "../i18n";
import { app } from "../state";
import { changeMode, hayModoOficial, modeNameKey, network, type NetworkName } from "../stellar/config";
import { hayCuentaGuardada } from "../stellar/cuenta-guardada";
import { cuponDelFragmento } from "../stellar/cupon-guardado";
import { limpiarPasoDelCupon } from "../stellar/cupon-paso-guardado";
import { aparatoDeAca, esBilletera, seOfrecen } from "../stellar/billeteras/catalogo";
import { activeWallet } from "../stellar/wallet-lite";
import { conLaSesionPropiaSinBilletera } from "./sesion-sin-billetera";
import { hayIngresoPropioGuardado, ingresoPropioEnLaPagina } from "./ingreso-guardado";
import { abrirDialogo, botonPrincipal } from "./dialogo";
import { cerrarAlTocarElFondo } from "./fondo";
import { MARCA_INGRESAR, MARCA_PRACTICAR } from "./cuenta-estado";
import { pedirPasoDelCupon } from "./cupon-paso";
import { laMesaManda } from "./momentos/en-la-mesa";
import { seEstaSellando } from "./sellando";
import { tabAdentro } from "./tab-adentro";

export { marcarSellandoAhora, seEstaSellando } from "./sellando";

/**
 * La hoja para cambiar de modo.
 *
 * Tocar la marca no cambia nada todavía: explica los dos modos, marca el
 * actual y recién el botón recarga la página en el otro. Mientras se sella o
 * hay un sorteo sellado esperando su número, los botones quedan apagados y la
 * hoja dice por qué. Sin contrato oficial, esta hoja no existe.
 */

/** Si un sorteo sellado sin sortear bloquea el cambio de modo. */
export const cambioBloqueado = (frozen: unknown, drawn: unknown): boolean => !!frozen && !drawn;

/**
 * La guarda del cambio de modo, en un solo lugar: la usan la hoja, el pie de Mis sorteos, la confirmación del primer
 * sello y el aviso de la billetera en otra red. No se cambia mientras se sella ni con un sorteo sellado sin sortear.
 */
export const puedeCambiarDeModo = (): boolean => !seEstaSellando() && !cambioBloqueado(app.frozen, app.drawn);

/** Pide la puerta de entrar en la próxima carga. Su destino siempre es `#sortear`. */
function pedirIngresar(): void {
  try {
    sessionStorage.setItem(MARCA_INGRESAR, "1");
  } catch {
    /* sin almacenamiento, la herramienta conserva su botón de entrar */
  }
}

/** La cuenta abierta, distinguida por su billetera y no por su dirección. */
type CuentaParaElModo = "sitio" | "propia" | "prueba" | null;

function cuentaParaElModo(): CuentaParaElModo {
  // Con el ingreso propio (#557), la sesión propia es una cuenta del sitio, como la del proveedor: cada modo retoma la suya.
  if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && conLaSesionPropiaSinBilletera()) return "sitio";
  const w = activeWallet();
  if (!w?.address) return null;
  if (w.kind === "guest") return "prueba";
  return (w as unknown as { submitsItself?: unknown }).submitsItself === true ? "sitio" : "propia";
}

/** Entró con una billetera que en el otro modo no se ofrece, y allá no tiene ninguna cuenta guardada: hay que entrar de nuevo. */
function laBilleteraNoSigue(target: NetworkName): boolean {
  const nombre = activeWallet()?.label ?? "";
  return cuentaParaElModo() === "propia" && esBilletera(nombre) && !hayCuentaGuardada(target) && !seOfrecen(aparatoDeAca(), target).some((f) => f.nombre === nombre);
}

/** El aviso de que cada modo retoma su propia cuenta, con los nombres visibles del idioma vigente. */
export function textoCuentaAlCambiar(actual: NetworkName, otro: NetworkName): string {
  return t("modeSwitchAccount").replace("{otro}", t(modeNameKey(otro))).replace("{actual}", t(modeNameKey(actual)));
}

/**
 * Cambia de modo si la guarda lo deja (`changeMode` recarga la página). Devuelve si se pidió el cambio.
 * Sin cuenta en el destino, abre `#sortear` y, si la cuenta abierta lo necesita, deja la marca de entrar después de
 * confirmar el cambio. Tengo un cupón conserva un cupón válido del fragmento: ese enlace ya tiene su propia puerta.
 */
export function pasarAModo(target: NetworkName, o: { cupon?: boolean } = {}): boolean {
  if (!puedeCambiarDeModo()) return false;
  const conCupon = target === "mainnet" && o.cupon === true;
  let conservarCupon = false;
  if (conCupon) {
    try {
      conservarCupon = cuponDelFragmento(location.hash).codigo !== null;
    } catch {
      conservarCupon = false;
    }
  }
  let cuentaEnDestino = hayCuentaGuardada(target);
  // Con el ingreso propio (#557), la sesión propia guardada en el destino también es una cuenta que espera allá.
  if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && !cuentaEnDestino && ingresoPropioEnLaPagina(target) && hayIngresoPropioGuardado(target)) cuentaEnDestino = true;
  const destino = conservarCupon ? undefined : conCupon || !cuentaEnDestino ? "sortear" : undefined;
  const cambia = changeMode(target, destino);
  if (!cambia) return false;
  if (target === "testnet") limpiarPasoDelCupon();
  const cuenta = cuentaParaElModo();
  // Sin cuenta abierta sigue la puerta de siempre. Una billetera propia no la necesita, salvo la que allá no se ofrece.
  // La Cuenta de prueba solo la necesita al pasar a Oficial, donde hay que entrar con Google o con correo.
  const porLaCuenta = cuenta === null || cuenta === "sitio" || (cuenta === "prueba" && target === "mainnet") || laBilleteraNoSigue(target);
  const ingresar = porLaCuenta && !cuentaEnDestino && !conservarCupon;
  if (conCupon) pedirPasoDelCupon(ingresar);
  else if (ingresar) pedirIngresar();
  return true;
}

/**
 * Practicar en Prueba, de un toque: pasa a Prueba con la herramienta abierta y deja la marca para que la página de allá
 * entre sola con la cuenta de prueba (`initWalletUI` en wallet-ui.ts), sin la ventana de entrar en el medio. La lista que
 * se estaba armando viaja con el borrador de la pestaña (`reponerBorrador`). Con la guarda del cambio de modo cerrada no
 * hace nada, y si la recarga no se pudo pedir no deja la marca. Devuelve si se pidió el cambio.
 */
export function practicarEnPrueba(): boolean {
  if (!puedeCambiarDeModo()) return false;
  try {
    sessionStorage.setItem(MARCA_PRACTICAR, "1");
  } catch {
    /* sin almacenamiento, la página de Prueba abre con su botón de entrar */
  }
  const cambia = changeMode("testnet", "sortear");
  if (!cambia) {
    try {
      sessionStorage.removeItem(MARCA_PRACTICAR);
    } catch {
      /* no había nada que borrar */
    }
    return false;
  }
  limpiarPasoDelCupon();
  return true;
}

/** El otro modo al que se puede pasar desde el vigente. */
export const otroModo = (name: NetworkName): NetworkName => (name === "mainnet" ? "testnet" : "mainnet");

/** La marca de que en este navegador ya se confirmó el primer sello en Oficial. */
export const FIRST_OFFICIAL_KEY = "tinkazo.oficial.confirmado";

/** Si hace falta confirmar: solo en Oficial y solo la primera vez. */
export const haceFaltaConfirmar = (name: NetworkName, visto: boolean): boolean => name === "mainnet" && !visto;

/**
 * Si este navegador ya confirmó su primer sello en Oficial. Sin almacenamiento, se confirma cada vez.
 *
 * Con la mesa por momentos (#626) no se pregunta en el toque: el modo está a la vista en su ficha, junto a la tecla, y lo que
 * significa (queda guardado y cualquiera lo puede comprobar) va atado a la tecla. Sellar con la ficha Oficial a la vista es el sí.
 */
export function yaConfirmoPrimerOficial(): boolean {
  if (laMesaManda()) return true;
  try {
    return localStorage.getItem(FIRST_OFFICIAL_KEY) !== null;
  } catch {
    return false;
  }
}

export function marcarPrimerOficial(): void {
  try {
    localStorage.setItem(FIRST_OFFICIAL_KEY, "1");
  } catch {
    /* sin almacenamiento, la próxima vez se vuelve a preguntar */
  }
}

/**
 * La confirmación de la primera vez que se sella en Oficial en este navegador.
 * Devuelve verdadero si la persona elige sellar; si pasa a Prueba o cierra, falso. `enElToque`: corre en el mismo toque de Sellar, para lo
 * que el navegador solo deja hacer ahí.
 */
export function confirmarPrimerSelloOficial(enElToque?: () => void): Promise<boolean> {
  if (!haceFaltaConfirmar(network.name, yaConfirmoPrimerOficial())) {
    // Con la mesa por momentos, sellar con la ficha Oficial a la vista es el sí: queda anotado, y sin la mesa no se vuelve a preguntar.
    if (network.name === "mainnet" && laMesaManda()) marcarPrimerOficial();
    return Promise.resolve(true);
  }
  return new Promise((resolve) => {
    let listo = false;
    const terminar = (sellar: boolean): void => {
      if (listo) return;
      listo = true;
      resolve(sellar);
    };
    const dlg = abrirDialogo({ titulo: t("firstOfficialTitle"), onCerrar: () => terminar(false) });
    const cuerpo = document.createElement("p");
    cuerpo.textContent = t("firstOfficialBody");
    dlg.cuerpo.appendChild(cuerpo);
    const sellarBtn = botonPrincipal(t("firstOfficialSeal"));
    sellarBtn.addEventListener("click", () => {
      marcarPrimerOficial();
      enElToque?.();
      terminar(true);
      dlg.cerrar();
    });
    const aPrueba = document.createElement("button");
    aPrueba.type = "button";
    aPrueba.className = "mini ghost";
    aPrueba.textContent = t("firstOfficialToTest");
    aPrueba.addEventListener("click", () => {
      terminar(false);
      dlg.cerrar();
      pasarAModo("testnet");
    });
    dlg.pie.append(sellarBtn, aPrueba);
  });
}

/**
 * Lo que dice de Oficial la hoja: si el servidor da hoy el regalo a quien entra (`regaloAbierto`, de los precios), que
 * se organizan esos sorteos gratis. Se pregunta sin hacer esperar a la hoja, y con 0, sin respuesta o con la hoja ya
 * cerrada, queda lo de siempre.
 */
function decirElRegalo(cuerpo: HTMLElement): void {
  void import("../stellar/alta-oferta")
    .then(async (m) => ({ n: await m.regaloAbierto(), porEvento: await m.comoCuentaElServicio() }))
    .then(
      async ({ n, porEvento }) => {
        if (n <= 0) return;
        // Desde Prueba las palabras de la página no cambian: solo esta frase, que habla de Oficial, dice eventos si así cuenta el servicio.
        const enEventos = porEvento ? await import("../evento-textos") : null;
        const dice = !enEventos ? t("modeOfficialBodyRegalo") : gratisMesEnElBuild() ? enEventos.REGALO_DEL_MES_EN_EVENTOS[getLang()] : enEventos.PALABRAS_DEL_EVENTO[getLang()].modeOfficialBodyRegalo;
        if (cuerpo.isConnected) cuerpo.textContent = String(dice).replace("{n}", String(n));
      },
      () => undefined,
    );
}

/** Abre la hoja del modo. Sin modo Oficial para ofrecer, no hace nada. */
export function abrirHojaDeModo(): void {
  if (!hayModoOficial || typeof document === "undefined") return;
  document.querySelector(".modo-back")?.remove();
  const otro = otroModo(network.name);
  const bloqueado = !puedeCambiarDeModo();

  const volverA = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const back = document.createElement("div");
  back.className = "modal-back modo-back";
  const cerrarLaHoja = (): void => {
    document.removeEventListener("keydown", conEscape, true);
    back.remove();
    if (volverA?.isConnected) volverA.focus({ preventScroll: true });
  };
  const conEscape = (e: KeyboardEvent): void => {
    // Otra hoja tomó su lugar: esta ya no escucha.
    if (!back.isConnected) return document.removeEventListener("keydown", conEscape, true);
    tabAdentro(e, card);
    if (e.key !== "Escape") return;
    e.preventDefault();
    cerrarLaHoja();
  };
  const card = document.createElement("div");
  card.className = "modal-card modo-card";
  card.setAttribute("role", "dialog");
  card.setAttribute("aria-modal", "true");
  card.setAttribute("aria-label", t("modeSheetTitle"));
  card.tabIndex = -1;

  const title = document.createElement("h3");
  title.textContent = t("modeSheetTitle");
  card.appendChild(title);

  for (const name of ["mainnet", "testnet"] as const) {
    const opcion = document.createElement("section");
    opcion.className = `modo-opcion${name === network.name ? " actual" : ""}`;
    const nombre = document.createElement("h4");
    nombre.textContent = t(modeNameKey(name));
    const cuerpo = document.createElement("p");
    cuerpo.textContent = t(name === "mainnet" ? "modeOfficialBody" : "modeTestBody");
    if (name === "mainnet") decirElRegalo(cuerpo);
    opcion.append(nombre, cuerpo);
    if (name === network.name) {
      const actual = document.createElement("p");
      actual.className = "modo-actual";
      actual.textContent = t("modeCurrent");
      opcion.appendChild(actual);
    }
    card.appendChild(opcion);
  }

  const boton = document.createElement("button");
  boton.type = "button";
  // El botón principal queda solo para pasar a Oficial: pasar a Prueba es la acción secundaria de la hoja.
  boton.className = `${otro === "mainnet" ? "primary" : "ghost"} modo-cambiar`;
  boton.textContent = t(otro === "mainnet" ? "modeSwitchToOfficial" : "modeSwitchToTest");
  boton.disabled = bloqueado;
  boton.addEventListener("click", () => pasarAModo(otro));
  card.appendChild(boton);

  const cuenta = cuentaParaElModo();
  if (cuenta === "sitio" || laBilleteraNoSigue(otro) || (cuenta === "prueba" && network.name === "testnet" && otro === "mainnet")) {
    const aviso = document.createElement("p");
    aviso.className = "modo-cuenta";
    aviso.textContent = cuenta === "prueba" ? t("modeSwitchGuestAccount") : textoCuentaAlCambiar(network.name, otro);
    card.appendChild(aviso);
  }

  if (network.name === "testnet") {
    const cupon = document.createElement("button");
    cupon.type = "button";
    cupon.className = "ghost modo-cupon";
    cupon.textContent = t("modeHaveCoupon");
    cupon.disabled = bloqueado;
    cupon.addEventListener("click", () => pasarAModo("mainnet", { cupon: true }));
    card.appendChild(cupon);
  }

  if (bloqueado) {
    const aviso = document.createElement("p");
    aviso.className = "modo-bloqueo";
    aviso.textContent = t("modeSwitchBlocked");
    card.appendChild(aviso);
  }

  const cerrar = document.createElement("button");
  cerrar.type = "button";
  cerrar.className = "mini ghost";
  cerrar.textContent = t("impClose");
  cerrar.addEventListener("click", cerrarLaHoja);
  card.appendChild(cerrar);

  back.appendChild(card);
  cerrarAlTocarElFondo(back, cerrarLaHoja);
  document.addEventListener("keydown", conEscape, true);
  document.body.appendChild(back);
  card.focus({ preventScroll: true });
}
