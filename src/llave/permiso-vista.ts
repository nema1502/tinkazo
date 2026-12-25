/**
 * Qué se ve al dar el permiso por horas (issue 850), sin DOM, como `vista.ts`. Una pantalla con su dibujo, para qué es, cuánto
 * dura y un botón. Va antes de la ventana del sistema, que no se puede cambiar y sin aviso parece que alguien quiere entrar al aparato.
 */
import type { TipoDeAparato } from "./dispositivo";
import { textoDelPermiso, type ClaveDelPermiso } from "./permiso-textos";
import type { Boton, Vista } from "./vista";

/** `pedir`: la pregunta (`espera`: falta releer la red). `corre`: la ventana del sistema está abierta. `manda`: ya puso la huella. `no-salio`: sigue con la huella de siempre, o con el permiso de antes si todavía vale (`hasta`, la hora en palabras). */
export type PantallaDelPermiso = { p: "permiso"; fase: "pedir" | "corre" | "manda" | "no-salio"; espera?: true; hasta?: string };

export function vistaDelPermiso(x: PantallaDelPermiso, idioma: "es" | "en", aparato: TipoDeAparato, ahoraNo: string, otraVez: string): Vista {
  const tx = (c: ClaveDelPermiso): string => textoDelPermiso(c, idioma);
  const base: Vista = { pantalla: x.fase === "no-salio" ? "permiso-no-salio" : "permiso", titulo: tx("llPmTitulo"), lineas: [tx(aparato === "compu" ? "llPmLineaCompu" : "llPmLineaCelular"), tx(aparato === "compu" ? "llPmDuraCompu" : "llPmDuraCelular")], lista: null, google: null, principal: null, medio: null, secundario: null, estado: null };
  if (x.fase === "no-salio")
    return { ...base, titulo: tx("llPmNoTitulo"), lineas: [x.hasta === undefined ? tx("llPmNoLinea") : tx("llPmPanel").replace("{hora}", x.hasta)], principal: { accion: "cerrar", texto: tx("llPmSeguir") }, secundario: { accion: "dar-permiso", texto: otraVez } };
  const corriendo: Partial<Boton> = { texto: tx("llPmMomento"), ocupado: true, apagado: true };
  if (x.fase !== "pedir") return { ...base, principal: { accion: "dar-permiso", texto: "", ...corriendo }, estado: tx(x.fase === "corre" ? "llPmEsperando" : "llPmGuardando") };
  return { ...base, principal: { accion: "dar-permiso", texto: tx("llPmBoton"), ...(x.espera ? corriendo : {}) }, secundario: { accion: "cerrar", texto: ahoraNo } };
}
