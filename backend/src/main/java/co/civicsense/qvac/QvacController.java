package co.civicsense.qvac;

import co.civicsense.comun.ErrorNegocio;
import co.civicsense.plan.ServicioPlan;
import co.civicsense.territorio.RepositorioTerritorio.CruceAmenaza;
import co.civicsense.zonas.ServicioZonas;
import co.civicsense.zonas.Zona;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;
import java.time.Duration;
import java.util.Arrays;
import java.util.concurrent.Semaphore;
import org.springframework.security.core.Authentication;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

@org.springframework.boot.autoconfigure.condition.ConditionalOnProperty(name = "civicsense.qvac.habilitado", havingValue = "true")
@RestController
@RequestMapping("/api/qvac")
class QvacController {
    enum Origen { QVAC, RESPALDO_DETERMINISTA, ORIENTACION }
    record Consulta(Long zonaId, String idZonaAmenaza, @NotBlank @Size(max = 400) String pregunta) {}
    record ConsultaVisita(@NotNull @Positive Long visitaId, HechosPorRol.TemaVisita tema,
                          @Size(max = 400) String pregunta, HechosPorRol.TemaVisita temaAnterior) {}
    record ConsultaBarrio(@NotBlank @Size(max = 180) String barrio, @NotBlank @Size(max = 180) String localidad,
                           HechosPorRol.TemaBarrio tema, @Size(max = 400) String pregunta, HechosPorRol.TemaBarrio temaAnterior) {}
    record ConsultaZonaPublica(@NotBlank @Size(max = 180) String idZona,
                               HechosPorRol.TemaBarrio tema, @Size(max = 400) String pregunta, HechosPorRol.TemaBarrio temaAnterior) {}
    record ConsultaInmueble(@NotBlank @Size(max = 180) String idInmueble, @NotBlank @Size(max = 400) String pregunta) {}
    /** modelo solo viene cuando la respuesta la generó QVAC; motivo solo cuando se usó el respaldo. */
    record Respuesta(Origen origen, String texto, String modelo, String motivo, List<String> hechos, String tema) {
        Respuesta(Origen origen, String texto, String modelo, String motivo, List<String> hechos) {
            this(origen, texto, modelo, motivo, hechos, null);
        }
    }
    record EstadoIa(boolean disponible, String modelo, String detalle) {}
    private record Peticion(List<String> hechos, String pregunta, boolean seleccionar) {}
    private record Generada(String texto, String modelo) {}
    private record Salud(String estado, String modelo) {}

    private static final Logger log = LoggerFactory.getLogger(QvacController.class);
    private final ServicioZonas zonas;
    private final ServicioPlan plan;
    private final RestClient consulta;
    private final RestClient salud;
    private final HechosPorRol hechosPorRol;
    private final Semaphore consultaPublica = new Semaphore(1);

    QvacController(ServicioZonas zonas, ServicioPlan plan, HechosPorRol hechosPorRol, RestClient.Builder b,
                   @Value("${civicsense.qvac.url}") String url, @Value("${civicsense.qvac.espera}") Duration espera) {
        this.zonas = zonas;
        this.plan = plan;
        this.hechosPorRol = hechosPorRol;
        this.consulta = cliente(b, url, espera);
        this.salud = cliente(b, url, Duration.ofSeconds(2));
    }

    private static RestClient cliente(RestClient.Builder b, String url, Duration espera) {
        var http = java.net.http.HttpClient.newBuilder().version(java.net.http.HttpClient.Version.HTTP_1_1).connectTimeout(Duration.ofSeconds(2)).build();
        var f = new JdkClientHttpRequestFactory(http);
        f.setReadTimeout(espera);
        return b.clone().baseUrl(url).requestFactory(f).build();
    }

    @GetMapping("/estado")
    EstadoIa estado() {
        try {
            Salud s = salud.get().uri("/salud").retrieve().body(Salud.class);
            if (s == null) return new EstadoIa(false, null, "Respuestas por reglas disponibles");
            if ("listo".equals(s.estado())) return new EstadoIa(true, s.modelo(), "Modelo local listo");
            String detalle = "cargando".equals(s.estado()) ? "QVAC está cargando el modelo" : "QVAC no pudo cargar el modelo";
            return new EstadoIa(false, s.modelo(), detalle);
        } catch (RestClientException e) {
            return new EstadoIa(false, null, "Respuestas por reglas disponibles");
        }
    }

    @PostMapping("/consulta")
    Respuesta consultar(@Valid @RequestBody Consulta c) {
        var orientacion = TemasConversacion.orientacionAdmin(c.pregunta());
        if (orientacion.isPresent()) {
            return new Respuesta(Origen.ORIENTACION, orientacion.get(), null, null, List.of());
        }
        HechosZona h = hechos(c);
        if (h.r().inmuebles() == 0) {
            return new Respuesta(Origen.RESPALDO_DETERMINISTA, "No hay inmuebles evaluados en esta zona, así que no existen datos suficientes para responder.",
                    null, "La zona no tiene inmuebles", List.of());
        }
        List<String> hechos = h.lineas();
        String motivo;
        try {
            Generada g = consulta.post().uri("/consulta").body(new Peticion(hechos, c.pregunta(), false)).retrieve().body(Generada.class);
            var problema = ValidadorRespuesta.problema(g == null ? null : g.texto(), hechos, h.r());
            if (problema.isEmpty()) return new Respuesta(Origen.QVAC, g.texto().strip(), g.modelo(), null, hechos);
            motivo = "La respuesta de QVAC se descartó (" + problema.get() + ")";
        } catch (RestClientException e) {
            motivo = "Servicio de inteligencia artificial no disponible";
        }
        log.warn("QVAC sin respuesta utilizable: {}", motivo);
        return new Respuesta(Origen.RESPALDO_DETERMINISTA, RespaldoDeterminista.responder(h, c.pregunta()), null, motivo, hechos);
    }

