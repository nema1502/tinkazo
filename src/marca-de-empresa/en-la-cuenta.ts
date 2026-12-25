import { campanasActivo } from "../campana/bandera";
import { direccionDelPanel } from "../campana/direccion-del-panel";
import { salaDeCampanaActiva } from "../campana/en-curso";
import { ponerLaPuertaDeLaEmpresa, type PuertaDeTuCuenta } from "../ingreso/puertas";
import { enElMomento } from "../ingreso/tecla";
import { seVaDeLaPagina } from "../se-va";
import { DIRECCION_DE_CREAR, conIdiomaYTema } from "./direcciones";
import { PUESTITO } from "./dibujo";
import { CLAVE_DEL_FORMULARIO } from "./marca";
import { tc } from "./textos-camino";

/**
 * Soy una empresa, adentro de Tu cuenta: la tercera puerta (`ingreso/puertas.ts`), con el puestito. Dice qué va a pasar: quien ya empezó una
 * campaña la sigue, quien tiene una abierta va derecho a la suya, y con el sorteo ya hecho va a entregar el premio. Sin las campañas abiertas
 * no hay puerta, y desde que se toca Sortear hasta la lista siguiente tampoco: ahí no se ofrece nada.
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

/** Tu cuenta se cierra en el mismo toque. */
const irDesdeLaVentana = (d: string): void => {
  seVaDeLaPagina();
  location.assign(d);
};

export function puertaDeEmpresa(ir: (direccion: string) => void = irDesdeLaVentana): PuertaDeTuCuenta | null {
  if (!campanasActivo() || enElMomento() || document.body.hasAttribute("data-show")) return null;
  const sala = salaDeCampanaActiva("mainnet"), direccion = sala ? direccionDelPanel(location.search) : conIdiomaYTema(DIRECCION_DE_CREAR, location.search);
  return { texto: tc(sala ? (sala.fase === "sorteada" ? "entregar" : "verMia") : hayAMedias() ? "seguirla" : "soy"), dibujo: PUESTITO, abrir: () => ir(direccion) };
}

/** La deja puesta para cada vez que se abra Tu cuenta. */
export const ponerSoyUnaEmpresa = (): void => ponerLaPuertaDeLaEmpresa(() => puertaDeEmpresa());
