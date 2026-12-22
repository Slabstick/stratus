// Macht aus dem gespeicherten Hinweis das HTML für den Platzhalter <div data-stratus>.
// Läuft in der Pages Function, nicht im Build der Seite. Die CSS-Klassen hier muss der Build
// trotzdem sehen, sonst fehlen sie im CSS (bei Tailwind: Ordner wird gescannt oder @source).
import { html, mitZeilenumbruch, telefonLink, type Hinweis } from "stratus";

export function render(hinweis: Hinweis) {
  return html`<aside class="hinweis" aria-label="Hinweis">
  <p>${mitZeilenumbruch(hinweis.text)}</p>
  ${hinweis.eintraege.length > 0 &&
  html`<ul>
    ${hinweis.eintraege.map(
      (eintrag) => html`<li>
      <p><strong>${mitZeilenumbruch(eintrag.titel)}</strong></p>
      ${eintrag.zeilen.map((zeile) => html`<p>${zeile}</p>`)}
      ${eintrag.telefon && html`<p>Telefon <a href="${telefonLink(eintrag.telefon)}">${eintrag.telefon}</a></p>`}
    </li>`,
    )}
  </ul>`}
</aside>`;
}
