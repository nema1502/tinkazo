/**
 * La bandera de los nombres (#535) y de cuántos ya entraron (#751): `VITE_NOMBRES`. **Apagada por defecto**: solo con `1` al armar el
 * sitio. Apagada, no hay ningún botón ni número nuevo, los celulares no mandan nada de más, y `tinkazo.app/<nombre>` contesta como
 * siempre que esa página no existe. Pide el servicio de enlaces con los nombres ya desplegado: con el de antes, el botón de poner un
 * nombre dice que no se pudo revisar.
 */
export const nombresActivo = (valor: unknown = import.meta.env.VITE_NOMBRES): boolean => valor === "1" || valor === 1;
