/**
 * Las fotos de los juegos (`public/juegos/**`) con la huella de la carpeta en la dirección, solo al construir.
 *
 * Tienen dirección fija y `vercel.json` les da un día de caché, así que quien ya abrió el sitio vería las de antes adentro de
 * una página nueva. Al construir, `/juegos/<foto>` pasa a `/juegos/v-<huella>/<foto>` en el código, en las hojas y en el HTML
 * de cada página, y el armado deja las fotos también en esa carpeta: cuando cambia una foto cambia la dirección.
 *
 * El cambio va en el código de origen de cada módulo y en el HTML, nunca en lo ya empaquetado: así el nombre de cada archivo de
 * `/assets/`, que se guarda un año, cambia cuando cambia lo que pide. Las fotos sueltas de siempre siguen en su lugar, para las
 * páginas que ya estaban abiertas y para las direcciones completas que se comparten.
 */
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";

/** Las carpetas de adentro de `public/juegos`. Una nueva se suma acá: la prueba mira el disco. */
export const SUBCARPETAS = ["carta", "mundo", "portada", "principio", "selector"];

/**
 * El comienzo de una foto pedida desde el sitio: `/juegos/` seguido de una de sus carpetas, de una foto suelta o de la parte
 * variable de una plantilla. Con algo pegado delante no es un pedido del sitio: `docs/juegos/`, `public/juegos/` o una
 * dirección completa como `https://tinkazo.app/juegos/...`. La página `/juegos` y `/juegos.html` tampoco entran.
 */
const PEDIDA = new RegExp(String.raw`(?<![\w./:-])/juegos/(?=(?:${SUBCARPETAS.join("|")})/|\$\{|[\w-]+\.webp)`, "g");

/** El texto con la huella en cada foto que pide. Aplicarlo dos veces no cambia nada. */
export const conHuella = (texto, huella) => texto.replace(PEDIDA, `/juegos/v-${huella}/`);

/** Lo que todavía pide una foto sin huella, con lo que sigue para poder encontrarlo. */
export const sinHuella = (texto) => [...texto.matchAll(PEDIDA)].map((m) => texto.slice(m.index, m.index + 60));

/** Cada foto de la carpeta, con su camino desde ahí y barras comunes, en orden. */
export function fotosDe(carpeta) {
  return readdirSync(carpeta, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => relative(carpeta, join(e.parentPath, e.name)).replace(/\\/g, "/"))
    .sort();
}

/** La huella de la carpeta: cambia si cambia el contenido o el nombre de cualquier foto. */
export function huellaDe(carpeta) {
  const suma = createHash("sha256");
  for (const foto of fotosDe(carpeta)) suma.update(`${foto}\0`).update(createHash("sha256").update(readFileSync(join(carpeta, foto))).digest());
  return suma.digest("hex").slice(0, 8);
}

/** La huella en el código y en las hojas de `src/`. Va sola en los trabajadores, que se arman con sus propios complementos. */
export function fotosEnElCodigo(raiz) {
  const carpeta = resolve(raiz, "public/juegos");
  let huella = "";
  return {
    name: "tinkazo:fotos-con-huella-en-el-codigo",
    apply: "build",
    // Antes de que Vite lea las hojas: todavía se ve la dirección tal como está escrita.
    enforce: "pre",
    buildStart() {
      huella = huellaDe(carpeta);
    },
    transform: {
      filter: { id: /\/src\/.*\.(?:ts|css)(?:\?.*)?$/, code: /\/juegos\// },
      handler(codigo) {
        const nuevo = conHuella(codigo, huella);
        // Sin mapa propio: la línea es la misma y solo se corren unas columnas.
        return nuevo === codigo ? null : { code: nuevo, map: null };
      },
    },
  };
}

const texto = (fuente) => (typeof fuente === "string" ? fuente : new TextDecoder().decode(fuente));

/** Todo lo del sitio: el código, el HTML, la copia de las fotos y el control de que no quedó ninguna sin huella. */
export function fotosConHuella(raiz) {
  const carpeta = resolve(raiz, "public/juegos");
  let huella = "";
  return [
    fotosEnElCodigo(raiz),
    {
      name: "tinkazo:fotos-con-huella",
      apply: "build",
      buildStart() {
        huella = huellaDe(carpeta);
      },
      // Después de que Vite escribe las páginas: las direcciones de `srcset` las guarda aparte y las repone al final, así que
      // antes no se ven. El nombre de una página no depende de su contenido, y acá se puede cambiar.
      enforce: "post",
      generateBundle(_salida, bundle) {
        for (const a of Object.values(bundle)) if (a.type === "asset" && a.fileName.endsWith(".html")) a.source = conHuella(texto(a.source), huella);
        for (const foto of fotosDe(carpeta)) this.emitFile({ type: "asset", fileName: `juegos/v-${huella}/${foto}`, source: readFileSync(join(carpeta, foto)) });
      },
      writeBundle(_salida, bundle) {
        const sueltas = Object.values(bundle)
          .filter((a) => /\.(?:html|css|js)$/.test(a.fileName))
          .flatMap((a) => sinHuella(a.type === "chunk" ? a.code : texto(a.source)).map((s) => `${a.fileName}: ${s}`));
        if (sueltas.length) this.error(`Quedaron fotos de los juegos pedidas sin su huella:\n- ${sueltas.slice(0, 10).join("\n- ")}`);
      },
    },
  ];
}
