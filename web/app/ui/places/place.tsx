import { css, type Handle } from 'remix/component';

import { EstablishmentType } from '#/types/graphql.ts';
import type { AppValue } from '#/ui/app-context.tsx';

interface About {
  type: EstablishmentType;
  cuisine: { name: string } | null;
  neighborhood: { name: string } | null;
}

/** What a place is, and where: "Restaurant · Pizza · Williamsburg" */
export const aboutPlace = ({ type, cuisine, neighborhood }: About, t: AppValue['t']) =>
  [
    type === EstablishmentType.Bar ? t('places.bar') : t('places.restaurant'),
    cuisine?.name,
    neighborhood?.name,
  ]
    .filter(Boolean)
    .join(' · ');

const picture = css({
  flex: 'none',
  display: 'grid',
  placeItems: 'center',
  width: '3rem',
  height: '3rem',
  borderRadius: '50%',
  backgroundColor: 'light-dark(var(--neutral-100), rgb(255 255 255 / 0.08))',
  fontSize: '1.5rem',
  lineHeight: 1,
});

/** What a place serves, as an emoji, which needs no download */
export function PlacePicture(handle: Handle<{ emoji: string }>) {
  return () => (
    <span aria-hidden="true" mix={picture}>
      {handle.props.emoji}
    </span>
  );
}
