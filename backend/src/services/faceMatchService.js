import { createRequire } from 'module';
import path from 'path';
import fs from 'fs';
import Document from '../models/Document.js';
import User from '../models/User.js';

const require = createRequire(import.meta.url);

let faceapi = null;
let Jimp = null;
let initPromise = null;
let resolvedBackend = null;

const findModelDir = () => {
  const candidates = [
    path.resolve(process.cwd(), 'node_modules/@vladmandic/face-api/model'),
    path.resolve(process.cwd(), '..', 'node_modules/@vladmandic/face-api/model'),
    path.resolve(process.cwd(), 'models/face-api'),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(dir)) return dir;
  }
  throw new Error('Diretório de modelos do @vladmandic/face-api não encontrado.');
};

export async function initFaceApi() {
  if (initPromise) return initPromise;

  initPromise = (async () => {
    faceapi = require('@vladmandic/face-api/dist/face-api.node-wasm.js');
    Jimp = require('jimp');

    try {
      await faceapi.tf.setBackend('cpu');
      await faceapi.tf.ready();
      resolvedBackend = 'cpu';
    } catch {
      await faceapi.tf.setBackend('wasm');
      await faceapi.tf.ready();
      resolvedBackend = 'wasm';
    }

    const modelPath = findModelDir();
    await Promise.all([
      faceapi.nets.ssdMobilenetv1.loadFromDisk(modelPath),
      faceapi.nets.faceLandmark68Net.loadFromDisk(modelPath),
      faceapi.nets.faceRecognitionNet.loadFromDisk(modelPath),
    ]);

    return { backend: resolvedBackend, modelPath };
  })().catch((err) => {
    initPromise = null;
    throw err;
  });

  return initPromise;
}

async function loadImageSource(source) {
  if (!source) throw new Error('Fonte de imagem vazia.');
  if (Buffer.isBuffer(source)) {
    return Jimp.read(source);
  }
  if (typeof source === 'string') {
    if (source.startsWith('data:image/')) {
      const base64Data = source.split(',')[1] || '';
      return Jimp.read(Buffer.from(base64Data, 'base64'));
    }
    if (source.startsWith('http://') || source.startsWith('https://')) {
      const resp = await fetch(source);
      if (!resp.ok) throw new Error(`Falha ao obter imagem remota (${resp.status}).`);
      const arr = await resp.arrayBuffer();
      return Jimp.read(Buffer.from(arr));
    }
    if (!fs.existsSync(source)) {
      throw new Error(`Ficheiro de imagem não encontrado: ${source}`);
    }
    return Jimp.read(source);
  }
  throw new Error('Tipo de fonte de imagem não suportado.');
}

function jimpToRgbTensor(jimpImg) {
  const { width, height, data } = jimpImg.bitmap;
  const numPixels = width * height;
  const rgb = new Int32Array(numPixels * 3);
  for (let i = 0; i < numPixels; i++) {
    const srcIdx = i * 4;
    const dstIdx = i * 3;
    rgb[dstIdx] = data[srcIdx];
    rgb[dstIdx + 1] = data[srcIdx + 1];
    rgb[dstIdx + 2] = data[srcIdx + 2];
  }
  return faceapi.tf.tensor3d(rgb, [height, width, 3], 'int32');
}

async function detectDescriptorFromJimp(jimpImg, minConfidence = 0.4) {
  const maxDim = 900;
  const working = jimpImg.clone();
  if (Math.max(working.bitmap.width, working.bitmap.height) > maxDim) {
    working.scaleToFit(maxDim, maxDim);
  }

  const tensor = jimpToRgbTensor(working);
  try {
    const options = new faceapi.SsdMobilenetv1Options({ minConfidence });
    const detection = await faceapi
      .detectSingleFace(tensor, options)
      .withFaceLandmarks()
      .withFaceDescriptor();
    return detection || null;
  } finally {
    tensor.dispose();
  }
}

export async function extractFaceDescriptor(source, { tryRotations = false } = {}) {
  await initFaceApi();
  const img = await loadImageSource(source);

  let detection = await detectDescriptorFromJimp(img, 0.42);
  if (!detection && tryRotations) {
    for (const angle of [90, 270, 180]) {
      const rotated = img.clone().rotate(angle);
      detection = await detectDescriptorFromJimp(rotated, 0.38);
      if (detection) break;
    }
  }

  if (!detection) {
    return {
      found: false,
      descriptor: null,
      confidence: 0,
    };
  }

  return {
    found: true,
    descriptor: detection.descriptor,
    confidence: Math.round((detection.detection?.score || 0) * 100),
  };
}

export function distanceToSimilarityScore(distance) {
  const d = Number(distance);
  if (!Number.isFinite(d)) return 0;
  if (d <= 0.50) {
    return Math.round(75 + ((0.50 - Math.max(0, d)) / 0.50) * 25);
  }
  if (d <= 0.60) {
    return Math.round(60 + ((0.60 - d) / 0.10) * 14);
  }
  return Math.round(Math.max(0, 60 - ((d - 0.60) / 0.40) * 60));
}

/**
 * Compara o rosto na foto do BI (frente) com a Selfie tirada pelo cliente.
 * @returns {{
 *   success: boolean,
 *   matched: boolean,
 *   status: 'matched' | 'review' | 'mismatch' | 'no_face_id' | 'no_face_selfie' | 'error',
 *   score: number,
 *   distance: number | null,
 *   idFaceConfidence: number,
 *   selfieFaceConfidence: number,
 *   backend: string,
 *   message: string
 * }}
 */
