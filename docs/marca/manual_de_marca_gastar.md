# Manual de Identidad y Marca — GASTAR

**Versión:** 1.1 (alineado con producto v0.6.3)  
**Producto:** Gestor de finanzas personales *offline-first*, privado y minimalista  
**Sitio web:** `gastar.com.ar`  
**Fuente de verdad:** este manual y los SVG canónicos de `docs/marca/`.

---

## 1. Esencia y Posicionamiento de Marca

### 1.1 Propósito
Devolverle a cada persona el control soberano, claro y privado de su economía cotidiana, eliminando la fricción de las planillas improvisadas, la rigidez de la contabilidad corporativa y la exposición de datos financieros en servidores externos.

### 1.2 Propuesta de Valor
**GASTAR** es un gestor de gastos personales *offline-first*, *mobile-first* y de código abierto que combina **privacidad criptográfica local** con un **modelo contable intuitivo de dos patas** (Libro, Cuenta y Asiento).

### 1.3 Pilares de Marca
1. **Soberanía y Privacidad por Defecto:** Sin cuentas, sin nube y sin telemetría. Los datos viven cifrados en el dispositivo del usuario (SQLCipher + Argon2id) y se respaldan en archivos portables cifrados con AES-256-GCM. La única conexión saliente es la verificación manual de actualizaciones en **Acerca de**, iniciada explícitamente por la persona.
2. **Claridad Contable sin Fricción:** Un único árbol de cuentas por libro con 5 raíces protegidas (*Activos, Pasivos, Patrimonio, Ingresos, Gastos*) y asientos direccionales con montos siempre positivos.
3. **Minimalismo Funcional:** Interfaz limpia, sin ruido visual ni automatizaciones opacas. Cada pantalla muestra exactamente el impacto en los saldos y en el flujo.
4. **Honestidad Técnica:** Comunicación transparente sobre capacidades, decisiones de arquitectura y responsabilidades del usuario (como el resguardo de la contraseña maestra).

### 1.4 Personalidad de Marca
* **Sobria y confiable:** Transmite solidez financiera y rigor técnico sin solemnidad innecesaria.
* **Directa y didáctica:** Explica conceptos contables y de seguridad en lenguaje cotidiano y accionable.
* **Austera y precisa:** Prefiere la síntesis visual y textual antes que el adorno.

---

## 2. Sistema de Identidad Visual (Logotipo e Isotipo)

### 2.1 Concepto del Isotipo
El símbolo de **GASTAR** es una síntesis geométrica de la cabeza de un toro (*bull*), arquetipo histórico de fortaleza patrimonial y pulso financiero, depurado hasta sus trazos esenciales dentro de un contenedor *squircle* (cuadrado de esquinas suavizadas).

La construcción prescinde de letras internas (descartando las versiones iniciales con "G") para garantizar máxima legibilidad y reconocimiento inmediato en tamaños reducidos (favicons, barras de estado e íconos de sistema operativo).

### 2.2 Variantes Oficiales

| Variante | Archivo fuente | Contenedor | Construcción interna | Uso principal |
| :--- | :--- | :--- | :--- | :--- |
| **Versión Clara (Dual)** | `logo-light.svg` | *Squircle* Verde Menta Suave (`#DDF0DF`) | Cuerno izquierdo en Negro (`#050806`), cuerno derecho en Verde Bosque (`#235B2B`), puente negativo y hocico angular en Negro (`#050806`). | Fondos oscuros, tema *dark* de la interfaz web/app y piezas gráficas sobre superficies profundas. |
| **Versión Oscura (Monocromo)** | `logo-dark.svg` | *Squircle* Verde Bosque Profundo (`#162A18`) | Silueta unificada en Verde Menta Suave (`#DDF0DF`) con puente en negativo sobre el fondo oscuro. | Fondos claros, tema *light* de la interfaz web e **ícono maestro estático del sistema operativo** (Linux, Windows, Android). |

> **Nota de simbología cromática (`logo-light`):** La dualidad entre el negro y el verde bosque en los cuernos representa las dos patas de cada asiento (*origen → destino*) y el equilibrio entre salida y resguardo de valor.

### 2.3 Área de Protección y Tamaños Mínimos
* **Área de respeto:** Mantener un margen libre alrededor del *squircle* equivalente al **20% del ancho total** del isotipo en todos sus lados.
* **Tamaño mínimo digital:**
  * Isotipo solo (favicon / ícono de app): **16 × 16 px** (recomendado ≥ 24 × 24 px).
  * Isotipo + marca verbal (`GASTAR`): altura mínima de **24 px**.
* **Tamaño mínimo impreso:** **10 mm** de ancho para el isotipo.

