/**
 * Lightweight ISO/IEC 18004 QR Code SVG Generator (Byte Mode, ECC Level L, Versions 1-8).
 * Menghasilkan QR code nyata yang dapat dipindai kamera ponsel untuk URL dinamis.
 */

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

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(ecCount: number): number[] {
  let poly = [1];
  for (let i = 0; i < ecCount; i++) {
    const next = new Array<number>(poly.length + 1).fill(0);
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], GF_EXP[i]);
    }
    poly = next;
  }
  return poly;
}

function rsEncode(data: number[], ecCount: number): number[] {
  const gen = rsGeneratorPoly(ecCount);
  const res = new Array<number>(data.length + ecCount).fill(0);
  for (let i = 0; i < data.length; i++) res[i] = data[i];
  for (let i = 0; i < data.length; i++) {
    const factor = res[i];
    if (factor !== 0) {
      for (let j = 0; j < gen.length; j++) {
        res[i + j] ^= gfMul(gen[j], factor);
      }
    }
  }
  return res.slice(data.length);
}

// Version 1..8 Level L capacities (totalCodewords, ecPerBlock, blocks, alignmentCenters)
const VERSIONS: Array<{
  ver: number;
  size: number;
  dataBytes: number;
  ecBytes: number;
  align: number[];
}> = [
  { ver: 1, size: 21, dataBytes: 19, ecBytes: 7, align: [] },
  { ver: 2, size: 25, dataBytes: 34, ecBytes: 10, align: [6, 18] },
  { ver: 3, size: 29, dataBytes: 55, ecBytes: 15, align: [6, 22] },
  { ver: 4, size: 33, dataBytes: 80, ecBytes: 20, align: [6, 26] },
  { ver: 5, size: 37, dataBytes: 108, ecBytes: 26, align: [6, 30] },
  { ver: 6, size: 41, dataBytes: 136, ecBytes: 18, align: [6, 34] }, // 2 blocks of 68+18
  { ver: 7, size: 45, dataBytes: 156, ecBytes: 20, align: [6, 22, 38] }, // 2 blocks of 78+20
  { ver: 8, size: 49, dataBytes: 194, ecBytes: 24, align: [6, 24, 42] }, // 2 blocks of 97+24
];

function encodeBytes(text: string): { verIdx: number; codewords: number[] } {
  const bytes = Array.from(new TextEncoder().encode(text));
  const verIdx = VERSIONS.findIndex((v) => bytes.length + 2 <= v.dataBytes);
  const spec = VERSIONS[verIdx >= 0 ? verIdx : VERSIONS.length - 1];
  const actualIdx = verIdx >= 0 ? verIdx : VERSIONS.length - 1;

  const bits: number[] = [];
  const pushBits = (val: number, len: number): void => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
  };

  // Byte mode indicator (0100) + 8-bit length (versions 1-9)
  pushBits(0b0100, 4);
  const payload = bytes.slice(0, spec.dataBytes - 2);
  pushBits(payload.length, 8);
  for (const b of payload) pushBits(b, 8);

  // Terminator
  const maxBits = spec.dataBytes * 8;
  for (let i = 0; i < 4 && bits.length < maxBits; i++) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);

  const data: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    let b = 0;
    for (let j = 0; j < 8; j++) b = (b << 1) | bits[i + j];
    data.push(b);
  }
  const pads = [0xec, 0x11];
  let pIdx = 0;
  while (data.length < spec.dataBytes) {
    data.push(pads[pIdx % 2]);
    pIdx++;
  }

  if (spec.ver <= 5) {
    const ec = rsEncode(data, spec.ecBytes);
    return { verIdx: actualIdx, codewords: [...data, ...ec] };
  }

  // Versions 6-8 Level L use 2 equal blocks
  const half = spec.dataBytes / 2;
  const b1 = data.slice(0, half);
  const b2 = data.slice(half);
  const ec1 = rsEncode(b1, spec.ecBytes);
  const ec2 = rsEncode(b2, spec.ecBytes);
  const interleaved: number[] = [];
  for (let i = 0; i < half; i++) {
    interleaved.push(b1[i], b2[i]);
  }
  for (let i = 0; i < spec.ecBytes; i++) {
    interleaved.push(ec1[i], ec2[i]);
  }
  return { verIdx: actualIdx, codewords: interleaved };
}

