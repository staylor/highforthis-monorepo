import { on } from 'remix/component';

/**
 * For a <select> that acts as soon as a choice is made, by going to a page or submitting its
 * form. Where arrow keys change a closed menu's choice at each press, as on Windows, acting on
 * every change would stop the keyboard at the choice next to the current one. So a change that
 * comes with a key press waits for Enter, or for the keyboard to leave the menu.
 */
export function onChoice(act: (select: HTMLSelectElement) => void) {
  let keyAt = -Infinity;
  let waiting = false;
  const finish = (select: HTMLSelectElement) => {
    waiting = false;
    act(select);
  };

  return [
    on<HTMLSelectElement, 'keydown'>('keydown', (event) => {
      if (event.key !== 'Enter') {
        keyAt = event.timeStamp;
        return;
      }
      // Enter in an open menu makes the choice, and the change that follows acts on it
      keyAt = -Infinity;
      if (waiting) {
        finish(event.currentTarget);
      }
    }),
    on<HTMLSelectElement, 'change'>('change', (event) => {
      // An open menu takes longer than this to choose from, however it was opened
      if (event.timeStamp - keyAt < 100) {
        waiting = true;
      } else {
        finish(event.currentTarget);
      }
    }),
    on<HTMLSelectElement, 'blur'>('blur', (event) => {
      if (waiting) {
        finish(event.currentTarget);
      }
    }),
  ];
}
