package co.civicsense.territorio;

import co.civicsense.comun.ErrorNegocio;
import co.civicsense.comun.GeoJson;
import co.civicsense.plan.Caso;
import co.civicsense.plan.ReglasMedida;
import co.civicsense.plan.SimuladorMedidas;
import co.civicsense.riesgo.NivelRiesgo;
import co.civicsense.territorio.RepositorioTerritorio.Filtro;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

@RestController
class TerritorioController {
    record Propuesta(String medida, String regla, int puntajeDespues) {}
    record Ficha(InmuebleRiesgo inmueble, Evaluacion principal, String calidad, List<String> advertencias, Propuesta propuesta) {}
    record Prioritario(int posicion, String id, String barrio, String localidad, int puntaje, NivelRiesgo nivel, String tipoAmenaza,
                       String idZona, int personas, int vulnerables, String factorDominante, String medida, String calidad) {}
    record Pagina(int total, List<Prioritario> elementos) {}
    record Estado(String origenDatos, String cargadoEn, int inmuebles) {}

    /** Orden reproducible: puntaje, luego población vulnerable, luego personas, luego identificador. */
    private static final Comparator<InmuebleRiesgo> PRIORIDAD = Comparator
            .comparingInt((InmuebleRiesgo i) -> i.principal().puntaje()).reversed()
            .thenComparing(Comparator.comparingInt(TerritorioController::vulnerables).reversed())
            .thenComparing(Comparator.comparingInt(InmuebleRiesgo::personas).reversed())
            .thenComparing(InmuebleRiesgo::id);

    private final RepositorioTerritorio repo;
    private final SimuladorMedidas simulador;
    private final JdbcClient db;
    private final JsonMapper json;

    TerritorioController(RepositorioTerritorio repo, SimuladorMedidas simulador, JdbcClient db, JsonMapper json) {
        this.repo = repo;
        this.simulador = simulador;
        this.db = db;
        this.json = json;
    }

    @GetMapping("/api/amenazas")
    Map<String, Object> amenazas() { return GeoJson.coleccion(repo.elementosAmenaza()); }

    @GetMapping("/api/inmuebles")
    Map<String, Object> inmuebles(Filtro filtro) {
        return GeoJson.coleccion(repo.buscar(filtro).stream().map(i -> {
            Evaluacion e = i.principal();
            Map<String, Object> p = new LinkedHashMap<>();
            p.put("barrio", i.barrio());
            p.put("localidad", i.localidad());
            p.put("puntaje", e.puntaje());
            p.put("nivel", e.nivel());
            p.put("amenazas", i.evaluaciones().stream().map(Evaluacion::tipoAmenaza).distinct().toList());
            p.put("zonas", i.evaluaciones().stream().map(Evaluacion::idZona).toList());
            p.put("personas", i.personas());
            p.put("calidad", i.calidad());
            return GeoJson.feature(i.id(), Map.of("type", "Point", "coordinates", new double[] {i.longitud(), i.latitud()}), p);
        }).toList());
    }

    @GetMapping("/api/inmuebles/{id}")
    Ficha inmueble(@PathVariable String id) {
        InmuebleRiesgo i = repo.porId(id).stream().findFirst().orElseThrow(() -> ErrorNegocio.noEncontrado("El inmueble " + id));
        Caso c = Caso.consolidado(i);
        var d = ReglasMedida.paraInmueble(c);
        return new Ficha(i, i.principal(), i.calidad(), i.advertencias(),
                new Propuesta(d.medida().name(), d.regla(), simulador.puntajeDespues(c, d.medida())));
    }

    @GetMapping("/api/prioridades/inmuebles")
    Pagina prioridades(Filtro filtro, @RequestParam(defaultValue = "50") int limite) {
        List<Prioritario> todos = prioritarios(filtro);
        return new Pagina(todos.size(), todos.stream().limit(Math.clamp(limite, 1, 1000)).toList());
    }

    /** Archivo de resultados que pide el reto: id_inmueble, puntaje, nivel y posición. */
    @GetMapping("/api/prioridades/inmuebles.csv")
    ResponseEntity<String> csv() {
        StringBuilder s = new StringBuilder("id_inmueble,puntaje,nivel,posicion\n");
        prioritarios(Filtro.NINGUNO).forEach(p -> s.append(p.id()).append(',').append(p.puntaje()).append(',')
                .append(p.nivel().name().toLowerCase()).append(',').append(p.posicion()).append('\n'));
        return ResponseEntity.ok().contentType(new MediaType("text", "csv", java.nio.charset.StandardCharsets.UTF_8))
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=resultados_riesgo.csv").body(s.toString());
    }

