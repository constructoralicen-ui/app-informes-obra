# Informes de obra

App web (instalable en el celular) para cargar audios y fotos desde la obra. La IA transcribe los audios,
analiza las fotos y arma un **informe** y un **listado de tareas**, que se revisan y se envían a la
**lista de ClickUp de cada obra**.

## Qué hace

- **Usuarios y permisos**: el administrador crea obras y usuarios. Entrando a cada usuario elige las obras y los sectores
  de la app (informes, partes, presupuestos, precios), cada uno sin acceso, en solo lectura o en edición. Para editar un
  informe hacen falta los dos: la obra y el sector. Los administradores ven todo. Los sectores requieren
  `supabase/migraciones/020_accesos_por_sector.sql`; la base también los controla (RLS).
- **Carga en obra**: grabar audio desde el celular o subir audios, sacar fotos o elegirlas de la galería,
  y agregar notas escritas.
- **IA**: transcripción de audios (OpenAI) + informe y tareas con Claude (informes y partes con `claude-sonnet-5-6`; el resto con `claude-opus-5-5`).
- **Tareas** con OBRA, RUBRO, PROVEEDOR, FECHA DE CREACIÓN, FECHA LÍMITE, DESCRIPCIÓN, ENCARGADO y PRIORIDAD,
  editables antes de enviarlas.
- **ClickUp**: cada obra tiene su ID de lista. Al enviar, se crea una tarea por fila con prioridad,
  fechas, responsable (si el usuario tiene ID de ClickUp), etiquetas de rubro y proveedor, y todos los
  metadatos en la descripción.
- **Informe** moderno en pantalla, con botón para descargar en PDF.
- **Prioridad** en cada foto de un informe (opcional): va en las notas y la IA la pone en las tareas, que la llevan a ClickUp.
- **Dudas para la semana próxima** en el parte semanal: crean en ClickUp una tarea en estado *Trabado* con cada duda (renglón o audio) como subtarea,
  y quien cargó el parte como *Encargado* (`src/lib/dudas.ts`). La lista se elige en *Configuración > ClickUp*; si no, *Tareas Generales*.
  No se guardan en el parte ni pasan por la IA que lo arma.
- **SubObra** obligatoria en cada foto al cargar un informe o parte (requiere `035_subobras_informe.sql`), entre las de la obra elegida. Las opciones
  salen de ClickUp; de qué obra es cada una lo dicen el comienzo de su nombre (`src/lib/subobras.ts`) y, si no está ahí, la guía Excel.
- **Compartir un parte**: el PDF, las fotos originales sueltas (de Google si ya se mudaron) y el nombre de la obra como texto, en ese orden y cada uno en su envío: mezcladas con el PDF, WhatsApp muestra las fotos como documentos. Chrome comparte hasta
  10 archivos por vez, así que con más fotos se hace en varios envíos.
- **Guardado automático**: presupuestos y comparativas se guardan solos en la base, con una copia en el dispositivo hasta que se confirma
  (`src/lib/useAutoguardado.ts`); lo que se guarda con un botón (editar una tarea de un informe) queda como borrador en el dispositivo, y las fotos y
  audios sin enviar, en IndexedDB (`src/lib/borrador.ts`). El inicio ofrece seguir lo que quedó abierto (`src/lib/abiertos.ts`).

## Puesta en marcha

1. **Supabase** (base de datos, usuarios y archivos): crear un proyecto en supabase.com, abrir
   *SQL Editor* y ejecutar `supabase/schema.sql` completo.
2. **Claves**: copiar `.env.example` a `.env.local` y completar las variables.
3. **Instalar y correr**:
   ```bash
   npm install
   npm run dev
   ```
4. Entrar a `http://localhost:3000/login` y usar *“Primera vez: crear la cuenta del administrador”*.
   El primer usuario queda como administrador. Después conviene desactivar los registros abiertos en
   Supabase (*Authentication > Sign In / Providers > Allow new users to sign up*), ya que los demás
   usuarios los crea el administrador desde la app.
