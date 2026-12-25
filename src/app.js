// つなぐ: リンクの頼みを読み、舞台で飛ばす。
import { stage } from './stage.js';
import { withCoda } from './coda.js';
import { journey } from './journey.js';
stage(withCoda(journey));
