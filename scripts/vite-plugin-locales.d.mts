import type { Plugin } from 'vite';

export declare const LOCALES_VIRTUAL_ID: string;
export declare const LOCALES_DIR: string;
export declare function loadLocales(root?: string): Record<string, Record<string, string>>;
export declare function localesPlugin(): Plugin;
