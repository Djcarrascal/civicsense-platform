# Integración institucional

CivicSense hoy trabaja con datos sintéticos. Este documento describe cómo se conectaría; ninguna de estas integraciones está construida.

## Fuentes

| Sistema | Aporta | Llave | Forma de conexión |
|---|---|---|---|
| Catastro | Predio, uso, área, avalúo | Código predial | Archivo periódico o servicio WFS |
| SISBÉN | Grupo del hogar | Documento, solo dentro de la entidad | Cruce interno; a CivicSense llega el grupo, nunca el documento |
| POT | Zonas de amenaza y usos del suelo | Geometría | GeoJSON o Shapefile, cruce espacial |
| Atención de emergencias | Eventos, fecha y afectación | Coordenada y fecha | API o archivo diario |
| Estaciones de lluvia | Precipitación horaria | Código de estación | API |

Los predios informales no tienen código predial. Se conservan con un identificador propio y se ubican por coordenada.

## Estándares

- **GeoJSON (RFC 7946)** en WGS84, con orden longitud, latitud. Áreas y distancias se calculan en metros con el tipo `geography` de PostGIS.
- **API REST** documentada con OpenAPI, para que otros sistemas consulten el plan y las zonas.
- **CSV UTF-8** para el archivo de resultados: `id_inmueble, puntaje, nivel, posicion`.

## Actualización de datos

1. Cada fuente se entrega en `data/raw` con su fecha de corte.
2. El ETL limpia, marca cada corrección y ejecuta 10 validaciones. Si una falla, no publica nada.
3. El backend detecta el cambio, recarga en una sola transacción y recalcula el riesgo. Si algo falla, se conserva la versión anterior.
4. Las zonas y las intervenciones de los funcionarios no se sobrescriben.

Frecuencia sugerida: catastro y POT cuando cambien, visitas y eventos cada semana, lluvia cada hora.

## Notificaciones

No están implementadas. El diseño propuesto separa dos casos:

- **Aviso general por zona** (por ejemplo, lluvia sobre el umbral): sin datos personales y con aprobación de un funcionario.
- **Mensaje a un hogar:** solo si `acepta_notificaciones` es verdadero. El contacto permanece en el sistema de la entidad; CivicSense enviaría el identificador del hogar y la plantilla.

La simulación de lluvia incluida compara la serie sintética con los umbrales, pero no envía mensajes.

## Protección de datos (Ley 1581 de 2012)

- **Minimización:** no se almacenan nombres, documentos ni teléfonos.
- **Separación:** `hogares` es una tabla aparte y la API solo entrega totales por inmueble o zona.
- **Roles:** la consulta pública ve totales por zona y por barrio, con riesgo alto y crítico sumados para no señalar un inmueble; el funcionario ve inmuebles. Los accesos están cerrados por defecto.
- **IA local:** QVAC se ejecuta en equipos de la entidad y recibe solo totales por zona. Los datos no salen a un servicio externo.
- **Pendiente antes de producción:** identidad institucional, registro de consultas por usuario, cifrado en tránsito y en reposo, política de retención y autorización de los titulares.

Los inmuebles con un solo hogar permiten inferir datos de esa familia. Por eso la ficha de inmueble exige autenticación y no se publica.

## Crecimiento

- **Otro municipio:** cargar sus archivos y ajustar el rectángulo territorial que valida los polígonos.
- **Más volumen:** las consultas espaciales usan índices GiST. Con decenas de miles de inmuebles convendría paginar por la vista del mapa o servir teselas vectoriales.
- **Otra amenaza:** agregar sus reglas en `CalculadoraFactores`, su costo de referencia y su etiqueta.
- **Imágenes satelitales o de drones:** podrían alimentar la detección de construcciones nuevas como una fuente más del ETL.
