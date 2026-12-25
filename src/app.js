// つなぐ: リンクの頼みを読み、舞台で飛ばす。
import { stage } from './stage.js';
import { withCoda } from './coda.js';
import { journey } from './journey.js';
stage(/[?&]coda\b/.test(location.search) ? withCoda(journey) : journey); // ?coda: 飛び終えた後に、地球儀まで引く結び(案)
