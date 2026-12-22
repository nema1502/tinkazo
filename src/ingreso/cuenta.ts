/**
 * Tu cuenta con el ingreso propio (#557): el nombre, la foto y el correo de la cuenta de Google, lo de la llave de este aparato
 * (Sellás con este celular, Tus sorteos oficiales, Tus aparatos, que arma la llave) y Salir abajo. Sin dirección ni saldo: la
 * sesión propia no tiene billetera. Los dólares y las campañas se manejan desde la cuenta de Google del proveedor: una línea lo
 * dice, con el botón que la abre, así Tu cuenta no es un callejón. Si la persona tiene otra cuenta de antes sin unir, lo dice en una
 * línea con el botón que la abre (`por-unir.ts`). Sin la llave en este aparato, Preparar este celular o esta compu, también después de
 * un Ahora no (#694).
 */
import "./ingreso.css";
import { getLang } from "../i18n";
import { abrirDialogo } from "../ui/dialogo";
import { abrirVentanaDeEspera } from "./espera-del-piloto";
import { pintarPorUnir } from "./por-unir";
import { enElMomento, hacerDeLaTecla } from "./tecla";
import { textoDelIngreso } from "./textos";
import { pilotoDeLaCuenta } from "./piloto-cuenta";
import { bajarElPiloto, piezasDelPiloto } from "./piloto-bajado";
import type { AparatoDelMomento } from "./momento";
import { prepararAManoPara } from "./vuelta-de-la-llave";

export interface DatosDeTuCuenta {
  nombre: string;
  foto: string;
  correo: string;
  salir: () => void;
  /** Quién está adentro (la clave de su sesión) y en qué red: para decir si tiene otra cuenta de antes sin unir (`por-unir.ts`). */
  persona?: string;
  red?: string;
  /** Para probar: si este aparato tiene la llave de quien está adentro. Por defecto, lo que dice el navegador. */
  llave?: boolean;
  /** Para probar y para la muestra: si este aparato guarda la llave. Por defecto, lo que se miró al entrar. */
  aparato?: AparatoDelMomento;
  /** Para la muestra: si vale el piloto de la cuenta (#662), sin mirar el armado. Por defecto, la marca (`pilotoDeLaCuenta`). */
  piloto?: boolean;
}

/** Lo más que Tu cuenta espera lo del piloto (#662): pasado, se abre como siempre, y el toque nunca queda sin respuesta. */
export const TOPE_DE_TU_CUENTA_MS = 3_000;

/** Tu cuenta ya espera lo del piloto: otro toque mientras tanto no abre otra encima. */
let tuCuentaEnCamino = false;

export function abrirTuCuenta(d: DatosDeTuCuenta): void {
  // Con la marca del piloto de la cuenta (#662), sus filas bajan aparte (`piloto-bajado.ts`): si todavía no llegaron, Tu cuenta dice Un
  // momento… en el acto y se abre cuando llegan, y como siempre si no pudieron bajar o no llegaron a tiempo. Una sola vez, aunque se toque
  // de nuevo. Sin la marca, en el acto.
  if ((d.piloto ?? pilotoDeLaCuenta()) && !piezasDelPiloto()) {
    if (tuCuentaEnCamino) return;
    tuCuentaEnCamino = true;
    let abierta = false;
    // Mientras tanto, el toque tiene respuesta: Tu cuenta, Un momento… Si la persona la cierra, no se abre nada después.
    const espera = abrirVentanaDeEspera(() => {
      abierta = true;
      tuCuentaEnCamino = false;
    }, "inCuentaTitulo");
    const abrir = (): void => {
      if (abierta) return;
      abierta = true;
      tuCuentaEnCamino = false;
      espera.seguir(() => pintarTuCuenta(d));
    };
    void bajarElPiloto().then(abrir, abrir);
    setTimeout(abrir, TOPE_DE_TU_CUENTA_MS);
    return;
  }
  pintarTuCuenta(d);
}

