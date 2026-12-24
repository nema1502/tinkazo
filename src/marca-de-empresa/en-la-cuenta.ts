import "./en-la-cuenta.css";
import { campanasActivo } from "../campana/bandera";
import { direccionDelPanel } from "../campana/direccion-del-panel";
import { salaDeCampanaActiva } from "../campana/en-curso";
import { enElMomento } from "../ingreso/tecla";
import { DIRECCION_DE_CREAR, conIdiomaYTema } from "./direcciones";
import { PUESTITO } from "./dibujo";
import { CLAVE_DEL_FORMULARIO } from "./marca";
import { tc } from "./textos-camino";

/**
 * Soy una empresa, adentro de Tu cuenta: una tarjeta con su dibujo que dice para qué sirve y lleva al camino. Quien ya empezó una campaña
 * la sigue, y quien tiene una abierta va derecho a la suya. Sin las campañas abiertas no hay tarjeta, y desde que se toca Sortear hasta la
 * lista siguiente tampoco: ahí no se ofrece nada.
 */

/** Si en este navegador quedó una campaña empezada: alcanza con que tenga el nombre de la empresa. */
export function hayAMedias(almacen: Pick<Storage, "getItem"> = localStorage): boolean {
  try {
    const x = JSON.parse(almacen.getItem(CLAVE_DEL_FORMULARIO) ?? "null") as { nombre?: unknown } | null;
    return typeof x?.nombre === "string" && x.nombre.trim() !== "";
  } catch {
    return false;
  }
}

export function tarjetaDeEmpresa(): HTMLElement | null {
  if (!campanasActivo()) return null;
  const sala = salaDeCampanaActiva("mainnet"), abierta = sala !== null, salio = sala?.fase === "sorteada", aMedias = !abierta && hayAMedias();
  const caja = document.createElement("section"), dibujo = document.createElement("span"), dice = document.createElement("div");
  caja.className = "soy-tarjeta";
  dibujo.className = "soy-dibujo";
  dibujo.innerHTML = PUESTITO;
  const titulo = document.createElement("strong"), linea = document.createElement("span"), ir = document.createElement("a");
  titulo.id = "soy-tarjeta-t";
  caja.setAttribute("aria-labelledby", titulo.id);
  titulo.textContent = tc(salio ? "salioT" : abierta ? "marchaT" : aMedias ? "mediasT" : "cuentaT");
  linea.textContent = tc(salio ? "salioB" : abierta ? "aVer" : aMedias ? "mediasB" : "cuentaB");
  dice.append(titulo, linea);
  ir.className = "soy-ir";
  ir.id = "soy-ir";
  ir.textContent = tc(abierta ? "verMia" : aMedias ? "seguirla" : "soy");
  ir.href = abierta ? direccionDelPanel(location.search) : conIdiomaYTema(DIRECCION_DE_CREAR, location.search);
  caja.append(dibujo, dice, ir);
  return caja;
}

/** La pone al final de Tu cuenta, una sola vez. */
export function ponerEnTuCuenta(cuerpo: HTMLElement): void {
  if (cuerpo.querySelector(".soy-tarjeta") || enElMomento() || document.body.hasAttribute("data-show")) return;
  const tarjeta = tarjetaDeEmpresa();
  if (tarjeta) cuerpo.append(tarjeta);
}
