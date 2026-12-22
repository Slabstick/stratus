// Turns the saved notice into the HTML for the placeholder <div data-stratus>.
// Runs in the Pages Function, not in the site build. The build must still see the CSS classes
// used here, or they are missing from the CSS (with Tailwind: a scanned folder or @source).
import { html, telLink, withLineBreaks, type Notice } from "stratus";

export function render(notice: Notice) {
  return html`<aside class="notice" aria-label="Notice">
  <p>${withLineBreaks(notice.text)}</p>
  ${notice.entries.length > 0 &&
  html`<ul>
    ${notice.entries.map(
      (entry) => html`<li>
      <p><strong>${withLineBreaks(entry.title)}</strong></p>
      ${entry.lines.map((line) => html`<p>${line}</p>`)}
      ${entry.phone && html`<p>Phone <a href="${telLink(entry.phone)}">${entry.phone}</a></p>`}
    </li>`,
    )}
  </ul>`}
</aside>`;
}
