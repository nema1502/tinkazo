import { readFileSync } from "node:fs";

/**
 * Con qué se dibujó cada show que abre un auditor, y si es lo que ve la gente.
 *
 * El estadio lo dice en la página (`#stadium`, `data-motor` y `data-juego`): `3d`, `2d`, o `mundo`, que es el show sin WebGL. Un
 * auditor que no pide un motor con `?motor=` quiere medir lo que ve la gente, que en los juegos de `JUEGOS_CON_3D`
 * (`src/games/tres/ofrecidos.ts`) es el 3D. Si se dibujó otra cosa, la medida no vale: antes el Chrome sin placa de video
 * caía a las dos dimensiones sin decirlo y el auditor aprobaba un juego que nadie mira. Ahora lo dice y sale con error
 * (`launch`, en `browser.mjs`).
 */
export function juegosCon3D(raiz = new URL("../..", import.meta.url)) {
  const texto = readFileSync(new URL("src/games/tres/ofrecidos.ts", raiz), "utf8");
  const lista = /JUEGOS_CON_3D: readonly Game\[\] = \[([^\]]*)\]/.exec(texto)?.[1] ?? "";
  return [...lista.matchAll(/"([a-z]+)"/g)].map((m) => m[1]);
}

/** Lo que está mal en un show visto, o vacío. `sinWebgl`: el auditor le sacó WebGL al navegador a propósito. */
export function problemaDelMotor({ motor, juego }, { con3D, sinWebgl = false }) {
  if (motor === "3d" || (motor === "mundo" && sinWebgl)) return "";
  if (motor === "2d" && !con3D.includes(juego)) return "";
  const vio = motor === "mundo" ? "el mundo sin WebGL" : "las dos dimensiones";
  return `${juego || "el juego"}: se dibujó ${vio} y no el 3D que ve la gente. Lo medido no vale.`;
}

/** Se corre en la página antes que el sitio: avisa por `__motorDibujo` la primera vez de cada motor. Con `?motor=`, nada. */
export const MIRA_EL_MOTOR = `(() => {
  if (new URLSearchParams(location.search).get("motor")) return;
  const vistos = new Set();
  const mirar = () => {
    const s = document.getElementById("stadium");
    const motor = s && s.dataset.motor;
    if (!motor) return;
    const visto = JSON.stringify({ motor, juego: s.dataset.juego || "" });
    if (vistos.has(visto) || typeof window.__motorDibujo !== "function") return;
    vistos.add(visto);
    window.__motorDibujo(visto);
  };
  new MutationObserver(mirar).observe(document, { subtree: true, attributes: true, attributeFilter: ["data-motor"] });
})()`;
