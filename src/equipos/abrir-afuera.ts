/**
 * Abrir en el navegador en el registro de equipos. Desde el navegador de una app (Instagram, Facebook, WhatsApp y parecidos) Google
 * no deja entrar, y la cuenta del equipo se pide ahí. Debajo del aviso va el botón del ayudante de todo el sitio
 * (`src/ui/abrir-afuera.ts`), que lleva esta página a Chrome o Safari en un toque. La dirección ya trae al equipo anotado sin
 * cuenta (`fijarEnlace`), así que el equipo va con ella. Si el otro navegador no se abre, el mismo botón pasa a Copiar el enlace.
 */
import { montarAbrirAfuera, type ControlDeAbrir, type EntornoDeAbrir } from "../ui/abrir-afuera";

export function montarAbrirEnEquipos(aviso: HTMLElement, entorno?: EntornoDeAbrir): ControlDeAbrir {
  const boton = document.createElement("button");
  boton.id = "eqp-abrir-afuera";
  boton.className = "primary";
  const estado = document.createElement("small");
  estado.id = "eqp-abrir-estado";
  estado.setAttribute("role", "status");
  aviso.after(boton, estado);
  return montarAbrirAfuera({ boton, estado, ...(entorno ? { entorno } : {}) });
}
