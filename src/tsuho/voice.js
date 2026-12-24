// 声: ブラウザに備わった音声合成で読む(何を読むかも、画面も知らない)。はじめは消してある。人がボタンを押すまで、音は出ない。
const SLOW = 1.0;                                           // 読む速さ
export function voice() {
  const synth = globalThis.speechSynthesis; let on = false, now = null, pace = 1; // pace: 見込みの長さに対して、この端末の声がどれだけ長いか
  const done = new Set(), clock = () => performance.now() / 1000;
  const pick = () => { const ja = (synth?.getVoices() ?? []).filter((v) => /^ja/i.test(v.lang.replace('_', '-'))); return ja.find((v) => /premium|enhanced|拡張|プレミアム/i.test(v.name)) ?? ja.find((v) => v.default) ?? ja.find((v) => v.localService) ?? ja[0]; };
  pick(); // 声の一覧は、一度聞くと用意される
  const hush = () => { const was = now; now = null; if (was && !was.over) synth.cancel(); };
  function say(key, text, need) {
    hush(); const u = new SpeechSynthesisUtterance(text), me = { key, need: need * pace, asked: clock(), began: null, over: false, u }; now = me; // u を持っておかないと、終わりの知らせが来ないブラウザがある
    u.lang = 'ja-JP'; u.rate = SLOW; const v = pick(); if (v) u.voice = v;
    u.onstart = () => { me.began ??= clock(); };
    u.onend = () => { if (now !== me) return; me.over = true; done.add(key); if (me.began && need > 2) pace = Math.min(2, Math.max(0.5, 0.5 * pace + (0.5 * (clock() - me.began)) / need)); };
    u.onerror = (e) => { if (now === me) { me.over = true; done.add(key); if (e.error !== 'interrupted' && e.error !== 'canceled') console.warn('voice', e.error); } };
    synth.speak(u);
  }
  return {
    /** 日本語で読めるか。一覧がまだ空なら、読めるものとして試す。 */
    able: () => !!synth && (!synth.getVoices().length || !!pick()),
    get on() { return on; },
    set(v) { on = v; if (!on) hush(); },
    say, hush, done, again: () => done.clear(),
    /** その一行の進み。{ part: 0から1, left: 残りの秒 }。読んでいなければ null。 */
    at(key) {
      if (!on) return null; if (done.has(key)) return { part: 1, left: 0 }; if (now?.key !== key) return null;
      const t = clock(); if (now.began === null) { if (t - now.asked > 4) { done.add(key); return { part: 1, left: 0 }; } return { part: 0, left: now.need }; } // 4秒待っても始まらなければ、あきらめて進む
      const spent = t - now.began; if (spent > now.need * 1.8 + 3) { done.add(key); return { part: 1, left: 0 }; } // 終わりの知らせが来なくても、止まったままにしない
      return { part: Math.min(0.97, spent / now.need), left: Math.max(0.4, now.need - spent) };
    },
  };
}
