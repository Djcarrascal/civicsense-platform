package co.civicsense.qvac;

import co.civicsense.riesgo.NivelRiesgo;
import java.text.Normalizer;
import java.util.Locale;
import java.util.stream.Collectors;

/** Respuesta por plantillas cuando QVAC no está o su respuesta no pasa la validación. */
final class RespaldoDeterminista {
    private RespaldoDeterminista() {}

    static String responder(HechosZona h, String pregunta) {
        String q = Normalizer.normalize(pregunta, Normalizer.Form.NFD).replaceAll("\\p{M}", "").toLowerCase(Locale.ROOT);
        var r = h.r();
        if (h.ranking() != null && q.matches(".*(mas perjudicad|menos perjudicad|mas afectad|menos afectad|peor barrio|mejor barrio|mas critic|menos critic|mas prioritari|menos prioritari|ranking).*")) {
            var g = h.ranking();
            var partes = new java.util.ArrayList<String>();
            if (g.barrioMasPerjudicado() != null && g.barrioMenosPerjudicado() != null) {
                partes.add("Según el ranking municipal de barrios, el más perjudicado es " + g.barrioMasPerjudicado()
                        + " y el menos perjudicado es " + g.barrioMenosPerjudicado() + ".");
            }
            if (g.zonaMasPrioritaria() != null && g.zonaMenosPrioritaria() != null) {
                partes.add("En zonas de amenaza, la más prioritaria es " + g.zonaMasPrioritaria()
                        + " y la menos prioritaria es " + g.zonaMenosPrioritaria() + ".");
            }
            if (!partes.isEmpty()) return String.join(" ", partes);
        }
        if (q.matches(".*(cambiaria|escenario|impacto|ejecuta).*")) {
            return "Si se ejecutara la propuesta, los inmuebles críticos pasarían de " + r.meta().criticosAntes()
                    + " a " + r.meta().criticosDespues() + ". Es un escenario sujeto a los supuestos del plan.";
        }
        if (q.contains("prioridad") || q.contains("prioritaria")) {
            return "En el ordenamiento de " + h.nombre() + " consta «" + h.prioridad() + "». La zona tiene " + r.criticos()
                    + " inmuebles en riesgo crítico y un puntaje promedio de " + HechosZona.n(r.riesgoPromedio()) + " sobre 100.";
        }
        if (q.matches(".*(falta|adicional|informacion|datos|confiab).*")) {
            return "Antes de decidir hace falta completar información: " + r.informacion().sinVisita() + " inmuebles no tienen visita técnica, "
                    + r.informacion().datosFaltantes() + " no registran material o estado estructural y " + r.informacion().construccionesNuevas()
                    + " son construcciones de 2026 por verificar.";
        }
        if (q.matches(".*(medida|prevent|recom|hacer|interven|cost|cuesta).*")) {
            return "La propuesta principal es " + HechosZona.medida(r.medidaPrincipal().name()) + ". " + r.reglaPrincipal() + ". Por grupos: "
                    + r.medidas().stream().map(m -> HechosZona.medida(m.medida().name()) + " en " + m.inmuebles() + " inmuebles ("
                    + HechosZona.millones(m.costoCop()) + ")").collect(Collectors.joining("; "))
                    + ". Son propuestas con costos de referencia, sujetas a evaluación técnica.";
        }
        if (q.matches(".*(factor|causa|explica).*")) {
            return "El puntaje promedio es " + HechosZona.n(r.riesgoPromedio()) + " de 100. Lo que más aporta: " + h.aportes() + ".";
        }
        if (q.matches(".*(cuant|critic).*")) {
            return "Hay " + r.criticos() + " inmuebles en riesgo crítico y " + h.nivel(NivelRiesgo.ALTO) + " en riesgo alto, de un total de "
                    + r.inmuebles() + ". En la zona viven " + r.personas() + " personas en " + r.hogares() + " hogares.";
        }
        return h.nombre() + " reúne " + r.inmuebles() + " inmuebles y " + r.personas() + " personas, con " + r.criticos() + " inmuebles en riesgo crítico y "
                + h.nivel(NivelRiesgo.ALTO) + " en alto. Los factores que más pesan son: " + h.aportes() + ". La medida principal propuesta es "
                + HechosZona.medida(r.medidaPrincipal().name()) + ".";
    }
}
