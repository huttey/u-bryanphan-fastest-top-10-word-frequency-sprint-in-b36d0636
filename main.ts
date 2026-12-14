// Fastest Top-10 Word Frequency Sprint in Node.
//
// One byte scan over the input Buffer; no per-token string allocation for
// the common case.
//
// Words of up to 10 letters are packed exactly into a number: five bits
// per letter (a=1 .. z=26, base 32), then right-padded with zero digits
// to ten digits. The padded key is below 32^10 = 2^50, so it is an exact
// integer in a double, distinct words get distinct keys, and numeric
// order of keys is exactly lexicographic byte order (a zero pad digit
// sorts before any letter, so a word that begins another comes first).
// Short words are counted in a custom open-addressing hash table over
// typed arrays (Float64 keys, Int32 counts/hashes), probing on exact
// key equality.
//
// Longer words go to a second open-addressing table keyed by
// (start, length) into the input buffer. Its hash samples the first ten
// letters (already packed), the last eight, four from the middle and the
// length, but a hash hit is never trusted: the candidate bytes are
// compared exactly with Buffer.compare before a count is incremented,
// so hash collisions (including the classic 32-bit hash pairs) cannot
// merge different words. 'constructor' is just another packed key.
//
// Selection avoids sorting every distinct word: find the 10th-highest
// count T, take every word above T, and keep only the ten
// lexicographically smallest words at exactly T (numeric key order for
// short words, byte order for long ones), then merge.
const fs = require('fs');

// POW[k] = 32^k, for right-padding packed keys and for decoding them.
const POW = [1, 32, 1024, 32768, 1048576, 33554432, 1073741824,
  34359738368, 1099511627776, 35184372088832, 1125899906842624];

function decode(key) {
  let s = '';
  for (let p = 9; p >= 0; p--) {
    const d = Math.floor(key / POW[p]) % 32;
    if (d) s += String.fromCharCode(96 + d);
  }
  return s;
}

