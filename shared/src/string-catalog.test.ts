import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { generate, orphanPaths, problems, type Catalog } from './string-catalog.ts';

const catalog = (parts: Partial<Catalog>): Catalog => ({
  languages: { en: 'en-US', es: 'es-MX' },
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
        title: { en: 'High for This', translate: false },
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
    assert.equal(spanish.title, undefined);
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

describe('a language’s typography', () => {
  const NO_BREAK = String.fromCharCode(0xa0);
  const files = generate(
    catalog({
      languages: { en: 'en-US', es: 'es-MX', fr: 'fr-FR' },
      apps: {
        capacity: {
          en: 'Capacity: {capacity}',
          es: 'Capacidad: {capacity}',
          fr: 'Capacité : {capacity}',
          reword: {
            wear: { en: 'Room: {capacity}', es: 'Sitio: {capacity}', fr: 'Places : {capacity}' },
          },
        },
      },
      web: {
        'notFound.message': {
          en: 'Yikes! Not Found!',
          es: '¡Uy! ¡No encontrado!',
          fr: 'Aïe ! Introuvable !',
        },
        'stats.share': {
          en: { one: '{count}% of a show', other: '{count}% of « shows »' },
          es: { one: '{count}% de un concierto', many: '{count}% de', other: '{count}% de' },
          fr: {
            one: '{count} % d’un concert',
            many: '{count} % de',
            other: '{count} % des « concerts »',
          },
        },
      },
    })
  );
  const french = (path: string) => file(files, path);

  it('gives French the spaces a line doesn’t break at, on every platform', () => {
    assert.deepEqual(JSON.parse(french(`${WEB}.fr.json`)), {
      notFound: { message: `Aïe${NO_BREAK}! Introuvable${NO_BREAK}!` },
      stats: {
        share_one: `{{count}}${NO_BREAK}% d’un concert`,
        share_many: `{{count}}${NO_BREAK}% de`,
        share_other: `{{count}}${NO_BREAK}% des «${NO_BREAK}concerts${NO_BREAK}»`,
      },
    });
    assert.match(french(APPLE), new RegExp(`"value" : "Capacité${NO_BREAK}: %@"`));
    assert.deepEqual(resources(french(android('core', 'values-fr'))), [
      `<string name="capacity">Capacité${NO_BREAK}: %1$s</string>`,
    ]);
    assert.deepEqual(resources(french(android('wear', 'values-fr'))), [
      `<string name="capacity">Places${NO_BREAK}: %1$s</string>`,
    ]);
  });

  it('leaves the other languages’ spaces as they are written', () => {
    assert.equal(JSON.parse(french(`${WEB}.en.json`)).stats.share_other, '{{count}}% of « shows »');
    assert.equal(french(APPLE).includes(`Capacidad${NO_BREAK}`), false);
  });
});

describe('the Xcode project', () => {
  const PROJECT = 'apple/HighForThis.xcodeproj/project.pbxproj';
  const project = (regions: string) =>
    ['\t\t\tdevelopmentRegion = en;', regions, '\t\t\tmainGroup = D2D5;', ''].join('\n');
  const listed = (languages: Record<string, string>, regions: string) =>
    generate(catalog({ languages }), () => project(regions)).get(PROJECT);

  it('lists the catalog’s languages after the one the strings are written in', () => {
    assert.equal(
      listed(
        { en: 'en-US', es: 'es-MX', 'pt-BR': 'pt-BR' },
        '\t\t\tknownRegions = (\n\t\t\t\ten,\n\t\t\t\tBase,\n\t\t\t);'
      ),
      project(
        '\t\t\tknownRegions = (\n\t\t\t\ten,\n\t\t\t\tBase,\n\t\t\t\tes,\n\t\t\t\t"pt-BR",\n\t\t\t);'
      )
    );
  });

  it('is left out when there is no repository to read it from, and has to have the list', () => {
    assert.equal(generate(catalog({})).has(PROJECT), false);
    assert.throws(
      () => listed({ en: 'en-US', es: 'es-MX' }, '\t\t\tregions = ();'),
      /has no knownRegions/
    );
  });
});

describe('the Android apps’ files', () => {
  const files = generate(
    catalog({
      languages: { en: 'en-US', es: 'es-MX', 'pt-BR': 'pt-BR' },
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

  it('finds generated files left behind when a language or rewording is removed', () => {
    const dirs: Record<string, string[]> = {
      'web/app/lib': [
        'i18n.ts',
        'strings.en.json',
        'strings.es.json',
        'strings.pt-BR.json',
        'strings.de.json',
      ],
      'android/core/src/main/res': ['values', 'values-es', 'values-pt-rBR', 'values-de', 'xml'],
      'android/core/src/main/res/values-de': ['strings.xml'],
      'android/tv/src/main/res': ['values'],
      'android/tv/src/main/res/values': ['strings.xml'],
    };
    assert.deepEqual(
      orphanPaths(files, (dir) => dirs[dir] ?? []),
      [
        'android/core/src/main/res/values-de/strings.xml',
        'android/tv/src/main/res/values/strings.xml',
        'web/app/lib/strings.de.json',
      ]
    );
  });

  it('list the catalog’s languages, for Android’s settings and the apps’ own', () => {
    const xml = file(files, 'android/core/src/main/res/xml/locales_config.xml');
    assert.ok(xml.startsWith('<?xml version="1.0" encoding="utf-8"?>\n<!-- Generated from '));
    assert.deepEqual(
      xml.split('\n').filter((line) => line.includes('<locale ')),
      [
        '    <locale android:name="en" />',
        '    <locale android:name="es" />',
        '    <locale android:name="pt-BR" />',
      ]
    );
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
        web: {
          'nav.back': { sameAs: 'skipBackward' },
          'nav.home': { en: 'Home', es: 'Inicio' },
          title: { en: 'High for This', translate: false },
        },
      }),
      []
    );
  });

  it('asks for a format locale with a region for each language', () => {
    assert.deepEqual(found({ languages: {} }), ['languages: has no languages']);
    assert.deepEqual(
      found({
        languages: { en: 'en', es: 'fr-FR', 'pt-BR': 'pt-PT', xx: 'not a tag' },
      }),
      [
        "languages.en: en isn't a locale with a region for en",
        "languages.es: fr-FR isn't a locale with a region for es",
        "languages.pt-BR: pt-PT isn't a locale with a region for pt-BR",
        "languages.xx: not a tag isn't a locale with a region for xx",
      ]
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
        "apps.timesCount: es and en aren't both plural",
        "apps.appName: has es, and isn't to be translated",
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
        "apps.venue: es fills in name, which en doesn't",
        'apps.rank: en has {rank, digits}: a placeholder is text or a number',
        "apps.braces: en has a brace that isn't a placeholder's",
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
        "apps.show_stats: an app string's id is in camel case",
        "apps.opensYouTube: andriod isn't a language or a field",
        "apps.done: Android's done is also apps.opensYouTube's",
        'apps.nowhere: is in neither the Apple apps nor the Android ones',
        "apps.refresh: wear isn't an Android app that can reword it",
        "apps.skipBackward: watch isn't an Android app that can reword it",
        'apps.skipBackward on tv: no es',
      ]
    );
  });

  it('holds a translation to the tags English marks its text up with', () => {
    assert.deepEqual(
      found({
        web: {
          'shows.attended': {
            en: { one: '<Bold>{count} Show</Bold> seen', other: '<Bold>{count} Shows</Bold> seen' },
            es: {
              one: '<Bold>{count} concierto</Bold> visto',
              many: '{count} de conciertos vistos',
              other: '<strong>{count} conciertos</strong> vistos',
            },
          },
          'shows.history': { en: 'Shows > History', es: 'Conciertos > <em>Historial</em>' },
        },
      }),
      [
        'web.shows.attended: es many has the tags none, not </Bold>, <Bold>',
        'web.shows.attended: es other has the tags </strong>, <strong>, not </Bold>, <Bold>',
        'web.shows.history: es has the tags </em>, <em>, not none',
      ]
    );
  });

  it('finds the same English translated two ways, whatever its case and what it fills in', () => {
    assert.deepEqual(
      found({
        apps: {
          mostSeen: { en: 'Most Seen', es: 'Los más vistos' },
          capacity: { en: 'Capacity: {capacity}', es: 'Aforo: {capacity}' },
          showCount: {
            en: { one: '{count} show', other: '{count} shows' },
            es: { one: '{count} concierto', many: '{count} de conciertos', other: '{count} shows' },
          },
        },
        web: {
          'stats.leaders': { en: 'Most seen', es: 'Más vistos' },
          'venues.capacity': { en: 'Capacity:  {people}', es: 'Capacidad: {people}' },
          'shows.count': { en: '{total} Shows', es: '{total} conciertos' },
          'nav.capacity': { sameAs: 'capacity' },
        },
      }),
      [
        '"most seen" is translated 2 ways in es: "los más vistos" (apps.mostSeen) and "más vistos" (web.stats.leaders)',
        '"capacity: {}" is translated 2 ways in es: "aforo: {}" (apps.capacity) and "capacidad: {}" (web.venues.capacity)',
        '"{} shows" is translated 2 ways in es: "{} shows" (apps.showCount) and "{} conciertos" (web.shows.count)',
      ]
    );
  });

  it('lets a rewording, and English that means two things, differ', () => {
    assert.deepEqual(
      found({
        apps: {
          filterByYear: {
            en: 'Filter by Year',
            es: 'Filtrar por año',
            reword: { wear: { en: 'Year', es: 'Año' } },
          },
          year: { en: 'Year', es: 'El año' },
        },
        web: {
          'videos.count': { en: '{count} videos', es: '{count} videos' },
          'videos.headingIn': { en: '{year} Videos', es: 'Videos de {year}' },
        },
      }),
      []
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
          title: { en: 'High for This', es: 'High for This', translate: false },
        },
      }),
      [
        'web.nav: is a string, and other strings are under it',
        "web.nav.home: note isn't a language or a field",
        "web.nav.shows: shows isn't an app string it can be the same as",
        "web.nav.title: appName isn't an app string it can be the same as",
        "web.nav.more: shows isn't an app string it can be the same as",
        'web.nav.more: is the same as an app string, and has texts of its own',
        "web.nav..x: a site string's key is words with dots between them",
        "web.title: has es, and isn't to be translated",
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
    const files = generate(strings, read);
    const listDir = (dir: string) =>
      existsSync(join(root, dir)) ? readdirSync(join(root, dir)) : [];
    assert.ok(files.size >= 10, 'the files were generated');
    const stale = [...files].filter(([path, contents]) => read(path) !== contents);
    assert.deepEqual(
      stale.map(([path]) => path),
      []
    );
    assert.deepEqual(orphanPaths(files, listDir), []);
  });

  it('uses every string in the catalog on every platform that has it', () => {
    const sourceText = (dirs: string[], extensions: string[], skip?: (path: string) => boolean) => {
      const chunks: string[] = [];
      const visit = (dir: string) => {
        for (const entry of readdirSync(join(root, dir), { withFileTypes: true })) {
          const path = `${dir}/${entry.name}`;
          if (skip?.(path)) continue;
          if (entry.isDirectory()) {
            visit(path);
          } else if (extensions.some((ext) => entry.name.endsWith(ext))) {
            chunks.push(read(path));
          }
        }
      };
      for (const dir of dirs) visit(dir);
      return chunks.join('\n');
    };

    const web = sourceText(
      ['web/app'],
      ['.ts', '.tsx'],
      (path) => path.includes('/admin') || path.includes('.test.')
    );
    const apple = sourceText(
      ['apple/HighForThis', 'apple/HighForThisWatch', 'apple/HighForThisWatchWidgets'],
      ['.swift']
    );
    const android = sourceText(
      [
        'android/core/src/main',
        'android/app/src/main',
        'android/tv/src/main',
        'android/wear/src/main',
      ],
      ['.kt', '.xml'],
      (path) => path.includes('/res/values')
    );

    const unused: string[] = [];
    for (const key of Object.keys(strings.web)) {
      const literal = web.includes(`'${key}'`) || web.includes(`"${key}"`);
      const template =
        key.includes('.') && web.includes(`\`${key.slice(0, key.lastIndexOf('.') + 1)}\${`);
      if (!literal && !template) {
        unused.push(`web.${key}`);
      }
    }
    for (const [id, entry] of Object.entries(strings.apps)) {
      if (entry.apple !== false) {
        const name = typeof entry.apple === 'string' ? entry.apple : id;
        if (!new RegExp(`(?<![\\w)])\\.${name}\\b|"${name}"`).test(apple)) {
          unused.push(`apple: apps.${id}`);
        }
      }
      if (entry.android !== false) {
        const name =
          typeof entry.android === 'string'
            ? entry.android
            : id.replaceAll(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);
        if (
          !new RegExp(`\\bR\\.(?:string|plurals)\\.${name}\\b|@string/${name}\\b`).test(android)
        ) {
          unused.push(`android: apps.${id}`);
        }
      }
    }
    assert.deepEqual(unused, []);
  });
});
