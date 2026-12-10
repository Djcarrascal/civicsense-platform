package co.civicsense.qvac;

import co.civicsense.comun.ErrorNegocio;
import co.civicsense.plan.Caso;
import co.civicsense.plan.ReglasMedida;
import co.civicsense.plan.ServicioPlan;
import co.civicsense.territorio.RepositorioTerritorio;
import java.util.ArrayList;
import java.util.List;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

@Service
class HechosPorRol {
    enum TemaVisita { ESTADO, PROXIMO_PASO, PRIORIDAD, UBICACION }
    enum TemaBarrio { AMENAZAS, PREVENCION, EVALUACION }
    record Visita(String estado, String prioridad, String barrio) {}
    record ConsultaHechos(String pregunta, List<String> hechos, String tema) {
        static ConsultaHechos aclarar(String texto) { return new ConsultaHechos(texto, List.of(), null); }
    }

    private final JdbcClient db;
    private final ServicioPlan plan;
    private final RepositorioTerritorio territorio;

    HechosPorRol(JdbcClient db, ServicioPlan plan, RepositorioTerritorio territorio) {
        this.db = db;
        this.plan = plan;
        this.territorio = territorio;
    }

    ConsultaHechos visita(String inspector, long id, TemaVisita sugerido, String pregunta, TemaVisita anterior) {
        var visita = db.sql("""
                SELECT x.estado, x.prioridad, i.barrio
                FROM inspecciones x LEFT JOIN inmuebles i ON i.id_inmueble = x.inmueble
                WHERE x.id = :id AND x.inspector = :inspector
                """).param("id", id).param("inspector", inspector).query(Visita.class).optional()
                .orElseThrow(() -> ErrorNegocio.noEncontrado("La inspección"));
        TemaVisita tema = sugerido == null ? TemasConversacion.visita(pregunta, id, anterior) : sugerido;
        if (tema == null) return ConsultaHechos.aclarar("Puedo ayudarte con el estado, la prioridad, el barrio y el siguiente paso de la visita seleccionada. ¿Qué quieres saber sobre esa visita?");
        String estado = switch (visita.estado()) {
            case "ASIGNADA" -> "asignada";
            case "EN_PROGRESO" -> "en progreso";
            case "EN_REVISION" -> "en revisión";
            case "VALIDADA" -> "validada";
            default -> throw new IllegalStateException("Estado de visita desconocido");
        };
        String paso = switch (visita.estado()) {
            case "ASIGNADA" -> "Puedes iniciar la visita desde Trabajo de campo.";
            case "EN_PROGRESO" -> "Registra el estado estructural y los hallazgos, y envía la visita a revisión.";
            case "EN_REVISION" -> "La visita está pendiente de validación por un administrador.";
            default -> "La visita ya fue validada.";
        };
        String prioridad = "La prioridad asignada es " + visita.prioridad().toLowerCase(java.util.Locale.ROOT) + ".";
        String ubicacion = visita.barrio() == null ? "Esta visita no tiene un barrio asociado en la base vigente."
                : "La ubicación corresponde al barrio " + limpiar(visita.barrio()) + ".";
        var hechos = switch (tema) {
            case ESTADO -> List.of("La visita está " + estado + ".", prioridad, ubicacion);
            case PROXIMO_PASO -> List.of(paso, prioridad, ubicacion);
            case PRIORIDAD -> List.of(prioridad, "La visita está " + estado + ".");
            case UBICACION -> List.of(ubicacion);
        };
        if (sugerido == null && TemasConversacion.seguimiento(pregunta)) {
            hechos = switch (tema) {
                case ESTADO, PROXIMO_PASO -> List.of("La visita está " + estado + ". " + paso, prioridad);
                case PRIORIDAD -> List.of(prioridad + " La prioridad se registra al asignar la visita.");
                case UBICACION -> List.of(ubicacion + " En Trabajo de campo puedes consultar el mapa de tus visitas.");
            };
        }
        var consulta = switch (tema) {
            case ESTADO -> "¿En qué estado está la visita?";
            case PROXIMO_PASO -> "¿Cuál es el próximo paso?";
            case PRIORIDAD -> "¿Qué prioridad tiene la visita?";
            case UBICACION -> "¿En qué barrio está la visita?";
        };
        return new ConsultaHechos(consulta, hechos, tema.name());
    }

