import "./pagina";
import { cargaOpcional } from "./version-nueva";
import "./equipos/equipos.css";
import { equiposActivo } from "./equipos/bandera";
import { cifrarEquipo } from "./equipos/datos";
import { type EquipoDelEnlace, direccionDelSorteo, hashDelEquipo, leerEnlaceDeRegistro, leerEquipoDelEnlace } from "./equipos/enlace";
import { montarRegistro } from "./equipos/registro";
import { onLangChange, texto } from "./idioma";
import { enNavegadorDeApp } from "./navegador";
import { anotarEquipoEnSala, leerEstadoDeEquipo, leerPublico } from "./sala/equipos";
import { hayModoOficial, network } from "./stellar/config";
import { hasPollarKey, leerMarcaPollar } from "./stellar/pollar-config";
import { clearSessionKind, loadBilletera, loadSessionKind, saveSessionKind } from "./stellar/session-store";
import { cuentaDeLaSesion, entrarYRecordar, salirParaCambiar } from "./equipos/sesion";
import { irAPagina } from "./se-va";
import { copiarTexto } from "./ui/copiar-texto";
import { mandarTexto } from "./ui/mandar";

/**
 * La página de registro de un equipo (`equipos.html`): el QR de la pantalla del evento la abre, y el encargado del
 * equipo entra con su cuenta, escribe el nombre del equipo y sus integrantes y lo anota.
 *
 * El enlace trae la sala en la dirección (`?sala=`) y la clave que cifra los nombres después del `#`, que ningún
 * navegador manda a un servidor. Detrás de la bandera `VITE_EQUIPOS`: apagada, la página dice que el registro no
 * está abierto. Todo lo que se puede probar sin navegador vive en `equipos/registro.ts`.
 */

const hayPollar = hasPollarKey(network.name);
// El navegador de una app (Instagram, Facebook…) no deja entrar con Google, aunque el sitio lo ofrezca: el aviso
// manda a abrir el enlace en el navegador del teléfono. Sin Pollar en el sitio (compilación local) no hay aviso.
const deApp = enNavegadorDeApp(navigator.userAgent);
const enApp = hayPollar && deApp;
const hayGoogle = hayPollar && !deApp;

// El SDK de Pollar baja con la página quieta: abrir la ventana de Google tiene que salir del toque, sin esperas.
// Con el registro de equipos apagado (VITE_EQUIPOS) la página no deja entrar a nadie: no hay para qué bajarlo.
// Si no baja, se vuelve a pedir al tocar el botón, y el fallo no despierta el aviso de versión nueva.
if (hayGoogle && equiposActivo()) void cargaOpcional(import("./stellar/wallet-pollar").then((m) => m.precargarSdk()));

const raiz = document.querySelector<HTMLElement>(".eqp");
const sala = leerEnlaceDeRegistro(location.search, location.hash, location.hostname);
/** La dirección de esta página con el equipo sin cuenta después de la clave (su enlace propio), o la del QR. */
const direccionCon = (e: EquipoDelEnlace | null): string => `${location.origin}${location.pathname}${location.search}#${hashDelEquipo(sala?.clave ?? "", e)}`;
if (raiz) {
  const registro = montarRegistro(raiz, {
    tx: texto,
    sala,
    // El enlace propio de un equipo anotado sin cuenta: abierto en otro navegador, trae al equipo para poner la cuenta.
    enlacePropio: leerEquipoDelEnlace(location.hash),
    // La dirección queda con el enlace propio: el menú Abrir en el navegador de una app lleva al equipo con ella.
    fijarEnlace: (e) => {
      try {
        history.replaceState(history.state, "", direccionCon(e));
      } catch {
        /* sin historial que tocar: el equipo sigue en este navegador */
      }
    },
    compartir: async (e) => {
      const enlace = direccionCon(e), como = await mandarTexto(enlace);
      if (como !== null) return como;
      // El navegador de una app puede negar la ventana y el portapapeles: se copia con el respaldo y, si tampoco, el enlace queda a la vista.
      return (await copiarTexto(enlace)) ? "copy" : { aMano: enlace };
    },
    activo: equiposActivo(),
    red: network.name,
    hayGoogle,
    enApp,
    // La sesión que ya está abierta en este celular (Google, Freighter o la cuenta de prueba): si hay una, no se pide
    // otra. Nada de esto abre una ventana ni pide permiso.
    cuentaRecordada: () =>
      cuentaDeLaSesion({
        tipo: loadSessionKind(network.name),
        hayPollar,
        google: async () => {
          const m = await import("./stellar/wallet-pollar");
          return m.pollarWallet.restore({ ventanaMs: m.LISTO_MS });
        },
        freighter: async () => (await import("./stellar/wallet-lite")).freighterWallet.restore(),
        billetera: () => loadBilletera(network.name)[1],
        prueba: async () => (await import("./stellar/wallet")).guestWallet.restore(),
      }),
    // Lo que se puede retomar sin abrir nada: el tipo de sesión guardado o la marca de Google. Sin eso no se dice
    // Retomando tu cuenta.
    hayCuentaGuardada: () => {
      try {
        return loadSessionKind(network.name) !== null || (hayPollar && leerMarcaPollar(localStorage, network.name) !== null);
      } catch {
        return false;
      }
    },
    // Quien entra desde el QR queda adentro también para la cabecera de las páginas de lectura (`pagina.ts`).
    entrarConGoogle: async () => {
      const { pollarWallet } = await import("./stellar/wallet-pollar");
      return entrarYRecordar(
        () => pollarWallet.connect(),
        () => saveSessionKind("google", network.name),
      );
    },
    salirParaCambiar: async () => {
      const [{ pollarWallet, LISTO_MS }, { otraPestanaOcupada }] = await Promise.all([import("./stellar/wallet-pollar"), import("./stellar/pollar-ocupada")]);
      return salirParaCambiar({
        ocupada: () => otraPestanaOcupada(),
        retomar: () => pollarWallet.restore({ ventanaMs: LISTO_MS }),
        cerrar: () => pollarWallet.disconnect(),
        // La de otra billetera, si era con la que estaba, no es del proveedor: queda.
        olvidar: () => {
          if (loadSessionKind(network.name) === "google") clearSessionKind(network.name);
        },
        // Sin la función (navegadores viejos) se intenta igual: decide el navegador.
        hayGesto: () => (navigator as Navigator & { userActivation?: { isActive: boolean } }).userActivation?.isActive ?? true,
      });
    },
    leerPublico,
    anotar: anotarEquipoEnSala,
    leerEstado: leerEstadoDeEquipo,
    cifrar: cifrarEquipo,
    local: localStorage,
    sesion: sessionStorage,
    // La herramienta se abre en esta pestaña, con la sesión de la cuenta y el borrador que se acaba de dejar, en el modo del registro.
    irAlSorteo: () => irAPagina(direccionDelSorteo(network.name, hayModoOficial)),
    cada: (f, ms) => {
      const id = setInterval(f, ms);
      return () => clearInterval(id);
    },
    visible: () => document.visibilityState === "visible",
  });
  onLangChange(() => registro.pintar());
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") registro.alVolver();
  });
}
