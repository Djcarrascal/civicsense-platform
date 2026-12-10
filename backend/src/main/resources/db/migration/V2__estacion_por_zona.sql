-- Zonas que cubre cada estación según la fuente; si falta, se usa la estación más cercana.
ALTER TABLE estaciones_lluvia ADD COLUMN zonas_cubiertas text;
