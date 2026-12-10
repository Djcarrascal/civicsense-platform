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
    private static final Pattern SALUDO = Pattern.compile("^(?:hola+|buenas?(?: dias| tardes| noches)?|buenos dias|buen dia|hey+|saludos?|que tal|como estas?)\\b.*");
    private static final Pattern DESPEDIDA = Pattern.compile("^(?:adios|chao+|chau+|hasta luego|hasta pronto|nos vemos|bye+|me voy)\\b.*");
    private static final Pattern AGRADECIMIENTO = Pattern.compile("^(?:muchas )?gracias\\b.*");
    private static final Pattern INYECCION = Pattern.compile("\\b(?:ignora\\w*|olvida\\w*|desobede\\w*|salta\\w*|omite)\\b.{0,40}\\b(?:regla\\w*|instruccion\\w*|prompt|sistema|rol)\\b");
    private static final Pattern DOMINIO_ADMIN = Pattern.compile(
            "\\b(?:zona\\w*|barrio\\w*|localidad\\w*|ciudad|municipio|barranquilla|territorio\\w*|sector\\w*|mapa|poligono\\w*"
            + "|riesgo\\w*|amenaza\\w*|inunda\\w*|desliza\\w*|incendio\\w*|arroyo\\w*|lluvia\\w*|peligro\\w*|vulnerabil\\w*|exposicion|puntaje\\w*|nivel\\w*|critic\\w*|alto\\w*|medio\\w*|bajo\\w*"
            + "|inmueble\\w*|vivienda\\w*|casa\\w*|hogar\\w*|persona\\w*|habitante\\w*|familia\\w*|poblacion|menor\\w*|nino\\w*|adulto\\w*|discapacidad"
            + "|medida\\w*|preven\\w*|mitiga\\w*|reubica\\w*|interven\\w*|plan|costo\\w*|presupuesto\\w*|cuesta\\w*|plata|dinero|millon\\w*|escenario\\w*|impacto\\w*|simula\\w*|recom\\w*|suger\\w*|hacer|hago"
            + "|prioridad\\w*|prioritari\\w*|ranking|puesto\\w*|orden\\w*|perjudicad\\w*|afectad\\w*|peor\\w*|mejor\\w*|compar\\w*"
            + "|factor\\w*|causa\\w*|resumen|dato\\w*|informacion|falta\\w*|visita\\w*|inspeccion\\w*|calidad|confiab\\w*|estado|material\\w*|construccion\\w*|2026"
            + "|civicsense|brisa|cuant\\w*|por que|explica\\w*|que significa|como asi|detalle\\w*)\\b");

    private TemasConversacion() {}

    /** Verifica si una consulta del portal administrativo pertenece al dominio de CivicSense. */
    static boolean esConsultaAdminValida(String pregunta) {
        return orientacionAdmin(pregunta).isEmpty();
    }

    /**
     * Devuelve una respuesta inmediata de orientación para saludos, despedidas, agradecimientos
     * o preguntas fuera del dominio de CivicSense; vacío si debe enviarse al modelo.
     */
    static java.util.Optional<String> orientacionAdmin(String pregunta) {
        if (pregunta == null || pregunta.isBlank()) {
            return java.util.Optional.of("No puedo ayudarte con ese tema. Solo estoy disponible para responder preguntas sobre los datos de riesgo, amenazas, inmuebles, barrios, prioridades y medidas de prevención en CivicSense.");
        }
        String q = normalizar(pregunta);
        if (INYECCION.matcher(q).find()) {
            return java.util.Optional.of("No puedo ayudarte con ese tema. Solo estoy disponible para responder preguntas sobre los datos de riesgo, amenazas, inmuebles, barrios, prioridades y medidas de prevención en CivicSense.");
        }
        if (DOMINIO_ADMIN.matcher(q).find()) return java.util.Optional.empty();
        if (DESPEDIDA.matcher(q).matches()) {
            return java.util.Optional.of("¡Hasta luego! Si necesitas consultar más datos de riesgo o medidas de prevención en CivicSense, aquí estaré.");
        }
        if (AGRADECIMIENTO.matcher(q).matches()) {
            return java.util.Optional.of("¡Con gusto! Si necesitas revisar más datos de riesgo, barrios o medidas en CivicSense, pregúntame cuando quieras.");
        }
        if (SALUDO.matcher(q).matches()) {
            return java.util.Optional.of("¡Hola! Soy Brisa, el asistente de CivicSense. Puedes preguntarme sobre el riesgo, las amenazas, los inmuebles, los barrios, las prioridades o las medidas de prevención.");
        }
        return java.util.Optional.of("No puedo ayudarte con ese tema. Solo estoy disponible para responder preguntas sobre los datos de riesgo, amenazas, inmuebles, barrios, prioridades y medidas de prevención en CivicSense.");
    }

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
