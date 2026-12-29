import "./juntos/mundo/vivo.css";
import { initialLang, setLang, textosDeLaPagina } from "./idioma";
import { fijarElTema } from "./tema-forzado";
import { bajarLoDemas } from "./juntos/mundo/bajar";
import { aLaDeSiempre } from "./juntos/mundo/camino";
import { abrirVestibulo, avisarIncompleto, leerEnlace } from "./juntos/mundo/vestibulo";
import { recargarPagina, reemplazarPagina } from "./se-va";

/**
 * El celular de quien sigue el sorteo, con la cara del mundo (#773, #775): `tinkazo.app/v/<id>#<clave>`. El enlace lo da la sala con la
 * pantalla del mundo (`juntos/sala.ts`), y los de antes (`/c/`) abren como siempre.
 *
 * Es una página aparte para que lo primero se vea enseguida con mala señal: acá solo están la foto del lugar, el campo y el
 * personaje que aparece al escribir. El sorteo, el 3D y lo demás bajan mientras tanto (`juntos/mundo/noche.ts`), sin cambiar de
 * página: lo que la persona ya escribió sigue en su lugar.
 *
 * La clave va en el fragmento, que el navegador no le manda a ningún servidor.
 */
textosDeLaPagina();
fijarElTema(new URLSearchParams(location.search).get("theme"));
setLang(initialLang());

const id = /^\/v\/([^/]+)\/?$/.exec(location.pathname)?.[1] ?? "";
const clave = location.hash.slice(1);

if (!leerEnlace(id, clave)) {
  avisarIncompleto();
} else {
  // Primero se pinta el campo.
  const vestibulo = abrirVestibulo();
  requestAnimationFrame(() =>
    setTimeout(() =>
      void bajarLoDemas({
        traer: () => import("./juntos/mundo/noche"),
        empezar: (m) => m.empezar(vestibulo, id, clave),
        sinRed: vestibulo.sinRed,
        recargar: recargarPagina,
        aLaDeSiempre: () => reemplazarPagina(aLaDeSiempre(id, clave, location.search)),
      }), 0),
  );
}
