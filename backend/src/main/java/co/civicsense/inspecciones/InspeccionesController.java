package co.civicsense.inspecciones;

import co.civicsense.comun.ErrorNegocio;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.OffsetDateTime;
import java.util.List;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/inspecciones")
class InspeccionesController {
    enum Estado { ASIGNADA, EN_PROGRESO, EN_REVISION, VALIDADA }
    enum Prioridad { ALTA, MEDIA, BAJA }
    enum Estructura { BUENA, REGULAR, MALA, SIN_DATO }

    record Asignacion(@NotBlank @Size(max = 120) String inmueble, @NotNull Prioridad prioridad) {}
    record Cambio(@NotNull Estado estado, @Size(max = 2000) String hallazgos, Estructura estructura) {}
    record Inspeccion(long id, String inmueble, String inspector, Prioridad prioridad, Estado estado, String hallazgos,
                      Estructura estructura, String barrio, String localidad, Double latitud, Double longitud,
                      OffsetDateTime creadaEn) {}

    private static final String FICHAS = """
            SELECT x.id, x.inmueble, x.inspector, x.prioridad, x.estado, x.hallazgos,
                   x.estado_estructural AS estructura, i.barrio, i.localidad,
                   round(i.latitud::numeric, 3)::float8 AS latitud, round(i.longitud::numeric, 3)::float8 AS longitud,
                   x.creada_en
            FROM inspecciones x LEFT JOIN inmuebles i ON i.id_inmueble = x.inmueble
            """;
    private final JdbcClient db;
    private final String inspector;
    private final boolean habilitado;

    InspeccionesController(JdbcClient db, @Value("${civicsense.seguridad.inspector-user}") String inspector,
                           @Value("${civicsense.seguridad.inspector-password}") String claveInspector) {
        this.db = db;
        this.inspector = inspector;
        this.habilitado = !claveInspector.isBlank();
    }

    @GetMapping
    List<Inspeccion> listar(Authentication actor) {
        if (admin(actor)) return db.sql(FICHAS + " ORDER BY x.id DESC").query(Inspeccion.class).list();
        return db.sql(FICHAS + " WHERE x.inspector = :usuario ORDER BY x.id DESC")
                .param("usuario", actor.getName()).query(Inspeccion.class).list();
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    Inspeccion asignar(@Valid @RequestBody Asignacion asignacion, Authentication actor) {
        if (!habilitado) throw new ErrorNegocio(HttpStatus.CONFLICT, "inspector_inactivo", "Configura el inspector de demostración");
        long id = db.sql("""
                INSERT INTO inspecciones (inmueble, inspector, prioridad, estado)
                SELECT id_inmueble, :inspector, :prioridad, 'ASIGNADA' FROM inmuebles WHERE id_inmueble = :inmueble
                RETURNING id
                """).param("inspector", inspector).param("prioridad", asignacion.prioridad().name())
                .param("inmueble", asignacion.inmueble()).query(Long.class).optional()
                .orElseThrow(() -> ErrorNegocio.noEncontrado("El inmueble"));
        auditar(id, actor.getName(), Estado.ASIGNADA);
        return db.sql(FICHAS + " WHERE x.id = :id").param("id", id).query(Inspeccion.class).single();
    }

    @PatchMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    void avanzar(@PathVariable long id, @Valid @RequestBody Cambio cambio, Authentication actor) {
        boolean admin = admin(actor);
        var consulta = db.sql("SELECT estado FROM inspecciones WHERE id = :id"
                + (admin ? "" : " AND inspector = :inspector") + " FOR UPDATE").param("id", id);
        if (!admin) consulta.param("inspector", actor.getName());
        Estado actual = consulta.query(String.class).optional().map(Estado::valueOf)
                .orElseThrow(() -> ErrorNegocio.noEncontrado("La inspección"));
        Estado siguiente = admin ? (actual == Estado.EN_REVISION ? Estado.VALIDADA : null) : switch (actual) {
            case ASIGNADA -> Estado.EN_PROGRESO;
            case EN_PROGRESO -> Estado.EN_REVISION;
            default -> null;
        };
        if (siguiente != cambio.estado()) {
            throw new ErrorNegocio(HttpStatus.CONFLICT, "transicion_invalida", "Este estado no está disponible para la inspección");
        }
        if (siguiente == Estado.EN_REVISION) {
            if (cambio.hallazgos() == null || cambio.hallazgos().isBlank() || cambio.estructura() == null) {
                throw new ErrorNegocio(HttpStatus.BAD_REQUEST, "hallazgos_requeridos", "Registra los hallazgos y el estado estructural");
            }
            db.sql("UPDATE inspecciones SET hallazgos = :hallazgos, estado_estructural = :estructura WHERE id = :id")
                    .param("hallazgos", cambio.hallazgos().trim()).param("estructura", cambio.estructura().name()).param("id", id).update();
        }
        db.sql("UPDATE inspecciones SET estado = :estado WHERE id = :id")
                .param("estado", siguiente.name()).param("id", id).update();
        auditar(id, actor.getName(), siguiente);
    }

    private void auditar(long id, String actor, Estado estado) {
        db.sql("INSERT INTO inspecciones_historial (inspeccion, actor, estado) VALUES (:id, :actor, :estado)")
                .param("id", id).param("actor", actor).param("estado", estado.name()).update();
    }

    private static boolean admin(Authentication actor) {
        return actor.getAuthorities().stream().anyMatch(a -> a.getAuthority().equals("SCOPE_ADMIN"));
    }
}
