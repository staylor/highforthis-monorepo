# Translations

The site and the Apple and Android apps are in English, Spanish, French and Portuguese. Every string is written once, in [`shared/strings/catalog.json`](./shared/strings/catalog.json). The site reads the catalog directly, and `pnpm strings` generates the files the apps read from it.

## What is translated

- **The interface**: labels, headings, buttons, page titles and descriptions, and how dates, times and numbers are written.
- **Not what we write**: a post, a podcast episode's notes, and the site's title and tagline stay in English in every language. So do the names of artists, venues, shows and songs, and "High for This".
- **Not the admin**: it is in English alone (`web/app/lib/admin/strings.en.json`), and isn't in the catalog.

## The catalog

```json
{
  "languages": { "en": "en-US", "es": "es-MX" },
  "apps": {
    "loadMore": { "en": "Load More", "es": "Cargar más" },
    "dateAndShow": { "note": "A show's date and who plays.", "en": "{date} · {show}", "es": "{date} · {show}" },
    "showCount": {
      "en": { "one": "{count} show", "other": "{count} shows" },
      "es": { "one": "{count} concierto", "many": "{count} de conciertos", "other": "{count} conciertos" }
    }
  },
  "web": {
    "shows.at": { "en": "{name} at {venue}", "es": "{name} en {venue}" },
    "nav.shows": { "sameAs": "shows" },
    "title": { "en": "High for This", "translate": false }
  }
}
```

- **`languages`** maps each language's code to the locale whose dates, times and numbers it follows. The first is the one the strings are written in.
- **`apps`** has the strings of the Apple and Android apps. A string's id is its key in the Apple catalog, and in snake case its name in Android's resources: `showHistoryTitle` is `show_history_title`.
- **`web`** has the site's strings, by their key (`t('shows.at')` is type-checked against it). One that reads the same as an app's string says so with `sameAs`, and has no text of its own; one that stays in English has `"translate": false`.
- **Placeholders** are named: `{date}`. One that is a whole number says so, `{rank, number}`, and a plural's `{count}` always is. The site formats numbers in the page's locale, and the generator writes placeholders as the apps do: `%1$@` and `%1$s`.
- **Plurals** have a text for each form the language has. Spanish has `one`, `many` and `other`. A form can spell out the count and omit `{count}`. Every other placeholder belongs in every form.
- **`note`** tells a translator where a string is used. It becomes the Apple catalog's comment.

A few fields say where an app string goes, for the ones that aren't in every app:

| Field | Means |
| --- | --- |
| `"apple": false`, `"android": false` | Only the other platform has it |
| `"android": "opens_youtube"`, `"apple": "…"` | Its name there, when it isn't the id's |
| `"translate": false` | English alone, such as the app's name |
| `"reword": { "wear": { "en": "…", "es": "…" } }` | An Android app's own wording: `app`, `wear` or `tv` |

## The generated files

