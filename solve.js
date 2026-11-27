// SPDX-License-Identifier: MIT
// diff-speed entry, written from the bounty prose specification only.
//
// Idea: split both texts into lines (cut after every \n), hash each distinct
// line to a small integer, trim the common line prefix and suffix, run the
// greedy Myers search described in the rules on the middle (furthest-x per
// diagonal, deletion wins a tie, never past either end, snakes followed to
// the end), backtrack through the stored V rows, then render hunks with up
// to 3 kept lines of context, merging runs at most 6 kept lines apart.
// No state is kept between cases: run() builds everything fresh per call.

function splitLines(text) {
  const lines = [];
  let start = 0;
  for (;;) {
    const idx = text.indexOf("\n", start);
    if (idx === -1) {
      if (start < text.length) lines.push(text.slice(start));
      break;
    }
    lines.push(text.slice(start, idx + 1));
    start = idx + 1;
    if (start === text.length) break;
  }
  return lines;
}

function toIds(lines, idMap, next) {
  const ids = new Int32Array(lines.length);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    let id = idMap.get(line);
    if (id === undefined) {
      id = next.value;
      next.value++;
      idMap.set(line, id);
    }
    ids[i] = id;
  }
  return ids;
}

export function run(input) {
  const oldText = input.old;
  const newText = input.new;

  const oldLines = splitLines(oldText);
  const newLines = splitLines(newText);
  const N = oldLines.length;
  const M = newLines.length;

  // One shared id per distinct line string, so line equality is int equality.
  const idMap = new Map();
  const next = { value: 0 };
  const oldIds = toIds(oldLines, idMap, next);
  const newIds = toIds(newLines, idMap, next);

  // Common prefix, then common suffix of what is left.
  let p = 0;
  const minLen = N < M ? N : M;
  while (p < minLen && oldIds[p] === newIds[p]) p++;
  let s = 0;
  const maxS = minLen - p;
  while (s < maxS && oldIds[N - 1 - s] === newIds[M - 1 - s]) s++;

  const n = N - s - p;
  const m = M - s - p;

  // oldOp/newOp: 0 = kept, 1 = deleted (old), 2 = inserted (new).
  // Prefix and suffix lines are kept, so the arrays start correct (all 0);
  // only the middle range is filled in by the Myers backtrack.
  const oldOp = new Int8Array(N);
  const newOp = new Int8Array(M);

  if (n > 0 || m > 0) {
    const A = oldIds.subarray(p, p + n);
    const B = newIds.subarray(p, p + m);
    const C = n + m;
    const width = 2 * C + 1;
    let prev = new Int32Array(width);
    let cur = new Int32Array(width);

    // Flat trace: row d occupies trace[d*d .. d*d + 2d], entry k at d*d + k + d.
    let cap = 65536;
    let trace = new Int32Array(cap);
    const ensureTrace = (d) => {
      const need = (d + 1) * (d + 1);
      if (need > cap) {
        let nc = cap;
        while (nc < need) nc *= 2;
        const nt = new Int32Array(nc);
        nt.set(trace.subarray(0, cap));
        trace = nt;
        cap = nc;
      }
    };

    let D = 0;
    let found = false;
    for (let d = 0; !found; d++) {
      if (d > C) throw new Error("Myers search exceeded n+m");
      ensureTrace(d);
      const rowBase = d * d;
      // Edge diagonal k = -d: only an insertion can arrive here.
      // (At d = 0 this is the only diagonal; the k = d edge below is the
      // same one and is skipped then.)
      {
        const j = C - d;
        let x = prev[j + 1];
        if (x > n) x = n;
        let y = x + d;
        if (y > m) {
          y = m;
          x = y - d;
          if (x > n) {
            x = n;
            y = x + d;
          }
        }
        while (x < n && y < m && A[x] === B[y]) {
          x++;
          y++;
        }
        cur[j] = x;
        trace[rowBase] = x;
        if (x === n && y === m) {
          D = d;
          found = true;
        }
      }
      // Interior diagonals: deletion wins a tie with insertion. The
      // insertion candidate of one diagonal is the deletion candidate of
      // the next, so it is carried in `left` instead of reloaded.
      if (!found) {
        let left = prev[C - d + 1];
        for (
          let k = -d + 2, j = C - d + 2, ti = rowBase + 2;
          k <= d - 2;
          k += 2, j += 2, ti += 2
        ) {
          const xDel = left + 1;
          const xIns = prev[j + 1];
          left = xIns;
          let x = xDel >= xIns ? xDel : xIns;
          if (x > n) x = n;
          let y = x - k;
          if (y > m) {
            y = m;
            x = y + k;
            if (x > n) {
              x = n;
              y = x - k;
            }
          }
          while (x < n && y < m && A[x] === B[y]) {
            x++;
            y++;
          }
          cur[j] = x;
          trace[ti] = x;
          if (x === n && y === m) {
            D = d;
            found = true;
            break;
          }
        }
      }
      // Edge diagonal k = d: only a deletion can arrive here.
      if (!found && d > 0) {
        const j = C + d;
        let x = prev[j - 1] + 1;
        if (x > n) x = n;
        let y = x - d;
        if (y > m) {
          y = m;
          x = y + d;
          if (x > n) {
            x = n;
            y = x - d;
          }
        }
        while (x < n && y < m && A[x] === B[y]) {
          x++;
          y++;
        }
        cur[j] = x;
        trace[rowBase + 2 * d] = x;
        if (x === n && y === m) {
          D = d;
          found = true;
        }
      }
      const tmp = prev;
      prev = cur;
      cur = tmp;
    }

    // Backtrack: segments in reverse chronological order, each a snake of
    // keeps followed by one edit. The tail segment is keeps only.
    const segs = [];
    let x = n;
    let y = m;
    for (let d = D; d >= 1; d--) {
      const k = x - y;
      const base = (d - 1) * (d - 1);
      const off = d - 1;
      let prevK;
      let x0;
      if (k === -d) {
        prevK = k + 1;
        x0 = trace[base + prevK + off];
      } else if (k === d) {
        prevK = k - 1;
        x0 = trace[base + prevK + off] + 1;
      } else {
        const xDel = trace[base + (k - 1) + off] + 1;
        const xIns = trace[base + (k + 1) + off];
        if (xDel >= xIns) {
          prevK = k - 1;
          x0 = xDel;
        } else {
          prevK = k + 1;
          x0 = xIns;
        }
      }
      if (x0 > n) x0 = n;
      let y0 = x0 - k;
      if (y0 > m) {
        y0 = m;
        x0 = y0 + k;
        if (x0 > n) {
          x0 = n;
          y0 = x0 - k;
        }
      }
      segs.push({ keep: x - x0, edit: prevK === k - 1 ? 1 : 2 });
      x = trace[base + prevK + off];
      y = x - prevK;
    }
    segs.push({ keep: x, edit: 0 });

    // Segments are pushed in backtrack order (from the end backwards), so
    // each segment is a snake followed by one edit when read backwards;
    // emitted forwards, each segment is its edit first, then its snake of
    // keeps. The tail segment (pushed last, emitted first) is keeps only:
    // the initial snake from (0, 0) before any edit.
    let mo = 0;
    let mn = 0;
    for (let i = segs.length - 1; i >= 0; i--) {
      const sg = segs[i];
      if (sg.edit === 1) {
        oldOp[p + mo] = 1;
        mo++;
      } else if (sg.edit === 2) {
        newOp[p + mn] = 2;
        mn++;
      }
      mo += sg.keep;
      mn += sg.keep;
    }
  }

  // Change runs, separated by kept-line gaps.
  const runs = [];
  let o = 0;
  let nn = 0;
  let kept = 0;
  let tailKept = 0;
  while (o < N || nn < M) {
    if ((o < N && oldOp[o] === 1) || (nn < M && newOp[nn] === 2)) {
      const so = o;
      const sn = nn;
      let dels = 0;
      let inss = 0;
      while ((o < N && oldOp[o] === 1) || (nn < M && newOp[nn] === 2)) {
        while (o < N && oldOp[o] === 1) {
          dels++;
          o++;
        }
        while (nn < M && newOp[nn] === 2) {
          inss++;
          nn++;
        }
      }
      runs.push({ so, sn, eo: o, en: nn, dels, inss, keptBefore: kept });
      kept = 0;
    } else {
      kept++;
      o++;
      nn++;
    }
  }
  tailKept = kept;

  // Group runs into hunks: runs at most 6 kept lines apart share a hunk.
  const groups = [];
  for (const r of runs) {
    const lastGroup = groups[groups.length - 1];
    if (!lastGroup || r.keptBefore > 6) {
      groups.push({ runs: [r] });
    } else {
      lastGroup.runs.push(r);
    }
  }

  let deleted = 0;
  let inserted = 0;
  for (const r of runs) {
    deleted += r.dels;
    inserted += r.inss;
  }

  const oldNoNl = N > 0 && oldText.charCodeAt(oldText.length - 1) !== 10;
  const newNoNl = M > 0 && newText.charCodeAt(newText.length - 1) !== 10;

  const out = [];
  out.push(
    "makefun-diff/1 old=" + N + " new=" + M + " hunks=" + groups.length +
      " deleted=" + deleted + " inserted=" + inserted + "\n",
  );

  for (let gi = 0; gi < groups.length; gi++) {
    const g = groups[gi];
    const first = g.runs[0];
    const lastRun = g.runs[g.runs.length - 1];
    const keptAfter =
      gi + 1 < groups.length ? groups[gi + 1].runs[0].keptBefore : tailKept;
    const ctxBefore = first.keptBefore < 3 ? first.keptBefore : 3;
    const ctxAfter = keptAfter < 3 ? keptAfter : 3;
    const hOldStart = first.so - ctxBefore;
    const hNewStart = first.sn - ctxBefore;
    const hOldEnd = lastRun.eo + ctxAfter;
    const hNewEnd = lastRun.en + ctxAfter;
    out.push(
      "@ " + (hOldStart + 1) + " " + (hOldEnd - hOldStart) + " " +
        (hNewStart + 1) + " " + (hNewEnd - hNewStart) + "\n",
    );
    let wo = hOldStart;
    let wn = hNewStart;
    while (wo < hOldEnd || wn < hNewEnd) {
      if (wo < hOldEnd && oldOp[wo] === 1) {
        const line = oldLines[wo];
        const content =
          line.charCodeAt(line.length - 1) === 10 ? line.slice(0, -1) : line;
        out.push(
          "-" + content + "\n" + (wo === N - 1 && oldNoNl ? "%\n" : ""),
        );
        wo++;
      } else if (wn < hNewEnd && newOp[wn] === 2) {
        const line = newLines[wn];
        const content =
          line.charCodeAt(line.length - 1) === 10 ? line.slice(0, -1) : line;
        out.push(
          "+" + content + "\n" + (wn === M - 1 && newNoNl ? "%\n" : ""),
        );
        wn++;
      } else if (wo < hOldEnd && wn < hNewEnd) {
        const line = oldLines[wo];
        const content =
          line.charCodeAt(line.length - 1) === 10 ? line.slice(0, -1) : line;
        out.push(
          "=" + content + "\n" + (wo === N - 1 && oldNoNl ? "%\n" : ""),
        );
        wo++;
        wn++;
      } else {
        break;
      }
    }
  }

  return out.join("");
}
