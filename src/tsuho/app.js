// /tsuho/ : 開くと、いちばん新しい気象通報の中を飛ぶ。
import { stage } from '../stage.js';
import { trip } from './trip.js';
stage(trip, { only: 'ja' }); // 原稿が日本語なので、端末の言語によらず日本語で出す
