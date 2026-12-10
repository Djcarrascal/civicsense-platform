"""Convierte lo que sube una persona (Excel, CSV, GeoJSON o ZIP) en los CSV que entiende el ETL.

Aquí solo se corrige el formato: codificación, separador, decimales, fechas y nombres de columna.
Las correcciones de contenido y las validaciones siguen en etl_pyspark.py.
"""

from __future__ import annotations

import csv
import io
import json
import re
import unicodedata
import zipfile
from collections import Counter
from datetime import date, datetime
from pathlib import Path, PurePosixPath

import openpyxl

from etl_pyspark import ALIAS, CATEGORIAS, COLUMNAS, MARCAS_PREVIAS, ErrorDatos

MAX_DESCOMPRIMIDO = 100 * 1024 * 1024
MAX_ARCHIVOS = 20
MAX_FILAS = {"inmuebles": 10_000}
MAX_FILAS_OTRAS = 200_000
ZONAS = "zonas_amenaza"
csv.field_size_limit(1_000_000)

VACIOS = {"n/a", "na", "n/d", "nd", "null", "none", "nan", "-", "--", "#n/a"}
SI, NO = {"si", "s", "verdadero", "true", "1", "1.0"}, {"no", "n", "falso", "false", "0", "0.0"}
SINONIMOS = {"tipo_amenaza": {"incendio": "incendio_forestal", "incendio forestal": "incendio_forestal", "remocion en masa": "deslizamiento"},
             "nivel_amenaza": {"alto": "alta", "medio": "media", "bajo": "baja"}}
AJUSTES = {"fecha": "fechas pasadas al formato año-mes-día", "decimal": "números con coma decimal o puntos de miles convertidos",
           "vacio": "celdas como «N/A» o «-» tratadas como vacías", "logico": "respuestas Sí/No convertidas",
           "categoria": "categorías unificadas por tildes o mayúsculas"}


def simple(s: str) -> str:
    return "".join(c for c in unicodedata.normalize("NFD", s) if unicodedata.category(c) != "Mn").lower().strip()


def columna(s: object) -> str:
    return re.sub(r"[^a-z0-9]+", "_", simple(str(s or "").lstrip("﻿"))).strip("_")


def identificar(cols: set[str]) -> str | None:
    """Reconoce la tabla por sus columnas, no por el nombre del archivo."""
    if "id_hogar" in cols:
        return "hogares"
    if "id_evento" in cols:
        return "eventos_historicos"
    if "id_estacion" in cols:
        return "lluvia_horaria_sep2026" if "lluvia_mm" in cols else "estaciones_lluvia"
    if "id_inmueble" in cols:
        return "inmuebles"
    if cols & {"costo_cop", "costo_referencia_cop"}:
        return "costos_referencia"
    return None


def preparar(archivos: list[tuple[str, bytes]], destino: Path) -> dict:
    """Escribe en destino una tabla por archivo reconocido. Devuelve qué trajo cada uno y qué se ajustó."""
    vistos: dict[str, str] = {}
    ajustes: Counter = Counter()
    avisos: list[str] = []
    problemas: list[str] = []
    for nombre, hoja, contenido in hojas(expandir(archivos)):
        donde = f"{nombre}, hoja «{hoja}»" if hoja else nombre
        try:
            if isinstance(contenido, dict):
                tabla = ZONAS
                revisar_zonas(contenido)
            else:
                cabecera = [columna(c) for c in (contenido[0] if contenido else [])]
                tabla = identificar(set(cabecera))
                if tabla is None:
                    if hoja:  # una portada o unas notas dentro del Excel
                        avisos.append(f"Se ignoró {donde}: no tiene las columnas de ninguna tabla conocida.")
                        continue
                    raise ErrorDatos(f"{nombre}: no reconocemos sus columnas. Debe tener id_inmueble, id_hogar, id_evento, id_estacion o el costo de referencia.")
            if tabla in vistos:
                raise ErrorDatos(f"{donde} y {vistos[tabla]} traen la misma tabla ({tabla}). Sube solo una.")
            vistos[tabla] = donde
            if tabla == ZONAS:
                (destino / f"{ZONAS}.geojson").write_text(json.dumps(contenido, ensure_ascii=False), encoding="utf-8")
            else:
                escribir(destino / f"{tabla}.csv", tabla, cabecera, contenido[1:], ajustes, avisos)
        except ErrorDatos as e:
            problemas += e.problemas
    if not vistos and not problemas:
        problemas.append("Los archivos no traen ninguna tabla conocida.")
    if problemas:
        raise ErrorDatos("; ".join(problemas), problemas)
    return {"archivos": [{"nombre": v, "tabla": k} for k, v in vistos.items()], "avisos": avisos,
            "ajustes": [f"{ajustes[k]} {t}" for k, t in AJUSTES.items() if ajustes[k]]}


