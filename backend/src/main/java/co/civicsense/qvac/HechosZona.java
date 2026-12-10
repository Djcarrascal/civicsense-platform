package co.civicsense.qvac;

import co.civicsense.plan.Resumen;
import co.civicsense.plan.ServicioPlan.RankingGlobal;
import co.civicsense.riesgo.Factor;
import co.civicsense.riesgo.NivelRiesgo;
import co.civicsense.territorio.RepositorioTerritorio.CruceAmenaza;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.stream.Collectors;

/** Lo único que ve el modelo: agregados de la zona, ya redactados. Sin identificadores de inmuebles ni datos de hogares. */
record HechosZona(String nombre, Resumen r, List<CruceAmenaza> amenazas, String prioridad, RankingGlobal ranking) {
    HechosZona(String nombre, Resumen r, List<CruceAmenaza> amenazas, String prioridad) {
        this(nombre, r, amenazas, prioridad, null);
    }
    static final Map<Factor, String> FACTOR = Map.of(Factor.AMENAZA, "amenaza del sitio", Factor.VULNERABILIDAD_FISICA, "vulnerabilidad física",
            Factor.VULNERABILIDAD_SOCIAL, "vulnerabilidad social", Factor.EXPOSICION, "exposición");
    private static final Map<String, String> AMENAZA = Map.of("inundacion", "inundación", "deslizamiento", "deslizamiento", "incendio_forestal", "incendio de cobertura vegetal");

    List<String> lineas() {
        List<String> l = new ArrayList<>();
        l.add("Zona: " + nombre.replaceAll("\\s+", " "));
        l.add("Prioridad: " + prioridad);
        l.add("Tipo de amenaza del territorio: " + (amenazas.isEmpty() ? "ninguna registrada" : amenazasTexto()));
        l.add("Inmuebles: " + r.inmuebles() + "; hogares: " + r.hogares() + "; personas: " + r.personas());
        l.add("Inmuebles en riesgo crítico: " + nivel(NivelRiesgo.CRITICO) + "; alto: " + nivel(NivelRiesgo.ALTO)
                + "; medio: " + nivel(NivelRiesgo.MEDIO) + "; bajo: " + nivel(NivelRiesgo.BAJO));
        l.add("Riesgo promedio: " + n(r.riesgoPromedio()) + " de 100; riesgo máximo: " + r.riesgoMaximo() + " de 100");
        l.add("Factores de riesgo, de mayor a menor aporte promedio al puntaje: " + aportes());
        var v = r.vulnerablesCritico();
        l.add("En inmuebles críticos viven " + v.menores5() + " menores de 5 años, " + v.adultosMayores() + " adultos mayores y " + v.discapacidad() + " personas con discapacidad");
        l.add("Medida principal propuesta: " + medida(r.medidaPrincipal().name()) + ". Razón: " + r.reglaPrincipal());
        l.add("Qué hacer en la zona: " + r.queHacer());
        r.medidas().forEach(m -> l.add("Grupo " + medida(m.medida().name()) + ": " + m.inmuebles() + " inmuebles, " + m.personas() + " personas, costo de referencia " + millones(m.costoCop())));
        l.add("Costo de referencia total: " + millones(r.costoTotalCop()));
        l.add("Escenario si se ejecuta la propuesta: los inmuebles críticos pasarían de " + r.meta().criticosAntes() + " a " + r.meta().criticosDespues());
        l.add("Información faltante: " + r.informacion().sinVisita() + " inmuebles sin visita técnica; " + r.informacion().datosFaltantes()
                + " sin material o estado estructural; " + r.informacion().construccionesNuevas() + " construcciones de 2026 por verificar");
        if (ranking != null) {
            if (ranking.barrioMasPerjudicado() != null && ranking.barrioMenosPerjudicado() != null) {
                l.add("Ranking municipal de barrios: el barrio más perjudicado es " + ranking.barrioMasPerjudicado()
                        + " y el menos perjudicado es " + ranking.barrioMenosPerjudicado());
            }
            if (ranking.zonaMasPrioritaria() != null && ranking.zonaMenosPrioritaria() != null) {
                l.add("Ranking municipal de zonas de amenaza: la zona más prioritaria es " + ranking.zonaMasPrioritaria()
                        + " y la menos prioritaria es " + ranking.zonaMenosPrioritaria());
            }
        }
        return l;
    }

    int nivel(NivelRiesgo n) { return r.porNivel().get(n).inmuebles(); }
    String amenazasTexto() { return amenazas.stream().map(a -> AMENAZA.get(a.tipoAmenaza())).distinct().collect(Collectors.joining(", ")); }
    String aportes() {
        return r.aportePromedio().entrySet().stream().sorted(Map.Entry.comparingByValue(Comparator.reverseOrder()))
                .map(e -> FACTOR.get(e.getKey()) + " " + n(e.getValue()) + " puntos").collect(Collectors.joining(", "));
    }
    static String medida(String m) { return m.toLowerCase(Locale.ROOT); }
    static String n(double v) { return (v == Math.rint(v) ? String.valueOf((long) v) : String.valueOf(v)).replace('.', ','); }
    static String millones(long cop) { return n(Math.round(cop / 100_000.0) / 10.0) + " millones de pesos"; }
}
