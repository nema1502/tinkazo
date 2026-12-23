/**
 * El código de la página que no existe: el idioma, el tema y el menú. No lleva lo demás de las páginas de lectura a propósito: no lee la
 * cuenta ni cuenta la visita, porque la dirección que alguien escribió mal puede decir cualquier cosa.
 */
import { iniciarSelector, initialLang, setLang, textosDeLaPagina } from "../idioma";
import { fijarElTema } from "../tema-forzado";
import "../ui/imagen-caida";
import { initMenuMas } from "../ui/menu";
import "./movimiento";

textosDeLaPagina();
fijarElTema(new URLSearchParams(location.search).get("theme"));
initMenuMas();
setLang(initialLang());
iniciarSelector();
