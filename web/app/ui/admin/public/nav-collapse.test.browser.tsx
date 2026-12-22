import * as assert from 'remix/assert';
import { render } from 'remix/component/test';
import { describe, it, type TestContext } from 'remix/test';

import { AdminProvider, type AdminValue } from '#/ui/admin/context.tsx';
import { AdminShell } from '#/ui/admin/shell.tsx';

const translate: AdminValue['t'] = (key: string) => key.split('.')[0];

function renderShell(t: TestContext, initialPath = '/admin/post') {
  const viewport = window.frameElement as HTMLIFrameElement | null;
  const originalWidth = viewport?.width ?? '';
  const originalHeight = viewport?.height ?? '';
  if (viewport) {
    viewport.width = '1280';
    viewport.height = '800';
  }
  delete document.documentElement.dataset.nav;
  localStorage.removeItem('adminNavCollapsed');

  const admin: AdminValue = {
    t: translate,
    url: new URL(initialPath, 'http://localhost'),
    siteUrl: 'http://localhost/',
  };

  const tree = () => (
    <AdminProvider value={admin}>
      <AdminShell />
    </AdminProvider>
  );

  const view = render(tree());
  t.after(() => {
    delete document.documentElement.dataset.nav;
    localStorage.removeItem('adminNavCollapsed');
    if (viewport) {
      viewport.width = originalWidth;
      viewport.height = originalHeight;
    }
    view.cleanup();
  });

  const aside = () => view.$('aside') as HTMLElement;
  const sectionLink = (href: string) =>
    aside().querySelector(`a[href="${href}"]`) as HTMLAnchorElement;
  const section = (href: string) => sectionLink(href).closest('[data-section]') as HTMLElement;
  const pageList = (href: string) => section(href).querySelector('ul') as HTMLUListElement;
  const wait = (ms: number) => view.act(() => new Promise((resolve) => setTimeout(resolve, ms)));

  const pointer =
    (type: 'pointerover' | 'pointerout') =>
    (target: Element, relatedTarget: EventTarget | null = null, pointerType = 'mouse') =>
      target.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerType, relatedTarget }));

  return {
    view,
    aside,
    sectionLink,
    section,
    pageList,
    collapseButton: () => aside().querySelector('button[aria-expanded]') as HTMLButtonElement,
    wait,
    pointerEnter: pointer('pointerover'),
    pointerLeave: pointer('pointerout'),
    navigate(pathname: string) {
      admin.url = new URL(pathname, 'http://localhost');
      return view.act(() => view.root.render(tree()));
    },
  };
}

