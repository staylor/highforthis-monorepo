import { clientEntry, css, on, ref, type Handle } from 'remix/component';

import { colorTransition, text } from '#/ui/public/styles.ts';

import { Icon } from './icon.tsx';
import { wideInput } from './styles.ts';

// Enter adds what's typed as a tag, each tag has a button to remove it, and the form submits
// them as hidden inputs sharing a name.

interface TagsInputProps {
  name: string;
  tags: { label: string; value: string }[];
  placeholder: string;
  /** Translated "Remove {{tag}}", each remove button's label. */
  removeLabel: string;
}

const tagStyle = css({
  float: 'left',
  marginRight: '0.375rem',
  maxWidth: '100%',
  cursor: 'default',
  overflow: 'hidden',
  ...text.sm,
  textOverflow: 'ellipsis',
});

const removeButton = css({
  float: 'left',
  marginRight: '0.125rem',
  display: 'flex',
  width: '1.25rem',
  height: '1.25rem',
  cursor: 'pointer',
  alignItems: 'center',
  justifyContent: 'center',
  borderRadius: '9999px',
  color: 'var(--dark)',
  ...colorTransition,
  '&:hover': { backgroundColor: 'var(--neutral-200)' },
});

function tagKey(value: string) {
  return /^slug:/i.test(value) ? 'slug:' + value.slice(5).trim() : 'name:' + value.toLowerCase();
}

function sameTags(a: TagsInputProps['tags'], b: TagsInputProps['tags']) {
  return (
    a.length === b.length &&
    a.every((tag, i) => tag.label === b[i].label && tag.value === b[i].value)
  );
}

export const TagsInput = clientEntry(
  import.meta.url,
  function TagsInput(handle: Handle<TagsInputProps>) {
    let tags: TagsInputProps['tags'] | null = null;
    let savedProps = handle.props.tags;
    const current = () => (tags ??= [...handle.props.tags]);
    let field: HTMLInputElement | undefined;

    return () => {
      // Client navigation keeps this entry across saves. When the server brings a different set of
      // tags (such as canonical labels and slug: values after a save), adopt them without wiping
      // unsaved edits on renders that repeat the previous props.
      if (!sameTags(handle.props.tags, savedProps)) {
        savedProps = handle.props.tags;
        tags = [...handle.props.tags];
      }
      const { name, placeholder, removeLabel } = handle.props;
      return (
        <>
          <input
            type="text"
            placeholder={placeholder}
            aria-label={placeholder}
            mix={[
              wideInput,
              ref((node: HTMLInputElement) => (field = node)),
              on('keydown', (event) => {
                if (event.key !== 'Enter') {
                  return;
                }
                // Enter adds a tag instead of submitting the form, once IME composition is done
                event.preventDefault();
                if (event.isComposing || event.keyCode === 229) {
                  return;
                }
                const input = event.currentTarget;
                const tag = input.value.trim();
                const key = tagKey(tag);
                if (
                  tag &&
                  !current().some(
                    ({ value, label }) => tagKey(value) === key || tagKey(label) === key
                  )
                ) {
                  tags = [...current(), { label: tag, value: tag }];
                  handle.update();
                }
                input.value = '';
              }),
            ]}
          />
          <div mix={css({ marginBlock: '0.375rem', overflow: 'auto', ...text.xs })}>
            {current().map((tag) => (
              <div key={tag.value} mix={tagStyle}>
                <input type="hidden" name={name} value={tag.value} />
                <button
                  type="button"
                  aria-label={removeLabel.replace('{{tag}}', tag.label)}
                  mix={[
                    removeButton,
                    on('click', async () => {
                      tags = current().filter((other) => other !== tag);
                      // The button goes with its tag, so the keyboard goes back to the field
                      await handle.update();
                      field?.focus();
                    }),
                  ]}
                >
                  <Icon name="close" size="0.875rem" />
                </button>{' '}
                {tag.label}
              </div>
            ))}
          </div>
        </>
      );
    };
  }
);
