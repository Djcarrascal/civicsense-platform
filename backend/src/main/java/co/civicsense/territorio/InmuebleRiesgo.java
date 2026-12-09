package co.civicsense.territorio;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;

/** Inmueble con sus evaluaciones por amenaza. La población llega agregada: aquí nunca hay datos de un hogar. */
public record InmuebleRiesgo(String id, String barrio, String localidad, double longitud, double latitud, String uso, String ocupacion,
                             String material, String estado, Integer anioConstruccion, Boolean alcantarillado, LocalDate ultimaVisita,
                             boolean coordCorregida, boolean barrioNormalizado, boolean faltaEstado, boolean faltaMaterial,
                             boolean construccionNueva, boolean sinVisita, int hogares, int personas, int menores5, int adultosMayores,
                             int discapacidad, List<Evaluacion> evaluaciones) {

    /** Consolidación entre amenazas: el máximo. Los puntajes de amenazas distintas nunca se suman. */
    public static Evaluacion mayor(List<Evaluacion> es) {
        return es.stream().max(Comparator.comparingInt(Evaluacion::puntaje)
                .thenComparing(Evaluacion::idZona, Comparator.reverseOrder())).orElseThrow();
    }

    public Evaluacion principal() { return mayor(evaluaciones); }

    public boolean faltanDatos() { return faltaEstado || faltaMaterial; }

    /** Calidad de la información: es independiente del nivel de riesgo y nunca lo modifica. */
    public String calidad() {
        int vacios = (faltanDatos() ? 1 : 0) + (sinVisita ? 1 : 0);
        return vacios == 0 ? "SUFICIENTE" : vacios == 1 ? "PARCIAL" : "INSUFICIENTE";
    }

    public List<String> advertencias() {
        List<String> a = new ArrayList<>();
        if (faltaEstado) a.add("Falta el estado estructural: se usó un valor intermedio, el puntaje puede subir o bajar tras la visita");
        if (faltaMaterial) a.add("Falta el material predominante: se usó un valor intermedio, el puntaje puede subir o bajar tras la visita");
        if (sinVisita) a.add("Nunca ha tenido visita técnica: conviene inspeccionar antes de decidir");
        if (construccionNueva) a.add("Construcción de 2026 en zona de amenaza: verificar ocupación reciente");
        if (coordCorregida) a.add("La fuente traía latitud y longitud invertidas; se corrigieron");
        return a;
    }
}
