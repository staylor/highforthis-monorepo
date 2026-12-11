import { css, type Handle, type RemixNode } from 'remix/component';

import { PER_PAGE } from '#/lib/admin/list-variables.ts';
import { cropFor, uploadUrl } from '#/ui/public/media.ts';
import { merge, sm, text, type Styles } from '#/ui/public/styles.ts';

import { getAdmin } from './context.tsx';
import { documentLoad } from './links.ts';
import { Message } from './message.tsx';
import { AutoSubmitSelect } from './public/auto-submit-select.tsx';
import { ConfirmButton } from './public/confirm-button.tsx';
import { InlineToggle } from './public/inline-toggle.tsx';
import { SelectAll } from './public/select-all.tsx';
import {
  button,
  checkbox,
  table,
  tableScroller,
  toolbarSelect,
  wideInput,
} from './public/styles.ts';

// Works as plain HTML: each row's checkbox belongs to the bulk actions form through the `form`
// attribute, search is a GET form, and paging is links.

interface Column {
  label?: string;
  /** Styles for the column's cells, such as its width. */
  styles?: Styles;
  render: (node: any) => RemixNode;
}

interface Connection {
  count?: number | null;
  edges: { node: { id: string } }[];
  pageInfo: { hasNextPage?: boolean | null };
}

const BULK_FORM = 'bulk-actions';
const cell = { padding: '0.5rem 0.625rem', ...text.sm, textAlign: 'left' } satisfies Styles;
const plainButton = css(button());
const underlineOnHover = css({ '&:hover': { textDecoration: 'underline' } });
const toolbar = {
  clear: 'both',
  marginBlock: '0.375rem',
  display: 'flex',
  flexWrap: 'wrap',
  gap: '0.5rem',
} satisfies Styles;
const row = css({ display: 'flex', alignItems: 'center', gap: '0.5rem' });

const rowTitle = css({
  marginBottom: '0.25rem',
  display: 'block',
  ...text.sm,
  fontWeight: 700,
  overflowWrap: 'break-word',
});

interface TitleCellProps {
  /** The row's edit page, which its title and Edit link go to. */
  href: string;
  title?: string | null;
  subtitle?: string | null;
  /** Its page on the site. */
  viewHref?: string;
  /**
   * Given the row's ID, a delete button that posts it with intent=delete, once the browser has
   * asked whether to. A column about something else, such as a show's venue, leaves the ID out.
   */
  id?: string;
}

/** A row's title, over links to edit and view it, and a delete button. */
export function TitleCell(handle: Handle<TitleCellProps>) {
  return () => {
    const { t } = getAdmin(handle);
    const { href, title, subtitle, viewHref, id } = handle.props;
    const actions: RemixNode[] = [
      <a mix={underlineOnHover} href={href}>
        {t('table.edit')}
      </a>,
    ];
    if (viewHref) {
      actions.push(
        <a mix={underlineOnHover} href={viewHref} data-rmx-document={documentLoad(viewHref)}>
          {t('table.view')}
        </a>
      );
    }
    if (id) {
      actions.push(
        <form method="post" mix={css({ display: 'inline' })}>
          <input type="hidden" name="intent" value="delete" />
          <input type="hidden" name="ids" value={id} />
          <ConfirmButton label={t('table.delete')} confirm={t('table.deleteConfirm')} inline />
        </form>
      );
    }
    return (
      <>
        <strong mix={rowTitle}>
          <a href={href}>{title || t('table.noTitle')}</a>
          {subtitle && (
            <>
              <br />
              <span mix={css({ ...text.xs, fontWeight: 400 })}>{subtitle}</span>
            </>
          )}
        </strong>
        <div mix={css(text.sm)}>
          {actions.flatMap((action, i) => (i === 0 ? [action] : [' | ', action]))}
        </div>
      </>
    );
  };
}

interface Picture {
  destination: string;
  crops?: readonly ({ fileName: string; width: number } | null)[] | null;
}

const thumbnail = css({ width: '4rem' });

