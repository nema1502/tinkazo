import "./logo-ventana.css";
import { MAXIMO_DEL_LOGO_DE_MARCA, guardarMarca, marcaActiva, oscuroGuardadoDe } from "../marca-de-empresa/marca";
import { seguirSinMarca } from "../marca-de-empresa/en-la-herramienta";
import { sorteoSinTerminar } from "./logo-a-tiempo";
import { conectar } from "./logo-editor";
import { ofrecerDeshacer } from "./logo-ficha";

/**
 * La ventana Tu logo en la herramienta: el mismo editor que usan Tu marca y Crear campaña (`logo-editor.ts`), con lo que solo pasa acá.
 * No se abre encima de un sorteo en marcha, Quitar ofrece Deshacer en su cuadro, y con una marca puesta lo que se edita es su logo. Sin mi
 * marca ofrece Deshacer en la línea de la marca, porque sin ella el cuadro no está.
 */
conectar({
  enMarcha: () => sorteoSinTerminar(),
  alQuitar: (huella) => ofrecerDeshacer(huella),
  marca: {
    puesta: () => marcaActiva() !== null,
    tope: MAXIMO_DEL_LOGO_DE_MARCA,
    oscuro: () => marcaActiva()?.oscuro ?? null,
    oscuroDe: oscuroGuardadoDe,
    guardar: (oscuro) => void guardarMarca({ oscuro }),
    sinLogo: () => void guardarMarca({ logo: null, oscuro: null }),
    sinMarca: () => seguirSinMarca(),
  },
});

export { abrir, soltando, traer } from "./logo-editor";
