CREATE TABLE inspecciones (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    inmueble text NOT NULL,
    inspector text NOT NULL,
    prioridad text NOT NULL CHECK (prioridad IN ('ALTA', 'MEDIA', 'BAJA')),
    estado text NOT NULL CHECK (estado IN ('ASIGNADA', 'EN_PROGRESO', 'EN_REVISION', 'VALIDADA')),
    hallazgos text,
    estado_estructural text,
    creada_en timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX inspecciones_asignadas ON inspecciones (inspector, estado);

CREATE TABLE inspecciones_historial (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    inspeccion bigint NOT NULL REFERENCES inspecciones,
    actor text NOT NULL,
    estado text NOT NULL,
    fecha timestamptz NOT NULL DEFAULT now()
);
