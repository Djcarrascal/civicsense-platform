# Metodología CS-1.1

## Puntaje de riesgo

```text
Riesgo = redondear(0,40 × amenaza + 0,30 × vulnerabilidad física + 0,20 × vulnerabilidad social + 0,10 × exposición)
```

Cada factor va de 0 a 100. Bajo: 0–24. Medio: 25–49. Alto: 50–74. Crítico: 75–100.

El enunciado sugiere, como base posible, una fórmula multiplicativa. Se usa la suma ponderada que definió el equipo porque cada aporte se lee directamente en puntos. Su consecuencia: un inmueble sin residentes conserva riesgo por amenaza y fragilidad, en vez de caer a cero.

| Factor | Variables y puntos |
|---|---|
| Amenaza | Nivel del sitio: alta 80, media 50, baja 20. Cauce a ≤ 30 m +10, ≤ 100 m +5. Pendiente ≥ 35 % +10, ≥ 20 % +5. Muro de contención −10. Vegetación a ≤ 15 m +10, ≤ 50 m +5. Eventos previos +4 cada uno, máximo +10 |
| Vulnerabilidad física | 40 % material: bloque o concreto 25, mixto 55, madera o bahareque 75, materiales recuperados 95. 50 % estado: bueno 15, regular 50, malo 95. Sin alcantarillado +10 |
| Vulnerabilidad social | 50 % Sisbén promedio de los hogares: A 95, B 70, C 40, D 15, sin encuesta 60. 50 % proporción de menores de 5, adultos mayores y personas con discapacidad, multiplicada por 1,5 |
| Exposición | 20 por estar en el área, más 10 por persona hasta 80 |

Estos puntos son criterio del equipo. No provienen de una calibración estadística y deben validarse con expertos en gestión del riesgo.

**Datos faltantes.** «Sin dato» vale 60: nunca cuenta como favorable y siempre muestra una advertencia. La informalidad no suma puntos. La calidad de la información se informa aparte (suficiente, parcial, insuficiente) y no cambia el nivel.

**Varias amenazas.** Cada amenaza se evalúa por separado: la declarada en la fuente y cualquier polígono de otra zona que cubra el inmueble (`ST_Covers`, borde incluido). El nivel consolidado es el máximo; los puntajes nunca se suman.

## Medida por inmueble

Se aplica la primera regla que se cumpla.

1. **Reubicar:** crítico, amenaza ≥ 90, vulnerabilidad física ≥ 70, con hogares, visita técnica y datos estructurales completos.
2. **Mitigar:** alto o crítico.
3. **Vigilar:** medio o bajo con construcción de 2026, sin visita o con datos faltantes.
4. **Comunicar:** los demás.

## Medida principal de la zona

1. **Reubicar** si al menos 20 % de los inmuebles cumple la regla de reubicación.
2. **Mitigar** si al menos 40 % está en riesgo alto o crítico y al menos 5 % en crítico.
3. **Vigilar** si al menos 25 % no tiene visita, le faltan datos estructurales o es construcción de 2026.
4. **Comunicar** en otro caso.

Las obras se priorizan donde ya hay viviendas en estado crítico; donde casi no las hay, primero se verifica en campo. Estos mínimos son criterio del equipo, por validar con expertos.

La medida principal resume la zona, pero cada inmueble conserva la suya. Por eso el plan indica también cuántos se reubican, vigilan o informan, y qué obra corresponde: control y limpieza del cauce en inundación, muro de contención y drenaje en ladera, y franja cortafuego en incendio.

## Orden de las zonas

```text
Índice = 40 % críticos + 25 % población vulnerable en riesgo alto o crítico + 20 % riesgo promedio + 15 % personas expuestas
```

Críticos, población vulnerable y personas se dividen por el máximo de la lista, así que el índice solo compara zonas de una misma lista. El costo y la información faltante se muestran, pero no alteran el orden.

## Meta de reducción

Se recalcula el puntaje con el mismo motor, sin modificar los datos.

- **Mitigar** reduce 35 % la amenaza tratada. Si la vulnerabilidad física es ≥ 60, el mejoramiento la reduce 30 %.
- **Reubicar** retira el inmueble del área expuesta y su puntaje pasa a 0.
- **Vigilar** y **comunicar** no cambian el puntaje.

Con los datos sintéticos actuales, ejecutar todo el plan llevaría los inmuebles críticos de 120 a 0. Ese resultado depende de suponer una eficacia uniforme y una ejecución completa: es una cota optimista, no un pronóstico.

## Costos por inmueble

El sample cotiza por metro lineal, hectárea o vivienda. Para costear cada inmueble se supone cuánta obra le corresponde. **Estas cantidades son supuestos del equipo, pendientes de validar con ingeniería.**

| Medida | Cálculo | Por inmueble |
|---|---|---:|
| Mitigar ladera | 6 m de muro de contención + 6 m de drenaje | $ 23.100.000 |
| Mitigar inundación | 2 m de canalización + 20 m de limpieza de cauce | $ 38.400.000 |
| Mitigar incendio | 0,02 ha de franja cortafuego | $ 90.000 |
| Mejorar vivienda (si la vulnerabilidad física es ≥ 60) | 1 vivienda | $ 28.000.000 |
| Reubicar | 1 vivienda por hogar | $ 135.000.000 |
| Vigilar | 1 visita técnica, si falta visita o información | $ 350.000 |
| Comunicar | Sin costo de referencia: no suma | — |

Las cantidades están en `COSTO_POR_INMUEBLE`, dentro de `data-pipeline/etl_pyspark.py`.

## Asistente territorial con QVAC

Spring construye el contexto del asistente antes de invocar QVAC. ADMIN puede escribir preguntas sobre los agregados de una zona de amenaza o registrada. INSPECTOR selecciona una visita cuya propiedad se comprueba en PostgreSQL con el usuario autenticado. CIUDADANO consulta el DTO público de barrio, que conserva la supresión de conteos pequeños.

En Inspector y Ciudadanía, Spring interpreta preguntas escritas dentro de los temas autorizados y admite aclaraciones sobre el último tema del mismo contexto. A QVAC le llegan la pregunta del tema y las frases verificadas disponibles. El backend devuelve el texto exacto de las frases seleccionadas. Las consultas de visita usan estado, prioridad, barrio y próximo paso según corresponda. Las preguntas fuera del alcance reciben orientación sin llamar al modelo. La consulta ciudadana simultánea al modelo está limitada a una en curso. El resto recibe el respaldo por reglas.

El historial visual se mantiene en memoria mientras la vista está abierta. En ADMIN se validan cifras y afirmaciones de puntaje y criticidad antes de mostrar el texto generado. La validación cualitativa tiene alcance limitado y las medidas siguen sujetas a revisión técnica.
