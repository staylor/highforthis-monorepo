import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { generate, problems, type Catalog } from './string-catalog.ts';

const catalog = (parts: Partial<Catalog>): Catalog => ({
  languages: ['en', 'es'],
  apps: {},
  web: {},
  ...parts,
});

const WEB = 'web/app/lib/strings';
const APPLE = 'apple/HighForThis/Localizable.xcstrings';
const android = (module: string, folder = 'values') =>
  `android/${module}/src/main/res/${folder}/strings.xml`;

/** A generated file, which the test expects to be there */
function file(files: Map<string, string>, path: string) {
  const contents = files.get(path);
  assert.ok(contents !== undefined, `${path} is generated`);
  return contents;
}

/** The strings and plurals of a generated strings.xml, a line to each */
const resources = (xml: string) =>
  xml
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => /^<(string|plurals|item|\/plurals)/.test(line));

describe('the site’s files', () => {
  const files = generate(
    catalog({
      apps: { loadMore: { en: 'Load More', es: 'Cargar más' } },
      web: {
        'nav.home': { en: 'Home', es: 'Inicio' },
        'shows.at': { en: '{name} at {venue}', es: '{name} en {venue}' },
        'shows.more': { sameAs: 'loadMore' },
        'videos.count': {
          en: { one: '{count} video', other: '{count} videos' },
          es: { other: '{count} videos', one: '{count} video', many: '{count} de videos' },
        },
        title: { en: 'High for This', es: 'High for This' },
      },
    })
  );

  it('nest each key, in the order the catalog has them', () => {
    assert.equal(
      file(files, `${WEB}.en.json`),
      `${JSON.stringify(
        {
          nav: { home: 'Home' },
          shows: { at: '{{name}} at {{venue}}', more: 'Load More' },
          videos: { count_one: '{{count}} video', count_other: '{{count}} videos' },
          title: 'High for This',
        },
        null,
        2
      )}\n`
    );
  });

  it('have each language’s plural forms in CLDR’s order, and an app’s text where it is the same', () => {
    const spanish = JSON.parse(file(files, `${WEB}.es.json`));
    assert.deepEqual(Object.entries(spanish.videos), [
      ['count_one', '{{count}} video'],
      ['count_many', '{{count}} de videos'],
      ['count_other', '{{count}} videos'],
    ]);
    assert.equal(spanish.shows.more, 'Cargar más');
  });
});

describe('the Apple apps’ catalog', () => {
  const files = generate(
    catalog({
      apps: {
        tryAgain: { en: 'Try Again', es: 'Reintentar' },
        appName: { en: 'High For This', translate: false },
        dateAndShow: {
          note: 'A date and who plays.',
          en: '{date} · {show}',
          es: '{show} · {date}',
        },
        capacity: { en: 'Capacity: {capacity}', es: 'Capacidad: {capacity}' },
        rank: { en: 'Number {rank, number}', es: 'Número {rank}' },
        discount: { en: '{amount}% off', es: '{amount}% menos' },
        showCount: {
          en: { one: '{count} show', other: '{count} shows' },
          es: {
            one: '{count} concierto',
            many: '{count} de conciertos',
            other: '{count} conciertos',
          },
        },
        navigateBack: { en: 'Back', es: 'Atrás', apple: false },
        listen: { en: 'Listen', es: 'Escuchar', apple: 'listenOnAppleMusic' },
      },
    })
  );
  const text = file(files, APPLE);
  const { sourceLanguage, strings, version } = JSON.parse(text);
  const values = (key: string, language: string) => {
    const { stringUnit, variations } = strings[key].localizations[language];
    return stringUnit
      ? stringUnit.value
      : Object.entries(variations.plural).map(([form, unit]) => [
          form,
          (unit as { stringUnit: { value: string } }).stringUnit.value,
        ]);
  };

  it('has each string under its id, with the types of what it takes', () => {
    assert.equal(sourceLanguage, 'en');
    assert.equal(version, '1.0');
    assert.deepEqual(Object.keys(strings), [
      'appName',
      'capacity %@',
      'dateAndShow %@ %@',
      'discount %@',
      'listenOnAppleMusic',
      'rank %lld',
      'showCount %lld',
      'tryAgain',
    ]);
    assert.deepEqual(strings.tryAgain, {
      extractionState: 'manual',
      localizations: {
        en: { stringUnit: { state: 'translated', value: 'Try Again' } },
        es: { stringUnit: { state: 'translated', value: 'Reintentar' } },
      },
    });
  });

  it('numbers the arguments of a string that takes several, so a language can reorder them', () => {
    assert.equal(values('dateAndShow %@ %@', 'en'), '%1$@ · %2$@');
    assert.equal(values('dateAndShow %@ %@', 'es'), '%2$@ · %1$@');
    assert.equal(strings['dateAndShow %@ %@'].comment, 'A date and who plays.');
    assert.equal(values('capacity %@', 'es'), 'Capacidad: %@');
    // A number is one because English says so
    assert.equal(values('rank %lld', 'es'), 'Número %lld');
    // A percent sign in a format string is written twice
    assert.equal(values('discount %@', 'en'), '%@%% off');
  });

  it('has a plural’s forms, and only English for a string that isn’t translated', () => {
    assert.deepEqual(values('showCount %lld', 'es'), [
      ['many', '%lld de conciertos'],
      ['one', '%lld concierto'],
      ['other', '%lld conciertos'],
    ]);
    assert.deepEqual(Object.keys(strings.appName.localizations), ['en']);
    assert.equal(strings.appName.shouldTranslate, false);
  });

  it('is written as Xcode writes one', () => {
    assert.ok(
      text.startsWith('{\n  "sourceLanguage" : "en",\n  "strings" : {\n    "appName" : {\n')
    );
    assert.ok(text.endsWith('  },\n  "version" : "1.0"\n}\n'));
  });
});

