# Translations

The site and the Apple and Android apps are in English and Spanish. English is the source, and each surface keeps its strings in its platform's own format, with a check that holds the three to the same wording.

## What is translated

- **The interface**: labels, headings, buttons, page titles and descriptions, and how dates, times and numbers are written.
- **Not what we write**: a post, a podcast episode's notes, and the site's title and tagline stay in English in every language. So do the names of artists, venues, shows and songs, and "High for This".
- **Not the admin**: it is in English alone (`web/app/lib/admin/strings.en.json`).

## Where the strings are

| Surface | English | Spanish | Who picks the language |
| --- | --- | --- | --- |
| Site | `web/app/lib/strings.en.json` | `web/app/lib/strings.es.json` | The address: `/shows` is English and `/es/shows` Spanish |
| Apple apps | `apple/HighForThis/Localizable.xcstrings` | The same file's `es` localizations | The device |
| Android apps | `android/core/src/main/res/values/strings.xml` | `android/core/src/main/res/values-es/strings.xml` | The device |

The watch and the TV reword a few Android strings in their own `strings.xml`. An app that rewords a string rewords it in each language too (`android/wear/src/main/res/values-es/strings.xml`).

## The check

`shared/src/translations.ts` reads all three and its test fails, with a line for each problem, when:

- a string has no translation in a language its surface has others in;
- a translation is of a string that is gone;
- a translation leaves out a placeholder English fills in, or has one English doesn't (`{{count}}`, `%1$s`, `%@`, `<strong>`);
- a plural lacks a form its language needs, or has one it doesn't. Spanish needs `one`, `many` and `other`;
- the same English is translated two ways, on one surface or across them. Case, spacing and placeholders aside, "Load More" is one string wherever it is.

Run it with `pnpm --filter @highforthis/shared test`. CI runs it whenever any of the string files change.

Two kinds of string may differ on purpose. An Android app's rewording is free to differ from the string it rewords. English that means two things is listed in `AMBIGUOUS` in `translations.ts`, with what the two are: "Show Stats" is a heading on one screen and a button on another.

## Spanish

Neutral Latin American Spanish (`es`), speaking to the reader as "tú". Headings and buttons are in sentence case: "Conciertos recomendados", not "Conciertos Recomendados". Dates, times and numbers follow `es-US`, which keeps the 12-hour clock a show's time is given in.

| English | Spanish |
| --- | --- |
| show | concierto |
| venue | recinto |
| artist | artista |
| post | artículo |
| podcast, episode | podcast, episodio |
| videos | videos |
| home | inicio |
| calendar | calendario |
| history | historial |
| stats | estadísticas |
| attended | asistimos |
| We were there | Estuvimos ahí |
| tickets | boletos |
| capacity | capacidad |
| website | sitio web |
| now playing | reproduciendo |
| Load More | Cargar más |
| Try Again | Reintentar |
| Done | Listo |
| Back | Atrás |
| encore | bis |

## Adding a string

Add it in English and in every other language, in the same change: the check fails until each has it. Use the glossary's words, and the wording another surface already has for the same English.

- **Site**: both `strings.*.json` files, under the same key. A plural has a key for each form: `count_one`, `count_many` and `count_other`. Don't put a date, a number or a link's path in a string or in a component: see [the site's pages](#the-sites-pages).
- **Apple**: `Localizable.xcstrings`, under a symbolic key, with an `es` localization. See [`apple/AGENTS.md`](./apple/AGENTS.md).
- **Android**: `:core`'s `values/strings.xml` and `values-es/strings.xml`, under the same name. See [`android/AGENTS.md`](./android/AGENTS.md).

## The site's pages

A page is in the language of its address, and everything on it follows from that.

- **Words** come from `t`, which the page's context has (`context.t`, or `getApp(handle).t` in a component).
- **Links** to the site's own pages come from `pages` (`context.pages`, `getApp(handle).pages`), which are the routes in the page's language. `routes.shows.index.href()` is always the English page. A component that renders outside a page, as a frame's rows do, takes the `locale` as a prop and gets its pages from `pagesIn(locale)`.
- **Dates, times and numbers** go through the helpers in `web/app/ui/shows/utils.ts`, or `Intl` with `FORMATS[locale]`. A label that stands alone starts with a capital, which Spanish's days and months don't have.
- **Search engines** get each page's address in every language (`<link rel="alternate" hreflang>`), and the sitemap lists them all.

The apps have no addresses, and take the device's language. Their dates go through `DateFormats.swift` and `LocalizedDates` (`android/core`), which order a date as the language does.

## Adding a language

1. **Site**: add its code to `LOCALES`, `LANGUAGE_NAMES` and `FORMATS` in `web/app/lib/locales.ts`, mount the pages under it in `web/app/routes.ts` (`fr: route('/fr', pages)`), map them in `web/app/router.ts` as Spanish's are, and add `strings.<code>.json`.
2. **Apple**: add the language to the project (`knownRegions`) and a localization for each string in the catalog.
3. **Android**: add `values-<code>/strings.xml` to `:core`, and to `:wear` and `:tv` for the strings they reword.
4. Add the language's words to the glossary above, and run the check: it lists every string still to translate.

A surface can have a language before the others do. The check asks each surface only for the languages it has begun.
