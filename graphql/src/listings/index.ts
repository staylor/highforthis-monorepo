import { calendarDate, SITE_TIME_ZONE } from '@highforthis/shared/time';

import { aegListings } from './aeg.ts';
import { isPublicHttpsUrl } from './http.ts';
import { isTicketmasterUrl, ticketmasterListings } from './ticketmaster.ts';
import type { Listing, ListingSource } from './types.ts';

export { matchListing } from './match.ts';

function byDate(a: Listing, b: Listing) {
  // listings without a date yet go last
  const dateA = a.localDate ?? '9999';
  const dateB = b.localDate ?? '9999';
  return dateA.localeCompare(dateB) || (a.localTime ?? '').localeCompare(b.localTime ?? '');
}

// Upcoming shows on a venue's listings page: a Bowery Presents/AEG venue page or feed,
// or a ticketmaster.com venue page
export async function getListings(listingsUrl: string) {
  if (!isPublicHttpsUrl(listingsUrl)) {
    throw new Error(`${listingsUrl} isn't a public HTTPS URL.`);
  }
  const url = new URL(listingsUrl);
  const source: ListingSource = isTicketmasterUrl(url) ? 'ticketmaster' : 'aeg';
  const listings =
    source === 'ticketmaster' ? await ticketmasterListings(url) : await aegListings(url);
  const now = Date.now();

  return {
    source,
    listings: listings
      .filter(
        ({ localDate, timeZone }) =>
          !localDate || localDate >= calendarDate(now, timeZone ?? SITE_TIME_ZONE).toString()
      )
      .sort(byDate),
  };
}
