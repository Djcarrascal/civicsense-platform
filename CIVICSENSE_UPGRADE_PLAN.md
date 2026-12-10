# CivicSense 2.0

## Auditoría inicial

- La rama principal partía de `7559ef9` sin cambios locales. La implementación se aísla en `feature/civicsense-platform-upgrade`. La búsqueda de tareas abiertas que mencionan CivicSense en Jira devolvió cero resultados.
- PostGIS, Spring Boot, Leaflet y el servicio PySpark estaban activos en Compose. El ETL ya registra sus correcciones y la carga administrativa tiene vista previa, confirmación transaccional y restauración.
- El motor calcula cuatro contribuciones ponderadas y conserva la amenaza dominante. El plan consolida inmuebles únicos. La reubicación ya lleva a cero el puntaje simulado del inmueble retirado.
- El acceso actual usa un JWT compartido por todo el personal. La consulta pública devuelve geometrías de amenaza y agregados, pero publica conteos para grupos pequeños. Los endpoints administrativo y ciudadano requieren listas explícitas.
- Los filtros y el mapa 2D ya funcionan. Geoman conecta la creación y edición de áreas en tres componentes. Las zonas registradas tienen referencias desde intervenciones y deben conservarse. Los GeoJSON de amenazas ya pueden entrar por el módulo de carga.
- El resumen, la simulación y la calidad viven en paneles con scroll. El diseño móvil necesita controles táctiles, paneles con cierre y validación en navegadores. El cliente carga eventos de forma anticipada y redibuja los puntos al cambiar zoom.
- QVAC estaba activo en la instalación anterior. La primera fase mantuvo sus contratos de consulta y desactivó su ejecución.
- La línea base de compilación usa Compose. El host tiene Node 20.18, incompatible con el Angular actual. Las pruebas frontend se ejecutan con Node 24 y las de integración Java requieren Docker.

## Prioridades de implementación

1. Conservar los contratos de datos y riesgo. Separar permisos, limitar los agregados pequeños y retirar la edición cartográfica y el asistente de la interfaz.
2. Consolidar la navegación, mejorar los controles táctiles y publicar indicadores y exportaciones derivados del plan.
3. Implementar inspecciones asignadas con transiciones auditadas y un portal de campo con DTO limitado.
4. Validar cada recorrido y evaluar el mapa 3D como vista independiente. Alertas, evidencias y notificaciones son posteriores al flujo de campo.

## Decisiones aplicadas

- Ciudadanía sin cuenta. Las zonas públicas exponen identidad, geometría de amenaza y orientación de prevención. Los barrios mantienen las referencias territoriales y omiten conteos con menos de cinco inmuebles o con un subconjunto de riesgo menor de cinco.
- ADMIN reutiliza el usuario de demostración preexistente. INSPECTOR usa una cuenta de demostración separada. La sesión incluye un rol firmado, el backend valida el emisor y cada transición de inspección se audita. Un inspector consulta sus asignaciones y recibe coordenadas redondeadas a tres decimales.
- Las visitas conservan sus hallazgos al cambiar el dataset. Se hace una unión opcional con la base vigente para los datos territoriales. La revisión de una visita no recalcula el riesgo.
- Se conservan las zonas registradas y sus intervenciones. El mapa permite consultarlas y el módulo de datos mantiene el ingreso autorizado de GeoJSON.
- Leaflet sigue siendo el motor 2D y el respaldo de MapLibre. ADMIN puede activar la vista 3D bajo demanda. Ambos motores consumen los mismos datos y filtros. Las extrusiones representan categorías de amenaza sin escala física.
- El simulador administra una comparación por zona. Cuenta inmuebles únicos y muestra personas que habitan en inmuebles que bajan de nivel. El mapa de concentración agrupa los inmuebles filtrados por celdas de 0,0025 grados.

## Verificación

