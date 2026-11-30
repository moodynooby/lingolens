import type { EngineId } from '@/core/settings/schema';

/**
 * Engine metadata for popup and options UI.
 *
 * Deliberately free of `anylang` imports so UI bundles never pull provider code.
 */
export interface EngineInfo {
  id: EngineId;
  label: string;
  descriptionKey: string;
  implemented: boolean;
  requiresKey: boolean;
  /** Provider hosts the background needs permission for. */
  hosts: string[];
}

export const engineCatalog: Record<EngineId, EngineInfo> = {
  google: {
    id: 'google',
    label: 'Google Translate',
    descriptionKey: 'options.engineGoogleDescription',
    implemented: true,
    requiresKey: false,
    hosts: ['https://translate.googleapis.com/*', 'https://translate.google.com/*'],
  },
  bing: {
    id: 'bing',
    label: 'Bing (unofficial)',
    descriptionKey: 'options.engineBingDescription',
    implemented: true,
    requiresKey: false,
    hosts: ['https://www.bing.com/*'],
  },
  yandex: {
    id: 'yandex',
    label: 'Yandex Translate',
    descriptionKey: 'options.engineYandexDescription',
    implemented: true,
    requiresKey: false,
    hosts: ['https://translate.yandex.net/*', 'https://translate.yandex.ru/*'],
  },
};
