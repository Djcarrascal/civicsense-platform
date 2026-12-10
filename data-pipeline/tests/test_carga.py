"""Carga desde la web: archivos como los guarda una persona, no como los quiere el ETL."""
import csv
import io
import json
import sys
import zipfile
from pathlib import Path

import openpyxl
import pytest

RAIZ = Path(__file__).parents[1]
sys.path.insert(0, str(RAIZ))
import servicio  # noqa: E402
from etl_pyspark import TABLAS, ErrorDatos  # noqa: E402
from lectura import fecha, numero, preparar  # noqa: E402

OFICIAL = RAIZ / "data" / "raw"
LIMPIO = RAIZ / "data" / "processed"


def paquete(subidos: dict[str, bytes], con_actuales=True) -> bytes:
    b = io.BytesIO()
    with zipfile.ZipFile(b, "w") as z:
        for n, (nombre, datos) in enumerate(subidos.items()):
            z.writestr(f"subidos/{n}/{nombre}", datos)
        if con_actuales:
            for f in [*(LIMPIO / f"{t}.csv" for t in TABLAS), LIMPIO / "zonas_amenaza.geojson"]:
                z.writestr(f"actual/{f.name}", f.read_bytes())
    return b.getvalue()


def abrir(limpio: bytes):
    z = zipfile.ZipFile(io.BytesIO(limpio))
    return json.loads(z.read("reporte_calidad.json")), lambda t: list(csv.DictReader(io.StringIO(z.read(f"{t}.csv").decode())))


def filas(tabla):
    with (OFICIAL / f"{tabla}.csv").open(encoding="utf-8-sig") as fh:
        return list(csv.reader(fh))


def a_csv(datos, sep=",", codificacion="utf-8"):
    b = io.StringIO(newline="")
    csv.writer(b, delimiter=sep).writerows(datos)
    return b.getvalue().encode(codificacion)


@pytest.fixture(scope="module")
def limpiador():
    x = servicio.Limpiador()
    yield x
    x._cerrar()


def test_zip_oficial_completo(limpiador):
    b = io.BytesIO()
    with zipfile.ZipFile(b, "w") as z:
        for f in OFICIAL.iterdir():
            z.writestr(f"sample/{f.name}", f.read_bytes())
        z.writestr("__MACOSX/sample/._inmuebles.csv", b"basura")
        z.writestr("sample/LEEME.txt", b"hola")
    r, tabla = abrir(limpiador.limpiar(paquete({"reto.zip": b.getvalue()}, con_actuales=False), "sintetico"))
    assert len(r["carga"]["archivos"]) == 7 and r["carga"]["conservadas"] == []
    assert r["tablas"]["inmuebles"] == {"filas_antes": 915, "filas_despues": 910, "duplicados_eliminados": 5}
    with (LIMPIO / "inmuebles.csv").open(encoding="utf-8") as fh:
        assert tabla("inmuebles") == list(csv.DictReader(fh)), "igual que el ETL de consola"


def test_csv_de_excel_en_espanol_y_carga_parcial(limpiador):
    """Punto y coma, coma decimal, fechas día/mes/año, Sí/No, tildes de Windows y encabezados con espacios."""
    cab, *datos = filas("inmuebles")
    i = {c: n for n, c in enumerate(cab)}
    for f in datos:
        for c in ("latitud", "longitud", "pendiente_terreno_pct"):
            f[i[c]] = f[i[c]].replace(".", ",")
        if v := f[i["fecha_ultima_visita"]]:
            f[i["fecha_ultima_visita"]] = "/".join(reversed(v.split("-")))
        f[i["tiene_alcantarillado"]] = {"True": "Sí", "False": "No"}.get(f[i["tiene_alcantarillado"]], f[i["tiene_alcantarillado"]])
        f[i["tipo_amenaza"]] = {"inundacion": "Inundación"}.get(f[i["tipo_amenaza"]], f[i["tipo_amenaza"]])
        f[i["nivel_amenaza"]] = f[i["nivel_amenaza"]].upper()
    cab = [c.replace("_", " ").title() for c in cab]
    r, tabla = abrir(limpiador.limpiar(paquete({"Base catastro (final).csv": a_csv([cab, *datos], ";", "cp1252")}), "oficial"))
    assert r["origen_datos"] == "oficial"
    assert r["carga"]["archivos"] == [{"nombre": "Base catastro (final).csv", "tabla": "inmuebles"}]
    assert set(r["carga"]["conservadas"]) == {*TABLAS, "zonas_amenaza"} - {"inmuebles"}
    assert len(r["carga"]["ajustes"]) == 4
    with (LIMPIO / "inmuebles.csv").open(encoding="utf-8") as fh:
        assert tabla("inmuebles") == list(csv.DictReader(fh))


def test_excel_con_varias_hojas(limpiador):
    libro = openpyxl.Workbook()
    libro.active.title = "Portada"
    libro.active.append(["Alcaldía", "Corte de septiembre"])
    for t in ("inmuebles", "hogares"):
        h = libro.create_sheet(t)
        for f in filas(t):
            h.append(f)
    b = io.BytesIO()
    libro.save(b)
    r, _ = abrir(limpiador.limpiar(paquete({"base.xlsx": b.getvalue()}), "sintetico"))
    assert {a["tabla"]: a["nombre"] for a in r["carga"]["archivos"]} == {"inmuebles": "base.xlsx, hoja «inmuebles»", "hogares": "base.xlsx, hoja «hogares»"}
    assert any("Portada" in a for a in r["advertencias"])
    assert r["limpieza_inmuebles"]["coordenadas_invertidas_corregidas"] == 3


