/**
 * Por dónde se entra al sitio y qué cuenta como abrir bien cuando un archivo no baja, para `scripts/check-carga.mjs` (issue 999). Decide con
 * lo que se contó en cada pestaña, sin navegador.
 *
 * `abierta` y `toca` corren en la página: tienen que bastarse solas.
 */

/** Un sorteo de mentira, con el contrato oficial de cada red: la vista espera su ronda, que no llega nunca. */
const EN_VIVO = Buffer.from(
  JSON.stringify({ v: 1, r: 60_000_000, g: "wheel", p: "normal", w: 1, z: "Una taza", n: ["Ana", "Beto", "Nora"], net: "mainnet", k: "CANQLUVTYYZWHT2L75VDW27CWU2LKWB6EBK2AHSMHGIDRC5XSF2EVL3K", i: "7", h: 1 }),
).toString("base64url");

/** El botón grande de Entrar, apenas la portada lo muestra. */
const tocarEntrar = () => {
  const boton = [...document.querySelectorAll("[data-cta-entrar]")].find((b) => b.getClientRects().length && b.checkVisibility({ opacityProperty: true }));
  if (!boton || document.body.dataset.vista !== "portada") return false;
  boton.click();
  return true;
};
const laVentanaDeEntrar = () => !!document.querySelector(".ent-velo") && document.body.dataset.vista === "portada" && !document.querySelector("[data-tocado]");
const laHerramienta = () => {
  const b = document.body;
  return b.dataset.vista === "app" && b.dataset.estilos === "1" && (b.dataset.mundo !== "1" || !!b.dataset.mundoListo) && !document.documentElement.dataset.carga;
};

export const ENTRADAS = [
  {
    nombre: "portada",
    ruta: "/",
    celular: true,
    // Quieta: se la mira sin tocar nada, y recién después se comprueba que el botón sigue andando.
    toca: () => {
      window.__desde ??= performance.now();
      const boton = [...document.querySelectorAll("[data-cta-entrar]")].find((b) => b.getClientRects().length);
      if (!boton || document.body.dataset.vista !== "portada" || document.readyState !== "complete" || performance.now() - window.__desde < 4_000) return false;
      boton.click();
      return true;
    },
    abierta: laVentanaDeEntrar,
    // El de la página misma, que la portada necesita para vivir, y el de la herramienta.
    modulos: [/^index-/, /^main-/],
  },
  { nombre: "toque", ruta: "/?theme=dark", celular: true, toca: tocarEntrar, abierta: laVentanaDeEntrar, modulos: [/^main-/] },
  { nombre: "sortear", ruta: "/#sortear", abierta: laHerramienta, modulos: [/^main-/] },
  { nombre: "demo", ruta: "/?demo=wheel", abierta: laHerramienta, modulos: [/^main-/] },
  { nombre: "en-vivo", ruta: `/#espectador=${EN_VIVO}`, celular: true, abierta: () => !!document.querySelector(".espera.espectador:not(.espectador-roto) .espera-nombres"), modulos: [/^main-/, /^espectador-[\w-]{8}\.js$/] },
  // La vista de siempre de la noche en vivo, que es la salida de su página si no baja (`src/juntos/mundo/camino.ts`). La sala no contesta nunca.
  { nombre: "juntos", ruta: "/?celular=1#juntos=AbCd1234.AbCdEfGhIjKlMnOpQrStUv", celular: true, abierta: () => !!document.querySelector(".espera.juntos .jv-cuerpo"), modulos: [/^main-/, /^celular-[\w-]{8}\.js$/] },
];

/** Los archivos de código que se cortan siempre en esa entrada. */
export const modulosDe = (archivos, entrada) => entrada.modulos.map((m) => archivos.find((a) => a.endsWith(".js") && m.test(a))).filter(Boolean);
/** El de la página misma, en un navegador que recuerda el que no llegó, termina en el aviso: sin él no corre nada que la vuelva a cargar. */
export const seCuraRecargando = (archivo) => !/^index-/.test(archivo);

/**
 * Si todavía hay que mirar la pestaña. Alcanza con que abra o con que salga un aviso, menos cuando el archivo se corta siempre: ahí la página puede
 * estar armada debajo de su hoja que falta, y el aviso sale recién cuando el vigía terminó de insistir.
 */
export const sigueMirando = ({ como, avisos, abrio, haceQueAbrio }, tope) => !avisos.length && (!abrio || (como === "siempre" && haceQueAbrio < tope));

/** Lo que está mal, en frases. Vacío si la persona no se enteró de nada o, con el archivo cortado siempre, si se le dijo una vez. */
export function problemasDeLaCarga({ archivo = "", como, cargas, cortes, avisos, abrio, direccion, pedidos, guardado = "", sinHoja = [] }, { ruta }) {
  const mal = [];
  if (archivo && !cortes) mal.push("no se llegó a cortar");
  if (cargas > (como === "nada" ? 1 : 2)) mal.push(`se cargó ${cargas} veces`);
  if (como === "siempre") {
    if (avisos.length !== 1 || avisos[0] !== "aviso-carga") mal.push(`salieron ${avisos.length} avisos${avisos.length ? ` (${avisos.join(", ")})` : ""}, y tenía que salir uno`);
  } else {
    if (avisos.length) mal.push(`salió un aviso (${avisos.join(", ")})`);
    if (!abrio) mal.push("no abrió");
    else if (sinHoja.length) mal.push(`abrió sin sus estilos (${sinHoja.join(", ")})`);
  }
  if (abrio && direccion !== ruta) mal.push("la dirección cambió");
  const clave = /#(?:espectador|juntos)=(.+)$/.exec(ruta)?.[1];
  if (clave && [...pedidos, guardado].some((d) => d.includes(clave))) mal.push("la clave del enlace quedó en otro lado");
  return mal;
}
