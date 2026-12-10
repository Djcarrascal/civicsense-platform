# CivicSense

Plataforma web para planear la prevención del riesgo en Barranquilla. Reúne en un mapa los inmuebles en zona de amenaza, calcula un riesgo explicable, propone medidas por zona y permite registrar intervenciones.

> **Todos los datos son sintéticos.** Provienen del sample oficial del reto: barrios, zonas, inmuebles, hogares, lluvia y costos son inventados. El ETL corrige los errores intencionales del sample: 5 duplicados, 3 coordenadas invertidas, 6 barrios en mayúsculas y 37 vacíos. [`generar_muestra.py`](data-pipeline/generar_muestra.py) crea una muestra propia que solo usan las pruebas. No representan un mapa oficial de amenaza ni emiten alertas.

## Ejecutar

Requisitos para Ubuntu y otros sistemas: Docker con Compose y OpenSSL.

```bash
./scripts/preparar.sh
```

```bash
docker compose up -d --build --wait
```

Abre [CivicSense](http://localhost:4200). `preparar.sh` crea las contraseñas de demostración en `.env`, y añade la del inspector si ya tenías un entorno de la versión anterior.

| Acceso | Usuario | Contraseña |
|---|---|---|
| ADMIN | `funcionario` | `FUNCIONARIO_PASSWORD` |
| INSPECTOR | `inspector` | `INSPECTOR_PASSWORD` |
| CIUDADANO | Acceso público o cuenta creada por ADMIN | — |

Al ingresar como ADMIN, abre **Mapa territorial** y pulsa **Mapa 3D**. MapLibre carga al activar la vista. Puedes inclinar y rotar la cámara, enfocar elementos, cambiar capas y volver al mapa de Leaflet. Los volúmenes simbolizan los niveles de amenaza del conjunto de datos. Si WebGL2 no está disponible, falla la inicialización o se pierde el contexto gráfico, CivicSense vuelve a Leaflet y conserva los filtros.

**Por riesgo** colorea cada zona según el promedio redondeado de los puntajes de sus inmuebles evaluados. **Por amenaza** distingue inundación, deslizamiento e incendio. La leyenda permite filtrar polígonos y **Explorar zonas** abre el contexto de la selección. En el mapa público se muestra únicamente la categoría agregada de zonas con al menos cinco inmuebles evaluados. Las demás aparecen sin clasificación pública.

En **Mapa base**, elige **Calles** o **Satélite**. La vista satelital usa imágenes de Esri. El encuadre de navegación se concentra en Barranquilla con un margen alrededor de la ciudad. Las capas de riesgo se dibujan encima de la base seleccionada. Las teselas de fondo requieren conexión a Internet.

### Brisa, asistente territorial con QVAC

- **ADMIN:** abre el botón flotante **Brisa**, elige una zona y pregunta por sus prioridades, medidas o escenarios.
- **INSPECTOR:** abre el botón flotante **Brisa**, elige una asignación propia y consulta su estado o el siguiente paso.
- **CIUDADANO:** abre el botón flotante **Brisa** y elige un barrio si todavía no has abierto uno. Puedes consultar amenazas, prevención y resultados públicos sin iniciar sesión.

Desde el mapa, toca un polígono para ver su riesgo promedio, su amenaza y un consejo de prevención. **Pregúntale a Brisa** abre una consulta sobre la zona, el inmueble o la visita seleccionada, según tu acceso. En administración, **Mostrar en mapa** te lleva al elemento elegido en **Plan de prevención** e **Inmuebles prioritarios**.

Los tres portales admiten preguntas escritas y ofrecen sugerencias para empezar. Inspector y Ciudadanía pueden pedir una aclaración sobre el último tema de la visita o del barrio seleccionado. Cada respuesta identifica su origen y permite ver los datos utilizados. En esos dos portales, CivicSense interpreta la pregunta y QVAC selecciona frases verificadas del contexto autorizado.

```bash
docker compose --profile ia up -d --build --wait
```

El perfil `ia` carga un modelo local con el SDK de QVAC. Este modo usa el modelo guardado en el volumen `modelos` y funciona sin clave de API. La primera carga puede descargar el modelo. Cuando el motor está detenido, cargando, o su respuesta falla la verificación, CivicSense muestra una respuesta por reglas identificada como tal. Para detener solo el motor, usa `docker compose --profile ia stop qvac`. Para deshabilitar también los endpoints del asistente, configura `QVAC_HABILITADO=false` en `.env` y recrea el backend.

## Cómo está hecho

| Carpeta | Contenido |
|---|---|
| `data-pipeline/` | ETL en PySpark con 10 validaciones y reporte de calidad, el servicio que lo ejecuta desde la web y el generador de la muestra de pruebas |
| `backend/` | Java 21, Spring Boot 4.1, PostgreSQL con PostGIS, Flyway, JWT |
| `ai-service/` | Inferencia local con el SDK de QVAC, disponible con el perfil `ia` |
| `frontend/` | Angular 22, Leaflet 2D y MapLibre 3D |
| `docs/` | [Metodología del riesgo y del plan](docs/metodologia.md), [integración institucional](docs/integracion.md) y [guion del pitch](docs/pitch.md) |

Documentación de la API, con el backend activo: http://localhost:8090/swagger-ui.html

### Accesos

- **ADMIN:** mapa, resumen, inmuebles, plan, simulación por zona, asistente, intervenciones, inspecciones y cargas. Exporta clasificación y plan por CSV.
- **INSPECTOR:** asignaciones propias, ubicación aproximada, hallazgos y remisión a revisión.
- **CIUDADANO:** geometrías generales de amenaza, consulta agregada por barrio y guía preventiva imprimible. Se ocultan conteos de barrios o subgrupos demasiado pequeños.

En **Usuarios**, ADMIN crea cuentas y asigna los roles ADMIN, INSPECTOR o CIUDADANO. Las contraseñas nuevas requieren al menos 12 caracteres y se guardan como hashes PBKDF2 en PostgreSQL. Las variables de entorno de demostración crean las cuentas iniciales si todavía no existen. Cambiarlas después del primer arranque no actualiza cuentas existentes. Las sesiones emitidas antes de migrar a cuentas persistentes requieren iniciar sesión nuevamente.

En **Inspecciones**, ADMIN elige un inmueble, la prioridad y un inspector. Puede reasignar una visita asignada o en progreso. El inspector ve sus visitas y remite los hallazgos, y ADMIN valida. La asignación y los cambios de estado quedan registrados. Un cambio de rol invalida las sesiones existentes de esa cuenta. Para cambiar el rol de un inspector con visitas abiertas, primero completa o reasigna esas visitas.

En **Trabajo de campo → Mapa de visitas**, el inspector toca un marcador para abrir la ficha de su asignación. Los filtros por estado también se aplican al mapa. Si varias visitas comparten una ubicación aproximada, el marcador permite elegir una. Las asignaciones sin ubicación quedan disponibles en la lista. **Actualizar visitas** consulta los cambios de asignación.

## Pruebas

```bash
cd backend && mvn test
```

```bash
cd frontend && npm ci && npx ng test --watch=false
```

```bash
cd ai-service && npm test
```

```bash
cd data-pipeline && python3 -m venv .venv && .venv/bin/pip install -r requirements.txt && .venv/bin/python -m pytest tests
```

Las del backend levantan un PostGIS real con Testcontainers, así que necesitan Docker.

## Cambiar los datos

### Desde la web

Un funcionario abre **Actualizar datos** y sube Excel, CSV, GeoJSON o un ZIP. Puede subir todas las tablas o solo una: lo que falte se completa con los datos vigentes.

1. El servicio `limpieza` corrige el formato (separador `;`, coma decimal, fechas día/mes/año, tildes de Windows) y ejecuta el mismo ETL de PySpark.
2. El backend carga el resultado de prueba en una transacción que se deshace y muestra qué cambiaría.
3. Los datos solo se reemplazan cuando el funcionario confirma. Si hay errores, se listan con ejemplos y no cambia nada.

Se guardan únicamente los datos limpios, nunca el archivo original. **Volver a los datos originales** regresa a los de la carpeta del proyecto. Mientras haya una base subida en uso, esa carpeta se ignora. Límites: 20 MB por carga y 10.000 inmuebles.

### Desde la consola

```bash
cd data-pipeline && .venv/bin/python etl_pyspark.py --entrada data/raw --salida data/processed
```

Al reiniciar, el backend detecta que los archivos cambiaron, los recarga y recalcula el riesgo. Las zonas e intervenciones registradas no se tocan. El ETL acepta las columnas del sample oficial; las equivalencias están en `ALIAS`, dentro de `etl_pyspark.py`.

## Demostración en la hackatón

**Antes de salir**, abre una terminal en la carpeta del proyecto en Ubuntu. Con conexión a Internet, prepara las cuentas, construye las imágenes y deja que QVAC descargue su modelo local:

```bash
./scripts/preparar.sh
docker compose --profile ia up -d --build --wait
curl -fsS http://localhost:4200/api/qvac/estado
```

Espera a que la respuesta muestre `"disponible":true`. Guarda las credenciales de demostración de `.env` para usarlas en privado. Los usuarios predeterminados son `funcionario` e `inspector`, con las contraseñas en `FUNCIONARIO_PASSWORD` e `INSPECTOR_PASSWORD`. Conserva el volumen Docker `modelos` para reutilizar la descarga y la base local para conservar las cuentas y visitas. Evita `docker compose down -v`.

**En el evento**, arranca desde la misma carpeta y en el mismo equipo, usando las imágenes ya preparadas:

```bash
docker compose --profile ia up -d --no-build --pull never --wait
docker compose --profile ia ps
curl -fsS http://localhost:4200/api/qvac/estado
```

Si el modelo sigue cargando o el estado no está disponible, revisa `docker compose --profile ia logs --tail=80 qvac` y repite la comprobación. Cuando Brisa etiqueta su respuesta como **QVAC local**, estás mostrando inferencia local. **Respuesta por reglas** significa que se usó el mecanismo de respaldo. El fondo de Calles o Satélite puede faltar sin Internet. Los polígonos, las fichas y Brisa local siguen disponibles con los contenedores y el modelo ya preparados.

### Guion breve

1. Abre [La Esperanza](http://localhost:4200/#barrio/La%20Esperanza). Toca un polígono y muestra el nivel, la amenaza y qué hacer. Toca un área sin datos y muestra el aviso.
2. Desde la ficha, abre **Pregúntale a Brisa** y elige **¿Cómo puedo prepararme?**. Muestra la etiqueta **QVAC local** y **Ver datos utilizados**.
3. Entra como administrador. Desde **Inmuebles prioritarios**, pulsa **Mostrar en mapa** en un inmueble y enseña el puntaje y sus factores. **Contacto del habitante** permite simular una solicitud, con datos de demostración y sin enviar nada.
4. En **Inspecciones**, asigna ese inmueble al inspector. Inicia sesión como inspector, abre la visita desde su mapa y pregúntale a Brisa **¿En qué estado está la visita?**.

## Recorrido de demostración

1. Busca «Las Garzas» en la consulta pública y abre la guía preventiva.
2. Ingresa como administrador y abre «Resumen general». Compara los críticos actuales con la meta proyectada.
3. En el mapa, filtra los inmuebles, abre una ficha y revisa las contribuciones al puntaje.
4. Abre «Plan de prevención», descarga el CSV y compara mitigación y reubicación para la primera zona en «Simulador de impacto».
5. Asigna un inmueble en «Inspecciones». Ingresa como inspector, inicia la visita, registra hallazgos y envíalos a revisión.
6. Vuelve como administrador, valida la visita y revisa el reporte de calidad.

## Límites conocidos

- Los puntos, umbrales y efectos de las medidas son criterio del equipo; no están calibrados ni validados por expertos.
- El despliegue local usa cuentas de demostración y usuarios creados por ADMIN. La integración con identidad institucional y el límite de intentos de ingreso quedan pendientes.
- La primera construcción descarga PySpark (cerca de 430 MB) para el servicio de limpieza.
- Las tablas subidas deben usar los nombres de columna del sample o sus equivalencias; no hay una pantalla para emparejar columnas con otros nombres.
- El mapa base usa las teselas públicas de OpenStreetMap, que no son para producción.
- El trabajo de campo ofrece ubicación aproximada y hallazgos escritos. No recoge evidencias ni altera el motor de riesgo.
