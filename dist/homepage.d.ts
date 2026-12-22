import { type Notice } from "./model.js";
import { type Handler, type Render, type StratusEnv } from "./env.js";
export declare const PLACEHOLDER = "[data-stratus]";
export interface HomepageOptions {
    render: Render;
    /** For "until". Default: Europe/Berlin. */
    timeZone?: string;
    /** How long browsers may keep the page. Default: 60. */
    cacheSeconds?: number;
}
/** The request without If-None-Match & co.: otherwise a 304 would keep an old notice. */
export declare function withoutConditionals(request: Request, url?: URL | string): Request;
/** Renders a notice, or "" on any error. */
export declare function safeRender(render: Render, notice: Notice): string;
/** HTML for the placeholder, or "" when there is nothing to show or something is missing. */
export declare function placeholderContent(env: StratusEnv, render: Render, now?: Date, timeZone?: string): Promise<string>;
/**
 * Puts `content` into the placeholder of an HTML response. Other responses (404, redirect,
 * not HTML) pass through unchanged.
 */
export declare function inject(page: Response, content: string): Response;
export declare function homepage(options: HomepageOptions): Handler;
