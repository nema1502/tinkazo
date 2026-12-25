/** Lo único que baja con la página de precios: lo demás viene después, cuando los precios en dólares ya se leen. */
import { cargaOpcional } from "../carga-opcional";

void cargaOpcional(import("./linea")).then((m) => m?.empezarEnLaPagina());
