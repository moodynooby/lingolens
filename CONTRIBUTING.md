# Contributing to LingoLens

Thanks for wanting to help make LingoLens better! You don't need to be a programmer to contribute.

## Improve translations

There are two kinds of translations you can help with:

### 1. Report a bad page translation

LingoLens uses translation engines (Google, Bing, Yandex) to translate web pages. If a translation looks wrong or awkward:

1. Note the website URL, the language you translated from and to, and which engine you were using (you can see this in **Settings → General**).
2. Copy the original text and the incorrect translation, if possible.
3. Open a [GitHub issue](https://github.com/moodynooby/lingolens/issues/new/choose) and describe what went wrong.

This helps us understand which engines work well and where LingoLens can improve.

### 2. Improve the extension's interface text

The words you see in LingoLens (buttons, labels, messages) live in [`src/locales/en.yml`](src/locales/en.yml). If you spot a typo, unclear wording, or a better way to phrase something:

- **Easy way:** Open a [GitHub issue](https://github.com/moodynooby/lingolens/issues/new/choose) and tell us which text should change and what it should say.
- **Direct way:** If you're comfortable editing a file on GitHub, you can suggest changes to `src/locales/en.yml` and open a pull request.

## Other ways to help

- **Report bugs:** If something doesn't work, tell us what happened, what you expected, and the page you were on.
- **Suggest features:** Share ideas that would make LingoLens more useful.
- **Test on different sites:** Try translating different kinds of websites and report pages where translation breaks or looks off.

## For developers

If you want to contribute code, read [AGENTS.md](AGENTS.md) for setup, architecture rules, and the checks to run before opening a pull request.
