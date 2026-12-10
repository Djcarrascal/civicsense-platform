CREATE TABLE usuarios (
    usuario varchar(120) PRIMARY KEY,
    clave_hash text NOT NULL,
    rol text NOT NULL CHECK (rol IN ('ADMIN', 'INSPECTOR', 'CIUDADANO')),
    version bigint NOT NULL DEFAULT 1
);

CREATE TABLE usuarios_historial (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    usuario varchar(120) NOT NULL REFERENCES usuarios,
    actor varchar(120) NOT NULL REFERENCES usuarios,
    rol_anterior text,
    rol text NOT NULL,
    fecha timestamptz NOT NULL DEFAULT now()
);

-- El nombre anterior de las visitas sigue siendo válido al migrar la cuenta configurada.
ALTER TABLE inspecciones_historial ADD COLUMN inspector text;
