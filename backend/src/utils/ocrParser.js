/**
 * Parser especializado para documentos de Moçambique (BI, Passaporte, DIRE, NUIT)
 * e comprovativos de pagamento (M-Pesa, e-Mola, Mkesh e bancos moçambicanos).
 * 100% JavaScript puro (compatível com Backend Node.js e Mobile/Web Expo).
 */

const MOZ_PROVINCES = [
  'Maputo Cidade',
  'Cidade de Maputo',
  'Maputo',
  'Matola',
  'Gaza',
  'Xai-Xai',
  'Inhambane',
  'Maxixe',
  'Sofala',
  'Beira',
  'Manica',
  'Chimoio',
  'Tete',
  'Zambézia',
  'Zambezia',
  'Quelimane',
  'Nampula',
  'Nacala',
  'Cabo Delgado',
  'Pemba',
  'Niassa',
  'Lichinga',
];

const PROVINCE_CANONICAL = {
  'maputo cidade': 'Maputo',
  'cidade de maputo': 'Maputo',
  maputo: 'Maputo',
  matola: 'Maputo',
  gaza: 'Gaza',
  'xai-xai': 'Gaza',
  inhambane: 'Inhambane',
  maxixe: 'Inhambane',
  sofala: 'Sofala',
  beira: 'Sofala',
  manica: 'Manica',
  chimoio: 'Manica',
  tete: 'Tete',
  zambézia: 'Zambézia',
  zambezia: 'Zambézia',
  quelimane: 'Zambézia',
  nampula: 'Nampula',
  nacala: 'Nampula',
  'cabo delgado': 'Cabo Delgado',
  pemba: 'Cabo Delgado',
  niassa: 'Niassa',
  lichinga: 'Niassa',
};

const BANK_KEYWORDS = [
  'millennium bim',
  'millennium',
  'bim',
  'bci',
  'standard bank',
  'moza banco',
  'moza',
  'fnb',
  'absa',
  'access bank',
  'ecobank',
  'nedbank',
  'first capital',
  'socremo',
  'bayport',
  'letshego',
  'banco',
  'nib',
  'iban',
];

const MONTH_MAP = {
  jan: 1, janeiro: 1, january: 1,
  fev: 2, fevereiro: 2, feb: 2, february: 2,
  mar: 3, marco: 3, março: 3, march: 3,
  abr: 4, abril: 4, apr: 4, april: 4,
  mai: 5, maio: 5, may: 5,
  jun: 6, junho: 6, june: 6,
  jul: 7, julho: 7, july: 7,
  ago: 8, agosto: 8, aug: 8, august: 8,
  set: 9, setembro: 9, sep: 9, sept: 9, september: 9,
  out: 10, outubro: 10, oct: 10, october: 10,
  nov: 11, novembro: 11, november: 11,
  dez: 12, dezembro: 12, dec: 12, december: 12,
};

export function normalizeOcrText(text) {
  if (!text) return '';
  return String(text)
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .join('\n');
}

