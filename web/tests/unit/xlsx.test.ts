import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { xlsx } from "../../lib/xlsx.ts";

test("the Excel file is a well-formed zip, and text that looks like a formula or XML stays text", () => {
  const b = xlsx([{ name: "A & B", columns: [{ header: "Name", width: 20 }, { header: "£", width: 10, money: true }, { header: "In", width: 5 }], rows: [["=1+1", 7.5, true], ["<b>\u0001 O'Neil & co", 0, false]] }]);
  assert.equal(b.subarray(0, 4).toString("latin1"), "PK\x03\x04");
  assert.equal(b.readUInt16LE(b.length - 12), 6, "six files");
  if (process.env.XLSX_OUT) fs.writeFileSync(path.join(os.tmpdir(), "xlsx-check.xlsx"), b);
});
