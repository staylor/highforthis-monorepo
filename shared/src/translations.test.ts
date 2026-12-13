import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  androidEntries,
  androidLocale,
  androidTexts,
  appleEntries,
  localesOf,
  problems,
  repositoryEntries,
  webEntries,
} from './translations.ts';

const strings = (body: string) => `<resources>${body}</resources>`;

describe('webEntries', () => {
  it('reads nested keys, and plural keys as one string with forms', () => {
    const entries = webEntries(
      JSON.stringify({
        nav: { home: 'Home' },
        count_one: '{{count}} post',
        count_other: '{{count}} posts',
      }),
      { es: JSON.stringify({ nav: { home: 'Inicio' } }) }
    );

    assert.deepEqual(entries, [
      { surface: 'web', key: 'nav.home', source: 'Home', translations: { es: 'Inicio' } },
      {
        surface: 'web',
        key: 'count',
        source: { one: '{{count}} post', other: '{{count}} posts' },
        translations: {},
      },
    ]);
  });

  it('leaves a key that only looks plural alone', () => {
    const [entry] = webEntries(JSON.stringify({ stats: { artist_one: 'The one' } }), {});

    assert.equal(entry.key, 'stats.artist_one');
  });
});

describe('appleEntries', () => {
  const catalog = (entries: object) => JSON.stringify({ sourceLanguage: 'en', strings: entries });
  const unit = (value: string) => ({ stringUnit: { state: 'translated', value } });

  it('reads each string and its plural variations', () => {
    const entries = appleEntries(
      catalog({
        shows: { localizations: { en: unit('Shows'), es: unit('Conciertos') } },
        'showCount %lld': {
          localizations: {
            en: { variations: { plural: { one: unit('%lld show'), other: unit('%lld shows') } } },
          },
        },
      })
    );

    assert.deepEqual(entries, [
      { surface: 'apple', key: 'shows', source: 'Shows', translations: { es: 'Conciertos' } },
      {
        surface: 'apple',
        key: 'showCount %lld',
        source: { one: '%lld show', other: '%lld shows' },
        translations: {},
      },
    ]);
  });

  it('skips a string marked not to translate', () => {
    const entries = appleEntries(
      catalog({ appName: { shouldTranslate: false, localizations: { en: unit('High For This') } } })
    );

    assert.deepEqual(entries, []);
  });
});

describe('androidTexts', () => {
  it('reads strings and plurals, without comments or untranslatable strings', () => {
    const texts = androidTexts(
      strings(`
        <!-- <string name="old">Old</string> -->
        <string name="app_name" translatable="false">High For This</string>
        <string name="could_not_load">Couldn\\'t Load &amp; Show</string>
        <plurals name="show_count">
            <item quantity="one">%1$d show</item>
            <item quantity="other">%1$d shows</item>
        </plurals>`)
    );

    assert.deepEqual(
      [...texts],
      [
        ['could_not_load', "Couldn't Load & Show"],
        ['show_count', { one: '%1$d show', other: '%1$d shows' }],
      ]
    );
  });
});

describe('androidLocale', () => {
  it('reads a language from a resource folder, and nothing from another qualifier', () => {
    assert.equal(androidLocale('values-es'), 'es');
    assert.equal(androidLocale('values-es-rMX'), 'es-MX');
    assert.equal(androidLocale('values-b+es+419'), 'es-419');
    assert.equal(androidLocale('values'), undefined);
    assert.equal(androidLocale('values-night'), undefined);
  });
});

describe('androidEntries', () => {
  it("marks an app's rewording as a variant of what :core declares", () => {
    const entries = androidEntries({
      core: {
        values: strings(
          '<string name="play">Play</string><string name="stop">Stop Playback</string>'
        ),
        'values-es': strings(
          '<string name="play">Reproducir</string><string name="stop">Detener la reproducción</string>'
        ),
      },
      wear: {
        values: strings('<string name="play">Go</string>'),
        'values-es': strings('<string name="stop">Detener</string>'),
      },
    });

    assert.deepEqual(entries, [
      { surface: 'android', key: 'core play', source: 'Play', translations: { es: 'Reproducir' } },
      {
        surface: 'android',
        key: 'core stop',
        source: 'Stop Playback',
        translations: { es: 'Detener la reproducción' },
      },
      { surface: 'android', key: 'wear play', source: 'Go', translations: {}, variant: true },
      {
        surface: 'android',
        key: 'wear stop',
        source: 'Stop Playback',
        translations: { es: 'Detener' },
        variant: true,
        partial: true,
      },
    ]);
  });
});

