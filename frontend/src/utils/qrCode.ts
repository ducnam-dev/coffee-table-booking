/**
 * Bộ tạo ma trận QR Code chuẩn ISO/IEC 18004 (Byte mode, Version 1..4) không cần thư viện ngoài.
 * Hỗ trợ tối đa 78 byte UTF-8 (đủ cho mã check-in PAM-RES-... và nội dung vé đặt bàn).
 */

interface VersionSpec {
  version: number;
  size: number;
  ecFormatBits: number; // M = 0b00, L = 0b01
  totalCodewords: number;
  dataCodewords: number;
  eccCodewords: number;
  alignCenters: number[];
}

// Dùng 1 block cho toàn bộ Version 1..3 (Level M) và Version 4 (Level L)
const VERSION_SPECS: VersionSpec[] = [
  { version: 1, size: 21, ecFormatBits: 0b00, totalCodewords: 26, dataCodewords: 16, eccCodewords: 10, alignCenters: [] },
  { version: 2, size: 25, ecFormatBits: 0b00, totalCodewords: 44, dataCodewords: 28, eccCodewords: 16, alignCenters: [6, 18] },
  { version: 3, size: 29, ecFormatBits: 0b00, totalCodewords: 70, dataCodewords: 44, eccCodewords: 26, alignCenters: [6, 22] },
  { version: 4, size: 33, ecFormatBits: 0b01, totalCodewords: 100, dataCodewords: 80, eccCodewords: 20, alignCenters: [6, 26] },
];

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
})();

const gfMul = (a: number, b: number): number => {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
};

const rsGeneratorPoly = (degree: number): number[] => {
  let poly = [1];
  for (let i = 0; i < degree; i++) {
    const next = new Array<number>(poly.length + 1).fill(0);
    const root = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], root);
    }
    poly = next;
  }
  return poly;
};

const rsEncode = (data: number[], eccCount: number): number[] => {
  const gen = rsGeneratorPoly(eccCount);
  const res = new Array<number>(data.length + eccCount).fill(0);
  for (let i = 0; i < data.length; i++) res[i] = data[i];

  for (let i = 0; i < data.length; i++) {
    const factor = res[i];
    if (factor !== 0) {
      for (let j = 1; j < gen.length; j++) {
        res[i + j] ^= gfMul(gen[j], factor);
      }
    }
  }
  return res.slice(data.length);
};

const encodeUtf8Bytes = (text: string): number[] => {
  const bytes: number[] = [];
  for (let i = 0; i < text.length; i++) {
    let code = text.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff && i + 1 < text.length) {
      const next = text.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        code = 0x10000 + ((code - 0xd800) << 10) + (next - 0xdc00);
        i++;
      }
    }
    if (code < 0x80) {
      bytes.push(code);
    } else if (code < 0x800) {
      bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else if (code < 0x10000) {
      bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    } else {
      bytes.push(
        0xf0 | (code >> 18),
        0x80 | ((code >> 12) & 0x3f),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f)
      );
    }
  }
  return bytes;
};

const encodeCodewords = (bytes: number[], spec: VersionSpec): number[] => {
  const bits: number[] = [];
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i--) {
      bits.push((val >> i) & 1);
    }
  };

  // Mode 0100 (Byte) + 8-bit length
  pushBits(0b0100, 4);
  pushBits(bytes.length, 8);
  for (const b of bytes) {
    pushBits(b, 8);
  }

  const maxDataBits = spec.dataCodewords * 8;
  const terminatorLen = Math.min(4, maxDataBits - bits.length);
  for (let i = 0; i < terminatorLen; i++) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);

  const dataWords: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    let byte = 0;
    for (let b = 0; b < 8; b++) {
      byte = (byte << 1) | bits[i + b];
    }
    dataWords.push(byte);
  }

  let padToggle = 0;
  while (dataWords.length < spec.dataCodewords) {
    dataWords.push(padToggle % 2 === 0 ? 0xec : 0x11);
    padToggle++;
  }

  const eccWords = rsEncode(dataWords, spec.eccCodewords);
  return [...dataWords, ...eccWords];
};

const createEmptyGrid = (size: number) =>
  Array.from({ length: size }, () => new Array<boolean>(size).fill(false));