5. En *Configuración*: crear las obras, vincular cada una con su lista de ClickUp (*Conexiones > Obras con ClickUp*), crear usuarios y asignarlos.

### Dónde encontrar cada ID de ClickUp

- **ID de lista**: abrir la lista en ClickUp; en la URL `.../v/li/901234567` el número final es el ID.
- **ID de usuario**: en ClickUp, *Settings > People*, o pedirlo con la API (`GET /api/v2/team`).
- **Token**: *Settings > Apps > API Token* (empieza con `pk_`).

## Configuración

`/configuracion` reúne todo lo que se configura, con un menú fijo a la izquierda (desplegable en el celular): por aprobar, precios, obras y
usuarios, importar archivos, conexiones y sistema. El menú está en `src/lib/configuracion.ts`: una pantalla nueva se suma ahí. Entran los
administradores y los usuarios con el sector *Precios* en edición, que ven solo por aprobar, precios e importar. Lo pendiente de aprobar
(`src/lib/pendientes.ts`) se muestra con un número en el menú y en el inicio. Las direcciones anteriores (`/admin`, `/presupuestos/admin`,
`/importar`, `/drive`) redirigen desde `next.config.ts`.

*Importar archivos* tiene una pantalla para cada Excel que la app usa como base de datos: planilla madre, preciario de materiales y guía de
lenguaje de obra (esta última, solo para administradores). Si se sube un archivo en la pantalla de otro, la app lo reconoce por el nombre de
sus hojas (`src/lib/reconocerArchivo.ts`), no importa nada y lleva a la que corresponde.

## Presupuestos

Módulo aparte para armar presupuestos de obra a partir de una planilla madre de rubros, tareas y precios.
Los precios se administran en *Configuración > Precios* y lo que proponen los usuarios se aprueba en *Configuración > Por aprobar*.

- **Instalación**: ejecutar `supabase/migraciones/010_presupuestos.sql` en el SQL Editor de Supabase.
  Todas las tablas llevan el prefijo `pres_`.
- **Planilla madre**: subir el Excel (`.xlsx` o `.xlsm`). Se leen las hojas `LISTA MADRE` (col. A código de rubro,
  B tarea, C unidad, E precio materiales, G precio mano de obra; filas sin unidad = subtítulos) y
  `MATERIALES POR TAREAS`. Primero se muestra qué cambia y después se confirma. Las tareas que ya no están
  se desactivan, no se borran. También se puede editar todo desde la pantalla y descargarlo en Excel: simplificado, o con las hojas, fórmulas y macros de
  la planilla original. Esta última se arma sobre `src/lib/presupuestos/molde/planilla-madre.xlsm`, que no tiene precios ni datos (el repositorio es público).
- **Materiales por tarea**: consumo por unidad y desperdicio de cada material; con esto se arma el listado de materiales.
  Las tareas van agrupadas por rubro; el nombre de un material se puede editar ahí y cambia en toda la app.
- **Preciario de materiales** (requiere `012_preciario_materiales.sql`): lista única de materiales con precio, código y
  proveedor; alta manual e importación desde Excel (columnas MATERIAL y PRECIO, opcionales UNIDAD, CÓDIGO, PROVEEDOR).
  Con `014_materiales_rubros.sql` los materiales se agrupan por rubro y tienen un código (06-013). Con
  `021_preciario_rubros_excel.sql` rubros y códigos son los del Excel; al subir la planilla madre también se actualiza el preciario. Los precios se guardan sin IVA: al importar se les saca a los de materiales, salvo que el encabezado diga "SIN IVA" (como en los Excel que descarga la app). Se pueden editar, combinar si están repetidos y asociar a tareas (con sugerencias de la IA). La app
  recuerda los nombres anteriores, así un Excel viejo no vuelve a crear un material renombrado o combinado.
  Con esos precios el listado de materiales del presupuesto muestra el costo estimado.
