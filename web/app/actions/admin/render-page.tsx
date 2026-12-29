import type { RemixNode } from 'remix/component';
import { createRedirectResponse } from 'remix/response/redirect';

import { SHOW_PAGE } from '#/actions/public/resolve-frame.ts';
import { loadRootData, titleTemplate } from '#/actions/render-page.tsx';
import {
  isRedirect,
  type FlagArgs,
  type FormArgs,
  type RedirectResult,
  type SaveFailure,
} from '#/lib/admin/forms.ts';
import { PER_PAGE } from '#/lib/admin/list-variables.ts';
import type { GraphQLClient } from '#/lib/graphql.ts';
import { getAdminT } from '#/lib/i18n.ts';
import type { AppContext } from '#/router.ts';
import { routes } from '#/routes.ts';
import { AdminForm, type AdminFormProps } from '#/ui/admin/form.tsx';
import { ListTable, Search, type ListTableProps } from '#/ui/admin/list-table.tsx';
import { Message } from '#/ui/admin/message.tsx';
import { HeaderAdd, Heading } from '#/ui/admin/page.tsx';

import { AdminDocument } from './document.tsx';

interface AdminPageOptions {
  title?: string;
  status?: number;
  /** Leaves out the nav, for signing in. */
  bare?: boolean;
}

// What rendering needs from a request's context. Admin controllers' contexts also carry
// `context.admin`, which keeps them from being an `AppContext`.
export type AdminPageContext = Pick<AppContext, 'gql' | 'nonce' | 'request' | 'render' | 'url'>;

/** The same, for a page that loads its data as the signed-in admin. */
export type AdminContext = AdminPageContext & { admin: { gql: GraphQLClient } };

/** The same, for an edit page, whose route has the ID of what it edits. */
export type AdminEditContext = AdminContext & { params: { id: string } };

export async function renderAdminPage(
  context: AdminPageContext,
  page: RemixNode,
  options: AdminPageOptions = {}
) {
  const { siteSettings } = await loadRootData(context);
  const t = getAdminT();
  const admin = {
    t,
    url: context.url,
    siteUrl: siteSettings?.siteUrl || '/',
  };
  const title = titleTemplate(
    options.title ? t('admin.titleOf', { title: options.title }) : t('admin.title'),
    siteSettings
  );
  // A page that says the server failed is still this page, with what went wrong on it and what
  // was entered: a save that GraphQL failed. Remix's navigation turns such an answer away unless
  // it's told that the page is the one to show.
  const headers = new Headers({ 'Cache-Control': 'no-store' });
  if (options.status !== undefined && options.status >= 500) headers.set(SHOW_PAGE, '1');
  return context.render(
    <AdminDocument admin={admin} title={title} bare={options.bare} nonce={context.nonce}>
      {page}
    </AdminDocument>,
    { status: options.status, headers }
  );
}

/** The page for an artist, a post or the like that isn't there to edit. */
export function renderAdminNotFound(context: AdminPageContext) {
  return renderAdminPage(context, <Heading>{getAdminT()('table.noItems')}</Heading>, {
    status: 404,
  });
}

/** Goes where a save or a delete said to, as a GET. */
export const backTo = ({ redirectTo }: RedirectResult) => createRedirectResponse(redirectTo, 303);

/** Back to the list a form was posted from, as it was: its page, search and filters. */
const backToList = (url: URL) => createRedirectResponse(`${url.pathname}${url.search}`, 303);

/**
 * For a list's page past its last, as deleting every row on the last page leaves, the last page,
 * with the rest of the query, such as the message the delete left. Nothing for any other page.
 */
export function pastLastPage(
  url: URL,
  connection: { count?: number | null; edges: unknown[] } | null | undefined
) {
  const page = Number(url.searchParams.get('page'));
  const last = Math.ceil((connection?.count ?? 0) / PER_PAGE);
  if (!connection || connection.edges.length > 0 || !(last < page)) {
    return undefined;
  }
  const query = new URLSearchParams(url.searchParams);
  if (last > 1) {
    query.set('page', String(last));
  } else {
    query.delete('page');
  }
  return createRedirectResponse(query.size ? `${url.pathname}?${query}` : url.pathname, 303);
}

/**
 * An add or edit page's actions: the form, and its post, which goes where the save says or shows
 * the form again with what was entered. The save gets the form with the route's params, such as
 * an edit page's `id`.
 */
export function formActions<Context extends AdminContext & { params: object }>(
  page: (context: Context, failure?: SaveFailure) => Promise<Response>,
  save: (args: FormArgs & Context['params']) => Promise<RedirectResult | SaveFailure>
) {
  return {
    index: (context: Context) => page(context),
    async action(context: Context) {
      const formData = await context.request.formData();
      const result = await save({
        ...context.params,
        gql: context.admin.gql,
        formData,
        url: context.url,
      });
      return isRedirect(result) ? backTo(result) : page(context, result);
    },
  };
}

/**
 * A list page's post. The row and bulk delete forms post intent=delete, and a row's boxes post the
 * field they save as the intent, with fetch, which only needs to hear whether it saved. Apply with
 * no action chosen posts an empty intent and just comes back to the list.
 */