describe('AdminShell sidebar sub-item popovers', () => {
  it('reveals an inactive section’s sub-items as a popover on hover while keeping the active section inline', async (t) => {
    const { sectionLink, pageList, pointerEnter, pointerLeave, wait } = renderShell(
      t,
      '/admin/post'
    );

    // Active section (Posts) shows sub-items inline, not as a popover
    const postsList = pageList('/admin/post');
    assert.equal(postsList.hasAttribute('popover'), false);
    assert.equal(getComputedStyle(postsList).display, 'flex');

    await pointerEnter(sectionLink('/admin/post'));
    await wait(110);
    assert.equal(postsList.matches(':popover-open'), false);

    // Inactive section with sub-items (Shows) starts hidden and opens beside the sidebar on hover
    const showsLink = sectionLink('/admin/show');
    const showsList = pageList('/admin/show');
    assert.equal(showsList.getAttribute('popover'), 'auto');
    assert.equal(showsList.matches(':popover-open'), false);
    assert.equal(getComputedStyle(showsList).display, 'none');

    pointerEnter(showsLink);
    await wait(110);
    assert.equal(showsList.matches(':popover-open'), true);
    assert.equal(getComputedStyle(showsList).display, 'flex');

    const showsLabel = showsLink.querySelector('span') as HTMLElement;
    const labelBox = showsLabel.getBoundingClientRect();
    const triggerBox = showsLink.getBoundingClientRect();
    const popoverBox = showsList.getBoundingClientRect();
    assert.ok(
      popoverBox.left > labelBox.right && popoverBox.left < triggerBox.right,
      `expected popover (${popoverBox.left}) between label (${labelBox.right}) and row edge (${triggerBox.right})`
    );

    // Moving from the trigger into the popover keeps it open
    const bulkLink = showsList.querySelector('a[href="/admin/show/bulk"]') as HTMLAnchorElement;
    pointerLeave(showsLink, bulkLink);
    pointerEnter(bulkLink, showsLink);
    await wait(150);
    assert.equal(showsList.matches(':popover-open'), true);

    // Moving away from both the trigger and the popover closes it
    pointerLeave(bulkLink, document.body);
    await wait(150);
    assert.equal(showsList.matches(':popover-open'), false);

    // A bottom section's popover (Settings) flips upward when near the bottom of the viewport
    const viewport = window.frameElement as HTMLIFrameElement | null;
    if (viewport) {
      viewport.height = '580';
    }
    const settingsLink = sectionLink('/admin/settings/site');
    const settingsList = pageList('/admin/settings/site');
    settingsLink.scrollIntoView({ block: 'end' });
    pointerEnter(settingsLink);
    await wait(110);
    assert.equal(settingsList.matches(':popover-open'), true);
    assert.ok(
      settingsList.getBoundingClientRect().bottom <= window.innerHeight,
      'expected bottom section popover to stay within the viewport'
    );
  });

  it('keeps the open popover steady across a brief diagonal brush over a neighbor, and switches on a sustained hover', async (t) => {
    const { sectionLink, pageList, pointerEnter, pointerLeave, wait } = renderShell(
      t,
      '/admin/post'
    );

    const showsLink = sectionLink('/admin/show');
    const showsList = pageList('/admin/show');
    const podcastsLink = sectionLink('/admin/podcast');
    const podcastsList = pageList('/admin/podcast');

    pointerEnter(showsLink);
    await wait(110);
    assert.equal(showsList.matches(':popover-open'), true);

    // Briefly crossing Podcasts on a diagonal path into Shows's popover
    const bulkLink = showsList.querySelector('a[href="/admin/show/bulk"]') as HTMLAnchorElement;
    pointerLeave(showsLink, podcastsLink);
    pointerEnter(podcastsLink, showsLink);
    await wait(30);
    pointerLeave(podcastsLink, bulkLink);
    pointerEnter(bulkLink, podcastsLink);
    await wait(150);
    assert.equal(showsList.matches(':popover-open'), true);
    assert.equal(podcastsList.matches(':popover-open'), false);

    // Resting on Podcasts switches the open popover to Podcasts and closes Shows
    pointerLeave(bulkLink, podcastsLink);
    pointerEnter(podcastsLink, bulkLink);
    await wait(110);
    assert.equal(podcastsList.matches(':popover-open'), true);
    assert.equal(showsList.matches(':popover-open'), false);

    // Passing over a section without pages on the way out still closes it
    const videosLink = sectionLink('/admin/video');
    pointerLeave(podcastsLink, videosLink);
    pointerEnter(videosLink, podcastsLink);
    await wait(150);
    assert.equal(podcastsList.matches(':popover-open'), false);
  });

  it('ignores touch pointers and closes an open popover when a sub-item is clicked', async (t) => {
    const { view, sectionLink, pageList, pointerEnter, wait } = renderShell(t, '/admin/post');

    const mediaLink = sectionLink('/admin/media');
    const mediaList = pageList('/admin/media');

    pointerEnter(mediaLink, null, 'touch');
    await wait(110);
    assert.equal(mediaList.matches(':popover-open'), false);

    pointerEnter(mediaLink, null, 'mouse');
    await wait(110);
    assert.equal(mediaList.matches(':popover-open'), true);

    const uploadLink = mediaList.querySelector(
      'a[href="/admin/media/upload"]'
    ) as HTMLAnchorElement;
    uploadLink.addEventListener('click', (event) => event.preventDefault(), { once: true });
    // Modified click (e.g. Cmd-click for a new tab) keeps the hover popover open
    await view.act(() => {
      uploadLink.dispatchEvent(
        new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, metaKey: true })
      );
    });
    assert.equal(mediaList.matches(':popover-open'), true);

    uploadLink.addEventListener('click', (event) => event.preventDefault(), { once: true });
    await view.act(() => {
      uploadLink.dispatchEvent(
        new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 })
      );
    });
    assert.equal(mediaList.matches(':popover-open'), false);
  });

  it('turns the active section into a popover when collapsed and updates across navigation', async (t) => {
    const { view, sectionLink, pageList, collapseButton, pointerEnter, wait, navigate } =
      renderShell(t, '/admin/post');

    const postsLink = sectionLink('/admin/post');
    const postsList = pageList('/admin/post');
    const mediaList = pageList('/admin/media');

    // Collapse to the icon rail: even the active section becomes a popover on hover or focus
    await view.act(() => collapseButton().click());
    assert.equal(document.documentElement.dataset.nav, 'collapsed');
    assert.equal(postsList.getAttribute('popover'), 'auto');

    await view.act(() => {
      postsLink.focus();
      postsLink.dispatchEvent(new FocusEvent('focusin', { bubbles: true, relatedTarget: null }));
    });
    assert.equal(postsList.matches(':popover-open'), true);
    assert.ok(
      postsList.getBoundingClientRect().left >= postsLink.getBoundingClientRect().right,
      'expected collapsed rail popover outside the rail'
    );

    // Focus returning from inside the popover (as after Escape) does not re-open it
    const addPostLink = postsList.querySelector('a[href="/admin/post/add"]') as HTMLAnchorElement;
    await view.act(() => {
      postsList.hidePopover();
      postsLink.dispatchEvent(
        new FocusEvent('focusin', { bubbles: true, relatedTarget: addPostLink })
      );
    });
    assert.equal(postsList.matches(':popover-open'), false);

    // Expand again: the active section goes back inline without a popover
    await view.act(() => collapseButton().click());
    assert.equal(document.documentElement.dataset.nav, undefined);
    assert.equal(postsList.hasAttribute('popover'), false);
    assert.equal(getComputedStyle(postsList).display, 'flex');

    // Client navigation to Media makes Media inline and Posts a hoverable popover
    await navigate('/admin/media/upload');
    assert.equal(mediaList.hasAttribute('popover'), false);
    assert.equal(getComputedStyle(mediaList).display, 'flex');
    assert.equal(postsList.getAttribute('popover'), 'auto');

    pointerEnter(postsLink);
    await wait(110);
    assert.equal(postsList.matches(':popover-open'), true);
  });
});
