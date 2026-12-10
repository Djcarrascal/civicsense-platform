# Reporte de calidad

Generado: 2026-12-10T01:43:02Z · Origen: **sintetico**

| Tabla | Antes | Después | Duplicados |
|---|---:|---:|---:|
| inmuebles | 915 | 910 | 5 |
| hogares | 1220 | 1220 | 0 |
| eventos_historicos | 140 | 140 | 0 |
| estaciones_lluvia | 4 | 4 | 0 |
| lluvia_horaria_sep2026 | 2880 | 2880 | 0 |
| costos_referencia | 8 | 6 | 0 |

## Limpieza de inmuebles

- coordenadas invertidas corregidas: 3
- barrios normalizados: 6
- estado estructural sin dato: 22
- material predominante sin dato: 15
- informales sin codigo predial preservados: 380
- construcciones nuevas 2026: 41
- sin visita tecnica: 290

## Validaciones

- [x] llaves primarias unicas
- [x] integridad hogares inmuebles
- [x] integridad lluvia estaciones
- [x] coordenadas en rango
- [x] barrios normalizados
- [x] sin nulos en estado y material
- [x] conteos hogares por inmueble
- [x] sin hogar solo comercial
- [x] lluvia sin negativos
- [x] conteos internos hogares

## Advertencias

- Eventos con fecha futura, por verificar: EVT-0133.
