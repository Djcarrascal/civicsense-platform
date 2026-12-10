"""Servicio interno de limpieza: recibe un ZIP con los archivos subidos y devuelve otro con los datos limpios.

No guarda nada: trabaja en una carpeta temporal que se borra al responder. Solo lo llama el backend, que
exige sesión de funcionario; por eso no publica puerto fuera de la red de Docker.
"""

from __future__ import annotations

import io
import json
import logging
import os
import tempfile
import threading
import zipfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

from etl_pyspark import TABLAS, ErrorDatos, abrir_spark, procesar
from lectura import ZONAS, preparar

MAX_ENTRADA = 60 * 1024 * 1024
ORIGENES = ("sintetico", "oficial")
log = logging.getLogger("limpieza")


class Limpiador:
    """Una limpieza a la vez: Spark ya reparte el trabajo y así la memoria queda acotada."""

    def __init__(self):
        self._turno = threading.Lock()
        self._spark = None

    def iniciar(self) -> None:
        with self._turno:
            self._spark = self._spark or abrir_spark()

    @property
    def listo(self) -> bool:
        return self._spark is not None

    def limpiar(self, paquete: bytes, origen: str) -> bytes:
        with self._turno, tempfile.TemporaryDirectory() as tmp:
            self._spark = self._spark or abrir_spark()
            entrada, salida = Path(tmp, "entrada"), Path(tmp, "salida")
            entrada.mkdir()
            try:
                subidos, actuales = separar(paquete)
                carga = preparar(subidos, entrada)
                nuevas = {a["tabla"] for a in carga["archivos"]}
                conservadas = []
                for archivo, datos in actuales.items():
                    if (tabla := archivo.split(".")[0]) not in nuevas:
                        (entrada / archivo).write_bytes(datos)
                        conservadas.append(tabla)
                faltan = [t for t in TABLAS if not (entrada / f"{t}.csv").exists()]
                if faltan:
                    raise ErrorDatos(f"Faltan las tablas {', '.join(faltan)}")
                reporte = procesar(self._spark, entrada, salida, origen, frozenset(conservadas))
                reporte["advertencias"] += carga.pop("avisos")
                reporte["carga"] = carga | {"conservadas": conservadas}
                (salida / "reporte_calidad.json").write_text(json.dumps(reporte, ensure_ascii=False), encoding="utf-8")
                return empacar(salida)
            except ErrorDatos:
                raise
            except Exception:
                # La sesión de Spark pudo quedar dañada: la próxima limpieza abre una nueva.
                self._cerrar()
                raise
            finally:
                if self._spark:
                    self._spark.catalog.clearCache()

    def _cerrar(self) -> None:
        try:
            self._spark.stop()
        except Exception:
            log.warning("No se pudo cerrar Spark", exc_info=True)
        self._spark = None


def separar(paquete: bytes) -> tuple[list[tuple[str, bytes]], dict[str, bytes]]:
    """subidos/<n>/<nombre original> y actual/<tabla>.csv"""
    subidos, actuales = [], {}
    with zipfile.ZipFile(io.BytesIO(paquete)) as z:
        for i in z.infolist():
            partes = i.filename.split("/")
            if partes[0] == "subidos":
                subidos.append((partes[-1], z.read(i)))
            elif partes[0] == "actual" and partes[-1] in {f"{t}.csv" for t in TABLAS} | {f"{ZONAS}.geojson"}:
                actuales[partes[-1]] = z.read(i)
    return subidos, actuales


def empacar(carpeta: Path) -> bytes:
    b = io.BytesIO()
    with zipfile.ZipFile(b, "w", zipfile.ZIP_DEFLATED) as z:
        for f in sorted([*carpeta.glob("*.csv"), *carpeta.glob("*json")]):
            z.write(f, f.name)
    return b.getvalue()


LIMPIADOR = Limpiador()


class Manejador(BaseHTTPRequestHandler):
    def do_GET(self):  # noqa: N802
        if self.path == "/salud":
            self._json(200 if LIMPIADOR.listo else 503, {"estado": "listo" if LIMPIADOR.listo else "iniciando"})
        else:
            self._json(404, {"mensaje": "No existe"})

    def do_POST(self):  # noqa: N802
        url = urlparse(self.path)
        largo = int(self.headers.get("Content-Length") or 0)
        origen = parse_qs(url.query).get("origen", [""])[0]
        if url.path != "/limpiar" or origen not in ORIGENES or not 0 < largo <= MAX_ENTRADA:
            self.close_connection = True
            return self._json(400, {"mensaje": "Solicitud inválida", "problemas": []})
        try:
            limpio = LIMPIADOR.limpiar(self.rfile.read(largo), origen)
        except ErrorDatos as e:
            return self._json(422, {"mensaje": "Los archivos tienen errores", "problemas": e.problemas})
        except Exception:
            log.exception("Falló la limpieza")
            return self._json(500, {"mensaje": "La limpieza falló", "problemas": []})
        self._responder(200, "application/zip", limpio)

    def _json(self, estado: int, cuerpo: dict) -> None:
        self._responder(estado, "application/json", json.dumps(cuerpo, ensure_ascii=False).encode())

    def _responder(self, estado: int, tipo: str, cuerpo: bytes) -> None:
        self.send_response(estado)
        self.send_header("Content-Type", tipo)
        self.send_header("Content-Length", str(len(cuerpo)))
        self.end_headers()
        self.wfile.write(cuerpo)

    def log_message(self, formato, *args):  # sin nombres de archivo ni datos en los registros
        log.debug(formato, *args)


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    logging.getLogger("py4j").setLevel(logging.WARNING)
    servidor = ThreadingHTTPServer((os.environ.get("HOST", "127.0.0.1"), int(os.environ.get("PORT", "11600"))), Manejador)
    threading.Thread(target=LIMPIADOR.iniciar, daemon=True).start()
    servidor.serve_forever()
