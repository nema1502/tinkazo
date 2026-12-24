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
import { olvidarQueEntraParaElAviso } from "../ui/aviso-anterior-a-la-vista";
import { abrirDialogo } from "../ui/dialogo";
import { pintarPorUnir } from "./por-unir";
import { AVISO_LEIDO, enElMomento, hacerDeLaTecla } from "./tecla";
import { textoDelIngreso } from "./textos";
import { prepararAManoPara } from "./vuelta-de-la-llave";

export interface DatosDeTuCuenta {
  nombre: string;
  foto: string;
  correo: string;
  salir: () => void;
  /** Quién está adentro (la clave de su sesión) y en qué red: para decir si tiene otra cuenta de antes sin unir (`por-unir.ts`). */
  persona?: string;
  red?: string;
  /** false: este armado no tiene la cuenta de los dólares, y la línea que la abre no va (prometería una ventana que no hay). */
  conDolares?: boolean;
}

export function abrirTuCuenta(d: DatosDeTuCuenta): void {
  const idioma = getLang() === "en" ? "en" : "es";
  /** Se cierra para salir o para abrir otra cuenta suya: es el camino de quien vino a cambiar de cuenta. */
  let cambia = false;
  const dlg = abrirDialogo({
    titulo: textoDelIngreso("inCuentaTitulo", idioma),
    // Si la cerró sin cambiar nada, quien entre después no entra para guardar el sorteo de antes (issue 740).
    onCerrar: () => {
      document.removeEventListener(AVISO_LEIDO, ponerPreparar);
      if (!cambia) olvidarQueEntraParaElAviso();
    },
  });
  const cerrarParaCambiar = (): void => {
    cambia = true;
    dlg.cerrar();
  };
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
  const lugar = document.createElement("div");
  lugar.className = "in-llave";
  dlg.cuerpo.append(lugar);
  // Sin la llave en este aparato, prepararlo queda a mano acá, también después de un Ahora no (#694). Tu cuenta se cierra antes. Si la
  // lectura de la cuenta todavía no contestó, el botón aparece cuando conteste, con Tu cuenta abierta (#737).
  function ponerPreparar(): void {
    const aparato = d.red && !document.getElementById("in-preparar") ? prepararAManoPara(d.red, d.persona ?? null) : null;
    if (!aparato) return;
    document.removeEventListener(AVISO_LEIDO, ponerPreparar);
    const fila = document.createElement("p");
    fila.id = "in-preparar";
    const preparar = document.createElement("button");
    preparar.type = "button";
    preparar.className = "mini solid";
    preparar.textContent = textoDelIngreso(aparato === "compu" ? "inTeclaCompu" : "inTeclaCelular", idioma);
    preparar.addEventListener("click", () => {
      // Si el sorteo empezó con Tu cuenta abierta, preparar espera: el botón se va y Tu cuenta sigue a la vista, con el foco en ella.
      if (enElMomento()) {
        dlg.card.focus({ preventScroll: true });
        fila.remove();
        return;
      }
      dlg.cerrar();
      hacerDeLaTecla("abrir-preparar");
    });
    fila.append(preparar);
    lugar.after(fila);
  }
  document.addEventListener(AVISO_LEIDO, ponerPreparar);
  ponerPreparar();
  // Los dólares y las campañas: una línea con el botón que abre la cuenta del proveedor. Tu cuenta se cierra antes de abrirla.
  const dolares = document.createElement("p");
  dolares.id = "in-dolares";
  dolares.className = "note";
  dolares.append(`${textoDelIngreso("inDolaresEnTuCuenta", idioma)} `);
  const seguir = document.createElement("button");
  seguir.type = "button";
  seguir.className = "mini ghost";
  seguir.textContent = textoDelIngreso("inAbrirDolares", idioma);
  seguir.addEventListener("click", () => {
    cerrarParaCambiar();
    hacerDeLaTecla("abrir-proveedor");
  });
  dolares.append(seguir);
  if (d.conDolares !== false) dlg.cuerpo.append(dolares);
  // Otra cuenta de antes sin unir: una línea con el botón que la abre. Tu cuenta se cierra antes de abrirla.
  if (d.persona && d.red) pintarPorUnir({ red: d.red, persona: d.persona, idioma, dentroDe: dlg.cuerpo, alAbrir: cerrarParaCambiar });
  void import("../ui/llave-sello")
    .then((ls) => ls.laLlave()?.panel(lugar, ls.accionesSinLista(null)))
    .catch(() => undefined);
  const salir = document.createElement("button");
  salir.type = "button";
  salir.className = "login-modo";
  salir.textContent = textoDelIngreso("inSalir", idioma);
  salir.addEventListener("click", () => {
    cerrarParaCambiar();
    d.salir();
  });
  void import("../marca-de-empresa/en-la-cuenta").then((m) => m.ponerEnTuCuenta(dlg.cuerpo)).catch(() => undefined);
  dlg.pie.append(salir);
}
