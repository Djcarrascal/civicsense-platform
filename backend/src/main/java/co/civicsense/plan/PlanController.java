package co.civicsense.plan;

import co.civicsense.plan.Priorizador.Prioridad;
import co.civicsense.plan.ServicioPlan.Plan;
import co.civicsense.plan.ServicioPlan.ZonaPlan;
import co.civicsense.riesgo.NivelRiesgo;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

@RestController
class PlanController {
    /** Vista ciudadana: solo agregados por zona, sin ubicaciones, hogares ni composición social. */
    record ZonaPublica(String id, String nombre, String tipoAmenaza, String localidad, int orden, int inmuebles, int personas,
                       Map<NivelRiesgo, Integer> porNivel, Medida medidaPrincipal) {}
    record Escenarios(List<String> supuestos, List<Resumen.Escenario> escenarios) {}

    private final ServicioPlan plan;

    PlanController(ServicioPlan plan) { this.plan = plan; }

    @GetMapping("/api/plan")
    Plan plan() { return plan.plan(); }

    @GetMapping("/api/plan/{idZona}")
    Prioridad<ZonaPlan> zona(@PathVariable String idZona) { return plan.zona(idZona); }

    @GetMapping("/api/plan/{idZona}/escenarios")
    Escenarios escenarios(@PathVariable String idZona) { return new Escenarios(SimuladorMedidas.SUPUESTOS, plan.escenarios(idZona)); }

    @GetMapping("/api/publico/barrios")
    List<ServicioPlan.BarrioPublico> barrios() { return plan.barrios(); }

    @GetMapping("/api/publico/zonas")
    List<ZonaPublica> publico() {
        return plan.plan().zonas().stream().map(p -> {
            var z = p.zona().zona();
            var r = p.zona().resumen();
            return new ZonaPublica(z.id(), z.nombre(), z.tipoAmenaza(), z.localidad(), p.orden(), r.inmuebles(), r.personas(),
                    r.porNivel().entrySet().stream().collect(Collectors.toMap(Map.Entry::getKey, e -> e.getValue().inmuebles())), r.medidaPrincipal());
        }).toList();
    }
}
