// Whether projects open as ELI5: the default, until someone picks Full details.
import { load } from '../../../store.js';

export const KEY = 'bento.eli5';
export const wanted = () => load(KEY, true);
