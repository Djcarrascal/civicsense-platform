package co.civicsense.plan;

import co.civicsense.riesgo.Factores;
import co.civicsense.riesgo.MotorRiesgo;
import co.civicsense.territorio.Evaluacion;
import java.util.List;
import org.springframework.stereotype.Component;

/** Escenarios hipotéticos: recalcula el puntaje con el mismo motor y no modifica ningún dato. */
@Component
public class SimuladorMedidas {
    static final double REDUCCION_AMENAZA = 0.35, REDUCCION_FISICA = 0.30, FISICA_MEJORABLE = 60;

    public static final List<String> SUPUESTOS = List.of(
            "Mitigar reduce 35 % la amenaza tratada; si la vulnerabilidad física es ≥ 60, el mejoramiento la reduce 30 %",
            "Reubicar retira el inmueble del área expuesta: su puntaje pasa a 0",
            "Vigilar y comunicar no reducen el puntaje: evitan que crezca la exposición y preparan a las familias",
            "Los porcentajes son supuestos del equipo, no resultados de ingeniería");

    private final MotorRiesgo motor;

    SimuladorMedidas(MotorRiesgo motor) { this.motor = motor; }

    public int puntajeDespues(Caso c, Medida m) {
        Evaluacion tratada = c.principal();
        return switch (m) {
            case REUBICAR -> 0;
            case VIGILAR, COMUNICAR -> tratada.puntaje();
            // La obra solo actúa sobre la amenaza tratada; las demás amenazas del inmueble siguen ahí.
            case MITIGAR -> c.evaluaciones().stream().mapToInt(e -> {
                Factores f = e.factores();
                double amenaza = e == tratada ? f.amenaza() * (1 - REDUCCION_AMENAZA) : f.amenaza();
                double fisica = requiereMejoramiento(f) ? f.vulnerabilidadFisica() * (1 - REDUCCION_FISICA) : f.vulnerabilidadFisica();
                return motor.evaluar(new Factores(amenaza, fisica, f.vulnerabilidadSocial(), f.exposicion())).puntaje();
            }).max().orElseThrow();
        };
    }

    static boolean requiereMejoramiento(Factores f) { return f.vulnerabilidadFisica() >= FISICA_MEJORABLE; }
}
