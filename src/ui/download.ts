// SPDX-License-Identifier: Apache-2.0

import { el } from './dom';

/** In-memory file download. The blob URL is revoked after the click. Nothing is stored. */
export function downloadText(filename: string, mime: string, body: string): void {
  const blob = new Blob([body], { type: mime });
  const url = URL.createObjectURL(blob);
  const anchor = el('a', {
    className: 'download-anchor',
    attrs: { href: url, download: filename, 'aria-hidden': 'true', tabindex: '-1' },
  });
  document.body.append(anchor);
  anchor.click();
  window.setTimeout(() => {
    anchor.remove();
    URL.revokeObjectURL(url);
  }, 1500);
}
