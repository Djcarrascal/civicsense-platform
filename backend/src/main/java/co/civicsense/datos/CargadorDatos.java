package co.civicsense.datos;

import co.civicsense.riesgo.CalculadoraFactores;
import co.civicsense.riesgo.CalculadoraFactores.Calculo;
import co.civicsense.riesgo.CalculadoraFactores.Sitio;
import co.civicsense.riesgo.MotorRiesgo;
import java.io.BufferedReader;
import java.io.IOException;
import java.io.Reader;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import org.postgresql.PGConnection;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.jdbc.core.ConnectionCallback;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Carga los CSV ya limpios del ETL y evalúa el riesgo, todo en una transacción.
 * Es idempotente: solo recarga si cambian los archivos, la metodología o los pesos,
 * y nunca toca las zonas ni intervenciones registradas por personas usuarias.
 */
@Component
class CargadorDatos implements ApplicationRunner {
    private static final Logger log = LoggerFactory.getLogger(CargadorDatos.class);
    private static final List<String> TABLAS = List.of("inmuebles", "hogares", "eventos_historicos", "estaciones_lluvia",
            "lluvia_horaria_sep2026", "costos_referencia");

    /**
     * Un par por cada amenaza que alcanza al inmueble: la declarada en la fuente y, además,
     * cualquier polígono de otra zona que lo cubra (ST_Covers incluye el borde).
     * Los contornos provisionales no tienen nivel de amenaza y por eso no cuentan.
     */
    private static final String PARES = """
            WITH pares AS (
                SELECT id_inmueble, id_zona, tipo_amenaza, nivel_amenaza, distancia_cauce_m, distancia_vegetacion_m FROM inmuebles
                UNION ALL
                SELECT i.id_inmueble, z.id_zona, z.tipo_amenaza,
                       CASE WHEN bool_or(e.nivel_amenaza = 'alta') THEN 'alta' ELSE 'media' END,
                       (SELECT min(ST_Distance(c.geom::geography, i.geom::geography))
                          FROM zonas_amenaza_elementos c WHERE c.id_zona = z.id_zona AND c.elemento = 'cauce'),
                       NULL
                FROM inmuebles i
                JOIN zonas_amenaza_elementos e ON e.elemento = 'poligono' AND e.nivel_amenaza IS NOT NULL AND ST_Covers(e.geom, i.geom)
                JOIN zonas_amenaza z ON z.id_zona = e.id_zona AND z.id_zona <> i.id_zona
                GROUP BY i.id_inmueble, i.geom, z.id_zona, z.tipo_amenaza
            ), social AS (
                SELECT id_inmueble, count(*) AS hogares, sum(personas) AS personas, sum(menores_5) AS menores,
                       sum(adultos_mayores) AS mayores, sum(personas_discapacidad) AS discapacidad,
                       avg(CASE grupo_sisben WHEN 'A' THEN 95 WHEN 'B' THEN 70 WHEN 'C' THEN 40 WHEN 'D' THEN 15 ELSE 60 END) AS sisben
                FROM hogares GROUP BY id_inmueble
            )
            SELECT p.*, i.pendiente_pct, i.muro_contencion, i.eventos_previos, i.material_predominante, i.estado_estructural,
                   i.alcantarillado, coalesce(s.hogares, 0) AS hogares, coalesce(s.personas, 0) AS personas,
                   coalesce(s.menores, 0) AS menores, coalesce(s.mayores, 0) AS mayores, coalesce(s.discapacidad, 0) AS discapacidad,
                   s.sisben::float8 AS sisben
            FROM pares p JOIN inmuebles i USING (id_inmueble) LEFT JOIN social s USING (id_inmueble)
            """;

    private final JdbcTemplate jdbc;
    private final TransactionTemplate tx;
    private final MotorRiesgo motor;
    private final JsonMapper json;
    private final Path dir;

    CargadorDatos(JdbcTemplate jdbc, TransactionTemplate tx, MotorRiesgo motor, JsonMapper json,
                  @Value("${civicsense.datos-dir}") String dir) {
        this.jdbc = jdbc;
        this.tx = tx;
        this.motor = motor;
        this.json = json;
        this.dir = Path.of(dir); // String: el conversor de Spring no admite rutas relativas con ".."
    }

    @Override
    public void run(ApplicationArguments args) {
        cargar();
    }

