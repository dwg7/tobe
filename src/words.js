// 画面の言葉。?lang=en か、端末の言語で選ぶ。
const WORDS = {
  ja: { make: '自分のツアーを頼む', flying: '止める', paused: '続ける', ended: 'もう一度見る', waiting: '飛ぶ', night: ['地図', '夜の色の地図に切り替える'], day: ['写真', '空中写真に切り替える'], again: '電波のよい所で、もう一度開いてください。', ground: '標高を取れませんでした。', map: '地図を取れませんでした。', unsafe: 'この道は、安全に飛べません。', review: '見どころの高さか、秒数を見直してください。', broke: '飛べませんでした。' },
  en: { make: 'Make your own', flying: 'Pause', paused: 'Resume', ended: 'Watch again', waiting: 'Fly', night: ['Map', 'Switch to the night map'], day: ['Photo', 'Switch to aerial photographs'], again: 'Please open this page again on a better connection.', ground: 'The elevation data could not be loaded.', map: 'The map could not be loaded.', unsafe: 'This route cannot be flown safely.', review: 'Please change the heights or the seconds.', broke: 'The flight could not start.' },
};
export const pick = (asked, spoken) => (WORDS[asked] ? asked : /^ja/.test(spoken) ? 'ja' : 'en');
export const words = (lang) => WORDS[lang];