/** A row's picture: the smallest of an upload's crops, or nothing when it has none. */
export function Thumbnail(handle: Handle<{ upload?: Picture | null }>) {
  return () => {
    const { upload } = handle.props;
    const crops = (upload?.crops ?? []).filter((crop) => crop !== null);
    if (!upload || crops.length === 0) {
      return null;
    }
    const { fileName } = cropFor({ fileName: '', crops }, 0);
    return <img mix={thumbnail} src={uploadUrl(upload.destination, fileName)} alt="" />;
  };
}

/**
 * A column of boxes that each save a field of their row as soon as they change, which the list's
 * action does with `listAction`'s flags. `rowName` says which row a box is for.
 */
export function toggleColumn<Row extends { id: string }>(
  field: keyof Row & string,
  label: string,
  rowName: (row: Row) => string
): Column {
  return {
    label,
    styles: { textAlign: 'center' },
    render: (row: Row) => (
      <InlineToggle
        name={field}
        id={row.id}
        checked={Boolean(row[field])}
        label={`${label}: ${rowName(row)}`}
      />
    ),
  };
}

// What a list's GET forms leave out when they keep the page's other query parameters: the page
// number, since a new search or filter starts again from the first page, and the messages a
// redirect showed.
const notKept = new Set([
  'page',
  'added',
  'artistsCreated',
  'deleted',
  'deleteFailed',
  'deleteRefused',
  'imported',
  'message',
  'venuesCreated',
]);

/** Hidden inputs for the page's query parameters other than `name`, so a GET form keeps them. */
function KeptParams(handle: Handle<{ name: string }>) {
  return () => {
    const { url } = getAdmin(handle);
    return [...url.searchParams]
      .filter(([key]) => key !== handle.props.name && !notKept.has(key))
      .map(([key, value]) => <input type="hidden" name={key} value={value} />);
  };
}

/**
 * The search box above a list: a GET form, so searching starts again from the first page. It
 * keeps the list's filters.
 */
export function Search(handle: Handle<{ placeholder: string }>) {
  return () => {
    const { url } = getAdmin(handle);
    return (
      // Navigation keeps what's typed in a box it keeps. Keyed by the query, the box is a new one
      // whenever the list's search, filters or page change, and says what the list is showing.
      <form
        method="get"
        data-rmx-key={url.search}
        mix={css({
          marginBottom: '0.5rem',
          width: '100%',
          [sm]: { float: 'right', width: '16rem' },
        })}
      >
        <KeptParams name="search" />
        <input
          type="search"
          name="search"
          value={url.searchParams.get('search') ?? ''}
          placeholder={handle.props.placeholder}
          aria-label={handle.props.placeholder}
          mix={wideInput}
        />
      </form>
    );
  };
}

interface ListFilterProps {
  /** The query parameter it sets, such as `year`. */
  name: string;
  /** The empty choice, which removes the filter. */
  placeholder: string;
  choices: { label: string; value: string }[];
}

/**
 * A filter beside a list's bulk actions, such as the videos' year: a GET form that keeps the
 * search and starts again from the first page. It submits as soon as it changes, or with Apply
 * without JavaScript.
 */
export function ListFilter(handle: Handle<ListFilterProps>) {
  return () => {
    const { t, url } = getAdmin(handle);
    const { name, placeholder, choices } = handle.props;
    return (
      <form method="get" mix={row}>
        <KeptParams name={name} />
        <AutoSubmitSelect
          name={name}
          value={url.searchParams.get(name) ?? ''}
          placeholder={placeholder}
          hint={t('table.filterHint')}
          choices={choices}
        />
        <noscript>
          <button type="submit" mix={plainButton}>
            {t('table.apply')}
          </button>
        </noscript>
      </form>
    );
  };
}

const pageStep = {
  marginInline: '0.125rem',
  display: 'inline-block',
  borderRadius: '0.25rem',
  border: '1px solid var(--detail)',
  padding: '0.125rem 0.375rem 0.25rem',
  fontSize: '1rem',
  lineHeight: 1,
  fontWeight: 400,
  textAlign: 'center',
  userSelect: 'none',
} satisfies Styles;

