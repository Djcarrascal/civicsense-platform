# CivicSense

Plataforma web para planear la prevención del riesgo en Barranquilla. Reúne en un mapa los inmuebles en zona de amenaza, calcula un riesgo explicable, propone medidas por zona y permite registrar intervenciones.

> **Todos los datos son sintéticos.** Provienen del sample oficial del reto: barrios, zonas, inmuebles, hogares, lluvia y costos son inventados. El ETL corrige los errores intencionales del sample: 5 duplicados, 3 coordenadas invertidas, 6 barrios en mayúsculas y 37 vacíos. [`generar_muestra.py`](data-pipeline/generar_muestra.py) crea una muestra propia que solo usan las pruebas. No representan un mapa oficial de amenaza ni emiten alertas.

## Ejecutar

Requisitos: Docker con Compose y, en Mac con Apple Silicon, Node 24.9 o superior para la IA nativa.

```bash
./scripts/preparar.sh
```

```bash
docker compose up -d --build --wait
```

Abre http://localhost:4200. El usuario es `funcionario` y la contraseña está en `FUNCIONARIO_PASSWORD`, dentro de `.env`.

### Inteligencia artificial (QVAC)

El mapa y el plan funcionan sin ella. La primera vez descarga el modelo (cerca de 1 GB). La imagen del contenedor ocupa 4,6 GB.

- **Mac con Apple Silicon** (usa la GPU; `preparar.sh` ya deja `QVAC_URL` apuntando aquí):

  ```bash
  cd ai-service && npm ci && npm start
  ```

- **Linux, en contenedor** (con `QVAC_URL=http://qvac:11500` en `.env`):

  ```bash
  docker compose --profile ia up -d --build
  ```

## Cómo está hecho

| Carpeta | Contenido |
|---|---|
| `data-pipeline/` | ETL en PySpark con 10 validaciones y reporte de calidad, el servicio que lo ejecuta desde la web y el generador de la muestra de pruebas |
| `backend/` | Java 21, Spring Boot 4.1, PostgreSQL con PostGIS, Flyway, JWT |
| `ai-service/` | Servicio Node con `@qvac/sdk`, inferencia local |
| `frontend/` | Angular 22, Leaflet y Geoman |
| `docs/` | [Metodología del riesgo y del plan](docs/metodologia.md), [integración institucional](docs/integracion.md) y [guion del pitch](docs/pitch.md) |

Documentación de la API, con el backend activo: http://localhost:8090/swagger-ui.html

### Accesos

- **Consulta pública:** vista ciudadana para el teléfono. Cada persona busca su barrio y ve sus amenazas, qué se propone y cómo prepararse. Solo muestra totales por barrio y por zona.
- **Funcionario:** inmuebles, fichas, zonas, plan, intervenciones y asistente. Todo endpoint nuevo queda cerrado salvo que se abra de forma explícita.

## Pruebas

```bash
cd backend && mvn test
```

```bash
cd frontend && npx ng test --watch=false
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

## Recorrido de demostración

1. Consulta pública: buscar un barrio en la portada, por ejemplo «Las Garzas». No aparece ningún inmueble.
2. Ingreso de funcionario: inmuebles por nivel de riesgo.
3. Dibujar un polígono y ver sus indicadores antes de guardarlo.
4. Registrar la zona y comparar mitigar frente a reubicar.
5. Preguntar a QVAC por qué es prioritaria y abrir «Datos usados».
6. Registrar la intervención propuesta.
7. Abrir el plan de prevención: orden, medida, regla y meta por zona.
8. Abrir un inmueble y ver qué subió su puntaje.
9. En «Actualizar datos», subir los archivos de `data-pipeline/data/raw` y ver qué corrige la limpieza antes de confirmar.

## Límites conocidos

- Los puntos, umbrales y efectos de las medidas son criterio del equipo; no están calibrados ni validados por expertos.
- Hay un solo usuario funcionario, configurado por entorno, y no hay límite de intentos de ingreso. Antes de publicarla en internet hay que conectar el proveedor de identidad de la entidad y limitar esos intentos.
- La primera construcción descarga PySpark (cerca de 430 MB) para el servicio de limpieza.
- Las tablas subidas deben usar los nombres de columna del sample o sus equivalencias; no hay una pantalla para emparejar columnas con otros nombres.
- El mapa base usa las teselas públicas de OpenStreetMap, que no son para producción.
- La validación de respuestas de QVAC comprueba cifras y afirmaciones sobre el puntaje y los críticos, no toda afirmación cualitativa.
