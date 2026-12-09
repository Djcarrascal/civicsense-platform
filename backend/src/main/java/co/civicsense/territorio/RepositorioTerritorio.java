package co.civicsense.territorio;

import co.civicsense.riesgo.Factores;
import co.civicsense.riesgo.NivelRiesgo;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.locationtech.jts.geom.MultiPolygon;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** Consultas espaciales y de riesgo. PostGIS es la única fuente de verdad sobre qué cae dentro de una zona. */
@Repository
public class RepositorioTerritorio {
    public record Filtro(String localidad, String barrio, String zona, String amenaza, NivelRiesgo nivel) {
        public static final Filtro NINGUNO = new Filtro(null, null, null, null, null);
    }
    public record ZonaAmenaza(String id, String nombre, String tipoAmenaza, String localidad, Double umbralLluviaMm, double areaHa) {}
    public record CruceAmenaza(String idZona, String nombre, String tipoAmenaza, String nivelAmenaza, double areaHa) {}

    private static final String BASE = """
            SELECT i.*, coalesce(s.menores, 0) AS menores, coalesce(s.mayores, 0) AS mayores, coalesce(s.discapacidad, 0) AS discapacidad,
                   e.id_zona AS e_zona, z.nombre AS e_nombre, e.tipo_amenaza AS e_tipo, e.nivel_amenaza AS e_nivel_amenaza,
                   e.amenaza, e.vulnerabilidad_fisica, e.vulnerabilidad_social, e.exposicion, e.puntaje, e.nivel, e.detalle, e.metodologia
            FROM inmuebles i
            JOIN evaluaciones_riesgo e USING (id_inmueble)
            JOIN zonas_amenaza z ON z.id_zona = e.id_zona
            LEFT JOIN (SELECT id_inmueble, sum(menores_5) AS menores, sum(adultos_mayores) AS mayores, sum(personas_discapacidad) AS discapacidad
                       FROM hogares GROUP BY id_inmueble) s USING (id_inmueble)
            """;

    private final JdbcClient db;
    private final JsonMapper json;

    RepositorioTerritorio(JdbcClient db, JsonMapper json) {
        this.db = db;
        this.json = json;
    }

    public List<InmuebleRiesgo> buscar(Filtro f) {
        List<String> donde = new ArrayList<>();
        Map<String, Object> p = new HashMap<>();
        if (f.localidad() != null) { donde.add("i.localidad = :localidad"); p.put("localidad", f.localidad()); }
        if (f.barrio() != null) { donde.add("i.barrio = :barrio"); p.put("barrio", f.barrio()); }
        if (f.zona() != null) { donde.add("EXISTS (SELECT 1 FROM evaluaciones_riesgo x WHERE x.id_inmueble = i.id_inmueble AND x.id_zona = :zona)"); p.put("zona", f.zona()); }
        if (f.amenaza() != null) { donde.add("EXISTS (SELECT 1 FROM evaluaciones_riesgo x WHERE x.id_inmueble = i.id_inmueble AND x.tipo_amenaza = :amenaza)"); p.put("amenaza", f.amenaza()); }
        List<InmuebleRiesgo> r = consultar(donde.isEmpty() ? "" : "WHERE " + String.join(" AND ", donde), p);
        return f.nivel() == null ? r : r.stream().filter(i -> i.principal().nivel() == f.nivel()).toList();
    }

    public List<InmuebleRiesgo> porId(String id) {
        return consultar("WHERE i.id_inmueble = :id", Map.of("id", id));
    }

    /** Inmuebles únicos cubiertos por la geometría, borde incluido. */
    public List<InmuebleRiesgo> dentroDe(MultiPolygon g) {
        return consultar("WHERE ST_Covers(ST_GeomFromText(:wkt, 4326), i.geom)", Map.of("wkt", g.toText()));
    }

    /** Unión de varias zonas registradas: un inmueble en el solape aparece una sola vez. */
    public List<InmuebleRiesgo> enZonas(List<Long> ids) {
        return consultar("WHERE EXISTS (SELECT 1 FROM zonas zu WHERE zu.id IN (:ids) AND ST_Covers(zu.geom, i.geom))", Map.of("ids", ids));
    }

    private List<InmuebleRiesgo> consultar(String donde, Map<String, Object> p) {
        Map<String, InmuebleRiesgo> porId = new LinkedHashMap<>();
        db.sql(BASE + donde + " ORDER BY i.id_inmueble, e.puntaje DESC, e.id_zona").params(p).query((ResultSet rs) -> {
            String id = rs.getString("id_inmueble");
            InmuebleRiesgo i = porId.get(id);
            if (i == null) {
                i = inmueble(rs);
                porId.put(id, i);
            }
            i.evaluaciones().add(evaluacion(rs));
        });
        return List.copyOf(porId.values());
    }

