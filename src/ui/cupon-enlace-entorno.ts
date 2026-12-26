import { altaActiva } from "../stellar/alta-config";
import { network } from "../stellar/config";
import { ingresoPropioEn } from "../ingreso/tecla";
import { ponerBajoLaCabecera } from "./bajo-la-cabecera";
import { copiarTexto } from "./copiar-texto";
import { type EntornoDelCupon, iniciarCuponDelEnlace } from "./cupon-enlace";
import { currentSession, enNavegadorDeApp, entrar, estadoDeLaCuenta } from "./wallet-ui";

/**
 * El entorno de verdad del cupón del enlace (`cupon-enlace.ts`): la dirección de la página, el almacén de la pestaña y
 * la cuenta de `wallet-ui.ts`. Se llama una vez, con la cuenta ya armada (`initWalletUI`).
 */

function almacenDeLaPestana(): EntornoDelCupon["almacen"] {
  try {
    return typeof sessionStorage === "undefined" ? null : sessionStorage;
  } catch {
    return null;
  }
}

export function entornoDelCupon(): EntornoDelCupon {
  return {
    activo: altaActiva(),
    enApp: enNavegadorDeApp(),
    almacen: almacenDeLaPestana(),
    direccion: () => ({ origen: location.origin, ruta: location.pathname, busqueda: location.search, fragmento: location.hash }),
    // Al sacar el cupón con la herramienta a la vista, la dirección dice que es la herramienta: sola es la portada, y ahí llevaría el próximo Atrás.
    reemplazar: (url) => history.replaceState(history.state, "", document.body.dataset.vista === "app" && !url.includes("#") ? `${url}#sortear` : url),
    sesion: () => {
      const s = currentSession();
      // Google o correo: la cuenta que firma y manda sola. Freighter (a mano) y la cuenta de prueba son billeteras propias.
      return s ? { pollar: s.kind === "external" && !s.aMano } : null;
    },
    ocupada: () => {
      const e = estadoDeLaCuenta().estado;
      return e === "retomando" || e === "conectando";
    },
    entrar: () => void entrar({ conTerminos: true, cupon: true }),
    conTerminos: () => network.name === "mainnet",
    // Abre la ventana de entrar: no nombra a Google, que es una de las formas.
    claveDeEntrar: () => "ctaHero",
    copiar: copiarTexto,
    insertar: ponerBajoLaCabecera,
  };
}

/** Arranca el cupón del enlace en la página. Sin el acceso por cupón a la vista no hace nada. */
export function iniciarCupon(): void {
  // Con el ingreso propio, la ventana de entrar lleva su línea de los términos junto al botón de Google: la franja no la repite.
  if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && ingresoPropioEn(network.name)) {
    iniciarCuponDelEnlace({ ...entornoDelCupon(), conTerminos: () => false });
    return;
  }
  iniciarCuponDelEnlace(entornoDelCupon());
}
