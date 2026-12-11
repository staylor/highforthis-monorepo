import { clientEntry, ref, type Handle } from 'remix/component';

import { sentOnTo } from '#/actions/public/resolve-frame.ts';

import { wideInput } from './styles.ts';

function clearAfterSave(input: HTMLInputElement, signal: AbortSignal) {
  input.form?.addEventListener(
    'rmx:navigation',
    async (event) => {
      const submitted = event.formData?.get(input.name);
      if (!submitted) return;
      try {
        if ((await event.finished).aborted) return;
      } catch {
        return;
      }
      // Only a successful save redirects. A rejected edit can already have the previous save's
      // message in its URL. Keep any new password typed while this save was in flight as well.
      if (!signal.aborted && sentOnTo(event.formData) && input.value === submitted) {
        input.value = '';
      }
    },
    { signal }
  );
}

export const PasswordInput = clientEntry(
  import.meta.url,
  function PasswordInput(handle: Handle<{ id: string; name: string; autocomplete?: 'off' }>) {
    return () => <input type="password" {...handle.props} mix={[wideInput, ref(clearAfterSave)]} />;
  }
);
