/**
 * El código de la portada con la cara nueva. Va antes que el de la herramienta: suma sus textos al diccionario, así el cambio de idioma
 * los encuentra, y no toca nada más de ella. Si la dirección pide un juego, lo elige cuando la herramienta ya está armada.
 */
import { T } from "../i18n";
import { iniciarJuegoPedido } from "./juego-pedido";
import { TEXTOS_DE_LA_PORTADA } from "./textos";
import "./llama-al-acercarse";
import "./movimiento";
import { seAgranda } from "../ui/qr-tocar";

for (const idioma of ["es", "en"] as const) Object.assign(T[idioma], TEXTOS_DE_LA_PORTADA[idioma]);

iniciarJuegoPedido();
seAgranda(document.querySelector<SVGElement>(".s-qr"), "ejemplo", "https://tinkazo.app/?demo=race");
