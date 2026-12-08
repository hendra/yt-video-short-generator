import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { chunksOf, validateConfig, validateTimelineStructure } from "./timeline-core.mts";

const words = (s: string) => s.split(/\s+/).map((w, i) => ({ w, s: i * 0.4, e: i * 0.4 + 0.35 }));
const joinChunks = (cs: ReturnType<typeof chunksOf>) => cs.map((c) => c.map((w) => w.w).join(" "));

describe("chunksOf", () => {
  test("keeps a long spelled-out number intact in its own chunk, other chunks at most 3 words", () => {
    const res = joinChunks(chunksOf(words("Russell Hobbs K1 tahun seribu sembilan ratus lima puluh lima.")));
    assert.ok(res.includes("seribu sembilan ratus lima puluh lima."), res.join(" | "));
    assert.ok(res.filter((c) => !c.startsWith("seribu")).every((c) => c.split(" ").length <= 3), res.join(" | "));
    assert.equal(res.join(" "), "Russell Hobbs K1 tahun seribu sembilan ratus lima puluh lima.");
  });

  test("keeps short number phrases together without creating a 1-word orphan chunk", () => {
    const res = joinChunks(chunksOf(words("Hanya dua puluh delapan meter.")));
    assert.deepEqual(res, ["Hanya dua puluh delapan meter."]);
  });

  test("splits long non-number phrases into balanced chunks of at most 3 tokens", () => {
    const res = joinChunks(chunksOf(words("Air panas mengalir ke atas melewati pipa kecil itu.")));
    assert.deepEqual(res, ["Air panas mengalir", "ke atas melewati", "pipa kecil itu."]);
  });

  test("a long paragraph without numbers never shows more than 3 words at once", () => {
    const para = Array.from({ length: 40 }, (_, i) => (i % 11 === 10 ? "kata," : "kata")).join(" ") + ".";
    for (const c of chunksOf(words(para))) assert.ok(c.length <= 3, c.map((w) => w.w).join(" "));
  });
});

describe("validateTimelineStructure", () => {
  const validTl = () => ({
    dur: 2,
    lines: [
      { n: 1, s: 0, e: 0.8, text: "Halo dunia" },
      { n: 2, s: 1.0, e: 1.8, text: "Ini tes" },
    ],
    chunks: [{ s: 0, e: 0.8, words: [{ w: "Halo", s: 0, e: 0.4 }, { w: "dunia", s: 0.4, e: 0.8 }] }],
    shots: [
      { id: "intro", s: 0, e: 1.0 },
      { id: "outro", s: 1.0, e: 2.0 },
    ],
  });

  test("accepts a valid timeline", () => {
    assert.deepEqual(validateTimelineStructure(validTl()), []);
  });

  test("rejects empty/missing structure and invalid duration", () => {
    assert.ok(validateTimelineStructure({ ...validTl(), shots: [] }).some((p) => p.includes("shots kosong")));
    assert.ok(validateTimelineStructure({ ...validTl(), lines: [] }).some((p) => p.includes("lines kosong")));
    assert.ok(validateTimelineStructure({ ...validTl(), chunks: [] }).some((p) => p.includes("chunks kosong")));
    assert.ok(validateTimelineStructure({ ...validTl(), dur: 0 }).some((p) => p.includes("dur")));
    assert.ok(validateTimelineStructure(null).length > 0);
  });

  test("rejects overlapping, gapped, non-monotonic, or bad shot spans", () => {
    const tl = validTl();
    assert.ok(validateTimelineStructure({ ...tl, shots: [{ id: "a", s: 0, e: 1.2 }, { id: "b", s: 1.0, e: 2.0 }] }).some((p) => p.includes("overlap")));
    assert.ok(validateTimelineStructure({ ...tl, shots: [{ id: "a", s: 0, e: 0.8 }, { id: "b", s: 1.0, e: 2.0 }] }).some((p) => p.includes("celah")));
    assert.ok(validateTimelineStructure({ ...tl, shots: [{ id: "a", s: 0.1, e: 1.0 }, { id: "b", s: 1.0, e: 2.0 }] }).some((p) => p.includes("mulai di 0")));
    assert.ok(validateTimelineStructure({ ...tl, shots: [{ id: "a", s: 0, e: 1.0 }, { id: "b", s: 1.0, e: 1.5 }] }).some((p) => p.includes("berakhir di durasi")));
    assert.ok(validateTimelineStructure({ ...tl, shots: [{ id: "a", s: 0, e: 1.0 }, { id: "b", s: 0.9, e: 2.0 }] }).some((p) => p.includes("overlap")));
  });

  test("rejects invalid line indexes/ranges", () => {
    const tl = validTl();
    tl.lines = [{ n: 2, s: 0, e: 0.8, text: "x" }, { n: 3, s: 1.0, e: 1.8, text: "y" }] as any;
    const problems = validateTimelineStructure(tl);
    assert.ok(problems.some((p) => p.includes("nomor")), problems.join("; "));
  });
});

describe("validateConfig", () => {
  test("accepts a valid config", () => {
    assert.deepEqual(validateConfig({ shots: [["intro", 1], ["outro", 3]], tail: 0.2 }, 4), []);
  });
  test("rejects missing/bad shots config", () => {
    assert.ok(validateConfig({}, 4).length > 0);
    assert.ok(validateConfig({ shots: [] }, 4).some((p) => p.includes("shots")));
  });
  test("rejects invalid shot IDs, bounds, order, and duplicate IDs", () => {
    assert.ok(validateConfig({ shots: [["", 1]] }, 2).some((p) => p.includes("id")));
    assert.ok(validateConfig({ shots: [["a", 1], ["a", 2]] }, 2).some((p) => p.includes("duplikat")));
    assert.ok(validateConfig({ shots: [["a", 2]] }, 2).some((p) => p.includes("baris 1")));
    assert.ok(validateConfig({ shots: [["a", 1], ["b", 1]] }, 2).some((p) => p.includes("harus >")));
    assert.ok(validateConfig({ shots: [["a", 1], ["b", 9]] }, 2).some((p) => p.includes("di luar")));
    assert.ok(validateConfig({ shots: [["a", 1.2]] }, 2).some((p) => p.includes("di luar")));
  });
});
