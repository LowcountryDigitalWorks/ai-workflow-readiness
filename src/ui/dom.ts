// SPDX-License-Identifier: Apache-2.0

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  options: {
    className?: string;
    text?: string;
    attrs?: Record<string, string>;
  } = {},
  ...children: Array<Node | string>
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (options.className) node.className = options.className;
  if (options.text !== undefined) node.textContent = options.text;
  if (options.attrs) {
    for (const [key, value] of Object.entries(options.attrs)) {
      node.setAttribute(key, value);
    }
  }
  for (const child of children) node.append(child);
  return node;
}

const SVG_NS = 'http://www.w3.org/2000/svg';

/** SVG node. Presentation stays in classes. Do not set a style attribute. */
export function svg(
  tag: string,
  options: {
    className?: string;
    text?: string;
    attrs?: Record<string, string>;
  } = {},
  ...children: Array<Node | string>
): SVGElement {
  const node = document.createElementNS(SVG_NS, tag);
  if (options.className) node.setAttribute('class', options.className);
  if (options.text !== undefined) node.textContent = options.text;
  if (options.attrs) {
    for (const [key, value] of Object.entries(options.attrs)) {
      if (key.toLowerCase() === 'style') continue;
      node.setAttribute(key, value);
    }
  }
  for (const child of children) node.append(child);
  return node;
}
