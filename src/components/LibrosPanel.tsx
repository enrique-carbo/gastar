import { useEffect, useState, type FormEvent } from "react";
import {
  Archive,
  ArchiveRestore,
  BookOpen,
  ChevronDown,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import {
  actualizarLibro,
  archivarLibro,
  crearLibro,
  eliminarLibro,
} from "../services/db";
import type { Libro, Moneda } from "../types/dominio";
import { ConfirmarDialog } from "./ConfirmarDialog";
import {
  boton,
  etiqueta,
  etiquetaCampo,
  etiquetaNeutra,
  input,
  tarjeta,
  tituloSeccion,
} from "./ui";

interface Props {
  libros: Libro[];
  monedas: Moneda[];
  ejecutar: (accion: () => Promise<unknown>) => Promise<boolean>;
}

export function LibrosPanel({ libros, monedas, ejecutar }: Props) {
  const [formularioAbierto, setFormularioAbierto] = useState(false);
  const [editando, setEditando] = useState<string | null>(null);
  const [nombre, setNombre] = useState("");
  const [descripcion, setDescripcion] = useState("");
  const [moneda, setMoneda] = useState(monedas[0]?.codigo ?? "");
  const [guardando, setGuardando] = useState(false);
  const [confirmar, setConfirmar] = useState<{
    titulo: string;
    descripcion: string;
    accion: () => void;
  } | null>(null);

  // Las monedas llegan del backend después del primer render: si el formulario
  // está vacío, toma la primera del catálogo en vez de asumir ARS.
  useEffect(() => {
    if (!moneda && monedas.length > 0) setMoneda(monedas[0].codigo);
  }, [moneda, monedas]);

  function limpiar() {
    setFormularioAbierto(false);
    setEditando(null);
    setNombre("");
    setDescripcion("");
    setMoneda(monedas[0]?.codigo ?? "");
  }

  function empezarEditar(libro: Libro) {
    setFormularioAbierto(true);
    setEditando(libro.id);
    setNombre(libro.nombre);
    setDescripcion(libro.descripcion ?? "");
    setMoneda(libro.moneda);
  }

  async function guardar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (guardando) return;
    setGuardando(true);
    try {
      const datos = { nombre, descripcion, moneda };
      const ok = editando
        ? await ejecutar(() => actualizarLibro(editando, datos))
        : await ejecutar(() => crearLibro(datos));
      if (ok) limpiar();
    } finally {
      setGuardando(false);
    }
  }

  return (
    <section className="space-y-6">
      <div className={tarjeta}>
        <button
          type="button"
          onClick={() => setFormularioAbierto((abierto) => !abierto)}
          aria-expanded={formularioAbierto}
          className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left"
        >
          <span className="flex items-center gap-2">
            <Plus className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            <span className="text-lg font-semibold">
              {editando ? "Editar libro" : "Nuevo libro"}
            </span>
          </span>
          <ChevronDown
            className={`h-4 w-4 text-zinc-400 transition-transform ${
              formularioAbierto ? "" : "-rotate-90"
            }`}
          />
        </button>
        {formularioAbierto && (
          <form
            onSubmit={guardar}
            className="space-y-4 border-t border-zinc-100 px-4 py-4 dark:border-zinc-800"
          >
            <p className="text-sm text-zinc-500 dark:text-zinc-400">
              Cada libro tiene su propia moneda y árbol de cuentas.
            </p>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className={etiquetaCampo}>
            Nombre
            <input
              className={input}
              value={nombre}
              onChange={(e) => setNombre(e.currentTarget.value)}
              placeholder="Casa, Negocio, Viaje 2026…"
              required
            />
          </label>
          <label className={etiquetaCampo}>
            Moneda
            <select
              className={input}
              value={moneda}
              onChange={(e) => setMoneda(e.currentTarget.value)}
            >
              {monedas.map((m) => (
                <option key={m.codigo} value={m.codigo}>
                  {m.codigo}
                </option>
              ))}
            </select>
          </label>
          <label className={`${etiquetaCampo} sm:col-span-2`}>
            Descripción
            <input
              className={input}
              value={descripcion}
              onChange={(e) => setDescripcion(e.currentTarget.value)}
              placeholder="Opcional"
            />
          </label>
        </div>

        <div className="flex flex-wrap gap-2">
          <button type="submit" className={boton.primario} disabled={guardando}>
            <Plus className="h-4 w-4" />
            {editando ? "Guardar" : "Crear libro"}
          </button>
          {editando && (
            <button type="button" className={boton.secundario} onClick={limpiar}>
              Cancelar
            </button>
          )}
        </div>
          </form>
        )}
      </div>

      <div className="flex items-center justify-between">
        <h2 className={tituloSeccion}>
          Libros ({libros.filter((l) => !l.archived).length})
        </h2>
      </div>

      <ul className="space-y-2">
        {libros.map((libro) => (
          <li
            key={libro.id}
            className={`${tarjeta} ${libro.archived ? "opacity-60" : ""}`}
          >
            <div className="flex flex-wrap items-center gap-2">
              <BookOpen className="h-4 w-4 text-zinc-400" />
              <strong className="text-sm">{libro.nombre}</strong>
              <span className={`${etiqueta} ${etiquetaNeutra}`}>
                {libro.moneda}
              </span>
              {libro.archived && (
                <span className={`${etiqueta} ${etiquetaNeutra}`}>
                  Archivado
                </span>
              )}
            </div>
            {libro.descripcion && (
              <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
                {libro.descripcion}
              </p>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                className={boton.secundario}
                onClick={() => empezarEditar(libro)}
              >
                <Pencil className="h-4 w-4" />
                Editar
              </button>
              <button
                type="button"
                className={boton.secundario}
                onClick={() =>
                  void ejecutar(() => archivarLibro(libro.id, !libro.archived))
                }
              >
                {libro.archived ? (
                  <ArchiveRestore className="h-4 w-4" />
                ) : (
                  <Archive className="h-4 w-4" />
                )}
                {libro.archived ? "Restaurar" : "Archivar"}
              </button>
              <button
                type="button"
                className={boton.peligro}
                onClick={() =>
                  setConfirmar({
                    titulo: `¿Eliminar "${libro.nombre}"?`,
                    descripcion:
                      "Se borran el libro y todos sus asientos. No se puede deshacer.",
                    accion: () => void ejecutar(() => eliminarLibro(libro.id)),
                  })
                }
              >
                <Trash2 className="h-4 w-4" />
                Eliminar
              </button>
            </div>
          </li>
        ))}
        {libros.length === 0 && (
          <li className={`${tarjeta} text-sm text-zinc-500 dark:text-zinc-400`}>
            Todavía no hay libros. Creá el primero para generar sus cuentas
            raíz.
          </li>
        )}
      </ul>

      {confirmar && (
        <ConfirmarDialog
          titulo={confirmar.titulo}
          descripcion={confirmar.descripcion}
          onConfirmar={() => {
            const accion = confirmar.accion;
            setConfirmar(null);
            accion();
          }}
          onCancelar={() => setConfirmar(null)}
        />
      )}
    </section>
  );
}
