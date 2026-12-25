import { iniciarSoltar } from "../logo-soltar";
import { iniciarLogo } from "../ui/logo-ficha";

/** Lo que la herramienta suma cuando hay un logo para poner: el cuadro Tu logo, y soltar o pegar una imagen. Lo trae `traer.ts`, una vez. */
export function ponerElCuadro(): void {
  iniciarLogo();
  iniciarSoltar();
}