export function listAction(
  remove: (args: FormArgs) => Promise<RedirectResult>,
  toggles?: { flags: readonly string[]; save: (args: FlagArgs) => Promise<boolean> }
) {
  return async (context: AdminContext) => {
    const formData = await context.request.formData();
    const intent = formData.get('intent');
    const { gql } = context.admin;
    if (intent === 'delete') {
      return backTo(await remove({ gql, formData, url: context.url }));
    }
    const flag = toggles?.flags.find((name) => name === intent);
    if (toggles && flag) {
      const saved = await toggles.save({ gql, formData, flag });
      return new Response(null, { status: saved ? 204 : 500 });
    }
    return backToList(context.url);
  };
}

const admin = routes.admin;

// The sections with a list and add and edit pages, by the prefix of their strings in the admin's
// strings: `<section>.heading`, `.add`, `.all`, `.edit`, `.update` and the rest. Media's add page is
// its upload page, and videos come from YouTube, so they have none.
const sections = {
  artists: { list: admin.artists.list.index.href(), add: admin.artists.add.index.href() },
  cuisines: {
    list: admin.establishments.cuisines.list.index.href(),
    add: admin.establishments.cuisines.add.index.href(),
  },
  establishments: {
    list: admin.establishments.list.index.href(),
    add: admin.establishments.add.index.href(),
  },
  media: { list: admin.media.list.index.href(), add: admin.media.upload.href() },
  neighborhoods: {
    list: admin.establishments.neighborhoods.list.index.href(),
    add: admin.establishments.neighborhoods.add.index.href(),
  },
  podcasts: { list: admin.podcasts.list.index.href(), add: admin.podcasts.add.index.href() },
  posts: { list: admin.posts.list.index.href(), add: admin.posts.add.index.href() },
  shows: { list: admin.shows.list.index.href(), add: admin.shows.add.index.href() },
  users: { list: admin.users.list.index.href(), add: admin.users.add.index.href() },
  venues: { list: admin.venues.list.index.href(), add: admin.venues.add.index.href() },
  videos: { list: admin.videos.list.index.href(), add: undefined },
};

export type AdminSection = keyof typeof sections;

interface ListPageOptions extends ListTableProps {
  /** More links beside the add page's, such as the shows' bulk add. */
  links?: RemixNode;
  /** More notices beside the delete's, such as how many shows a bulk add added. */
  messages?: RemixNode;
}

/**
 * A section's list: its heading with a link to its add page, what a delete left, the search and
 * the table. A page past the last, as deleting every row on the last page leaves, goes to the last
 * instead.
 */
export async function renderListPage(
  context: AdminPageContext,
  section: AdminSection,
  { links, messages, ...table }: ListPageOptions
) {
  const lastPage = pastLastPage(context.url, table.connection);
  if (lastPage) {
    return lastPage;
  }
  const t = getAdminT();
  const { add } = sections[section];
  const heading = t(`${section}.heading`);
  return renderAdminPage(
    context,
    <>
      <Heading>{heading}</Heading>
      {add && <HeaderAdd href={add} label={t(`${section}.add`)} />}
      {links && <> {links}</>}
      <Message param="deleted" text={(count) => t(`${section}.deleted`, { count })} />
      {messages}
      <Search placeholder={t(`${section}.search`)} />
      <ListTable {...table} />
    </>,
    { title: heading }
  );
}

interface FormPageOptions extends Omit<AdminFormProps, 'buttonLabel'> {
  /** More links beside the section's, such as one to the artist's public page. */
  links?: RemixNode;
}

/**
 * A section's add or edit page: its heading, links to the section's list and, from an edit page,
 * to add another, then the form, which says "Add" or "Update". An edit page also says the last
 * save worked, unless the one after it failed, which the form shows again with what was entered.
 */
function renderFormPage(
  context: AdminPageContext,
  section: AdminSection,
  edit: boolean,
  { links, ...form }: FormPageOptions
) {
  const t = getAdminT();
  const { list, add } = sections[section];
  const heading = t(edit ? `${section}.edit` : `${section}.add`);
  return renderAdminPage(
    context,
    <>
      <Heading>{heading}</Heading>
      <HeaderAdd href={list} label={t(`${section}.all`)} />
      {edit && add && (
        <>
          {' '}
          <HeaderAdd href={add} label={t(`${section}.add`)} />
        </>
      )}
      {links}
      {edit && <Message text={t(`${section}.updated`)} hidden={Boolean(form.failure)} />}
      <AdminForm {...form} buttonLabel={edit ? t(`${section}.update`) : heading} />
    </>,
    { title: heading, status: form.failure?.status }
  );
}

/** A section's add page. */
export const renderAddPage = (
  context: AdminPageContext,
  section: AdminSection,
  options: FormPageOptions
) => renderFormPage(context, section, false, options);

/** A section's edit page. */
export const renderEditPage = (
  context: AdminPageContext,
  section: AdminSection,
  options: FormPageOptions
) => renderFormPage(context, section, true, options);
