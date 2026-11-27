import { panes, notify, run } from 'herdr';
import { routeLink } from './lib/link-routing.js';

export function handleLink(click) { return routeLink(click, {panes, notify, run}); }
