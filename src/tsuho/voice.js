// 声: ブラウザに備わった音声合成で読む(何を読むかも、画面も知らない)。はじめは消してある。人がボタンを押すまで、音は出ない。
const SLOW = 1.0;                                           // 読む速さ
const PLAY = /^(Eddy|Flo|Grandma|Grandpa|Reed|Rocko|Sandy|Shelley)\b/i, GOOD = /premium|enhanced|拡張|プレミアム|natural/i; // 遊びの声(アナウンスに向かない)と、質のよい声
/** 端末の声の一覧から、放送に向く日本語の声を選ぶ。 */
export function choose(voices) { const ja = voices.filter((v) => /^ja/i.test(v.lang.replace('_', '-'))), calm = ja.filter((v) => !PLAY.test(v.name)), list = calm.length ? calm : ja; return list.find((v) => GOOD.test(v.name)) ?? list.find((v) => v.default) ?? list.find((v) => v.localService) ?? list[0]; }
export function voice() {
  const synth = globalThis.speechSynthesis; let on = false, now = null, pace = 1; // pace: 見込みの長さに対して、この端末の声がどれだけ長いか
  const done = new Set(), mute = new Set(), clock = () => performance.now() / 1000;
  const pick = () => choose(synth?.getVoices() ?? []);
  pick(); // 声の一覧は、一度聞くと用意される
  const hush = () => { const was = now; now = null; if (was && !was.over) synth.cancel(); };
  function say(key, text, need, { rate = SLOW, volume = 1 } = {}) {
    hush(); const u = new SpeechSynthesisUtterance(text), me = { key, need: need * pace, asked: clock(), began: null, over: false, u }; now = me; // u を持っておかないと、終わりの知らせが来ないブラウザがある
    u.lang = 'ja-JP'; u.rate = rate; u.volume = volume; const v = pick(); if (v) u.voice = v;
    u.onstart = () => { me.began ??= clock(); };
    u.onend = () => { if (now !== me) return; me.over = true; done.add(key); if (!me.began && clock() - me.asked < 0.5) mute.add(key); if (me.began && need > 2) pace = Math.min(2, Math.max(0.5, 0.5 * pace + (0.5 * (clock() - me.began)) / need)); };
    u.onerror = (e) => { if (now === me) { me.over = true; done.add(key); mute.add(key); if (e.error !== 'interrupted' && e.error !== 'canceled') console.warn('voice', e.error); } };
    synth.speak(u);
  }
  return {
    /** 日本語で読めるか。一覧がまだ空なら、読めるものとして試す。 */
    able: () => !!synth && (!synth.getVoices().length || !!pick()),
    get on() { return on; },
    set(v) { on = v; if (!on) hush(); },
    say, hush, done, again: () => { done.clear(); mute.clear(); },
    /** その一行の進み。{ part: 0から1, left: 残りの秒 }。読んでいなければ null。声が出なかった行は part が null で、時刻に合わせて進む。 */
    at(key) {
      if (!on) return null; if (done.has(key)) return { part: mute.has(key) ? null : 1, left: 0 }; if (now?.key !== key) return null;
      const t = clock(); if (now.began === null) { if (t - now.asked > 4) { done.add(key); mute.add(key); return { part: null, left: 0 }; } return { part: 0, left: now.need }; } // 4秒待っても始まらなければ、あきらめて進む
      const spent = t - now.began; if (spent > now.need * 1.8 + 3) { done.add(key); return { part: 1, left: 0 }; } // 終わりの知らせが来なくても、止まったままにしない
      return { part: Math.min(0.97, spent / now.need), left: Math.max(0.4, now.need - spent) };
    },
  };
}