### 2.4 Usos Incorrectos (Qué evitar)
* No reincorporar la letra "G" ni otros caracteres dentro del isotipo.
* No deformar, rotar ni alterar las proporciones del *squircle* o la curvatura de los cuernos.
* No invertir la asignación de tema sin verificar contraste (usar `logo-light` sobre fondos oscuros y `logo-dark` sobre fondos claros o como ícono de launcher).
* No aplicar sombras paralelas pesadas, biseles, degradados complejos ni contornos externos sobre el símbolo.
* No usar colores fuera de la paleta oficial (como rojos saturados o azules corporativos) dentro del isotipo.

---

## 3. Paleta Cromática

La paleta de **GASTAR** se construye sobre tonos orgánicos de verde profundo y menta pálido, acompañados de neutros tintados de verde para lograr una experiencia descansada tanto en modo claro como en modo oscuro.

### 3.1 Colores Principales (Marca)

| Nombre | Muestra / Rol | HEX | RGB | Uso recomendado |
| :--- | :--- | :--- | :--- | :--- |
| **Bosque Profundo** | Primario oscuro / Fondo *tile* `logo-dark` | `#162A18` | `22, 42, 24` | Ícono de app, cabeceras oscuras, texto principal en modo claro. |
| **Menta Suave** | Primario claro / Fondo *tile* `logo-light` | `#DDF0DF` | `221, 240, 223` | Trazos del isotipo oscuro, superficies destacadas suaves, acentos en modo oscuro. |
| **Verde Hoja** | Acento de marca / Cuerno derecho `logo-light` | `#235B2B` | `35, 91, 43` | Botones primarios, estados activos, indicadores positivos e ingresos. |
| **Negro Tinta** | Contraste máximo / Cuerno izquierdo `logo-light` | `#050806` | `5, 8, 6` | Trazos de alto contraste, tipografía de máxima jerarquía. |

### 3.2 Colores de Interfaz y Neutros (UI Light & Dark)

| Token funcional | Modo Claro (`light`) | Modo Oscuro (`dark`) | Aplicación en UI |
| :--- | :--- | :--- | :--- |
| **Fondo base (`bg-canvas`)** | `#F7FAF7` | `#0D150E` | Lienzo principal de la aplicación y documentación. |
| **Superficie elevada (`bg-surface`)** | `#FFFFFF` | `#152217` | Tarjetas de libros, modales, barras de navegación. |
| **Borde sutil (`border-subtle`)** | `#DCE6DD` | `#243827` | Divisores de asientos, bordes de inputs y tablas. |
| **Texto primario (`text-primary`)** | `#111E13` | `#EAF4EB` | Títulos, saldos principales y etiquetas clave. |
| **Texto secundario (`text-muted`)** | `#4E6351` | `#94AB97` | Fechas, rutas de cuentas padre y metadatos. |

### 3.3 Colores Semánticos (Contabilidad y Estados)
En **GASTAR**, los colores semánticos acompañan la dirección del flujo sin saturar la pantalla:

* **Ingreso / Flujo positivo:** `#235B2B` (modo claro) / `#6BCB77` (modo oscuro).
* **Gasto / Salida de flujo:** `#9E3B33` (modo claro) / `#E57368` (modo oscuro).
* **Transferencia / Neutro patrimonial:** `#3B5B6D` (modo claro) / `#7FA8BE` (modo oscuro).
* **Advertencia / Seguridad crítica (bóveda/clave):** `#9A6715` (modo claro) / `#E6B450` (modo oscuro).

---

## 4. Sistema Tipográfico

La tipografía prioriza la **legibilidad numérica**, la alineación tabular de importes y el rendimiento nativo en escritorio y dispositivos móviles.

### 4.1 Familias Tipográficas
* **Tipografía Principal (UI y Comunicación):** **Inter** (con fallback a fuentes del sistema: `system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`).
* **Tipografía Monoespaciada (Datos técnicos, rutas y hashes):** **JetBrains Mono** (con fallback a `ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`).

### 4.2 Reglas de Uso Numérico (Crítico en Producto)
* Todos los importes monetarios, saldos y fechas en listas o tablas **deben** renderizarse con cifras tabulares (`font-variant-numeric: tabular-nums`) para garantizar alineación vertical exacta por columna.
* En la interfaz se muestran montos formateados según la moneda base del libro (sin mezclar divisas en un mismo libro), aunque internamente se almacenan como enteros en unidades mínimas.

### 4.3 Escala Tipográfica Estándar

| Nivel | Estilo | Tamaño / Interlínea | Peso | Uso |
| :--- | :--- | :--- | :--- | :--- |
| **Display / Hero** | Inter | `32px` / `1.2` | Bold (`700`) | Títulos de landing page y pantallas de bienvenida. |
| **Título de Sección (H1)** | Inter | `22px` / `1.3` | SemiBold (`600`) | Nombre del libro activo, títulos de vista. |
| **Subtítulo (H2)** | Inter | `16px` / `1.4` | SemiBold (`600`) | Encabezados de bloques (Saldos, Estadísticas, Seguridad). |
| **Cuerpo / Asiento** | Inter | `14px` / `1.5` | Regular (`400`) / Medium (`500`) | Descripción de movimientos, cuentas y textos de ayuda. |
| **Metadato / Etiqueta** | Inter | `12px` / `1.4` | Medium (`500`) | Fechas, badges de raíz (*Activos*, *Gastos*), notas al pie. |
| **Código / Técnico** | JetBrains Mono | `13px` / `1.5` | Regular (`400`) | Nombres de archivos (`gastar.db`, `boveda.json`), comandos y parámetros. |

