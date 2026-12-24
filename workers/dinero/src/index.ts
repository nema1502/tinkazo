import { PAGINA, POLITICA } from "../armado/pagina.js";
import { servir } from "./servir";

export default {
  fetch(pedido: Request): Response {
    return servir(pedido, { html: PAGINA, politica: POLITICA });
  },
};