describe('the Android apps’ files', () => {
  const files = generate(
    catalog({
      languages: ['en', 'es', 'pt-BR'],
      apps: {
        appName: { en: 'High For This', translate: false },
        showHistoryTitle: { en: 'Show History', es: 'Historial', 'pt-BR': 'Histórico' },
        dateAndShow: { en: '{date} · {show}', es: '{show} · {date}', 'pt-BR': '{date} · {show}' },
        rankFormat: { en: '#{rank, number}', es: '#{rank}', 'pt-BR': '#{rank}' },
        opensYouTube: {
          en: 'Opens on YouTube',
          es: 'Se abre en YouTube',
          'pt-BR': 'Abre no YouTube',
          android: 'opens_youtube',
        },
        escapes: {
          en: '@Tom & "Jerry" <can\'t>\nstop',
          es: 'Tom',
          'pt-BR': 'Tom',
        },
        discount: { en: '{amount}% off', es: '{amount}% menos', 'pt-BR': '{amount}% a menos' },
        skipBackward: {
          en: 'Skip backward 15 seconds',
          es: 'Retroceder 15 segundos',
          'pt-BR': 'Voltar 15 segundos',
          reword: { wear: { en: 'Back 15s', es: 'Atrás 15 s', 'pt-BR': 'Voltar 15 s' } },
        },
        refresh: { en: 'Refresh', es: 'Actualizar', 'pt-BR': 'Atualizar', android: false },
        showCount: {
          en: { one: '{count} show', other: '{count} shows' },
          es: {
            one: '{count} concierto',
            many: '{count} de conciertos',
            other: '{count} conciertos',
          },
          'pt-BR': { one: '{count} show', many: '{count} de shows', other: '{count} shows' },
        },
      },
    })
  );

  it('have every string in :core, named in snake case, with its arguments numbered', () => {
    const xml = file(files, android('core'));
    assert.ok(xml.startsWith('<?xml version="1.0" encoding="utf-8"?>\n<!-- Generated from '));
    assert.deepEqual(resources(xml), [
      '<string name="app_name" translatable="false">High For This</string>',
      '<string name="show_history_title">Show History</string>',
      '<string name="date_and_show">%1$s · %2$s</string>',
      '<string name="rank_format">#%1$d</string>',
      '<string name="opens_youtube">Opens on YouTube</string>',
      '<string name="escapes">\\@Tom &amp; \\"Jerry\\" &lt;can\\\'t>\\nstop</string>',
      '<string name="discount">%1$s%% off</string>',
      '<string name="skip_backward">Skip backward 15 seconds</string>',
      '<plurals name="show_count">',
      '<item quantity="one">%1$d show</item>',
      '<item quantity="other">%1$d shows</item>',
      '</plurals>',
    ]);
  });

  it('have a folder to a language, without the strings that aren’t translated', () => {
    const spanish = resources(file(files, android('core', 'values-es')));
    assert.ok(!spanish.some((line) => line.includes('app_name')));
    assert.ok(spanish.includes('<string name="date_and_show">%2$s · %1$s</string>'));
    assert.ok(spanish.includes('<item quantity="many">%1$d de conciertos</item>'));
    assert.ok(files.has(android('core', 'values-pt-rBR')));
  });

  it('give an app only the strings it rewords', () => {
    assert.deepEqual(resources(file(files, android('wear'))), [
      '<string name="skip_backward">Back 15s</string>',
    ]);
    assert.deepEqual(resources(file(files, android('wear', 'values-es'))), [
      '<string name="skip_backward">Atrás 15 s</string>',
    ]);
    assert.ok(!files.has(android('tv')));
    assert.ok(!files.has(android('app')));
  });
});

