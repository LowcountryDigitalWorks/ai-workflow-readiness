// SPDX-License-Identifier: Apache-2.0

import { rubric } from './rubric/load';
import { scenarios } from './scenarios/scenarios';
import { mount } from './ui/app';

const root = document.querySelector('#app');
if (!(root instanceof HTMLElement)) {
  throw new Error('Missing #app');
}

mount(root, rubric, scenarios);
