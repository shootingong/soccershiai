/**
 * 日本語音声実況（audio/voices-announcer/ の熱血アナウンサー音声を Web Audio API で優先再生
 * ＋ 未配置時のみ Web Speech API 非常用フォールバック）
 * ＋ 6シーン別プロシージャルBGM・効果音（Web Audio API）
 *
 * 【新しい実況音声を追加する手順】
 *   1. audio/voices-announcer/ に vo_〇〇.wav（または .mp3）を配置
 *   2. tools/scan-voices.ps1 を実行（announcer-manifest.js を自動更新）
 */
(function (root) {
  'use strict';

  const SoccerGame = (root.SoccerGame = root.SoccerGame || {});

  /**
   * 全実況セリフ定義（audio/voices/voice-catalog.json と1対1対応）
   * - id: 音声ファイル名（拡張子なし）
   * - text: 画面吹き出しに表示する字幕テキスト
   * - speak: Web Speech API フォールバック時の自然な読み上げ用テキスト
   * - style: 読み上げトーン（special / excited / pinch / normal / calm）
   */
  const VOICE_LINES = {
    kickoff: [
      { id: 'kickoff_01', style: 'excited', text: 'さあ、キックオフです！あつい しあいの スタートだ！', speak: 'さあ、キックオフです！あつい、しあいの、スタートだ！' },
      { id: 'kickoff_02', style: 'excited', text: 'ホイッスルが なりました！しあい スタートだー！', speak: 'ホイッスルが、なりました！しあい、スタートだー！' }
    ],
    secondHalf: [
      { id: 'second_half_01', style: 'excited', text: 'こうはん キックオフ！しょうぶは ここからだ！', speak: 'こうはん、キックオフ！しょうぶは、ここからだ！' },
      { id: 'second_half_02', style: 'excited', text: 'さあ こうはんスタート！ゴールを めざせー！', speak: 'さあ、こうはんスタート！ゴールを、めざせー！' }
    ],
    extraTime: [
      { id: 'extra_time_01', style: 'excited', text: 'なんと おなじ てん！えんちょうせんに とつにゅうです！', speak: 'なんと、おなじ、てん！えんちょうせんに、とつにゅうです！' },
      { id: 'extra_time_02', style: 'excited', text: 'けっちゃくが つかない！あつい えんちょうせんの スタートだ！', speak: 'けっちゃくが、つかない！あつい、えんちょうせんの、スタートだ！' }
    ],
    pkStart: [
      { id: 'pk_start_01', style: 'excited', text: 'うんめいの PKせん スタート！ドキドキだー！', speak: 'うんめいの、ピーケーせん、スタート！ドキドキだー！' },
      { id: 'pk_start_02', style: 'excited', text: 'しょうぶは PKせんへ！ドキドキの しゅんかんです！', speak: 'しょうぶは、ピーケーせんへ！ドキドキの、しゅんかんです！' }
    ],
    pass: [
      { id: 'pass_01', style: 'normal', text: 'ナイスパス！', speak: 'ナイス、パス！' },
      { id: 'pass_02', style: 'normal', text: 'おっと、うまい パスが つながった！', speak: 'おっと、うまいパスが、つながった！' },
      { id: 'pass_03', style: 'normal', text: 'いいぞ、みかたへ パスだ！', speak: 'いいぞ！みかたへ、パスだ！' },
      { id: 'pass_04', style: 'normal', text: 'テンポよく つないでいく！', speak: 'テンポよく、つないでいく！' }
    ],
    lobPass: [
      { id: 'lob_pass_01', style: 'excited', text: 'フワッと うきだまパス！いいところへ だしたー！', speak: 'フワッと、うきだまパス！いいところへ、だしたー！' }
    ],
    centering: [
      { id: 'centering_01', style: 'excited', text: 'ゴールまえへ ナイス センタリングだーっ！', speak: 'ゴールまえへ、ナイス、センタリングだーっ！' }
    ],
    passCombo: [
      { id: 'pass_combo_01', style: 'excited', text: 'おみごと！すごい パスコンボが つながったーっ！', speak: 'おみごと！すごい、パスコンボが、つながったーっ！' }
    ],
    freeKick: [
      { id: 'free_kick_01', style: 'excited', text: 'さあ、フリーキックだ！パスか シュートを ねらおう！', speak: 'さあ、フリーキックだ！パスか、シュートを、ねらおう！' }
    ],
    freeKickAway: [
      { id: 'free_kick_away_01', style: 'pinch', text: 'ピンチ！ライバルの フリーキックだ！しっかり まもろう！', speak: 'ピンチ！ライバルの、フリーキックだ！しっかり、まもろう！' }
    ],
    trapMiss: [
      { id: 'trap_miss_01', style: 'pinch', text: 'おっと、トラップミス！ボールが こぼれたー！', speak: 'おっと、トラップミス！ボールが、こぼれたー！' }
    ],
    cornerKickHome: [
      { id: 'corner_kick_home_01', style: 'excited', text: 'コーナーキックだ！ゴールまえへ チャンス！', speak: 'コーナーキックだ！ゴールまえへ、チャンス！' }
    ],
    cornerKickAway: [
      { id: 'corner_kick_away_01', style: 'pinch', text: 'ピンチ！ライバルの コーナーキックだ！', speak: 'ピンチ！ライバルの、コーナーキックだ！' }
    ],
    goalKickHome: [
      { id: 'goal_kick_home_01', style: 'normal', text: 'キミの ゴールキックから スタートだ！', speak: 'キミの、ゴールキックから、スタートだ！' }
    ],
    goalKickAway: [
      { id: 'goal_kick_away_01', style: 'normal', text: 'ライバルの ゴールキックで スタートです！', speak: 'ライバルの、ゴールキックで、スタートです！' }
    ],
    throwInHome: [
      { id: 'throw_in_home_01', style: 'excited', text: 'タッチラインを わった！キミの スローインだ！', speak: 'タッチラインを、わった！キミの、スローインだ！' }
    ],
    throwInAway: [
      { id: 'throw_in_away_01', style: 'normal', text: 'タッチラインを わった！ライバルの スローインです！', speak: 'タッチラインを、わった！ライバルの、スローインです！' }
    ],
    interceptHome: [
      { id: 'intercept_home_01', style: 'excited', text: 'ナイスカット！パスを うばったー！', speak: 'ナイス、カット！パスを、うばったー！' },
      { id: 'intercept_home_02', style: 'excited', text: 'みごとな パスカットだ！', speak: 'みごとな、パスカットだ！' }
    ],
    interceptAway: [
      { id: 'intercept_away_01', style: 'pinch', text: 'あーっと！パスを カットされた！', speak: 'あーっと！パスを、カットされた！' },
      { id: 'intercept_away_02', style: 'pinch', text: 'おっと、ライバルに よまれたか！', speak: 'おっと！ライバルに、よまれたか！' }
    ],
    slideStealHome: [
      { id: 'slide_steal_home_01', style: 'excited', text: 'ズバッと スライディング！みごとに ボールを うばったー！', speak: 'ズバッと、スライディング！みごとに、ボールを、うばったー！' },
      { id: 'slide_steal_home_02', style: 'excited', text: 'ナイス スライディング！ナイス ディフェンス！', speak: 'ナイス、スライディング！ナイス、ディフェンス！' }
    ],
    slideStealAway: [
      { id: 'slide_steal_away_01', style: 'pinch', text: 'あーっと！スライディングで うばわれた！', speak: 'あーっと！スライディングで、うばわれた！' },
      { id: 'slide_steal_away_02', style: 'pinch', text: 'くぅー、ライバルの タックルが きまった！', speak: 'くぅー！ライバルのタックルが、きまった！' }
    ],
    slideMiss: [
      { id: 'slide_miss_01', style: 'normal', text: 'おっと、かわされたー！', speak: 'おっと！かわされたー！' },
      { id: 'slide_miss_02', style: 'normal', text: 'スライディング からぶりだー！', speak: 'スライディング、からぶりだー！' }
    ],
    foul: [
      { id: 'foul_01', style: 'pinch', text: 'ピーッ！うしろからの スライディング！ファウルだー！', speak: 'ピーッ！うしろからの、スライディング！ファウルだー！' }
    ],
    foulPK: [
      { id: 'foul_pk_01', style: 'special', text: 'ピーッ！ゴールまえの ファウル！PKだーっ！', speak: 'ピーッ！ゴールまえの、ファウル！ピーケーだーっ！' }
    ],
    yellowCard: [
      { id: 'yellow_card_01', style: 'pinch', text: 'あーっと！イエローカードが でたー！きをつけて！', speak: 'あーっと！イエローカードが、でたー！きをつけて！' }
    ],
    redCard: [
      { id: 'red_card_01', style: 'special', text: 'なんと レッドカード！いっぱつ たいじょうだーっ！', speak: 'なんと、レッドカード！いっぱつ、たいじょうだーっ！' }
    ],
    secondYellow: [
      { id: 'second_yellow_01', style: 'special', text: 'イエローカード 2まいめ！たいじょうに なってしまったーっ！', speak: 'イエローカード、にまいめ！たいじょうに、なってしまったーっ！' }
    ],
    shootNormal: [
      { id: 'shoot_normal_01', style: 'excited', text: 'シュートだー！', speak: 'シュートだー！' },
      { id: 'shoot_normal_02', style: 'excited', text: 'おもいきって ねらったー！', speak: 'おもいきって、ねらったー！' },
      { id: 'shoot_normal_03', style: 'excited', text: 'ゴールへ シュート！きまるかー！？', speak: 'ゴールへ、シュート！きまるかー！？' }
    ],
    shootLong: [
      { id: 'shoot_long_01', style: 'excited', text: 'おおっと！ちょう ロングシュートだー！', speak: 'おおっと！ちょう、ロングシュートだー！' },
      { id: 'shoot_long_02', style: 'excited', text: 'とおくから ねらったー！', speak: 'とおくから、ねらったー！' }
    ],
    headerShot: [
      { id: 'header_shot_01', style: 'excited', text: 'ジャンピング ヘディングシュートだーっ！', speak: 'ジャンピング、ヘディングシュートだーっ！' }
    ],
    volleyShot: [
      { id: 'volley_shot_01', style: 'excited', text: 'ダイレクト ボレーシュートだーっ！', speak: 'ダイレクト、ボレーシュートだーっ！' }
    ],
    shootEnemy: [
      { id: 'shoot_enemy_01', style: 'pinch', text: 'あぶない！ライバルの シュートだ！キャッチしよう！', speak: 'あぶない！ライバルのシュートだ！キャッチしよう！' },
      { id: 'shoot_enemy_02', style: 'pinch', text: 'シュートが くるぞ！ボールを タップで キャッチだ！', speak: 'シュートが、くるぞ！ボールをタップで、キャッチだ！' }
    ],
    specialHome: [
      { id: 'special_home_01', style: 'special', text: 'きたーっ！ひっさつシュート はつどうだーっ！だれも とめられない！', speak: 'きたーっ！ひっさつシュート、はつどうだーっ！だれも、とめられない！' },
      { id: 'special_home_02', style: 'special', text: 'テンション まんたん！スーパー ひっさつシュートだーっ！', speak: 'テンション、まんたん！スーパー、ひっさつシュートだーっ！' }
    ],
    specialAway: [
      { id: 'special_away_01', style: 'pinch', text: 'うわーっ！ライバルの ひっさつシュートが きたーっ！', speak: 'うわーっ！ライバルの、ひっさつシュートが、きたーっ！' },
      { id: 'special_away_02', style: 'pinch', text: 'たいへんだ！ライバルが スーパーシュートを うったー！', speak: 'たいへんだ！ライバルが、スーパーシュートを、うったー！' }
    ],
    specialClash: [
      { id: 'vo_special_clash', style: 'pinch', text: 'うおおっ！キーパーが とめたー！でも ボールが まだ ブルブル！たえられるかーっ！？', speak: 'うおおっ！キーパーがとめたー！でもボールがまだブルブル！たえられるかーっ！？' }
    ],
    specialBreakthrough: [
      { id: 'vo_special_breakthrough', style: 'special', text: 'たえきれなーい！キーパーごと ふっとばして、ゴーーール！！', speak: 'たえきれなーい！キーパーごとふっとばして、ゴーーール！！' }
    ],
    specialMiracleSave: [
      { id: 'vo_special_miracle_save', style: 'special', text: 'とめたーっ！なんと ひっさつシュートを キャッチしたーっ！ミラクルセーブだーっ！', speak: 'とめたーっ！なんとひっさつシュートをキャッチしたーっ！ミラクルセーブだーっ！' }
    ],
    gkCatchHome: [
      { id: 'gk_catch_home_01', style: 'excited', text: 'ナイスキャッチ！スーパーセーブだー！', speak: 'ナイス、キャッチ！スーパーセーブだー！' },
      { id: 'gk_catch_home_02', style: 'excited', text: 'やったー！キーパーが しっかり とめた！', speak: 'やったー！キーパーが、しっかり、とめた！' }
    ],
    gkCatchAway: [
      { id: 'gk_catch_away_01', style: 'normal', text: 'おしい！あいて キーパーが ナイスセーブ！', speak: 'おしい！あいてキーパーが、ナイスセーブ！' },
      { id: 'gk_catch_away_02', style: 'normal', text: 'うーん、キーパーに とめられたー！', speak: 'うーん、キーパーに、とめられたー！' }
    ],
    gkThrow: [
      { id: 'gk_throw_01', style: 'normal', text: 'キーパー、すぐに みかたへ スロー！', speak: 'キーパー、すぐに、みかたへスロー！' },
      { id: 'gk_throw_02', style: 'normal', text: 'ナイススローで こうげき スタートだ！', speak: 'ナイススローで、こうげき、スタートだ！' }
    ],
    postHit: [
      { id: 'post_hit_01', style: 'excited', text: 'カーン！なんと ポストに はじかれたー！', speak: 'カーン！なんと、ポストに、はじかれたー！' },
      { id: 'post_hit_02', style: 'normal', text: 'おしい！あと ちょっとだったー！', speak: 'おしい！あと、ちょっとだったー！' }
    ],
    shotMiss: [
      { id: 'shot_miss_01', style: 'normal', text: 'おしいっ！シュートは ゴールの わくの そとだー！', speak: 'おしいっ！シュートは、ゴールの、わくの、そとだー！' },
      { id: 'shot_miss_02', style: 'normal', text: 'あーっと はずれた！ゴールの わくの そとだー！', speak: 'あーっと、はずれた！ゴールの、わくの、そとだー！' }
    ],
    goalHome: [
      { id: 'goal_home_01', style: 'special', text: 'ゴーーール！やったー！みごとに きまったーっ！', speak: 'ゴール！やったー！みごとに、きまったーっ！' },
      { id: 'goal_home_02', style: 'special', text: 'はいったーっ！スタジアムが だいかんせいだー！', speak: 'はいったーっ！スタジアムが、だいかんせいだー！' },
      { id: 'goal_home_03', style: 'special', text: 'スーパーゴーーール！すばらしい シュートだ！', speak: 'スーパーゴール！すばらしい、シュートだ！' }
    ],
    goalAway: [
      { id: 'goal_away_01', style: 'pinch', text: 'あーっと、きめられた！でも まだまだ これからだ！', speak: 'あーっと、きめられた！でも、まだまだ、これからだ！' },
      { id: 'goal_away_02', style: 'pinch', text: 'ゴールを きめられた！つぎの チャンスを ねらおう！', speak: 'ゴールを、きめられた！つぎのチャンスを、ねらおう！' }
    ],
    tensionFullHome: [
      { id: 'tension_full_home_01', style: 'excited', text: 'テンション まんたん！ひっさつシュートが うてるぞ！', speak: 'テンション、まんたん！ひっさつシュートが、うてるぞ！' }
    ],
    last10Sec: [
      { id: 'last_10sec_01', style: 'excited', text: 'のこり 10びょう！ラストスパートだーっ！', speak: 'のこり、じゅうびょう！ラストスパートだーっ！' }
    ],
    halftime: [
      { id: 'halftime_01', style: 'calm', text: 'ここで ぜんはん しゅうりょう！こうはんも がんばろう！', speak: 'ここで、ぜんはん、しゅうりょう！こうはんも、がんばろう！' }
    ],
    replay: [
      { id: 'replay_01', style: 'calm', text: 'もういちど リプレイで みてみよう！', speak: 'もういちど、リプレイで、みてみよう！' },
      { id: 'replay_02', style: 'calm', text: 'べつアングルからの リプレイです！', speak: 'べつアングルからの、リプレイです！' }
    ],
    pkGoalHome: [
      { id: 'pk_goal_home_01', style: 'special', text: 'きまったー！ナイス PKゴール！', speak: 'きまったー！ナイス、ピーケーゴール！' }
    ],
    pkMissHome: [
      { id: 'pk_miss_home_01', style: 'normal', text: 'あーっと、とめられた！つぎこそ きめるぞ！', speak: 'あーっと、とめられた！つぎこそ、きめるぞ！' }
    ],
    pkSaveHome: [
      { id: 'pk_save_home_01', style: 'special', text: 'とめたーっ！ビッグセーブだーっ！', speak: 'とめたーっ！ビッグセーブだーっ！' }
    ],
    pkGoalAway: [
      { id: 'pk_goal_away_01', style: 'pinch', text: 'きめられた！でも おちついて いこう！', speak: 'きめられた！でも、おちついて、いこう！' }
    ],
    win: [
      { id: 'win_01', style: 'special', text: 'しあい しゅうりょうーっ！やったー！キミの チームの だいしょうりだー！', speak: 'しあい、しゅうりょうーっ！やったー！キミのチームの、だいしょうりだー！' }
    ],
    lose: [
      { id: 'lose_01', style: 'calm', text: 'しあい しゅうりょう！おしかったー！つぎは ぜったいに かとう！', speak: 'しあい、しゅうりょう！おしかったー！つぎは、ぜったいに、かとう！' }
    ]
  };

  /** Web Speech API 用のスポーツ実況テンション別プリセット（少し速め＆やや高めで元気な抑揚） */
  const SPEECH_STYLE = {
    special: { rate: 1.18, pitch: 1.24 },
    excited: { rate: 1.16, pitch: 1.18 },
    pinch:   { rate: 1.21, pitch: 1.20 },
    normal:  { rate: 1.12, pitch: 1.12 },
    calm:    { rate: 1.05, pitch: 1.04 }
  };

  /**
   * 熱血アナウンサー実況マッピング（audio/voices-announcer/ の vo_*.mp3 / vo_*.wav に対応）
   * 全31スロットすべて感情豊かな音声ファイルを Web Audio API で低遅延再生（未配置時のみ Web Speech API）
   */
  const ANNOUNCER_MAP = {
    kickoff:         { id: 'vo_kickoff',        text: 'キックオフ！しあい スタートです！' },
    secondHalf:      { id: 'vo_second_half',    text: 'こうはん キックオフ！さあ しょうぶだー！' },
    extraTime:       { id: 'vo_extratime',      text: 'おなじ てん！えんちょうせんに とつにゅうです！' },
    pkStart:         { id: 'vo_pk',             text: 'PKせんで けっちゃくだー！' },
    pass:            { id: 'vo_pass',           text: 'ナイスパス！つながったー！' },
    lobPass:         { id: 'vo_lob_pass',       text: 'フワッと うきだまパス！いいところへ だしたー！' },
    centering:       { id: 'vo_centering',      text: 'ゴールまえへ ナイス センタリングだーっ！' },
    passCombo:       { id: 'vo_pass_combo',     text: 'おみごと！すごい パスコンボが つながったーっ！' },
    freeKick:        { id: 'vo_free_kick',          text: 'さあ、フリーキックだ！パスか シュートを ねらおう！' },
    freeKickAway:    { id: 'vo_free_kick_enemy',    text: 'ピンチ！ライバルの フリーキックだ！しっかり まもろう！' },
    trapMiss:        { id: 'vo_trap_miss',          text: 'おっと、トラップミス！ボールが こぼれたー！' },
    cornerKickHome:  { id: 'vo_corner_kick_player', text: 'コーナーキックだ！ゴールまえへ チャンス！' },
    cornerKickAway:  { id: 'vo_corner_kick_enemy',  text: 'ピンチ！ライバルの コーナーキックだ！' },
    goalKickHome:    { id: 'vo_goal_kick_player',   text: 'キミの ゴールキックから スタートだ！' },
    goalKickAway:    { id: 'vo_goal_kick_enemy',    text: 'ライバルの ゴールキックで スタートです！' },
    throwInHome:     { id: 'vo_throw_in_player',    text: 'タッチラインを わった！キミの スローインだ！' },
    throwInAway:     { id: 'vo_throw_in_enemy',     text: 'タッチラインを わった！ライバルの スローインです！' },
    interceptHome:   { id: 'vo_steal_player',   text: 'ナイス ディフェンス！ボールを うばったー！' },
    interceptAway:   { id: 'vo_steal_enemy',    text: 'あーっと！ボールを うばわれたー！' },
    slideStealHome:  { id: 'vo_steal_player',   text: 'ナイス スライディング！ボールを うばったー！' },
    slideStealAway:  { id: 'vo_steal_enemy',    text: 'あーっと！ライバルの スライディング！うばわれたー！' },
    slideMiss:       { id: 'vo_dodge',          text: 'かわしたー！ナイス ドリブル！' },
    foul:            { id: 'vo_foul',           text: 'ピーッ！うしろからの スライディング！ファウルだー！' },
    foulPK:          { id: 'vo_foul_pk',        text: 'ピーッ！ゴールまえの ファウル！PKだーっ！' },
    yellowCard:      { id: 'vo_yellow_card',    text: 'あーっと！イエローカードが でたー！きをつけて！' },
    redCard:         { id: 'vo_red_card',       text: 'なんと レッドカード！いっぱつ たいじょうだーっ！' },
    secondYellow:    { id: 'vo_second_yellow',  text: 'イエローカード 2まいめ！たいじょうに なってしまったーっ！' },
    shootNormal:     { id: 'vo_shot_player',    text: 'シュートを うったー！' },
    shootLong:       { id: 'vo_shot_player',    text: 'ロングシュートを うったー！' },
    headerShot:      { id: 'vo_header_shot',    text: 'ジャンピング ヘディングシュートだーっ！' },
    volleyShot:      { id: 'vo_volley_shot',    text: 'ダイレクト ボレーシュートだーっ！' },
    shootEnemy:      { id: 'vo_shot_enemy',     text: 'ライバルの シュートだ！キーパー まもれー！' },
    specialHome:          { id: 'vo_special_player',       text: 'きたーっ！ひっさつ ミラクルシュートだー！' },
    specialAway:          { id: 'vo_special_enemy',        text: 'うわーっ！ライバルの ひっさつシュート！' },
    specialClash:         { id: 'vo_special_clash',        text: 'うおおっ！キーパーが とめたー！でも ボールが まだ ブルブル！たえられるかーっ！？' },
    specialBreakthrough:  { id: 'vo_special_breakthrough', text: 'たえきれなーい！キーパーごと ふっとばして、ゴーーール！！' },
    specialMiracleSave:   { id: 'vo_special_miracle_save', text: 'とめたーっ！なんと ひっさつシュートを キャッチしたーっ！ミラクルセーブだーっ！' },
    gkCatchHome:     { id: 'vo_save_player',    text: 'スーパーキャッチ！ナイスキーパー！' },
    gkCatchAway:     { id: 'vo_save_enemy',     text: 'おしいっ！あいての キーパーに とめられたー！' },
    gkThrow:         { id: 'vo_gk_throw',       text: 'キーパー、すぐに みかたへ スロー！' },
    postHit:         { id: 'vo_post_hit',       text: 'カーン！なんと ポストに はじかれたー！' },
    shotMiss:        { id: 'vo_shot_miss',      text: 'おしいっ！シュートは ゴールの わくの そとだー！' },
    goalHome:        { id: 'vo_goal_player',    text: 'ゴーーール！きまったー！すごい シュートです！' },
    goalAway:        { id: 'vo_goal_enemy',     text: 'あーっと！ゴールを きめられた！まだまだ これからだ！' },
    tensionFullHome: { id: 'vo_tension_max',    text: 'テンション マックス！ひっさつシュートが うてるぞー！' },
    last10Sec:       { id: 'vo_last_10sec',     text: 'のこり 10びょう！ラストスパートだーっ！' },
    halftime:        { id: 'vo_halftime',       text: 'ぜんはん しゅうりょう！ハーフタイムです！' },
    replay:          { id: 'vo_replay',         text: 'もういちど リプレイで みてみよう！' },
    pkGoalHome:      { id: 'vo_goal_player',    text: 'ゴーーール！ナイス PKゴール！' },
    pkMissHome:      { id: 'vo_save_enemy',     text: 'おしいっ！あいての キーパーに とめられたー！' },
    pkSaveHome:      { id: 'vo_save_player',    text: 'スーパーキャッチ！ナイスキーパー！' },
    pkGoalAway:      { id: 'vo_goal_enemy',     text: 'あーっと！きめられた！おちついて いこう！' },
    win:             { id: 'vo_win',            text: 'しあい しゅうりょう！キミの チームの だいしょうりだー！' },
    lose:            { id: 'vo_lose',           text: 'しあい しゅうりょう！おしくも まけた！つぎは ぜったい かとう！' }
  };

  /** ブラウザ音声合成で誤読しやすい略語・表記のみ自然な読みへ軽く補正（自然な日本語文の抑揚を維持） */
  function toNaturalSpeechText(text) {
    return String(text || '')
      .replace(/PK戦/g, 'ピーケー戦')
      .replace(/PK/g, 'ピーケー')
      .replace(/GK/g, 'キーパー')
      .replace(/2枚目/g, 'にまいめ')
      .replace(/一球入魂/g, 'いっきゅうにゅうこん')
      .replace(/ーっ！/g, 'ー！');
  }

  /** MIDIノート番号を周波数（Hz）へ変換 */
  function midiToFreq(m) {
    return 440 * Math.pow(2, (m - 69) / 12);
  }

  /**
   * 6シーン別のプロシージャルBGM定義（Aメロ32＋Bメロ展開32＝64ステップ構成・約12〜20秒ループ）
   * 0 = 休符、正の数値 = MIDIノート番号
   */
  const BGM_TRACKS = {
    // 1. タイトル：明るくワクワクするスポーツアニメOP風（Cメジャー・Aメロ＋伸びやかなBメロサビ展開）
    title: {
      bpm: 130,
      stepSubdiv: 2, // 8分音符ステップ
      leadWave: 'triangle',
      leadVol: 0.24,
      bassWave: 'sine',
      bassVol: 0.22,
      arpWave: 'sine',
      arpVol: 0.08,
      drumStyle: 'light',
      melody: [
        // Aメロ（元気な導入）
        72, 0, 76, 79, 84, 0, 79, 76,
        74, 0, 77, 81, 79, 0, 0, 0,
        76, 0, 79, 84, 86, 0, 84, 79,
        81, 79, 76, 74, 72, 0, 0, 0,
        // Bメロ（王道進行でサビへ駆け上がる展開）
        81, 0, 84, 81, 79, 0, 76, 79,
        77, 0, 81, 79, 76, 0, 72, 0,
        74, 76, 77, 81, 79, 0, 83, 86,
        88, 86, 84, 83, 84, 0, 0, 0
      ],
      bass: [
        48, 0, 55, 0, 48, 0, 55, 0,
        50, 0, 57, 0, 55, 0, 50, 0,
        52, 0, 59, 0, 57, 0, 52, 0,
        53, 0, 55, 0, 48, 0, 55, 0,
        53, 0, 60, 0, 52, 0, 59, 0,
        50, 0, 57, 0, 48, 0, 55, 0,
        50, 0, 53, 0, 55, 0, 59, 0,
        55, 0, 59, 55, 48, 0, 55, 0
      ],
      arp: [
        64, 67, 72, 67, 64, 67, 72, 67,
        65, 69, 74, 69, 67, 71, 74, 71,
        64, 67, 72, 67, 69, 72, 76, 72,
        65, 69, 72, 67, 64, 67, 72, 0,
        65, 69, 72, 77, 64, 67, 72, 76,
        62, 65, 69, 74, 60, 64, 67, 72,
        65, 69, 74, 69, 67, 71, 74, 79,
        67, 71, 74, 71, 64, 67, 72, 0
      ]
    },

    // 2. 前半：青空スタジアムの爽やかで元気なアニメサッカー（Fメジャー・Aメロ＋飛翔Bメロ）
    firstHalf: {
      bpm: 140,
      stepSubdiv: 2,
      leadWave: 'square',
      leadVol: 0.13,
      bassWave: 'triangle',
      bassVol: 0.26,
      arpWave: 'triangle',
      arpVol: 0.09,
      drumStyle: 'pop',
      melody: [
        // Aメロ
        77, 0, 81, 77, 84, 0, 81, 0,
        79, 77, 76, 77, 79, 0, 0, 0,
        77, 0, 81, 84, 86, 0, 84, 81,
        82, 81, 79, 76, 77, 0, 0, 0,
        // Bメロ（Dm→Bb→C→F で開放感あるサビ展開）
        86, 0, 84, 82, 81, 0, 77, 81,
        82, 0, 84, 86, 84, 0, 0, 0,
        89, 0, 86, 84, 82, 84, 81, 79,
        77, 79, 81, 84, 89, 0, 0, 0
      ],
      bass: [
        53, 53, 60, 53, 53, 53, 60, 53,
        55, 55, 62, 55, 48, 48, 55, 48,
        50, 50, 57, 50, 58, 58, 65, 58,
        55, 55, 48, 55, 53, 53, 60, 0,
        50, 50, 57, 50, 53, 53, 60, 53,
        58, 58, 65, 58, 48, 48, 55, 60,
        58, 58, 62, 58, 57, 57, 50, 57,
        55, 55, 48, 55, 53, 53, 60, 0
      ],
      arp: [
        65, 69, 72, 69, 65, 69, 72, 69,
        67, 70, 74, 70, 64, 67, 72, 67,
        62, 65, 69, 65, 70, 74, 77, 74,
        67, 70, 72, 67, 65, 69, 72, 69,
        62, 65, 69, 74, 65, 69, 72, 77,
        70, 74, 77, 74, 64, 67, 72, 76,
        70, 74, 77, 74, 65, 69, 72, 69,
        67, 70, 72, 76, 65, 69, 72, 0
      ]
    },

    // 3. ハーフタイム：ほのぼのストレッチ＆ベンチ休憩のやさしい曲（Gメジャー・Aメロ＋穏やかな転調Bメロ）
    halftime: {
      bpm: 96,
      stepSubdiv: 2,
      leadWave: 'sine',
      leadVol: 0.26,
      bassWave: 'sine',
      bassVol: 0.22,
      arpWave: 'triangle',
      arpVol: 0.10,
      drumStyle: 'soft',
      melody: [
        // Aメロ
        79, 0, 76, 0, 74, 0, 71, 74,
        76, 0, 79, 0, 74, 0, 0, 0,
        72, 0, 74, 0, 76, 0, 79, 81,
        79, 0, 76, 74, 79, 0, 0, 0,
        // Bメロ（やさしく寄り添うワルツ風メロディ）
        83, 0, 81, 0, 79, 0, 76, 0,
        74, 0, 76, 79, 81, 0, 0, 0,
        84, 0, 83, 0, 81, 0, 79, 76,
        74, 0, 76, 74, 79, 0, 0, 0
      ],
      bass: [
        55, 0, 0, 50, 55, 0, 59, 0,
        52, 0, 0, 55, 50, 0, 57, 0,
        48, 0, 0, 52, 55, 0, 59, 0,
        50, 0, 57, 0, 55, 0, 0, 0,
        52, 0, 0, 59, 55, 0, 59, 0,
        57, 0, 0, 52, 50, 0, 57, 0,
        48, 0, 0, 55, 57, 0, 52, 0,
        50, 0, 54, 0, 55, 0, 0, 0
      ],
      arp: [
        67, 0, 71, 0, 74, 0, 71, 0,
        64, 0, 67, 0, 71, 0, 69, 0,
        60, 0, 64, 0, 67, 0, 71, 0,
        62, 0, 66, 0, 67, 0, 71, 0,
        64, 0, 67, 0, 71, 0, 74, 0,
        69, 0, 72, 0, 66, 0, 69, 0,
        60, 0, 64, 0, 67, 0, 72, 0,
        62, 0, 66, 0, 67, 0, 71, 0
      ]
    },

    // 4. 後半：ギアが一段上がる熱血クライマックス！（Gメジャー・疾走Aメロ＋胸アツBメロ）
    secondHalf: {
      bpm: 152,
      stepSubdiv: 2,
      leadWave: 'sawtooth',
      leadVol: 0.12,
      bassWave: 'triangle',
      bassVol: 0.28,
      arpWave: 'square',
      arpVol: 0.06,
      drumStyle: 'drive',
      melody: [
        // Aメロ
        79, 79, 83, 86, 88, 0, 86, 83,
        81, 0, 83, 81, 79, 78, 79, 0,
        84, 84, 83, 81, 79, 0, 83, 86,
        88, 86, 84, 81, 86, 0, 0, 0,
        // Bメロ（Em→C→D→G の王道熱血サビ！）
        88, 0, 86, 83, 84, 0, 83, 79,
        81, 83, 84, 86, 83, 0, 0, 0,
        91, 91, 88, 86, 84, 86, 88, 91,
        90, 88, 86, 83, 91, 0, 0, 0
      ],
      bass: [
        55, 55, 55, 62, 55, 55, 59, 62,
        57, 57, 57, 64, 50, 50, 54, 57,
        48, 48, 52, 55, 52, 52, 55, 59,
        57, 57, 50, 54, 55, 55, 50, 54,
        52, 52, 59, 52, 48, 48, 55, 48,
        50, 50, 57, 50, 55, 55, 59, 62,
        48, 48, 52, 55, 57, 57, 60, 57,
        50, 50, 54, 57, 55, 55, 50, 54
      ],
      arp: [
        67, 71, 74, 79, 67, 71, 74, 79,
        69, 72, 76, 81, 66, 69, 74, 78,
        64, 67, 72, 76, 67, 71, 76, 79,
        69, 72, 74, 78, 67, 71, 74, 79,
        64, 67, 71, 76, 64, 67, 72, 76,
        66, 69, 74, 78, 67, 71, 74, 79,
        64, 67, 72, 79, 69, 72, 76, 81,
        66, 69, 74, 78, 67, 71, 74, 79
      ]
    },

    // 5. 延長戦：白熱＆緊迫のラストバトル！（Dマイナー・ハイスピードAメロ＋劇的Bメロ）
    extra: {
      bpm: 162,
      stepSubdiv: 2,
      leadWave: 'sawtooth',
      leadVol: 0.13,
      bassWave: 'sawtooth',
      bassVol: 0.14,
      arpWave: 'square',
      arpVol: 0.07,
      drumStyle: 'intense',
      melody: [
        // Aメロ
        74, 0, 77, 81, 82, 0, 81, 77,
        79, 77, 76, 77, 76, 0, 73, 0,
        74, 77, 81, 86, 85, 0, 81, 79,
        77, 76, 74, 73, 74, 0, 0, 0,
        // Bメロ（Bb→C→Dm→A の劇的ドラマチック展開）
        82, 82, 81, 79, 81, 0, 84, 86,
        88, 0, 86, 84, 81, 0, 0, 0,
        86, 84, 82, 81, 79, 81, 82, 86,
        85, 0, 81, 85, 86, 0, 0, 0
      ],
      bass: [
        50, 50, 50, 50, 46, 46, 46, 46,
        48, 48, 48, 48, 45, 45, 45, 49,
        50, 50, 50, 53, 46, 46, 48, 48,
        45, 45, 49, 52, 50, 50, 45, 50,
        46, 46, 53, 46, 48, 48, 55, 48,
        50, 50, 57, 50, 45, 45, 52, 49,
        46, 46, 50, 53, 43, 43, 50, 55,
        45, 45, 49, 52, 50, 50, 45, 49
      ],
      arp: [
        62, 65, 69, 74, 62, 65, 70, 74,
        64, 67, 72, 76, 61, 64, 69, 73,
        62, 65, 69, 74, 65, 70, 74, 77,
        61, 64, 69, 73, 62, 65, 69, 0,
        65, 70, 74, 77, 67, 72, 76, 79,
        69, 74, 77, 81, 64, 69, 73, 76,
        65, 70, 74, 77, 67, 70, 74, 79,
        61, 64, 69, 73, 62, 65, 69, 0
      ]
    },

    // 6. PK戦：心臓の鼓動＆ドキドキ一騎打ちサスペンス（Aマイナー・静寂Aメロ＋緊張高まるBメロ）
    pk: {
      bpm: 112,
      stepSubdiv: 2,
      leadWave: 'triangle',
      leadVol: 0.18,
      bassWave: 'sine',
      bassVol: 0.28,
      arpWave: 'sine',
      arpVol: 0.08,
      drumStyle: 'heartbeat',
      melody: [
        // Aメロ
        69, 0, 0, 72, 71, 0, 0, 0,
        69, 0, 72, 76, 75, 0, 0, 0,
        76, 0, 0, 79, 77, 0, 76, 0,
        72, 0, 71, 0, 69, 0, 0, 0,
        // Bメロ（高音域で張り詰める勝負の緊張感）
        81, 0, 0, 80, 81, 0, 76, 0,
        77, 0, 76, 74, 76, 0, 0, 0,
        84, 0, 83, 0, 81, 0, 79, 76,
        74, 0, 76, 75, 76, 0, 0, 0
      ],
      bass: [
        45, 0, 45, 0, 45, 0, 0, 0,
        45, 0, 45, 0, 44, 0, 0, 0,
        45, 0, 45, 0, 41, 0, 0, 0,
        40, 0, 44, 0, 45, 0, 0, 0,
        45, 0, 45, 0, 48, 0, 0, 0,
        41, 0, 41, 0, 40, 0, 0, 0,
        41, 0, 43, 0, 45, 0, 48, 0,
        40, 0, 44, 0, 45, 0, 0, 0
      ],
      arp: [
        64, 0, 69, 0, 64, 0, 69, 0,
        64, 0, 69, 0, 63, 0, 68, 0,
        64, 0, 69, 0, 65, 0, 69, 0,
        64, 0, 68, 0, 64, 0, 69, 0,
        69, 0, 72, 0, 69, 0, 76, 0,
        65, 0, 69, 0, 64, 0, 68, 0,
        65, 0, 69, 0, 69, 0, 72, 0,
        64, 0, 68, 0, 64, 0, 69, 0
      ]
    }
  };

  class SoundManager {
    constructor() {
      this.ctx = null;
      this.noiseBuffer = null;
      this.voiceEnabled = true;
      this.sfxEnabled = true;
      this.bgmEnabled = true;
      this.bgmPaused = false;
      this.tabMuted = false;
      this.bgmTrack = 'title';
      this.bgmMasterGain = null;
      this.bgmTimerId = null;
      this.bgmStep = 0;
      this.bgmNextTime = 0;
      this.jaVoice = null;
      this.speechUnlocked = false;
      this.currentUtterance = null;
      this.isSpeechPlaying = false;
      this.voiceStartAt = 0;
      this.htmlAudioStartAt = 0;
      this.lastSpeechCancelAt = 0;
      this.speechFallbackTimer = null;
      this.lastSpeakTime = 0;
      this.lastPriority = 0;
      this.onCommentaryCallback = null;

      // 熱血アナウンサー音声（MP3/WAV）再生用キャッシュ＆Web Audio バッファ管理
      this.announcerManifest = (typeof window !== 'undefined' && window.SOCCER_ANNOUNCER_MANIFEST)
        ? window.SOCCER_ANNOUNCER_MANIFEST
        : { basePath: './audio/voices-announcer/', files: {} };

      this.audioCache = Object.create(null);    // url -> HTMLAudioElement
      this.missingUrls = Object.create(null);   // 読み込み失敗したURLを記憶
      this.rawBuffers = new Map();              // url -> ArrayBuffer
      this.decodedBuffers = new Map();          // url -> AudioBuffer
      this.pendingDecodes = new Map();          // url -> Promise<AudioBuffer|null>
      this.voiceGain = null;
      this.activeVoiceSource = null;
      this.voicePlayToken = 0;

      this.currentAudio = null;
      this.isAudioPlaying = false;
      this.queuedSpeech = null;
      this.announcerPreloaded = false;
      this.prefetchQueue = [];
      this.prefetchInFlight = 0;
      this.bgmTempoMult = 1.0;
      this.VOICE_LINES = VOICE_LINES;
      this.ANNOUNCER_MAP = ANNOUNCER_MAP;

      this._initVoices();
      this._initVisibilityAutoMute();
    }

    /** ブラウザのタブ切替・バックグラウンド遷移時に自動ミュート／復帰で自動解除 */
    _initVisibilityAutoMute() {
      if (typeof document === 'undefined' || typeof window === 'undefined') return;
      const syncVisibility = () => {
        const hidden = Boolean(document.hidden || document.visibilityState === 'hidden');
        this.setTabMuted(hidden);
      };
      document.addEventListener('visibilitychange', syncVisibility);
      window.addEventListener('pagehide', () => this.setTabMuted(true));
      window.addEventListener('pageshow', () => this.setTabMuted(Boolean(document.hidden)));
      // 初期状態も反映
      if (document.hidden) this.setTabMuted(true);
    }

    /** タブ非表示に伴う自動ミュート／解除（ユーザー設定のON/OFFは保持） */
    setTabMuted(muted) {
      const next = Boolean(muted);
      if (this.tabMuted === next) return;
      this.tabMuted = next;

      if (next) {
        // タブを離れた瞬間：実況音声・BGM・Web Audio出力をすべて即座にミュート停止
        this.stopVoice();
        this._syncBgmScheduler();
        if (this.ctx && this.ctx.state === 'running') {
          this.ctx.suspend().catch(() => {});
        }
      } else {
        // タブを戻した瞬間：Web Audio出力とBGMを自動復帰
        if (this.ctx && this.ctx.state === 'suspended') {
          this.ctx.resume().then(() => {
            this._syncBgmScheduler();
          }).catch(() => {});
        } else {
          this._syncBgmScheduler();
        }
      }
    }

    isTabMuted() {
      return this.tabMuted;
    }

    /** 日本語ボイスを探索してキャッシュ（自然なニューラル音声を優先） */
    _initVoices() {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
      const pickVoice = () => {
        try {
          const voices = window.speechSynthesis.getVoices() || [];
          const jaList = voices.filter(v => (v.lang || '').toLowerCase().startsWith('ja'));
          if (jaList.length > 0) {
            this.jaVoice =
              jaList.find(v => /natural|online/i.test(v.name)) ||
              jaList.find(v => /google|keita|nanami|kyoko|haruka|ayumi/i.test(v.name)) ||
              jaList[0];
          }
        } catch (e) {
          // 無視
        }
      };
      pickVoice();
      try {
        window.speechSynthesis.onvoiceschanged = pickVoice;
      } catch (e) {
        // 無視
      }
    }

    /** 熱血アナウンサー音声（audio/voices-announcer/）を同時4本までの軽量キューで優先順プリロード */
    preloadAnnouncerVoices() {
      if (this.announcerPreloaded) return;
      this.announcerPreloaded = true;
      if (typeof fetch !== 'function') return;
      if (typeof window !== 'undefined' && window.location && window.location.protocol === 'file:') return;

      const files = (this.announcerManifest && this.announcerManifest.files) || {};
      const priorityIds = [
        'vo_kickoff', 'vo_pass', 'vo_shot_player', 'vo_shot_enemy',
        'vo_goal_player', 'vo_goal_enemy', 'vo_steal_player', 'vo_steal_enemy',
        'vo_save_player', 'vo_save_enemy', 'vo_special_player', 'vo_special_enemy',
        'vo_tension_max', 'vo_replay', 'vo_last_10sec'
      ];
      const added = new Set();
      const enqueueId = (id) => {
        if (!files[id] || added.has(id)) return;
        added.add(id);
        const url = this._resolveAnnouncerUrl(id);
        if (url && !this.rawBuffers.has(url) && !this.decodedBuffers.has(url)) {
          this.prefetchQueue.push(url);
        }
      };

      for (let i = 0; i < priorityIds.length; i++) enqueueId(priorityIds[i]);
      // ANNOUNCER_MAP で実際に使用されるスロットのみをプリフェッチし、未使用音声の無駄通信を防止
      const usedIds = Object.keys(ANNOUNCER_MAP);
      for (let i = 0; i < usedIds.length; i++) enqueueId(ANNOUNCER_MAP[usedIds[i]].id);

      this._pumpPrefetchQueue();
    }

    /** 同時フェッチ数を上限4本に抑え、Fire HD 8 の通信詰まり・メモリスパイクを防止 */
    _pumpPrefetchQueue() {
      const MAX_CONCURRENT = 4;
      while (this.prefetchInFlight < MAX_CONCURRENT && this.prefetchQueue.length > 0) {
        const url = this.prefetchQueue.shift();
        if (!url || this.missingUrls[url] || this.rawBuffers.has(url) || this.decodedBuffers.has(url)) continue;
        this.prefetchInFlight++;
        fetch(url)
          .then(res => {
            if (res.status === 404) {
              this.missingUrls[url] = true;
              return null;
            }
            return res.ok ? res.arrayBuffer() : null;
          })
          .then(buf => {
            if (buf && !this.decodedBuffers.has(url)) {
              this.rawBuffers.set(url, buf);
            }
          })
          .catch(() => {})
          .finally(() => {
            this.prefetchInFlight = Math.max(0, this.prefetchInFlight - 1);
            this._pumpPrefetchQueue();
          });
      }
    }

    /** 熱血アナウンサー音声のURLを解決（未配置なら null） */
    _resolveAnnouncerUrl(id) {
      if (!id) return null;
      const m = this.announcerManifest || {};
      const base = m.basePath || './audio/voices-announcer/';
      if (m.files && m.files[id]) {
        const fileName = m.files[id];
        const url = /^(https?:|\/|\.\/|\.\.\/)/.test(fileName) ? fileName : (base + fileName);
        return this.missingUrls[url] ? null : url;
      }
      return null;
    }

    /** バイナリを AudioBuffer へデコードしてキャッシュ（デコード後は rawBuffers を即解放しメモリ二重保持を解消） */
    _decodeBuffer(url) {
      if (this.decodedBuffers.has(url)) return Promise.resolve(this.decodedBuffers.get(url));
      if (this.pendingDecodes.has(url)) return this.pendingDecodes.get(url);
      if (!this.ctx) return Promise.resolve(null);

      let loadRaw;
      if (this.rawBuffers.has(url)) {
        const rawCached = this.rawBuffers.get(url);
        this.rawBuffers.delete(url); // デコードへ所有権移行して生バイナリを即解放
        loadRaw = Promise.resolve(rawCached);
      } else if (typeof fetch === 'function' && !(typeof window !== 'undefined' && window.location && window.location.protocol === 'file:')) {
        loadRaw = fetch(url).then(r => {
          if (r.status === 404) {
            this.missingUrls[url] = true;
            return null;
          }
          return r.ok ? r.arrayBuffer() : null;
        }).catch(() => null);
      } else {
        loadRaw = Promise.resolve(null);
      }

      const task = loadRaw
        .then(raw => {
          if (!raw || !this.ctx) return null;
          return this.ctx.decodeAudioData(raw);
        })
        .then(audioBuf => {
          if (audioBuf) this.decodedBuffers.set(url, audioBuf);
          this.rawBuffers.delete(url);
          this.pendingDecodes.delete(url);
          return audioBuf || null;
        })
        .catch(() => {
          this.rawBuffers.delete(url);
          this.pendingDecodes.delete(url);
          return null;
        });

      this.pendingDecodes.set(url, task);
      return task;
    }

    /** HTMLAudioElement を URL キーでキャッシュ取得（file:// やデコード失敗時の確実フォールバック） */
    _getOrCreateAudioByUrl(url) {
      if (!url || this.missingUrls[url] || typeof Audio === 'undefined') return null;
      if (this.audioCache[url]) return this.audioCache[url];

      try {
        const audio = new Audio();
        audio.preload = 'auto';
        audio.volume = 1.0;
        audio.src = url;
        audio.addEventListener('error', () => {
          this.missingUrls[url] = true;
          delete this.audioCache[url];
          if (this.currentAudio === audio) {
            this.currentAudio = null;
            this.isAudioPlaying = false;
            this._syncBgmScheduler();
            // playPromise.catch 経由でフォールバック処理が動く場合はここでキューを先行消費しない
            if (!audio._handlingFail) {
              this._flushQueuedSpeech();
            }
          }
        });
        audio.addEventListener('ended', () => {
          if (this.currentAudio === audio && (performance.now() - this.htmlAudioStartAt) > 250) {
            this.currentAudio = null;
            this.isAudioPlaying = false;
            this._syncBgmScheduler();
            this._flushQueuedSpeech();
          }
        });
        this.audioCache[url] = audio;
        return audio;
      } catch (e) {
        this.missingUrls[url] = true;
        return null;
      }
    }

    /** AudioContext と BGM／実況用ゲインノードを1度だけ初期化 */
    _ensureAudioContext() {
      if (this.ctx) return true;
      try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return false;
        this.ctx = new AudioCtx();
        this._createNoiseBuffer();
        this.bgmMasterGain = this.ctx.createGain();
        this.bgmMasterGain.gain.value = this.bgmEnabled ? 0.16 : 0.0001;
        this.bgmMasterGain.connect(this.ctx.destination);

        // 実況ボイス専用 GainNode（BGMよりクリアに際立たせる音量バランス）
        this.voiceGain = this.ctx.createGain();
        this.voiceGain.gain.value = 1.08;
        this.voiceGain.connect(this.ctx.destination);

        // ブラウザの音声許可・resume 完了タイミングで即座に BGM スケジューラを起動
        this.ctx.onstatechange = () => {
          if (this.ctx && this.ctx.state === 'running') {
            this.bgmNextTime = this.ctx.currentTime + 0.04;
            this._syncBgmScheduler();
          } else {
            this._syncBgmScheduler();
          }
        };
        return true;
      } catch (e) {
        return false;
      }
    }

    /** アプリ起動直後にタイトルBGMの自動再生を試みる（自動再生許可環境では無操作で即再生） */
    tryAutoStartBgm() {
      if (!this._ensureAudioContext() || !this.ctx) return;
      if (this.ctx.state === 'running') {
        this.bgmNextTime = this.ctx.currentTime + 0.04;
        this._syncBgmScheduler();
        return;
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().then(() => {
          if (this.ctx && this.ctx.state === 'running') {
            this.bgmNextTime = this.ctx.currentTime + 0.04;
            this._syncBgmScheduler();
          }
        }).catch(() => {
          // 自動再生がブラウザ仕様でブロックされた場合は初回ユーザー操作時の unlock() で即開始
        });
      }
    }

    /** Web Audio が実行中（音を出せる状態）かどうかを返す */
    isAudioRunning() {
      return Boolean(this.ctx && this.ctx.state === 'running');
    }

    /** ユーザー操作時に Web Audio・SpeechSynthesis・音声プリロードを有効化 */
    unlock() {
      try {
        this._ensureAudioContext();
        if (this.ctx && this.ctx.state === 'suspended') {
          this.ctx.resume().then(() => {
            if (this.ctx && this.ctx.state === 'running') {
              this.bgmNextTime = this.ctx.currentTime + 0.04;
              this._syncBgmScheduler();
            }
          }).catch(() => {});
        } else if (this.ctx && this.ctx.state === 'running') {
          this._syncBgmScheduler();
        }
      } catch (e) {
        // 無視
      }
      this._initVoices();
      this._unlockSpeech();
      this.preloadAnnouncerVoices();
    }

    /** Fire HD 8 などのタブレットブラウザ向けに初回ユーザー操作で Web Speech API を無音アンロック */
    _unlockSpeech() {
      if (this.speechUnlocked) return;
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
      this.speechUnlocked = true;
      try {
        const synth = window.speechSynthesis;
        if (synth.paused) synth.resume();
        const primer = new SpeechSynthesisUtterance('');
        primer.lang = 'ja-JP';
        primer.volume = 0;
        synth.speak(primer);
        // ブラウザ環境によって無音プライマーが pending のまま詰まるのを防止
        setTimeout(() => {
          try {
            if (!this.isSpeechPlaying && !this.currentUtterance && (synth.pending || synth.speaking)) {
              synth.cancel();
            }
          } catch (e) {}
        }, 350);
      } catch (e) {
        // 非対応環境では無視
      }
    }

    _createNoiseBuffer() {
      if (!this.ctx) return;
      const sampleRate = this.ctx.sampleRate;
      const length = sampleRate * 1.2;
      const buffer = this.ctx.createBuffer(1, length, sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buffer;
    }

    setOnCommentary(fn) {
      this.onCommentaryCallback = fn;
    }

    setVoiceEnabled(enabled) {
      this.voiceEnabled = Boolean(enabled);
      if (!this.voiceEnabled) {
        this.stopVoice();
      }
    }

    isVoiceEnabled() {
      return this.voiceEnabled;
    }

    /** BGMのON/OFFを切り替え */
    setBgmEnabled(enabled) {
      this.bgmEnabled = Boolean(enabled);
      this._syncBgmScheduler();
    }

    isBgmEnabled() {
      return this.bgmEnabled;
    }

    /** 効果音（SE）のON/OFFを切り替え */
    setSfxEnabled(enabled) {
      this.sfxEnabled = Boolean(enabled);
    }

    isSfxEnabled() {
      return this.sfxEnabled;
    }

    /** 一時停止と連動してBGMを一時停止／再開 */
    setBgmPaused(paused) {
      this.bgmPaused = Boolean(paused);
      this._syncBgmScheduler();
    }

    /** シーン別BGMを切り替え（title / firstHalf / halftime / secondHalf / extra / pk / null） */
    setBgm(trackName) {
      const next = trackName && BGM_TRACKS[trackName] ? trackName : null;
      if (this.bgmTrack === next) {
        this._syncBgmScheduler();
        return;
      }
      this.bgmTrack = next;
      this.bgmTempoMult = 1.0;
      this.bgmStep = 0;
      if (this.ctx) {
        this.bgmNextTime = this.ctx.currentTime + 0.06;
      }
      this._syncBgmScheduler();
    }

    /** 残り10秒ラストスパート等に向けてBGMテンポ倍率を調整（1.0 = 通常速度） */
    setBgmTempo(mult) {
      const clamped = Math.max(0.75, Math.min(1.5, Number(mult) || 1.0));
      this.bgmTempoMult = clamped;
    }

    getCurrentBgm() {
      return this.bgmTrack;
    }

    _syncBgmScheduler() {
      const shouldRun = Boolean(
        this.ctx &&
        this.ctx.state === 'running' &&
        this.bgmEnabled &&
        !this.bgmPaused &&
        !this.tabMuted &&
        this.bgmTrack &&
        BGM_TRACKS[this.bgmTrack]
      );
      if (this.bgmMasterGain && this.ctx) {
        const now = this.ctx.currentTime;
        const targetVol = shouldRun ? (this._isSpeakingNow() ? 0.065 : 0.16) : 0.0001;
        this.bgmMasterGain.gain.cancelScheduledValues(now);
        this.bgmMasterGain.gain.setTargetAtTime(targetVol, now, 0.06);
      }
      if (shouldRun && !this.bgmTimerId) {
        this.bgmNextTime = Math.max(this.bgmNextTime, this.ctx.currentTime + 0.05);
        this.bgmTimerId = setInterval(() => this._tickBgmScheduler(), 60);
      } else if (!shouldRun && this.bgmTimerId) {
        clearInterval(this.bgmTimerId);
        this.bgmTimerId = null;
      }
    }

    /** 先読みスケジューラ：フレーム落ちでもリズムが崩れない安定ループ再生 */
    _tickBgmScheduler() {
      if (!this.ctx || !this.bgmEnabled || this.bgmPaused || this.tabMuted || !this.bgmTrack) return;
      if (this.ctx.state === 'suspended') return;
      const track = BGM_TRACKS[this.bgmTrack];
      if (!track) return;

      const now = this.ctx.currentTime;
      // 実況発声中は自動でBGMを控えめにするダッキング制御
      if (this.bgmMasterGain) {
        const duckVol = this._isSpeakingNow() ? 0.065 : 0.16;
        this.bgmMasterGain.gain.setTargetAtTime(duckVol, now, 0.08);
      }

      // 長時間バックグラウンド復帰時に遅延蓄積を防止
      if (this.bgmNextTime < now - 0.3) {
        this.bgmNextTime = now + 0.04;
      }

      const tempo = this.bgmTempoMult || 1.0;
      const stepDur = (60 / (track.bpm * tempo)) / (track.stepSubdiv || 2);
      while (this.bgmNextTime < now + 0.16) {
        this._scheduleBgmStep(track, this.bgmStep, this.bgmNextTime, stepDur);
        this.bgmStep = (this.bgmStep + 1) % track.melody.length;
        this.bgmNextTime += stepDur;
      }
    }

    _scheduleBgmStep(track, step, t, stepDur) {
      if (!this.bgmMasterGain) return;
      const melNote = track.melody[step];
      const bassNote = track.bass[step];
      const arpNote = track.arp ? track.arp[step] : 0;

      // リードメロディ
      if (melNote > 0) {
        this._bgmNote(midiToFreq(melNote), stepDur * 0.88, track.leadWave, track.leadVol, t);
      }
      // ベースライン
      if (bassNote > 0) {
        this._bgmNote(midiToFreq(bassNote), stepDur * 0.78, track.bassWave, track.bassVol, t);
      }
      // 伴奏アルペジオ（控えめに厚みを出す）
      if (arpNote > 0) {
        this._bgmNote(midiToFreq(arpNote), stepDur * 0.55, track.arpWave || 'sine', track.arpVol || 0.07, t);
      }

      // シーン別パーカッション（Bメロ step>=32 で盛り上がり＋小節末フィルイン追加）
      const ds = track.drumStyle;
      const inB = step >= 32;
      const isSectionEnd = (step === 31 || step === 63);
      if (ds === 'light') {
        if (step % 4 === 0) this._bgmKick(t, inB ? 0.25 : 0.22);
        if (inB && step % 4 === 2) this._bgmSnare(t, 0.09);
        if (step % 2 === 1) this._bgmHat(t, inB ? 0.065 : 0.05);
        if (isSectionEnd) this._bgmSnare(t, 0.12);
      } else if (ds === 'pop') {
        if (step % 4 === 0 || (inB && step % 8 === 5)) this._bgmKick(t, 0.28);
        if (step % 4 === 2 || isSectionEnd) this._bgmSnare(t, isSectionEnd ? 0.16 : 0.13);
        if (step % 2 === 1 || inB) this._bgmHat(t, step % 2 === 1 ? 0.065 : 0.04);
      } else if (ds === 'soft') {
        if (step % 8 === 0) this._bgmKick(t, 0.14);
        if (step % 4 === 2 || (inB && step % 8 === 6)) this._bgmHat(t, 0.038);
      } else if (ds === 'drive') {
        if (step % 4 === 0 || step % 8 === 5 || (inB && step % 8 === 7)) this._bgmKick(t, 0.30);
        if (step % 4 === 2 || step === 30 || step === 31 || step === 62 || step === 63) this._bgmSnare(t, 0.16);
        this._bgmHat(t, step % 2 === 0 ? 0.055 : 0.085);
      } else if (ds === 'intense') {
        if (step % 2 === 0) this._bgmKick(t, 0.30);
        if (step % 4 === 2 || step === 15 || step === 31 || step === 47 || step === 62 || step === 63) this._bgmSnare(t, 0.18);
        this._bgmHat(t, inB ? 0.085 : 0.07);
      } else if (ds === 'heartbeat') {
        // PK戦：心臓の鼓動「ドクン…ドクン…」＋Bメロで緊張刻みを強調
        if (step % 8 === 0) this._bgmKick(t, inB ? 0.42 : 0.38, 92, 40);
        if (step % 8 === 2) this._bgmKick(t, inB ? 0.28 : 0.24, 78, 36);
        if (step % 4 === 3 || (inB && step % 4 === 1)) this._bgmHat(t, inB ? 0.065 : 0.05);
      }
    }

    _bgmNote(freq, dur, type, vol, startTime) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, startTime);
      gain.gain.setValueAtTime(0.001, startTime);
      gain.gain.linearRampToValueAtTime(vol, startTime + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, startTime + dur);
      osc.connect(gain);
      gain.connect(this.bgmMasterGain);
      osc.start(startTime);
      osc.stop(startTime + dur + 0.02);
    }

    _bgmKick(startTime, vol = 0.26, fStart = 120, fEnd = 42) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(fStart, startTime);
      osc.frequency.exponentialRampToValueAtTime(fEnd, startTime + 0.11);
      gain.gain.setValueAtTime(vol, startTime);
      gain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.12);
      osc.connect(gain);
      gain.connect(this.bgmMasterGain);
      osc.start(startTime);
      osc.stop(startTime + 0.14);
    }

    _bgmSnare(startTime, vol = 0.14) {
      if (!this.noiseBuffer) return;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'highpass';
      filter.frequency.setValueAtTime(1100, startTime);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(vol, startTime);
      gain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.09);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.bgmMasterGain);
      src.start(startTime);
      src.stop(startTime + 0.11);
    }

    _bgmHat(startTime, vol = 0.05) {
      if (!this.noiseBuffer) return;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'highpass';
      filter.frequency.setValueAtTime(6000, startTime);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(vol, startTime);
      gain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.04);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.bgmMasterGain);
      src.start(startTime);
      src.stop(startTime + 0.05);
    }

    /** 再生中の音声ファイル（Web Audio / HTMLAudio）および読み上げ・予約キューを即停止 */
    stopVoice() {
      this.voicePlayToken++;
      this.queuedSpeech = null;
      this.lastSpeakTime = 0;
      this.lastPriority = 0;
      if (this.activeVoiceSource) {
        try {
          this.activeVoiceSource.onended = null;
          this.activeVoiceSource.stop();
        } catch (e) {
          // 無視
        }
        try {
          this.activeVoiceSource.disconnect();
        } catch (e) {
          // 無視
        }
        this.activeVoiceSource = null;
      }
      if (this.currentAudio) {
        try {
          this.currentAudio.pause();
          this.currentAudio.currentTime = 0;
        } catch (e) {
          // 無視
        }
        this.currentAudio = null;
      }
      this.isAudioPlaying = false;
      const hadSpeech = this.isSpeechPlaying || Boolean(this.currentUtterance);
      this.isSpeechPlaying = false;
      this.currentUtterance = null;
      if (this.speechFallbackTimer) {
        clearTimeout(this.speechFallbackTimer);
        this.speechFallbackTimer = null;
      }

      try {
        if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
          const synth = window.speechSynthesis;
          if (hadSpeech || synth.speaking || synth.pending) {
            synth.cancel();
            this.lastSpeechCancelAt = performance.now();
          }
        }
      } catch (e) {
        // 無視
      }
      this._syncBgmScheduler();
    }

    /** 現在なにかの実況音声（ファイルまたはTTS）が再生中か */
    _isSpeakingNow() {
      const now = performance.now();
      // キャッシュ済み HTMLAudioElement の再再生直後は前回の ended=true が一瞬残るため、起動猶予450ms内は終了扱いしない！
      if (this.currentAudio) {
        const pastGrace = (now - this.htmlAudioStartAt) > 450;
        if (this.currentAudio.error || (pastGrace && this.currentAudio.ended)) {
          this.currentAudio = null;
          this.isAudioPlaying = false;
          this._syncBgmScheduler();
          if (this.queuedSpeech) {
            setTimeout(() => this._flushQueuedSpeech(), 0);
          }
        }
      }
      if (this.isAudioPlaying || this.isSpeechPlaying) return true;
      try {
        if (typeof window !== 'undefined' && 'speechSynthesis' in window && (window.speechSynthesis.speaking || window.speechSynthesis.pending)) {
          return true;
        }
      } catch (e) {
        // 無視
      }
      return false;
    }

    /** 外部（ゲームエンジン等）から実況音声の再生中（予約待機中含む）状態を参照する公開API */
    isSpeaking() {
      if (!this.voiceEnabled || this.tabMuted) return false;
      // AudioContext が自動再生ブロックやタブ復帰直後等で 650ms 以上 suspended のまま進まない場合はロックを自動解放（queuedSpeech より先に判定してハング＆遅延ゴースト発声を防ぐ）
      if (this.ctx && this.ctx.state !== 'running' && this.isAudioPlaying && !this.currentAudio) {
        if (performance.now() - this.voiceStartAt > 650) {
          this.voicePlayToken++;
          this.isAudioPlaying = false;
          this.queuedSpeech = null;
          this._syncBgmScheduler();
          return false;
        }
      }
      if (this.queuedSpeech) return true;
      return this._isSpeakingNow();
    }

    /** 現在再生中の音声が終わった直後に、予約されていた次の実況を重なりゼロで連結再生 */
    _flushQueuedSpeech() {
      if (!this.queuedSpeech) return;
      const next = this.queuedSpeech;
      this.queuedSpeech = null;
      if (!this.voiceEnabled || this.tabMuted) return;

      this.lastSpeakTime = performance.now();
      this.lastPriority = next.priority;
      if (this.onCommentaryCallback && next.displayText) {
        this.onCommentaryCallback(next.displayText);
      }
      if (next.announcerUrl) {
        this._playVoiceUrl(next.announcerUrl, null, next.speechText, next.styleName, next.opts);
      } else {
        this._speakWebSpeech(next.speechText, next.styleName, next.opts);
      }
    }

    /** 登録済みファイル数などのステータスを返す（デバッグ・確認用） */
    getVoiceStatus() {
      const seen = new Set();
      let withFile = 0;
      const keys = Object.keys(ANNOUNCER_MAP);
      for (let i = 0; i < keys.length; i++) {
        const id = ANNOUNCER_MAP[keys[i]].id;
        if (seen.has(id)) continue;
        seen.add(id);
        if (this._resolveAnnouncerUrl(id)) withFile++;
      }
      return {
        totalSlots: seen.size,
        audioFileCount: withFile,
        fallbackCount: seen.size - withFile,
        speechVoiceName: this.jaVoice ? this.jaVoice.name : null
      };
    }

    /**
     * 日本語実況を再生（audio/voices-announcer/ の熱血アナウンサー音声を Web Audio で優先再生）
     * @param {string} key ANNOUNCER_MAP のキーまたは直接テキスト
     * @param {object} opts { priority: 1|2|3, queueAfterCurrent?: boolean, text?: string, pitch?: number, rate?: number }
     */
    say(key, opts = {}) {
      const priority = opts.priority !== undefined ? opts.priority : 2;
      const queueAfterCurrent = Boolean(opts.queueAfterCurrent);
      const forceInterrupt = Boolean(opts.interrupt);
      const now = performance.now();

      // 連続発声の間隔制御（重要度3・予約キュー指定・強制割り込みは即時受理）
      const cooldown = priority >= 3 ? 300 : (priority === 2 ? 1100 : 2800);
      if (!queueAfterCurrent && !forceInterrupt && now - this.lastSpeakTime < cooldown && priority <= this.lastPriority && priority < 3) {
        return;
      }

      const announcerEntry = ANNOUNCER_MAP[key] || null;
      const announcerUrl = announcerEntry ? this._resolveAnnouncerUrl(announcerEntry.id) : null;
      const pool = VOICE_LINES[key];
      const fallbackItem = (pool && pool.length > 0) ? pool[0] : null;

      const displayText = opts.text || (announcerEntry ? announcerEntry.text : (fallbackItem ? fallbackItem.text : key));
      if (!displayText) return;

      const speechText = toNaturalSpeechText(displayText);
      const styleName = (fallbackItem && fallbackItem.style) || (priority >= 3 ? 'excited' : 'normal');

      if (!this.voiceEnabled || this.tabMuted) {
        // ミュート時も画面上の吹き出し実況テロップだけは即時更新
        if (this.onCommentaryCallback) this.onCommentaryCallback(displayText);
        return;
      }

      // 再生中の音声がある場合は途中でブツ切りキャンセルせず、重要実況は終了直後へ予約連結・それ以外は自然にスキップする
      const suspendedStalled = Boolean(
        this.ctx && this.ctx.state !== 'running' && this.isAudioPlaying && !this.currentAudio && (now - this.voiceStartAt > 650)
      );
      if (suspendedStalled) {
        this.voicePlayToken++;
        this.isAudioPlaying = false;
        this.queuedSpeech = null;
      }
      const audioActuallyPlaying = this._isSpeakingNow() && !(this.ctx && this.ctx.state !== 'running' && !this.currentAudio && !this.isSpeechPlaying);
      if (audioActuallyPlaying && !forceInterrupt) {
        if (queueAfterCurrent || priority >= 3) {
          // 既に優先度の高い音声が予約済みなら上書きしない
          if (!this.queuedSpeech || priority >= this.queuedSpeech.priority) {
            this.queuedSpeech = {
              key,
              displayText,
              speechText,
              announcerUrl,
              styleName,
              opts,
              priority
            };
          }
          return;
        }
        // 再生中の実況を途中で切らないよう、通常の割り込み（優先度1〜2）は破棄する
        return;
      }

      if (forceInterrupt) {
        this.stopVoice();
      }

      this.lastSpeakTime = now;
      this.lastPriority = priority;

      // 画面上の吹き出し実況テロップを表示
      if (this.onCommentaryCallback) {
        this.onCommentaryCallback(displayText);
      }

      if (announcerUrl) {
        this._playVoiceUrl(announcerUrl, null, speechText, styleName, opts);
        return;
      }

      this._speakWebSpeech(speechText, styleName, opts);
    }

    /**
     * 音声ファイルを Web Audio API（pillowfort方式：低遅延・高音質・自動BGMダッキング）で再生
     * HTTP でない環境（file://）やデコード不可時は自動的に HTMLAudioElement へフォールバック
     */
    _playVoiceUrl(url, fallbackUrl, fallbackSpeakText, styleName, opts) {
      const token = ++this.voicePlayToken;
      const isFileProto = (typeof window !== 'undefined' && window.location && window.location.protocol === 'file:');

      const tryFallback = () => {
        if (token !== this.voicePlayToken || !this.voiceEnabled || this.tabMuted) return;
        if (fallbackUrl && !this.missingUrls[fallbackUrl]) {
          this._playVoiceUrl(fallbackUrl, null, fallbackSpeakText, styleName, opts);
        } else {
          this._speakWebSpeech(fallbackSpeakText, styleName, opts);
        }
      };

      // HTTP/HTTPS で AudioContext が有効なら Web Audio API（AudioBufferSourceNode）で遅延ゼロ再生！
      if (!isFileProto && this.ctx && this.voiceGain) {
        this.voiceStartAt = performance.now();
        this.isAudioPlaying = true;
        this._syncBgmScheduler();

        const startBuffer = (buf) => {
          const launchNode = () => {
            if (token !== this.voicePlayToken || !this.ctx || !this.voiceGain || !this.voiceEnabled || this.tabMuted) {
              if (token === this.voicePlayToken) {
                this.isAudioPlaying = false;
                if (!this.voiceEnabled || this.tabMuted) this.queuedSpeech = null;
                this._syncBgmScheduler();
              }
              return;
            }
            try {
              // 二重発声を物理的に防ぐため、直前に残っているソースがあれば必ず停止
              if (this.activeVoiceSource) {
                try {
                  this.activeVoiceSource.onended = null;
                  this.activeVoiceSource.stop();
                  this.activeVoiceSource.disconnect();
                } catch (e) {}
                this.activeVoiceSource = null;
              }
              const source = this.ctx.createBufferSource();
              source.buffer = buf;
              source.connect(this.voiceGain);
              this.activeVoiceSource = source;
              this.voiceStartAt = performance.now();
              this.isAudioPlaying = true;
              this._syncBgmScheduler();
              source.onended = () => {
                if (this.activeVoiceSource === source) {
                  this.activeVoiceSource = null;
                  this.isAudioPlaying = false;
                  this._syncBgmScheduler();
                  this._flushQueuedSpeech();
                }
              };
              source.start(0);
            } catch (e) {
              this.isAudioPlaying = false;
              this._syncBgmScheduler();
              this._playHtmlAudio(url, token, tryFallback);
            }
          };

          if (this.ctx.state === 'suspended') {
            // タブ復帰直後などで resume() が解決しない場合に古い音声が遅延発火・ロックしないよう 450ms で安全解放
            let settled = false;
            const resumeGuard = setTimeout(() => {
              if (settled || token !== this.voicePlayToken) return;
              settled = true;
              this.voicePlayToken++;
              this.isAudioPlaying = false;
              this.queuedSpeech = null;
              this._syncBgmScheduler();
            }, 450);
            this.ctx.resume().then(() => {
              if (settled) return;
              settled = true;
              clearTimeout(resumeGuard);
              launchNode();
            }).catch(() => {
              if (settled) return;
              settled = true;
              clearTimeout(resumeGuard);
              if (token === this.voicePlayToken) {
                this.isAudioPlaying = false;
                this._syncBgmScheduler();
                this._playHtmlAudio(url, token, tryFallback);
              }
            });
          } else {
            launchNode();
          }
        };

        const cached = this.decodedBuffers.get(url);
        if (cached) {
          startBuffer(cached);
          return;
        }
        this._decodeBuffer(url).then((buf) => {
          if (buf) {
            startBuffer(buf);
          } else if (token === this.voicePlayToken) {
            this.isAudioPlaying = false;
            this._syncBgmScheduler();
            this._playHtmlAudio(url, token, tryFallback);
          }
        });
        return;
      }

      // file:// 等は HTMLAudioElement で再生
      this._playHtmlAudio(url, token, tryFallback);
    }

    /** HTMLAudioElement 再生（file:// 互換および Web Audio 失敗時の安全網） */
    _playHtmlAudio(url, token, onFail) {
      const audio = this._getOrCreateAudioByUrl(url);
      if (!audio) {
        onFail();
        return;
      }
      try {
        // 前回再生時の ended 状態を確実にリセットしてから再生開始する
        audio.pause();
        try { audio.currentTime = 0; } catch (e) {}
        this.currentAudio = audio;
        audio._handlingFail = true;
        this.htmlAudioStartAt = performance.now();
        this.voiceStartAt = this.htmlAudioStartAt;
        this.isAudioPlaying = true;
        this._syncBgmScheduler();
        const playPromise = audio.play();
        if (playPromise && typeof playPromise.then === 'function') {
          playPromise.then(() => {
            audio._handlingFail = false;
          }).catch(() => {
            audio._handlingFail = false;
            if (this.currentAudio === audio) {
              this.currentAudio = null;
              this.isAudioPlaying = false;
              this._syncBgmScheduler();
            }
            if (audio.error) {
              this.missingUrls[url] = true;
              delete this.audioCache[url];
            }
            if (token === this.voicePlayToken) onFail();
          });
        } else {
          audio._handlingFail = false;
        }
      } catch (e) {
        this.currentAudio = null;
        this.isAudioPlaying = false;
        this._syncBgmScheduler();
        onFail();
      }
    }

    /** ブラウザ標準 Web Speech API による感情・テンション調整済み日本語実況 */
    _speakWebSpeech(speakText, styleName, opts = {}) {
      if (!this.voiceEnabled || this.tabMuted) {
        this.queuedSpeech = null;
        return;
      }
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
        this.queuedSpeech = null;
        return;
      }

      try {
        const synth = window.speechSynthesis;
        if (synth.paused) synth.resume();
        if (!this.jaVoice) this._initVoices();

        const preset = SPEECH_STYLE[styleName] || SPEECH_STYLE.normal;
        const utter = new SpeechSynthesisUtterance(speakText);
        utter.lang = 'ja-JP';
        if (this.jaVoice) utter.voice = this.jaVoice;
        utter.rate = opts.rate || preset.rate;
        utter.pitch = opts.pitch || preset.pitch;
        utter.volume = 1.0;

        // Chrome / Android Silk の途中切断バグ防止のため参照を保持し、即座に発話中フラグを立てる
        this.currentUtterance = utter;
        this.isSpeechPlaying = true;
        this._syncBgmScheduler();
        if (this.speechFallbackTimer) clearTimeout(this.speechFallbackTimer);
        this.speechFallbackTimer = setTimeout(() => {
          if (this.currentUtterance === utter) {
            finish();
          }
        }, Math.max(3500, speakText.length * 260));
        utter.onstart = () => {
          if (this.currentUtterance === utter) {
            this.isSpeechPlaying = true;
            this._syncBgmScheduler();
          }
        };
        const finish = () => {
          if (this.currentUtterance === utter) {
            if (this.speechFallbackTimer) {
              clearTimeout(this.speechFallbackTimer);
              this.speechFallbackTimer = null;
            }
            this.currentUtterance = null;
            this.isSpeechPlaying = false;
            this._syncBgmScheduler();
            this._flushQueuedSpeech();
          }
        };
        utter.onend = finish;
        utter.onerror = finish;

        // Chromium / Fire HD 8 Silk で cancel() 直後の同期 speak() が破棄される現象を防ぐため微小遅延を挟む
        const token = this.voicePlayToken;
        const sinceCancel = performance.now() - (this.lastSpeechCancelAt || 0);
        if (sinceCancel < 90) {
          setTimeout(() => {
            if (token === this.voicePlayToken && this.currentUtterance === utter && this.voiceEnabled && !this.tabMuted) {
              try { synth.speak(utter); } catch (e) { finish(); }
            }
          }, 75);
        } else {
          synth.speak(utter);
        }
      } catch (e) {
        this.currentUtterance = null;
        this.isSpeechPlaying = false;
      }
    }

    /** 各種効果音をWeb Audioで合成再生 */
    sfx(name, param) {
      if (!this.sfxEnabled || this.tabMuted || !this.ctx) return;
      try {
        if (this.ctx.state === 'suspended') {
          this.ctx.resume().catch(() => {});
        }
        const now = this.ctx.currentTime;
        switch (name) {
          case 'kick':
            this._tone(160, 52, 0.14, 'triangle', 0.34, now);
            this._noise(0.05, 900, 0.14, now);
            break;
          case 'pass':
            this._tone(240, 110, 0.09, 'sine', 0.24, now);
            break;
          case 'lobPass':
            // フワッと弧を描く浮き球ロブパス音
            this._tone(200, 420, 0.16, 'sine', 0.22, now);
            this._tone(340, 180, 0.12, 'triangle', 0.14, now + 0.02);
            break;
          case 'directReady':
            // ダイレクトシュート予約完了の気持ちいいキラッ音
            this._tone(587, 880, 0.10, 'triangle', 0.22, now);
            this._tone(880, 1175, 0.13, 'sine', 0.20, now + 0.06);
            break;
          case 'combo': {
            // パスコンボ数に応じて音程が軽快に上がるキラキラアルペジオ音
            const cnt = Math.max(2, Math.min(7, Number(param) || 3));
            const base = 440 * Math.pow(1.08, cnt - 2);
            this._tone(base, base * 1.25, 0.08, 'triangle', 0.20, now);
            if (cnt >= 3) {
              this._tone(base * 1.25, base * 1.5, 0.09, 'triangle', 0.22, now + 0.07);
              this._tone(base * 1.5, base * 2.0, 0.18, 'sine', 0.24, now + 0.14);
            }
            break;
          }
          case 'tactic':
            // 作戦切替の軽快なピッ音
            this._tone(523, 784, 0.09, 'triangle', 0.18, now);
            break;
          case 'aerialHit':
            // 空中ヘディング／ボレーのパワフルなインパクト音
            this._tone(190, 56, 0.18, 'triangle', 0.36, now);
            this._tone(520, 220, 0.12, 'sawtooth', 0.14, now);
            this._noise(0.08, 1200, 0.18, now);
            break;
          case 'slide':
            this._noise(0.28, 1200, 0.22, now, 320);
            this._tone(180, 90, 0.16, 'sawtooth', 0.08, now);
            break;
          case 'steal':
            this._tone(330, 540, 0.12, 'triangle', 0.24, now);
            this._tone(540, 760, 0.14, 'sine', 0.22, now + 0.08);
            break;
          case 'miss':
            this._tone(320, 140, 0.18, 'sine', 0.18, now);
            break;
          case 'trapMiss':
            // トラップミスでボールがボヨンとこぼれるコミカル音
            this._tone(290, 130, 0.14, 'triangle', 0.24, now);
            this._tone(160, 220, 0.11, 'sine', 0.16, now + 0.08);
            break;
          case 'catch':
            this._tone(280, 460, 0.09, 'triangle', 0.22, now);
            this._tone(523, 784, 0.18, 'sine', 0.24, now + 0.07);
            break;
          case 'post':
            this._tone(680, 520, 0.24, 'square', 0.22, now);
            this._tone(1040, 820, 0.2, 'triangle', 0.18, now);
            break;
          case 'sideNet':
            // 外側ネットにボヨンと当たった音
            this._tone(155, 85, 0.14, 'sine', 0.24, now);
            this._noise(0.11, 520, 0.12, now, 260);
            break;
          case 'netRip':
            // ひっさつシュートでゴールネットをブチ破るバリバリ＆爆裂音！
            this._noise(0.45, 2400, 0.34, now, 340);
            this._noise(0.32, 950, 0.28, now + 0.05, 180);
            this._tone(210, 48, 0.38, 'sawtooth', 0.30, now);
            this._tone(620, 140, 0.22, 'square', 0.14, now + 0.04);
            break;
          case 'cheer':
            // 試合中にときどき湧き上がるスタジアムの大歓声（「ワァァァーッ！」＋応援リズム）
            this._crowdCheer(now);
            break;
          case 'tensionFull':
            this._tone(523, 523, 0.10, 'triangle', 0.2, now);
            this._tone(659, 659, 0.10, 'triangle', 0.2, now + 0.09);
            this._tone(784, 1046, 0.25, 'triangle', 0.25, now + 0.18);
            break;
          case 'special':
            // ひっさつチャージ＆爆裂音
            this._tone(220, 980, 0.36, 'sawtooth', 0.22, now);
            this._tone(440, 1320, 0.36, 'triangle', 0.18, now);
            this._tone(130, 42, 0.42, 'sawtooth', 0.32, now + 0.34);
            this._noise(0.38, 1800, 0.28, now + 0.34, 240);
            break;
          case 'thunder':
            // ビリビリ稲妻ジグザグ音
            this._noise(0.24, 3400, 0.26, now, 1200);
            this._tone(1480, 320, 0.14, 'sawtooth', 0.18, now);
            this._tone(980, 180, 0.18, 'square', 0.14, now + 0.09);
            break;
          case 'rainbow':
            // 虹色キラキラ・ハープ上昇音
            this._tone(523, 784, 0.14, 'sine', 0.18, now);
            this._tone(659, 1046, 0.16, 'triangle', 0.18, now + 0.06);
            this._tone(784, 1568, 0.24, 'sine', 0.20, now + 0.12);
            break;
          case 'meteor':
            // 隕石の轟音・急降下音
            this._tone(340, 68, 0.52, 'sawtooth', 0.24, now);
            this._noise(0.48, 1200, 0.24, now, 180);
            break;
          case 'hurricane':
            // 黒い風の渦巻きゴーッ音
            this._noise(0.55, 920, 0.26, now, 220);
            this._tone(190, 420, 0.26, 'sine', 0.16, now);
            this._tone(420, 140, 0.30, 'triangle', 0.18, now + 0.24);
            break;
          case 'slash':
            // ゴール手前の爪ひっかき「ザシュッ!!」音
            this._noise(0.18, 4200, 0.32, now, 900);
            this._tone(1650, 220, 0.16, 'sawtooth', 0.24, now);
            this._noise(0.16, 3600, 0.28, now + 0.07, 700);
            this._tone(1320, 180, 0.18, 'sawtooth', 0.22, now + 0.07);
            break;
          case 'freeze':
            // 氷結ストップ「カチーン!!」音
            this._tone(1760, 2349, 0.14, 'sine', 0.22, now);
            this._tone(1318, 1975, 0.18, 'triangle', 0.18, now + 0.03);
            this._noise(0.12, 4800, 0.14, now, 1800);
            break;
          case 'shatter':
            // 氷砕け急発進「パリンッ!!」音
            this._noise(0.22, 4600, 0.30, now, 1400);
            this._tone(2100, 420, 0.14, 'triangle', 0.22, now);
            this._tone(1480, 260, 0.16, 'sawtooth', 0.16, now + 0.04);
            break;
          case 'warp':
            // 瞬間移動ワープ「シュンッ!!」音
            this._tone(920, 260, 0.12, 'sine', 0.22, now);
            this._tone(340, 1280, 0.14, 'triangle', 0.18, now + 0.05);
            break;
          case 'bounce':
            // ジャンピングバウンド「ポヨンッ!!」音
            this._tone(180, 540, 0.15, 'sine', 0.28, now);
            this._tone(260, 680, 0.12, 'triangle', 0.16, now + 0.02);
            break;
          case 'bubble':
            // ゆらゆらファントムバブル「ポワンッ♪」音
            this._tone(420, 660, 0.16, 'sine', 0.20, now);
            this._tone(580, 880, 0.18, 'sine', 0.16, now + 0.08);
            break;
          case 'sonic':
            // マッハソニック超高速「ズキューン!!」音
            this._noise(0.28, 3200, 0.30, now, 800);
            this._tone(1520, 140, 0.26, 'sawtooth', 0.24, now);
            this._tone(880, 90, 0.24, 'triangle', 0.20, now + 0.02);
            break;
          case 'boomerang':
            // トルネードブーメラン回転「シュバババッ!!」音
            this._noise(0.32, 1900, 0.22, now, 520);
            this._tone(360, 740, 0.15, 'triangle', 0.18, now);
            this._tone(740, 320, 0.18, 'triangle', 0.18, now + 0.14);
            break;
          case 'tripleMerge':
            // シャドウトリプル3球合体「キラーン!!」音
            this._tone(440, 880, 0.12, 'triangle', 0.22, now);
            this._tone(659, 1318, 0.16, 'sine', 0.22, now + 0.05);
            this._noise(0.14, 2800, 0.18, now + 0.04, 700);
            break;
          case 'gkSlip':
            // GKタイミング早押し空振り転倒「ズコーッ!!」音
            this._tone(460, 150, 0.20, 'triangle', 0.24, now);
            this._noise(0.22, 950, 0.20, now + 0.12, 260);
            this._tone(170, 82, 0.18, 'sine', 0.22, now + 0.16);
            break;
          case 'goal':
            // ファンファーレ＋歓声ノイズ
            this._noise(1.1, 1400, 0.18, now, 650);
            this._tone(523.25, 523.25, 0.14, 'triangle', 0.26, now);
            this._tone(659.25, 659.25, 0.14, 'triangle', 0.26, now + 0.13);
            this._tone(783.99, 783.99, 0.16, 'triangle', 0.28, now + 0.26);
            this._tone(1046.5, 1046.5, 0.45, 'triangle', 0.32, now + 0.42);
            break;
          case 'whistle':
            this._whistle(0.34, now);
            break;
          case 'whistleLong':
            this._whistle(0.16, now);
            this._whistle(0.16, now + 0.22);
            this._whistle(0.48, now + 0.44);
            break;
          case 'clashPulse':
            // ひっさつキャッチ対決中のドキドキ鼓動＆ボール唸り音
            this._tone(125, 68, 0.14, 'triangle', 0.24, now);
            this._noise(0.11, 780, 0.12, now, 420);
            break;
          case 'card':
            // ファウル・カード提示時のインパクト音
            this._whistle(0.42, now);
            this._tone(440, 293, 0.26, 'sawtooth', 0.16, now + 0.18);
            this._tone(220, 146, 0.30, 'triangle', 0.22, now + 0.22);
            break;
          case 'countdownTick': {
            // 残り10〜4秒の緊迫カウントダウン音（秒数が減るほど音程が少しずつ上昇）
            const sec = Math.max(4, Math.min(10, Number(param) || 10));
            const baseFreq = 580 + (10 - sec) * 38;
            this._tone(baseFreq, baseFreq * 0.96, 0.085, 'triangle', 0.20, now);
            this._tone(baseFreq * 1.5, baseFreq * 1.5, 0.05, 'sine', 0.10, now + 0.015);
            break;
          }
          case 'countdownFinal': {
            // 残り3・2・1秒のクライマックス高揚カウントダウン音！
            const sec = Math.max(1, Math.min(3, Number(param) || 3));
            const baseFreq = sec === 1 ? 1175 : (sec === 2 ? 988 : 880);
            this._tone(baseFreq, baseFreq * 1.03, 0.15, 'triangle', 0.30, now);
            this._tone(baseFreq * 0.5, baseFreq * 0.5, 0.13, 'sawtooth', 0.11, now);
            break;
          }
          case 'feint': {
            // フェイント技（またぎ／くるりんターン）：シュパッ！と軽快な切り返し音
            this._noise(0.14, 1800, 0.14, now, 3400);
            this._tone(520, 980, 0.13, 'triangle', 0.22, now);
            this._tone(780, 1240, 0.11, 'sine', 0.16, now + 0.07);
            break;
          }
          case 'wallBlock': {
            // フリーキックの壁ブロック：ドスンッ！と体で止めた重厚なヒット音
            this._tone(165, 58, 0.18, 'triangle', 0.34, now);
            this._noise(0.14, 720, 0.22, now, 260);
            break;
          }
          case 'curveKick': {
            // 空中あと曲げバナナカーブ：シュイィィーン！と回転しながら風を切る爽快スピン音
            this._noise(0.28, 1200, 0.20, now, 3400);
            this._tone(340, 860, 0.16, 'sine', 0.22, now);
            this._tone(680, 1220, 0.18, 'triangle', 0.18, now + 0.08);
            break;
          }
          default:
            break;
        }
      } catch (e) {
        // 無視
      }
    }

    _tone(fStart, fEnd, dur, type, vol, startTime) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(fStart, startTime);
      if (fEnd !== fStart) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, fEnd), startTime + dur);
      }
      gain.gain.setValueAtTime(vol, startTime);
      gain.gain.exponentialRampToValueAtTime(0.001, startTime + dur);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(startTime);
      osc.stop(startTime + dur + 0.02);
    }

    _whistle(dur, startTime) {
      const osc = this.ctx.createOscillator();
      const lfo = this.ctx.createOscillator();
      const lfoGain = this.ctx.createGain();
      const gain = this.ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(2750, startTime);
      lfo.frequency.setValueAtTime(36, startTime);
      lfoGain.gain.setValueAtTime(110, startTime);

      lfo.connect(lfoGain);
      lfoGain.connect(osc.frequency);

      gain.gain.setValueAtTime(0.001, startTime);
      gain.gain.linearRampToValueAtTime(0.22, startTime + 0.03);
      gain.gain.setValueAtTime(0.2, startTime + Math.max(0.04, dur - 0.06));
      gain.gain.exponentialRampToValueAtTime(0.001, startTime + dur);

      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(startTime);
      lfo.start(startTime);
      osc.stop(startTime + dur + 0.02);
      lfo.stop(startTime + dur + 0.02);
    }

    _noise(dur, freqStart, vol, startTime, freqEnd) {
      if (!this.noiseBuffer) return;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(freqStart, startTime);
      if (freqEnd) {
        filter.frequency.exponentialRampToValueAtTime(Math.max(60, freqEnd), startTime + dur);
      }
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(vol, startTime);
      gain.gain.exponentialRampToValueAtTime(0.001, startTime + dur);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.ctx.destination);
      src.start(startTime);
      src.stop(startTime + dur + 0.02);
    }

    /** スタジアムの観客歓声（「ワァァァーッ！」の多層ノイズうねり＋太鼓リズム） */
    _crowdCheer(startTime) {
      if (!this.noiseBuffer) return;
      // 歓声のうねり（2帯域のフォルマント風バンドパスノイズ）
      const layers = [
        { freqA: 620, freqB: 980, q: 1.6, vol: 0.17, dur: 1.85 },
        { freqA: 1250, freqB: 1750, q: 2.0, vol: 0.12, dur: 1.70 }
      ];
      layers.forEach((ly) => {
        const src = this.ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        src.loop = true;

        const filter = this.ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.Q.value = ly.q;
        filter.frequency.setValueAtTime(ly.freqA, startTime);
        filter.frequency.linearRampToValueAtTime(ly.freqB, startTime + 0.45);
        filter.frequency.linearRampToValueAtTime(ly.freqA * 0.9, startTime + ly.dur);

        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0.001, startTime);
        gain.gain.linearRampToValueAtTime(ly.vol, startTime + 0.28);
        gain.gain.setValueAtTime(ly.vol * 0.85, startTime + ly.dur * 0.62);
        gain.gain.exponentialRampToValueAtTime(0.001, startTime + ly.dur);

        src.connect(filter);
        filter.connect(gain);
        gain.connect(this.ctx.destination);
        src.start(startTime);
        src.stop(startTime + ly.dur + 0.04);
      });

      // 応援太鼓「ド・ド・ドン！」を控えめに添える
      [0.05, 0.26, 0.48].forEach((offset, idx) => {
        const vol = idx === 2 ? 0.14 : 0.09;
        this._tone(110, 56, 0.14, 'triangle', vol, startTime + offset);
      });
    }
  }

  SoccerGame.Sound = new SoundManager();
})(window);
