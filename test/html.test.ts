import { test } from "node:test";
import assert from "node:assert/strict";
import { html, mitZeilenumbruch, roh, telefonLink, zeilen } from "../src/html.ts";

test("html maskiert Werte, lässt fertiges HTML und Arrays durch", () => {
  const name = `<script>alert("x")</script> & Co.`;
  const liste = ["a", "<b>"].map((x) => html`<li>${x}</li>`);
  const ergebnis = html`<p title="${name}">${name}</p><ul>${liste}</ul>${roh("<hr>")}${null}${false}`;
  assert.equal(
    String(ergebnis),
    `<p title="&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; Co.">&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; Co.</p><ul><li>a</li><li>&lt;b&gt;</li></ul><hr>`,
  );
});

test("zeilen und mitZeilenumbruch", () => {
  assert.deepEqual(zeilen(" eins \r\n\r\nzwei\n"), ["eins", "zwei"]);
  assert.equal(String(mitZeilenumbruch("A & B\nC", (z) => z.toUpperCase())), "A &amp; B<br>C");
});

test("telefonLink", () => {
  assert.equal(telefonLink("01234 56789"), "tel:0123456789");
  assert.equal(telefonLink("+49 (0)1234 / 567-89"), "tel:+49123456789");
});
