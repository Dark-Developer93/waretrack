// Arabic. Keys are the English strings used in the source; values are the Arabic wording.
// A value can be a function of the variables when the wording depends on a number.
// Codes (TRK-2012, #SHP-78012, FL-02, WH-01), site names, carrier names and place names stay as they are.

import { shell } from './ar-shell';
import { play } from './ar-play';
import { tools } from './ar-tools';
import { answers } from './ar-answers';
import { career } from './ar-career';
import { ops } from './ar-ops';
import { trade } from './ar-trade';
import { team } from './ar-team';
import { prefs } from './ar-prefs';
import type { Dictionary } from './types';

export const ar: Dictionary = { ...shell, ...play, ...tools, ...answers, ...career, ...ops, ...trade, ...team, ...prefs };
