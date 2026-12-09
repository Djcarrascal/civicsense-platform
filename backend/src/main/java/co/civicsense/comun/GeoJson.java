package co.civicsense.comun;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import org.locationtech.jts.geom.Coordinate;
import org.locationtech.jts.geom.Envelope;
import org.locationtech.jts.geom.GeometryFactory;
import org.locationtech.jts.geom.LinearRing;
import org.locationtech.jts.geom.MultiPolygon;
import org.locationtech.jts.geom.Polygon;
import org.locationtech.jts.geom.PrecisionModel;
import org.locationtech.jts.operation.valid.IsValidOp;
import org.locationtech.jts.operation.valid.TopologyValidationError;
import tools.jackson.databind.JsonNode;

/**
 * Frontera GeoJSON. Valida y explica los errores, pero nunca repara una geometría:
 * una reparación silenciosa podría cambiar el área que la persona eligió.
 */
public final class GeoJson {
    /** Área metropolitana de Barranquilla (lon, lat). */
    static final Envelope TERRITORIO = new Envelope(-74.95, -74.70, 10.85, 11.10);
    static final int MAX_VERTICES = 5_000;
    private static final GeometryFactory GF = new GeometryFactory(new PrecisionModel(), 4326);

    private GeoJson() {}

    public static Map<String, Object> feature(Object id, Object geometria, Map<String, ?> propiedades) {
        return Map.of("type", "Feature", "id", id, "geometry", geometria, "properties", propiedades);
    }

    public static Map<String, Object> coleccion(List<?> features) {
        return Map.of("type", "FeatureCollection", "features", features);
    }

    /** Lee Polygon o MultiPolygon y devuelve siempre MultiPolygon (misma área, un solo tipo en la base). */
    public static MultiPolygon leerPoligonos(JsonNode g) {
        if (g == null || !g.isObject()) {
            throw ErrorNegocio.geometria("geojson_invalido", "Falta la geometría GeoJSON");
        }
        JsonNode coords = g.path("coordinates");
        String tipo = g.path("type").isString() ? g.path("type").asString() : "";
        if (!coords.isArray() || !(tipo.equals("Polygon") || tipo.equals("MultiPolygon"))) {
            throw ErrorNegocio.geometria("geojson_invalido", "Solo se admiten geometrías Polygon o MultiPolygon");
        }
        if (coords.isEmpty()) {
            throw ErrorNegocio.geometria("geometria_vacia", "El polígono está vacío");
        }
        List<Polygon> poligonos = new ArrayList<>();
        if (tipo.equals("Polygon")) {
            poligonos.add(poligono(coords));
        } else {
            for (JsonNode p : coords) poligonos.add(poligono(p));
        }
        MultiPolygon mp = GF.createMultiPolygon(poligonos.toArray(Polygon[]::new));
        if (mp.getNumPoints() > MAX_VERTICES) {
            throw ErrorNegocio.geometria("geometria_muy_compleja", "El polígono supera " + MAX_VERTICES + " vértices");
        }
        TopologyValidationError error = new IsValidOp(mp).getValidationError();
        if (error != null) {
            Coordinate c = error.getCoordinate();
            String donde = c == null ? "" : String.format(java.util.Locale.ROOT, " cerca de longitud %.5f, latitud %.5f", c.x, c.y);
            boolean cruce = error.getErrorType() == TopologyValidationError.SELF_INTERSECTION
                    || error.getErrorType() == TopologyValidationError.RING_SELF_INTERSECTION;
            throw ErrorNegocio.geometria(cruce ? "poligono_autointersectado" : "geometria_invalida",
                    (cruce ? "Los bordes del polígono se cruzan" : "La geometría no es válida") + donde + ". Corrige el dibujo e intenta de nuevo");
        }
        return mp;
    }

    private static Polygon poligono(JsonNode anillos) {
        if (!anillos.isArray() || anillos.isEmpty()) {
            throw ErrorNegocio.geometria("geometria_vacia", "El polígono está vacío");
        }
        List<LinearRing> r = new ArrayList<>();
        for (JsonNode a : anillos) r.add(anillo(a));
        return GF.createPolygon(r.getFirst(), r.subList(1, r.size()).toArray(LinearRing[]::new));
    }

    private static LinearRing anillo(JsonNode a) {
        if (!a.isArray() || a.size() < 4) {
            throw ErrorNegocio.geometria("anillo_invalido", "Cada anillo necesita al menos 4 posiciones, con la primera repetida al final");
        }
        List<Coordinate> cs = new ArrayList<>();
        for (JsonNode p : a) {
            if (!p.isArray() || p.size() < 2 || !p.get(0).isNumber() || !p.get(1).isNumber()) {
                throw ErrorNegocio.geometria("geojson_invalido", "Cada posición debe ser [longitud, latitud]");
            }
            double lon = p.get(0).asDouble(), lat = p.get(1).asDouble();
            if (!TERRITORIO.contains(lon, lat)) {
                throw TERRITORIO.contains(lat, lon)
                        ? ErrorNegocio.geometria("coordenadas_invertidas", "Las coordenadas parecen invertidas: GeoJSON usa [longitud, latitud]")
                        : ErrorNegocio.geometria("fuera_del_territorio", "El polígono sale del área metropolitana de Barranquilla");
            }
            cs.add(new Coordinate(lon, lat));
        }
        if (!cs.getFirst().equals2D(cs.getLast())) {
            throw ErrorNegocio.geometria("anillo_abierto", "El anillo no está cerrado: la última posición debe repetir la primera");
        }
        return GF.createLinearRing(cs.toArray(Coordinate[]::new));
    }

    public static Map<String, Object> escribir(MultiPolygon mp) {
        List<Object> ps = new ArrayList<>();
        for (int i = 0; i < mp.getNumGeometries(); i++) {
            Polygon p = (Polygon) mp.getGeometryN(i);
            List<Object> anillos = new ArrayList<>();
            anillos.add(posiciones(p.getExteriorRing()));
            for (int h = 0; h < p.getNumInteriorRing(); h++) anillos.add(posiciones(p.getInteriorRingN(h)));
            ps.add(anillos);
        }
        return Map.of("type", "MultiPolygon", "coordinates", ps);
    }

    private static List<double[]> posiciones(LinearRing r) {
        return Arrays.stream(r.getCoordinates()).map(c -> new double[] {c.x, c.y}).toList();
    }
}
