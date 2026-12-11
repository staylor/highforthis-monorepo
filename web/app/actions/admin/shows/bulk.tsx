import { css } from 'remix/component';
import { createController } from 'remix/router';

import { backTo, renderAdminPage } from '#/actions/admin/render-page.tsx';
import { isRedirect } from '#/lib/admin/forms.ts';
import { getAdminT, type TFunction } from '#/lib/i18n.ts';
import { requireAdmin, sameOrigin } from '#/middleware/admin.ts';
import { routes } from '#/routes.ts';
import { Alert, HeaderAdd, Heading } from '#/ui/admin/page.tsx';
import { input, saveButton } from '#/ui/admin/public/styles.ts';
import { merge, text } from '#/ui/public/styles.ts';

import { importShows, type BulkImportErrors } from './data.ts';

// Adding shows from CSV: the form, and its post, which comes back to the form with its errors or
// goes to the list, which says what was added.

const shows = routes.admin.shows;

const exampleCsv =
  'artists,venue,date,attended\n"Artist One; Artist Two","The Venue",8/15/26,false\nArtist Three,"Venue, Inc.",5/10/24,true';

function bulkPage(t: TFunction, result?: BulkImportErrors) {
  const errors = result?.errors ?? [];
  return (
    <>
      <Heading>{t('shows.bulk.heading')}</Heading>
      <HeaderAdd href={shows.list.index.href()} label={t('shows.all')} />
      <div
        mix={css({
          marginBottom: '1.25rem',
          maxWidth: '42rem',
          ...text.sm,
          color: 'var(--neutral-700)',
          '& p + p': { marginTop: '0.5rem' },
        })}
      >
        <p>{t('shows.bulk.description')}</p>
        <p>
          {t('shows.bulk.formatLabel')} <code>{t('shows.bulk.format')}</code>
        </p>
        <p>{t('shows.bulk.artistsHelp')}</p>
        <p>{t('shows.bulk.dateHelp')}</p>
        {/* A row too long for a narrow screen wraps, indented, rather than scroll sideways: the
            keyboard can't scroll what it can't focus */}
        <pre
          mix={css({
            marginTop: '0.75rem',
            borderRadius: '0.375rem',
            backgroundColor: 'var(--neutral-100)',
            padding: '0.75rem',
            ...text.xs,
            lineHeight: '1.25rem',
            whiteSpace: 'pre-wrap',
            overflowWrap: 'anywhere',
            '& span': { display: 'block', paddingLeft: '2ch', textIndent: '-2ch' },
          })}
        >
          {exampleCsv.split('\n').map((row) => (
            <span>{row}</span>
          ))}
        </pre>
      </div>
      {errors.length > 0 && (
        <Alert>
          <p mix={css({ fontWeight: 600 })}>{t('shows.bulk.errors')}</p>
          <ul mix={css({ marginTop: '0.25rem', listStyleType: 'disc', paddingLeft: '1.25rem' })}>
            {errors.map(({ line, message }) => (
              <li>{line ? t('shows.bulk.lineError', { line, message }) : message}</li>
            ))}
          </ul>
        </Alert>
      )}
      <form method="post">
        <label
          for="bulk-shows"
          mix={css({
            marginBottom: '0.25rem',
            display: 'block',
            ...text.sm,
            letterSpacing: '0.025em',
            color: 'var(--gray-700)',
          })}
        >
          {t('shows.bulk.csv')}
        </label>
        <textarea
          id="bulk-shows"
          name="csv"
          rows={14}
          required
          spellcheck={false}
          value={result?.csv ?? ''}
          mix={css(
            merge(input, {
              width: '100%',
              maxWidth: '42rem',
              fontFamily: 'var(--font-mono)',
              ...text.sm,
            })
          )}
        />
        <div mix={css({ marginTop: '0.75rem' })}>
          <button type="submit" mix={saveButton}>
            {t('shows.bulk.submit')}
          </button>
        </div>
      </form>
    </>
  );
}

export const showsBulk = createController(shows.bulk, {
  middleware: [sameOrigin(), requireAdmin()],
  actions: {
    index(context) {
      const t = getAdminT();
      return renderAdminPage(context, bulkPage(t), {
        title: t('shows.bulk.heading'),
      });
    },

    // Comes back to the form with its errors, or goes to the list, which says what was imported
    async action(context) {
      const t = getAdminT();
      const formData = await context.request.formData();
      const result = await importShows({ gql: context.admin.gql, formData });
      if (isRedirect(result)) {
        return backTo(result);
      }
      return renderAdminPage(context, bulkPage(t, result), {
        title: t('shows.bulk.heading'),
        status: 422,
      });
    },
  },
});
