import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Todo lo que cambia o vuelve a cargar la página, anotado (#854). Un salto que ocurre solo y se repite deja a la persona dando vueltas
 * y al sitio atendiendo miles de pedidos. Cada uno dice por qué no puede pasar:
 *
 * - `toque`: ocurre porque la persona tocó algo. No se repite solo.
 * - `freno`: es del freno mismo (`sin-vueltas.ts`).
 * - `suyo`: ocurre solo y ya tiene su propio tope, con la prueba que lo muestra.
 * - `queda`: no carga otra página, solo lee la dirección o se mueve adentro de esta.
 */
type Porque = "toque" | "freno" | "queda" | { readonly suyo: string; readonly dice: string };
const BAJAR = { suyo: "src/juntos/mundo/bajar.test.ts", dice: "la página se carga de nuevo una vez" } as const;

const SALTOS: Readonly<Record<string, readonly (readonly [salto: string, porque: Porque])[]>> = {
  "public/verificado.js": [['location.assign("/")', "toque"]],
  "src/analytics.ts": [["(location,", "queda"]],
  "src/blog/blog.ts": [["location.pathname = par.pathname", "toque"]],
  "src/campana/celular.ts": [["location.reload()", { suyo: "src/campana/celular-despues.test.ts", dice: "expect(recargar).toHaveBeenCalledTimes(1)" }]],
  // Entró con su Google, o sacó a quien había entrado: los dos con un toque.
  "src/campana/conectar-persona.ts": [["location.reload()", "toque"]],
  "src/campana/recarga.ts": [["location.reload()", { suyo: "src/campana/recarga.test.ts", dice: "la primera vez recarga, y la segunda" }]],
  "src/campana/sala-borrada.ts": [["location.reload()", "toque"]],
  "src/confirmado/ventana.ts": [["location.assign(url)", "toque"]],
  // Vuelve a la vista de la herramienta de donde salió: cambia el ancla, una vez, y no carga otra página.
  "src/confirmado/vuelta.ts": [["location.replace(a)", "queda"]],
  "src/contar.ts": [["(location,", "queda"]],
  "src/crear-campana.ts": [["location.assign(direccionDelPanel(location.search))", "toque"]],
  "src/equipos-registro.ts": [["location.assign(direccionDelSorteo(network.name, hayModoOficial))", "toque"]],
  "src/errores/avisar.ts": [["(location,", "queda"]],
  // Comprobar de nuevo, el botón del cartel cuando faltó leer algo de la red.
  "src/evento.ts": [["location.reload()", "toque"]],
  "src/evento-de-ahora.ts": [["location.assign(dir)", "toque"], ["location.reload()", "toque"]],
  "src/juntos/mundo/noche.ts": [['location.assign("/")', "toque"], ["location.reload()", "toque"]],
  "src/marca-de-empresa/en-el-creador.ts": [["location.assign(d)", "toque"]],
  "src/marca-de-empresa/en-la-cuenta.ts": [["location.assign(d)", "toque"]],
  "src/marca-de-empresa/en-la-herramienta.ts": [["location.assign(conIdiomaYTema(DIRECCION_DE_CREAR, location.search))", "toque"]],
  "src/marca-de-empresa/mapa.ts": [["location.assign(d.direccion())", "toque"], ["location.assign(d.direccion())", "toque"]],
  "src/marca-de-empresa/recorrido.ts": [["history.back()", "queda"], ["history.go(-pasos)", "queda"], ["history.go(x.aparte ? -2 : -1)", "queda"], ["location.assign(a)", "toque"]],
  "src/marca-de-empresa/traer.ts": [["history.back()", "queda"]],
  "src/n.ts": [["location.assign(`/${encodeURIComponent(otra)}${location.search}`)", "toque"]],
  "src/participar.ts": [
    ["location.assign(destinoDeRecibir(network.name))", "toque"],
    ["location.assign(direccion)", "toque"],
    ["location.reload()", "toque"],
  ],
  "src/pegar-comprobante.ts": [["location.assign(a)", "toque"]],
  "src/prueba-llave/pagina.ts": [
    ['location.href = "/"', "toque"],
    ["location.href = rutaSinDestino(location.pathname, location.search)", "toque"],
    ["location.reload()", "toque"],
  ],
  "src/respuestas-confianza.ts": [["(location,", "queda"]],
  "src/sin-vueltas.ts": [["location.reload()", "freno"], ["location.reload()", "toque"], ["location.replace(destino)", "freno"]],
  "src/sitio/comprobar.ts": [["location.reload()", "toque"]],
  // No es esta página: es la ventana de la billetera, que se apartó en el toque de sellar.
  "src/stellar/billeteras/ventana.ts": [["location.replace(direccion)", "toque"]],
  "src/stellar/config.ts": [["location.assign(next)", "toque"], ["location.reload()", "toque"]],
  "src/stellar/wallet-pollar.ts": [["location.href = url", "toque"]],
  "src/ui/abrir-afuera.ts": [["location.assign(enlace)", "toque"]],
  "src/ui/abrir-comprobante.ts": [["location.assign(enlace)", "toque"]],
  "src/ui/atras-cierra.ts": [["history.back()", "queda"]],
  "src/ui/aviso-no-cargo.ts": [["location.reload()", "toque"]],
  "src/ui/campana-lista-a-tiempo.ts": [["location.assign(`mailto:${ESCRIBIR_A}?subject=${encodeURIComponent(tx.asunto)}`)", "toque"]],
  "src/ui/campana-pasar-real.ts": [["location.reload()", "toque"]],
  "src/ui/campana-pendiente.ts": [["location.assign(direccion)", "toque"]],
  "src/ui/campana-sala.ts": [["location.assign(direccion)", "toque"]],
  "src/ui/cobro.ts": [["location.reload()", "toque"], ["location.reload()", "toque"]],
  "src/ui/compra-qr.ts": [["location.href = url", "toque"]],
  "src/ui/cuenta-lista-flujo.ts": [["location.reload()", "toque"]],
  "src/ui/cuenta-lista.ts": [["location.reload()", "toque"]],
  // Recargar y seguir: la versión con la que se sorteó ya no está para guardarlo.
  "src/ui/draw.ts": [["location.reload()", "toque"]],
  "src/ui/ensayo.ts": [["location.reload()", "toque"]],
  "src/ui/espectador.ts": [["location.assign(url)", "toque"], ["location.reload()", "toque"]],
  "src/ui/momentos/momentos.ts": [["history.back()", "queda"]],
  "src/ui/participante-arranque.ts": [["location.reload()", "toque"]],
  "src/ui/premio-esperando.ts": [["location.assign(direccionDeRecibir(premio.sala, location.href))", "toque"]],
  "src/ui/premios-sin-mandar.ts": [["location.assign(x)", "toque"]],
  "src/ui/stand.ts": [["location.reload()", "toque"]],
  // Ver la campaña y Ver Tus campañas, los botones de lo que se dice al salir.
  "src/ui/wallet-ui.ts": [["location.assign(va.direccion)", "toque"], ["location.reload()", "toque"], ["location.reload()", "toque"]],
  "src/verify-v3.ts": [["location.reload()", "toque"], ["location.reload()", "toque"]],
  // Terminar un sorteo pendiente: un segundo después del toque.
  "src/verify.ts": [["location.reload()", "toque"]],
  "src/version-nueva.ts": [["location.reload()", "toque"]],
  // Recargar, el botón de su aviso. El vigía nunca recarga por su cuenta.
  "src/vigia-de-carga.js": [["location.reload()", "toque"]],
  "src/vivo.ts": [["location.reload()", BAJAR], ["location.replace(aLaDeSiempre(id, clave, location.search))", BAJAR]],
};

/** Lo que cambia de página: llamar, escribir en la dirección, pasarla entera a otro (que podría hacerlo) o la etiqueta que recarga. */
const FORMAS = [
  /\blocation\s*\??\.\s*(?:replace|assign|reload)\b/g,
  /\blocation(?:\s*\.\s*(?:href|search|pathname|host|hostname|port|protocol))?\s*=(?![=>])/g,
  /\blocation\s*\[/g,
  /[(,=]\s*(?:(?:window|document|globalThis|self|top|parent)\.)?location\s*[,;)]/g,
  /\bnavigation\s*\??\.\s*(?:navigate|reload|back|forward|traverseTo)\b/g,
  /\bhistory\s*\??\.\s*(?:back|forward|go)\b/g,
  /http-equiv\s*=\s*["']?refresh/gi,
  /\.(?:submit|requestSubmit)\s*\(/g,
];

/** El salto como está escrito, con lo que va entre sus paréntesis o hasta el final de la orden. */
function entero(linea: string, desde: number, hallado: string): string {
  const cola = linea.slice(desde + hallado.length);
  if (hallado.endsWith("=")) return hallado + (/^[^;]*/.exec(cola)?.[0] ?? "");
  if (!cola.startsWith("(")) return hallado.replace(/\s+/g, "");
  let nivel = 0;
  for (let i = 0; i < cola.length; i++) {
    if (cola[i] === "(") nivel++;
    else if (cola[i] === ")" && --nivel === 0) return hallado + cola.slice(0, i + 1);
  }
  return hallado + cola;
}

function saltosEn(codigo: string): string[] {
  return codigo
    .split(/\r?\n/)
    // Un comentario puede nombrarlos. Solo el renglón que es entero un comentario: lo que va al lado del código se mira.
    .filter((l) => !/^\s*(?:\/\/|\*|\/\*(?!.*\*\/\s*\S))/.test(l))
    .flatMap((l) => FORMAS.flatMap((f) => [...l.matchAll(f)].map((m) => entero(l, m.index, m[0]))))
    .sort();
}

const archivosDe = (carpeta: string, vale: (f: string) => boolean): string[] =>
  readdirSync(carpeta, { recursive: carpeta !== ".", encoding: "utf8" })
    .map((f) => (carpeta === "." ? f : `${carpeta}/${f.split("\\").join("/")}`))
    .filter(vale);

const DE_PRUEBA = /\.test\.[mc]?[jt]s$|ayuda-de-pruebas/;
const mirados = [
  ...archivosDe("src", (f) => /\.[mc]?[jt]s$/.test(f) && !DE_PRUEBA.test(f)),
  ...archivosDe("public", (f) => /\.(?:[mc]?js|html)$/.test(f)),
  ...archivosDe("blog", (f) => f.endsWith(".html")),
  ...archivosDe(".", (f) => f.endsWith(".html")),
].sort();

const QUE_HACER = `
Un salto que ocurre solo va con irSolo o recargarSolo, de src/sin-vueltas.ts. Uno que ocurre porque la persona tocó algo se anota en
SALTOS, en src/saltos-de-pagina.test.ts, con "toque". Uno que ya no está se saca de ahí.`;

describe("los saltos de página", () => {
  it("cada uno pasa por el freno, o dice por qué no puede dar vueltas", () => {
    expect(mirados.length).toBeGreaterThan(500);
    const hay: Record<string, string[]> = {};
    for (const f of mirados) {
      const suyos = saltosEn(readFileSync(f, "utf8"));
      if (suyos.length) hay[f] = suyos;
    }
    const anotados = Object.fromEntries(Object.entries(SALTOS).map(([f, s]) => [f, s.map(([salto]) => salto).sort()]));
    expect(hay, QUE_HACER).toEqual(anotados);
  });

  it("el que tiene su propio tope tiene la prueba que lo muestra", () => {
    for (const [archivo, saltos] of Object.entries(SALTOS)) {
      for (const [salto, porque] of saltos) {
        if (typeof porque === "string") continue;
        expect(existsSync(porque.suyo), `${archivo}: ${salto}`).toBe(true);
        expect(readFileSync(porque.suyo, "utf8"), `${archivo}: ${salto}`).toContain(porque.dice);
      }
    }
  });

  it("encuentra uno nuevo como sea que se escriba, y no se confunde con lo que solo lee la dirección", () => {
    for (const nuevo of [
      'location.replace("/x")', 'window.location.assign("/x")', "setTimeout(() => location.reload(), 5)", 'location.href = "/x"', 'window.location = "/x"',
      'location.search = "?a=1"', 'location["reload"]()', "const l = window.location;", "boton.onclick = location.reload", 'navigation.navigate("/x")', "history.go(0)",
      '<meta http-equiv="refresh" content="0;url=/x">', "formulario.submit()", '/* a la portada */ location.assign("/")',
    ]) {
      expect(saltosEn(nuevo), nuevo).toHaveLength(1);
    }
    for (const nada of ["// location.reload() no va acá", " * `location.reload()`", 'if (location.href === "/x") seguir();', "new URL(location.href)", "location.hash.slice(1)", "history.replaceState(null, '', x)"]) {
      expect(saltosEn(nada), nada).toEqual([]);
    }
  });
});
