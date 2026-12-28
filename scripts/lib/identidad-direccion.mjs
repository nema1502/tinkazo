/** Escena fija para leer las fichas. Sin motor pedido se mide lo que ve la sala. */
export function direccionDeIdentidad({ base, juego, gente, motor, premios = 1, extremos, compartir }) {
  const url = new URL(`${base}/`);
  url.searchParams.set("pose", juego === "race" ? "1" : juego);
  if (motor) url.searchParams.set("motor", motor);
  url.searchParams.set("pace", "normal");
  url.searchParams.set("auditar", "identidad");
  url.searchParams.set("n", gente);
  if (premios > 1) url.searchParams.set("nw", premios);
  if (extremos) url.searchParams.set("extremos", "1");
  if (compartir) url.searchParams.set("compartir", "1");
  return url.href;
}
