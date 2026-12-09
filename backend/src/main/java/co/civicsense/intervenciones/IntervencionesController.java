package co.civicsense.intervenciones;

import co.civicsense.comun.ErrorNegocio;
import co.civicsense.plan.Medida;
import co.civicsense.plan.ServicioPlan;
import co.civicsense.zonas.ServicioZonas;
import co.civicsense.zonas.Zona;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.PositiveOrZero;
import jakarta.validation.constraints.Size;
import java.security.Principal;
import java.time.Instant;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/intervenciones")
class IntervencionesController {
    record Nueva(Long zonaId, String idZonaAmenaza, @NotNull Medida medida, @NotBlank @Size(max = 2000) String justificacion,
                 @NotNull Zona.Prioridad prioridad, @PositiveOrZero Long costoEstimadoCop) {}
    record Cambio(@NotNull Intervencion.Estado estado) {}

    private final RepositorioIntervenciones repo;
    private final ServicioZonas zonas;
    private final ServicioPlan plan;

    IntervencionesController(RepositorioIntervenciones repo, ServicioZonas zonas, ServicioPlan plan) {
        this.repo = repo;
        this.zonas = zonas;
        this.plan = plan;
    }

    @GetMapping
    List<Intervencion> listar() { return repo.findAllByOrderByIdDesc(); }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    Intervencion crear(@Valid @RequestBody Nueva n, Principal p) {
        if ((n.zonaId() == null) == (n.idZonaAmenaza() == null)) {
            throw new ErrorNegocio(HttpStatus.BAD_REQUEST, "solicitud_invalida", "Indica una zona registrada o una zona de amenaza, no ambas");
        }
        if (n.zonaId() != null) ServicioZonas.exigirActiva(zonas.obtener(n.zonaId()));
        else plan.zona(n.idZonaAmenaza());
        Intervencion i = new Intervencion();
        i.zonaId = n.zonaId();
        i.idZonaAmenaza = n.idZonaAmenaza();
        i.medida = n.medida();
        i.justificacion = n.justificacion().strip();
        i.prioridad = n.prioridad();
        i.costoEstimadoCop = n.costoEstimadoCop();
        i.creadoPor = p.getName();
        i.creadoEn = i.actualizadoEn = Instant.now();
        return repo.save(i);
    }

    @PatchMapping("/{id}")
    Intervencion cambiarEstado(@PathVariable long id, @Valid @RequestBody Cambio c) {
        Intervencion i = repo.findById(id).orElseThrow(() -> ErrorNegocio.noEncontrado("La intervención " + id));
        i.estado = c.estado();
        i.actualizadoEn = Instant.now();
        return repo.save(i);
    }
}
