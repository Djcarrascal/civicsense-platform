package co.civicsense.datos;

import static org.hamcrest.Matchers.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.utility.DockerImageName;
import tools.jackson.databind.json.JsonMapper;

/** Carga desde la web contra PostGIS real. El servicio de limpieza es un doble: la limpieza se prueba en data-pipeline. */
@SpringBootTest(properties = {"civicsense.datos-dir=src/test/resources/datos", "civicsense.seguridad.clave=clave-solo-para-pruebas", "civicsense.seguridad.jwt-secreto=secreto-solo-para-pruebas-de-32-caracteres"})
@AutoConfigureMockMvc
class CargasTest {
    @ServiceConnection
    static final PostgreSQLContainer BD = new PostgreSQLContainer(
            DockerImageName.parse("imresamu/postgis:17-3.5-alpine").asCompatibleSubstituteFor("postgres"));
    static HttpServer limpieza;
    static volatile int estado;
    static volatile byte[] respuesta;
    static volatile Set<String> recibido;

    static {
        BD.start();
        try {
            limpieza = HttpServer.create(new InetSocketAddress("localhost", 0), 0);
            limpieza.createContext("/limpiar", x -> {
                Set<String> nombres = new HashSet<>();
                try (var z = new java.util.zip.ZipInputStream(x.getRequestBody())) {
                    for (var e = z.getNextEntry(); e != null; e = z.getNextEntry()) nombres.add(e.getName());
                }
                recibido = nombres;
                x.getResponseHeaders().add("Content-Type", estado == 200 ? "application/zip" : "application/json");
                x.sendResponseHeaders(estado, respuesta.length);
                x.getResponseBody().write(respuesta);
                x.close();
            });
            limpieza.start();
        } catch (java.io.IOException e) {
            throw new java.io.UncheckedIOException(e);
        }
    }

    @DynamicPropertySource
    static void propiedades(DynamicPropertyRegistry r) { r.add("civicsense.limpieza.url", () -> "http://localhost:" + limpieza.getAddress().getPort()); }

    @AfterAll
    static void apagar() { limpieza.stop(0); }

    @Autowired MockMvc mvc;
    @Autowired JdbcTemplate db;
    @Autowired JsonMapper json;
    @Autowired CargadorDatos cargador;
    String token;