- **Rubro y unidad** (requiere `023_editar_rubro_unidad.sql`): el lápiz ✎ junto a la unidad cambia el rubro o la unidad de una tarea
  o un material en la base, desde cualquier pantalla donde aparezca. Al cambiar la unidad se elige entre dejar los precios y
  consumos como están o convertirlos con una equivalencia. En un presupuesto se puede cambiar solo ahí. Si después se sube un
  Excel que todavía trae el dato anterior, se mantiene lo editado en la app; si trae otro distinto, manda el Excel.
- **Tareas nuevas**: las que proponen los usuarios; el administrador las aprueba (se suman a la madre) o las rechaza.
  Cada una muestra el texto original (lo que se escribió o se dijo en el audio), quién la cargó y una redacción sugerida por la IA
  (`src/lib/redaccion.ts`, con el glosario de la guía de lenguaje). También se puede aprobar hacia el preciario de materiales.
- **Precios sugeridos** (requiere `024_sugerencias_precio.sql`): cualquier usuario sugiere otro precio de materiales o de mano de obra desde
  un presupuesto o desde las tareas de un informe o parte; recién cambia al aprobarlo acá. Para sumarlo a otra pantalla: envolverla en
  `<SugerirPrecios sector origen>` y usar `<BotonSugerir tipo id>` o `<BotonSugerir texto>`.
- **Ajuste mensual e índices**: carga mensual de UOCRA (el CAC se completa solo desde iKiwi, y el ICC y el IPC desde el INDEC); promedio recomendado separado para materiales
  y mano de obra; ajuste de precios con historial y opción de deshacer el último. Funciona como la macro del Excel (requiere
  `027_ajuste_desde_preciario.sql`): el de materiales se aplica al preciario y pasa a las tareas vinculadas (`material_del_preciario`,
  las que tienen fórmula en el Excel) sin ajustarlas otra vez; las de precio propio se ajustan directo; la mano de obra va aparte.
  Una tarea vinculada se recalcula sola al cambiar un material o un consumo, y deja de estarlo si se le escribe un precio a mano.
- **Front** (`/presupuestos`, todos los usuarios; requiere también `011_presupuestos_front.sql`): presupuestos por obra
  de la app, obra nueva o sin nombre; armado con rubros desplegables y checkbox por tarea, cantidades, subtotales,
  incidencia, IVA y vista materiales / mano de obra / ambos; listado de materiales; tareas nuevas que van a *Configuración > Tareas nuevas*;
  consulta de precios (`/presupuestos/precios`); exportación a PDF y Excel. Cada ítem guarda el precio del día.

- **Desde un informe de visita** (requiere `016_presupuesto_desde_informe.sql`): genera un presupuesto con su listado de
  materiales, o solo el listado. La IA sugiere para cada tarea del informe la de la lista madre; al confirmar se pueden
  cambiar texto, cantidad y ubicación (se actualizan en el informe y en ClickUp) y sumar tareas nuevas (van a *Tareas nuevas*).
  Es el mismo documento en el informe, en la obra y en Presupuestos. El botón *Pedir materiales* abre el formulario de
  ClickUp precargado; los títulos de sus preguntas están en `src/lib/presupuestos/pedidoMateriales.ts`.
- **Importar Excel o PDF** (`/presupuestos/importar`, en la compu): lee un presupuesto ajeno a la app (hasta 4 MB), busca cada
  tarea en la lista madre y deja revisar antes de crearlo. El Excel se lee sin IA si tiene un encabezado reconocible; el PDF
  siempre usa IA. Las tareas que no están, o que vienen en otra unidad, entran con el precio del archivo y van a *Tareas nuevas*.
- **Misma tarea en varias ubicaciones**: *+ otra ubicación* debajo de la ubicación de cada ítem, o *+ ubicación* en la lista de tareas.
- **Tareas a ClickUp** (requiere `041_presupuesto_clickup.sql`): crea en la lista de la obra una tarea con el nombre y la fecha del
  presupuesto > una por rubro > una por ubicación > las tareas con unidad y cantidad. No envía precios. Al volver a enviar
  actualiza lo que cambió y no repite; lo que se quitó del presupuesto se avisa, pero no se borra en ClickUp.