- Línea base de Java: 61 pruebas aprobadas. Versión evolucionada: 62 pruebas Java aprobadas con PostGIS en Testcontainers.
- Angular con Node 24: 12 pruebas aprobadas. Docker Compose construyó la aplicación y dejó operativos frontend, backend, PostGIS y limpieza.
- Chromium sin interfaz verificó consulta ciudadana, ingreso de ambos roles, indicadores, concentración y simulación en 360, 390, 768, 1024, 1366 y 1920 px. La comprobación midió desbordamiento horizontal y errores JavaScript de esos recorridos.
- El mapa 3D se verificó en Chromium a 1366 y 390 px. Se comprobó la carga diferida del worker local, la selección de un inmueble, la conservación de filtros al volver a 2D y el fallback con WebGL deshabilitado y con pérdida de contexto durante el uso.

## Gestión de cuentas

- ADMIN crea cuentas persistentes y cambia el rol de otros usuarios. El backend registra ambos eventos y valida el rol y la versión de la cuenta con cada JWT. Las cuentas anteriores de demostración se incorporan al iniciar.
- Las visitas nuevas requieren un inspector elegido por ADMIN. Las visitas abiertas pueden transferirse a otro inspector. La transferencia conserva el estado y registra el nuevo responsable en el historial.
- La suite de cuentas y asignaciones completó 64 pruebas Java con PostGIS y 12 pruebas Angular. Chromium verificó el alta de dos inspectores y una cuenta ciudadana, el cambio de rol, el aislamiento de las visitas, la reasignación y la validación del informe.

## Alcance pendiente

- Agregar evidencias de campo a las visitas.
- Incorporar aprobación formal de planes, historial de intervenciones y publicación de alertas de demostración. Calidad de datos conserva la comparación histórica de lluvia frente a umbrales.
- Completar las capas temáticas, exportaciones adicionales y una revisión WCAG con tecnologías de asistencia.

## Asistente territorial

- ADMIN consulta una zona de amenaza o una zona registrada desde la vista Asistente. La API exige el rol ADMIN y el motor local solo recibe la pregunta y los agregados autorizados de la zona.
- La interfaz conserva el historial visual de la zona mientras está abierta e identifica cada respuesta por su origen. El perfil `ia` activa QVAC. Las consultas por reglas están disponibles cuando el motor no responde o su salida falla la validación.
- En Ubuntu se verificó una respuesta real del modelo `QWEN3_1_7B_INST_Q4` desde Chromium móvil. La prueba abrió los datos utilizados, cambió de zona y comprobó que Inspector y el acceso anónimo no pueden consultar el asistente.

### Ampliación a Inspector y Ciudadanía

El endpoint administrativo conserva su autorización. El endpoint de Inspector comprueba la propiedad de la visita antes de consultar el modelo. El endpoint público utiliza la vista de barrio que suprime conteos pequeños. Para esos dos roles, el modelo selecciona frases verificadas y la interfaz muestra el resultado junto con los datos de origen.

Los tres diseños se probaron en Chromium con tacto a 360 y 390 px. QVAC respondió en cada rol y la prueba de aislamiento rechazó una visita ajena.

## Rediseño visual de los portales

Administración tiene navegación lateral y vistas completas para el mapa, los indicadores y la gestión. El portal de inspecciones muestra filtros por estado y cantidades de visitas. Ciudadanía reúne el buscador, un mapa sin datos individuales y la guía de prevención.

El mapa de campo reutiliza las asignaciones autorizadas por la API de inspecciones y sus coordenadas aproximadas. Los marcadores abren la ficha y se actualizan junto con la lista al aplicar filtros o consultar cambios.

La [ilustración de portada](frontend/public/paisaje-barranquilla.webp) fue generada con la herramienta integrada de imágenes y optimizada como WebP. Prompt empleado:

> Use case: photorealistic-natural. Wide editorial photograph for a civic risk prevention site. Aerial panoramic daylight view inspired by Barranquilla's Magdalena River waterfront, low-rise brick and pale concrete neighborhoods, abundant tropical green canopy, broad curving river, warm late afternoon sun. Clearly fictional representative scene, documentary photographic texture, muted warm sage and teal, wide atmospheric composition. No disasters, text, watermarks, signage, graphic overlays, or government insignia. Landscape aspect ratio.