const placeFinderPattern = (
  modules: boolean[][],
  reserved: boolean[][],
  topRow: number,
  leftCol: number
) => {
  const size = modules.length;
  for (let dr = -1; dr <= 7; dr++) {
    for (let dc = -1; dc <= 7; dc++) {
      const r = topRow + dr;
      const c = leftCol + dc;
      if (r < 0 || r >= size || c < 0 || c >= size) continue;
      reserved[r][c] = true;
      const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
      const onBorder = dr === 0 || dr === 6 || dc === 0 || dc === 6;
      const inCenter = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
      modules[r][c] = inOuter && (onBorder || inCenter);
    }
  }
};

const placeAlignmentPattern = (
  modules: boolean[][],
  reserved: boolean[][],
  centerRow: number,
  centerCol: number
) => {
  for (let dr = -2; dr <= 2; dr++) {
    for (let dc = -2; dc <= 2; dc++) {
      const r = centerRow + dr;
      const c = centerCol + dc;
      reserved[r][c] = true;
      const dist = Math.max(Math.abs(dr), Math.abs(dc));
      modules[r][c] = dist === 2 || dist === 0;
    }
  }
};

const reserveFormatCells = (reserved: boolean[][], size: number) => {
  for (let i = 0; i <= 8; i++) {
    if (i !== 6) {
      reserved[8][i] = true;
      reserved[i][8] = true;
    }
  }
  for (let i = size - 8; i < size; i++) {
    reserved[8][i] = true;
    reserved[i][8] = true;
  }
};

const computeFormatBits = (ecFormatBits: number, maskPattern: number): number => {
  const data = (ecFormatBits << 3) | maskPattern;
  let rem = data << 10;
  for (let i = 4; i >= 0; i--) {
    if ((rem >> (i + 10)) & 1) {
      rem ^= 0x537 << i;
    }
  }
  return ((data << 10) | rem) ^ 0x5412;
};

const writeFormatBits = (modules: boolean[][], ecFormatBits: number, maskPattern: number) => {
  const size = modules.length;
  const bits = computeFormatBits(ecFormatBits, maskPattern);

  // Bit 14 (MSB) -> LSB bit 0
  const getBit = (idx: number) => ((bits >> idx) & 1) === 1;

  // Bản sao 1 quanh cụm góc trên-trái + bản sao 2 ở góc dưới-trái / trên-phải
  for (let i = 0; i <= 5; i++) modules[8][i] = getBit(14 - i);
  modules[8][7] = getBit(8);
  modules[8][8] = getBit(7);
  modules[7][8] = getBit(6);
  for (let i = 0; i <= 5; i++) modules[5 - i][8] = getBit(5 - i);

  for (let i = 0; i < 7; i++) modules[size - 1 - i][8] = getBit(14 - i);
  for (let i = 0; i < 8; i++) modules[8][size - 8 + i] = getBit(7 - i);
};

const maskPredicate = (mask: number, r: number, c: number): boolean => {
  switch (mask) {
    case 0: return (r + c) % 2 === 0;
    case 1: return r % 2 === 0;
    case 2: return c % 3 === 0;
    case 3: return (r + c) % 3 === 0;
    case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
    case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
    case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
    case 7: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
    default: return false;
  }
};

const computePenalty = (modules: boolean[][]): number => {
  const n = modules.length;
  let penalty = 0;

  // Rule 1: 5+ ô liên tiếp cùng màu theo hàng / cột
  for (let r = 0; r < n; r++) {
    let rowRun = 1;
    let colRun = 1;
    for (let c = 1; c < n; c++) {
      if (modules[r][c] === modules[r][c - 1]) {
        rowRun++;
      } else {
        if (rowRun >= 5) penalty += 3 + (rowRun - 5);
        rowRun = 1;
      }
      if (modules[c][r] === modules[c - 1][r]) {
        colRun++;
      } else {
        if (colRun >= 5) penalty += 3 + (colRun - 5);
        colRun = 1;
      }
    }
    if (rowRun >= 5) penalty += 3 + (rowRun - 5);
    if (colRun >= 5) penalty += 3 + (colRun - 5);
  }

  // Rule 2: Khối 2x2 cùng màu
  for (let r = 0; r < n - 1; r++) {
    for (let c = 0; c < n - 1; c++) {
      const v = modules[r][c];
      if (v === modules[r][c + 1] && v === modules[r + 1][c] && v === modules[r + 1][c + 1]) {
        penalty += 3;
      }
    }
  }

  // Rule 3: Mẫu giống finder (1:1:3:1:1 kèm 4 ô trắng)
  const checkLinePattern = (line: boolean[]) => {
    for (let i = 0; i <= n - 11; i++) {
      const matchA =
        line[i] && !line[i + 1] && line[i + 2] && line[i + 3] && line[i + 4] && !line[i + 5] && line[i + 6] &&
        !line[i + 7] && !line[i + 8] && !line[i + 9] && !line[i + 10];
      const matchB =
        !line[i] && !line[i + 1] && !line[i + 2] && !line[i + 3] &&
        line[i + 4] && !line[i + 5] && line[i + 6] && line[i + 7] && line[i + 8] && !line[i + 9] && line[i + 10];
      if (matchA || matchB) penalty += 40;
    }
  };
  for (let i = 0; i < n; i++) {
    checkLinePattern(modules[i]);
    const col = new Array<boolean>(n);
    for (let r = 0; r < n; r++) col[r] = modules[r][i];
    checkLinePattern(col);
  }

  // Rule 4: Tỷ lệ ô đen lệch 50%
  let darkCount = 0;
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (modules[r][c]) darkCount++;
    }
  }
  const percent = (darkCount * 100) / (n * n);
  const k = Math.floor(Math.abs(percent - 50) / 5);
  penalty += k * 10;

  return penalty;
};

