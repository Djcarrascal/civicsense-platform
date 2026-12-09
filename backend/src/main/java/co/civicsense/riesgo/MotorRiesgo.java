package co.civicsense.riesgo;

import java.util.Comparator;
import java.util.EnumMap;
import java.util.Map;
import org.springframework.stereotype.Component;

/** Puntaje oficial: suma ponderada, determinista. Ningún modelo generativo interviene aquí. */
@Component
public class MotorRiesgo {
    /** Cambiar reglas o pesos exige cambiar la versión: forma parte de la huella de recarga. */
    public static final String METODOLOGIA = "CS-1.0";

    public record Resultado(int puntaje, NivelRiesgo nivel, Map<Factor, Double> aportes, Factor dominante) {}

    private final PesosRiesgo pesos;

    public MotorRiesgo(PesosRiesgo pesos) {
        this.pesos = pesos;
    }

    public Resultado evaluar(Factores f) {
        Map<Factor, Double> aportes = new EnumMap<>(Factor.class);
        double suma = 0;
        for (Factor x : Factor.values()) {
            double aporte = pesos.de(x) * f.valor(x);
            suma += aporte;
            aportes.put(x, Math.round(aporte * 100) / 100.0);
        }
        // El épsilon evita que 49,5 representado como 49,4999… caiga al nivel inferior.
        int puntaje = (int) Math.min(100, Math.round(suma + 1e-9));
        Factor dominante = aportes.entrySet().stream()
                .max(Comparator.<Map.Entry<Factor, Double>>comparingDouble(Map.Entry::getValue)
                        .thenComparing(Map.Entry::getKey, Comparator.reverseOrder()))
                .orElseThrow().getKey();
        return new Resultado(puntaje, NivelRiesgo.de(puntaje), aportes, dominante);
    }

    public PesosRiesgo pesos() { return pesos; }
}
