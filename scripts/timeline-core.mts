import type { Timeline, Word } from "../src/engine/types";

export const normWord = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

// Caption chunks: punctuation phrases, max 3 tokens, spelled-out numbers never split internally.
const NUM = new Set([
  "dua", "tiga", "empat", "lima", "enam", "tujuh", "delapan", "sembilan",
  "sepuluh", "sebelas", "puluh", "belas", "ratus", "ribu", "juta", "seratus", "seribu",
]);
const MAXW = 3;
const MAX_NUM_WORDS = 6;
const MAX_LINE_CHARS = 46;
const endsPhrase = (w: string) => /[,.:?!…]$/.test(w);

const tokenChars = (tok: Word[]) => tok.reduce((sum, w, i) => sum + w.w.length + (i > 0 ? 1 : 0), 0);

export const chunksOf = (ws: Word[]): Word[][] => {
  const toks: Word[][] = [];
  for (const w of ws) {
    const last = toks[toks.length - 1];
    const isNum = NUM.has(normWord(w.w));
    if (last && isNum && NUM.has(normWord(last[last.length - 1].w)) && !endsPhrase(last[last.length - 1].w)) last.push(w);
    else toks.push([w]);
  }
  const phrases: Word[][][] = [];
  let cur: Word[][] = [];
  toks.forEach((t, i) => {
    cur.push(t);
    if (endsPhrase(t[t.length - 1].w) && i < toks.length - 1) {
      phrases.push(cur);
      cur = [];
    }
  });
  if (cur.length) phrases.push(cur);
  const merged: Word[][][] = [];
  for (const p of phrases) {
    const prev = merged[merged.length - 1];
    if (prev && (p.length === 1 || prev.length === 1) && prev.length + p.length <= MAXW) merged[merged.length - 1] = [...prev, ...p];
    else merged.push(p);
  }
  const out: Word[][] = [];
  for (const p of merged) {
    const hasMultiNum = p.some((t) => t.length > 1);
    const totalWords = p.reduce((s, t) => s + t.length, 0);
    const totalChars = p.reduce((s, t, i) => s + tokenChars(t) + (i > 0 ? 1 : 0), 0);
    if (hasMultiNum && (totalWords > MAXW || totalChars > MAX_LINE_CHARS)) {
      let chunk: Word[][] = [];
      let cw = 0;
      let cc = 0;
      for (const tok of p) {
        const tc = tokenChars(tok);
        const nextChars = cc + (chunk.length > 0 ? 1 : 0) + tc;
        if (chunk.length > 0 && (chunk.length + 1 > MAXW || cw + tok.length > MAX_NUM_WORDS || nextChars > MAX_LINE_CHARS)) {
          out.push(chunk.flat());
          chunk = [];
          cw = 0;
          cc = 0;
        }
        cc += (chunk.length > 0 ? 1 : 0) + tc;
        cw += tok.length;
        chunk.push(tok);
      }
      if (chunk.length > 0) out.push(chunk.flat());
      continue;
    }
    const parts = Math.ceil(p.length / MAXW);
    const size = Math.ceil(p.length / parts);
    for (let i = 0; i < p.length; i += size) out.push(p.slice(i, i + size).flat());
  }
  return out;
};

/** Structural validation for timeline.json. Returns problems ([] = valid). */
export const validateConfig = (cfg: unknown, lineCount: number): string[] => {
  if (!cfg || typeof cfg !== "object") return ["config.json bukan object"];
  const c = cfg as { shots?: unknown };
  if (!Array.isArray(c.shots) || c.shots.length === 0) return ["config.json: shots harus array non-kosong"];
  const problems: string[] = [];
  const seen = new Set<string>();
  c.shots.forEach((entry, i) => {
    if (!Array.isArray(entry) || entry.length !== 2) {
      problems.push(`config.json: shots[${i}] harus [shotId, firstLine]`);
      return;
    }
    const [sid, first] = entry as [unknown, unknown];
    if (typeof sid !== "string" || !sid.trim()) problems.push(`config.json: shots[${i}] id tidak valid`);
    else if (seen.has(sid)) problems.push(`config.json: shot id duplikat "${sid}"`);
    else seen.add(sid);

    if (typeof first !== "number" || !Number.isInteger(first) || first < 1 || first > lineCount) {
      problems.push(`config.json: shots[${i}] (${String(sid)}) first-line ${String(first)} di luar 1..${lineCount}`);
      return;
    }
    if (i === 0 && first !== 1) problems.push("config.json: shot pertama harus mulai dari baris 1");
    if (i > 0) {
      const prev = (c.shots as unknown[][])[i - 1]?.[1];
      if (typeof prev === "number" && first <= prev) {
        problems.push(`config.json: first-line shot "${String(sid)}" (${first}) harus > shot sebelumnya (${prev})`);
      }
    }
  });
  return problems;
};

