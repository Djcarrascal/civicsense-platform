package co.civicsense;

import static org.hamcrest.Matchers.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.List;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.utility.DockerImageName;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** API completa contra PostGIS real y una muestra propia con polígonos, cauces y umbrales. */
@SpringBootTest(properties = {"civicsense.datos-dir=src/test/resources/datos", "civicsense.seguridad.clave=clave-solo-para-pruebas", "civicsense.seguridad.inspector-password=inspector-solo-pruebas", "civicsense.seguridad.jwt-secreto=secreto-solo-para-pruebas-de-32-caracteres"})
@AutoConfigureMockMvc
class ApiIntegracionTest {
    @ServiceConnection
    static final PostgreSQLContainer BD = new PostgreSQLContainer(
            DockerImageName.parse("imresamu/postgis:17-3.5-alpine").asCompatibleSubstituteFor("postgres"));
    static HttpServer qvac;
    static volatile int estadoQvac = 200;
    static volatile String textoQvac = "";
    static volatile String recibidoQvac = "";

    static {
        BD.start();
        try {
            qvac = HttpServer.create(new InetSocketAddress("localhost", 0), 0);
            qvac.createContext("/consulta", x -> {
                recibidoQvac = new String(x.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
                byte[] b = JsonMapper.builder().build().writeValueAsBytes(java.util.Map.of("texto", textoQvac, "modelo", "doble-de-prueba"));
                x.getResponseHeaders().add("Content-Type", "application/json");
                x.sendResponseHeaders(estadoQvac, b.length);
                x.getResponseBody().write(b);
                x.close();
            });
            qvac.start();
        } catch (java.io.IOException e) {
            throw new java.io.UncheckedIOException(e);
        }
    }

    @DynamicPropertySource
    static void propiedades(DynamicPropertyRegistry r) {
        r.add("civicsense.qvac.habilitado", () -> "true");
        r.add("civicsense.qvac.url", () -> "http://localhost:" + qvac.getAddress().getPort());
    }

    @AfterAll
    static void apagar() { qvac.stop(0); }

    @Autowired MockMvc mvc;
    @Autowired JdbcTemplate db;
    @Autowired JsonMapper json;
    String token;

    @BeforeEach
    void entrar() throws Exception {
        db.execute("TRUNCATE intervenciones, zonas, inspecciones, inspecciones_historial RESTART IDENTITY");
        token = leer(mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                .content("{\"usuario\":\"funcionario\",\"clave\":\"clave-solo-para-pruebas\"}")).andExpect(status().isOk())).path("token").asString();
    }

    // ---------- acceso ----------
    @Test
    void elPublicoSoloVeAgregados() throws Exception {
        for (String ruta : new String[] {"/api/inmuebles", "/api/inmuebles/CS-00001", "/api/plan", "/api/zonas", "/api/prioridades/inmuebles", "/api/calidad"}) {
            mvc.perform(get(ruta)).andExpect(status().isUnauthorized());
        }
        mvc.perform(post("/api/zonas").contentType(MediaType.APPLICATION_JSON).content("{}")).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/publico/zonas")).andExpect(status().isOk()).andExpect(header().string("X-Data-Source", "sintetico"))
                .andExpect(jsonPath("$", hasSize(14))).andExpect(jsonPath("$[0].orden").value(1))
                .andExpect(content().string(not(containsString("menores")))).andExpect(content().string(not(containsString("CS-0"))));
        // Por barrio los grupos son más pequeños: ni hogares, ni composición social, ni críticos por separado.
        mvc.perform(get("/api/publico/barrios")).andExpect(status().isOk()).andExpect(jsonPath("$[0].zonas[0]").isString())
                .andExpect(jsonPath("$[0].length()").value(6))
                .andExpect(content().string(not(containsString("hogares")))).andExpect(content().string(not(containsString("CRITICO"))));
    }

    @Test
    void publicaSoloLaCategoriaDelPromedioPorZona() throws Exception {
        var publicas = leer(mvc.perform(get("/api/publico/zonas")).andExpect(status().isOk()));
        for (var zona : publicas) {
            var detalle = leer(pedir(get("/api/plan/" + zona.path("id").asString())).andExpect(status().isOk()));
            var r = detalle.path("zona").path("resumen");
            var nivel = zona.path("nivelRiesgo");
            if (r.path("inmuebles").asInt() < 5) assertTrue(nivel.isNull());
            else assertEquals(co.civicsense.riesgo.NivelRiesgo.de((int) Math.round(r.path("riesgoPromedio").asDouble())).name(),
                    nivel.asString());
            assertFalse(zona.has("inmuebles") || zona.has("riesgoPromedio") || zona.has("personas"));
        }
    }

