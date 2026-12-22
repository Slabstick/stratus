# stratus

A notice for static sites on Cloudflare Pages that the site owners edit themselves: holidays,
cover arrangements, short announcements. When there is nothing to say, they switch it off.

- The site stays static. A Pages Function puts the notice into a placeholder on each request.
  Changes go live without a rebuild.
- Storage is Cloudflare KV, sign-in is Cloudflare Access with a one-time PIN. No service other
  than Cloudflare is involved.
- A fixed data model instead of configurable fields. Each site controls the look through a
  small render function.

The admin page and its messages are in German.

## Setup in five steps

1. Install the package and create the files:

   ```sh
   npm i github:Slabstick/stratus#v1.0.0
   npx stratus init
   ```

   Run `npx stratus` only after installing: the name `stratus` on npm belongs to an unrelated
   package, which npx would download otherwise.

   The command only creates what is missing and overwrites nothing:
   `functions/index.ts`, `functions/verwaltung/[[path]].ts`, `src/stratus/render.ts` and
   `public/_routes.json`. An existing `_routes.json` gets `/`, `/verwaltung` and
   `/verwaltung/*` added. If there is none yet, the command also includes the routes of
   existing Functions (such as `/api/*`) so they keep working.

2. Put the placeholder where the notice should appear and adapt the render function
   (`src/stratus/render.ts`) to the look of the site:

   ```html
   <div data-stratus></div>
   ```

   The placeholder stays empty in the static HTML. With Tailwind, `empty:hidden` hides it as
   long as it is empty. The render function runs in the Function, not in the build. Its CSS
   classes must still end up in the CSS: the file has to sit in a folder Tailwind scans, or be
   added with `@source`. Otherwise the notice is unstyled.

3. Create a KV namespace `stratus-<site>` (dashboard: Storage & Databases → KV) and add it in
   the Pages project under Settings → Bindings as KV binding `STRATUS`, for production and
   preview.

4. Set up Zero Trust and create an Access application (self-hosted) for
   `<domain>/verwaltung*`, with sign-in by one-time PIN for the addresses allowed to edit.
   Then add two variables in the Pages project and redeploy:

   | Variable              | Value                                              |
   | --------------------- | -------------------------------------------------- |
   | `STRATUS_ACCESS_TEAM` | Team domain, e.g. `example.cloudflareaccess.com`   |
   | `STRATUS_ACCESS_AUD`  | "Application Audience (AUD) Tag" of the Access app |

5. Sign in at `https://<domain>/verwaltung/` and save the first notice.

## What the Functions do

**Home page (`homepage`).** Fetches the built page through `env.ASSETS`, reads the notice from
KV and puts the HTML of the render function into `[data-stratus]` with `HTMLRewriter`. It
checks the "until" date on every request, so no rebuild is needed. If the binding is missing,
KV is empty or unreachable, the stored notice does not match the data model, or the render
function throws, the page comes with an empty placeholder. Browsers may keep the page for
60 seconds (`Cache-Control: public, max-age=60`). Headers from `_headers` are kept.

**Admin (`admin`).** A form with a preview of the real home page. Before anything else the
Function verifies the Access token in the `Cf-Access-Jwt-Assertion` header: signature against
the team's keys, issuer, audience, validity. Without a valid token it answers 403. That also
holds on `*.pages.dev` and branch preview URLs, which Access does not protect. If the two
variables are missing, the admin page is closed. Forms are only accepted from the site's own
origin.

## Data model

```ts
interface Notice {
  enabled: boolean; // off: notice hidden, content stays saved
  text: string; // line breaks allowed
  until?: string; // YYYY-MM-DD: hidden from midnight on that day (Europe/Berlin)
  entries: Entry[]; // at most 6
}

interface Entry {
  title: string; // e.g. name of a practice covering, line breaks allowed
  lines: string[]; // e.g. street and town
  phone?: string;
}
```

It is stored as JSON under the key `notice`, with the time of the last save in the metadata.

## Render function

```ts
import { html, withLineBreaks, type Notice } from "stratus";

export function render(notice: Notice) {
  return html`<aside class="rounded-xl bg-white p-6">
    <p>${withLineBreaks(notice.text)}</p>
    ${notice.entries.map(
      (e) => html`<p><strong>${e.title}</strong><br />${e.lines.join(", ")}</p>`,
    )}
  </aside>`;
}
```

`html` escapes every interpolated value. Arrays are joined; `null`, `undefined` and `false`
render nothing. More helpers: `withLineBreaks(text, transform?)` turns lines into `<br>`,
`splitLines(text)` splits text into lines, `telLink("01234 56789")` gives `tel:0123456789`,
`raw(html)` inserts fixed markup unescaped.

## Options

```ts
homepage({ render, timeZone: "Europe/Berlin", cacheSeconds: 60 });
admin({ render, initial, page: "/", timeZone: "Europe/Berlin", address: "sie" });
```

`initial` fills the form as long as nothing is saved in KV, e.g. a first notice when moving a
site. `page` is the page with the placeholder that the preview shows. `address` sets how the
admin page speaks to its users: formal `"sie"` (default) or informal `"du"`.

## Trying it locally

```sh
npm run build
npx wrangler pages dev dist --kv STRATUS --binding STRATUS_LOCAL_SKIP_AUTH=true
```

`STRATUS_LOCAL_SKIP_AUTH=true` opens the admin page without sign-in, but only for requests to
`localhost`, `127.0.0.1` or `[::1]`. Never set it in the Pages project.

## Privacy

The notice is public. Do not enter health information about people or any other confidential
data. For visitors, the privacy policy does not change: the notice is HTML from the site's own
domain. Access and KV are Cloudflare services. If you use Cloudflare under a data processing
agreement, check whether it lists purposes one by one, and add sign-in (Access) and storage
(KV).

## Updating

```sh
npm i github:Slabstick/stratus#v1.1.0
```

The files created by `init` are thin calls into the package and do not change on update.

## Development

```sh
npm install
npm run check   # types, tests, build and dist/ up to date
```

`dist/` is committed because `npm i github:…` does not build. Before each release run
`npm run check`, then bump the version in `package.json`, commit and tag (`v1.1.0`).
The repository is public: no customer data, not in tests and not in the history. Examples
only with made-up names and `example.com`.

## License

MIT
