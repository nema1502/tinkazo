/**
 * Lo común de las dos páginas de quien participa, con la cara nueva: el idioma, el tema y su hoja, sin nada de la herramienta. En
 * lugar de `src/pagina.ts`, que además trae la cuenta, el menú y los precios, que acá nunca se ven.
 *
 * La gente y los premios (`cara.ts` y `lista.ts`) bajan después, cuando la persona ya puede tocar. Si no bajan, la página está
 * entera sin ellos.
 */
import "./base.css";
import { cargaOpcional } from "../../carga-opcional";
import { countVisits, ENABLED } from "../../visitas";
import { iniciarSelector, initialLang, setLang, textosDeLaPagina } from "../../idioma";
import { fijarElTema } from "../../tema-forzado";
import { cuandoSePuedaTocar, enCalma, frenarConLaPestanaEscondida, marcarAQuienGano } from "./cuando";

textosDeLaPagina();
fijarElTema(new URLSearchParams(location.search).get("theme"));
setLang(initialLang());
iniciarSelector();
frenarConLaPestanaEscondida();
void cargaOpcional(import("../../analytics").then((m) => ENABLED ? countVisits(m) : m.countVisits()));
if (document.querySelector("a[data-feedback]")) void cargaOpcional(import("../../feedback").then((m) => m.iniciarFeedback()));

const celular = document.querySelector<HTMLElement>(".cmp"), lista = document.getElementById("l-lista"), resultado = document.getElementById("cmp-estado");
if (resultado) marcarAQuienGano(resultado);
if (celular) cuandoSePuedaTocar(celular, () => void cargaOpcional(import("./cara").then((m) => m.montarLaCara(celular))));
if (lista) enCalma(() => void cargaOpcional(import("./lista").then((m) => m.vestirLaLista(lista))));
