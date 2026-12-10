import { createServer } from 'node:http';
import * as qvac from '@qvac/sdk';
import { cola, historial } from './consulta.js';

const MODELO = process.env.QVAC_MODELO ?? 'QWEN3_1_7B_INST_Q4';
const PUERTO = Number(process.env.PORT ?? 11500);
const HOST = process.env.HOST ?? '127.0.0.1';
const MAX_CUERPO = 64 * 1024;

if (!qvac[MODELO]) {
  console.error(`El SDK de QVAC no incluye el modelo ${MODELO}`);
  process.exit(1);
}

let modelId;
let estado = 'cargando';
const enTurno = cola(8);

async function cargar() {
  let aviso = 0;
  modelId = await qvac.loadModel({
    modelSrc: qvac[MODELO],
    modelConfig: { ctxSize: 2048 },
    onProgress: (p) => {
      if (p.percentage >= aviso) {
        console.log(`Descarga de ${MODELO}: ${Math.round(p.percentage)} %`);
        aviso += 20;
      }
    },
  });
  estado = 'listo';
  console.log(`${MODELO} listo`);
}

async function generar(history, maxTokens = 220) {
  const run = qvac.completion({ modelId, history, stream: true, captureThinking: true, generationParams: { temperature: 0.1, seed: 42, predict: maxTokens } });
  return (await run.final).contentText.trim();
}

function responder(res, codigo, cuerpo) {
  res.writeHead(codigo, { 'Content-Type': 'application/json; charset=utf-8' }).end(JSON.stringify(cuerpo));
}

async function leer(req) {
  const partes = [];
  let total = 0;
  for await (const p of req) {
    if ((total += p.length) > MAX_CUERPO) throw new TypeError('solicitud demasiado grande');
    partes.push(p);
  }
  return JSON.parse(Buffer.concat(partes).toString('utf8'));
}

const servidor = createServer(async (req, res) => {
  try {
    if (req.method === 'GET' && req.url === '/salud') return responder(res, 200, { estado, modelo: MODELO });
    if (req.method !== 'POST' || req.url !== '/consulta') return responder(res, 404, { error: 'no_encontrado' });
    if (estado !== 'listo') return responder(res, 503, { error: 'modelo_no_disponible', estado });
    const cuerpo = await leer(req);
    const h = historial(cuerpo);
    const maxTokens = cuerpo?.seleccionar === true ? 24 : 220;
    responder(res, 200, { texto: await enTurno(() => generar(h, maxTokens)), modelo: MODELO });
  } catch (e) {
    if (e instanceof TypeError || e instanceof SyntaxError) return responder(res, 400, { error: 'solicitud_invalida', detalle: e.message });
    if (e.codigo === 'OCUPADO') return responder(res, 503, { error: 'ocupado' });
    console.error('Fallo de inferencia:', e);
    responder(res, 500, { error: 'fallo_inferencia' });
  }
});

servidor.listen(PUERTO, HOST, () => console.log(`Servicio QVAC en http://${HOST}:${PUERTO}`));
cargar().catch((e) => {
  estado = 'error';
  console.error('No se pudo cargar el modelo:', e);
});

for (const s of ['SIGINT', 'SIGTERM']) {
  process.once(s, async () => {
    servidor.close();
    if (modelId) await qvac.unloadModel({ modelId }).catch(() => {});
    process.exit(0);
  });
}
