/**
 * Lo que la pantalla del show usa solo con dos premios o más (#854): la foto de la noche con todos, el podio y la carta de lo que sigue.
 * Baja aparte y antes del sorteo. Sus hojas no: viajan con el show, porque el orden en que llegan cambia cómo se ve. Quién lo pide, y qué
 * pasa si no llega, está en `varios.ts`.
 */
export { acomodarLaTabla, ADELANTE, filasDeLaFoto, pisoDeLaLista, subirAlEscenario, tablaDeGanadores, vestirLaNoche } from "./ganaron";
export { altoConLista, altoDeLaLista, entranAlPie, letraAlPie, libreParaElPodio, llevarAlPie, loQueRodeaLaLista } from "./podio";
export { olvidarElSegundoToque, ponerLoQueSigue } from "./que-sigue";