def expandir(archivos: list[tuple[str, bytes]]) -> list[tuple[str, bytes]]:
    salida = []
    for nombre, datos in archivos:
        if not nombre.lower().endswith(".zip"):
            salida.append((nombre, datos))
            continue
        with abrir_zip(nombre, datos) as z:
            for i in z.infolist():
                ruta = PurePosixPath(i.filename)
                if not i.is_dir() and "__MACOSX" not in ruta.parts and not ruta.name.startswith(".") and ruta.suffix.lower() in (".csv", ".xlsx", ".geojson", ".json"):
                    salida.append((ruta.name, z.read(i)))
    if not salida:
        raise ErrorDatos("No hay archivos Excel, CSV ni GeoJSON para leer.")
    if len(salida) > MAX_ARCHIVOS:
        raise ErrorDatos(f"Son demasiados archivos ({len(salida)}). El máximo es {MAX_ARCHIVOS}.")
    return salida


def abrir_zip(nombre: str, datos: bytes) -> zipfile.ZipFile:
    """También protege la lectura de .xlsx, que por dentro es un ZIP."""
    try:
        z = zipfile.ZipFile(io.BytesIO(datos))
    except zipfile.BadZipFile:
        raise ErrorDatos(f"{nombre}: el archivo está dañado o no es del tipo que dice ser.") from None
    if sum(i.file_size for i in z.infolist()) > MAX_DESCOMPRIMIDO:
        raise ErrorDatos(f"{nombre}: es demasiado grande al descomprimirlo.")
    if any(i.flag_bits & 1 for i in z.infolist()):
        raise ErrorDatos(f"{nombre}: tiene contraseña. Súbelo sin protección.")
    return z


def hojas(archivos: list[tuple[str, bytes]]):
    for nombre, datos in archivos:
        ext = PurePosixPath(nombre).suffix.lower()
        if ext == ".xlsx":
            abrir_zip(nombre, datos).close()
            try:
                libro = openpyxl.load_workbook(io.BytesIO(datos), read_only=True, data_only=True)
            except Exception:
                raise ErrorDatos(f"{nombre}: no se pudo abrir como Excel.") from None
            for h in libro.worksheets:
                h.reset_dimensions()
                yield nombre, h.title, [list(f) for f in h.iter_rows(values_only=True) if any(c not in (None, "") for c in f)]
            libro.close()
        elif ext == ".csv":
            yield nombre, None, leer_csv(nombre, datos)
        elif ext in (".geojson", ".json"):
            try:
                gj = json.loads(datos.decode("utf-8-sig"))
            except (UnicodeDecodeError, json.JSONDecodeError):
                raise ErrorDatos(f"{nombre}: no es un GeoJSON válido.") from None
            yield nombre, None, gj if isinstance(gj, dict) else {}
        else:
            raise ErrorDatos(f"{nombre}: solo se aceptan archivos .xlsx, .csv, .geojson y .zip." + (" Ábrelo en Excel y guárdalo como .xlsx." if ext == ".xls" else ""))


def leer_csv(nombre: str, datos: bytes) -> list[list[str]]:
    if b"\0" in datos[:4096]:
        raise ErrorDatos(f"{nombre}: no es un archivo de texto CSV.")
    try:
        texto = datos.decode("utf-8-sig")
    except UnicodeDecodeError:
        texto = datos.decode("cp1252", errors="replace")  # así guarda Excel en Windows
    primera = texto.split("\n", 1)[0]
    separador = max(",;\t|", key=primera.count)
    try:
        return [f for f in csv.reader(io.StringIO(texto, newline=""), delimiter=separador) if any(c.strip() for c in f)]
    except csv.Error as e:
        raise ErrorDatos(f"{nombre}: no se pudo leer como CSV ({e}).") from None


def revisar_zonas(gj: dict) -> None:
    features = gj.get("features")
    if gj.get("type") != "FeatureCollection" or not isinstance(features, list) or not features:
        raise ErrorDatos("zonas_amenaza: el GeoJSON debe ser una colección con al menos una zona.")
    for n, f in enumerate(features, 1):
        p = (f or {}).get("properties") or {}
        g = (f or {}).get("geometry") or {}
        faltan = [c for c in ("id_zona", "tipo_amenaza", "elemento") if not p.get(c)]
        if faltan:
            raise ErrorDatos(f"zonas_amenaza: al elemento {n} le falta {', '.join(faltan)}.")
        if p["tipo_amenaza"] not in CATEGORIAS["inmuebles"]["tipo_amenaza"] or p["elemento"] not in ("zona", "poligono", "cauce"):
            raise ErrorDatos(f"zonas_amenaza: el elemento {n} tiene un tipo_amenaza o elemento que no reconocemos.")
        if g.get("type") not in ("Polygon", "MultiPolygon", "LineString", "MultiLineString") or not g.get("coordinates"):
            raise ErrorDatos(f"zonas_amenaza: el elemento {n} no tiene una geometría válida.")