describe('problems', () => {
  const found = (parts: Partial<Catalog>) => problems(catalog(parts));

  it('finds none in strings that are all there', () => {
    assert.deepEqual(
      found({
        apps: {
          appName: { en: 'High For This', translate: false },
          showCount: {
            en: { one: '{count} show', other: '{count} shows' },
            // "Un concierto" does without the number
            es: { one: 'Un concierto', many: '{count} de conciertos', other: '{count} conciertos' },
          },
          skipBackward: {
            en: 'Skip backward',
            es: 'Retroceder',
            reword: { wear: { en: 'Back', es: 'Atrás' } },
          },
        },
        web: { 'nav.back': { sameAs: 'skipBackward' }, 'nav.home': { en: 'Home', es: 'Inicio' } },
      }),
      []
    );
  });

  it('asks for every language, and every plural form a language has', () => {
    assert.deepEqual(
      found({
        apps: {
          done: { en: 'Done' },
          showCount: {
            en: { one: '{count} show', other: '{count} shows' },
            es: { one: '{count} concierto', other: '{count} conciertos' },
          },
          timesCount: { en: { one: 'Once', other: '{count} times' }, es: '{count} veces' },
          appName: { en: 'High For This', es: 'High For This', translate: false },
        },
        web: { 'nav.home': { es: 'Inicio' } },
      }),
      [
        'apps.done: no es',
        'apps.showCount: es needs the plural forms one, many, other',
        'apps.timesCount: es and en aren’t both plural'.replace('’', "'"),
        'apps.appName: has es, and isn’t to be translated'.replace('’', "'"),
        'web.nav.home: no en',
      ]
    );
  });

  it('holds a translation to what English fills in', () => {
    assert.deepEqual(
      found({
        apps: {
          capacity: { en: 'Capacity: {capacity}', es: 'Capacidad' },
          venue: { en: 'Venue', es: 'Recinto {name}' },
          rank: { en: 'Number {rank, digits}', es: 'Número {rank}' },
          braces: { en: 'A {set', es: 'Un set' },
          padded: { en: 'Done', es: 'Listo ' },
        },
      }),
      [
        'apps.capacity: es leaves out capacity',
        'apps.venue: es fills in name, which en doesn’t'.replace('’', "'"),
        'apps.rank: en has {rank, digits}: a placeholder is text or a number',
        'apps.braces: en has a brace that isn’t a placeholder’s'.replaceAll('’', "'"),
        'apps.padded: es is empty, or starts or ends with a space',
      ]
    );
  });

  it('keeps names apart, and fields to the ones there are', () => {
    assert.deepEqual(
      found({
        apps: {
          show_stats: { en: 'Stats', es: 'Estadísticas' },
          opensYouTube: { en: 'Opens', es: 'Abre', android: 'done', andriod: false },
          done: { en: 'Done', es: 'Listo' },
          nowhere: { en: 'Nowhere', es: 'Ninguna parte', apple: false, android: false },
          refresh: {
            en: 'Refresh',
            es: 'Actualizar',
            android: false,
            reword: { wear: { en: 'Again', es: 'Otra vez' } },
          },
          skipBackward: {
            en: 'Skip {seconds}',
            es: 'Retroceder {seconds}',
            reword: { watch: { en: 'Back', es: 'Atrás' }, tv: { en: 'Back {seconds}' } },
          },
        },
      }),
      [
        'apps.show_stats: an app string’s id is in camel case'.replace('’', "'"),
        'apps.opensYouTube: andriod isn’t a language or a field'.replace('’', "'"),
        'apps.done: Android’s done is also apps.opensYouTube’s'.replaceAll('’', "'"),
        'apps.nowhere: is in neither the Apple apps nor the Android ones',
        'apps.refresh: wear isn’t an Android app that can reword it'.replace('’', "'"),
        'apps.skipBackward: watch isn’t an Android app that can reword it'.replace('’', "'"),
        'apps.skipBackward on tv: no es',
      ]
    );
  });

  it('checks where a site string is and what it is the same as', () => {
    assert.deepEqual(
      found({
        apps: { appName: { en: 'High For This', translate: false } },
        web: {
          nav: { en: 'Navigation', es: 'Navegación' },
          'nav.home': { en: 'Home', es: 'Inicio', note: 'The first link' },
          'nav.shows': { sameAs: 'shows' },
          'nav.title': { sameAs: 'appName' },
          'nav.more': { sameAs: 'shows', en: 'More' },
          'nav..x': { en: 'X', es: 'X' },
        },
      }),
      [
        'web.nav: is a string, and other strings are under it',
        'web.nav.home: note isn’t a language'.replace('’', "'"),
        'web.nav.shows: shows isn’t an app string it can be the same as'.replace('’', "'"),
        'web.nav.title: appName isn’t an app string it can be the same as'.replace('’', "'"),
        'web.nav.more: shows isn’t an app string it can be the same as'.replace('’', "'"),
        'web.nav.more: is the same as an app string, and has texts of its own',
        'web.nav..x: a site string’s key is words with dots between them'.replace('’', "'"),
      ]
    );
  });
});

describe('the repository', () => {
  const root = fileURLToPath(new URL('../..', import.meta.url));
  const read = (path: string) => readFileSync(join(root, path), 'utf8');
  const strings: Catalog = JSON.parse(read('shared/strings/catalog.json'));

  it('has a catalog with nothing wrong in it', () => {
    assert.deepEqual(problems(strings), []);
  });

  it('has every strings file as the catalog makes it: run pnpm strings', () => {
    const files = generate(strings);
    assert.ok(files.size >= 9, 'the files were generated');
    const stale = [...files].filter(([path, contents]) => read(path) !== contents);
    assert.deepEqual(
      stale.map(([path]) => path),
      []
    );
  });
});
