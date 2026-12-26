// つなぐ: リンクの頼みを読み、舞台で飛ばす。
import { stage } from './stage.js';
import { withCoda } from './coda.js';
import { journey } from './journey.js';
import { follow } from './follow.js';
const trip = async (...a) => { const t = await withCoda(journey)(...a, [innerWidth, innerHeight]); return t.stop ? t : { ...t, path: (flight, line, ground, o) => follow(flight, line, ground, { ...o, size: [innerWidth, innerHeight] }) }; };
stage(trip);