function buildMatrix(text: string): boolean[][] {
  const { verIdx, codewords } = encodeBytes(text);
  const spec = VERSIONS[verIdx];
  const n = spec.size;
  const mat: (boolean | null)[][] = Array.from({ length: n }, () =>
    new Array<boolean | null>(n).fill(null)
  );
  const reserved: boolean[][] = Array.from({ length: n }, () =>
    new Array<boolean>(n).fill(false)
  );

  const setFixed = (r: number, c: number, val: boolean): void => {
    if (r >= 0 && r < n && c >= 0 && c < n) {
      mat[r][c] = val;
      reserved[r][c] = true;
    }
  };

  const placeFinder = (br: number, bc: number): void => {
    for (let r = -1; r <= 7; r++) {
      for (let c = -1; c <= 7; c++) {
        const in7 = r >= 0 && r <= 6 && c >= 0 && c <= 6;
        const dark =
          in7 &&
          (r === 0 || r === 6 || c === 0 || c === 6 || (r >= 2 && r <= 4 && c >= 2 && c <= 4));
        setFixed(br + r, bc + c, dark);
      }
    }
  };

  placeFinder(0, 0);
  placeFinder(0, n - 7);
  placeFinder(n - 7, 0);

  // Timing patterns
  for (let i = 8; i < n - 8; i++) {
    setFixed(6, i, i % 2 === 0);
    setFixed(i, 6, i % 2 === 0);
  }

  // Alignment patterns
  for (const ar of spec.align) {
    for (const ac of spec.align) {
      if (reserved[ar][ac]) continue;
      for (let r = -2; r <= 2; r++) {
        for (let c = -2; c <= 2; c++) {
          const dark = Math.abs(r) === 2 || Math.abs(c) === 2 || (r === 0 && c === 0);
          setFixed(ar + r, ac + c, dark);
        }
      }
    }
  }

  // Dark module & reserve format info areas
  setFixed(4 * spec.ver + 9, 8, true);
  for (let i = 0; i < 9; i++) {
    if (!reserved[8][i]) reserved[8][i] = true;
    if (!reserved[i][8]) reserved[i][8] = true;
  }
  for (let i = 0; i < 8; i++) {
    if (!reserved[8][n - 1 - i]) reserved[8][n - 1 - i] = true;
    if (!reserved[n - 1 - i][8]) reserved[n - 1 - i][8] = true;
  }
  if (spec.ver >= 7) {
    for (let r = 0; r < 6; r++) {
      for (let c = 0; c < 3; c++) {
        reserved[r][n - 11 + c] = true;
        reserved[n - 11 + c][r] = true;
      }
    }
  }

  // Place data bits (mask 0: (r + c) % 2 === 0)
  const bits: boolean[] = [];
  for (const cw of codewords) {
    for (let i = 7; i >= 0; i--) bits.push(((cw >> i) & 1) === 1);
  }

  let bitIdx = 0;
  let up = true;
  for (let col = n - 1; col > 0; col -= 2) {
    if (col === 6) col--;
    for (let i = 0; i < n; i++) {
      const r = up ? n - 1 - i : i;
      for (const c of [col, col - 1]) {
        if (!reserved[r][c]) {
          const bit = bitIdx < bits.length ? bits[bitIdx++] : false;
          mat[r][c] = (r + c) % 2 === 0 ? !bit : bit;
        }
      }
    }
    up = !up;
  }

  // Format info for ECC L (01) + Mask 0 (000) -> 15-bit BCH: 0b111011111000100
  const fmt = 0b111011111000100;
  for (let i = 0; i < 15; i++) {
    const dark = ((fmt >> i) & 1) === 1;
    if (i < 6) mat[i][8] = dark;
    else if (i < 8) mat[i + 1][8] = dark;
    else mat[n - 15 + i][8] = dark;

    if (i < 8) mat[8][n - 1 - i] = dark;
    else if (i < 9) mat[8][15 - i] = dark;
    else mat[8][14 - i] = dark;
  }

  // Version info for >= 7 (ver 7: 0x07C94, ver 8: 0x085BC)
  if (spec.ver === 7 || spec.ver === 8) {
    const verBits = spec.ver === 7 ? 0x07c94 : 0x085bc;
    for (let i = 0; i < 18; i++) {
      const dark = ((verBits >> i) & 1) === 1;
      const r = Math.floor(i / 3);
      const c = n - 11 + (i % 3);
      mat[r][c] = dark;
      mat[c][r] = dark;
    }
  }

  return mat.map((row) => row.map((cell) => cell === true));
}

/**
 * Menghasilkan SVG QR Code standar ISO/IEC 18004 yang dapat dipindai.
 */
export function generateQrCodeSvg(text: string, className = 'teller-qr-svg'): string {
  const mat = buildMatrix(text);
  const n = mat.length;
  const rects: string[] = [];
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (mat[r][c]) {
        rects.push(`<rect x="${c + 2}" y="${r + 2}" width="1" height="1" fill="#0e0f0c"/>`);
      }
    }
  }
  return `<svg viewBox="0 0 ${n + 4} ${n + 4}" xmlns="http://www.w3.org/2000/svg" class="${className}" shape-rendering="crispEdges"><rect width="${n + 4}" height="${n + 4}" fill="#ffffff"/>${rects.join('')}</svg>`;
}
