import { Moon, Sun } from "lucide-react";
import { useTheme } from "../hooks/useTheme";
import { boton } from "./ui";

export function BotonTema() {
  const { tema, alternar } = useTheme();
  const Icono = tema === "dark" ? Sun : Moon;
  return (
    <button
      type="button"
      className={boton.icono}
      onClick={alternar}
      aria-label={tema === "dark" ? "Cambiar a tema claro" : "Cambiar a tema oscuro"}
      title={tema === "dark" ? "Tema claro" : "Tema oscuro"}
    >
      <Icono className="h-4 w-4" />
    </button>
  );
}