export async function compareIdAndSelfieFaces(idSource, selfieSource) {
  await initFaceApi();

  // Executar sequencialmente para evitar picos de memória e concorrência de tensores
  const idFace = await extractFaceDescriptor(idSource, { tryRotations: true });
  const selfieFace = await extractFaceDescriptor(selfieSource, { tryRotations: true });

  if (!idFace.found) {
    return {
      success: false,
      matched: false,
      status: 'no_face_id',
      score: 0,
      distance: null,
      idFaceConfidence: 0,
      selfieFaceConfidence: selfieFace.confidence || 0,
      backend: resolvedBackend || 'wasm',
      message: 'Não foi possível detetar um rosto nítido na fotografia do BI (Frente). Fotografe novamente sem reflexos.',
    };
  }

  if (!selfieFace.found) {
    return {
      success: false,
      matched: false,
      status: 'no_face_selfie',
      score: 0,
      distance: null,
      idFaceConfidence: idFace.confidence || 0,
      selfieFaceConfidence: 0,
      backend: resolvedBackend || 'wasm',
      message: 'Não foi possível detetar o seu rosto na Selfie. Tire a fotografia em local bem iluminado e olhando para a câmara.',
    };
  }

  const distance = Number(faceapi.euclideanDistance(idFace.descriptor, selfieFace.descriptor).toFixed(4));
  const score = distanceToSimilarityScore(distance);

  let status = 'mismatch';
  let matched = false;
  let message = `As fotos do BI e da Selfie são divergentes (${score}% de semelhança).`;

  if (score >= 75) {
    status = 'matched';
    matched = true;
    message = `Identidade facial confirmada automaticamente (${score}% de semelhança).`;
  } else if (score >= 60) {
    status = 'review';
    matched = true;
    message = `Semelhança moderada (${score}%). Recomendada confirmação visual pelo operador.`;
  }

  return {
    success: true,
    matched,
    status,
    score,
    distance,
    idFaceConfidence: idFace.confidence,
    selfieFaceConfidence: selfieFace.confidence,
    backend: resolvedBackend || 'wasm',
    message,
  };
}

export function resolveStoredDocumentSource(fileUrl) {
  if (!fileUrl || typeof fileUrl !== 'string') return null;
  if (fileUrl.startsWith('http://') || fileUrl.startsWith('https://')) {
    return fileUrl;
  }
  const uploadsRoot = path.resolve(process.cwd(), 'uploads');
  const cleaned = fileUrl.replace(/^\/+/, '');
  const candidates = [
    path.resolve(process.cwd(), cleaned),
    path.resolve(fileUrl),
  ];
  for (const candidate of candidates) {
    if ((candidate.startsWith(uploadsRoot + path.sep) || candidate === uploadsRoot) && fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

export async function compareClientIdentityDocs(clientId, { saveToUser = true } = {}) {
  if (!clientId) {
    return {
      success: false,
      matched: false,
      status: 'error',
      score: 0,
      distance: null,
      message: 'Cliente não especificado para comparação facial.',
    };
  }

  const [identityDoc, selfieDoc] = await Promise.all([
    Document.findOne({ client: clientId, type: { $in: ['identity_card', 'bi'] } }).sort({ createdAt: -1 }),
    Document.findOne({ client: clientId, type: 'selfie' }).sort({ createdAt: -1 }),
  ]);

  if (!identityDoc || !selfieDoc) {
    return {
      success: false,
      matched: false,
      status: 'pending',
      score: 0,
      distance: null,
      missing: [!identityDoc ? 'BI (Frente)' : null, !selfieDoc ? 'Selfie' : null].filter(Boolean),
      message: !identityDoc && !selfieDoc
        ? 'Faltam as fotografias do BI (Frente) e da Selfie.'
        : !identityDoc
        ? 'Falta a fotografia do BI (Frente) para comparar.'
        : 'Falta a fotografia da Selfie para comparar.',
    };
  }

  const idSource = resolveStoredDocumentSource(identityDoc.fileUrl);
  const selfieSource = resolveStoredDocumentSource(selfieDoc.fileUrl);
  if (!idSource || !selfieSource) {
    return {
      success: false,
      matched: false,
      status: 'error',
      score: 0,
      distance: null,
      message: 'Ficheiros de imagem do BI ou da Selfie não estão acessíveis no servidor.',
    };
  }

  const result = await compareIdAndSelfieFaces(idSource, selfieSource);

  if (saveToUser) {
    await User.findByIdAndUpdate(clientId, {
      $set: {
        'identityVerification.faceMatchScore': result.score,
        'identityVerification.faceMatchDistance': result.distance,
        'identityVerification.faceMatchStatus': result.status,
        'identityVerification.faceMatchMessage': result.message,
        'identityVerification.faceMatchCheckedAt': new Date(),
        'identityVerification.identityDocId': identityDoc._id,
        'identityVerification.selfieDocId': selfieDoc._id,
      },
    });
  }

  return {
    ...result,
    identityDocId: identityDoc._id,
    selfieDocId: selfieDoc._id,
  };
}

export default {
  initFaceApi,
  extractFaceDescriptor,
  compareIdAndSelfieFaces,
  compareClientIdentityDocs,
  resolveStoredDocumentSource,
  distanceToSimilarityScore,
};
