package co.civicsense.plan;

import co.civicsense.riesgo.NivelRiesgo;
import co.civicsense.territorio.Evaluacion;
import co.civicsense.territorio.InmuebleRiesgo;
import java.util.Map;

/** Reglas explícitas, evaluadas en orden. Toda medida es una propuesta sujeta a decisión humana. */
public final class ReglasMedida {
    public record Decision(Medida medida, String regla) {}

    static final double AMENAZA_REUBICAR = 90, FISICA_REUBICAR = 70;
    static final double ZONA_REUBICAR = 0.20, ZONA_MITIGAR = 0.40, ZONA_CRITICO = 0.05, ZONA_VIGILAR = 0.25;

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
        if (porVerificar(i)) {
            return new Decision(Medida.VIGILAR, "Riesgo medio o bajo con construcción de 2026, sin visita o con datos faltantes");
        }
        return new Decision(Medida.COMUNICAR, "Riesgo medio o bajo con información suficiente");
    }

    /** Sin visita, con datos estructurales faltantes o construido en 2026: hay que verificarlo en campo. */
    static boolean porVerificar(InmuebleRiesgo i) { return i.sinVisita() || i.faltanDatos() || i.construccionNueva(); }

    /**
     * Medida principal de una zona según la composición de sus inmuebles. Las obras van donde ya hay
     * riesgo crítico; donde casi no lo hay, primero se verifica en campo.
     */
    static Decision paraZona(int total, int criticos, int severos, int porVerificar, Map<Medida, Integer> n) {
        double reubicar = parte(n, Medida.REUBICAR, total), critico = (double) criticos / total;
        double severo = (double) severos / total, verificar = (double) porVerificar / total;
        if (reubicar >= ZONA_REUBICAR) return new Decision(Medida.REUBICAR, "El " + pct(reubicar) + " de los inmuebles cumple la regla de reubicación (mínimo 20 %)");
        if (severo >= ZONA_MITIGAR && critico >= ZONA_CRITICO) {
            return new Decision(Medida.MITIGAR, "El " + pct(severo) + " de los inmuebles está en riesgo alto o crítico (mínimo 40 %) y el "
                    + pct(critico) + " en crítico (mínimo 5 %)");
        }
        String motivo = critico >= ZONA_CRITICO ? "Menos del 40 % está en riesgo alto o crítico" : criticos == 0 ? "No hay inmuebles críticos" : "Menos del 5 % está en riesgo crítico";
        if (verificar >= ZONA_VIGILAR) {
            return new Decision(Medida.VIGILAR, motivo + " y el " + pct(verificar) + " no tiene visita, le faltan datos o es construcción de 2026 (mínimo 25 %)");
        }
        return new Decision(Medida.COMUNICAR, motivo + " y solo el " + pct(verificar) + " necesita verificación en campo");
    }

    private static double parte(Map<Medida, Integer> n, Medida m, int total) { return (double) n.getOrDefault(m, 0) / total; }

    private static String pct(double parte) { return Math.round(parte * 100) + " %"; }
}