    ConsultaHechos barrio(String nombre, String localidad, TemaBarrio sugerido, String texto, TemaBarrio anterior) {
        var barrio = plan.barrios().stream().filter(b -> b.barrio().equals(nombre) && b.localidad().equals(localidad))
                .findFirst().orElseThrow(() -> ErrorNegocio.noEncontrado("El barrio"));
        TemaBarrio tema = sugerido == null ? TemasConversacion.barrio(texto, anterior) : sugerido;
        if (tema == null) return ConsultaHechos.aclarar("Puedo responder sobre las amenazas, los datos públicos y la prevención en el barrio seleccionado. ¿Qué quieres saber sobre tu barrio?");
        var tipos = territorio.zonasAmenaza().stream().filter(z -> barrio.zonas().contains(z.id()))
                .map(RepositorioTerritorio.ZonaAmenaza::tipoAmenaza).distinct().toList();
        var hechos = new ArrayList<String>();
        var pregunta = switch (tema) {
            case AMENAZAS -> "¿Qué amenazas se identificaron en mi barrio?";
            case PREVENCION -> "¿Qué puedo hacer para prevenir riesgos?";
            case EVALUACION -> "¿Qué dice la evaluación pública del barrio?";
        };
        switch (tema) {
            case AMENAZAS -> {
                for (var tipo : tipos) hechos.add("En las zonas evaluadas del barrio se identificó amenaza de " + nombreAmenaza(tipo) + ".");
                if (hechos.isEmpty()) hechos.add("No hay un tipo de amenaza publicado para las zonas evaluadas de este barrio.");
            }
            case PREVENCION -> {
                for (var tipo : tipos) hechos.add(prevencion(tipo));
                if (hechos.isEmpty()) hechos.add("Consulta las orientaciones de prevención del portal ciudadano.");
            }
            case EVALUACION -> {
                if (barrio.inmuebles() != null && barrio.personas() != null) {
                    hechos.add("Se evaluaron " + barrio.inmuebles() + " inmuebles en zonas de amenaza, donde viven " + barrio.personas() + " personas.");
                }
                if (barrio.enRiesgoAlto() != null) {
                    hechos.add(barrio.enRiesgoAlto() == 0 ? "Ningún inmueble evaluado está en riesgo alto o crítico."
                            : barrio.enRiesgoAlto() + " inmuebles evaluados están en riesgo alto o crítico.");
                }
                if (hechos.isEmpty()) hechos.add("Los conteos de este barrio están reservados para proteger a los grupos pequeños.");
            }
        }
        if (sugerido == null && TemasConversacion.seguimiento(texto)) {
            String detalle = switch (tema) {
                case AMENAZAS -> "El mapa muestra las amenazas identificadas en las zonas evaluadas del barrio.";
                case PREVENCION -> "Consulta la guía del barrio para saber cómo prepararte y qué hacer si ocurre una emergencia.";
                case EVALUACION -> "Los resultados describen los inmuebles que se evaluaron dentro de zonas de amenaza.";
            };
            hechos.addFirst(detalle);
        }
        hechos.add("Barrio " + limpiar(barrio.barrio()) + ", localidad " + limpiar(barrio.localidad()) + ".");
        return new ConsultaHechos(pregunta, hechos, tema.name());
    }

    ConsultaHechos zonaPublica(String id, TemaBarrio sugerido, String pregunta, TemaBarrio anterior) {
        var z = plan.zona(id).zona();
        TemaBarrio tema = sugerido == null ? TemasConversacion.barrio(pregunta, anterior) : sugerido;
        if (tema == null) return ConsultaHechos.aclarar("Puedo explicar la amenaza, la prevención y el riesgo público de la zona seleccionada.");
        var hechos = new ArrayList<String>();
        var amenaza = z.zona().tipoAmenaza();
        switch (tema) {
            case AMENAZAS -> hechos.add("La amenaza identificada en esta zona es " + nombreAmenaza(amenaza) + ".");
            case PREVENCION -> hechos.add(prevencion(amenaza));
            case EVALUACION -> {
                var nivel = ServicioPlan.nivelPublico(z.resumen());
                hechos.add(nivel == null ? "Esta zona no tiene una clasificación pública de riesgo promedio."
                        : "El riesgo promedio publicado para esta zona es " + nivel.name().toLowerCase(java.util.Locale.ROOT) + ".");
            }
        }
        if (sugerido == null && TemasConversacion.seguimiento(pregunta)) {
            hechos.add("La clasificación corresponde a los inmuebles evaluados dentro de este polígono.");
        }
        hechos.add("Zona " + limpiar(z.zona().nombre()) + ".");
        String consulta = switch (tema) {
            case AMENAZAS -> "¿Qué amenaza hay en la zona?";
            case PREVENCION -> "¿Qué puedo hacer para prevenir riesgos en esta zona?";
            case EVALUACION -> "¿Cuál es la clasificación pública de la zona?";
        };
        return new ConsultaHechos(consulta, hechos, tema.name());
    }

    ConsultaHechos inmueble(String id, String pregunta) {
        var i = territorio.porId(id).stream().findFirst()
                .orElseThrow(() -> ErrorNegocio.noEncontrado("El inmueble"));
        var e = i.principal();
        var medida = ReglasMedida.paraInmueble(Caso.consolidado(i));
        return new ConsultaHechos(pregunta, List.of(
                "Riesgo " + e.nivel().name().toLowerCase(java.util.Locale.ROOT) + " con " + e.puntaje() + " puntos sobre 100.",
                "La amenaza principal es " + nombreAmenaza(e.tipoAmenaza()) + ".",
                "La medida propuesta es " + medida.medida().name().toLowerCase(java.util.Locale.ROOT) + ". " + medida.regla() + ".",
                "El factor dominante es " + HechosZona.FACTOR.get(e.detalle().dominante()) + "."), "INMUEBLE");
    }

    private static String limpiar(String s) {
        String limpio = s.replaceAll("\\s+", " ").strip();
        return limpio.substring(0, Math.min(180, limpio.length()));
    }

    private static String nombreAmenaza(String tipo) {
        return switch (tipo) {
            case "inundacion" -> "inundación";
            case "deslizamiento" -> "deslizamiento";
            case "incendio_forestal" -> "incendio de vegetación";
            default -> "tipo no especificado";
        };
    }

    private static String prevencion(String tipo) {
        return switch (tipo) {
            case "inundacion" -> "Evita cruzar arroyos crecidos y acuerda con tu familia un lugar seguro.";
            case "deslizamiento" -> "Evita cortar la ladera y avisa a las autoridades si aparecen grietas nuevas.";
            case "incendio_forestal" -> "Evita quemar basura o hacer fogatas cerca de vegetación seca.";
            default -> "Consulta las orientaciones de las autoridades de gestión del riesgo.";
        };
    }
}
