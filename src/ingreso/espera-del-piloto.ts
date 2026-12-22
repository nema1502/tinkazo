/**
 * Mientras baja lo del piloto de la cuenta (#662), el toque que abre una ventana (entrar, la de dentro de una app, seguir sin llave o Tu
 * cuenta) tiene respuesta en el acto: una ventana ocupada que dice Un momento…, y la de verdad la reemplaza cuando llega (o cuando vence
 * su tope). Si la persona la cierra (la x, Escape o el fondo), lo que llega después no abre nada, y un toque nuevo vuelve a empezar.
 * Nadie toca un botón que no hace nada, ni siquiera con la red lenta de un evento.
 */
import { getLang } from "../i18n";
import { abrirDialogo } from "../ui/dialogo";
import { textoDelIngreso, type ClaveDelIngreso } from "./textos";

export interface VentanaDeEspera {
  /** Cierra la espera y abre la de verdad con `abrir`, si la persona no la cerró antes. */
  seguir(abrir: () => void): void;
}

/**
 * Abre la ventana de espera. `titulo`: el de la ventana que viene, si se sabe sin lo del piloto (Tu cuenta), o Un momento…
 * `alCerrarla`: la persona la cerró antes de que llegara lo del piloto.
 */
export function abrirVentanaDeEspera(alCerrarla: () => void, titulo: ClaveDelIngreso = "inEspera"): VentanaDeEspera {
  const idioma = getLang() === "en" ? "en" : "es";
  let siguiendo = false;
  let cerradaPorLaPersona = false;
  const dlg = abrirDialogo({
    titulo: textoDelIngreso(titulo, idioma),
    onCerrar: () => {
      if (siguiendo) return;
      cerradaPorLaPersona = true;
      alCerrarla();
    },
  });
  dlg.card.classList.add("in-esperando");
  dlg.card.setAttribute("aria-busy", "true");
  // Sin acciones: el pie vacío no deja una franja.
  dlg.pie.remove();
  if (titulo !== "inEspera") {
    const linea = document.createElement("p");
    linea.className = "in-linea";
    linea.textContent = textoDelIngreso("inEspera", idioma);
    dlg.cuerpo.append(linea);
  }
  return {
    seguir(abrir) {
      if (cerradaPorLaPersona || siguiendo) return;
      siguiendo = true;
      dlg.cerrar();
      abrir();
    },
  };
}