    @PostMapping("/inspector/consulta")
    Respuesta consultarVisita(@Valid @RequestBody ConsultaVisita c, Authentication actor) {
        validarPregunta(c.tema(), c.pregunta());
        return consultarHechos(hechosPorRol.visita(actor.getName(), c.visitaId(), c.tema(), c.pregunta(), c.temaAnterior()), true);
    }

    @PostMapping("/ciudadano/consulta")
    Respuesta consultarBarrio(@Valid @RequestBody ConsultaBarrio c) {
        validarPregunta(c.tema(), c.pregunta());
        return consultarPublico(hechosPorRol.barrio(c.barrio(), c.localidad(), c.tema(), c.pregunta(), c.temaAnterior()));
    }

    @PostMapping("/ciudadano/zona/consulta")
    Respuesta consultarZonaPublica(@Valid @RequestBody ConsultaZonaPublica c) {
        validarPregunta(c.tema(), c.pregunta());
        return consultarPublico(hechosPorRol.zonaPublica(c.idZona(), c.tema(), c.pregunta(), c.temaAnterior()));
    }

    @PostMapping("/inmueble/consulta")
    Respuesta consultarInmueble(@Valid @RequestBody ConsultaInmueble c) {
        return consultarHechos(hechosPorRol.inmueble(c.idInmueble(), c.pregunta()), true);
    }

    private Respuesta consultarPublico(HechosPorRol.ConsultaHechos contexto) {
        boolean turno = consultaPublica.tryAcquire();
        try {
            return consultarHechos(contexto, turno);
        } finally {
            if (turno) consultaPublica.release();
        }
    }

    private static void validarPregunta(Enum<?> tema, String pregunta) {
        boolean escrita = pregunta != null && !pregunta.isBlank();
        if (escrita == (tema != null)) {
            throw new ErrorNegocio(HttpStatus.BAD_REQUEST, "pregunta_invalida", "Escribe una pregunta o elige un tema");
        }
    }

    /** El modelo selecciona frases verificadas. Nunca se devuelve texto libre en los portales restringidos. */
    private Respuesta consultarHechos(HechosPorRol.ConsultaHechos contexto, boolean usarModelo) {
        var hechos = contexto.hechos();
        if (contexto.tema() == null) return new Respuesta(Origen.ORIENTACION, contexto.pregunta(), null, null, hechos);
        String motivo = "QVAC está ocupado";
        if (usarModelo) {
            try {
                Generada g = consulta.post().uri("/consulta").body(new Peticion(hechos, contexto.pregunta(), true))
                        .retrieve().body(Generada.class);
                String indices = g == null || g.texto() == null ? "" : g.texto().strip();
                if (indices.matches("[1-9](?:\\s*,\\s*[1-9]){0,2}")) {
                    var seleccion = Arrays.stream(indices.split(",")).map(String::strip).mapToInt(Integer::parseInt).distinct().toArray();
                    if (Arrays.stream(seleccion).allMatch(i -> i <= hechos.size())) {
                        var frases = new java.util.ArrayList<String>();
                        frases.add(hechos.getFirst());
                        for (int indice : seleccion) if (indice != 1) frases.add(hechos.get(indice - 1));
                        return new Respuesta(Origen.QVAC, String.join(" ", frases), g.modelo(), null, hechos, contexto.tema());
                    }
                }
                motivo = "La selección de QVAC no pasó la verificación";
            } catch (RestClientException e) {
                motivo = "Servicio de inteligencia artificial no disponible";
            }
        }
        return new Respuesta(Origen.RESPALDO_DETERMINISTA, String.join(" ", hechos), null, motivo, hechos, contexto.tema());
    }

    private HechosZona hechos(Consulta c) {
        if ((c.zonaId() == null) == (c.idZonaAmenaza() == null)) {
            throw new ErrorNegocio(HttpStatus.BAD_REQUEST, "solicitud_invalida", "Indica una zona registrada o una zona de amenaza, no ambas");
        }
        if (c.zonaId() != null) {
            Zona z = zonas.obtener(c.zonaId());
            var a = zonas.analizar(z.getGeom());
            var orden = zonas.prioridades();
            String prioridad = orden.stream().filter(o -> o.zona().id().equals(z.getId())).findFirst()
                    .map(o -> puesto(o.orden(), orden.size(), "zonas registradas")).orElse("sin orden, la zona está archivada");
            return new HechosZona(z.getNombre(), a.resumen(), a.amenazas(), prioridad, plan.rankingGlobal());
        }
        var planActual = plan.plan();
        var puesto = planActual.zonas().stream().filter(z -> z.zona().zona().id().equals(c.idZonaAmenaza())).findFirst()
                .orElseThrow(() -> ErrorNegocio.noEncontrado("La zona de amenaza " + c.idZonaAmenaza()));
        var p = puesto.zona();
        return new HechosZona(p.zona().nombre(), p.resumen(), List.of(new CruceAmenaza(p.zona().id(), p.zona().nombre(), p.zona().tipoAmenaza(), null, p.zona().areaHa())),
                puesto(puesto.orden(), planActual.zonas().size(), "zonas de amenaza"), plan.rankingGlobal(planActual));
    }

    private static String puesto(int orden, int total, String conjunto) {
        double parte = (double) orden / total;
        String lectura = total == 1 ? "no hay otras para comparar" : parte <= 1 / 3.0 ? "está entre las más prioritarias" : parte <= 2 / 3.0 ? "prioridad intermedia" : "está entre las menos prioritarias";
        return "puesto " + orden + " de " + total + " " + conjunto + "; " + lectura;
    }
}
