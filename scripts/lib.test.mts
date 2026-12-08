import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { parseScript } from "./lib.mts";

describe("parseScript", () => {
  test("parses sequential two-digit lines", () => {
    assert.deepEqual(parseScript("01  Halo\n02  Dunia\n"), ["Halo", "Dunia"]);
  });

  test("rejects non-sequential or duplicate numbering", () => {
    assert.throws(() => parseScript("01  A\n03  B\n"), /sequential/);
    assert.throws(() => parseScript("02  A\n"), /sequential/);
  });

  test("rejects empty text", () => {
    assert.throws(() => parseScript("01   \n"), /teks kosong/);
  });

  test("rejects scripts with no valid lines", () => {
    assert.throws(() => parseScript("# comment only\n"), /No script lines/);
  });
});
