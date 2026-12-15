import { temporadaForzada } from "./games/temporada-vista";
import "./navidad.css";

if (temporadaForzada() === "navidad") document.documentElement.dataset.navidad = "1";
