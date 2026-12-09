// SPDX-License-Identifier: Apache-2.0

import raw from './rubric.v1.json' with { type: 'json' };
import { validateRubric } from './validate';

const result = validateRubric(raw);
if (!result.ok) {
  throw new Error(`Rubric v1 is invalid: ${result.errors.join('; ')}`);
}

export const rubric = result.rubric;
