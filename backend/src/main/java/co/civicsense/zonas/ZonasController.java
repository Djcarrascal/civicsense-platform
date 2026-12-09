package co.civicsense.zonas;

import co.civicsense.comun.GeoJson;
import co.civicsense.plan.Priorizador.Prioridad;
import co.civicsense.plan.Resumen;
import co.civicsense.plan.SimuladorMedidas;
import co.civicsense.zonas.ServicioZonas.Analisis;
import co.civicsense.zonas.ServicioZonas.DatosZona;
import co.civicsense.zonas.ServicioZonas.ZonaAnalizada;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.Size;
import java.security.Principal;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;
import tools.jackson.databind.JsonNode;

@RestController
@RequestMapping("/api/zonas")
class ZonasController {
    record Geometria(JsonNode geometria) {}
    record Ids(@NotEmpty @Size(max = 100) List<Long> ids) {}
    record InmuebleZona(String id, String barrio, int puntaje, String nivel, String tipoAmenaza, int hogares, int personas, String calidad) {}
    record Escenarios(List<String> supuestos, List<Resumen.Escenario> escenarios) {}

    private final ServicioZonas servicio;

    ZonasController(ServicioZonas servicio) { this.servicio = servicio; }

    @GetMapping
    Map<String, Object> listar() { return GeoJson.coleccion(servicio.activas().stream().map(ZonasController::feature).toList()); }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    Map<String, Object> crear(@Valid @RequestBody DatosZona d, Principal p) { return feature(servicio.crear(d, p.getName())); }

    @GetMapping("/{id}")
    Map<String, Object> obtener(@PathVariable long id) { return feature(servicio.obtener(id)); }

    @PutMapping("/{id}")
    Map<String, Object> editar(@PathVariable long id, @Valid @RequestBody DatosZona d) { return feature(servicio.editar(id, d)); }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void archivar(@PathVariable long id) { servicio.archivar(id); }

    @GetMapping("/{id}/inmuebles")
    List<InmuebleZona> inmuebles(@PathVariable long id) {
        return servicio.inmuebles(id).stream().map(i -> {
            var e = i.principal();
            return new InmuebleZona(i.id(), i.barrio(), e.puntaje(), e.nivel().name(), e.tipoAmenaza(), i.hogares(), i.personas(), i.calidad());
        }).sorted(java.util.Comparator.comparingInt(InmuebleZona::puntaje).reversed().thenComparing(InmuebleZona::id)).toList();
    }

    @GetMapping("/{id}/resumen")
    Analisis resumen(@PathVariable long id) { return servicio.analizar(servicio.obtener(id).getGeom()); }

    @GetMapping("/{id}/escenarios")
    Escenarios escenarios(@PathVariable long id) { return new Escenarios(SimuladorMedidas.SUPUESTOS, servicio.escenarios(id)); }

    /** Analiza un polígono sin guardarlo. */
    @PostMapping("/analizar")
    Analisis analizar(@RequestBody Geometria g) { return servicio.analizar(GeoJson.leerPoligonos(g.geometria())); }

    @PostMapping("/consolidado")
    Resumen consolidado(@Valid @RequestBody Ids ids) { return servicio.consolidar(ids.ids()); }

    @GetMapping("/prioridades")
    List<Prioridad<ZonaAnalizada>> prioridades() { return servicio.prioridades(); }

    private static Map<String, Object> feature(Zona z) {
        Map<String, Object> p = new LinkedHashMap<>();
        p.put("nombre", z.nombre);
        p.put("descripcion", z.descripcion);
        p.put("tipo", z.tipo);
        p.put("tipoAmenaza", z.tipoAmenaza);
        p.put("prioridad", z.prioridad);
        p.put("estado", z.estado);
        p.put("fuente", z.fuente);
        p.put("creadoPor", z.creadoPor);
        p.put("creadoEn", z.creadoEn);
        p.put("actualizadoEn", z.actualizadoEn);
        return GeoJson.feature(z.id, GeoJson.escribir(z.geom), p);
    }
}
