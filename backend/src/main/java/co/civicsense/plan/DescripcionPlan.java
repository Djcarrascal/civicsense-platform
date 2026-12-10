package co.civicsense.plan;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.stream.Collectors;

/** Dice en una frase qué hacer en la zona: la medida principal con su obra concreta y luego las demás. */
final class DescripcionPlan {
    private static final Map<String, String> OBRA = Map.of("inundacion", "control y limpieza del cauce",
            "deslizamiento", "muro de contención y drenaje", "incendio_forestal", "franja cortafuego");

    private DescripcionPlan() {}

    static String redactar(Medida principal, Map<Medida, List<Caso>> grupos, int porVerificar) {
        List<String> otras = new ArrayList<>();
        for (Medida m : List.of(Medida.MITIGAR, Medida.REUBICAR, Medida.VIGILAR, Medida.COMUNICAR)) {
            int n = grupos.getOrDefault(m, List.of()).size();
            if (m == principal || n == 0) continue;
            otras.add(switch (m) {
                case MITIGAR -> "mitigar con " + obras(grupos.get(m));
                case REUBICAR -> "reubicar " + n;
                // Si vigilar es la medida principal, ya cubre a todos los que hay que verificar.
                case VIGILAR -> "vigilar " + n;
                case COMUNICAR -> "informar a las familias de " + n;
            });
        }
        String inicio = switch (principal) {
            case MITIGAR -> "Mitigar: " + obras(grupos.get(Medida.MITIGAR));
            case REUBICAR -> "Reubicar: " + inmuebles(grupos.get(Medida.REUBICAR).size());
            case VIGILAR -> "Vigilar: visita técnica y control de ocupación en " + inmuebles(porVerificar)
                    + enRiesgoSevero(porVerificar - grupos.getOrDefault(Medida.VIGILAR, List.of()).size());
            case COMUNICAR -> "Comunicar: informar a las familias de " + inmuebles(grupos.getOrDefault(Medida.COMUNICAR, List.of()).size());
        };
        return otras.isEmpty() ? inicio : inicio + ". Además, " + unir(otras);
    }

    /** Una obra por tipo de amenaza: un área dibujada puede cruzar varias. */
    private static String obras(List<Caso> casos) {
        Map<String, Long> porAmenaza = casos.stream().collect(Collectors.groupingBy(c -> c.principal().tipoAmenaza(), TreeMap::new, Collectors.counting()));
        return unir(porAmenaza.entrySet().stream().sorted(Map.Entry.<String, Long>comparingByValue().reversed())
                .map(e -> OBRA.get(e.getKey()) + " en " + inmuebles(e.getValue())).toList());
    }

    /** Los que además están en riesgo alto o crítico figuran en otro grupo de la tabla: se dice para que las cifras cuadren. */
    private static String enRiesgoSevero(int n) { return n == 0 ? "" : " (" + n + " de ellos en riesgo alto o crítico)"; }

    private static String inmuebles(long n) { return n + (n == 1 ? " inmueble" : " inmuebles"); }

    private static String unir(List<String> partes) {
        if (partes.size() == 1) return partes.getFirst();
        String ultima = partes.getLast();
        return String.join(", ", partes.subList(0, partes.size() - 1)) + (ultima.startsWith("i") ? " e " : " y ") + ultima;
    }
}