    private List<Prioritario> prioritarios(Filtro filtro) {
        List<InmuebleRiesgo> orden = repo.buscar(filtro).stream().sorted(PRIORIDAD).toList();
        return java.util.stream.IntStream.range(0, orden.size()).mapToObj(n -> {
            InmuebleRiesgo i = orden.get(n);
            Evaluacion e = i.principal();
            return new Prioritario(n + 1, i.id(), i.barrio(), i.localidad(), e.puntaje(), e.nivel(), e.tipoAmenaza(), e.idZona(), i.personas(),
                    vulnerables(i), e.detalle().dominante().name(), ReglasMedida.paraInmueble(Caso.consolidado(i)).medida().name(), i.calidad());
        }).toList();
    }

    private static int vulnerables(InmuebleRiesgo i) { return i.menores5() + i.adultosMayores() + i.discapacidad(); }

    @GetMapping("/api/eventos")
    Map<String, Object> eventos() {
        return GeoJson.coleccion(db.sql("SELECT * FROM eventos_historicos ORDER BY fecha").query((rs, n) -> GeoJson.feature(rs.getString("id_evento"),
                Map.of("type", "Point", "coordinates", new double[] {rs.getDouble("longitud"), rs.getDouble("latitud")}),
                Map.of("fecha", rs.getString("fecha"), "tipoAmenaza", rs.getString("tipo_amenaza"), "idZona", rs.getString("id_zona"),
                        "viviendasAfectadas", rs.getInt("viviendas_afectadas"), "personasAfectadas", rs.getInt("personas_afectadas")))).list());
    }

    record AlertaLluvia(String idZona, String zona, double umbralMmH, String estacion, double maximoMmH, String momento, int horasSobreUmbral, boolean supera) {}

    /** Simulación sobre la serie de septiembre de 2026; no es meteorología en tiempo real. El umbral es lluvia en una hora. */
    @GetMapping("/api/lluvia/simulacion")
    List<AlertaLluvia> lluvia() {
        return db.sql("""
                SELECT z.id_zona, z.nombre, z.umbral_lluvia_mm_h, s.nombre AS estacion, p.lluvia_mm, p.fecha_hora,
                       (SELECT count(*) FROM lluvia_horaria_sep2026 h WHERE h.id_estacion = s.id_estacion AND h.lluvia_mm >= z.umbral_lluvia_mm_h) AS horas
                FROM zonas_amenaza z
                JOIN LATERAL (SELECT ST_Centroid(ST_Union(geom)) AS c FROM zonas_amenaza_elementos e WHERE e.id_zona = z.id_zona) g ON true
                JOIN LATERAL (SELECT * FROM estaciones_lluvia t
                              ORDER BY (z.id_zona = ANY (string_to_array(replace(t.zonas_cubiertas, ' ', ''), ','))) DESC NULLS LAST,
                                       ST_Distance(ST_SetSRID(ST_MakePoint(t.longitud, t.latitud), 4326)::geography, g.c::geography) LIMIT 1) s ON true
                JOIN LATERAL (SELECT * FROM lluvia_horaria_sep2026 h WHERE h.id_estacion = s.id_estacion ORDER BY lluvia_mm DESC, fecha_hora LIMIT 1) p ON true
                WHERE z.umbral_lluvia_mm_h IS NOT NULL ORDER BY p.lluvia_mm / z.umbral_lluvia_mm_h DESC, z.id_zona""")
                .query((rs, n) -> new AlertaLluvia(rs.getString(1), rs.getString(2), rs.getDouble(3), rs.getString(4),
                        rs.getDouble(5), rs.getString(6), rs.getInt(7), rs.getInt(7) > 0)).list();
    }

    @GetMapping("/api/calidad")
    JsonNode calidad() {
        return json.readTree(db.sql("SELECT reporte::text FROM cargas_datos").query(String.class).single());
    }

    @GetMapping("/api/estado")
    Estado estado() {
        return db.sql("SELECT origen_datos, cargado_en, (SELECT count(*) FROM inmuebles) AS n FROM cargas_datos")
                .query((rs, n) -> new Estado(rs.getString(1), rs.getObject(2, java.time.OffsetDateTime.class).toString(), rs.getInt(3))).single();
    }
}