def escribir(ruta: Path, tabla: str, cabecera: list[str], filas: list[list], ajustes: Counter, avisos: list[str]) -> None:
    alias = ALIAS.get(tabla, {})
    cols = [alias.get(c, c) if alias.get(c, c) not in cabecera else c for c in cabecera]
    utiles = set(COLUMNAS[tabla]) | set(alias) | (set(MARCAS_PREVIAS) if tabla == "inmuebles" else set())
    indices = [i for i, c in enumerate(cols) if c in utiles]
    repetidas = [c for c, n in Counter(cols[i] for i in indices).items() if n > 1]
    if repetidas:
        raise ErrorDatos(f"{tabla}: la columna {', '.join(repetidas)} está repetida.")
    if not filas:
        raise ErrorDatos(f"{tabla}: el archivo solo tiene encabezados, sin registros.")
    tope = MAX_FILAS.get(tabla, MAX_FILAS_OTRAS)
    if len(filas) > tope:
        raise ErrorDatos(f"{tabla}: tiene {len(filas)} registros y el máximo es {tope}.")
    corridas = [n for n, f in enumerate(filas, 2) if any(str(c or "").strip() for c in f[len(cols):])]
    if corridas:
        raise ErrorDatos(f"{tabla}: la fila {corridas[0]} tiene más columnas que el encabezado. Puede haber una coma o un punto y coma de más.")
    if tabla == "inmuebles" and "codigo_predial" in cols:
        i = cols.index("codigo_predial")
        if any(isinstance(f[i], (int, float)) and abs(f[i]) >= 1e15 for f in filas if i < len(f)):
            avisos.append("Excel guardó el código predial como número y pudo cambiar sus últimos dígitos. Dale formato de texto a esa columna.")
    # Solo salen las columnas que el sistema usa: nombres, direcciones o teléfonos ni siquiera tocan el disco.
    with ruta.open("w", encoding="utf-8", newline="") as fh:
        w = csv.writer(fh)
        w.writerow([cols[i] for i in indices])
        tipos = [COLUMNAS[tabla].get(cols[i], "string") for i in indices]
        w.writerows([valor(f[i] if i < len(f) else None, cols[i], t, tabla, ajustes) for i, t in zip(indices, tipos)] for f in filas)


def valor(v: object, col: str, tipo: str, tabla: str, ajustes: Counter) -> str:
    if v is None:
        return ""
    if isinstance(v, bool):
        return str(v).lower()
    if isinstance(v, datetime):
        return v.strftime("%Y-%m-%d" if tipo == "date" else "%Y-%m-%d %H:%M:%S")
    if isinstance(v, date):
        return v.isoformat()
    if isinstance(v, float) and v.is_integer():
        v = int(v)
    s = re.sub(r"\s+", " ", str(v)).strip()
    if simple(s) in VACIOS:
        ajustes["vacio"] += 1
        return ""
    if not s:
        return s
    nuevo, clase = s, ""
    if tipo in ("double", "int", "bigint"):
        nuevo, clase = numero(s, tipo), "decimal"
    elif tipo in ("date", "timestamp"):
        nuevo, clase = fecha(s, tipo), "fecha"
    elif tipo == "boolean":
        k = simple(s)
        nuevo, clase = ("true" if k in SI else "false" if k in NO else s), "logico"
        if k in ("true", "false"):
            clase = ""
    elif col in CATEGORIAS.get(tabla, {}):
        k = simple(s)
        canon = {simple(c): c for c in CATEGORIAS[tabla][col]} | SINONIMOS.get(col, {})
        nuevo, clase = canon.get(k, s), "categoria"
    elif col == "grupo_sisben" and re.fullmatch(r"[A-Da-d]\d{0,2}", s):  # A1, B3...: el motor usa solo la letra
        nuevo, clase = s[0].upper(), "categoria"
    if nuevo != s and clase:
        ajustes[clase] += 1
    return nuevo


def numero(s: str, tipo: str) -> str:
    n = s.replace("$", "").replace(" ", "")
    if re.fullmatch(r"-?(\d+|\d{1,3}(\.\d{3})+),\d+", n):
        return n.replace(".", "").replace(",", ".")
    if tipo == "bigint" and re.fullmatch(r"\d{1,3}(\.\d{3})+", n):
        return n.replace(".", "")
    return n


def fecha(s: str, tipo: str) -> str:
    """Día/mes/año, como se escribe en Colombia. Lo que no calce queda igual y el ETL lo reporta."""
    if m := re.fullmatch(r"(\d{1,2})[/-](\d{1,2})[/-](\d{4})(?:[ T](\d{1,2}:\d{2}(?::\d{2})?))?", s):
        d, mes, a, hora = m.groups()
    elif m := re.fullmatch(r"(\d{4})[/-](\d{1,2})[/-](\d{1,2})(?:[ T](\d{1,2}:\d{2}(?::\d{2})?))?", s):
        a, mes, d, hora = m.groups()
    else:
        return s
    try:
        dia = date(int(a), int(mes), int(d)).isoformat()
    except ValueError:
        return s
    return dia if tipo == "date" else f"{dia} {(hora or '0:00').zfill(5)}"