function stripDiacritics(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function normalizeDigitChars(raw) {
  return String(raw || '')
    .toUpperCase()
    .replace(/O/g, '0')
    .replace(/Q/g, '0')
    .replace(/D/g, '0')
    .replace(/[IL|!]/g, '1')
    .replace(/Z/g, '2')
    .replace(/S/g, '5')
    .replace(/B/g, '8');
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

function buildDateInfo(year, month, day) {
  const y = Number(year);
  const m = Number(month);
  const d = Number(day);
  if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) return null;
  if (y < 1900 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const check = new Date(Date.UTC(y, m - 1, d));
  if (
    check.getUTCFullYear() !== y ||
    check.getUTCMonth() !== m - 1 ||
    check.getUTCDate() !== d
  ) {
    return null;
  }
  return {
    iso: `${y}-${pad2(m)}-${pad2(d)}`,
    display: `${pad2(d)}/${pad2(m)}/${y}`,
  };
}

function parseMrzDate(yymmdd, type = 'birth') {
  if (!/^\d{6}$/.test(yymmdd)) return null;
  const yy = Number(yymmdd.slice(0, 2));
  const mm = Number(yymmdd.slice(2, 4));
  const dd = Number(yymmdd.slice(4, 6));
  const currentYearTwoDigits = new Date().getFullYear() % 100;
  let year;
  if (type === 'expiry') {
    year = yy <= currentYearTwoDigits + 40 ? 2000 + yy : 1900 + yy;
  } else {
    year = yy > currentYearTwoDigits ? 1900 + yy : 2000 + yy;
  }
  return buildDateInfo(year, mm, dd);
}

export function extractDateFromString(raw) {
  if (!raw) return null;
  const text = String(raw).trim();

  // DD/MM/YYYY, DD-MM-YYYY, DD.MM.YYYY, DD MM YYYY
  let m = text.match(/(\d{1,2})\s*[\/\-.]\s*(\d{1,2})\s*[\/\-.]\s*(\d{4})/);
  if (m) {
    const info = buildDateInfo(m[3], m[2], m[1]);
    if (info) return info;
  }

  // YYYY-MM-DD or YYYY/MM/DD
  m = text.match(/(\d{4})\s*[\/\-.]\s*(\d{1,2})\s*[\/\-.]\s*(\d{1,2})/);
  if (m) {
    const info = buildDateInfo(m[1], m[2], m[3]);
    if (info) return info;
  }

  // DD/MM/YY
  m = text.match(/(\d{1,2})\s*[\/\-.]\s*(\d{1,2})\s*[\/\-.]\s*(\d{2})\b/);
  if (m) {
    const yy = Number(m[3]);
    const currentTwo = new Date().getFullYear() % 100;
    const year = yy <= currentTwo + 25 ? 2000 + yy : 1900 + yy;
    const info = buildDateInfo(year, m[2], m[1]);
    if (info) return info;
  }

  // DD MMM YYYY (ex: 15 JAN 2026 / 15 Outubro 2028)
  const clean = stripDiacritics(text).toLowerCase();
  m = clean.match(/(\d{1,2})\s+(?:de\s+)?([a-z]{3,10})\.?\s+(?:de\s+)?(\d{4})/);
  if (m && MONTH_MAP[m[2]]) {
    const info = buildDateInfo(m[3], MONTH_MAP[m[2]], m[1]);
    if (info) return info;
  }

  return null;
}

export function extractAllDates(text) {
  const results = [];
  const regex = /(\d{1,2}\s*[\/\-.]\s*\d{1,2}\s*[\/\-.]\s*\d{2,4}|\d{4}\s*[\/\-.]\s*\d{1,2}\s*[\/\-.]\s*\d{1,2})/g;
  let match;
  while ((match = regex.exec(text)) !== null) {
    const info = extractDateFromString(match[1]);
    if (info && !results.some((r) => r.iso === info.iso)) {
      results.push({ ...info, index: match.index });
    }
  }
  return results;
}

export function parseLocalizedAmount(raw) {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : NaN;
  if (!raw) return NaN;
  let s = String(raw).trim().replace(/\s+/g, '');
  s = s.replace(/[^0-9.,]/g, '');
  if (!s) return NaN;

  const lastComma = s.lastIndexOf(',');
  const lastDot = s.lastIndexOf('.');
  if (lastComma > -1 && lastDot > -1) {
    if (lastComma > lastDot) {
      s = s.replace(/\./g, '').replace(',', '.');
    } else {
      s = s.replace(/,/g, '');
    }
  } else if (lastComma > -1) {
    const after = s.slice(lastComma + 1);
    if (after.length <= 2) {
      s = s.replace(',', '.');
    } else {
      s = s.replace(/,/g, '');
    }
  } else if (lastDot > -1) {
    const after = s.slice(lastDot + 1);
    if (after.length === 3 && s.indexOf('.') !== lastDot) {
      s = s.replace(/\./g, '');
    } else if (after.length === 3 && Number(s.replace(/\./g, '')) >= 1000 && !s.endsWith('.00')) {
      const dotParts = s.split('.');
      if (dotParts.every((p, idx) => idx === 0 || p.length === 3)) {
        s = s.replace(/\./g, '');
      }
    }
  }

  const num = parseFloat(s);
  return Number.isFinite(num) ? Math.round((num + Number.EPSILON) * 100) / 100 : NaN;
}

function isDatePast(isoDate) {
  if (!isoDate) return false;
  const todayIso = new Date().toISOString().slice(0, 10);
  return isoDate < todayIso;
}

function normalizeName(raw) {
  if (!raw) return null;
  const cleaned = String(raw)
    .replace(/[<_]+/g, ' ')
    .replace(/[^A-Za-zÀ-ÖØ-öø-ÿ\s'-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleaned.length < 3) return null;
  return cleaned
    .toLowerCase()
    .split(' ')
    .map((w) => (w.length > 0 ? w[0].toUpperCase() + w.slice(1) : w))
    .join(' ');
}

function findProvince(text) {
  const lower = stripDiacritics(text).toLowerCase();
  for (const prov of MOZ_PROVINCES) {
    const key = stripDiacritics(prov).toLowerCase();
    const re = new RegExp(`\\b${key.replace(/\s+/g, '\\s+')}\\b`, 'i');
    if (re.test(lower)) {
      return PROVINCE_CANONICAL[key] || prov;
    }
  }
  return null;
}

export function detectDocumentType(text) {
  const norm = stripDiacritics(text).toLowerCase();

  const receiptScore = [
    /confirmado/,
    /m-?pesa/,
    /e-?mola/,
    /m-?kesh/,
    /comprovativo/,
    /transac[a-z]*\s*(?:id|n|code|cod)?/,
    /transferiu|transferencia/,
    /montante/,
    /valor\s*(?:pago|enviado|transferido)?/,
    /saldo\s*(?:disponivel|actual|atual|m-?pesa)?/,
    /beneficiario/,
    /referencia/,
    /\bnib\b|\biban\b/,
    /millennium|standard bank|\bbci\b|moza banco|absa|\bfnb\b/,
    /\b\d+[.,]\d{2}\s*(?:mt|mzn)\b|\b(?:mt|mzn)\s*\d+/,
  ].reduce((acc, r) => acc + (r.test(norm) ? 1 : 0), 0);

  const identityScore = [
    /bilhete\s*de\s*identidade/,
    /republica\s*de\s*mocambique/,
    /identificacao\s*civil/,
    /passaporte|passport/,
    /\bdire\b/,
    /\bapelido\b/,
    /data\s*de\s*nascimento/,
    /valido\s*ate|data\s*de\s*validade/,
    /filiacao/,
    /naturalidade/,
    /idmoz|p<moz/,
    /\b[0-9oil]{12}[a-z]\b/i,
  ].reduce((acc, r) => acc + (r.test(norm) ? 1 : 0), 0);

  const nuitScore = [
    /\bnuit\b/,
    /identificacao\s*tributaria/,
    /autoridade\s*tributaria/,
    /area\s*fiscal/,
    /contribuinte/,
  ].reduce((acc, r) => acc + (r.test(norm) ? 1 : 0), 0);

  if (nuitScore >= 2 && identityScore < 2) return 'nuit';
  if (receiptScore >= 2 && receiptScore >= identityScore) return 'receipt';
  if (identityScore >= 1) return 'identity';
  if (nuitScore >= 1) return 'nuit';
  if (receiptScore >= 1) return 'receipt';
  return 'identity';
}

function parseMrz(lines) {
  const result = {};
  const mrzLines = lines
    .map((l) =>
      l
        .replace(/\s+/g, '')
        .toUpperCase()
        .replace(/[«‹]/g, '<')
        .replace(/[^A-Z0-9<]/g, '')
    )
    .filter(
      (l) =>
        l.length >= 20 &&
        (l.includes('<<') || l.includes('<<<') || /(?:ID|1D|I0|LD)M[O0][Z2]|P[A-Z<]M[O0][Z2]/.test(l))
    );

  if (mrzLines.length === 0) return result;

  // TD1 (BI - 3 lines of ~30 chars) — tolera pequenas confusões de OCR em IDMOZ
  const td1Start = mrzLines.findIndex(
    (l) =>
      /(?:ID|1D|I0|LD)M[O0][Z2]/.test(l) ||
      (l.startsWith('I') && /M[O0][Z2]/.test(l.slice(0, 8)))
  );
  if (td1Start !== -1) {
    const l1 = mrzLines[td1Start] || '';
    const l2 = mrzLines[td1Start + 1] || '';
    const l3 = mrzLines[td1Start + 2] || '';

    const docBiMatch = l1.match(/M[O0][Z2]<*([0-9OILQ]{12}[A-Z])/);
    if (docBiMatch) {
      const digitsPart = normalizeDigitChars(docBiMatch[1].slice(0, 12));
      const letterPart = docBiMatch[1].slice(12).toUpperCase();
      if (/^\d{12}$/.test(digitsPart)) {
        result.documentNumber = `${digitsPart}${letterPart}`;
      }
    }
    if (!result.documentNumber) {
      const docMatch = l1.match(/M[O0][Z2]<*([A-Z0-9]{9,13})/);
      if (docMatch) {
        result.documentNumber = docMatch[1].replace(/</g, '');
      }
    }
    const l2Match = l2.match(/([0-9OIL]{6})\d?([MFX<])([0-9OIL]{6})/i);
    if (l2Match) {
      result.birthDate = parseMrzDate(normalizeDigitChars(l2Match[1]), 'birth');
      result.gender = l2Match[2] === 'F' ? 'Feminino' : l2Match[2] === 'M' ? 'Masculino' : null;
      result.expiryDate = parseMrzDate(normalizeDigitChars(l2Match[3]), 'expiry');
    }
    const nameLine = l3.includes('<<') ? l3 : (mrzLines[td1Start + 3]?.includes('<<') ? mrzLines[td1Start + 3] : '');
    if (nameLine.includes('<<')) {
      const [surnamePart, givenPart] = nameLine.split('<<');
      const surname = normalizeName(surnamePart);
      const given = normalizeName(givenPart);
      if (given && surname) {
        result.fullName = `${given} ${surname}`.trim();
        result.surname = surname;
        result.givenNames = given;
      }
    }
  }

  // TD3 (Passaporte - 2 lines of ~44 chars)
  const td3Start = mrzLines.findIndex((l) => /^P[A-Z<]MOZ/.test(l));
  if (td3Start !== -1) {
    const l1 = mrzLines[td3Start] || '';
    const l2 = mrzLines[td3Start + 1] || '';

    const namePart = l1.slice(5);
    if (namePart.includes('<<')) {
      const [surnamePart, givenPart] = namePart.split('<<');
      const surname = normalizeName(surnamePart);
      const given = normalizeName(givenPart);
      if (given && surname) {
        result.fullName = `${given} ${surname}`.trim();
        result.surname = surname;
        result.givenNames = given;
      }
    }
    const docRaw = l2.slice(0, 9).replace(/</g, '');
    if (docRaw.length >= 6) result.documentNumber = docRaw;
    const birthRaw = normalizeDigitChars(l2.slice(13, 19));
    if (/^\d{6}$/.test(birthRaw)) result.birthDate = parseMrzDate(birthRaw, 'birth');
    const sexChar = l2.slice(20, 21);
    if (sexChar === 'F' || sexChar === 'M') {
      result.gender = sexChar === 'F' ? 'Feminino' : 'Masculino';
    }
    const expRaw = normalizeDigitChars(l2.slice(21, 27));
    if (/^\d{6}$/.test(expRaw)) result.expiryDate = parseMrzDate(expRaw, 'expiry');
    result.idType = 'Passaporte';
  }

  return result;
}

function getLabelValue(lines, labelRegex, minLength = 2) {
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const cleanLine = stripDiacritics(line);
    const m = cleanLine.match(labelRegex);
    if (m) {
      const after = line.slice(m.index + m[0].length).replace(/^[:.\-\/\s]+/, '').trim();
      if (after && after.length >= minLength && !/^(nome|apelido|data|sexo|estado|resid|local|natural|filia|valid|emiss|altura|assinat)/i.test(stripDiacritics(after))) {
        return after;
      }
      if (lines[i + 1]) {
        const nextClean = stripDiacritics(lines[i + 1]).trim();
        if (nextClean && nextClean.length >= minLength && !/^(nome|apelido|data|sexo|estado|resid|local|natural|filia|valid|emiss|altura|assinat|republica|bilhete|identificacao)/i.test(nextClean)) {
          return lines[i + 1].trim();
        }
      }
    }
  }
  return null;
}

export function parseMozambiqueIdentity(rawText, engineConfidence = null, options = {}) {
  const isBackSide = Boolean(options?.isBackSide);
  const text = normalizeOcrText(rawText);
  const lines = text.split('\n');
  const normText = stripDiacritics(text);
  const warnings = [];
  const fields = {
    idType: 'BI',
    documentNumber: null,
    fullName: null,
    surname: null,
    givenNames: null,
    birthDate: null,
    issueDate: null,
    expiryDate: null,
    gender: null,
    issueLocation: null,
    residence: null,
    province: null,
    nuit: null,
    isExpired: false,
    isInvalidIssueDate: false,
  };

  // Detect ID subtype
  if (/passaporte|passport|\bp<moz/i.test(normText)) {
    fields.idType = 'Passaporte';
  } else if (/\bdire\b|identificacao\s+de\s+estrangeiro/i.test(normText)) {
    fields.idType = 'DIRE';
  }

  // 1) Try MRZ first (most accurate)
  const mrz = parseMrz(lines);
  Object.entries(mrz).forEach(([k, v]) => {
    if (v) fields[k] = v;
  });

  // 2) BI Number (12 digits + 1 letter, handling common OCR confusions O->0, I/l->1)
  const biCandidateRegex = /\b([0-9OILQ]{12})\s*([A-Z])\b/gi;
  let biMatch;
  while ((biMatch = biCandidateRegex.exec(text)) !== null) {
    const digitsPart = normalizeDigitChars(biMatch[1]);
    const letterPart = biMatch[2].toUpperCase();
    if (/^\d{12}$/.test(digitsPart) && /^[A-Z]$/.test(letterPart)) {
      fields.documentNumber = `${digitsPart}${letterPart}`;
      fields.idType = 'BI';
      break;
    }
  }

  // Fallback compact BI pattern without word boundary around noisy punctuation
  if (!fields.documentNumber) {
    const compactBi = normText.match(/(?:BILHETE|IDENTIDADE|NO\.?|Nº|N\.?º|DOC(?:UMENTO)?)\D{0,15}([0-9OILQ]{12}[A-Z])/i);
    if (compactBi) {
      const d = normalizeDigitChars(compactBi[1].slice(0, 12));
      const l = compactBi[1].slice(12).toUpperCase();
      if (/^\d{12}$/.test(d)) {
        fields.documentNumber = `${d}${l}`;
      }
    }
  }

  // Passport number fallback
  if (!fields.documentNumber && fields.idType === 'Passaporte') {
    const passMatch = normText.match(/\b([A-Z]{2}\d{6,7})\b/);
    if (passMatch) fields.documentNumber = passMatch[1].toUpperCase();
  }

  // DIRE fallback
  if (!fields.documentNumber && fields.idType === 'DIRE') {
    const direMatch = normText.match(/\b(\d{2}[A-Z]{2}\d{5,9}[A-Z]?)\b/i);
    if (direMatch) fields.documentNumber = direMatch[1].toUpperCase();
  }

  // 3) Name extraction
  const fullNameLabel = getLabelValue(lines, /\b(?:nome\s*completo|full\s*name)\b/i);
  if (fullNameLabel && !fields.fullName) {
    fields.fullName = normalizeName(fullNameLabel);
  }
  const surnameLabel = getLabelValue(lines, /\b(?:apelido|surname|sobrenome)\b/i);
  const givenLabel = getLabelValue(lines, /\b(?:nome\(?s\)?|given\s*names?|primeiro\s*nome)\b/i);
  if (surnameLabel && !fields.surname) fields.surname = normalizeName(surnameLabel);
  if (givenLabel && !fields.givenNames && givenLabel !== fullNameLabel) fields.givenNames = normalizeName(givenLabel);

  if (!fields.fullName && (fields.givenNames || fields.surname)) {
    fields.fullName = [fields.givenNames, fields.surname].filter(Boolean).join(' ').trim();
  }

  // 4) Dates (Birth, Issue, Expiry)
  const birthRaw = getLabelValue(lines, /\b(?:data\s*de\s*nascimento|nascimento|date\s*of\s*birth|nasc\.?)\b/i);
  if (birthRaw) {
    const d = extractDateFromString(birthRaw);
    if (d) fields.birthDate = d;
  }

  const issueRaw = getLabelValue(lines, /\b(?:data\s*de\s*emissao|emissao|emitido\s*em|date\s*of\s*issue)\b/i);
  if (issueRaw) {
    const d = extractDateFromString(issueRaw);
    if (d) fields.issueDate = d;
  }

  const expiryRaw = getLabelValue(lines, /\b(?:valido\s*ate|data\s*de\s*validade|validade|expiry\s*date|expires?)\b/i);
  if (expiryRaw) {
    const d = extractDateFromString(expiryRaw);
    if (d) fields.expiryDate = d;
  }

  // Heuristic date assignment if labels weren't read cleanly
  const allDates = extractAllDates(text);
  const currentYear = new Date().getFullYear();
  if (!fields.birthDate) {
    const likelyBirth = allDates.find((d) => {
      const y = Number(d.iso.slice(0, 4));
      return y >= 1930 && y <= currentYear - 16;
    });
    if (likelyBirth) fields.birthDate = { iso: likelyBirth.iso, display: likelyBirth.display };
  }
  if (!fields.expiryDate) {
    const likelyExpiry = allDates
      .filter((d) => d.iso !== fields.birthDate?.iso && d.iso !== fields.issueDate?.iso)
      .sort((a, b) => (a.iso > b.iso ? -1 : 1))[0];
    if (likelyExpiry && Number(likelyExpiry.iso.slice(0, 4)) >= currentYear - 5) {
      fields.expiryDate = { iso: likelyExpiry.iso, display: likelyExpiry.display };
    }
  }

  const todayIso = new Date().toISOString().slice(0, 10);

  if (fields.issueDate?.iso) {
    const issueYear = Number(fields.issueDate.iso.slice(0, 4));
    if (issueYear > currentYear || fields.issueDate.iso > todayIso) {
      fields.isInvalidIssueDate = true;
      warnings.push(
        `Data de emissão inválida (${fields.issueDate.display}): deve ser igual ou inferior ao ano/data corrente.`
      );
    }
  }

  if (fields.expiryDate?.iso) {
    const expiryYear = Number(fields.expiryDate.iso.slice(0, 4));
    if (expiryYear < currentYear || isDatePast(fields.expiryDate.iso) || fields.expiryDate.iso < todayIso) {
      fields.isExpired = true;
      warnings.push(
        `O documento já não é válido ou está caducado/expirado (validade: ${fields.expiryDate.display}).`
      );
    }
  }

  // 5) Gender
  if (!fields.gender) {
    const sexVal = getLabelValue(lines, /\b(?:sexo|sex|genero)\b/i, 1);
    if (sexVal) {
      const s = stripDiacritics(sexVal).toLowerCase();
      if (/^f|femin|mulher/.test(s)) fields.gender = 'Feminino';
      else if (/^m|mascul|homem/.test(s)) fields.gender = 'Masculino';
    }
  }

  // 6) Location / Residence / Province
  const issueLoc = getLabelValue(lines, /\b(?:local\s*de\s*emissao|emitido\s*em|naturalidade)\b/i);
  if (issueLoc && !/\d{2}[\/\-.]\d{2}[\/\-.]\d{4}/.test(issueLoc)) {
    fields.issueLocation = normalizeName(issueLoc);
  }
  const residence = getLabelValue(lines, /\b(?:residencia|morada|endereco)\b/i);
  if (residence) fields.residence = residence.trim();

  fields.province = findProvince(fields.residence || fields.issueLocation || text);
  if (!fields.issueLocation && fields.province) {
    fields.issueLocation = fields.province;
  }

  // 7) NUIT (if also printed on document)
  const nuitMatch = normText.match(/\bNUIT\D{0,10}([1-9][0-9OILQ]{8})\b/i);
  if (nuitMatch) {
    const cleanNuit = normalizeDigitChars(nuitMatch[1]);
    if (/^[1-9]\d{8}$/.test(cleanNuit)) {
      fields.nuit = cleanNuit;
    }
  }

  // Confidence scoring
  let score = 0;
  if (fields.documentNumber) score += 35;
  if (fields.fullName) score += 25;
  if (fields.birthDate) score += 15;
  if (fields.expiryDate) score += 15;
  if (fields.issueLocation || fields.province) score += 5;
  if (fields.gender) score += 5;
  if (Number.isFinite(engineConfidence) && engineConfidence > 0) {
    score = Math.round(score * 0.75 + Math.min(100, engineConfidence) * 0.25);
  }

  const hasBackContext =
    isBackSide &&
    (/\b(?:filiacao|residencia|estado\s*civil|local\s*de\s*emissao|validade|valido|altura|pai|mae|solteiro|casado|moz)\b/i.test(normText) ||
      Boolean(fields.expiryDate || fields.residence || fields.issueLocation));

  if (!fields.documentNumber && !fields.fullName && !hasBackContext) {
    warnings.push('Não foi possível ler automaticamente o número do BI ou nome. Tire uma foto com boa luz e sem reflexos.');
  }

  return {
    documentType: isBackSide ? 'identity_back' : 'identity',
    confidence: Math.min(100, score),
    fields,
    warnings,
    rawText: text,
  };
}

export function parseMozambiqueNuit(rawText, engineConfidence = null) {
  const text = normalizeOcrText(rawText);
  const lines = text.split('\n');
  const normText = stripDiacritics(text);
  const warnings = [];
  const fields = {
    nuit: null,
    fullName: null,
    taxOffice: null,
    issueDate: null,
  };

  const labeledMatch = normText.match(/\bNUIT\D{0,15}([1-9][0-9OILQ]{8})\b/i);
  if (labeledMatch) {
    const candidate = normalizeDigitChars(labeledMatch[1]);
    if (/^[1-9]\d{8}$/.test(candidate)) fields.nuit = candidate;
  }
  if (!fields.nuit) {
    const fallbackMatch = text.match(/\b([1-9]\d{8})\b/);
    if (fallbackMatch) fields.nuit = fallbackMatch[1];
  }

  const nameRaw = getLabelValue(lines, /\b(?:nome|contribuinte|sujeito\s*passivo)\b/i);
  if (nameRaw) fields.fullName = normalizeName(nameRaw);

  const areaRaw = getLabelValue(lines, /\b(?:area\s*fiscal|direcc?ao|reparticao)\b/i);
  if (areaRaw) fields.taxOffice = areaRaw.trim();

  const dateRaw = getLabelValue(lines, /\b(?:data\s*de\s*emissao|data)\b/i);
  if (dateRaw) fields.issueDate = extractDateFromString(dateRaw);

  let score = 0;
  if (fields.nuit) score += 60;
  if (fields.fullName) score += 25;
  if (fields.issueDate || fields.taxOffice) score += 15;
  if (Number.isFinite(engineConfidence) && engineConfidence > 0) {
    score = Math.round(score * 0.75 + Math.min(100, engineConfidence) * 0.25);
  }

  if (!fields.nuit) {
    warnings.push('Não foi possível identificar os 9 dígitos do NUIT. Confirme a nitidez da imagem.');
  }

  return {
    documentType: 'nuit',
    confidence: Math.min(100, score),
    fields,
    warnings,
    rawText: text,
  };
}

export function parseMozambiqueReceipt(rawText, engineConfidence = null) {
  const text = normalizeOcrText(rawText);
  const lines = text.split('\n');
  const normText = stripDiacritics(text).toLowerCase();
  const warnings = [];
  const fields = {
    paymentMethod: null,
    transactionId: null,
    amount: null,
    currency: 'MT',
    date: null,
    phone: null,
    beneficiary: null,
    bankName: null,
  };

  // 1) Payment Method detection
  if (/m-?pesa|vodacom|\bconfirmado\s+[a-z0-9]{8,12}\b/i.test(normText)) {
    fields.paymentMethod = 'mpesa';
  } else if (/e-?mola|movitel/i.test(normText)) {
    fields.paymentMethod = 'emola';
  } else if (/m-?kesh|tmcel/i.test(normText)) {
    fields.paymentMethod = 'mkesh';
  } else if (BANK_KEYWORDS.some((kw) => normText.includes(kw))) {
    fields.paymentMethod = 'bank_transfer';
    if (normText.includes('millennium') || /\bbim\b/.test(normText)) fields.bankName = 'Millennium bim';
    else if (/\bbci\b/.test(normText)) fields.bankName = 'BCI';
    else if (normText.includes('standard bank')) fields.bankName = 'Standard Bank';
    else if (normText.includes('moza')) fields.bankName = 'Moza Banco';
    else if (normText.includes('absa')) fields.bankName = 'Absa';
    else if (normText.includes('fnb')) fields.bankName = 'FNB';
    else if (normText.includes('access')) fields.bankName = 'Access Bank';
    else if (normText.includes('ecobank')) fields.bankName = 'Ecobank';
  }

  // 2) Transaction ID / Reference
  const txPatterns = [
    /\bconfirmado\s+([A-Z0-9]{7,15})\b/i,
    /\b(?:id\s*(?:da\s*)?transac[a-z]*|transac[a-z]*\s*id|cod(?:igo)?\s*(?:da\s*)?transac[a-z]*)\s*[:.#-]?\s*([A-Z0-9]{6,20})/i,
    /\b(?:ref(?:erencia|\.)?|n\.?º?\s*(?:de\s*)?(?:operacao|comprovativo|recibo|doc))\s*[:.#-]?\s*([A-Z0-9\/-]{5,24})/i,
    /\b(PP\d{6}\.\d{4}\.[A-Z0-9]+)\b/i,
  ];
  for (const pat of txPatterns) {
    const m = stripDiacritics(text).match(pat);
    if (m && m[1] && !/^(mt|mzn|data|hora|valor|saldo)$/i.test(m[1])) {
      fields.transactionId = m[1].trim().toUpperCase();
      break;
    }
  }

  // 3) Amount (avoid balance lines!)
  const amountPatterns = [
    /\b(?:transferiu|enviou|pagou|recebeu|deposito\s+de)\s*[:\-]?\s*(?:mt|mzn)?\s*([\d.,]+)\s*(?:mt|mzn)?/i,
    /\b(?:montante|valor(?:\s+(?:pago|transferido|enviado|da\s+operacao|total))?|importancia)\s*[:\-]?\s*(?:mt|mzn)?\s*([\d.,]+)\s*(?:mt|mzn)?/i,
    /(?:^|\s)([\d]{1,3}(?:[.,\s]\d{3})*(?:[.,]\d{2})|\d+(?:[.,]\d{1,2})?)\s*(?:MT|MZN)\b/i,
    /\b(?:MT|MZN)\s*([\d]{1,3}(?:[.,\s]\d{3})*(?:[.,]\d{2})|\d+(?:[.,]\d{1,2})?)/i,
  ];
  for (const line of lines) {
    const lNorm = stripDiacritics(line).toLowerCase();
    if (/saldo|taxa|comissao|tarifa|limite/.test(lNorm)) continue;
    for (let p = 0; p < 2; p++) {
      const m = stripDiacritics(line).match(amountPatterns[p]);
      if (m && m[1]) {
        const val = parseLocalizedAmount(m[1]);
        if (Number.isFinite(val) && val > 0 && val < 100000000) {
          fields.amount = val;
          break;
        }
      }
    }
    if (fields.amount) break;
  }
  if (!fields.amount) {
    for (const line of lines) {
      const lNorm = stripDiacritics(line).toLowerCase();
      if (/saldo|taxa|comissao|tarifa/.test(lNorm)) continue;
      for (let p = 2; p < amountPatterns.length; p++) {
        const m = line.match(amountPatterns[p]);
        if (m && m[1]) {
          const val = parseLocalizedAmount(m[1]);
          if (Number.isFinite(val) && val > 0 && val < 100000000) {
            fields.amount = val;
            break;
          }
        }
      }
      if (fields.amount) break;
    }
  }

  // 4) Date
  const dateRaw = getLabelValue(lines, /\b(?:data|date|efectuado\s*em|realizado\s*em)\b/i);
  if (dateRaw) fields.date = extractDateFromString(dateRaw);
  if (!fields.date) {
    const firstDate = extractDateFromString(text);
    if (firstDate) fields.date = firstDate;
  }

  // 5) Mozambican Phone
  const phoneMatch = text.replace(/\s+/g, '').match(/(?:\+?258|00258)?(8[2-7]\d{7})/);
  if (phoneMatch) fields.phone = phoneMatch[1];

  // 6) Beneficiary
  const benefRaw = getLabelValue(lines, /\b(?:beneficiario|destinatario|para|favorecido|entidade)\b/i);
  if (benefRaw) fields.beneficiary = benefRaw.trim().slice(0, 80);

  // Confidence
  let score = 0;
  if (fields.amount) score += 35;
  if (fields.transactionId) score += 35;
  if (fields.paymentMethod) score += 15;
  if (fields.date) score += 10;
  if (fields.phone || fields.beneficiary) score += 5;
  if (Number.isFinite(engineConfidence) && engineConfidence > 0) {
    score = Math.round(score * 0.75 + Math.min(100, engineConfidence) * 0.25);
  }

  if (!fields.amount && !fields.transactionId) {
    warnings.push('Não foi possível detectar automaticamente o valor ou a referência no comprovativo. Confirme os dados manualmente.');
  }

  return {
    documentType: 'receipt',
    confidence: Math.min(100, score),
    fields,
    warnings,
    rawText: text,
  };
}

export function parseOcrText(rawText, documentType = 'auto', engineConfidence = null) {
  const normalized = normalizeOcrText(rawText);
  const resolvedType =
    !documentType || documentType === 'auto'
      ? detectDocumentType(normalized)
      : String(documentType).toLowerCase();

  if (resolvedType === 'receipt' || resolvedType === 'payment_receipt') {
    return parseMozambiqueReceipt(normalized, engineConfidence);
  }
  if (resolvedType === 'nuit') {
    return parseMozambiqueNuit(normalized, engineConfidence);
  }
  return parseMozambiqueIdentity(normalized, engineConfidence, {
    isBackSide: resolvedType === 'identity_back',
  });
}

export default {
  parseOcrText,
  parseMozambiqueIdentity,
  parseMozambiqueNuit,
  parseMozambiqueReceipt,
  detectDocumentType,
  normalizeOcrText,
  parseLocalizedAmount,
  extractDateFromString,
};