/**
 * Sinh ma trận boolean[][] chuẩn QR Code cho chuỗi văn bản bất kỳ (tối đa 78 byte UTF-8).
 */
export function generateQrMatrix(rawText: string): boolean[][] {
  const text = (rawText || 'PAM-RES').trim() || 'PAM-RES';
  const rawBytes = encodeUtf8Bytes(text);
  const bytes = rawBytes.length > 78 ? rawBytes.slice(0, 78) : rawBytes;

  const spec =
    VERSION_SPECS.find((s) => bytes.length <= s.dataCodewords - 2) ||
    VERSION_SPECS[VERSION_SPECS.length - 1];

  const size = spec.size;
  const baseModules = createEmptyGrid(size);
  const reserved = createEmptyGrid(size);

  // 3 cụm định vị góc
  placeFinderPattern(baseModules, reserved, 0, 0);
  placeFinderPattern(baseModules, reserved, 0, size - 7);
  placeFinderPattern(baseModules, reserved, size - 7, 0);

  // Alignment patterns (Version >= 2)
  for (const r of spec.alignCenters) {
    for (const c of spec.alignCenters) {
      if (!reserved[r][c]) {
        placeAlignmentPattern(baseModules, reserved, r, c);
      }
    }
  }

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    reserved[6][i] = true;
    reserved[i][6] = true;
    const isDark = i % 2 === 0;
    baseModules[6][i] = isDark;
    baseModules[i][6] = isDark;
  }

  // Ô tối cố định + vùng thông tin định dạng
  reserved[4 * spec.version + 9][8] = true;
  baseModules[4 * spec.version + 9][8] = true;
  reserveFormatCells(reserved, size);

  // Xếp luồng bit dữ liệu + ECC theo đường zigzag từ phải sang trái
  const codewords = encodeCodewords(bytes, spec);
  const bitStream: boolean[] = [];
  for (const cw of codewords) {
    for (let b = 7; b >= 0; b--) {
      bitStream.push(((cw >> b) & 1) === 1);
    }
  }

  let bitIdx = 0;
  let upward = true;
  for (let col = size - 1; col > 0; col -= 2) {
    if (col === 6) col--; // Bỏ qua cột timing pattern
    for (let step = 0; step < size; step++) {
      const r = upward ? size - 1 - step : step;
      for (let dc = 0; dc < 2; dc++) {
        const c = col - dc;
        if (!reserved[r][c]) {
          baseModules[r][c] = bitIdx < bitStream.length ? bitStream[bitIdx++] : false;
        }
      }
    }
    upward = !upward;
  }

  // Thử 8 mẫu mask, chọn mẫu có penalty thấp nhất
  let bestModules = baseModules;
  let bestPenalty = Infinity;

  for (let mask = 0; mask < 8; mask++) {
    const trial = baseModules.map((row, r) =>
      row.map((val, c) => (!reserved[r][c] && maskPredicate(mask, r, c) ? !val : val))
    );
    writeFormatBits(trial, spec.ecFormatBits, mask);
    const p = computePenalty(trial);
    if (p < bestPenalty) {
      bestPenalty = p;
      bestModules = trial;
    }
  }

  return bestModules;
}