    @BeforeEach
    void preparar() throws Exception {
        db.execute("TRUNCATE intervenciones, zonas, cargas_subidas RESTART IDENTITY");
        cargador.reemplazar(cargador.original());
        estado = 200;
        respuesta = cienInmuebles("media");
        token = json.readTree(mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                .content("{\"usuario\":\"funcionario\",\"clave\":\"clave-solo-para-pruebas\"}")).andReturn().getResponse().getContentAsString()).path("token").asString();
    }

    @Test
    void soloFuncionarios() throws Exception {
        mvc.perform(multipart("/api/cargas").file(archivo()).param("origen", "sintetico")).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/cargas")).andExpect(status().isUnauthorized());
        mvc.perform(post("/api/cargas/restaurar")).andExpect(status().isUnauthorized());
    }

    @Test
    void laVistaPreviaNoCambiaNadaYAlAplicarSi() throws Exception {
        pedir(post("/api/intervenciones").contentType(MediaType.APPLICATION_JSON)
                .content("{\"idZonaAmenaza\":\"ZD-01\",\"medida\":\"MITIGAR\",\"justificacion\":\"x\",\"prioridad\":\"ALTA\"}")).andExpect(status().is2xxSuccessful());
        long id = id(subir("oficial").andExpect(status().isCreated())
                .andExpect(jsonPath("$.comparacion.antes.inmuebles").value(910)).andExpect(jsonPath("$.comparacion.despues.inmuebles").value(100))
                .andExpect(jsonPath("$.comparacion.despues.zonas").value(14)).andExpect(jsonPath("$.comparacion.intervencionesSinZona").value(0)));
        assertTrue(recibido.contains("subidos/0/mi base.csv") && recibido.contains("actual/hogares.csv") && recibido.contains("actual/zonas_amenaza.geojson"), recibido.toString());
        assertEquals(910, inmuebles(), "la vista previa se deshace");
        pedir(get("/api/cargas")).andExpect(jsonPath("$", hasSize(0)));

        pedir(post("/api/cargas/" + id + "/aplicar")).andExpect(status().isNoContent());
        assertEquals(100, inmuebles());
        mvc.perform(get("/api/estado")).andExpect(jsonPath("$.origenDatos").value("oficial")).andExpect(header().string("X-Data-Source", "oficial"));
        pedir(get("/api/plan")).andExpect(status().isOk()).andExpect(jsonPath("$.consolidado.inmuebles").value(100));
        mvc.perform(get("/api/publico/zonas")).andExpect(status().isOk());
        assertEquals(1, contar("SELECT count(*) FROM intervenciones"), "lo registrado por personas se conserva");
        pedir(get("/api/cargas")).andExpect(jsonPath("$[0].estado").value("VIGENTE")).andExpect(jsonPath("$[0].creadoPor").value("funcionario"));
        pedir(post("/api/cargas/" + id + "/aplicar")).andExpect(status().isConflict());

        cargador.run(null);
        assertEquals(100, inmuebles(), "al reiniciar se conserva la base subida");

        pedir(post("/api/cargas/restaurar")).andExpect(status().isNoContent());
        assertEquals(910, inmuebles());
        assertEquals(0, contar("SELECT count(*) FROM cargas_subidas WHERE datos IS NOT NULL"), "los datos retirados no se guardan");
        pedir(post("/api/cargas/restaurar")).andExpect(status().isConflict());
    }

    @Test
    void unaVistaPreviaNuevaReemplazaLaAnterior() throws Exception {
        long vieja = id(subir("sintetico")), nueva = id(subir("sintetico"));
        pedir(post("/api/cargas/" + vieja + "/aplicar")).andExpect(status().isConflict());
        pedir(delete("/api/cargas/" + nueva)).andExpect(status().isNoContent());
        pedir(post("/api/cargas/" + nueva + "/aplicar")).andExpect(status().isConflict());
        assertEquals(910, inmuebles());
    }

    @Test
    void explicaLosErroresDeLaLimpieza() throws Exception {
        estado = 422;
        respuesta = "{\"mensaje\":\"x\",\"problemas\":[\"hogares: faltan las columnas personas\",\"otro\"]}".getBytes(StandardCharsets.UTF_8);
        subir("sintetico").andExpect(status().is(422)).andExpect(jsonPath("$.codigo").value("datos_con_errores"))
                .andExpect(jsonPath("$.problemas", contains("hogares: faltan las columnas personas", "otro")));
        estado = 500;
        subir("sintetico").andExpect(status().isBadGateway()).andExpect(jsonPath("$.problemas").doesNotExist());
        assertEquals(0, contar("SELECT count(*) FROM cargas_subidas"));
    }

    @Test
    void siLaBaseRechazaLosDatosNoCambiaNada() throws Exception {
        respuesta = cienInmuebles("altísima");
        subir("sintetico").andExpect(status().is(422)).andExpect(jsonPath("$.problemas", hasSize(1)));
        assertEquals(910, inmuebles());
        assertEquals(0, contar("SELECT count(*) FROM cargas_subidas"));
    }

    @Test
    void validaLaSolicitud() throws Exception {
        subir("inventado").andExpect(status().isBadRequest());
        pedir(multipart("/api/cargas").file(new MockMultipartFile("archivos", "vacio.csv", "text/csv", new byte[0])).param("origen", "sintetico")).andExpect(status().isBadRequest());
        pedir(multipart("/api/cargas").param("origen", "sintetico")).andExpect(status().isBadRequest());
    }

    /** Los primeros cien inmuebles de la muestra con sus hogares; varias zonas quedan sin inmuebles. */
    private static byte[] cienInmuebles(String nivelDelPrimero) {
        PaqueteDatos p = PaqueteDatos.deCarpeta(Path.of("src/test/resources/datos"));
        Map<String, byte[]> m = new LinkedHashMap<>(p.archivos());
        var filas = p.texto("inmuebles.csv").lines().limit(101).toList();
        Set<String> ids = filas.stream().map(f -> f.split(",")[0]).collect(Collectors.toSet());
        String inmuebles = String.join("\n", filas) + "\n";
        String primero = filas.get(1);
        m.put("inmuebles.csv", inmuebles.replace(primero, primero.replaceFirst(",(alta|media|baja),", "," + nivelDelPrimero + ",")).getBytes(StandardCharsets.UTF_8));
        m.put("hogares.csv", p.texto("hogares.csv").lines().filter(f -> f.startsWith("id_hogar") || ids.contains(f.split(",")[1]))
                .collect(Collectors.joining("\n", "", "\n")).getBytes(StandardCharsets.UTF_8));
        m.put("reporte_calidad.json", "{\"origen_datos\":\"oficial\",\"carga\":{\"archivos\":[{\"nombre\":\"mi base.csv\",\"tabla\":\"inmuebles\"}]}}".getBytes(StandardCharsets.UTF_8));
        return PaqueteDatos.zip(m);
    }

    private static MockMultipartFile archivo() { return new MockMultipartFile("archivos", "C:\\datos\\mi base.csv", "text/csv", "id_inmueble\n1\n".getBytes(StandardCharsets.UTF_8)); }
    private ResultActions subir(String origen) throws Exception { return pedir(multipart("/api/cargas").file(archivo()).param("origen", origen)); }
    private long id(ResultActions r) throws Exception { return json.readTree(r.andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8)).path("id").asLong(); }
    private int inmuebles() throws Exception { return json.readTree(mvc.perform(get("/api/estado")).andReturn().getResponse().getContentAsString()).path("inmuebles").asInt(); }
    private int contar(String sql) { return db.queryForObject(sql, Integer.class); }

    private ResultActions pedir(org.springframework.test.web.servlet.RequestBuilder r) throws Exception {
        if (r instanceof org.springframework.test.web.servlet.request.AbstractMockHttpServletRequestBuilder<?> b) b.header("Authorization", "Bearer " + token);
        return mvc.perform(r);
    }
}