describe('problems', () => {
  const web = (key: string, source: Entry['source'], es?: Entry['source']): Entry => ({
    surface: 'web',
    key,
    source,
    translations: es === undefined ? {} : { es },
  });
  type Entry = ReturnType<typeof webEntries>[number];

  it('finds none where every string is translated the same way everywhere', () => {
    const entries: Entry[] = [
      web('nav.shows', 'Shows', 'Conciertos'),
      web('at', '{{name}} at {{venue}}', '{{name}} en {{venue}}'),
      { surface: 'apple', key: 'shows', source: 'Shows', translations: { es: 'Conciertos' } },
      {
        surface: 'apple',
        key: 'at %@ %@',
        source: '%1$@ · %2$@',
        translations: { es: '%2$@ · %1$@' },
      },
      {
        surface: 'android',
        key: 'core show_count',
        source: { one: '%1$d show', other: '%1$d shows' },
        translations: {
          es: { one: '%1$d concierto', many: '%1$d de conciertos', other: '%1$d conciertos' },
        },
      },
    ];

    assert.deepEqual(localesOf(entries), ['es']);
    assert.deepEqual(problems(entries), []);
  });

  it('finds nothing to check before there is a translation', () => {
    assert.deepEqual(problems([web('nav.shows', 'Shows')]), []);
  });

  it('finds a string left untranslated on a surface that has the language', () => {
    const entries: Entry[] = [
      web('nav.shows', 'Shows', 'Conciertos'),
      web('nav.home', 'Home'),
      // The Apple apps have no Spanish yet, so they owe none
      { surface: 'apple', key: 'shows', source: 'Shows', translations: {} },
    ];

    assert.deepEqual(problems(entries), ['web nav.home: no es translation']);
  });

  it('finds a translation of a string that is gone', () => {
    const entries = webEntries(JSON.stringify({}), { es: JSON.stringify({ old: 'Viejo' }) });

    assert.deepEqual(problems(entries), [
      'web old: translated, but there is no string by that name to translate',
    ]);
  });

  it('finds placeholders that are left out, renamed or added', () => {
    const entries = [
      web('at', '{{name}} at {{venue}}', '{{name}} en {{lugar}}'),
      web('bold', '<Bold>{{count}}</Bold> shows', '{{count}} conciertos'),
    ];

    assert.deepEqual(problems(entries), [
      'web at: es leaves out {{venue}}',
      "web at: es has {{lugar}}, which English doesn't fill in",
      'web bold: es leaves out <Bold>',
    ]);
  });

  it('takes %@ and %1$@ for the same placeholder, and tells a number from text', () => {
    const entries: Entry[] = [
      {
        surface: 'apple',
        key: 'capacity %@',
        source: 'Capacity: %@',
        translations: { es: 'Capacidad: %1$@' },
      },
      {
        surface: 'apple',
        key: 'rank %lld',
        source: 'Number %lld',
        translations: { es: 'Número %@' },
      },
    ];

    assert.deepEqual(problems(entries), [
      'apple rank %lld: es leaves out %1$d',
      "apple rank %lld: es has %1$s, which English doesn't fill in",
    ]);
  });

  it("finds plural forms that a language needs and doesn't have", () => {
    const entries = [
      web(
        'count',
        { one: '{{count}} post', other: '{{count}} posts' },
        { one: 'Una', other: '{{count}}' }
      ),
      web('title', 'Posts', { one: 'Publicación', other: 'Publicaciones' }),
    ];

    assert.deepEqual(problems(entries), [
      'web count: es needs the plural forms one, many, other, and has one, other',
      "web title: es has plural forms, and English doesn't",
    ]);
  });

  it('finds the same English translated two ways, whatever its case and placeholders', () => {
    const entries: Entry[] = [
      web('leaders', 'Most seen', 'Más vistos'),
      {
        surface: 'apple',
        key: 'mostSeen',
        source: 'Most Seen',
        translations: { es: 'Los más vistos' },
      },
      web('capacity', 'Capacity: {{capacity}}', 'Capacidad: {{capacity}}'),
      {
        surface: 'android',
        key: 'core capacity',
        source: 'Capacity: %1$s',
        translations: { es: 'Aforo: %1$s' },
      },
    ];

    assert.deepEqual(problems(entries), [
      '"most seen" is translated 2 ways in es: "más vistos" (web leaders) and "los más vistos" (apple mostSeen)',
      '"capacity: {}" is translated 2 ways in es: "capacidad: {}" (web capacity) and "aforo: {}" (android core capacity)',
    ]);
  });

  it('lets a variant, and English that means two things, differ', () => {
    const entries: Entry[] = [
      { surface: 'android', key: 'core play', source: 'Play', translations: { es: 'Reproducir' } },
      {
        surface: 'android',
        key: 'wear play',
        source: 'Play',
        translations: { es: 'Tocar' },
        variant: true,
      },
      web('entity.stats.heading', 'Show Stats', 'Estadísticas de conciertos'),
      web('sphere.stats.show', 'Show stats', 'Mostrar estadísticas'),
    ];

    assert.deepEqual(problems(entries), []);
  });

  it('asks an app that rewords a string for each language, but not one that rewords a translation', () => {
    const entries = androidEntries({
      core: {
        values: strings(
          '<string name="play">Play</string><string name="stop">Stop Playback</string>'
        ),
        'values-es': strings(
          '<string name="play">Reproducir</string><string name="stop">Detener la reproducción</string>'
        ),
        'values-fr': strings(
          '<string name="play">Lire</string><string name="stop">Arrêter la lecture</string>'
        ),
      },
      wear: {
        values: strings('<string name="play">Go</string>'),
        'values-es': strings(
          '<string name="stop">Detener</string><string name="gone">Nada</string>'
        ),
      },
    });

    assert.deepEqual(problems(entries), [
      'android wear play: no es translation',
      'android wear play: no fr translation',
      'android wear gone: translated, but there is no string by that name to translate',
    ]);
  });
});

describe('the repository', () => {
  it('has every string translated, and consistently', () => {
    const entries = repositoryEntries(new URL('../..', import.meta.url).pathname);

    assert.ok(entries.length > 200, 'the strings were found');
    assert.deepEqual(problems(entries), []);
  });
});
