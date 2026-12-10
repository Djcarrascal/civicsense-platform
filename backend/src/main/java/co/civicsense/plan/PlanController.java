package co.civicsense.plan;

import co.civicsense.plan.Priorizador.Prioridad;
import co.civicsense.plan.ServicioPlan.Plan;
import co.civicsense.plan.ServicioPlan.ZonaPlan;
import co.civicsense.riesgo.NivelRiesgo;
import java.util.List;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

@RestController
class PlanController {
    /** Vista ciudadana: solo agregados por zona, sin ubicaciones, hogares ni composición social. */
    record ZonaPublica(String id, String nombre, String tipoAmenaza, String localidad, int orden,
                       Medida medidaPrincipal, NivelRiesgo nivelRiesgo) {}
    record Escenarios(List<String> supuestos, List<Resumen.Escenario> escenarios) {}

    private final ServicioPlan plan;

    PlanController(ServicioPlan plan) { this.plan = plan; }

    @GetMapping("/api/plan")
    Plan plan() { return plan.plan(); }

    @GetMapping("/api/plan.csv")
    ResponseEntity<String> csv() {
        var csv = new StringBuilder("orden,id_zona,zona,amenaza,medida,inmuebles,personas,criticos_antes,criticos_despues,costo_cop\n");
        for (var p : plan.plan().zonas()) {
            var z = p.zona().zona();
            var r = p.zona().resumen();
            csv.append(p.orden()).append(',').append(celda(z.id())).append(',').append(celda(z.nombre())).append(',')
                    .append(celda(z.tipoAmenaza())).append(',').append(r.medidaPrincipal() == null ? "" : r.medidaPrincipal()).append(',')
                    .append(r.inmuebles()).append(',').append(r.personas()).append(',')
                    .append(r.meta().criticosAntes()).append(',').append(r.meta().criticosDespues()).append(',')
                    .append(r.costoTotalCop() == null ? "" : r.costoTotalCop()).append('\n');
        }
        return ResponseEntity.ok().contentType(MediaType.parseMediaType("text/csv;charset=UTF-8"))
                .header("Content-Disposition", "attachment; filename=plan_prevencion.csv").body(csv.toString());
    }

    private static String celda(String valor) {
        String inicio = valor.stripLeading();
        String prefijo = !inicio.isEmpty() && "=+-@".indexOf(inicio.charAt(0)) >= 0 ? "'" : "";
        return "\"" + prefijo + valor.replace("\"", "\"\"") + "\"";
    }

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
            var nivel = r.inmuebles() >= 5 ? NivelRiesgo.de((int) Math.round(r.riesgoPromedio())) : null;
            return new ZonaPublica(z.id(), z.nombre(), z.tipoAmenaza(), z.localidad(), p.orden(), r.medidaPrincipal(), nivel);
        }).toList();
    }
}
