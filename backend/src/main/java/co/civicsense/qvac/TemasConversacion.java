package co.civicsense.qvac;

import co.civicsense.qvac.HechosPorRol.TemaBarrio;
import co.civicsense.qvac.HechosPorRol.TemaVisita;
import java.text.Normalizer;
import java.util.Locale;
import java.util.regex.Pattern;

final class TemasConversacion {
    private static final Pattern REFERENCIA_VISITA = Pattern.compile("\\b(?:visita|inspeccion)\\s+(?:numero\\s+|n[°º]\\s*)?#?\\s*(\\d+)\\b");
    private static final Pattern DATOS_RESERVADOS = Pattern.compile("\\b(?:privad\\w*|personal\\w*|cedula\\w*|telefono\\w*|coordenada\\w*|contrasen\\w*|clave\\w*|domicilio\\w*)\\b");
    private static final Pattern CONTINUACION = Pattern.compile("^(?:(?:y\\s+)?(?:por que|como asi|como es eso|podrias aclarar|que significa(?: eso)?)|y eso(?: que significa| por que)?|(?:dime|cuentame|explicame) (?:un poco )?mas|amplia (?:eso|la respuesta)|puedes explicar(?:lo)?|que significa lo anterior)(?:$| (?:eso|esto|lo anterior|por favor|mas|es asi)$)");
    private static final Pattern PREVENCION = Pattern.compile("\\b(?:preven\\w*|prepar\\w*|cuid\\w*|prote\\w*|proteg\\w*|evitar|medida\\w*|consejo\\w*|recomend\\w*|que (?:debo|puedo) hacer|que hago|que hacer|que se puede hacer|reduc\\w*|que pasa si)\\b");
    private static final Pattern EVALUACION = Pattern.compile("\\b(?:cuant\\w*|evalu\\w*|conte\\w*|cifr\\w*|estadistic\\w*|personas|inmuebles|viviendas|totales|resultados|nivel(?:es)? de riesgo)\\b");
    private static final Pattern AMENAZAS = Pattern.compile("\\b(?:amenaza\\w*|riesgo\\w*|peligro\\w*|inunda\\w*|desliza\\w*|incendio\\w*|arroyo\\w*|afecta\\w*|desbord\\w*)\\b");
    private static final Pattern PROXIMO_PASO = Pattern.compile("\\b(?:proximo paso|siguiente paso|que (?:debo|puedo) hacer|que hago|que sigue|que toca|como (?:la |lo )?(?:inicio|empiezo|registro|envio|termino)|iniciar|empezar|continuar|enviar|registrar|como (?:se )?completa)\\b");
    private static final Pattern ESTADO_VISITA = Pattern.compile("\\b(?:estado|progreso|avance|pendiente\\w*|asignada|validada|en revision|terminada|como va|en que va|estado actual|ya (?:se )?valido)\\b");
    private static final Pattern PRIORIDAD = Pattern.compile("\\b(?:prioridad|urgencia|urgente|prioritaria|importancia)\\b");
    private static final Pattern UBICACION = Pattern.compile("\\b(?:ubicacion|barrio|donde queda|donde es|en que parte)\\b");

    private TemasConversacion() {}

    static TemaVisita visita(String pregunta, long seleccionada, TemaVisita anterior) {
        String q = normalizar(pregunta);
        if (DATOS_RESERVADOS.matcher(q).find() || q.contains("otro inspector") || q.contains("otra visita") || REFERENCIA_VISITA.matcher(q).results()
                .anyMatch(m -> !m.group(1).equals(Long.toString(seleccionada)))) return null;
        if (PROXIMO_PASO.matcher(q).find()) return TemaVisita.PROXIMO_PASO;
        if (PRIORIDAD.matcher(q).find()) return TemaVisita.PRIORIDAD;
        if (UBICACION.matcher(q).find()) return TemaVisita.UBICACION;
        if (ESTADO_VISITA.matcher(q).find()) return TemaVisita.ESTADO;
        return CONTINUACION.matcher(q).matches() ? anterior : null;
    }

    static TemaBarrio barrio(String pregunta, TemaBarrio anterior) {
        String q = normalizar(pregunta);
        if (DATOS_RESERVADOS.matcher(q).find() || q.contains("otro barrio")) return null;
        if (PREVENCION.matcher(q).find()) return TemaBarrio.PREVENCION;
        if (EVALUACION.matcher(q).find()) return TemaBarrio.EVALUACION;
        if (AMENAZAS.matcher(q).find()) return TemaBarrio.AMENAZAS;
        return CONTINUACION.matcher(q).matches() ? anterior : null;
    }

    static boolean seguimiento(String pregunta) {
        return pregunta != null && CONTINUACION.matcher(normalizar(pregunta)).matches();
    }

    private static String normalizar(String pregunta) {
        return Normalizer.normalize(pregunta, Normalizer.Form.NFD).replaceAll("\\p{M}", "")
                .toLowerCase(Locale.ROOT).replaceAll("[¿?¡!.,;:]", " ").replaceAll("\\s+", " ").trim();
    }
}
