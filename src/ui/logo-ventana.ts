import "./logo-ventana.css";
import { MAXIMO_DEL_LOGO_DE_MARCA, guardarMarca, marcaActiva } from "../marca-de-empresa/marca";
import { sortearSinMiMarca } from "../marca-de-empresa/activa";
import { sorteoSinTerminar } from "./logo-a-tiempo";
import { conectar } from "./logo-editor";
import { ofrecerDeshacer } from "./logo-ficha";

/**
 * La ventana Tu logo en la herramienta: el mismo editor que usan Tu marca y Crear campaña (`logo-editor.ts`), con lo que solo pasa acá.
 * No se abre encima de un sorteo en marcha, Quitar ofrece Deshacer en su cuadro, y con una marca puesta lo que se edita es su logo.
 */
conectar({
  enMarcha: () => sorteoSinTerminar(),
  alQuitar: (huella) => ofrecerDeshacer(huella),
  marca: {
    puesta: () => marcaActiva() !== null,
    tope: MAXIMO_DEL_LOGO_DE_MARCA,
    oscuro: () => marcaActiva()?.oscuro ?? null,
    guardar: (oscuro) => void guardarMarca({ oscuro }),
    sinLogo: () => void guardarMarca({ logo: null, oscuro: null }),
    sinMarca: () => sortearSinMiMarca(),
  },
});

export { abrir, soltando, traer } from "./logo-editor";
