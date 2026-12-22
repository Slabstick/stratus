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
    /** How the admin page addresses its users: formal "sie" (default) or informal "du". */
    address?: Address;
}
export type Address = "sie" | "du";
/** The only sentences that depend on the form of address; everything else is neutral. */
interface Texts {
    errorsIntro: string;
    untilHelp: string;
    previewHelp: string;
    guideSaving: string;
}
export declare const TEXTS: Record<Address, Texts>;
export declare function statusText(notice: Notice | null, now: Date, timeZone: string): string;
export declare function admin(options: AdminOptions): Handler;
export {};
