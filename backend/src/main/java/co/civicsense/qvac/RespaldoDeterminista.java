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
