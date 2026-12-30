/** La portada nueva suma solo lo que se ve. El selector de juegos espera a la herramienta. */
import "./llama-al-acercarse";
import "./movimiento";
import { seAgranda } from "../ui/qr-tocar";
import { alAbrir } from "../portada-carga";
import { iniciarJuegoPedido } from "./juego-pedido";

alAbrir.juego = iniciarJuegoPedido;

seAgranda(document.querySelector<SVGElement>(".s-qr"), "ejemplo", "https://tinkazo.app/?demo=race");
