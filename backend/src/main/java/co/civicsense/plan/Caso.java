package co.civicsense.plan;

import co.civicsense.territorio.Evaluacion;
import co.civicsense.territorio.InmuebleRiesgo;
import java.util.List;

/**
 * Un inmueble visto desde un alcance: todas sus amenazas (zona dibujada, totales) o solo una
 * (plan de una zona de amenaza concreta).
 */
public record Caso(InmuebleRiesgo inmueble, List<Evaluacion> evaluaciones) {
    public static Caso consolidado(InmuebleRiesgo i) { return new Caso(i, i.evaluaciones()); }

    public static Caso paraZona(InmuebleRiesgo i, String idZona) {
        return new Caso(i, i.evaluaciones().stream().filter(e -> e.idZona().equals(idZona)).toList());
    }

    public Evaluacion principal() { return InmuebleRiesgo.mayor(evaluaciones); }
}