const disabledStep = css({ ...pageStep, backgroundColor: 'var(--neutral-50)' });

const linkStep = css({
  ...pageStep,
  backgroundColor: '#fff',
  color: 'var(--dark)',
  textDecoration: 'none',
  '&:hover': { backgroundColor: 'var(--detail)', color: '#000' },
});

const pageCount = css({
  marginInline: '0.25rem',
  display: 'inline-block',
  paddingInline: '0.5rem',
  textAlign: 'center',
  fontWeight: 400,
  userSelect: 'none',
});

function Pagination(handle: Handle<{ connection: Connection; perPage: number; top?: boolean }>) {
  return () => {
    const { t, url } = getAdmin(handle);
    const { connection, perPage } = handle.props;
    const total = connection.count ?? 0;
    const pages = total > 0 ? Math.ceil(total / perPage) : 0;
    const firstPage = pages === 0 ? 0 : 1;
    const page = url.searchParams.get('page');
    const currentPage = page ? Number(page) : firstPage;
    const paginated = currentPage > 1;
    const previousPage = paginated ? Math.max(currentPage - 1, 1) : null;
    const nextPage =
      currentPage !== pages && connection.pageInfo.hasNextPage ? currentPage + 1 : null;

    const href = (to: number) => {
      const params = new URLSearchParams(url.searchParams);
      for (const key of notKept) {
        params.delete(key);
      }
      if (to > 1) {
        params.set('page', String(to));
      }
      const query = params.toString();
      return query ? `${url.pathname}?${query}` : url.pathname;
    };
    // An arrow says nothing to a screen reader, so a link says where it goes, and an arrow with
    // nowhere to go is left out
    const step = (to: number | null, arrow: string, label: string) =>
      to === null ? (
        <span aria-hidden="true" mix={disabledStep}>
          {arrow}
        </span>
      ) : (
        <a href={href(to)} aria-label={label} mix={linkStep}>
          {arrow}
        </a>
      );
    const count = (text: string) => <strong mix={pageCount}>{text}</strong>;

    return (
      <nav
        aria-label={handle.props.top ? t('pagination.label') : t('pagination.labelBelow')}
        mix={css({
          ...text.sm,
          userSelect: 'none',
          textAlign: handle.props.top ? 'right' : undefined,
        })}
      >
        {count(t('pagination.items', { count: total }))}
        {step(paginated ? 1 : null, '«', t('pagination.first'))}
        {step(previousPage, '‹', t('pagination.previous'))}
        {count(t('pagination.pages', { page: paginated ? currentPage : firstPage, pages }))}
        {step(nextPage, '›', t('pagination.next'))}
        {step(currentPage !== pages ? pages : null, '»', t('pagination.last'))}
      </nav>
    );
  };
}

export interface ListTableProps {
  connection?: Connection | null;
  columns: Column[];
  deletable?: boolean;
  filters?: RemixNode;
  perPage?: number;
  /** What to call a row, for its checkbox. A row's title or name, unless this says otherwise. */
  rowName?: (node: any) => string | null | undefined;
  /** Why GraphQL turns down deleting some rows, such as a venue's shows, for so many rows. */
  refused?: (count: number) => string;
}

const titleOrName = (node: { id: string; title?: string | null; name?: string | null }) =>
  node.title || node.name;

