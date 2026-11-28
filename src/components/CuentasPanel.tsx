import { useState, type FormEvent } from "react";
import {
  Archive,
  ArchiveRestore,
  ChevronDown,
  Layers3,
  Lock,
  Pencil,
  Plus,
  Trash2,
  Wallet,
} from "lucide-react";
import {
  actualizarCuenta,
  archivarCuenta,
  crearCuenta,
  eliminarCuenta,
} from "../services/db";
import type { Cuenta, Libro, TipoCuenta } from "../types/dominio";
import { ETIQUETAS_TIPO, TIPOS_CUENTA } from "../types/dominio";
import { etiquetaCuenta, rutaCuenta } from "../utils/cuentas";
import {
  boton,
  colorRaiz,
  colorTipo,
  etiqueta,
  etiquetaCampo,
  etiquetaNeutra,
  input,
  tarjeta,
  tarjetaBase,
  tituloSeccion,
} from "./ui";

interface Props {
  cuentas: Cuenta[];
  libros: Libro[];
  libroId: string;
  onCambiarLibro: (id: string) => void;
  ejecutar: (accion: () => Promise<unknown>) => Promise<boolean>;
}

export function CuentasPanel({
  cuentas,
  libros,
  libroId,
  onCambiarLibro,
  ejecutar,
}: Props) {
  const [formularioAbierto, setFormularioAbierto] = useState(false);
  const [editando, setEditando] = useState<string | null>(null);
  const [tipo, setTipo] = useState<TipoCuenta>("activo");
  const [parentId, setParentId] = useState("");
  const [nombre, setNombre] = useState("");

  const porId = new Map(cuentas.map((c) => [c.id, c]));
  const ruta = (cuenta: Cuenta) => rutaCuenta(cuenta, porId);
  const etiquetaRuta = (cuenta: Cuenta) => etiquetaCuenta(cuenta, porId);

  const visibles = cuentas
    .filter((c) => !libroId || c.libro_id === libroId)
    .slice()
    .sort((a, b) => etiquetaRuta(a).localeCompare(etiquetaRuta(b)));

  const padres = cuentas
    .filter(
      (c) =>
        c.libro_id === libroId &&
        c.tipo === tipo &&
        c.id !== editando &&
        !c.archived,
    )
    .slice()
    .sort((a, b) => etiquetaRuta(a).localeCompare(etiquetaRuta(b)));

  function limpiar() {
    setFormularioAbierto(false);
    setEditando(null);
    setTipo("activo");
    setParentId("");
    setNombre("");
  }

  function empezarEditar(cuenta: Cuenta) {
    setFormularioAbierto(true);
    setEditando(cuenta.id);
    onCambiarLibro(cuenta.libro_id);
    setTipo(cuenta.tipo);
    setParentId(cuenta.parent_id ?? "");
    setNombre(cuenta.nombre);
  }

  async function guardar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (!libroId) return;
    const ok = editando
      ? await ejecutar(() => actualizarCuenta(editando, nombre))
      : await ejecutar(() =>
          crearCuenta({
            libroId,
            tipo,
            parentId: parentId || null,
            nombre,
          }),
        );
    if (ok) limpiar();
  }

  return (
    <section className="space-y-6">
      <div className={`${tarjeta} flex flex-wrap items-end gap-3`}>
        <label className={`${etiquetaCampo} min-w-48 flex-1`}>
          Libro seleccionado
          <select
            className={input}
            value={libroId}
            onChange={(e) => {
              onCambiarLibro(e.currentTarget.value);
              setParentId("");
              setEditando(null);
            }}
          >
            <option value="">Todos</option>
            {libros.map((l) => (
              <option key={l.id} value={l.id}>
                {l.nombre} ({l.moneda})
              </option>
            ))}
          </select>
        </label>
      </div>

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
              {editando ? "Editar cuenta" : "Nueva cuenta"}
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
              El árbol mezcla activos, pasivos, patrimonio, ingresos y gastos.
            </p>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className={etiquetaCampo}>
            Tipo
            <select
              className={input}
              value={tipo}
              disabled={editando !== null}
              onChange={(e) => {
                setTipo(e.currentTarget.value as TipoCuenta);
                setParentId("");
              }}
            >
              {TIPOS_CUENTA.map((t) => (
                <option key={t} value={t}>
                  {ETIQUETAS_TIPO[t]}
                </option>
              ))}
            </select>
          </label>
          <label className={etiquetaCampo}>
            Cuenta padre (opcional)
            <select
              className={input}
              value={parentId}
              disabled={editando !== null || !libroId}
              onChange={(e) => setParentId(e.currentTarget.value)}
            >
              <option value="">— Raíz —</option>
              {padres.map((c) => (
                <option key={c.id} value={c.id}>
                  {etiquetaRuta(c)}
                </option>
              ))}
            </select>
          </label>
          <label className={`${etiquetaCampo} sm:col-span-2`}>
            Nombre
            <input
              className={input}
              value={nombre}
              onChange={(e) => setNombre(e.currentTarget.value)}
              placeholder="Efectivo, Caja de Ahorros, Alimentos…"
              required
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button type="submit" className={boton.primario} disabled={!libroId}>
            <Plus className="h-4 w-4" />
            {editando ? "Guardar" : "Crear cuenta"}
          </button>
          {editando && (
            <button type="button" className={boton.secundario} onClick={limpiar}>
              Cancelar
            </button>
          )}
          {!libroId && (
            <span className="text-xs text-zinc-500">
              Elegí un libro para crear cuentas.
            </span>
          )}
        </div>
          </form>
        )}
      </div>

      <div>
        <h2 className={tituloSeccion}>
          Cuentas ({visibles.filter((c) => !c.archived).length})
        </h2>
        <p className="text-sm text-zinc-500 dark:text-zinc-400">
          Las raíces sembradas aparecen resaltadas. No se pueden eliminar ni
          archivar.
        </p>
      </div>

      <ul className="space-y-2">
        {visibles.map((cuenta) => {
          const nivel = ruta(cuenta).length - 1;
          const esRaiz = cuenta.protegida === 1;
          const color = colorRaiz[cuenta.tipo];
          return (
            <li
              key={cuenta.id}
              className={`${
                esRaiz ? `${tarjetaBase} ${color.tarjeta}` : tarjeta
              } ${cuenta.archived ? "opacity-60" : ""}`}
              style={{ marginLeft: `${nivel * 12}px` }}
            >
              <div className="flex flex-wrap items-center gap-2">
                {esRaiz ? (
                  <Layers3 className={`h-4 w-4 ${color.icono}`} />
                ) : (
                  <Wallet className="h-4 w-4 text-zinc-400" />
                )}
                <strong
                  className={
                    esRaiz
                      ? `text-sm font-semibold tracking-wide ${color.texto}`
                      : "text-sm"
                  }
                >
                  {cuenta.nombre}
                </strong>
                <span className={`${etiqueta} ${colorTipo[cuenta.tipo]}`}>
                  {ETIQUETAS_TIPO[cuenta.tipo]}
                </span>
                {esRaiz && (
                  <span
                    className={`${etiqueta} ${colorTipo[cuenta.tipo]}`}
                    title="Cuenta raíz sembrada: no se puede eliminar ni archivar"
                  >
                    <Lock className="mr-1 h-3 w-3" />
                    Raíz
                  </span>
                )}
                {cuenta.archived && (
                  <span className={`${etiqueta} ${etiquetaNeutra}`}>
                    Archivada
                  </span>
                )}
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  className={boton.secundario}
                  onClick={() => empezarEditar(cuenta)}
                >
                  <Pencil className="h-4 w-4" />
                  Editar
                </button>
                {(cuenta.protegida !== 1 || cuenta.archived) && (
                  <button
                    type="button"
                    className={boton.secundario}
                    onClick={() =>
                      void ejecutar(() =>
                        archivarCuenta(cuenta.id, !cuenta.archived),
                      )
                    }
                  >
                    {cuenta.archived ? (
                      <ArchiveRestore className="h-4 w-4" />
                    ) : (
                      <Archive className="h-4 w-4" />
                    )}
                    {cuenta.archived ? "Restaurar" : "Archivar"}
                  </button>
                )}
                {cuenta.protegida !== 1 && (
                  <button
                    type="button"
                    className={boton.peligro}
                    onClick={() => {
                      if (
                        window.confirm(
                          `¿Eliminar "${cuenta.nombre}" y sus subcuentas? No se puede deshacer.`,
                        )
                      ) {
                        void ejecutar(() => eliminarCuenta(cuenta.id));
                      }
                    }}
                  >
                    <Trash2 className="h-4 w-4" />
                    Eliminar
                  </button>
                )}
              </div>
            </li>
          );
        })}
        {visibles.length === 0 && (
          <li className={`${tarjeta} text-sm text-zinc-500 dark:text-zinc-400`}>
            Creá un libro para que se generen sus cuentas raíz.
          </li>
        )}
      </ul>
    </section>
  );
}
