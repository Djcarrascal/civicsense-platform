-- El sample oficial define el umbral como lluvia en una hora, no acumulada en 24 horas.
ALTER TABLE zonas_amenaza RENAME COLUMN umbral_lluvia_mm_24h TO umbral_lluvia_mm_h;
