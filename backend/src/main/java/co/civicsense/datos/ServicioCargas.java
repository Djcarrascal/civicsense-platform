package co.civicsense.datos;

import co.civicsense.comun.ErrorNegocio;
import co.civicsense.plan.ServicioPlan;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.net.http.HttpClient;
import java.time.Duration;
import java.time.OffsetDateTime;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DataAccessException;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestClientResponseException;
import org.springframework.web.multipart.MultipartFile;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Carga de bases desde la web en dos pasos: primero se limpia y se ensaya, después una persona decide.
 * Nada cambia en los datos vigentes hasta que se aplica la carga.
 */
@Service
class ServicioCargas {
    /** Lo que cambiaría en la plataforma, calculado con el mismo motor y las mismas reglas. */
    record Foto(int inmuebles, int hogares, int personas, int criticos, int zonas, int barrios) {}
    /** intervencionesSinZona: intervenciones abiertas sobre zonas de amenaza que no vienen en la base nueva. */
    record Comparacion(Foto antes, Foto despues, int intervencionesSinZona) {}
    record Previa(long id, String origenDatos, JsonNode reporte, Comparacion comparacion) {}
    record Registro(long id, String estado, JsonNode archivos, String origenDatos, String creadoPor, OffsetDateTime creadoEn, OffsetDateTime aplicadoEn) {}

    private static final Logger log = LoggerFactory.getLogger(ServicioCargas.class);
    private static final List<String> ORIGENES = List.of("sintetico", "oficial");
    private static final int MAX_ARCHIVOS = 20;

    private final CargadorDatos cargador;
    private final ServicioPlan plan;
    private final JdbcClient db;
    private final JsonMapper json;
    private final RestClient limpieza;

    ServicioCargas(CargadorDatos cargador, ServicioPlan plan, JdbcClient db, JsonMapper json, RestClient.Builder b,
                   @Value("${civicsense.limpieza.url}") String url, @Value("${civicsense.limpieza.espera}") Duration espera) {
        this.cargador = cargador;
        this.plan = plan;
        this.db = db;
        this.json = json;
        var f = new JdkClientHttpRequestFactory(HttpClient.newBuilder().version(HttpClient.Version.HTTP_1_1).connectTimeout(Duration.ofSeconds(3)).build());
        f.setReadTimeout(espera);
        this.limpieza = b.clone().baseUrl(url).requestFactory(f).build();
    }

    /** Limpia los archivos, los carga de prueba en una transacción que se deshace y guarda la vista previa. */
    Previa subir(List<MultipartFile> archivos, String origen, String usuario) {
        List<MultipartFile> conDatos = archivos.stream().filter(a -> !a.isEmpty()).toList();
        if (conDatos.isEmpty() || conDatos.size() > MAX_ARCHIVOS) {
            throw new ErrorNegocio(HttpStatus.BAD_REQUEST, "solicitud_invalida", conDatos.isEmpty() ? "Elige al menos un archivo con datos" : "Sube máximo " + MAX_ARCHIVOS + " archivos a la vez");
        }
        if (!ORIGENES.contains(origen)) throw new ErrorNegocio(HttpStatus.BAD_REQUEST, "solicitud_invalida", "Indica si los datos son de prueba u oficiales");

        byte[] zip = limpiar(empaquetar(conDatos), origen);
        PaqueteDatos paquete = PaqueteDatos.deZip(zip);
        JsonNode reporte = json.readTree(paquete.texto(PaqueteDatos.REPORTE));
        Foto antes = foto();
        Comparacion comparacion = ensayar(paquete, antes);
        db.sql("DELETE FROM cargas_subidas WHERE estado = 'PREVIA'").update();
        long id = db.sql("""
                INSERT INTO cargas_subidas (estado, archivos, origen_datos, reporte, comparacion, datos, creado_por)
                VALUES ('PREVIA', ?::jsonb, ?, ?::jsonb, ?::jsonb, ?, ?) RETURNING id""")
                .params(reporte.path("carga").path("archivos").toString(), origen, reporte.toString(), json.writeValueAsString(comparacion), zip, usuario)
                .query(Long.class).single();
        return new Previa(id, origen, reporte, comparacion);
    }

