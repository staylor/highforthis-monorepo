import { clientEntry, css, on, type Handle } from 'remix/component';

import { merge, srOnly, text } from '#/ui/public/styles.ts';

import { input, pinkLink } from './styles.ts';

// Each file uploads to /upload with its progress, then links to its edit page. Web adds the
// admin's token on the way to GraphQL, since the browser can't read the session cookie. How each
// upload ends is also said, for a screen reader, which the progress bar's going says nothing to.

interface MediaUploaderProps {
  /** An upload's edit page, with {id} where its ID goes. */
  editHref: string;
  /** `uploaded` has {name} where the file's name goes. */
  labels: {
    dropFiles: string;
    chooseFiles: string;
    edit: string;
    failed: string;
    uploaded: string;
  };
}

interface Upload {
  name: string;
  /** How much has been sent, out of 100. */
  progress: number;
  id?: string;
  failed?: boolean;
}

// Pink on gray. The reset's borders take the browser's own look off a progress bar, so its track
// and its fill are colored here, by the names each browser gives them.
const progressBar = css({
  display: 'block',
  width: '100%',
  height: '0.375rem',
  appearance: 'none',
  overflow: 'hidden',
  borderRadius: '9999px',
  backgroundColor: 'var(--gray-200)',
  '&::-webkit-progress-bar': { backgroundColor: 'var(--gray-200)' },
  '&::-webkit-progress-value': { backgroundColor: 'var(--pink)' },
  '&::-moz-progress-bar': { backgroundColor: 'var(--pink)' },
});

export const MediaUploader = clientEntry(
  import.meta.url,
  function MediaUploader(handle: Handle<MediaUploaderProps>) {
    const uploads = new Map<string, Upload>();
    // how the last upload to finish ended
    let outcome = '';

    function upload(file: File) {
      const key = `${file.name}${file.size}${file.lastModified}`;
      const current: Upload = { name: file.name, progress: 0.1 };
      uploads.set(key, current);
      handle.update();

      const fail = () => {
        current.failed = true;
        outcome = `${file.name} ${handle.props.labels.failed}`;
      };

      const formData = new FormData();
      formData.append('uploads', file);
      const xhr = new XMLHttpRequest();
      const abort = () => xhr.abort();
      handle.signal.addEventListener('abort', abort, { once: true });
      xhr.open('POST', '/upload');
      xhr.upload.addEventListener('progress', (event) => {
        if (handle.signal.aborted) {
          return;
        }
        if (event.lengthComputable) {
          current.progress = Math.floor((event.loaded / event.total) * 100);
          handle.update();
        }
      });
      xhr.addEventListener('load', () => {
        handle.signal.removeEventListener('abort', abort);
        if (handle.signal.aborted) {
          return;
        }
        try {
          const ids: unknown = JSON.parse(xhr.responseText);
          if (xhr.status >= 400 || !Array.isArray(ids) || typeof ids[0] !== 'string') {
            throw new Error(`The upload got ${xhr.status}`);
          }
          current.id = ids[0];
          current.progress = 100;
          outcome = handle.props.labels.uploaded.replace('{name}', file.name);
        } catch (error) {
          fail();
          console.error(error);
        }
        handle.update();
      });
      xhr.addEventListener('error', () => {
        handle.signal.removeEventListener('abort', abort);
        if (handle.signal.aborted) {
          return;
        }
        fail();
        handle.update();
      });
      xhr.send(formData);
    }

    return () => {
      const { labels, editHref } = handle.props;
      return (
        <>
          <div
            mix={[
              css({
                marginBlock: '1.25rem',
                display: 'block',
                height: '12.5rem',
                width: '100%',
                maxWidth: '37.5rem',
                border: '4px dashed var(--dark)',
              }),
              on('dragover', (event) => event.preventDefault()),
              on('drop', (event) => {
                event.preventDefault();
                for (const file of event.dataTransfer?.files ?? []) {
                  upload(file);
                }
              }),
            ]}
          >
            <p
              mix={css({
                marginInline: 'auto',
                marginTop: '4rem',
                padding: '0.25rem 1.25rem',
                textAlign: 'center',
                ...text.xl,
              })}
            >
              {labels.dropFiles}
            </p>
          </div>
          <label
            mix={css({
              marginBottom: '1.25rem',
              display: 'block',
              maxWidth: '37.5rem',
              ...text.sm,
            })}
          >
            <span
              mix={css({
                marginBottom: '0.25rem',
                display: 'block',
                letterSpacing: '0.025em',
                color: 'var(--gray-700)',
              })}
            >
              {labels.chooseFiles}
            </span>
            <input
              type="file"
              multiple
              mix={[
                css(merge(input, { width: '100%', padding: '0.25rem' })),
                on('change', (event) => {
                  const field = event.currentTarget;
                  for (const file of field.files ?? []) {
                    upload(file);
                  }
                  field.value = '';
                }),
              ]}
            />
          </label>
          {[...uploads.entries()].map(([key, item]) => (
            <div
              mix={css({
                marginBlock: '0.625rem',
                height: '1.875rem',
                width: '100%',
                maxWidth: '37.5rem',
                ...text.sm,
              })}
              key={key}
            >
              <div>
                {item.name}{' '}
                {item.id && (
                  <a mix={pinkLink} href={editHref.replace('{id}', item.id)}>
                    {labels.edit}
                  </a>
                )}
                {item.failed && <span mix={css({ color: 'var(--red-700)' })}>{labels.failed}</span>}
              </div>
              {/* The upload's progress, under its name until it ends */}
              {!item.id && !item.failed && (
                <progress
                  max={100}
                  value={item.progress}
                  aria-label={item.name}
                  mix={progressBar}
                />
              )}
            </div>
          ))}
          <p role="status" mix={srOnly}>
            {outcome}
          </p>
        </>
      );
    };
  }
);
