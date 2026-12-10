package co.civicsense.plan;

import co.civicsense.riesgo.Factor;
import co.civicsense.riesgo.NivelRiesgo;
import java.util.List;
import java.util.Map;

/** Indicadores de un conjunto de inmuebles únicos. */
public record Resumen(int inmuebles, int hogares, int personas, Map<NivelRiesgo, Conteo> porNivel, double riesgoPromedio, int riesgoMaximo,
                      int criticos, PoblacionVulnerable vulnerablesCritico, int vulnerablesAltoCritico,
                      Map<Factor, Double> aportePromedio, Map<Factor, Integer> factorDominante, Informacion informacion,
                      Medida medidaPrincipal, String reglaPrincipal, String queHacer, List<GrupoMedida> medidas, Long costoTotalCop, Meta meta) {
    public record Conteo(int inmuebles, int personas) {}
    /** Las categorías pueden solaparse: una misma persona puede contar en dos. */
    public record PoblacionVulnerable(int menores5, int adultosMayores, int discapacidad) {}
    public record Informacion(int sinVisita, int datosFaltantes, int construccionesNuevas) {}
    public record GrupoMedida(Medida medida, int inmuebles, int hogares, int personas, long costoCop, String regla) {}
    /** Escenario hipotético si se ejecuta la propuesta completa. */
    public record Meta(int criticosAntes, int criticosDespues, int criticosQueBajan, int personasQueBajan,
                       double promedioAntes, double promedioDespues) {}
    public record Escenario(String nombre, int inmueblesIntervenidos, int criticosAntes, int criticosDespues,
                            double promedioAntes, double promedioDespues, double reduccionPromedio, long costoCop,
                            int inmueblesQueBajan, int personasQueBajan) {}
}
