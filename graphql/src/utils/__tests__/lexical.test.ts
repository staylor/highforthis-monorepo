import { describe, expect, it } from 'vitest';

import { extractText } from '../lexical.ts';

const text = (value: string) => ({ type: 'text', text: value });

describe('extractText', () => {
  it('reads each block’s text, and the titles of the albums the post references', () => {
    const editorState = {
      root: {
        type: 'root',
        children: [
          { type: 'album', albumId: '12', artistName: 'Alice', name: 'Glow' },
          { type: 'paragraph', children: [text('My favorite '), text('closer.')] },
          // saved before albums kept their titles
          { type: 'album', albumId: '34' },
          { type: 'heading', children: [text('Also')] },
        ],
      },
    };

    expect(extractText(editorState)).toBe('Alice – Glow\nMy favorite closer.\nAlso');
  });
});
