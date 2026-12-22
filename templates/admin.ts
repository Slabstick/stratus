// /verwaltung: form to edit the notice (stratus package). Cloudflare Access protects the page;
// the Function also verifies the Access token itself.
import { admin } from "stratus/functions";
import { render } from "{{RENDER}}";

export const onRequest = admin({ render });