    private byte[] empaquetar(List<MultipartFile> archivos) {
        Map<String, byte[]> m = new LinkedHashMap<>();
        try {
            for (MultipartFile a : archivos) m.put("subidos/" + m.size() + "/" + nombre(a), a.getBytes());
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
        // Lo que no venga en la carga se completa con la base vigente.
        cargador.vigente().archivos().forEach((n, datos) -> { if (!n.equals(PaqueteDatos.REPORTE)) m.put("actual/" + n, datos); });
        return PaqueteDatos.zip(m);
    }

    private static String nombre(MultipartFile a) {
        String n = a.getOriginalFilename() == null ? "" : a.getOriginalFilename();
        n = n.substring(Math.max(n.lastIndexOf('/'), n.lastIndexOf('\\')) + 1).replaceAll("\\p{Cntrl}", "");
        return n.isBlank() ? "archivo" : n.substring(Math.max(0, n.length() - 120));
    }

    private byte[] limpiar(byte[] paquete, String origen) {
        try {
            return limpieza.post().uri("/limpiar?origen={o}", origen).contentType(MediaType.parseMediaType("application/zip")).body(paquete).retrieve().body(byte[].class);
        } catch (RestClientResponseException e) {
            if (e.getStatusCode().value() == 422) {
                List<String> problemas = json.readTree(e.getResponseBodyAsByteArray()).path("problemas").valueStream().map(JsonNode::asString).toList();
                throw new ErrorNegocio(HttpStatus.UNPROCESSABLE_CONTENT, "datos_con_errores", "Los archivos tienen errores y no se cambió nada", problemas);
            }
            log.error("El servicio de limpieza respondió {}", e.getStatusCode());
            throw new ErrorNegocio(HttpStatus.BAD_GATEWAY, "limpieza_fallida", "La limpieza falló y no se cambió nada. Intenta de nuevo");
        } catch (RestClientException e) {
            log.error("Servicio de limpieza no disponible: {}", e.getMessage());
            throw new ErrorNegocio(HttpStatus.SERVICE_UNAVAILABLE, "limpieza_no_disponible", "El servicio que limpia los datos no está disponible. No se cambió nada");
        }
    }

    private Comparacion ensayar(PaqueteDatos paquete, Foto antes) {
        try {
            return cargador.ensayar(paquete, () -> new Comparacion(antes, foto(), db.sql("""
                    SELECT count(*) FROM intervenciones WHERE estado NOT IN ('TERMINADA', 'DESCARTADA')
                    AND id_zona_amenaza NOT IN (SELECT id_zona FROM zonas_amenaza)""").query(Integer.class).single()));
        } catch (DataAccessException | IllegalStateException | IllegalArgumentException e) {
            log.warn("La base rechazó la carga de prueba", e);
            throw new ErrorNegocio(HttpStatus.UNPROCESSABLE_CONTENT, "datos_con_errores", "Los archivos tienen errores y no se cambió nada",
                    List.of("Los datos pasaron la limpieza, pero la base de datos no los aceptó. Revisa que las geometrías de las zonas no se crucen y que los valores sean posibles."));
        }
    }

    private Foto foto() {
        var p = plan.plan();
        var r = p.consolidado();
        return new Foto(r.inmuebles(), r.hogares(), r.personas(), r.criticos(), p.zonas().size(), plan.barrios().size());
    }

    @Transactional
    public void aplicar(long id) {
        byte[] zip = db.sql("SELECT datos FROM cargas_subidas WHERE id = ? AND estado = 'PREVIA' FOR UPDATE").param(id).query(byte[].class).optional()
                .orElseThrow(() -> new ErrorNegocio(HttpStatus.CONFLICT, "carga_no_disponible", "Esta vista previa ya no está disponible. Sube los archivos de nuevo"));
        reemplazarVigente();
        db.sql("UPDATE cargas_subidas SET estado = 'VIGENTE', aplicado_en = now() WHERE id = ?").param(id).update();
        cargador.reemplazar(PaqueteDatos.deZip(zip));
    }

    /** Vuelve a los datos de la carpeta del proyecto. */
    @Transactional
    public void restaurar() {
        if (reemplazarVigente() == 0) throw new ErrorNegocio(HttpStatus.CONFLICT, "sin_carga", "Ya se están usando los datos originales");
        db.sql("DELETE FROM cargas_subidas WHERE estado = 'PREVIA'").update(); // se completaron con la base que se retira
        cargador.reemplazar(cargador.original());
    }

    private int reemplazarVigente() { return db.sql("UPDATE cargas_subidas SET estado = 'REEMPLAZADA', datos = NULL WHERE estado = 'VIGENTE'").update(); }

    void descartar(long id) { db.sql("DELETE FROM cargas_subidas WHERE id = ? AND estado = 'PREVIA'").param(id).update(); }

    List<Registro> historial() {
        return db.sql("SELECT id, estado, archivos::text, origen_datos, creado_por, creado_en, aplicado_en FROM cargas_subidas WHERE estado <> 'PREVIA' ORDER BY aplicado_en DESC LIMIT 20")
                .query((rs, n) -> new Registro(rs.getLong(1), rs.getString(2), json.readTree(rs.getString(3)), rs.getString(4), rs.getString(5),
                        rs.getObject(6, OffsetDateTime.class), rs.getObject(7, OffsetDateTime.class))).list();
    }
}
