// Whether projects open as ELI5. Until someone picks: yes for the ones with a story written for them, and the page with
// everything for any other (usually somebody's own).
import { written } from '../../../atlas/eli5.js';
import { load } from '../../../store.js';

export const KEY = 'bento.eli5';
export const wanted = () => load(KEY, true);
/** @param {string | null} full */
export const wantedFor = (full) => load(KEY, null) ?? written(full);