export function ListTable(handle: Handle<ListTableProps>) {
  return () => {
    const { t } = getAdmin(handle);
    const { connection, columns, deletable = true, filters, perPage = PER_PAGE } = handle.props;
    const { rowName = titleOrName } = handle.props;
    const { refused = (count: number) => t('table.deleteRefused', { count }) } = handle.props;
    const failedMessage = (
      <>
        <Message param="deleteFailed" text={(count) => t('table.deleteFailed', { count })} />
        <Message param="deleteRefused" text={refused} />
      </>
    );

    if (!connection?.edges.length) {
      // The filters stay, so a filter that matches nothing can be changed
      return (
        <>
          {failedMessage}
          {filters && <section mix={css(toolbar)}>{filters}</section>}
          <p mix={css({ marginBlock: '2.5rem' })}>{t('table.noItems')}</p>
        </>
      );
    }

    // Navigation keeps the elements it can, with what's ticked and chosen in them, and pairs rows
    // by where they are. After a delete the rows that moved up would come ticked, with Delete
    // still chosen. Keyed by their rows, the table and the bulk actions stay only while the rows
    // do, as when a delete is refused, and other rows start with nothing ticked or chosen.
    const rows = connection.edges.map(({ node }) => node.id).join(' ');

    // The column labels, above the rows and again below them, each with a box that selects every
    // row. They take a column's width but stay left-aligned. The ones above head the columns. The
    // ones below are for the eye, and so is a column without a label: plain cells in bold, since a
    // screen reader would say a second heading for each cell, or an empty one.
    const headerRow = (border: Styles, heads: boolean) => {
      const styles = { ...cell, fontWeight: 700, ...border } satisfies Styles;
      return (
        <tr>
          <td mix={css({ ...styles, width: '2.25rem' })}>
            {deletable ? <SelectAll label={t('table.selectAll')} /> : null}
          </td>
          {columns.map((column) =>
            heads && column.label ? (
              <th scope="col" mix={css(merge(column.styles, styles))}>
                {column.label}
              </th>
            ) : (
              <td mix={css(merge(column.styles, styles))}>{column.label}</td>
            )
          )}
        </tr>
      );
    };

    return (
      <>
        {failedMessage}
        <section mix={css({ ...toolbar, alignItems: 'center' })}>
          <div
            mix={css({
              display: 'flex',
              flexGrow: 1,
              flexWrap: 'wrap',
              alignItems: 'center',
              gap: '0.5rem',
            })}
          >
            {deletable && (
              // The chosen action is the form's intent, so Apply with none chosen does nothing
              <form id={BULK_FORM} method="post" data-rmx-key={rows} mix={row}>
                <select name="intent" aria-label={t('table.bulkActions')} mix={css(toolbarSelect)}>
                  <option value="">{t('table.bulkActions')}</option>
                  <option value="delete">{t('table.delete')}</option>
                </select>
                <button type="submit" mix={plainButton}>
                  {t('table.apply')}
                </button>
              </form>
            )}
            {filters}
          </div>
          <Pagination connection={connection} perPage={perPage} top />
        </section>
        {/* horizontal scroll instead of unreadable columns on narrow screens */}
        <div mix={tableScroller}>
          <table data-rmx-key={rows} mix={table}>
            <thead>{headerRow({ borderBottom: '1px solid var(--detail)' }, true)}</thead>
            <tbody>
              {connection.edges.map(({ node }) => {
                const name = rowName(node);
                return (
                  <tr mix={css({ '&:nth-child(even)': { backgroundColor: 'var(--neutral-50)' } })}>
                    <td mix={css({ ...cell, verticalAlign: 'top' })}>
                      {deletable && (
                        <input
                          type="checkbox"
                          name="ids"
                          value={node.id}
                          form={BULK_FORM}
                          aria-label={name ? t('table.selectRow', { name }) : t('table.select')}
                          mix={checkbox}
                        />
                      )}
                    </td>
                    {columns.map((column) => (
                      <td
                        mix={css(
                          merge(
                            {
                              padding: '0.5rem 0.625rem',
                              verticalAlign: 'top',
                              ...text.sm,
                              overflowWrap: 'break-word',
                            },
                            column.styles
                          )
                        )}
                      >
                        {column.render(node)}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
            <tfoot>{headerRow({ borderTop: '1px solid var(--detail)' }, false)}</tfoot>
          </table>
        </div>
        <section mix={css({ marginBlock: '1rem', display: 'flex', justifyContent: 'flex-end' })}>
          <Pagination connection={connection} perPage={perPage} />
        </section>
      </>
    );
  };
}