## Honorarios

`/honorarios`, solo administradores; se entra desde el menú o el inicio. Requiere `supabase/migraciones/036_honorarios.sql`, `037_honorarios_obras_del_mes.sql`, `038_honorarios_domingos_y_km.sql` y `039_honorarios_oficina_e_iva.sql`.
Cinco pestañas: ajuste mensual (con histórico y configuración), novedades, planilla de obras, documentos y análisis.

- Los datos se cargan en la app. El repositorio es público: no subir nombres ni importes reales.
- **Ajuste recomendado** (`recomendar` en `_lib/calculo.ts`): IPC del mes o, si no salió, el promedio de las referencias (`FUENTES_IPC`: REM, iProfesional, Bloomberg Línea, Infobae y Perfil), corregido por lo ajustado de más o de menos en 12 meses. Las referencias se buscan con IA (`_lib/estimaciones.ts`) o se escriben a mano.
- **Pagos por obra** (`_lib/actividad.ts`): suma del campo *Pago* en la lista *Integrador de costos* de ClickUp, de las tareas de las razones sociales configuradas (*Empresa*), con *Año* y *Mes de Pago* del mes que se calcula, terminadas o cerradas y de los tipos que son pagos (`TIPOS_DE_PAGO`, por su número en ClickUp). La lista y los nombres de los campos están en *Configuración*.
- **Reparto recomendado** (`proponer`): según esos pagos, entre las obras que maneja cada uno y tuvieron pagos en el mes; el resto se escribe a mano. Se reparte el honorario completo: los adelantos bajan lo que se paga en el mes, no el costo de la obra.
- **Mes que se abre** (`mesElegido`): los honorarios se calculan a fin de mes, por mes vencido. Desde el día 20 es el mes en curso; antes, el anterior.
- **Novedades**: sábados, y domingos y feriados, con su valor en *Configuración*; el viático se calcula con los km y se puede corregir a mano.
- **Oficina** (la obra marcada como tal): lleva la parte fija de cada colaborador (`pct_oficina`) o el honorario entero de quien no maneja otra obra con pagos.
- **IVA** (`conIva`): de quien lo factura, en partes iguales entre las obras marcadas en Configuración con *Lleva siempre el IVA*; cada mes se pueden cambiar en la planilla. Esas obras y la oficina están siempre en la planilla.
- **Orden de los colaboradores** (`ordenarColaboradores`): por puesto y nombre, o el que se elija en Configuración (`orden` desde 1000).
- Un mes confirmado no se modifica sin reabrirlo; solo los confirmados se exportan. Los archivos quedan en el bucket privado `honorarios`.
- **Mail** (`_lib/mail.ts`): los archivos se mandan adjuntos desde un Gmail. Variables en Vercel: `MAIL_USUARIO` (la dirección) y `MAIL_CLAVE` (clave de aplicación de Google).

## Google Drive

Requiere `supabase/migraciones/030_google_drive.sql` y `032_permisos_drive.sql` (en esta base las tablas nuevas no le dan permiso solas a
`service_role`: si el servidor va a leer una con el cliente de administrador, la migración tiene que darlo). En *Configuración > Google Drive* están los pasos para crear el acceso
en Google (modo de uso personal: solo entra la cuenta que lo creó), pegar las claves, conectar la cuenta y elegir la carpeta de cada tipo
de documento. No lleva variables de entorno: las claves quedan en `drive_conexion`, que solo lee el servidor.

- Cada documento va a una subcarpeta con el nombre de su obra (siempre en PDF; el Excel se descarga desde la app; las visitas, un PDF por visita con todas sus fotos). Las comparativas van
  además en una carpeta por rubro: *obra / rubro / archivo* (`SIN RUBRO` o `VARIOS RUBROS` si no hay uno solo).
