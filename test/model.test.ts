import { test } from "node:test";
import assert from "node:assert/strict";
import {
  isDate,
  isVisible,
  noticeFromForm,
  parseNotice,
  today,
  type Notice,
} from "../src/model.ts";

const sample: Notice = {
  enabled: true,
  text: "Example Practice is on holiday.",
  until: "2030-08-15",
  entries: [
    { title: "Sample Clinic", lines: ["1 Example Road", "12345 Exampletown"], phone: "01234 56789" },
  ],
};

test("isDate tells valid from invalid days", () => {
  assert.equal(isDate("2030-02-28"), true);
  assert.equal(isDate("2030-02-30"), false);
  assert.equal(isDate("30.02.2030"), false);
  assert.equal(isDate(""), false);
});

test("today uses the Berlin time zone", () => {
  // 23:30 UTC on 14 Aug is already 15 Aug in Berlin (summer time).
  assert.equal(today(new Date("2030-08-14T23:30:00Z")), "2030-08-15");
  assert.equal(today(new Date("2030-08-14T21:30:00Z")), "2030-08-14");
});

test("isVisible: visible up to the day before, hidden from midnight on the until day", () => {
  assert.equal(isVisible(sample, new Date("2030-08-14T21:59:00Z")), true);
  assert.equal(isVisible(sample, new Date("2030-08-14T22:00:00Z")), false);
});

test("isVisible: disabled or empty means hidden", () => {
  const now = new Date("2030-01-01T12:00:00Z");
  assert.equal(isVisible({ ...sample, enabled: false }, now), false);
  assert.equal(isVisible({ enabled: true, text: " ", entries: [] }, now), false);
  const { until: _until, ...noEnd } = sample;
  assert.equal(isVisible(noEnd, new Date("2099-01-01T00:00:00Z")), true);
});

test("parseNotice accepts valid data", () => {
  assert.deepEqual(parseNotice(JSON.parse(JSON.stringify(sample))), sample);
});

test("parseNotice rejects anything that does not match the model", () => {
  const invalid: unknown[] = [
    null,
    "text",
    { ...sample, enabled: "yes" },
    { ...sample, text: 5 },
    { ...sample, text: "x".repeat(1001) },
    { ...sample, until: "tomorrow" },
    { ...sample, entries: "none" },
    { ...sample, entries: [{ title: "", lines: [] }] },
    { ...sample, entries: [{ title: "A", lines: "B" }] },
    { ...sample, entries: [{ title: "A", lines: [], phone: "call me" }] },
    { ...sample, entries: Array(7).fill({ title: "A", lines: [] }) },
  ];
  for (const value of invalid) assert.equal(parseNotice(value), null, JSON.stringify(value));
});

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.append(name, value);
  return data;
}

test("noticeFromForm reads fields, trims whitespace and drops empty entries", () => {
  const result = noticeFromForm(
    form({
      enabled: "yes",
      text: "  Closed 1 to 14 Aug.\r\n\r\n\r\n\r\nCover:  ",
      until: "2030-08-15",
      "entry-0-title": "Sample Clinic\r\nDr. Example",
      "entry-0-lines": "1 Example Road\r\n\r\n12345 Exampletown\r\n",
      "entry-0-phone": "01234 56789",
      "entry-1-title": "",
      "entry-1-lines": "",
      "entry-1-phone": "",
    }),
  );
  assert.deepEqual(result, {
    ok: true,
    notice: {
      enabled: true,
      text: "Closed 1 to 14 Aug.\n\nCover:",
      until: "2030-08-15",
      entries: [
        {
          title: "Sample Clinic\nDr. Example",
          lines: ["1 Example Road", "12345 Exampletown"],
          phone: "01234 56789",
        },
      ],
    },
  });
});

test("noticeFromForm: the delete box removes the entry, order stays", () => {
  const result = noticeFromForm(
    form({
      enabled: "no",
      text: "",
      "entry-0-title": "First",
      "entry-0-delete": "yes",
      "entry-1-title": "Second",
      "entry-2-title": "Third",
    }),
  );
  assert.equal(result.ok, true);
  assert.deepEqual(result.ok && result.notice.entries.map((e) => e.title), ["Second", "Third"]);
});

test("noticeFromForm reports errors and keeps the draft", () => {
  const result = noticeFromForm(
    form({
      enabled: "yes",
      text: "",
      until: "2030-02-30",
      "entry-0-title": "",
      "entry-0-lines": "Just one line",
      "entry-0-phone": "please call",
    }),
  );
  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.equal(result.errors.length, 3);
  assert.match(result.errors.join(" "), /Datum/);
  assert.match(result.errors.join(" "), /Namen/);
  assert.match(result.errors.join(" "), /Telefonnummer/);
  assert.equal(result.draft.entries[0]?.lines[0], "Just one line");
});

test("noticeFromForm: enabled but empty is an error", () => {
  const result = noticeFromForm(form({ enabled: "yes", text: "  " }));
  assert.equal(result.ok, false);
});

test("noticeFromForm: disabled and empty is fine", () => {
  const result = noticeFromForm(form({ enabled: "no", text: "" }));
  assert.deepEqual(result, { ok: true, notice: { enabled: false, text: "", entries: [] } });
});
