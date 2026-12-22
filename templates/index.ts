// Home page: puts the notice from the stratus package into the placeholder <div data-stratus>.
import { homepage } from "stratus/functions";
import { render } from "{{RENDER}}";

export const onRequest = homepage({ render });