- Solo las comparativas se guardan solas (`seGuardaSolo` en `src/lib/drive/tipos.ts`), unos 15 segundos después del último cambio; lo que quede sin
  subir se ve y se sube desde esa pantalla. El resto se sube o actualiza al tocar *Guardar en Drive* en el documento.
- Las comparativas guardadas antes de las carpetas por rubro no se mueven hasta que un administrador toca *Ordenar por rubro* en esa pantalla.
- Nombres: `COMPARATIVA - RUBRO - TÍTULO - AAAA-MM-DD` y `PRESUPUESTO - TÍTULO - AAAA-MM-DD` (`MATERIALES` si es solo el listado). Los guardados con otro
  nombre aparecen como pendientes y al guardarlos se renombran (`nombreVigente` en `FUENTES`).
- La app manda: lo que se edita en Drive no vuelve a la app. Si editaron el archivo allá, esa versión se conserva como copia
  "(editado en Drive, fecha)" antes de actualizarlo. Si lo movieron o renombraron, se respeta. Al borrar en la app no se borra de Drive.
- *Documentos* (`/documentos`, administradores) muestra esas carpetas; no deja ver nada fuera de ellas.
- Para guardar otro tipo de documento: sumarlo a `FUENTES` en `src/lib/drive/documentos.ts`, llamar a `programarEnDrive(tipo, id)` después
  de cada cambio y poner `<BotonDrive tipo id />` si `driveActivo(tipo)`. La ruta que lo sube necesita las tipografías en `next.config.ts`.

## Fotos en Google

Requiere además `supabase/migraciones/031_google_fotos.sql` y la Photos Library API habilitada en el mismo proyecto de Google. Los originales dejan de
ocupar lugar en Supabase (`src/lib/drive/medios.ts`):

- Fotos de informes de visita: Drive, en *obra / Fotos* dentro de la carpeta de informes. Fotos de partes: el álbum de la obra en Google Fotos (*Configuración > Google Fotos*).
- El original se saca del bucket `evidencias` solo después de comprobarlo en Google (la huella md5 en Drive; las medidas en Google Fotos, que no da la
  huella). En la misma ruta queda una copia chica de la foto (1200 px), que es la que leen las pantallas, el PDF, la IA y ClickUp. Los audios quedan
  en Supabase.
- Lo nuevo se muda solo al terminar de procesarse. Lo que ya estaba cargado lo muda un administrador con el botón de *Configuración > Google Drive*.
- Google solo deja usar los álbumes que creó la app, y no permite borrar fotos desde ella. Al borrar un informe, lo que está en Google queda.

## Velocidad

- `vercel.json` hace correr la app en São Paulo (`gru1`), al lado de la base de Supabase (`sa-east-1`). Si se muda la base, cambiarlo.
- Las fotos se muestran achicadas desde `/api/foto` (el navegador las guarda); la original queda intacta en Supabase.
- Las páginas piden sus datos y el perfil a la vez (`requerirSesion` + `requerirUsuario`), y cada sección tiene su `loading.tsx`.
- `supabase/migraciones/018_agilizar_permisos.sql`: los mismos permisos, calculados una vez por consulta. En políticas
  nuevas conviene usar `(select public.es_admin())` y `obra_id in (select public.mis_obras())`.

## Publicación

Se puede publicar gratis en Vercel conectando este repositorio y cargando las mismas variables de entorno.
El procesamiento con IA puede tardar 1 a 2 minutos; la ruta tiene `maxDuration = 300`.

## Estructura

- `supabase/schema.sql`: tablas, permisos (RLS) y almacenamiento de archivos.
- `src/lib/ia.ts`: transcripción y generación del informe con Claude.
- `src/lib/clickup.ts`: creación de tareas en ClickUp.
- `src/app/api/informes/[id]/procesar`: procesa audios y fotos de un informe.
- `src/app/api/informes/[id]/clickup`: envía las tareas a la lista de la obra.
- `src/components/CargaInforme.tsx`: pantalla de carga en obra.
