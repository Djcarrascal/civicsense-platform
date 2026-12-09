import csv
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).parents[1]))
import etl_pyspark  # noqa: E402
import generar_muestra  # noqa: E402


def leer(ruta):
    with ruta.open(encoding="utf-8") as fh:
        return list(csv.DictReader(fh))


@pytest.fixture(scope="module")
def corrida(tmp_path_factory):
    raiz = tmp_path_factory.mktemp("etl")
    generar_muestra.generar(raiz / "raw", 2026)
    reporte = etl_pyspark.ejecutar(raiz / "raw", raiz / "out")
    return raiz, reporte


def test_conteos(corrida):
    _, r = corrida
    assert {n: t["filas_despues"] for n, t in r["tablas"].items()} == {
        "inmuebles": 910, "hogares": 1220, "eventos_historicos": 140, "estaciones_lluvia": 4,
        "lluvia_horaria_sep2026": 2880, "costos_referencia": 8}
    assert r["tablas"]["inmuebles"]["duplicados_eliminados"] == 5


def test_errores_sembrados_detectados(corrida):
    _, r = corrida
    assert r["limpieza_inmuebles"] == {
        "coordenadas_invertidas_corregidas": 3, "barrios_normalizados": 6, "estado_estructural_sin_dato": 22,
        "material_predominante_sin_dato": 15, "informales_sin_codigo_predial_preservados": 380,
        "construcciones_nuevas_2026": 41, "sin_visita_tecnica": 290}
    assert all(r["validaciones"].values()) and len(r["validaciones"]) == 10


def test_desconocidos_se_conservan_como_sin_dato(corrida):
    raiz, _ = corrida
    for f in leer(raiz / "out" / "inmuebles.csv"):
        assert (f["estado_estructural"] == "Sin dato") == (f["estado_estructural_faltante"] == "true")
        assert (f["material_predominante"] == "Sin dato") == (f["material_predominante_faltante"] == "true")


def test_generacion_reproducible(corrida, tmp_path):
    raiz, _ = corrida
    generar_muestra.generar(tmp_path, 2026)
    for f in tmp_path.iterdir():
        assert f.read_bytes() == (raiz / "raw" / f.name).read_bytes()


def test_no_exporta_si_falla_una_validacion(tmp_path):
    generar_muestra.generar(tmp_path / "raw", 1)
    ruta = tmp_path / "raw" / "hogares.csv"
    filas = leer(ruta)
    filas[0]["id_inmueble"] = "NO-EXISTE"
    generar_muestra.escribir(ruta, list(filas[0]), filas)
    with pytest.raises(ValueError, match="integridad_hogares_inmuebles"):
        etl_pyspark.ejecutar(tmp_path / "raw", tmp_path / "out")
    assert not (tmp_path / "out").exists()
