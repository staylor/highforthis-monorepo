// The venue listings table's picks. They run in a browser (`pnpm test:browser`), since a box's
// checked state and what its form submits are the browser's. Client navigation keeps the table's
// client entry and gives it the next page's listings, as rendering the root again does here.
import * as assert from 'remix/assert';
import { render } from 'remix/component/test';
import { describe, it, type TestContext } from 'remix/test';

import { ListingsForm, type ListingRow } from './listings-form.tsx';

const listing = (sourceId: string, fields: Partial<ListingRow> = {}): ListingRow => ({
  sourceId,
  day: 'Sat, 8/15/26',
  time: '8:00 PM',
  artists: `Headliner ${sourceId}`,
  listed: `Headliner ${sourceId}`,
  support: [],
  pills: [],
  canAdd: true,
  tickets: { text: 'Tickets', href: null },
  showHref: null,
  dateChanged: false,
  selectLabel: `Select ${sourceId}`,
  artistsLabel: `Artists for ${sourceId}`,
  ...fields,
});

/** A listing that's been added: it links to its show and can't be picked. */
const added = (sourceId: string) =>
  listing(sourceId, { canAdd: false, showHref: `/admin/show/${sourceId}` });

const addLabels = ['Add Shows', 'Add 1 Show', 'Add 2 Shows', 'Add 3 Shows'];

/** The table as the page renders it, with a button label for each number of shows to pick. */
function page(listings: ListingRow[], venueId = 'beacon') {
  const addable = listings.filter(({ canAdd }) => canAdd).length;
  return (
    <ListingsForm
      venueId={venueId}
      listings={listings}
      summary={`${listings.length} upcoming`}
      labels={{
        hideAdded: 'Hide added',
        add: addLabels.slice(0, addable + 1),
        empty: 'No upcoming shows are listed.',
        date: 'Date',
        artists: 'Artists',
        tickets: 'Tickets',
        inYourData: 'In your data',
        added: '✓ Added',
        dateChanged: 'The date changed after it was added',
        addSupport: '+ {{names}}',
      }}
    />
  );
}

function renderListings(t: TestContext, listings: ListingRow[], venueId = 'beacon') {
  const view = render(page(listings, venueId));
  t.after(view.cleanup);
  const box = (sourceId: string) =>
    view.$(`input[name="selected"][value="${sourceId}"]`) as HTMLInputElement;
  const artists = (sourceId: string) =>
    view.$(`input[name="artists-${sourceId}"]`) as HTMLInputElement;
  return {
    box,
    artists,
    button: () => view.$('button[type="submit"]') as HTMLButtonElement,
    /** The shows the form would add. */
    submitted: () => new FormData(view.$('form') as HTMLFormElement).getAll('selected'),
    // A click, as a person makes it, which changes the box and fires its change event
    pick: (sourceId: string) => view.act(() => box(sourceId).click()),
    type: (sourceId: string, value: string) =>
      view.act(() => {
        const input = artists(sourceId);
        input.value = value;
        input.dispatchEvent(new Event('input', { bubbles: true }));
      }),
    /** The next page's listings, in the table that's already there. */
    navigate: (next: ListingRow[], nextVenue = venueId) =>
      view.act(() => view.root.render(page(next, nextVenue))),
  };
}

const beaconTheatre = () => [listing('b1'), listing('b2'), listing('b3')];
const brooklynSteel = () => [listing('s1'), listing('s2'), listing('s3')];

describe('ListingsForm', () => {
  it('says how many shows are picked, and adds those', async (t) => {
    const { button, submitted, pick } = renderListings(t, beaconTheatre());
    assert.equal(button().textContent, 'Add Shows');
    assert.equal(button().disabled, true);

    await pick('b1');
    await pick('b3');
    assert.equal(button().textContent, 'Add 2 Shows');
    assert.equal(button().disabled, false);
    assert.deepEqual(submitted(), ['b1', 'b3']);

    await pick('b1');
    assert.equal(button().textContent, 'Add 1 Show');
    assert.deepEqual(submitted(), ['b3']);
  });

  it('has nothing picked once the picked shows have been added', async (t) => {
    const { box, button, submitted, pick, navigate } = renderListings(t, beaconTheatre());
    await pick('b1');
    await pick('b2');

    // The page the add comes back to: the same listings, two of them now shows
    await navigate([added('b1'), added('b2'), listing('b3')]);
    assert.equal(button().textContent, 'Add Shows');
    assert.equal(button().disabled, true);
    assert.equal(box('b1').checked, false);
    assert.equal(box('b2').checked, false);
    assert.deepEqual(submitted(), []);
  });

  it("counts only the next venue's picks after shows were added from the last one", async (t) => {
    const { button, submitted, pick, navigate } = renderListings(t, beaconTheatre());
    await pick('b1');
    await pick('b2');
    await navigate([added('b1'), added('b2'), listing('b3')]);

    await navigate(brooklynSteel(), 'brooklyn-steel');
    assert.equal(button().textContent, 'Add Shows');
    await pick('s1');
    assert.equal(button().textContent, 'Add 1 Show');
    assert.deepEqual(submitted(), ['s1']);
  });

  it('forgets the picks and the artists typed for a venue that was left', async (t) => {
    const { box, artists, button, pick, type, navigate } = renderListings(t, beaconTheatre());
    await pick('b1');
    await type('b2', 'Wilco; Spoon');

    await navigate(brooklynSteel(), 'brooklyn-steel');
    assert.equal(button().textContent, 'Add Shows');

    await navigate(beaconTheatre(), 'beacon');
    assert.equal(box('b1').checked, false);
    assert.equal(artists('b2').value, 'Headliner b2');
    assert.equal(button().textContent, 'Add Shows');
  });

  it('starts over at another venue even when a listing shares a source ID', async (t) => {
    const { box, artists, button, pick, type, navigate } = renderListings(t, beaconTheatre());
    await pick('b1');
    await type('b1', 'Wilco; Spoon');

    await navigate([listing('b1'), listing('s2')], 'brooklyn-steel');
    assert.equal(box('b1').checked, false);
    assert.equal(artists('b1').value, 'Headliner b1');
    assert.equal(button().textContent, 'Add Shows');
  });

  it('keeps the picks and the artists typed when the same listings come back', async (t) => {
    const { box, artists, button, submitted, pick, type, navigate } = renderListings(
      t,
      beaconTheatre()
    );
    await pick('b1');
    await type('b1', 'Wilco; Spoon');

    // As after an add that failed, which shows the page again to try once more
    await navigate(beaconTheatre());
    assert.equal(box('b1').checked, true);
    assert.equal(artists('b1').value, 'Wilco; Spoon');
    assert.equal(button().textContent, 'Add 1 Show');
    assert.deepEqual(submitted(), ['b1']);
  });
});
