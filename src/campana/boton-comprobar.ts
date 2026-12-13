import { boton } from "./adentro";
import type { DepsDelCelular, EstadoPropio, ResultadoDeSala } from "./celular";
import type { Comprobacion, DatosParaComprobar } from "./comprobar";
import { caja } from "./piezas";

const CLAVES = {
  inicio: "cpComprobar",
  leyendo: "cpComprobando",
  coincide: "cpCoincide",
  distinto: "cpDistinto",
  faltan: "cpFaltan",
  red: "cpSinRespuesta",
};

/** El botón no trae el verificador. Su renglón se actualiza sin repintar el premio ni interrumpir el festejo. */
export function crearComprobacion(
  deps: DepsDelCelular,
  { sorteo, ronda, total }: EstadoPropio,
  resultado: ResultadoDeSala | "red",
  sellada: DatosParaComprobar["sellada"],
  pedir: DepsDelCelular["resultado"],
) {
  const sala = { sorteo, ronda, total };
  const linea = caja("cmp-comprobar");
  linea.setAttribute("aria-live", "polite");
  let estado: Comprobacion | "inicio" | "leyendo" = "inicio";
  let vigente = true;
  const actualizar = (): void => {
    if (!vigente) return;
    const texto = deps.tx(CLAVES[estado]);
    linea.replaceChildren();
    if (estado === "inicio" || estado === "red" || estado === "leyendo") {
      const accion = boton(linea, texto, "cmp-suave", () => void consultar());
      accion.disabled = estado === "leyendo";
    } else linea.textContent = texto;
  };
  async function consultar(): Promise<void> {
    if (!vigente || estado === "leyendo") return;
    estado = "leyendo";
    actualizar();
    try {
      if (resultado === "red") resultado = await pedir() ?? "red";
      if (!vigente) return;
      if (resultado === "red") estado = "red";
      else {
        const { comprobar } = await import("./comprobar");
        if (!vigente) return;
        estado = await comprobar({ campana: deps.campana, sala, resultado, sellada });
      }
    } catch {
      estado = "red";
    }
    actualizar();
  }
  return {
    descartar() {
      vigente = false;
      linea.remove();
    },
    misma: (r: ResultadoDeSala | "red") =>
      // El reloj y el toque esperan la misma lista. Si el reloj llega primero, conservar el renglón
      // donde consultar() va a mostrar el veredicto; con la lista ya recibida sí se compara completa.
      (resultado === "red" && estado === "leyendo") || JSON.stringify(r) === JSON.stringify(resultado),
    pintar(raiz: HTMLElement) {
      actualizar();
      raiz.querySelector("#cmp-estado .cmp-hero")?.prepend(linea);
    },
  };
}
