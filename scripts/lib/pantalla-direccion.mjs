/**
 * La dirección que abre el auditor de pantalla (`audit-pantalla.mjs`) para un juego: la escena fija con su semilla. Sin
 * `motor`, la dirección no lo lleva y se ve lo que ve la sala (los juegos de la lista en 3D, docs/motores.md). Con
 * `motor` (`2d`, `pixi`, `3d`) lo pide a propósito. `tema` es `?theme=`; sin él, el del navegador.
 */
export function direccionDePantalla({ base, juego, semilla, motor = "", tema = "" }) {
  const url = new URL(`${base.replace(/\/$/, "")}/`);
  url.searchParams.set("pose", juego);
  url.searchParams.set("semilla", semilla);
  if (motor) url.searchParams.set("motor", motor);
  if (tema) url.searchParams.set("theme", tema);
  return url.href;
}
