import { it } from "vitest";
import { formasDeNombres } from "./games/formas-de-nombre";
it("x", () => { for (const n of ["Karen Rojas (2)","Ana Perez (2)","Karen Rojas"]) console.log(JSON.stringify(formasDeNombres([n])[0])); });
