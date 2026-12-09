package co.civicsense.plan;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.function.Function;
import java.util.function.ToIntFunction;

/**
 * Índice 0–100 para ordenar zonas entre sí:
 * 40 % inmuebles críticos + 25 % población vulnerable en riesgo alto o crítico + 20 % riesgo promedio + 15 % personas expuestas.
 * Conteos y personas se normalizan con el máximo del conjunto, así que el índice solo sirve para comparar
 * zonas de una misma lista. Costo e información faltante se muestran al lado, pero no alteran el orden.
 */
public final class Priorizador {
    public static final String FORMULA = "40 % inmuebles críticos + 25 % población vulnerable en riesgo alto o crítico + 20 % riesgo promedio + 15 % personas expuestas";

    public record Prioridad<T>(int orden, double indice, T zona) {}

    private Priorizador() {}

    public static <T> List<Prioridad<T>> ordenar(List<T> zonas, Function<T, Resumen> r, Function<T, String> desempate) {
        double c = max(zonas, r, Resumen::criticos), v = max(zonas, r, Resumen::vulnerablesAltoCritico), p = max(zonas, r, Resumen::personas);
        Function<T, Double> indice = z -> {
            Resumen x = r.apply(z);
            return AnalizadorTerritorial.uno(40 * x.criticos() / c + 25 * x.vulnerablesAltoCritico() / v + 20 * x.riesgoPromedio() / 100 + 15 * x.personas() / p);
        };
        List<T> orden = zonas.stream().sorted(Comparator.comparing(indice).reversed().thenComparing(desempate)).toList();
        List<Prioridad<T>> salida = new ArrayList<>();
        for (T z : orden) salida.add(new Prioridad<>(salida.size() + 1, indice.apply(z), z));
        return salida;
    }

    private static <T> double max(List<T> zonas, Function<T, Resumen> r, ToIntFunction<Resumen> f) {
        return Math.max(1, zonas.stream().map(r).mapToInt(f).max().orElse(1));
    }
}
