package co.civicsense.qvac;

import co.civicsense.plan.Resumen;
import java.math.BigDecimal;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

/**
 * Rechaza respuestas con cifras ajenas a los hechos, o que usen una cifra real para afirmar algo falso
 * sobre el puntaje o los inmuebles críticos (por ejemplo, "el riesgo es 0").
 * No detecta toda afirmación cualitativa incorrecta: por eso la interfaz muestra siempre los hechos.
 */
final class ValidadorRespuesta {
    private static final Pattern NUMERO = Pattern.compile("\\d+(?:[.,]\\d+)*");
    private static final Pattern VINETA = Pattern.compile("(?m)^\\s*\\d{1,2}[.)]\\s+");

    private static final Pattern PUNTAJE = Pattern.compile(
            "riesgo(?: promedio| m[áa]ximo| total| general)?(?: de (?:la|esta) zona)? (?:es|ser[íi]a|equivale a|:)(?: de| igual a)? ?(\\d++(?:[.,]\\d++)?+)(?! ?(?:inmuebles|%))", Pattern.CASE_INSENSITIVE);
    private static final Pattern SIN_RIESGO = Pattern.compile(
            "(?:no (?:hay|existe|tiene|presenta) (?:ning[úu]n )?riesgo(?! cr[íi]tico| alto)|riesgo (?:es )?(?:nulo|cero|inexistente))", Pattern.CASE_INSENSITIVE);
    private static final Pattern CRITICOS = Pattern.compile("(\\d+) inmuebles(?: est[áa]n)?(?: en riesgo| en estado)? cr[íi]ticos?", Pattern.CASE_INSENSITIVE);

    private ValidadorRespuesta() {}

    static Optional<String> problema(String respuesta, List<String> hechos, Resumen r) {
        Optional<String> cifra = problema(respuesta, hechos);
        if (cifra.isPresent()) return cifra;
        if (r.riesgoMaximo() > 0 && SIN_RIESGO.matcher(respuesta).find()) return Optional.of("niega el riesgo calculado");
        if (!coincide(PUNTAJE, respuesta, r.riesgoPromedio(), r.riesgoMaximo())) return Optional.of("puntaje distinto al oficial");
        if (!coincide(CRITICOS, respuesta, r.criticos(), r.meta().criticosDespues())) return Optional.of("conteo de críticos distinto al oficial");
        return Optional.empty();
    }

    private static boolean coincide(Pattern p, String texto, double a, double b) {
        return p.matcher(texto).results().map(m -> normalizar(m.group(1)).doubleValue()).allMatch(v -> v == a || v == b);
    }

    /** @return motivo del rechazo, o vacío si la respuesta es aceptable */
    static Optional<String> problema(String respuesta, List<String> hechos) {
        if (respuesta == null || respuesta.isBlank()) return Optional.of("respuesta vacía");
        Set<BigDecimal> permitidos = numeros(String.join("\n", hechos));
        return numeros(VINETA.matcher(respuesta).replaceAll("")).stream().filter(n -> !permitidos.contains(n)).findFirst()
                .map(n -> "cifra no respaldada por los datos: " + n.toPlainString());
    }

    static Set<BigDecimal> numeros(String t) {
        Matcher m = NUMERO.matcher(t);
        return m.results().map(r -> normalizar(r.group())).collect(Collectors.toSet());
    }

    /** "1.220" es mil doscientos veinte; "45,5" y "45.5" son cuarenta y cinco y medio. */
    private static BigDecimal normalizar(String s) {
        String x = s.matches("\\d{1,3}(?:[.,]\\d{3})+") ? s.replaceAll("[.,]", "") : s.replace(',', '.');
        if (x.indexOf('.') != x.lastIndexOf('.')) x = x.replace(".", "");
        BigDecimal b = new BigDecimal(x).stripTrailingZeros();
        return b.signum() == 0 ? BigDecimal.ZERO : b;
    }
}