def test_volver_a_cargar_lo_limpio_no_cambia_nada(limpiador):
    _, tabla = abrir(limpiador.limpiar(paquete({"hogares.csv": (OFICIAL / "hogares.csv").read_bytes()}), "sintetico"))
    with (LIMPIO / "inmuebles.csv").open(encoding="utf-8") as fh:
        assert tabla("inmuebles") == list(csv.DictReader(fh))


def test_barrios_en_mayusculas_o_sin_tilde(limpiador):
    cab, *datos = filas("inmuebles")
    b = cab.index("barrio")
    for n, f in enumerate(datos):
        f[b] = {"Santa Inés": "Santa Ines" if n % 2 else "Santa Inés", "Villa del Sol": "VILLA DEL SOL"}.get(f[b], f[b])
    r, tabla = abrir(limpiador.limpiar(paquete({"i.csv": a_csv([cab, *datos])}), "sintetico"))
    assert {"Santa Inés", "Villa del Sol"} <= {f["barrio"] for f in tabla("inmuebles")} and len({f["barrio"] for f in tabla("inmuebles")}) == 21


@pytest.mark.parametrize("tabla, columna, malo, esperado", [
    ("hogares", "id_inmueble", "INM-99999", r"pertenecen a un inmueble que no está en la base: 1. Ejemplos: HOG-00001"),
    ("hogares", "num_personas", "cinco", r"personas que no se pueden interpretar: 1. Ejemplos: cinco"),
    ("inmuebles", "latitud", "4.6", r"fuera de Barranquilla.*INM-00001"),
    ("inmuebles", "material_predominante", "Guadua", r"material_predominante trae valores que no reconocemos: Guadua \(1\)"),
    ("inmuebles", "barrio", "", r"registros sin barrio, que es obligatorio: 1"),
])
def test_los_errores_se_explican(limpiador, tabla, columna, malo, esperado):
    cab, *datos = filas(tabla)
    datos[0][cab.index(columna)] = malo
    with pytest.raises(ErrorDatos) as e:
        limpiador.limpiar(paquete({"x.csv": a_csv([cab, *datos])}), "sintetico")
    import re
    assert any(re.search(esperado, p) for p in e.value.problemas), e.value.problemas


@pytest.mark.parametrize("nombre, datos, esperado", [
    ("foto.png", b"\x89PNG", "solo se aceptan"),
    ("viejo.xls", b"\xd0\xcf", "guárdalo como .xlsx"),
    ("roto.xlsx", b"no soy un zip", "dañado"),
    ("roto.zip", b"no soy un zip", "dañado"),
    ("otra.csv", b"nombre,edad\nAna,3\n", "no reconocemos sus columnas"),
    ("vacio.csv", b"", "no reconocemos sus columnas"),
    ("solo_titulos.csv", b"id_hogar,id_inmueble\n", "sin registros"),
    ("corrida.csv", b"id_hogar,id_inmueble\nH1,I1,sobra\n", "fila 2 tiene más columnas"),
    ("zonas.geojson", b'{"type":"FeatureCollection","features":[{"properties":{}}]}', "le falta id_zona"),
    ("zonas.geojson", b"{", "no es un GeoJSON válido"),
])
def test_archivos_que_no_sirven(tmp_path, nombre, datos, esperado):
    with pytest.raises(ErrorDatos, match=esperado):
        preparar([(nombre, datos)], tmp_path)


def test_no_acepta_dos_veces_la_misma_tabla(tmp_path):
    h = (OFICIAL / "hogares.csv").read_bytes()
    with pytest.raises(ErrorDatos, match="misma tabla"):
        preparar([("a.csv", h), ("b.csv", h)], tmp_path)


def test_zip_que_se_infla_demasiado(tmp_path):
    b = io.BytesIO()
    with zipfile.ZipFile(b, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("hogares.csv", b"0" * (101 * 1024 * 1024))
    with pytest.raises(ErrorDatos, match="demasiado grande"):
        preparar([("bomba.zip", b.getvalue())], tmp_path)


def test_los_datos_personales_no_tocan_el_disco(tmp_path):
    preparar([("hogares.csv", (OFICIAL / "hogares.csv").read_bytes())], tmp_path)
    cabecera = (tmp_path / "hogares.csv").read_text(encoding="utf-8").split("\n")[0]
    assert "telefono" not in cabecera and "sexo" not in cabecera and "edad" not in cabecera


def test_formatos_de_numero_y_fecha():
    assert [numero(x, "double") for x in ("10,95", "-74.8", "1.234,5", "abc")] == ["10.95", "-74.8", "1234.5", "abc"]
    assert numero("$ 135.000.000", "bigint") == "135000000"
    assert [fecha(x, "date") for x in ("5/3/2024", "2024-03-05 00:00:00", "31/02/2024", "marzo")] == ["2024-03-05", "2024-03-05", "31/02/2024", "marzo"]
    assert fecha("01/09/2026 7:00", "timestamp") == "2026-09-01 07:00"
