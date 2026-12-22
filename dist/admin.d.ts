import { type Notice } from "./model.js";
import { type Handler, type Render } from "./env.js";
export declare const BASE = "/verwaltung";
export interface AdminOptions {
    render: Render;
    /** Fills the form as long as nothing is saved yet, e.g. a first notice when moving a site. */
    initial?: Notice;
    /** The page with the placeholder, for the preview. Default: "/". */
    page?: string;
    /** For "until". Default: Europe/Berlin. */
    timeZone?: string;
}
export declare function statusText(notice: Notice | null, now: Date, timeZone: string): string;
export declare function admin(options: AdminOptions): Handler;
