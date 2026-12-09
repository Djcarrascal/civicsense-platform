package co.civicsense.plan;

import co.civicsense.riesgo.NivelRiesgo;
import co.civicsense.territorio.Evaluacion;
import java.util.Map;

/** Reglas explícitas, evaluadas en orden. Toda medida es una propuesta sujeta a decisión humana. */
public final class ReglasMedida {
    public record Decision(Medida medida, String regla) {}

    static final double AMENAZA_REUBICAR = 90, FISICA_REUBICAR = 70;
    static final double ZONA_REUBICAR = 0.20, ZONA_MITIGAR = 0.40, ZONA_VIGILAR = 0.25;

    private ReglasMedida() {}

    public static Decision paraInmueble(Caso c) {
        Evaluacion e = c.principal();
        var i = c.inmueble();
        boolean severo = e.nivel().compareTo(NivelRiesgo.ALTO) >= 0;
        if (e.nivel() == NivelRiesgo.CRITICO && e.factores().amenaza() >= AMENAZA_REUBICAR
                && e.factores().vulnerabilidadFisica() >= FISICA_REUBICAR && i.hogares() > 0 && !i.faltanDatos() && !i.sinVisita()) {
            return new Decision(Medida.REUBICAR, "Riesgo crítico, amenaza ≥ 90 y vulnerabilidad física ≥ 70, con visita técnica y datos estructurales completos");
        }
        if (severo) return new Decision(Medida.MITIGAR, "Riesgo alto o crítico que puede reducirse con obra o mejoramiento");
        if (i.construccionNueva() || i.sinVisita() || i.faltanDatos()) {
            return new Decision(Medida.VIGILAR, "Riesgo medio o bajo con construcción de 2026, sin visita o con datos faltantes");
        }
        return new Decision(Medida.COMUNICAR, "Riesgo medio o bajo con información suficiente");
    }

    /** Medida principal de una zona según la composición de sus inmuebles. */
    static Decision paraZona(int total, int severos, Map<Medida, Integer> n) {
        double reubicar = parte(n, Medida.REUBICAR, total), vigilar = parte(n, Medida.VIGILAR, total), severo = (double) severos / total;
        if (reubicar >= ZONA_REUBICAR) return decision(Medida.REUBICAR, reubicar, "de los inmuebles cumple la regla de reubicación (umbral 20 %)");
        if (severo >= ZONA_MITIGAR) return decision(Medida.MITIGAR, severo, "de los inmuebles está en riesgo alto o crítico (umbral 40 %)");
        if (vigilar >= ZONA_VIGILAR) return decision(Medida.VIGILAR, vigilar, "de los inmuebles necesita inspección o control de ocupación (umbral 25 %)");
        return decision(Medida.COMUNICAR, severo, "de los inmuebles está en riesgo alto o crítico: no alcanza los umbrales de las demás medidas");
    }

    private static double parte(Map<Medida, Integer> n, Medida m, int total) { return (double) n.getOrDefault(m, 0) / total; }

    private static Decision decision(Medida m, double parte, String texto) {
        return new Decision(m, "El " + Math.round(parte * 100) + " % " + texto);
    }
}