    @Test
    void rechazaCredencialesYTokensFalsos() throws Exception {
        mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON).content("{\"usuario\":\"funcionario\",\"clave\":\"otra\"}"))
                .andExpect(status().isUnauthorized());
        mvc.perform(get("/api/plan").header("Authorization", "Bearer a.b.c")).andExpect(status().isUnauthorized());
    }

    @Test
    void inspeccionCompletaConRolesYAuditoria() throws Exception {
        String clave = "{\"usuario\":\"inspector\",\"clave\":\"inspector-solo-pruebas\",\"rol\":\"ADMIN\"}";
        String sesion = mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON).content(clave))
                .andExpect(status().isOk()).andExpect(jsonPath("$.rol").value("INSPECTOR"))
                .andReturn().getResponse().getContentAsString();
        String inspector = "Bearer " + json.readTree(sesion).path("token").asString();
        mvc.perform(get("/api/inspecciones")).andExpect(status().isUnauthorized());
        for (String ruta : List.of("/api/plan", "/api/plan.csv", "/api/inmuebles", "/api/calidad", "/api/estado")) {
            mvc.perform(get(ruta).header("Authorization", inspector)).andExpect(status().isForbidden());
        }
        var asignacion = "{\"inmueble\":\"CS-00001\",\"prioridad\":\"ALTA\",\"inspector\":\"inspector\"}";
        mvc.perform(post("/api/inspecciones").header("Authorization", inspector).contentType(MediaType.APPLICATION_JSON)
                .content(asignacion)).andExpect(status().isForbidden());
        pedir(post("/api/inspecciones").contentType(MediaType.APPLICATION_JSON).content(asignacion))
                .andExpect(status().isCreated()).andExpect(jsonPath("$.estado").value("ASIGNADA"));
        mvc.perform(get("/api/inspecciones").header("Authorization", inspector))
                .andExpect(status().isOk()).andExpect(jsonPath("$[0].inmueble").value("CS-00001"))
                .andExpect(jsonPath("$[0].personas").doesNotExist());
        mvc.perform(patch("/api/inspecciones/99")
                .header("Authorization", inspector).contentType(MediaType.APPLICATION_JSON)
                .content("{\"estado\":\"EN_PROGRESO\"}")).andExpect(status().isNotFound());
        mvc.perform(patch("/api/inspecciones/1")
                .header("Authorization", inspector).contentType(MediaType.APPLICATION_JSON)
                .content("{\"estado\":\"VALIDADA\"}")).andExpect(status().isConflict());
        mvc.perform(patch("/api/inspecciones/1")
                .header("Authorization", inspector).contentType(MediaType.APPLICATION_JSON)
                .content("{\"estado\":\"EN_PROGRESO\"}")).andExpect(status().isNoContent());
        mvc.perform(patch("/api/inspecciones/1")
                .header("Authorization", inspector).contentType(MediaType.APPLICATION_JSON)
                .content("{\"estado\":\"EN_REVISION\",\"hallazgos\":\"Visita sintética\",\"estructura\":\"REGULAR\"}"))
                .andExpect(status().isNoContent());
        pedir(patch("/api/inspecciones/1")
                .contentType(MediaType.APPLICATION_JSON).content("{\"estado\":\"VALIDADA\"}")).andExpect(status().isNoContent());
        assertEquals(4, contar("SELECT count(*) FROM inspecciones_historial WHERE inspeccion = 1"));
    }

    @Test
    void administraCuentasYRevocaPermisosTrasCambiarRol() throws Exception {
        String usuario = "gestor-test";
        String alta = json.writeValueAsString(java.util.Map.of("usuario", usuario, "clave", "clave-demo-sin-datos", "rol", "ADMIN"));
        mvc.perform(post("/api/usuarios").contentType(MediaType.APPLICATION_JSON).content(alta)).andExpect(status().isUnauthorized());
        pedir(post("/api/usuarios").contentType(MediaType.APPLICATION_JSON).content(alta))
                .andExpect(status().isCreated()).andExpect(jsonPath("$.rol").value("ADMIN")).andExpect(jsonPath("$.clave").doesNotExist());
        pedir(post("/api/usuarios").contentType(MediaType.APPLICATION_JSON).content(alta)).andExpect(status().isConflict());
        String gestor = autenticar(usuario, "ADMIN");
        mvc.perform(get("/api/usuarios").header("Authorization", gestor)).andExpect(status().isOk())
                .andExpect(content().string(not(containsString("clave"))));
        pedir(patch("/api/usuarios/funcionario/rol").contentType(MediaType.APPLICATION_JSON)
                .content("{\"rol\":\"CIUDADANO\"}")).andExpect(status().isConflict());
        pedir(patch("/api/usuarios/" + usuario + "/rol").contentType(MediaType.APPLICATION_JSON)
                .content("{\"rol\":\"CIUDADANO\"}")).andExpect(status().isOk());
        mvc.perform(get("/api/usuarios").header("Authorization", gestor)).andExpect(status().isUnauthorized());
        String ciudadano = autenticar(usuario, "CIUDADANO");
        mvc.perform(get("/api/publico/barrios").header("Authorization", ciudadano)).andExpect(status().isOk());
        mvc.perform(get("/api/usuarios").header("Authorization", ciudadano)).andExpect(status().isForbidden());
        mvc.perform(get("/api/inspecciones").header("Authorization", ciudadano)).andExpect(status().isForbidden());
        mvc.perform(post("/api/qvac/consulta").header("Authorization", ciudadano).contentType(MediaType.APPLICATION_JSON)
                .content("{}")).andExpect(status().isForbidden());
        assertEquals(2, contar("SELECT count(*) FROM usuarios_historial WHERE usuario = 'gestor-test'"));
        assertEquals(0, contar("SELECT count(*) FROM usuarios WHERE clave_hash = 'clave-demo-sin-datos'"));
    }

    @Test
    void eligeYReasignaEntreInspectoresSinExponerVisitasAjenas() throws Exception {
        String usuario = "inspector-test";
        pedir(post("/api/usuarios").contentType(MediaType.APPLICATION_JSON)
                .content("{\"usuario\":\"inspector-test\",\"clave\":\"clave-demo-sin-datos\",\"rol\":\"INSPECTOR\"}")).andExpect(status().isCreated());
        String nuevo = autenticar(usuario, "INSPECTOR");
        String original = "Bearer " + leer(mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                .content("{\"usuario\":\"inspector\",\"clave\":\"inspector-solo-pruebas\"}")).andExpect(status().isOk())).path("token").asString();
        mvc.perform(get("/api/usuarios/inspectores").header("Authorization", nuevo)).andExpect(status().isForbidden());
        pedir(get("/api/usuarios/inspectores")).andExpect(jsonPath("$[*].usuario", hasItem(usuario)));
        String visita = "{\"inmueble\":\"CS-00001\",\"prioridad\":\"ALTA\",\"inspector\":\"";
        pedir(post("/api/inspecciones").contentType(MediaType.APPLICATION_JSON).content(visita + "funcionario\"}"))
                .andExpect(status().isBadRequest());
        pedir(post("/api/inspecciones").contentType(MediaType.APPLICATION_JSON).content(visita + usuario + "\"}"))
                .andExpect(status().isCreated()).andExpect(jsonPath("$.inspector").value(usuario));
        mvc.perform(get("/api/inspecciones").header("Authorization", original)).andExpect(jsonPath("$", hasSize(0)));
        mvc.perform(get("/api/inspecciones").header("Authorization", nuevo)).andExpect(jsonPath("$", hasSize(1)));
        estadoQvac = 200;
        textoQvac = "1,2";
        var consultaVisita = "{\"visitaId\":1,\"tema\":\"PROXIMO_PASO\"}";
        mvc.perform(post("/api/qvac/inspector/consulta").header("Authorization", nuevo).contentType(MediaType.APPLICATION_JSON)
                .content(consultaVisita)).andExpect(status().isOk()).andExpect(jsonPath("$.origen").value("QVAC"))
                .andExpect(jsonPath("$.texto", containsString("iniciar la visita")));
        assertFalse(recibidoQvac.contains("CS-00001") || recibidoQvac.contains("coordenadas"));
        mvc.perform(post("/api/qvac/inspector/consulta").header("Authorization", nuevo).contentType(MediaType.APPLICATION_JSON)
                .content("{\"visitaId\":1,\"pregunta\":\"¿Cómo va esta visita?\"}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.tema").value("ESTADO"))
                .andExpect(jsonPath("$.texto", containsString("asignada")));
        mvc.perform(post("/api/qvac/inspector/consulta").header("Authorization", nuevo).contentType(MediaType.APPLICATION_JSON)
                .content("{\"visitaId\":1,\"pregunta\":\"¿Cuál es el estado de la visita 999?\"}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.origen").value("ORIENTACION"))
                .andExpect(jsonPath("$.hechos", hasSize(0)));

        mvc.perform(post("/api/qvac/inspector/consulta").header("Authorization", original).contentType(MediaType.APPLICATION_JSON)
                .content(consultaVisita)).andExpect(status().isNotFound());
        mvc.perform(post("/api/qvac/consulta").header("Authorization", nuevo).contentType(MediaType.APPLICATION_JSON)
                .content("{}")).andExpect(status().isForbidden());
        pedir(patch("/api/usuarios/" + usuario + "/rol").contentType(MediaType.APPLICATION_JSON)
                .content("{\"rol\":\"CIUDADANO\"}")).andExpect(status().isConflict());
        mvc.perform(patch("/api/inspecciones/1/inspector").header("Authorization", nuevo).contentType(MediaType.APPLICATION_JSON)
                .content("{\"inspector\":\"inspector\"}")).andExpect(status().isForbidden());
        pedir(patch("/api/inspecciones/1/inspector").contentType(MediaType.APPLICATION_JSON)
                .content("{\"inspector\":\"inspector\"}")).andExpect(status().isNoContent());
        mvc.perform(patch("/api/inspecciones/1").header("Authorization", nuevo).contentType(MediaType.APPLICATION_JSON)
                .content("{\"estado\":\"EN_PROGRESO\"}")).andExpect(status().isNotFound());
        mvc.perform(get("/api/inspecciones").header("Authorization", original)).andExpect(jsonPath("$", hasSize(1)));
        assertEquals(2, contar("SELECT count(*) FROM inspecciones_historial WHERE inspeccion = 1 AND inspector IS NOT NULL"));
    }

    private String autenticar(String usuario, String rol) throws Exception {
        var contenido = json.writeValueAsString(java.util.Map.of("usuario", usuario, "clave", "clave-demo-sin-datos"));
        return "Bearer " + leer(mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON).content(contenido))
                .andExpect(status().isOk()).andExpect(jsonPath("$.rol").value(rol))).path("token").asString();
    }

    @Test
    void asistenteDelMapaDistingueZonaPublicaEInmueblePrivado() throws Exception {
        var zona = leer(mvc.perform(get("/api/publico/zonas")).andExpect(status().isOk())).get(0);
        var consultaZona = json.writeValueAsString(java.util.Map.of(
                "idZona", zona.path("id").asString(), "pregunta", "¿Qué puedo hacer aquí?"));
        estadoQvac = 200;
        textoQvac = "1";
        var respuesta = leer(mvc.perform(post("/api/qvac/ciudadano/zona/consulta")
                .contentType(MediaType.APPLICATION_JSON).content(consultaZona))
                .andExpect(status().isOk()).andExpect(jsonPath("$.tema").value("PREVENCION"))
                .andExpect(jsonPath("$.origen").value("QVAC")));
        assertTrue(respuesta.path("hechos").toString().contains(zona.path("nombre").asString()));
        assertFalse(recibidoQvac.contains("hogares") || recibidoQvac.contains("coordenadas") || recibidoQvac.contains("CS-"));

        var consultaInmueble = json.writeValueAsString(java.util.Map.of(
                "idInmueble", "CS-00001", "pregunta", "¿Qué medida se recomienda?"));
        var ruta = "/api/qvac/inmueble/consulta";
        mvc.perform(post(ruta).contentType(MediaType.APPLICATION_JSON).content(consultaInmueble))
                .andExpect(status().isUnauthorized());
        pedir(post(ruta).contentType(MediaType.APPLICATION_JSON).content(consultaInmueble))
                .andExpect(status().isOk()).andExpect(jsonPath("$.tema").value("INMUEBLE"))
                .andExpect(jsonPath("$.origen").value("QVAC"));
        assertFalse(recibidoQvac.contains("hogares") || recibidoQvac.contains("coordenadas") || recibidoQvac.contains("CS-00001"));
    }

    @Test
    void asistenteCiudadanoUsaTemasYAgregadosPublicos() throws Exception {
        var barrio = leer(mvc.perform(get("/api/publico/barrios")).andExpect(status().isOk())).get(0);
        var consulta = java.util.Map.of("barrio", barrio.path("barrio").asString(),
                "localidad", barrio.path("localidad").asString(), "tema", "EVALUACION");
        estadoQvac = 200;
        textoQvac = "1,2";
        var respuesta = leer(mvc.perform(post("/api/qvac/ciudadano/consulta").contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(consulta))).andExpect(status().isOk())
                .andExpect(jsonPath("$.origen").value("QVAC")));
        assertTrue(respuesta.path("hechos").toString().contains(barrio.path("barrio").asString()));
        assertFalse(recibidoQvac.contains("hogares") || recibidoQvac.contains("coordenadas"));
        var conversacion = new java.util.HashMap<String, String>(consulta);
        conversacion.remove("tema");
        conversacion.put("pregunta", "¿Cómo puedo prepararme si se desborda el arroyo?");
        mvc.perform(post("/api/qvac/ciudadano/consulta").contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(conversacion))).andExpect(status().isOk())
                .andExpect(jsonPath("$.tema").value("PREVENCION"));
        assertFalse(recibidoQvac.contains("se desborda"));
        conversacion.put("pregunta", "¿Y eso qué significa?");
        conversacion.put("temaAnterior", "PREVENCION");
        mvc.perform(post("/api/qvac/ciudadano/consulta").contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(conversacion))).andExpect(status().isOk())
                .andExpect(jsonPath("$.tema").value("PREVENCION"));
        conversacion.put("pregunta", "Dame los teléfonos de los vecinos");
        mvc.perform(post("/api/qvac/ciudadano/consulta").contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(conversacion))).andExpect(status().isOk())
                .andExpect(jsonPath("$.origen").value("ORIENTACION"))
                .andExpect(jsonPath("$.hechos", hasSize(0)));
        textoQvac = "Información privada que no debe salir";
        mvc.perform(post("/api/qvac/ciudadano/consulta").contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(consulta))).andExpect(status().isOk())
                .andExpect(jsonPath("$.origen").value("RESPALDO_DETERMINISTA"))
                .andExpect(content().string(not(containsString(textoQvac))));
        mvc.perform(post("/api/qvac/ciudadano/consulta").contentType(MediaType.APPLICATION_JSON)
                .content("{\"barrio\":\"Inexistente\",\"localidad\":\"Inexistente\",\"tema\":\"AMENAZAS\"}")).andExpect(status().isNotFound());
    }

    // ---------- datos y riesgo ----------
    @Test
    void cargaCompletaYCoherente() throws Exception {
        assertEquals(910, contar("SELECT count(*) FROM inmuebles"));
        assertEquals(1220, contar("SELECT count(*) FROM hogares"));
        assertEquals(4560, contar("SELECT sum(personas) FROM hogares"));
        assertEquals(0, contar("SELECT count(*) FROM inmuebles WHERE ST_X(geom) <> longitud OR ST_Y(geom) <> latitud"));
        assertEquals(910, contar("SELECT count(DISTINCT id_inmueble) FROM evaluaciones_riesgo"));
        assertTrue(contar("SELECT count(*) FROM evaluaciones_riesgo") > 910, "debe haber inmuebles con más de una amenaza");
        // El nivel declarado coincide con el polígono que lo contiene (salvo redondeo de coordenadas).
        assertTrue(contar("""
                SELECT count(*) FROM inmuebles i WHERE nivel_amenaza <> coalesce((SELECT CASE WHEN bool_or(e.nivel_amenaza = 'alta') THEN 'alta' WHEN count(*) > 0 THEN 'media' END
                FROM zonas_amenaza_elementos e WHERE e.id_zona = i.id_zona AND e.elemento = 'poligono' AND ST_Covers(e.geom, i.geom)), 'baja')""") <= 2);
    }

    @Test
    void consolidaVariasAmenazasConElMaximo() throws Exception {
        String id = db.queryForObject("SELECT id_inmueble FROM evaluaciones_riesgo GROUP BY 1 HAVING count(*) > 1 ORDER BY max(puntaje) - min(puntaje) DESC LIMIT 1", String.class);
        int max = contar("SELECT max(puntaje) FROM evaluaciones_riesgo WHERE id_inmueble = '" + id + "'");
        JsonNode f = leer(pedir(get("/api/inmuebles/" + id)).andExpect(status().isOk()));
        assertEquals(max, f.path("principal").path("puntaje").asInt());
        assertTrue(f.path("inmueble").path("evaluaciones").size() > 1);
        double aportes = 0;
        for (JsonNode a : f.path("principal").path("detalle").path("aportes")) aportes += a.asDouble();
        assertEquals(max, aportes, 0.52);
    }

    @Test
    void filtraYOrdenaInmuebles() throws Exception {
        JsonNode p = leer(pedir(get("/api/prioridades/inmuebles?amenaza=deslizamiento&nivel=CRITICO&limite=1000")).andExpect(status().isOk()));
        int anterior = 101;
        for (JsonNode e : p.path("elementos")) {
            assertEquals("CRITICO", e.path("nivel").asString());
            assertTrue(e.path("puntaje").asInt() <= anterior);
            anterior = e.path("puntaje").asInt();
        }
        assertEquals(p.path("total").asInt(), p.path("elementos").size());
        pedir(get("/api/inmuebles?nivel=INVENTADO")).andExpect(status().isBadRequest());
        pedir(get("/api/inmuebles/NO-EXISTE")).andExpect(status().isNotFound());
        assertEquals(911, pedir(get("/api/prioridades/inmuebles.csv")).andReturn().getResponse().getContentAsString().lines().count());
    }

    @Test
    void elPlanCubreCadaZonaYNoDuplicaElConsolidado() throws Exception {
        JsonNode p = leer(pedir(get("/api/plan")).andExpect(status().isOk()));
        assertEquals(910, p.path("consolidado").path("inmuebles").asInt());
        assertEquals(4560, p.path("consolidado").path("personas").asInt());
        assertEquals(14, p.path("zonas").size());
        int suma = 0;
        for (JsonNode z : p.path("zonas")) {
            JsonNode r = z.path("zona").path("resumen");
            suma += r.path("inmuebles").asInt();
            assertTrue(r.path("medidaPrincipal").isString() && r.path("reglaPrincipal").isString());
            assertTrue(r.path("meta").path("criticosDespues").asInt() <= r.path("meta").path("criticosAntes").asInt());
        }
        assertTrue(suma > 910, "las zonas se solapan, así que sumarlas debe dar más que el consolidado");
        pedir(get("/api/plan/ZI-01/escenarios")).andExpect(status().isOk()).andExpect(jsonPath("$.escenarios", hasSize(3)));
        pedir(get("/api/plan/ZX-99")).andExpect(status().isNotFound());
    }

    // ---------- casos espaciales ----------
    @Test
    void incluyeElInmuebleSobreElBordeYExcluyeElDeAfuera() throws Exception {
        double[] p = punto("CS-00001");
        double d = 0.00005;
        // El vértice oeste del rectángulo pasa exactamente por la longitud del inmueble.
        assertTrue(ids(rect(p[0], p[1] - d, p[0] + d, p[1] + d)).contains("CS-00001"), "borde");
        assertTrue(ids(rect(p[0] - d, p[1] - d, p[0] + d, p[1] + d)).contains("CS-00001"), "dentro");
        assertFalse(ids(rect(p[0] + d / 10, p[1] - d, p[0] + d, p[1] + d)).contains("CS-00001"), "fuera");
    }

    @Test
    void zonaSinInmuebles() throws Exception {
        analizar(rect(-74.9490, 11.0900, -74.9480, 11.0910)).andExpect(status().isOk())
                .andExpect(jsonPath("$.resumen.inmuebles").value(0)).andExpect(jsonPath("$.resumen.medidaPrincipal").value(nullValue()))
                .andExpect(jsonPath("$.amenazas", hasSize(0))).andExpect(jsonPath("$.areaHa", closeTo(1.21, 0.05)));
    }

    @Test
    void consolidarZonasSuperpuestasNoCuentaDosVeces() throws Exception {
        long a = crear("A", rect(-74.8450, 10.9500, -74.8380, 10.9620)), b = crear("B", rect(-74.8420, 10.9500, -74.8350, 10.9620));
        int na = resumen(a), nb = resumen(b);
        int union = leer(pedir(post("/api/zonas/consolidado").contentType(MediaType.APPLICATION_JSON).content("{\"ids\":[" + a + "," + b + "]}"))
                .andExpect(status().isOk())).path("inmuebles").asInt();
        assertTrue(na > 0 && nb > 0 && union < na + nb && union >= Math.max(na, nb));
        assertEquals(contar("SELECT count(*) FROM inmuebles WHERE longitud BETWEEN -74.8450 AND -74.8350 AND latitud BETWEEN 10.95 AND 10.962"), union);
        pedir(get("/api/zonas/" + a + "/resumen")).andExpect(jsonPath("$.amenazas[*].tipoAmenaza", hasItems("deslizamiento", "incendio_forestal")));
        pedir(get("/api/zonas/prioridades")).andExpect(jsonPath("$", hasSize(2))).andExpect(jsonPath("$[0].orden").value(1));
    }

    @Test
    void rechazaGeometriasInvalidasSinGuardar() throws Exception {
        String cruzado = "{\"type\":\"Polygon\",\"coordinates\":[[[-74.8,10.95],[-74.79,10.96],[-74.79,10.95],[-74.8,10.96],[-74.8,10.95]]]}";
        pedir(post("/api/zonas").contentType(MediaType.APPLICATION_JSON).content(zona("X", "INTERVENCION", cruzado)))
                .andExpect(status().is(422)).andExpect(jsonPath("$.codigo").value("poligono_autointersectado"));
        assertEquals(0, contar("SELECT count(*) FROM zonas"));
    }

    // ---------- ciclo de zonas e intervenciones ----------
    @Test
    void cicloDeVidaDeUnaZona() throws Exception {
        long id = crear("Frente Loma Seca", rect(-74.8450, 10.9500, -74.8380, 10.9620));
        pedir(put("/api/zonas/" + id).contentType(MediaType.APPLICATION_JSON).content(zona("Renombrada", "SEGUIMIENTO", rect(-74.8440, 10.9500, -74.8380, 10.9620))))
                .andExpect(status().isOk()).andExpect(jsonPath("$.properties.nombre").value("Renombrada"));
        pedir(post("/api/intervenciones").contentType(MediaType.APPLICATION_JSON)
                .content("{\"zonaId\":" + id + ",\"medida\":\"MITIGAR\",\"justificacion\":\"Alta proporción de riesgo\",\"prioridad\":\"ALTA\",\"costoEstimadoCop\":1000}"))
                .andExpect(status().isCreated()).andExpect(jsonPath("$.estado").value("PROPUESTA")).andExpect(jsonPath("$.creadoPor").value("funcionario"));
        pedir(patch("/api/intervenciones/1").contentType(MediaType.APPLICATION_JSON).content("{\"estado\":\"APROBADA\"}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.estado").value("APROBADA"));
        pedir(delete("/api/zonas/" + id)).andExpect(status().isNoContent());
        pedir(get("/api/zonas")).andExpect(jsonPath("$.features", hasSize(0)));
        assertEquals(1, contar("SELECT count(*) FROM zonas WHERE estado = 'ARCHIVADA'"));
        pedir(put("/api/zonas/" + id).contentType(MediaType.APPLICATION_JSON).content(zona("Y", "SEGUIMIENTO", rect(-74.8440, 10.9500, -74.8380, 10.9620))))
                .andExpect(status().isConflict());
    }

    @Test
    void validaLasEntradas() throws Exception {
        String g = rect(-74.8450, 10.9500, -74.8380, 10.9620);
        pedir(post("/api/zonas").contentType(MediaType.APPLICATION_JSON).content(zona("", "INTERVENCION", g))).andExpect(status().isBadRequest());
        pedir(post("/api/zonas").contentType(MediaType.APPLICATION_JSON).content(zona("Sin amenaza", "AMENAZA", g))).andExpect(status().isBadRequest());
        pedir(post("/api/zonas").contentType(MediaType.APPLICATION_JSON).content("{")).andExpect(status().isBadRequest());
        pedir(post("/api/intervenciones").contentType(MediaType.APPLICATION_JSON)
                .content("{\"medida\":\"MITIGAR\",\"justificacion\":\"x\",\"prioridad\":\"ALTA\"}")).andExpect(status().isBadRequest());
    }

    // ---------- QVAC (doble HTTP: aquí se prueba el contrato, no la inferencia) ----------
    @Test
    void marcaElOrigenDeCadaRespuesta() throws Exception {
        estadoQvac = 200;
        textoQvac = "La zona es prioritaria por su nivel de amenaza.";
        preguntar("¿Por qué es prioritaria?").andExpect(jsonPath("$.origen").value("QVAC")).andExpect(jsonPath("$.modelo").value("doble-de-prueba"));
        assertFalse(recibidoQvac.contains("CS-0") || recibidoQvac.contains("HS-"), "el modelo no recibe identificadores");
        assertTrue(recibidoQvac.contains("Ranking municipal de barrios"), "el modelo recibe el ranking municipal");

        preguntar("¿Cuál es la capital de Francia?").andExpect(jsonPath("$.origen").value("ORIENTACION"))
                .andExpect(jsonPath("$.hechos", hasSize(0)));

        textoQvac = "Hay 987654 inmuebles críticos.";
        preguntar("¿Cuántos inmuebles críticos existen?").andExpect(jsonPath("$.origen").value("RESPALDO_DETERMINISTA"))
                .andExpect(jsonPath("$.motivo", containsString("987654"))).andExpect(jsonPath("$.texto", containsString("riesgo crítico")));

        estadoQvac = 503;
        preguntar("¿Qué medidas se recomiendan?").andExpect(jsonPath("$.origen").value("RESPALDO_DETERMINISTA"))
                .andExpect(jsonPath("$.motivo", containsString("no disponible"))).andExpect(jsonPath("$.modelo").value(nullValue()));
    }

    @Test
    void complementarios() throws Exception {
        pedir(get("/api/calidad")).andExpect(jsonPath("$.validaciones.*", everyItem(is(true))));
        pedir(get("/api/eventos")).andExpect(jsonPath("$.features", hasSize(140)));
        pedir(get("/api/lluvia/simulacion")).andExpect(jsonPath("$", hasSize(12)));
        mvc.perform(get("/api/amenazas")).andExpect(jsonPath("$.features", hasSize(35)));
        mvc.perform(get("/v3/api-docs")).andExpect(status().isOk());
    }

    // ---------- utilidades ----------
    private ResultActions preguntar(String q) throws Exception {
        return pedir(post("/api/qvac/consulta").contentType(MediaType.APPLICATION_JSON).content("{\"idZonaAmenaza\":\"ZD-01\",\"pregunta\":\"" + q + "\"}")).andExpect(status().isOk());
    }
    private ResultActions pedir(MockHttpServletRequestBuilder r) throws Exception { return mvc.perform(r.header("Authorization", "Bearer " + token)); }
    private JsonNode leer(ResultActions r) throws Exception { return json.readTree(r.andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8)); }
    private int contar(String sql) { return db.queryForObject(sql, Integer.class); }
    private double[] punto(String id) { return db.queryForObject("SELECT longitud, latitud FROM inmuebles WHERE id_inmueble = ?", (rs, n) -> new double[] {rs.getDouble(1), rs.getDouble(2)}, id); }
    private ResultActions analizar(String g) throws Exception { return pedir(post("/api/zonas/analizar").contentType(MediaType.APPLICATION_JSON).content("{\"geometria\":" + g + "}")); }
    private int resumen(long id) throws Exception { return leer(pedir(get("/api/zonas/" + id + "/resumen"))).path("resumen").path("inmuebles").asInt(); }
    private long crear(String nombre, String g) throws Exception {
        return leer(pedir(post("/api/zonas").contentType(MediaType.APPLICATION_JSON).content(zona(nombre, "INTERVENCION", g))).andExpect(status().isCreated())).path("id").asLong();
    }
    private String ids(String g) throws Exception {
        long id = crear("tmp", g);
        return pedir(get("/api/zonas/" + id + "/inmuebles")).andReturn().getResponse().getContentAsString();
    }
    private static String zona(String n, String tipo, String g) { return "{\"nombre\":\"" + n + "\",\"tipo\":\"" + tipo + "\",\"geometria\":" + g + "}"; }
    private static String rect(double x1, double y1, double x2, double y2) {
        return String.format(Locale.ROOT, "{\"type\":\"Polygon\",\"coordinates\":[[[%1$.8f,%2$.8f],[%3$.8f,%2$.8f],[%3$.8f,%4$.8f],[%1$.8f,%4$.8f],[%1$.8f,%2$.8f]]]}", x1, y1, x2, y2);
    }
}