    /** @return true si hubo recarga */
    boolean cargar() {
        String huella = huella();
        if (jdbc.queryForList("SELECT huella FROM cargas_datos", String.class).contains(huella)) {
            log.info("Datos sin cambios; se conserva la carga existente");
            return false;
        }
        tx.executeWithoutResult(t -> {
            jdbc.execute("TRUNCATE evaluaciones_riesgo, zonas_amenaza_elementos, zonas_amenaza, cargas_datos, " + String.join(", ", TABLAS));
            TABLAS.forEach(this::copiar);
            cargarZonas();
            int n = evaluar();
            JsonNode reporte = json.readTree(leer("reporte_calidad.json"));
            jdbc.update("INSERT INTO cargas_datos (id, huella, origen_datos, reporte) VALUES (1, ?, ?, ?::jsonb)",
                    huella, reporte.path("origen_datos").asString("desconocido"), reporte.toString());
            log.info("Datos cargados desde {}; {} evaluaciones de riesgo", dir, n);
        });
        return true;
    }

    private void copiar(String tabla) {
        Path archivo = dir.resolve(tabla + ".csv");
        try (BufferedReader r = Files.newBufferedReader(archivo)) {
            String cabecera = r.readLine();
            if (cabecera == null || !cabecera.matches("[a-z0-9_]+(,[a-z0-9_]+)*")) {
                throw new IllegalStateException("Cabecera inesperada en " + archivo);
            }
            jdbc.execute((ConnectionCallback<Long>) c -> copyIn(c.unwrap(PGConnection.class),
                    "COPY " + tabla + " (" + cabecera + ") FROM STDIN WITH (FORMAT csv)", r));
        } catch (IOException e) {
            throw new UncheckedIOException("No se pudo leer " + archivo, e);
        }
    }

    private static long copyIn(PGConnection c, String sql, Reader r) throws java.sql.SQLException {
        try {
            return c.getCopyAPI().copyIn(sql, r);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    private void cargarZonas() {
        for (JsonNode f : json.readTree(leer("zonas_amenaza.geojson")).path("features")) {
            JsonNode p = f.path("properties");
            String id = p.path("id_zona").asString();
            JsonNode umbral = p.path("umbral_lluvia_mm_h");
            jdbc.update("INSERT INTO zonas_amenaza VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING", id, p.path("nombre").asString(),
                    p.path("tipo_amenaza").asString(), p.path("localidad").asString(), umbral.isNumber() ? umbral.asDouble() : null,
                    p.path("fuente").asString("desconocida"));
            JsonNode nivel = p.path("nivel_amenaza");
            jdbc.update("INSERT INTO zonas_amenaza_elementos (id_zona, elemento, nivel_amenaza, geom) VALUES (?, ?, ?, ST_SetSRID(ST_GeomFromGeoJSON(?), 4326))",
                    id, p.path("elemento").asString(), nivel.isString() ? nivel.asString() : null, f.path("geometry").toString());
        }
    }

    private int evaluar() {
        List<Object[]> filas = jdbc.query(PARES, (rs, i) -> {
            Calculo c = CalculadoraFactores.calcular(new Sitio(rs.getString("tipo_amenaza"), rs.getString("nivel_amenaza"),
                    rs.getObject("distancia_cauce_m", Double.class), rs.getObject("distancia_vegetacion_m", Double.class),
                    rs.getObject("pendiente_pct", Double.class), rs.getObject("muro_contencion", Boolean.class), rs.getInt("eventos_previos"),
                    rs.getString("material_predominante"), rs.getString("estado_estructural"), rs.getObject("alcantarillado", Boolean.class),
                    rs.getInt("hogares"), rs.getInt("personas"), rs.getInt("menores"), rs.getInt("mayores"), rs.getInt("discapacidad"),
                    rs.getObject("sisben", Double.class)));
            var f = c.factores();
            var r = motor.evaluar(f);
            return new Object[] {rs.getString("id_inmueble"), rs.getString("id_zona"), rs.getString("tipo_amenaza"), rs.getString("nivel_amenaza"),
                    f.amenaza(), f.vulnerabilidadFisica(), f.vulnerabilidadSocial(), f.exposicion(), r.puntaje(), r.nivel().name(),
                    json.writeValueAsString(Map.of("aportes", r.aportes(), "dominante", r.dominante(), "variables", c.detalle())),
                    MotorRiesgo.METODOLOGIA};
        });
        jdbc.batchUpdate("INSERT INTO evaluaciones_riesgo VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?::jsonb, ?)", filas);
        return filas.size();
    }

    private String leer(String nombre) {
        try {
            return Files.readString(dir.resolve(nombre));
        } catch (IOException e) {
            throw new UncheckedIOException("No se pudo leer " + dir.resolve(nombre), e);
        }
    }

    private String huella() {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            for (String t : TABLAS) md.update(Files.readAllBytes(dir.resolve(t + ".csv")));
            md.update(leer("zonas_amenaza.geojson").getBytes());
            md.update(leer("reporte_calidad.json").getBytes());
            md.update((MotorRiesgo.METODOLOGIA + motor.pesos()).getBytes());
            return HexFormat.of().formatHex(md.digest());
        } catch (IOException e) {
            throw new UncheckedIOException("Faltan datos procesados en " + dir.toAbsolutePath() + "; ejecuta el ETL", e);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
