# Guía de usuario de GASTAR

GASTAR es un gestor de gastos personales **offline**, **privado** y sin
servidor. Tus datos viven en tu dispositivo y están cifrados. No hay cuentas de
usuario, no hay nube y no hay sincronización automática.

Esta guía explica cómo usar la app y, sobre todo, **por qué funciona así**. Si
venís de una versión anterior, mirá la sección [Actualización](#7-actualización).

## 1. Primer arranque

Al abrir la app por primera vez vas a ver **Crear contraseña maestra**.

- Elegí una contraseña de **al menos 8 caracteres** y repetila para confirmar.
- Esa contraseña **deriva la clave** que cifra la base de datos con SQLCipher.
- La contraseña no se guarda en disco: solo se guardan la sal y los parámetros
  del algoritmo en `boveda.json`.

> **Sin recuperación.** Si olvidás la contraseña maestra no hay forma de
> volver a entrar. Guardala en un gestor de contraseñas y exportá backups.

En los arranques siguientes la app pide la contraseña (**Desbloquear bóveda**).
El botón **Bloquear** (barra lateral en escritorio, menú hamburguesa en mobile)
cierra la base y descarta la clave de la memoria. Sirve cuando vas a dejar la
app abierta y no querés que quede desbloqueada.

El botón de tema claro/oscuro está al lado de **Bloquear**.

## 2. Tres ideas que conviene entender

### Libro

Un libro es un grupo independiente: tiene su **nombre**, su **moneda** y su
**árbol de cuentas**. Ejemplos: `Casa`, `Negocio`, `Viaje 2026`.

Cada libro usa una sola moneda; no hay conversión dentro de un libro. Podés
tener varios libros con monedas distintas, y el Resumen los muestra por
separado para nunca mezclarlas.

La moneda se elige al crear el libro y **no se puede cambiar** si el libro ya
tiene asientos.

### Cuenta

Una cuenta es a la vez **dónde está la plata** y **cómo la clasificás**. No hay
un “Efectivo” como categoría separada de un “Efectivo” como cuenta: es la
misma cosa.

Los tipos son:

| Tipo | Para qué sirve |
|---|---|
| **Activo** | Dinero y bienes: efectivo, caja de ahorros |
| **Pasivo** | Deudas: tarjeta de crédito, préstamo |
| **Patrimonio** | Saldo inicial y resultado acumulado |
| **Ingreso** | Sueldo, alquiler cobrado, ventas |
| **Gasto** | Alimentos, transporte, servicios |

Al crear un libro se siembran cinco raíces —**Activos, Pasivos, Patrimonio,
Ingresos y Gastos**— más **Patrimonio → Apertura** para los saldos iniciales.

Esas cinco raíces están **protegidas**: no se pueden archivar ni eliminar, pero
sí renombrar. El resto de las cuentas se puede archivar, restaurar o eliminar.

### Asiento

Un asiento es un movimiento de **una cuenta origen hacia una cuenta destino**
con un monto **siempre positivo**. No se escribe un signo ni un tipo: la
dirección la dan las cuentas.

Ejemplo: `Ingresos / Sueldo → Activos / Caja de Ahorros` significa que entró
plata y fue a parar a la caja de ahorros.

> El formulario muestra **Efecto sobre el saldo** antes de guardar. Esa vista
> previa existe para que no tengas que memorizar la convención de signos.

## 3. Las pantallas

GASTAR tiene seis secciones: **Resumen, Estadísticas, Libros, Cuentas,
Asientos y Datos**. En escritorio se acceden desde la barra lateral; en mobile,
la barra inferior muestra **Resumen, Libros, Cuentas y Asientos**, y el menú
hamburguesa (arriba a la izquierda) abre el resto: **Estadísticas, Datos,
Acerca de**, Bloquear y el tema. El botón **+** de arriba a la derecha es un
atajo para crear un **Nuevo asiento** desde cualquier sección.

### Resumen

Muestra el **flujo de caja** y los **saldos por cuenta**.

- **Ingresos**, **Gastos** y **Flujo** por libro. Flujo = ingresos − gastos.
  Las transferencias, los movimientos de pasivo y los saldos iniciales no
  cuentan como flujo.
- El árbol de saldos incluye las subcuentas: el total de una raíz suma sus
  hijos. Tocá una raíz para desplegarla o plegarla.
- El selector **Libro seleccionado** filtra el resumen. **Todos** muestra todos
  los libros, pero en tarjetas separadas por moneda.

**Signo natural de los saldos:** en activos y gastos el saldo se muestra directo;
en pasivos, ingresos y patrimonio se invierte. Un pasivo positivo significa
deuda; un ingreso positivo significa plata que entró.

### Estadísticas

Muestra el **flujo mensual** con barras: ingresos en verde y gastos en rojo. El
número de cada mes es el flujo neto (ingresos − gastos). Las devoluciones
descuentan del total correspondiente; las transferencias y los saldos iniciales
no aparecen.

Cada mes tiene un desplegable **“Ingresos y gastos por cuenta”**: al abrirlo
muestra las 5 cuentas con más ingresos y las 5 con más gastos, con la ruta
completa (por ejemplo `Gastos / Alimentos`). Las devoluciones restan y las
transferencias no aparecen.

Podés elegir un rango de **6 o 12 meses**. Con **Todos** se muestra un bloque
por libro, cada uno con su moneda: la app **nunca suma libros de monedas
distintas**.

### Libros

Desde **Nuevo libro** se crea uno con Nombre, Moneda y Descripción opcional.

Cada libro tiene:

- **Editar**: cambiar nombre y descripción.
- **Archivar / Restaurar**: lo saca o lo devuelve al selector. No borra datos.
- **Eliminar**: borrado duro. Borra también sus cuentas y asientos. No se puede
  deshacer; confirmá antes.

### Cuentas

Elegí el libro y abrí **Nueva cuenta**:

- **Tipo**: Activo, Pasivo, Patrimonio, Ingreso o Gasto.
- **Cuenta padre (opcional)**: define el lugar en el árbol. `— Raíz —` la crea
  en el primer nivel.
- **Nombre**: por ejemplo `Efectivo`, `Caja de Ahorros`, `Alimentos`.

El tipo y el padre son **inmutables**: al editar una cuenta solo se cambia el
nombre. Para “moverla”, archivala y creá otra.

Las raíces se pueden **plegar con el chevron**: eso oculta sus descendientes
sin archivarlos ni borrarlos. Al editar una cuenta o crear una hija, la raíz se
despliega sola para que veas el cambio.

No podés eliminar una cuenta que tenga movimientos (ni a sus descendientes).
Archivala en su lugar: así conservás la historia.

### Asientos

El formulario **Nuevo asiento** arranca plegado; tocá la barra para abrirlo.
Campos:

- **Libro**
- **Fecha**
- **Monto** (en la moneda del libro; usá el separador de tu dispositivo. Debajo
  del campo la app muestra “Se interpreta como …” para que confirmes el valor)
- **Descripción** (opcional)
- **Desde**: cuenta de origen
- **Hacia**: cuenta de destino

Origen y destino deben ser cuentas **distintas** del **mismo libro**. Después de
guardar, el formulario se cierra pero el libro seleccionado se mantiene.

Abajo podés **filtrar por cuenta**, por **rango de fechas** y por **texto**
(descripción, origen o destino), y **ordenar por** fecha o monto en ambos
sentidos. Cada asiento de la lista tiene **Editar** y **Eliminar**.

El botón **Exportar CSV** guarda la lista tal como la ves (respeta filtros y
orden) con columnas `fecha`, `libro`, `moneda`, `monto`, `cuenta_origen`,
`cuenta_destino` y `descripcion`. El monto va como número decimal con punto y
sin símbolo para usarlo en una planilla. En Android, por la limitación conocida
de SAF, conviene guardarlo en una carpeta local.

## 4. Recetas para movimientos comunes

| Situación | Desde | Hacia | Por qué |
|---|---|---|---|
| Sueldo cobrado | Ingresos / Sueldo | Activos / Caja de Ahorros | Entró plata y se guardó |
| Gasto en efectivo | Activos / Efectivo | Gastos / Alimentos | Sal plata y se consumió |
| Transferencia | Activos / Efectivo | Activos / Caja | Cambió de lugar, no es gasto |
| Saldo inicial | Patrimonio / Apertura | Activos / Efectivo | Abrís con un saldo, no es ingreso |
| Compra con tarjeta | Pasivos / Tarjeta | Gastos / Alimentos | Generaste deuda, no gastaste plata propia |
| Pago de la tarjeta | Activos / Caja | Pasivos / Tarjeta | Cancelaste la deuda |
| Devolución de un gasto | Gastos / Alimentos | Activos / Efectivo | Revertés parcialmente un gasto |

La idea clave: **el origen pierde y el destino gana**, pero el signo que ves en
el resumen depende del tipo de cuenta. Por eso una transferencia entre dos
activos no cambia tu patrimonio total, y por eso pagar la tarjeta reduce el
pasivo en vez de registrar otro gasto.

## 5. Rutina recomendada

1. Creá un libro con su moneda.
2. En **Cuentas**, armá el árbol mínimo: por ejemplo `Activos / Efectivo`,
   `Activos / Caja de Ahorros`, `Ingresos / Sueldo`, `Gastos / Alimentos`,
   `Pasivos / Tarjeta`.
3. Si ya tenés plata, registrá el saldo inicial desde `Patrimonio / Apertura`.
4. Registrá cada movimiento en **Asientos** con la receta que corresponda.
5. Revisá **Resumen** para ver flujo y saldos.
6. Exportá un backup cifrado (sección siguiente).

## 6. Seguridad y backups

### Bloqueo automático

La bóveda se bloquea sola tras **5 minutos sin actividad** o **30 segundos en
segundo plano** (salvo mientras un backup está en curso). También podés
bloquearla a mano con **Bloquear**.

### Cambiar la contraseña maestra

En **Datos → Seguridad** se pide la contraseña actual, la nueva y su
confirmación. Al terminar la app queda desbloqueada con la clave nueva.

Técnicamente la base se **re-exporta** a un archivo nuevo y se verifica antes de
activarlo: si algo falla, sigue vigente la base anterior. Nunca se re-cifra la
base “en vivo”.

> Cambiar la contraseña maestra **no cambia la contraseña de los backups** ya
> exportados. Cada backup conserva la clave que se eligió al exportarlo.

### Exportar

**Datos → Backup → Exportar backup**. Elegí una contraseña para el archivo
(podés usar la maestra u otra distinta) y confirmala. El ZIP contiene
`manifest.json` y `data.enc`, con libros, cuentas, asientos y monedas cifrados
con AES-256-GCM. El nombre sugerido incluye la fecha local
(`gastar-backup-AAAA-MM-DD.zip`).

Guardá ese ZIP **fuera del dispositivo** y guardá su contraseña en otro lugar.

> **Android:** guardá el backup en una **carpeta local** y subilo a Google Drive
> (u otro servicio) manualmente. Elegir Google Drive directo en el diálogo de
> guardado puede crear un ZIP de 0 bytes por una limitación conocida de Android.
> La app muestra este aviso en la pestaña Backup.

La pestaña muestra la fecha del **último backup** y avisa si nunca exportaste
o si pasaron **30 días**. El recordatorio se guarda solo en este dispositivo:
no sube datos ni consulta ningún servidor.

### Importar

**Importar backup** reemplaza **todos** los datos actuales. Es una operación
transaccional: si algo falla, la base queda intacta.

Se pide la contraseña del backup. Si es un backup antiguo sin cifrar (de 0.1.x),
dejá el campo vacío.

Después de elegir el archivo, la app muestra la **fecha de exportación**, la
**versión** y cuántos libros, cuentas, asientos y monedas trae. Recién al
confirmar ese resumen se reemplazan los datos.

Un backup exportado por esta versión autentica también sus metadatos, así que
**no se puede importar en versiones anteriores** (falla como contraseña
incorrecta). Los backups viejos sí se siguen importando: actualizá los dos
dispositivos antes de mover datos del nuevo al viejo.

> Recomendación: hacé backups periódicos y probá restaurar uno de vez en cuando.
> Sin sincronización, el backup es la única red de seguridad.

## 7. Actualización

### Buscar actualizaciones

En **Acerca de** hay un botón **Buscar actualizaciones**. Solo se conecta a
GitHub cuando lo tocás (no consulta al iniciar ni en segundo plano), compara la
última release con la versión instalada y, si hay una nueva, muestra el número
de versión y un enlace **Abrir release**. No descarga ni instala nada: la
instalación sigue siendo manual.

### Desde 0.6.2

Se instala encima en escritorio y Android con la misma firma, contraseña y
datos: no hay cambios de esquema ni del formato de backup. Incluye el puente
SAF nativo para exportar/importar backups en Android, el verificador manual de
actualizaciones en **Acerca de**, la identidad visual actualizada y el APK
renombrado `gastar-<versión>-arm64.apk`.

### Desde 0.6.1

Se instala encima en escritorio y Android con la misma firma, contraseña y
datos: no hay cambios de esquema ni del formato de backup. Los cambios son de
navegación mobile y de las notas; la barra inferior ahora muestra cuatro
secciones y el resto (incluido **Acerca de**) está en el menú hamburguesa.

### Desde 0.6.0

Se instala encima en escritorio y Android con la misma firma, contraseña y
datos: no hay cambios de esquema ni del formato de backup. Exportar CSV no
modifica la base.

### Desde 0.4.1 (incluye 0.5.0 y 0.6.x)

En escritorio y en Android se instala encima: desde 0.4.1 el APK usa la misma
firma, así que no hace falta desinstalar y los datos se conservan. No hay
cambios de esquema.

Antes de actualizar, exportá un backup: lo exportado por 0.4.1 se puede importar
en 0.5.0 y también sirve para volver atrás. Un backup exportado por 0.5.0
(AAD v2) no se puede importar en 0.4.x.

### Desde 0.2.x a 0.4.0

En **escritorio** se instala encima y la base sigue funcionando.

En **Android** esas versiones eran APK **debug**, con otra firma: Android no
permite instalar 0.5.0 encima. Exportá un backup, desinstalá la app, instalá
0.5.0 y recién ahí importá el backup.

### Desde 0.1.x

1. Abrí la versión 0.1.1 y exportá un backup.
2. Instalá esta versión y creá la contraseña maestra.
3. Importá el ZIP anterior desde **Datos → Backup**, dejando la contraseña
   vacía si el backup era sin cifrar.

Si al crear la bóveda aparece una `gastar.db` vieja sin cifrar, GASTAR **no la
borra**: la aparta como `gastar.db.sin-cifrar-<timestamp>`. No se importa sola.

## 8. Preguntas frecuentes

**¿Por qué el monto no lleva signo?**  
Porque las cuentas ya indican la dirección. Un monto negativo sería ambiguo.

**¿Por qué un pasivo “positivo” es una deuda?**  
Se muestra en su signo natural. Lo importante es que el saldo crezca cuando
contraés deuda y baje cuando la pagás.

**¿Puedo borrar la cuenta Activos?**  
No: es una raíz sembrada y está protegida. Podés renombrarla. Para el resto de
las cuentas, usá Archivar.

**¿Puedo cambiar la moneda de un libro?**  
Solo si todavía no tiene asientos. Si querés otra moneda, creá otro libro.

**¿Olvidé la contraseña maestra.**  
No hay recuperación. Necesitás un backup cifrado y su contraseña.

**¿La app sincroniza entre dispositivos?**  
No. Cada dispositivo tiene su propia base. Pasá datos solo con backups.

**¿Dónde están los archivos?**  
En el directorio de configuración de la app. En Linux,
`~/.config/ar.com.gastar/`: `gastar.db` (o `gastar.db.rekey`) y `boveda.json`.
No los edites a mano.

**¿Android?**  
El APK que publica la CI es **release firmado** (no debug), para `arm64-v8a`.
Desde 0.4.1 la firma es estable, así que se instala encima. Si venís de una
versión anterior (debug), exportá un backup: el cambio de firma obliga a
desinstalar.

## 9. Límites conocidos

- Sin partida doble real: N líneas, debe/haber y diario contable quedan fuera.
- Sin conversión automática de moneda dentro de un libro.
- Sin presupuestos ni reportes contables formales.
- Sin sync ni recuperación de contraseña.
- En Android, exportar directo a Google Drive puede generar un ZIP de 0 bytes:
  guardá primero en una carpeta local y subí el archivo manualmente.
- Instaladores de Windows y Linux sin firma digital.
