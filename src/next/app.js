// /next/ : 同じ頼みを、michiyuki の新しい飛び方で見る試しのページ。舞台も旅も、ふだんと同じ。違うのは軌道だけ。
import { stage } from '../stage.js';
import { withCoda } from '../coda.js';
import { journey } from '../journey.js';
import { tongue } from '../ask.js';
import { pick } from '../words.js';
import { follow } from './follow.js';
const $ = (id) => document.getElementById(id), en = pick(new URLSearchParams(location.search).get('lang') ?? tongue(location.hash), navigator.language) === 'en';
const label = (same) => { $('back').textContent = en ? (same ? 'Trial: same flight for this route. Back to tobe' : 'Trial flight. See the current one') : same ? '試し: この道は今と同じ飛び方です。tobe に戻る' : '試しの飛び方です。今の飛び方で見る'; };
$('back').href = `./${location.search}${location.hash}`; label(false);
const trip = async (...a) => {
  const t = await withCoda(journey)(...a);
  return t.stop ? t : { ...t, path: (flight, line, ground, o) => { const made = follow(flight, line, ground, { ...o, size: [innerWidth, innerHeight] }); label(made.way === 'same'); return made; } };
};
stage(trip);
