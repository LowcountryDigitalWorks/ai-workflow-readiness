// SPDX-License-Identifier: Apache-2.0

export const COPY_MARKDOWN_SUCCESS = 'Copied Markdown summary to clipboard.';

export const COPY_MARKDOWN_FALLBACK = 'Clipboard is unavailable in this browser. Use Download Markdown instead.';

/** Writes text with the clipboard API and always reports a status. Nothing is stored. */
export function copyText(
  text: string,
  write: ((value: string) => Promise<void>) | undefined,
  report: (message: string) => void,
): void {
  if (typeof write !== 'function') {
    report(COPY_MARKDOWN_FALLBACK);
    return;
  }
  void write(text).then(() => {
    report(COPY_MARKDOWN_SUCCESS);
  }, () => {
    report(COPY_MARKDOWN_FALLBACK);
  });
}
