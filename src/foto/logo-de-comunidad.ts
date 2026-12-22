import { AIRE, apoyo, mirarLogo, proporcionLibre } from "../logo-apoyo";
import { LUGARES } from "../logo-lugares";

/**
 * El logo de una comunidad como va en la foto. En las dos fotos se apoya directo sobre el fondo oscuro (`superficie` de `foto` y
 * `historia` en `logo-lugares.ts`). Un logo que trae su placa va tal cual. Uno sin fondo que ahí se perdería (letras negras sobre
 * transparente) lleva debajo la placa que mejor lo despega, con el mismo aire en los cuatro lados: la misma regla que las demás
 * pantallas (`apoyo`). Devuelve el mismo lienzo si no le hace falta nada, y nunca cambia el que recibe.
 */
export function conSuApoyo(logo: HTMLCanvasElement): HTMLCanvasElement {
  try {
    const { forma, tinta } = mirarLogo(logo);
    // Sin tinta no hay nada que despegar: es el lugar vacío de la muestra.
    if (forma !== "suelto" || !tinta.contorno.length) return logo;
    const color = apoyo(tinta, LUGARES.foto.superficie);
    if (typeof color !== "string") return logo;
    const r = logo.width / logo.height, prop = proporcionLibre(r), aire = AIRE * Math.min(prop, 1);
    // La placa crece alrededor del logo, que queda con sus puntos de siempre.
    const h = Math.round(logo.height / Math.min((prop - 2 * aire) / r, 1 - 2 * aire)), w = Math.round(h * prop);
    const placa = document.createElement("canvas");
    placa.width = w;
    placa.height = h;
    const c = placa.getContext("2d");
    if (!c) return logo;
    c.fillStyle = color;
    c.fillRect(0, 0, w, h);
    c.drawImage(logo, Math.round((w - logo.width) / 2), Math.round((h - logo.height) / 2));
    return placa;
  } catch {
    // Un navegador que no deja leer los puntos: el logo va como llegó, y la foto sale igual.
    return logo;
  }
}
