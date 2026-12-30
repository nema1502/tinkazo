import { $ } from "../dom";
import { sinGrabar } from "../ensayo-modo";
import { olvidarComoSalenLeido } from "./como-salen";
import { olvidarJuegosDeLosPremios } from "./juego-por-premio";
import "./juegos-del-sorteo";
import { escucharLaApartada } from "./lista-apartada";
import { guardarLaListaUnDia, laDejoUnSorteo } from "./lista-un-dia";
// Lo que guarda por un día se borra al abrir, aunque no entre nadie: Mis sorteos, que también lo trae, baja recién con una sesión.
import "./nombres-por-ver";
import { BORRADOR, guardarBorrador, listaBloqueada, reponerBorrador, setList } from "./participants";
import { premiosDeLaReserva } from "./premios";
import { ofrecerLaArmada } from "./volver-a-la-armada";

/**
 * Lo que la herramienta deja guardado en este aparato para poder seguir (#744): la lista armada, las que esperan a que termine un sorteo
 * retomado, los nombres y los juegos de uno sin terminar. Y lo que se hace con eso: seguirlo, repetirlo y preguntar antes de salir. Baja
 * apenas la página está abierta (`main.ts`) y no con ella: nada de esto hace falta para verla ni para escribir. Si no llega a bajar, la
 * herramienta anda como siempre y la lista dura lo que la pestaña.
 *
 * Es una sola parte a propósito: cada una que baja aparte y usa la herramienta parte sus archivos, y abrirla pesaría más para todos.
 */
export { anotarElCambio, anotarElSalir, seTocoSalir } from "./cambio-de-cuenta";
export { repetirConLaMismaGente } from "./repetir-con-la-misma-gente";
export { hayListaQueSeBorra, loQuePregunta } from "./salir-con-lista";
export { seguirElSorteo } from "./seguir-el-sorteo";
export { olvidarElSelloEnDuda } from "./sello-en-duda";
export { guardarUnDia, laDejoUnSorteo, olvidarLaDeUnDia } from "./lista-un-dia";
export { alVolver, seDeshaceLaVuelta, soltarLaVuelta } from "./volver-a-la-armada";

/** `cuenta`: quien ya había entrado. */
export function empezarAGuardar(ta: HTMLTextAreaElement, cuenta: string | null): void {
  escucharLaApartada(ta, laDejoUnSorteo, ofrecerLaArmada);
  guardarLaListaUnDia({
    cuadro: ta,
    // También con el premio ya escrito: la cuenta puede tardar en entrar, y lo de ayer no pisa lo de ahora.
    ocupada: () => listaBloqueada() || sinGrabar() || [ta.value, $<HTMLInputElement>("prize").value, ...premiosDeLaReserva()].some((x) => x.trim() !== ""),
    borrador: () => {
      try {
        return sessionStorage.getItem(BORRADOR);
      } catch {
        return null;
      }
    },
    reponer: (borrador) => {
      try {
        sessionStorage.setItem(BORRADOR, borrador);
      } catch {
        return;
      }
      // Los juegos de sus premios y cómo salen volvieron a la pestaña: se leen otra vez.
      olvidarJuegosDeLosPremios();
      olvidarComoSalenLeido();
      reponerBorrador();
    },
    vaciar: () => {
      if (!sinGrabar()) {
        setList("");
        return guardarBorrador();
      }
      // En el ensayo el cuadro es del ensayo: la que espera para volver es la guardada.
      try {
        sessionStorage.removeItem(BORRADOR);
      } catch {
        /* sin almacenamiento, no había nada */
      }
    },
  }, cuenta);
}
