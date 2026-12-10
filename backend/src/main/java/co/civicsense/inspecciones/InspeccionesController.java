package co.civicsense.inspecciones;

import co.civicsense.comun.ErrorNegocio;
import co.civicsense.seguridad.Usuarios;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.OffsetDateTime;
import java.util.List;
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

    record Asignacion(@NotBlank @Size(max = 120) String inmueble, @NotNull Prioridad prioridad,
                      @NotBlank @Size(max = 120) String inspector) {}
    record Reasignacion(@NotBlank @Size(max = 120) String inspector) {}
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
    private final Usuarios usuarios;

    InspeccionesController(JdbcClient db, Usuarios usuarios) {
        this.db = db;
        this.usuarios = usuarios;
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
        usuarios.exigirInspector(asignacion.inspector());
        long id = db.sql("""
                INSERT INTO inspecciones (inmueble, inspector, prioridad, estado)
                SELECT id_inmueble, :inspector, :prioridad, 'ASIGNADA' FROM inmuebles WHERE id_inmueble = :inmueble
                RETURNING id
                """).param("inspector", asignacion.inspector()).param("prioridad", asignacion.prioridad().name())
                .param("inmueble", asignacion.inmueble()).query(Long.class).optional()
                .orElseThrow(() -> ErrorNegocio.noEncontrado("El inmueble"));
        auditar(id, actor.getName(), Estado.ASIGNADA, asignacion.inspector());
        return db.sql(FICHAS + " WHERE x.id = :id").param("id", id).query(Inspeccion.class).single();
    }

    @PatchMapping("/{id}/inspector")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    void reasignar(@PathVariable long id, @Valid @RequestBody Reasignacion cambio, Authentication actor) {
        usuarios.exigirInspector(cambio.inspector());
        Estado estado = db.sql("SELECT estado FROM inspecciones WHERE id = :id FOR UPDATE").param("id", id)
                .query(String.class).optional().map(Estado::valueOf).orElseThrow(() -> ErrorNegocio.noEncontrado("La inspección"));
        if (estado != Estado.ASIGNADA && estado != Estado.EN_PROGRESO) {
            throw new ErrorNegocio(HttpStatus.CONFLICT, "visita_en_revision", "La visita ya fue enviada a revisión");
        }
        int cambios = db.sql("UPDATE inspecciones SET inspector = :inspector WHERE id = :id AND inspector <> :inspector")
                .param("id", id).param("inspector", cambio.inspector()).update();
        if (cambios != 0) auditar(id, actor.getName(), estado, cambio.inspector());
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
        auditar(id, actor.getName(), siguiente, null);
    }

    private void auditar(long id, String actor, Estado estado, String inspector) {
        db.sql("INSERT INTO inspecciones_historial (inspeccion, actor, estado, inspector) VALUES (:id, :actor, :estado, :inspector)")
                .param("id", id).param("actor", actor).param("estado", estado.name()).param("inspector", inspector).update();
    }

    private static boolean admin(Authentication actor) {
        return actor.getAuthorities().stream().anyMatch(a -> a.getAuthority().equals("SCOPE_ADMIN"));
    }
}
