CREATE EXTENSION IF NOT EXISTS postgis;

-- ---------- Datos fuente (se recargan desde data-pipeline/data/processed) ----------
CREATE TABLE inmuebles (
    id_inmueble text PRIMARY KEY,
    codigo_predial text,
    barrio text NOT NULL,
    localidad text NOT NULL,
    latitud double precision NOT NULL,
    longitud double precision NOT NULL,
    id_zona text NOT NULL,
    tipo_amenaza text NOT NULL,
    nivel_amenaza text NOT NULL CHECK (nivel_amenaza IN ('alta', 'media', 'baja')),
    distancia_cauce_m double precision,
    distancia_vegetacion_m double precision,
    pendiente_pct double precision,
    uso text NOT NULL,
    ocupacion text NOT NULL,
    material_predominante text NOT NULL,
    estado_estructural text NOT NULL,
    anio_construccion int,
    pisos int,
    alcantarillado boolean,
    muro_contencion boolean,
    eventos_previos int NOT NULL,
    fecha_ultima_visita date,
    num_hogares int NOT NULL,
    num_personas int NOT NULL,
    coord_corregida boolean NOT NULL,
    barrio_normalizado boolean NOT NULL,
    estado_estructural_faltante boolean NOT NULL,
    material_predominante_faltante boolean NOT NULL,
    es_construccion_nueva_2026 boolean NOT NULL,
    sin_visita_tecnica boolean NOT NULL,
    geom geometry(Point, 4326) GENERATED ALWAYS AS (ST_SetSRID(ST_MakePoint(longitud, latitud), 4326)) STORED
);
CREATE INDEX inmuebles_geom_gist ON inmuebles USING gist (geom);

-- Datos personales (Ley 1581): solo se leen agregados por inmueble o zona.
CREATE TABLE hogares (
    id_hogar text PRIMARY KEY,
    id_inmueble text NOT NULL REFERENCES inmuebles,
    personas int NOT NULL,
    menores_5 int NOT NULL,
    adultos_mayores int NOT NULL,
    personas_discapacidad int NOT NULL,
    grupo_sisben text NOT NULL,
    tenencia text NOT NULL,
    canal_contacto text NOT NULL,
    acepta_notificaciones boolean NOT NULL
);
CREATE INDEX hogares_inmueble ON hogares (id_inmueble);

CREATE TABLE zonas_amenaza (
    id_zona text PRIMARY KEY,
    nombre text NOT NULL,
    tipo_amenaza text NOT NULL,
    localidad text NOT NULL,
    umbral_lluvia_mm_24h double precision,
    fuente text NOT NULL
);
CREATE TABLE zonas_amenaza_elementos (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    id_zona text NOT NULL REFERENCES zonas_amenaza,
    elemento text NOT NULL CHECK (elemento IN ('poligono', 'cauce')),
    nivel_amenaza text,
    geom geometry(Geometry, 4326) NOT NULL CHECK (ST_IsValid(geom) AND NOT ST_IsEmpty(geom))
);
CREATE INDEX zonas_amenaza_elementos_gist ON zonas_amenaza_elementos USING gist (geom);

CREATE TABLE eventos_historicos (
    id_evento text PRIMARY KEY,
    fecha date NOT NULL,
    id_zona text NOT NULL,
    tipo_amenaza text NOT NULL,
    latitud double precision NOT NULL,
    longitud double precision NOT NULL,
    lluvia_mm_24h double precision,
    viviendas_afectadas int,
    personas_afectadas int
);
CREATE TABLE estaciones_lluvia (
    id_estacion text PRIMARY KEY,
    nombre text NOT NULL,
    latitud double precision NOT NULL,
    longitud double precision NOT NULL
);
CREATE TABLE lluvia_horaria_sep2026 (
    id_estacion text NOT NULL REFERENCES estaciones_lluvia,
    fecha_hora timestamp NOT NULL,
    lluvia_mm double precision NOT NULL CHECK (lluvia_mm >= 0),
    PRIMARY KEY (id_estacion, fecha_hora)
);
CREATE TABLE costos_referencia (
    codigo text PRIMARY KEY,
    descripcion text NOT NULL,
    unidad text NOT NULL,
    costo_cop bigint NOT NULL
);

-- ---------- Resultados del motor ----------
CREATE TABLE evaluaciones_riesgo (
    id_inmueble text NOT NULL REFERENCES inmuebles,
    id_zona text NOT NULL REFERENCES zonas_amenaza,
    tipo_amenaza text NOT NULL,
    nivel_amenaza text NOT NULL,
    amenaza double precision NOT NULL,
    vulnerabilidad_fisica double precision NOT NULL,
    vulnerabilidad_social double precision NOT NULL,
    exposicion double precision NOT NULL,
    puntaje int NOT NULL CHECK (puntaje BETWEEN 0 AND 100),
    nivel text NOT NULL,
    detalle jsonb NOT NULL,
    metodologia text NOT NULL,
    PRIMARY KEY (id_inmueble, id_zona)
);
CREATE TABLE cargas_datos (
    id int PRIMARY KEY CHECK (id = 1),
    huella text NOT NULL,
    cargado_en timestamptz NOT NULL DEFAULT now(),
    origen_datos text NOT NULL,
    reporte jsonb NOT NULL
);

-- ---------- Gestión territorial (datos del usuario, nunca se recargan) ----------
CREATE TABLE zonas (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nombre text NOT NULL,
    descripcion text,
    tipo text NOT NULL CHECK (tipo IN ('AMENAZA', 'INTERVENCION', 'SEGUIMIENTO')),
    tipo_amenaza text,
    geom geometry(MultiPolygon, 4326) NOT NULL CHECK (ST_IsValid(geom) AND NOT ST_IsEmpty(geom)),
    estado text NOT NULL CHECK (estado IN ('ACTIVA', 'ARCHIVADA')),
    prioridad text CHECK (prioridad IN ('ALTA', 'MEDIA', 'BAJA')),
    fuente text NOT NULL,
    creado_por text NOT NULL,
    creado_en timestamptz NOT NULL,
    actualizado_en timestamptz NOT NULL,
    CHECK (tipo <> 'AMENAZA' OR tipo_amenaza IS NOT NULL)
);
CREATE INDEX zonas_geom_gist ON zonas USING gist (geom);

CREATE TABLE intervenciones (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    zona_id bigint REFERENCES zonas,
    id_zona_amenaza text,  -- sin FK: las zonas de amenaza se recargan con los datos fuente
    medida text NOT NULL CHECK (medida IN ('MITIGAR', 'REUBICAR', 'VIGILAR', 'COMUNICAR')),
    justificacion text NOT NULL,
    prioridad text NOT NULL CHECK (prioridad IN ('ALTA', 'MEDIA', 'BAJA')),
    costo_estimado_cop bigint CHECK (costo_estimado_cop >= 0),
    estado text NOT NULL CHECK (estado IN ('PROPUESTA', 'APROBADA', 'EN_EJECUCION', 'TERMINADA', 'DESCARTADA')),
    creado_por text NOT NULL,
    creado_en timestamptz NOT NULL,
    actualizado_en timestamptz NOT NULL,
    CHECK (num_nonnulls(zona_id, id_zona_amenaza) = 1)
);