| Platform | Files | Who picks the language |
| --- | --- | --- |
| Site | Reads `shared/strings/catalog.json` directly | The address: `/shows` is English, `/es/shows` Spanish, `/fr/shows` French and `/pt/shows` Portuguese |
| Apple apps | `apple/HighForThis/Localizable.xcstrings` | The device, or the reader in [the app's settings](#the-apps-language) |
| Android apps | `android/<module>/src/main/res/values[-<language>]/strings.xml` | The device, or the reader in [the app's settings](#the-apps-language) |

The generator also writes the format locales in `apple/HighForThis/Models/FormatLocales.swift` and `android/core/src/main/kotlin/com/highforthis/core/model/FormatLocales.kt`. It updates Xcode's `knownRegions` and Android's `android/core/src/main/res/xml/locales_config.xml`. Commit these files with the catalog so neither build has to run the generator. Change the catalog and run `pnpm strings` to update them. Run `pnpm strings --check` to check them without writing anything.

## The check

`pnpm --filter @highforthis/shared test` checks the catalog (`shared/src/string-catalog.ts`), and CI runs it whenever the catalog or a generated file changes. It fails when:

- a string has no text in a language, or a plural lacks a form its language needs
- a translation changes the placeholders or the markup, or its tags are unpaired or nested
- two strings share a name
- the same English is translated two ways. Case, spacing and placeholders aside, "Load More" is one string wherever it is, on the site or in an app. English that means two things is listed in `AMBIGUOUS` there, with what the two are
- a generated file isn't what the catalog makes, or a generated file from a removed language or rewording is left behind
- a string in the catalog isn't used on every platform that has it. Write site keys as string literals so TypeScript and this check can find each one

## The words

Headings and buttons are in sentence case in every language but English: "Conciertos recomendados", not "Conciertos Recomendados". Names stay as they are: an artist's, a venue's, "High for This".

- **Spanish** (`es`): neutral Latin American Spanish, speaking to the reader as "tú". Dates, times and numbers follow `es-MX`, which orders dates day-first and keeps the 12-hour clock a show's time is given in.
- **French** (`fr`): speaking to the reader as "vous", with typographic apostrophes (’). Dates, times and numbers follow `fr-FR`, which reads a time on the 24-hour clock: 20:00. Write a plain space before `:`, `;`, `!`, `?` and `%`: the site and `pnpm strings` make it one that a line doesn't break at.
- **Portuguese** (`pt`): Brazilian Portuguese, speaking to the reader as "você". Dates, times and numbers follow `pt-BR`, which orders dates day-first and reads a time on the 24-hour clock: 20:00. Its `one` form is for 0 as well as 1.

| English | Spanish | French | Portuguese |
| --- | --- | --- | --- |
| show | concierto | concert | show |
| venue | recinto | salle | local |
| place | lugar | adresse | lugar |
| neighborhood | barrio | quartier | bairro |
| cuisine | cocina | cuisine | culinária |
| artist | artista | artiste | artista |
| post | artículo | article | post |
| podcast, episode | podcast, episodio | podcast, épisode | podcast, episódio |
| videos | videos | vidéos | vídeos |
| home | inicio | accueil | início |
| calendar | calendario | calendrier | calendário |
| history | historial | historique | histórico |
| stats | estadísticas | statistiques | estatísticas |
| attended | asistimos | concerts vus | shows que vimos |
| We were there | Estuvimos ahí | Nous y étions | Nós estivemos lá |
| tickets | boletos | billets | ingressos |
| capacity | capacidad | capacité | capacidade |
| website | sitio web | site web | site |
| now playing | reproduciendo | lecture en cours | tocando agora |
| Load More | Cargar más | Afficher plus | Carregar mais |
| Try Again | Reintentar | Réessayer | Tentar de novo |
| Done | Listo | OK | OK |
| Back | Atrás | Retour | Voltar |

## Adding a string

1. Add it to the catalog, in every language, using [the words](#the-words) above. Look for one that already says it: a site string can be the `sameAs` an app's.
2. Run `pnpm strings`, and commit the catalog with the files it wrote. If the string is on one of the site's [share cards](./web/README.md#search-and-sharing), run `pnpm share-cards` and commit those too: `pnpm test:web` says when they're out of date.
3. Use it as each platform does: `t('shows.at', …)` on the site, the generated symbol in Swift, `R.string.show_history_title` in Kotlin.

Don't put a date, a number or a link's path in a string or in a component: see [the site's pages](#the-sites-pages).

## The site's pages

A page is in the language of its address, and everything on it follows from that.

- **Words** come from `t`, which the page's context has (`context.t`, or `getApp(handle).t` in a component).
- **Links** to the site's own pages come from `pages` (`context.pages`, `getApp(handle).pages`), which are the routes in the page's language. `routes.shows.index.href()` is always the English page. A component that renders outside a page, as a frame's rows do, takes the `locale` as a prop and gets its pages from `pagesIn(locale)`.
- **Dates, times and numbers** go through the helpers in `web/app/ui/shows/utils.ts`, or `Intl` with `FORMATS[locale]`. A label that stands alone starts with a capital, which Spanish's days and months don't have.
- **Search engines** get each page's address in every language (`<link rel="alternate" hreflang>`), and the sitemap lists them all.

## The apps' language

The apps have no addresses. They take the device's language until the reader chooses another in the app: from the settings menu in the bar of each tab's first screen on a phone, a tablet or a Mac, and from the Settings tab on a TV. The watch apps follow the device. Their dates go through `DateFormats.swift` and `LocalizedDates` (`android/core`), which order a date as the language does.

- **Android** keeps an app's language itself from Android 13, and offers the same choice in the system's settings. Before that, `AppLanguage` (`android/core`) keeps it, and each activity takes it in `attachBaseContext`. On upgrade the app transfers that choice once, keeping any language already chosen in system settings. The activity restarts when the language changes, and `LocaleFormats` gives regionless language codes (`es`, `fr`, `pt`) their catalog format locales (`es-MX`, `fr-FR`, `pt-BR`) for dates, times and numbers.
- On **Apple** devices `AppSettings` keeps the choice (with its catalog format locale, such as `es-MX` or `fr-FR`) where the system reads an app's language when it opens it, and gives the app's views and CarPlay their locale at once. Choosing System restores the device's preferred language and region. Code that looks a string up itself uses `String(inAppLanguage:)`, never `String(localized:)`, which is always in the language the app was opened in. What the system draws, such as the Share sheet, changes the next time the app opens.

## Adding a language

1. Add its code and format locale to the catalog's `languages` and run `pnpm strings`: it lists every string still to translate. Translate them, add the language and its words to [the words](#the-words), and run it again to write the apps' files. Then run `pnpm share-cards` to draw the site's share cards in it.
2. Mount the site's pages in `web/app/routes.ts` with a line like `de: route('/de', pages)`. The site takes its languages and format locales from the catalog. The router, language menus and sitemap follow that list.
3. Give the Android app its links: a copy of another language's `<data>` lines in `android/app/src/main/AndroidManifest.xml`, under the new code.
4. Run `pnpm --filter @highforthis/shared test`, `pnpm typecheck` and `pnpm test:web`. TypeScript checks that each language has a route.