function solve(buf) {
  const n = buf.length;

  // Short-word table (words of <= 10 letters). Starts at 65536 slots and
  // grows 4x past half load: large enough that prose-like inputs never
  // rehash, and one 4x jump lands a many-distinct input at low load.
  let cap = 65536, mask = cap - 1, distinct = 0;
  let keys = new Float64Array(cap);
  let counts = new Int32Array(cap);
  let hashes = new Int32Array(cap);
  let slots = new Int32Array(1024); // slot ids of distinct short words

  // Long-word table, allocated only if a word over 10 letters appears.
  let lcap = 0, lmask = 0, ldistinct = 0;
  let lstarts = null, llens = null, lcounts = null, lhashes = null;
  let lslots = null;

  // Input bytes are a-z (97-122) or whitespace (9, 10, 13, 32), so
  // "byte >= 97" is exactly "letter". buf[i] past the end is undefined,
  // which fails both comparisons and ends the inner loops.
  let i = 0;
  while (i < n) {
    while (buf[i] < 97) i++; // skip whitespace
    if (i >= n) break;
    const start = i;
    let p = 0, len = 0;
    while (buf[i] >= 97 && len < 10) {
      p = p * 32 + buf[i] - 96;
      i++;
      len++;
    }

    if (buf[i] >= 97) {
      // Long word: finish the scan, then count it in the long table.
      while (buf[i] >= 97) i++;
      const L = i - start;
      // Sampled hash: first ten letters (p), last eight, middle four,
      // and the length, packed base-32 unrolled (benchmarked faster than
      // the equivalent loops). Exact byte comparison below decides
      // equality, so the sample only needs to spread distinct words.
      const q = (((((((buf[i - 8] - 96) * 32 + buf[i - 7] - 96) * 32 +
        buf[i - 6] - 96) * 32 + buf[i - 5] - 96) * 32 + buf[i - 4] - 96) * 32 +
        buf[i - 3] - 96) * 32 + buf[i - 2] - 96) * 32 + buf[i - 1] - 96;
      const m = start + (L >> 1);
      const r = ((buf[m - 2] - 96) * 32 + buf[m - 1] - 96) * 1024 +
        (buf[m] - 96) * 32 + buf[m + 1] - 96;
      const h = Math.imul(p, 2654435761) ^ Math.imul(q, 2246822519) ^
        Math.imul(r ^ L, 3266489917);

      if (!lcap) {
        lcap = 1024;
        lmask = lcap - 1;
        lstarts = new Int32Array(lcap);
        llens = new Int32Array(lcap);
        lcounts = new Int32Array(lcap);
        lhashes = new Int32Array(lcap);
        lslots = new Int32Array(256);
      }
      let idx = (h ^ (h >>> 16)) & lmask;
      for (;;) {
        const c = lcounts[idx];
        if (c === 0) {
          lstarts[idx] = start;
          llens[idx] = L;
          lcounts[idx] = 1;
          lhashes[idx] = h;
          if (ldistinct === lslots.length) {
            const s2 = new Int32Array(lslots.length * 2);
            s2.set(lslots);
            lslots = s2;
          }
          lslots[ldistinct++] = idx;
          if (ldistinct * 2 > lcap) {
            const os = lstarts, ol = llens, oc = lcounts, oh = lhashes;
            lcap *= 4;
            lmask = lcap - 1;
            lstarts = new Int32Array(lcap);
            llens = new Int32Array(lcap);
            lcounts = new Int32Array(lcap);
            lhashes = new Int32Array(lcap);
            for (let d = 0; d < ldistinct; d++) {
              const o = lslots[d], hh = oh[o];
              let j = (hh ^ (hh >>> 16)) & lmask;
              while (lcounts[j]) j = (j + 1) & lmask;
              lstarts[j] = os[o];
              llens[j] = ol[o];
              lcounts[j] = oc[o];
              lhashes[j] = hh;
              lslots[d] = j;
            }
          }
          break;
        }
        if (lhashes[idx] === h && llens[idx] === L &&
            buf.compare(buf, start, i, lstarts[idx], lstarts[idx] + L) === 0) {
          lcounts[idx] = c + 1;
          break;
        }
        idx = (idx + 1) & lmask;
      }
      continue;
    }

    // Short word: padded packed key, exact in a double.
    const key = p * POW[10 - len];
    const h = Math.imul(p, 2654435761) ^ (len << 8);
    let idx = (h ^ (h >>> 16)) & mask;
    for (;;) {
      if (keys[idx] === key) {
        counts[idx]++;
        break;
      }
      if (counts[idx] === 0) {
        keys[idx] = key;
        counts[idx] = 1;
        hashes[idx] = h;
        if (distinct === slots.length) {
          const s2 = new Int32Array(slots.length * 2);
          s2.set(slots);
          slots = s2;
        }
        slots[distinct++] = idx;
        if (distinct * 2 > cap) {
          const ok = keys, oc = counts, oh = hashes;
          cap *= 4;
          mask = cap - 1;
          keys = new Float64Array(cap);
          counts = new Int32Array(cap);
          hashes = new Int32Array(cap);
          for (let d = 0; d < distinct; d++) {
            const o = slots[d], hh = oh[o];
            let j = (hh ^ (hh >>> 16)) & mask;
            while (counts[j]) j = (j + 1) & mask;
            keys[j] = ok[o];
            counts[j] = oc[o];
            hashes[j] = hh;
            slots[d] = j;
          }
        }
        break;
      }
      idx = (idx + 1) & mask;
    }
  }

  // Threshold: T = 10th-highest count (0 when fewer than 10 distinct).
  const top = [];
  let t9 = 0;
  for (let d = 0; d < distinct; d++) {
    const c = counts[slots[d]];
    if (c > t9) {
      let j = top.length;
      while (j > 0 && top[j - 1] < c) j--;
      top.splice(j, 0, c);
      if (top.length > 10) top.length = 10;
      if (top.length === 10) t9 = top[9];
    }
  }
  for (let d = 0; d < ldistinct; d++) {
    const c = lcounts[lslots[d]];
    if (c > t9) {
      let j = top.length;
      while (j > 0 && top[j - 1] < c) j--;
      top.splice(j, 0, c);
      if (top.length > 10) top.length = 10;
      if (top.length === 10) t9 = top[9];
    }
  }
  const T = top.length < 10 ? 0 : top[9];

  // Words above T all appear; at exactly T keep the ten smallest.
  const greater = [];
  const selS = []; // smallest short keys at T, ascending
  const selL = []; // smallest long slot ids at T, byte order
  const cmpLong = (a, b) => {
    const la = llens[a], lb = llens[b];
    const m = la < lb ? la : lb;
    const sa = lstarts[a], sb = lstarts[b];
    for (let k = 0; k < m; k++) {
      const dd = buf[sa + k] - buf[sb + k];
      if (dd) return dd;
    }
    return la - lb;
  };
  for (let d = 0; d < distinct; d++) {
    const idx = slots[d], c = counts[idx];
    if (c > T) {
      greater.push([decode(keys[idx]), c]);
    } else if (c === T && T > 0) {
      const k = keys[idx];
      if (selS.length < 10) {
        selS.push(k);
        selS.sort((a, b) => a - b);
      } else if (k < selS[9]) {
        selS[9] = k;
        selS.sort((a, b) => a - b);
      }
    }
  }
  for (let d = 0; d < ldistinct; d++) {
    const idx = lslots[d], c = lcounts[idx];
    if (c > T) {
      greater.push([buf.toString('latin1', lstarts[idx], lstarts[idx] + llens[idx]), c]);
    } else if (c === T && T > 0) {
      if (selL.length < 10) {
        selL.push(idx);
        selL.sort(cmpLong);
      } else if (cmpLong(idx, selL[9]) < 0) {
        selL[9] = idx;
        selL.sort(cmpLong);
      }
    }
  }
  greater.sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
  const need = 10 - greater.length;
  const eq = selS.map((k) => [decode(k), T]).concat(
    selL.map((idx) => [buf.toString('latin1', lstarts[idx], lstarts[idx] + llens[idx]), T]));
  eq.sort((a, b) => (a[0] < b[0] ? -1 : 1));

  let out = '';
  for (const [w, c] of greater.concat(eq.slice(0, need))) {
    out += w + ' ' + c + '\n';
  }
  return out;
}

const inDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
const name = fs.readdirSync(inDir)[0];
const id = name.endsWith('.in') ? name.slice(0, -3) : name;
fs.writeFileSync(outDir + '/' + id + '.out',
  solve(fs.readFileSync(inDir + '/' + name)));