---

## 5. Tono de Voz y Estilo Editorial

### 5.1 Principios de Redacción
1. **Claro antes que ingenioso:** Decir "Elegí una contraseña maestra. Si la olvidás, no se puede recuperar" en lugar de fórmulas ambiguas.
2. **Enfocado en la acción del usuario:** Usar segunda persona del singular en español rioplatense neutro y cercano (*"Creá tu primer libro"*, *"Exportá un respaldo cifrado"*, *"Elegí desde qué cuenta sale el dinero"*), manteniendo coherencia con la interfaz y la documentación del proyecto.
3. **Pedagogía invisible:** Explicar el modelo de dos patas (*Desde → Hacia*) mediante ejemplos concretos en lugar de jerga contable innecesaria.
4. **Transparencia radical en seguridad:** Dejar explícito qué ocurre en el dispositivo y qué implica no tener servidores.

### 5.2 Vocabulario Oficial de Dominio

| Término preferido | Evitar | Motivo |
| :--- | :--- | :--- |
| **Libro** | Cartera, Workspace, Perfil | Separa contextos y monedas base de forma inequívoca. |
| **Cuenta** | Categoría, Etiqueta, Rubro | En GASTAR no hay categorías separadas: todo vive en un único árbol de cuentas. |
| **Asiento** | Transacción, Ticket, Ítem | Refleja el movimiento direccional de dos patas (*Desde → Hacia*). |
| **Bóveda** | Nube, Sesión, Perfil online | Refuerza que los datos viven cifrados localmente en el equipo. |
| **Respaldo cifrado** | Sincronización, Backup en nube | Evita prometer sincronización automática inexistente y destaca el cifrado portátil. |

### 5.3 Ejemplos de Microcopy (Bien vs. Mal)
* **Bloqueo de bóveda:**
  * *Bien:* "Bóveda bloqueada. Ingresá tu contraseña maestra para descifrar tus libros."
  * *Mal:* "Iniciá sesión en tu cuenta de GASTAR."
* **Pago de tarjeta de crédito:**
  * *Bien:* "Transferencia de **Caja de Ahorros** hacia **Tarjeta Visa**. Este movimiento reduce tu activo y tu deuda sin duplicar gastos."
  * *Mal:* "Gasto registrado en Tarjeta Visa."
* **Advertencia de contraseña maestra:**
  * *Bien:* "GASTAR no guarda tu contraseña ni tiene servidores para restablecerla. Guardala en un lugar seguro y exportá respaldos periódicos."
  * *Mal:* "No olvides tu clave."

---

## 6. Aplicaciones de Marca

### 6.1 Aplicación Móvil y Escritorio (Tauri)
* **Favicon / Web:** Alterna dinámicamente entre `logo-light.svg` (en modo oscuro) y `logo-dark.svg` (en modo claro).
* **Ícono de aplicación (Linux, Windows, Android):** Utiliza siempre `logo-dark.svg` como matriz estática para asegurar contraste sobre fondos claros y oscuros de lanzadores de sistema.
* **Navegación:** Barra lateral compacta en escritorio; en mobile, barra inferior con **Resumen, Libros, Cuentas y Asientos** y un drawer lateral (botón hamburguesa) con el resto de secciones, **Bloquear**, **Acerca de** y **Tema**.

### 6.2 Sitio Web (`gastar.com.ar`) y Repositorio
* **Hero principal:** Fondo claro (`#F7FAF7`) o oscuro (`#0D150E`) con el isotipo correspondiente, titular directo sobre privacidad *offline-first* y enlaces claros a descarga y código fuente.
* **Capturas de producto:** Mostrar siempre casos realistas (por ejemplo, libro `Casa` en `ARS` o `Viaje` en `EUR`) con cifras tabulares limpias y sin datos sensibles reales.

### 6.3 Piezas de Comunicación y Lanzamientos
* **Tarjetas de versión (ej. `v0.5.0`):** Composición minimalista con fondo Bosque Profundo (`#162A18`), `logo-light.svg` en esquina superior, tipografía Inter en Menta Suave (`#DDF0DF`) y 3 viñetas concretas con las mejoras principales.
* **Documentación técnica (`docs/`):** Encabezados claros, diagramas ASCII o tablas limpias, manteniendo coherencia terminológica entre `README.md`, `guia-usuario.md` y la interfaz.
