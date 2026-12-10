-- Bases subidas por un funcionario. Solo se guardan los datos ya limpios, nunca el archivo original.
-- Al reemplazar una carga se borran sus datos y queda el registro de quién la aplicó y cuándo.
CREATE TABLE cargas_subidas (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    estado text NOT NULL CHECK (estado IN ('PREVIA', 'VIGENTE', 'REEMPLAZADA')),
    archivos jsonb NOT NULL,
    origen_datos text NOT NULL,
    reporte jsonb NOT NULL,
    comparacion jsonb NOT NULL,
    datos bytea,
    creado_por text NOT NULL,
    creado_en timestamptz NOT NULL DEFAULT now(),
    aplicado_en timestamptz,
    CHECK ((datos IS NULL) = (estado = 'REEMPLAZADA'))
);
CREATE UNIQUE INDEX cargas_subidas_una_vigente ON cargas_subidas (estado) WHERE estado = 'VIGENTE';
