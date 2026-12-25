/**
 * El botón Pedir un cupón de Precios. El armado lo escribe solo mientras la venta no esté abierta a todos (`paginas/precios.ts`). En una
 * pestaña con la compra a prueba (`?piloto=compra`), para más se paga: ahí el botón se saca, con la misma pregunta que hace `../pagina.ts`.
 */
import { banderasDeAlta } from "../stellar/alta-config";

if (banderasDeAlta(undefined, "mainnet").pago) document.querySelector("[data-cupon]")?.remove();
