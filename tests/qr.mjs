// Run by npm test. Independent reader for the app's QR codes: rebuilds the reserved areas, checks format bits (BCH), RS syndromes, and decodes the bytes.
import fs from 'fs';
const src = fs.readFileSync(process.argv[2], 'utf8'); const a = src.indexOf('const QR = (() => {'), b = src.indexOf('})();', a) + 5;
const QR = new Function(src.slice(a, b) + '; return QR;')();
const EXP = [], LOG = []; for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 0x11D; } for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
const gmul = (x, y) => x && y ? EXP[LOG[x] + LOG[y]] : 0;
const ECC = [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26], BLK = [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16];
// alignment centres from the standard's table (versions 1-20)
const ALIGN = [[], [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50], [6, 30, 54], [6, 32, 58], [6, 34, 62], [6, 26, 46, 66], [6, 26, 48, 70], [6, 26, 50, 74], [6, 30, 54, 78], [6, 30, 56, 82], [6, 30, 58, 86], [6, 34, 62, 90]];
function read(M){
  const n = M.length, v = (n - 17) / 4, R = [...Array(n)].map(() => new Array(n).fill(false)), res = (x, y) => { if (x >= 0 && y >= 0 && x < n && y < n) R[y][x] = true; };
  for (const [cx, cy] of [[0, 0], [n - 8, 0], [0, n - 8]]) for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) res(cx + x, cy + y);  // finders + separators
  for (let i = 0; i < n; i++) { res(6, i); res(i, 6); }
  const al = ALIGN[v]; for (const ax of al) for (const ay of al) { if ((ax === 6 && ay === 6) || (ax === 6 && ay === al.at(-1)) || (ax === al.at(-1) && ay === 6)) continue; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) res(ax + dx, ay + dy); }
  for (let i = 0; i < 9; i++) { res(8, i); res(i, 8); } for (let i = 0; i < 8; i++) { res(n - 1 - i, 8); res(8, n - 1 - i); }
  if (v >= 7) for (let i = 0; i < 6; i++) for (let j = 0; j < 3; j++) { res(n - 11 + j, i); res(i, n - 11 + j); }
  // finder pattern shape check
  for (const [cx, cy] of [[3, 3], [n - 4, 3], [3, n - 4]]) for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) { const d = Math.max(Math.abs(dx), Math.abs(dy)); if (M[cy + dy][cx + dx] !== (d !== 2)) throw 'finder'; }
  for (let i = 8; i < n - 8; i++) if (M[6][i] !== (i % 2 === 0) || M[i][6] !== (i % 2 === 0)) throw 'timing';
  if (!M[n - 8][8]) throw 'dark module';
  // format bits, copy 1, read in the standard order (bit 14 first)
  const p = [[8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8], [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8]];   // (x,y) for bits 0..14
  let f = 0; for (let i = 14; i >= 0; i--) f = (f << 1) | (M[p[i][1]][p[i][0]] ? 1 : 0);
  let f2 = 0; const p2 = []; for (let i = 0; i < 8; i++) p2.push([n - 1 - i, 8]); for (let i = 8; i < 15; i++) p2.push([8, n - 15 + i]);
  for (let i = 14; i >= 0; i--) f2 = (f2 << 1) | (M[p2[i][1]][p2[i][0]] ? 1 : 0);
  if (f !== f2) throw 'format copies differ';
  const raw = f ^ 0x5412; let rem = raw; for (let i = 14; i >= 10; i--) if (rem >> i & 1) rem ^= 0x537 << (i - 10); if (rem) throw 'format BCH';
  const ecl = raw >> 13, mask = (raw >> 10) & 7; if (ecl !== 0) throw 'not level M';
  const MASKS = [(x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, (x, y) => x % 3 === 0, (x, y) => (x + y) % 3 === 0, (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => x * y % 2 + x * y % 3 === 0, (x, y) => (x * y % 2 + x * y % 3) % 2 === 0, (x, y) => ((x + y) % 2 + x * y % 3) % 2 === 0];
  const bits = []; let up = true;
  for (let col = n - 1; col > 0; col -= 2) { if (col === 6) col--; for (let k = 0; k < n; k++) { const y = up ? n - 1 - k : k; for (const x of [col, col - 1]) if (!R[y][x]) bits.push(M[y][x] !== MASKS[mask](x, y)); } up = !up; }
  const cw = []; for (let i = 0; i + 8 <= bits.length; i += 8) cw.push(bits.slice(i, i + 8).reduce((a, b) => a * 2 + (b ? 1 : 0), 0));
  const total = cw.length, nb = BLK[v], ec = ECC[v], short = Math.floor(total / nb), nLong = total % nb, blocks = [...Array(nb)].map(() => []);
  let k = 0; for (let i = 0; i < short - ec + 1; i++) for (let j = 0; j < nb; j++) { if (i === short - ec && j < nb - nLong) continue; blocks[j].push(cw[k++]); }
  for (let i = 0; i < ec; i++) for (let j = 0; j < nb; j++) blocks[j].push(cw[k++]);
  const data = [];
  for (const bl of blocks) { for (let i = 0; i < ec; i++) { let s = 0; for (const c of bl) s = gmul(s, EXP[i]) ^ c; if (s) throw 'RS syndrome'; } data.push(...bl.slice(0, bl.length - ec)); }
  const db = data.flatMap(b => [...Array(8)].map((_, i) => (b >> (7 - i)) & 1)); let q = 0; const take = m => { let r = 0; for (let i = 0; i < m; i++) r = r * 2 + db[q++]; return r; };
  if (take(4) !== 4) throw 'mode'; const len = take(v < 10 ? 8 : 16); const out = []; for (let i = 0; i < len; i++) out.push(take(8));
  return {v, mask, text: new TextDecoder().decode(new Uint8Array(out))};
}
const tests = ['https://example.org/connect', 'A', 'https://gracecommunity.church/give?fund=christmas-eve-offering&utm=slides', 'Grâce — 💒 église',
  'x'.repeat(100), 'https://www.example.com/' + 'abcdefghij'.repeat(20)];
let bad = 0; for (const t of tests) { try { const r = read(QR.encode(t)); const okk = r.text === t; if (!okk) bad++; console.log(okk ? 'ok ' : 'BAD', 'v' + r.v, 'mask' + r.mask, JSON.stringify(t.slice(0, 40))); } catch (e) { bad++; console.log('BAD', e, t.slice(0, 40)); } }
console.log(QR.encode('y'.repeat(900)) === null ? 'ok  too-long text refused' : 'BAD too long'); process.exit(bad ? 1 : 0);