    private static InmuebleRiesgo inmueble(ResultSet rs) throws SQLException {
        return new InmuebleRiesgo(rs.getString("id_inmueble"), rs.getString("barrio"), rs.getString("localidad"),
                rs.getDouble("longitud"), rs.getDouble("latitud"), rs.getString("uso"), rs.getString("ocupacion"),
                rs.getString("material_predominante"), rs.getString("estado_estructural"), rs.getObject("anio_construccion", Integer.class),
                rs.getObject("alcantarillado", Boolean.class), rs.getObject("fecha_ultima_visita", java.time.LocalDate.class),
                rs.getBoolean("coord_corregida"), rs.getBoolean("barrio_normalizado"), rs.getBoolean("estado_estructural_faltante"),
                rs.getBoolean("material_predominante_faltante"), rs.getBoolean("es_construccion_nueva_2026"), rs.getBoolean("sin_visita_tecnica"),
                rs.getInt("num_hogares"), rs.getInt("num_personas"), rs.getInt("menores"), rs.getInt("mayores"), rs.getInt("discapacidad"),
                new ArrayList<>());
    }

    private Evaluacion evaluacion(ResultSet rs) throws SQLException {
        return new Evaluacion(rs.getString("e_zona"), rs.getString("e_nombre"), rs.getString("e_tipo"), rs.getString("e_nivel_amenaza"),
                new Factores(rs.getDouble("amenaza"), rs.getDouble("vulnerabilidad_fisica"), rs.getDouble("vulnerabilidad_social"), rs.getDouble("exposicion")),
                rs.getInt("puntaje"), NivelRiesgo.valueOf(rs.getString("nivel")),
                json.readValue(rs.getString("detalle"), Evaluacion.Detalle.class), rs.getString("metodologia"));
    }

    public List<ZonaAmenaza> zonasAmenaza() {
        return db.sql("""
                SELECT z.*, (SELECT ST_Area(ST_Union(geom)::geography) / 10000 FROM zonas_amenaza_elementos e
                             WHERE e.id_zona = z.id_zona AND elemento = 'poligono') AS area_ha
                FROM zonas_amenaza z ORDER BY id_zona""")
                .query((rs, n) -> new ZonaAmenaza(rs.getString("id_zona"), rs.getString("nombre"), rs.getString("tipo_amenaza"),
                        rs.getString("localidad"), rs.getObject("umbral_lluvia_mm_24h", Double.class), redondear(rs.getDouble("area_ha")))).list();
    }

    public List<CruceAmenaza> amenazasQueCruzan(MultiPolygon g) {
        return db.sql("""
                SELECT z.id_zona, z.nombre, z.tipo_amenaza, e.nivel_amenaza,
                       ST_Area(ST_Intersection(e.geom, q.g)::geography) / 10000 AS area_ha
                FROM (SELECT ST_GeomFromText(:wkt, 4326) AS g) q
                JOIN zonas_amenaza_elementos e ON e.elemento = 'poligono' AND ST_Intersects(e.geom, q.g)
                JOIN zonas_amenaza z USING (id_zona)
                ORDER BY z.id_zona, e.nivel_amenaza""").param("wkt", g.toText())
                .query((rs, n) -> new CruceAmenaza(rs.getString(1), rs.getString(2), rs.getString(3), rs.getString(4), redondear(rs.getDouble(5)))).list();
    }

    public double areaHa(MultiPolygon g) {
        return redondear(db.sql("SELECT ST_Area(ST_GeomFromText(:wkt, 4326)::geography) / 10000").param("wkt", g.toText()).query(Double.class).single());
    }

    /** Elementos geográficos de amenaza con su geometría GeoJSON ya interpretada. */
    public List<Map<String, Object>> elementosAmenaza() {
        return db.sql("""
                SELECT e.id, e.elemento, e.nivel_amenaza, z.*, ST_AsGeoJSON(e.geom) AS g
                FROM zonas_amenaza_elementos e JOIN zonas_amenaza z USING (id_zona)
                ORDER BY e.elemento DESC, e.nivel_amenaza DESC, e.id""").query((rs, n) -> {
                    Map<String, Object> p = new LinkedHashMap<>();
                    p.put("idZona", rs.getString("id_zona"));
                    p.put("nombre", rs.getString("nombre"));
                    p.put("tipoAmenaza", rs.getString("tipo_amenaza"));
                    p.put("localidad", rs.getString("localidad"));
                    p.put("elemento", rs.getString("elemento"));
                    p.put("nivelAmenaza", rs.getString("nivel_amenaza"));
                    p.put("fuente", rs.getString("fuente"));
                    return co.civicsense.comun.GeoJson.feature(rs.getLong("id"), json.readValue(rs.getString("g"), JsonNode.class), p);
                }).list();
    }

    public static double redondear(double v) { return Math.round(v * 100) / 100.0; }
}
