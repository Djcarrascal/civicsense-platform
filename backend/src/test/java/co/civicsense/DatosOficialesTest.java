package co.civicsense;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.jdbc.core.JdbcTemplate;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.utility.DockerImageName;

/** Los datos que se entregan (data-pipeline/data/processed) cargan completos y con todos sus valores reconocidos. */
@SpringBootTest(properties = {"civicsense.seguridad.clave=clave-solo-para-pruebas", "civicsense.seguridad.jwt-secreto=secreto-solo-para-pruebas-de-32-caracteres"})
class DatosOficialesTest {
    @ServiceConnection
    static final PostgreSQLContainer BD = new PostgreSQLContainer(
            DockerImageName.parse("imresamu/postgis:17-3.5-alpine").asCompatibleSubstituteFor("postgres"));
    static { BD.start(); }

    @Autowired JdbcTemplate db;

    @Test
    void cargaCompletaConCifrasDelReto() {
        assertEquals(910, contar("SELECT count(*) FROM inmuebles"));
        assertEquals(1220, contar("SELECT count(*) FROM hogares"));
        assertEquals(4560, contar("SELECT sum(personas) FROM hogares"));
        assertEquals(14, contar("SELECT count(*) FROM zonas_amenaza"));
        assertEquals(35, contar("SELECT count(*) FROM zonas_amenaza_elementos"));
        assertEquals(12, contar("SELECT count(*) FROM zonas_amenaza WHERE umbral_lluvia_mm_h IS NOT NULL"));
        assertEquals(910, contar("SELECT count(DISTINCT id_inmueble) FROM evaluaciones_riesgo"));
    }

    @Test
    void ningunMaterialConocidoSeTrataComoDesconocido() {
        // Con alcantarillado y estado Bueno (7,5), el material desconocido aportaría 24 puntos.
        assertEquals(0, contar("""
                SELECT count(*) FROM evaluaciones_riesgo e JOIN inmuebles i USING (id_inmueble)
                WHERE i.material_predominante <> 'Sin dato' AND i.alcantarillado AND i.estado_estructural = 'Bueno' AND e.vulnerabilidad_fisica = 31.5"""));
    }

    private int contar(String sql) { return db.queryForObject(sql, Integer.class); }
}
