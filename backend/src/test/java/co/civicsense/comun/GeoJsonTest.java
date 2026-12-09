package co.civicsense.comun;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import tools.jackson.databind.json.JsonMapper;

class GeoJsonTest {
    private static final JsonMapper JSON = JsonMapper.builder().build();

    @ParameterizedTest
    @CsvSource(delimiter = '|', value = {
            "{\"type\":\"Point\",\"coordinates\":[-74.8,10.95]} | geojson_invalido",
            "{\"type\":\"Polygon\"} | geojson_invalido",
            "{\"type\":\"Polygon\",\"coordinates\":[]} | geometria_vacia",
            "{\"type\":\"Polygon\",\"coordinates\":[[]]} | anillo_invalido",
            "{\"type\":\"Polygon\",\"coordinates\":[[[-74.8,10.95],[-74.79,10.95],[-74.8,10.95]]]} | anillo_invalido",
            "{\"type\":\"Polygon\",\"coordinates\":[[[-74.8,10.95],[-74.79,10.95],[-74.79,10.96],[-74.8,10.96]]]} | anillo_abierto",
            "{\"type\":\"Polygon\",\"coordinates\":[[[-74.8,10.95],[-74.79,10.96],[-74.79,10.95],[-74.8,10.96],[-74.8,10.95]]]} | poligono_autointersectado",
            "{\"type\":\"Polygon\",\"coordinates\":[[[10.95,-74.8],[10.95,-74.79],[10.96,-74.79],[10.95,-74.8]]]} | coordenadas_invertidas",
            "{\"type\":\"Polygon\",\"coordinates\":[[[-70,10.95],[-70.1,10.95],[-70.1,10.96],[-70,10.95]]]} | fuera_del_territorio",
            "{\"type\":\"Polygon\",\"coordinates\":[[[\"a\",10.95],[-74.79,10.95],[-74.79,10.96],[-74.8,10.95]]]} | geojson_invalido"})
    void explicaCadaError(String geojson, String codigo) {
        var e = assertThrows(ErrorNegocio.class, () -> GeoJson.leerPoligonos(JSON.readTree(geojson)));
        assertEquals(codigo, e.codigo());
    }

    @Test
    void conservaHuecosEnIdaYVuelta() {
        String g = """
                {"type":"Polygon","coordinates":[[[-74.82,10.94],[-74.80,10.94],[-74.80,10.96],[-74.82,10.96],[-74.82,10.94]],
                 [[-74.815,10.945],[-74.805,10.945],[-74.805,10.955],[-74.815,10.955],[-74.815,10.945]]]}""";
        var mp = GeoJson.leerPoligonos(JSON.readTree(g));
        assertEquals(mp, GeoJson.leerPoligonos(JSON.valueToTree(GeoJson.escribir(mp))));
        assertEquals(0.0003, mp.getArea(), 1e-9);
    }
}
