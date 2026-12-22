import { test } from "node:test";
import assert from "node:assert/strict";
import { html, raw, splitLines, telLink, withLineBreaks } from "../src/html.ts";

test("html escapes values and passes finished HTML and arrays through", () => {
  const name = `<script>alert("x")</script> & Co.`;
  const items = ["a", "<b>"].map((x) => html`<li>${x}</li>`);
  const result = html`<p title="${name}">${name}</p><ul>${items}</ul>${raw("<hr>")}${null}${false}`;
  assert.equal(
    String(result),
    `<p title="&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; Co.">&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; Co.</p><ul><li>a</li><li>&lt;b&gt;</li></ul><hr>`,
  );
});

test("splitLines and withLineBreaks", () => {
  assert.deepEqual(splitLines(" one \r\n\r\ntwo\n"), ["one", "two"]);
  assert.equal(String(withLineBreaks("A & B\nC", (l) => l.toUpperCase())), "A &amp; B<br>C");
});

test("telLink", () => {
  assert.equal(telLink("01234 56789"), "tel:0123456789");
  assert.equal(telLink("+49 (0)1234 / 567-89"), "tel:+49123456789");
});
