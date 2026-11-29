import { browser, defineBackground } from '#imports';

export default defineBackground(() => {
  browser.runtime.onInstalled.addListener(() => {
    console.info('[LingoLens] extension installed');
  });
});
