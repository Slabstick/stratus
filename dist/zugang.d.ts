import type { StratusEnv } from "./umgebung.js";
export type Zugang = {
    ok: true;
    email?: string;
} | {
    ok: false;
    grund: string;
};
/** „muster“, „muster.cloudflareaccess.com“ oder „https://muster.cloudflareaccess.com/“. */
export declare function teamDomain(eingabe: string): string;
/** Prüft ein Access-Token. Gibt nie eine Ausnahme weiter: im Zweifel kein Zugang. */
export declare function pruefeToken(token: string, team: string, audience: string, jetzt?: Date): Promise<Zugang>;
/**
 * Zugang zur Verwaltung. Ohne eingerichtete Variablen oder ohne gültiges Token: kein Zugang.
 * Einzige Ausnahme ist die lokale Entwicklung, und nur, wenn die Anfrage an localhost geht.
 */
export declare function pruefeZugang(anfrage: Request, env: StratusEnv): Promise<Zugang>;