export const validateTimelineStructure = (tl: unknown): string[] => {
  if (!tl || typeof tl !== "object") return ["timeline bukan object"];
  const t = tl as Partial<Timeline> & Record<string, unknown>;
  const problems: string[] = [];
  if (typeof t.dur !== "number" || !Number.isFinite(t.dur) || t.dur <= 0) problems.push(`dur tidak valid: ${String(t.dur)}`);
  if (!Array.isArray(t.lines) || t.lines.length === 0) problems.push("lines kosong");
  if (!Array.isArray(t.chunks) || t.chunks.length === 0) problems.push("chunks kosong");
  if (!Array.isArray(t.shots) || t.shots.length === 0) problems.push("shots kosong");

  if (Array.isArray(t.lines)) {
    const lines = t.lines;
    const nums = new Set<number>();
    lines.forEach((line, i) => {
      const l = line as any;
      if (!Number.isInteger(l?.n) || l.n !== i + 1) problems.push(`line[${i}] nomor tidak valid/sequential: ${String(l?.n)}`);
      if (nums.has(l?.n)) problems.push(`line[${i}] nomor duplikat: ${String(l?.n)}`);
      nums.add(l?.n);
      if (typeof l?.text !== "string" || !l.text.trim()) problems.push(`line ${i + 1} text kosong`);
      if (typeof l?.s !== "number" || typeof l?.e !== "number" || !Number.isFinite(l.s) || !Number.isFinite(l.e) || l.s < 0 || l.e < l.s) {
        problems.push(`line ${i + 1} rentang waktu tidak valid (${String(l?.s)}-${String(l?.e)})`);
      }
    });
    for (let i = 1; i < lines.length; i++) {
      const prev = lines[i - 1] as any;
      const cur = lines[i] as any;
      if (typeof prev?.s === "number" && typeof cur?.s === "number" && cur.s < prev.s - 1e-3) {
        problems.push(`line ${cur?.n ?? i + 1} mundur sebelum line ${prev?.n ?? i} (${cur.s} < ${prev.s})`);
      }
    }
  }

  if (Array.isArray(t.shots)) {
    const shots = t.shots;
    shots.forEach((shot, i) => {
      const s = shot as any;
      if (typeof s?.id !== "string" || !s.id.trim()) problems.push(`shot[${i}] id kosong`);
      if (typeof s?.s !== "number" || typeof s?.e !== "number" || !Number.isFinite(s.s) || !Number.isFinite(s.e) || s.s < 0 || s.e <= s.s) {
        problems.push(`shot ${s?.id ?? i} rentang waktu tidak valid (${String(s?.s)}-${String(s?.e)})`);
      }
      if (i === 0 && typeof s?.s === "number" && Math.abs(s.s) > 1e-3) problems.push(`shot pertama harus mulai di 0 (dapat ${s.s})`);
      if (i > 0) {
        const prev = shots[i - 1] as any;
        if (typeof prev?.e === "number" && typeof s?.s === "number") {
          if (s.s < prev.e - 1e-3) problems.push(`shot ${s?.id ?? i} overlap dengan ${prev?.id ?? i - 1} (${s.s} < ${prev.e})`);
          if (s.s > prev.e + 1e-3) problems.push(`shot ${s?.id ?? i} ada celah setelah ${prev?.id ?? i - 1} (${prev.e} -> ${s.s})`);
        }
        if (typeof prev?.s === "number" && typeof s?.s === "number" && s.s < prev.s - 1e-3) {
          problems.push(`shot ${s?.id ?? i} tidak monoton (${s.s} < ${prev.s})`);
        }
      }
      if (typeof t.dur === "number" && Number.isFinite(t.dur) && typeof s?.e === "number" && s.e > t.dur + 1e-3) {
        problems.push(`shot ${s?.id ?? i} melewati durasi timeline (${s.e} > ${t.dur})`);
      }
    });
    const last = shots[shots.length - 1] as any;
    if (last && typeof t.dur === "number" && Number.isFinite(t.dur) && typeof last?.e === "number" && Math.abs(last.e - t.dur) > 1e-3) {
      problems.push(`shot terakhir harus berakhir di durasi timeline (${last.e} != ${t.dur})`);
    }
  }

  if (Array.isArray(t.chunks)) {
    t.chunks.forEach((chunk, i) => {
      const c = chunk as any;
      if (!Array.isArray(c?.words) || c.words.length === 0) problems.push(`chunk[${i}] kosong`);
      if (typeof c?.s !== "number" || typeof c?.e !== "number" || !Number.isFinite(c.s) || !Number.isFinite(c.e) || c.s < 0 || c.e < c.s) {
        problems.push(`chunk[${i}] rentang waktu tidak valid (${String(c?.s)}-${String(c?.e)})`);
      }
    });
  }

  return problems;
};