function pintarTuCuenta(d: DatosDeTuCuenta): void {
  /** Lo del piloto, con la marca y ya bajado. */
  const pz = (d.piloto ?? pilotoDeLaCuenta()) ? piezasDelPiloto() : null;
  const idioma = getLang() === "en" ? "en" : "es";
  const dlg = abrirDialogo({ titulo: textoDelIngreso("inCuentaTitulo", idioma) });
  dlg.cuerpo.classList.add("in-cuenta");
  const quien = document.createElement("div");
  quien.className = "in-quien";
  if (d.foto) {
    const img = document.createElement("img");
    img.src = d.foto;
    img.alt = "";
    img.width = 48;
    img.height = 48;
    img.referrerPolicy = "no-referrer";
    img.addEventListener("error", () => img.remove());
    quien.append(img);
  }
  const textos = document.createElement("div");
  const nombre = document.createElement("strong");
  nombre.textContent = d.nombre;
  const correo = document.createElement("span");
  correo.textContent = d.correo;
  textos.append(nombre, correo);
  quien.append(textos);
  dlg.cuerpo.append(quien);
  // Con el piloto de la cuenta (#662), la fila de la llave de acceso: lista, o Crear llave de acceso si falta en este aparato y se puede
  // guardar acá.
  if (pz) dlg.cuerpo.classList.add("in-cuenta-piloto");
  // Sin la llave en este aparato, prepararlo queda a mano acá, también después de un Ahora no (#694), y nunca en el momento del sorteo. Con
  // el piloto lo dice la fila de la llave, y sin él su botón: lo mismo, con el mismo toque. Tu cuenta se cierra antes.
  const aparato = d.red ? prepararAManoPara(d.red, d.persona ?? null) : null;
  const preparar = (fila: HTMLElement): void => {
    // Si el sorteo empezó con Tu cuenta abierta, preparar espera: el botón se va y Tu cuenta sigue a la vista, con el foco en ella.
    if (enElMomento()) {
      dlg.card.focus({ preventScroll: true });
      fila.remove();
      return;
    }
    dlg.cerrar();
    // Con el piloto, Ahora no en la oferta que se abre desde acá solo cierra.
    if (pz) hacerDeLaTecla("abrir-preparar", "tu-cuenta");
    else hacerDeLaTecla("abrir-preparar");
  };
  const filaLlave = pz
    ? pz.filaDeLaLlave({
        red: d.red,
        persona: d.persona,
        ...(d.llave !== undefined ? { llave: d.llave } : {}),
        sePuedeCrear: d.aparato ? d.aparato === "sirve" && !enElMomento() : aparato !== null,
        idioma,
        alCrear: preparar,
      })
    : null;
  if (filaLlave) dlg.cuerpo.append(filaLlave);
  const lugar = document.createElement("div");
  lugar.className = "in-llave";
  dlg.cuerpo.append(lugar);
  if (aparato && !pz) {
    const fila = document.createElement("p");
    fila.id = "in-preparar";
    const boton = document.createElement("button");
    boton.type = "button";
    boton.className = "mini solid";
    boton.textContent = textoDelIngreso(aparato === "compu" ? "inTeclaCompu" : "inTeclaCelular", idioma);
    boton.addEventListener("click", () => preparar(fila));
    fila.append(boton);
    dlg.cuerpo.append(fila);
  }
  // Los dólares y las campañas: una línea con el botón que abre la cuenta del proveedor. Tu cuenta se cierra antes de abrirla.
  const dolares = document.createElement("p");
  dolares.id = "in-dolares";
  dolares.className = "note";
  dolares.append(`${textoDelIngreso("inDolaresEnTuCuenta", idioma)} `);
  const seguir = document.createElement("button");
  seguir.type = "button";
  seguir.className = "mini ghost";
  seguir.textContent = textoDelIngreso("inAbrirTuCuenta", idioma);
  seguir.addEventListener("click", () => {
    dlg.cerrar();
    hacerDeLaTecla("abrir-proveedor");
  });
  dolares.append(seguir);
  // Con el piloto, la fila de Tus dólares digitales, con el mismo botón (abre la misma cuenta, como hoy).
  dlg.cuerpo.append(pz ? pz.filaDeLosDolares(idioma, () => seguir.click()) : dolares);
  // Otra cuenta de antes sin unir: una línea con el botón que la abre. Tu cuenta se cierra antes de abrirla.
  if (d.persona && d.red) pintarPorUnir({ red: d.red, persona: d.persona, idioma, dentroDe: dlg.cuerpo, alAbrir: () => dlg.cerrar() });
  void import("../ui/llave-sello")
    .then((ls) => ls.laLlave()?.panel(lugar, ls.accionesSinLista(null)))
    .catch(() => undefined);
  const salir = document.createElement("button");
  salir.type = "button";
  salir.className = "login-modo";
  salir.textContent = textoDelIngreso("inSalir", idioma);
  salir.addEventListener("click", () => {
    dlg.cerrar();
    d.salir();
  });
  dlg.pie.append(salir);
}
