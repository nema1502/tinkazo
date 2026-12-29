import { sinGrabar } from "../../ensayo-modo";
import { app } from "../../state";
import { VERSION_NOTICE_ID } from "../../version-nueva";
import { alSalirDelMomento } from "../al-salir-del-momento";
import { avisarQueFaltaUnaParte } from "../aviso-no-cargo";
import { alCambiarElToqueDeSellar, seTocoSellar } from "../logo-a-tiempo";
import { sorteoEnMarcha } from "../sorteo-en-marcha";
import { FALTA_UNA_PARTE, laSalaMira } from "../tapa-la-sala";
import { hayToqueQueEspera } from "../toque-que-espera";
import { tx } from "./textos";

/**
 * Una parte que se adelanta no bajó con ningún intento (#854). Hay navegadores que recuerdan ese fallo hasta recargar: ahí repetir no sirve,
 * y lo que sirve es volver a cargar. Se ofrece una vez, armando la lista, que sigue en su lugar al recargar. Nunca desde el toque de Sellar
 * hasta que se empieza otra, ni en un ejemplo o un ensayo, que no guardan su lista.
 */
const ocupada = (): boolean => app.frozen !== null || seTocoSellar() || hayToqueQueEspera() || sorteoEnMarcha() || laSalaMira() || sinGrabar();
/** La red puede decir que anda y no entregar nada: recargar cambiaría la herramienta por la página de error del navegador. */
const laPaginaContesta = async (): Promise<boolean> =>
  navigator.onLine !== false && (await fetch(location.pathname, { method: "HEAD", cache: "no-store" }).then((r) => r.ok, () => false));

let mirando = false, ofrecido = false;
export async function ofrecerVolverACargar(falta: () => boolean): Promise<void> {
  if (mirando || ofrecido) return;
  mirando = true;
  if (ocupada()) await new Promise<void>((listo) => alSalirDelMomento(ocupada, listo));
  const contesta = falta() && (await laPaginaContesta());
  mirando = false;
  // Con una versión nueva publicada su cinta ya ofrece lo mismo, y si falta algo del sorteo, su aviso (`bajar-antes.ts`).
  if (!contesta || !falta() || ocupada() || document.querySelector(`#${VERSION_NOTICE_ID}, .${FALTA_UNA_PARTE}`)) return;
  const aviso = avisarQueFaltaUnaParte(tx("faltaUnaParte"));
  if (!aviso) return;
  ofrecido = true;
  const quitar = (): void => {
    aviso.remove();
    dejar();
    dejarDeMirar();
  };
  // Se va con el toque de Sellar, y también si al final llegó.
  const dejar = alCambiarElToqueDeSellar(quitar), dejarDeMirar = alSalirDelMomento(falta, quitar, 1_000);
}
