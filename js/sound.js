/**
 * 日本語音声実況（MP3/WAV等 音声ファイル優先再生 ＋ Web Speech API 自動フォールバック）
 * ＋ プロシージャル効果音（Web Audio API）
 *
 * 【音声ファイルの差し替え手順】
 *   1. audio/voices/ にセリフID名の音声ファイル（例: goal_home_01.mp3）を配置
 *   2. tools/generate-voicevox.ps1 または tools/scan-voices.ps1 を実行（voice-manifest.js を自動更新）
 *   3. 配置済みのセリフは音声ファイルで即再生、未配置のセリフはチューニング済み Web Speech API で再生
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
      { id: 'kickoff_01', style: 'excited', text: 'さあ、キックオフです！熱戦のスタートだ！', speak: 'さあ、キックオフです！ねっせんの、スタートだ！' },
      { id: 'kickoff_02', style: 'excited', text: 'ホイッスルが鳴りました！試合開始だー！', speak: 'ホイッスルが、なりました！しあい、かいしだー！' }
    ],
    secondHalf: [
      { id: 'second_half_01', style: 'excited', text: '後半戦キックオフ！勝負はここからだ！', speak: 'こうはんせん、キックオフ！しょうぶは、ここからだ！' },
      { id: 'second_half_02', style: 'excited', text: 'さあ後半スタート！ゴールを目指せー！', speak: 'さあ、こうはんスタート！ゴールを、めざせー！' }
    ],
    extraTime: [
      { id: 'extra_time_01', style: 'excited', text: 'なんと同点！勝負は延長戦に突入です！', speak: 'なんと、どうてん！しょうぶは、えんちょうせんに、とつにゅうです！' },
      { id: 'extra_time_02', style: 'excited', text: '決着がつかない！熱い延長戦のスタートだ！', speak: 'けっちゃくが、つかない！あつい、えんちょうせんの、スタートだ！' }
    ],
    pkStart: [
      { id: 'pk_start_01', style: 'excited', text: '運命のPK戦スタート！一球入魂だー！', speak: 'うんめいの、ピーケーせん、スタート！いっきゅう、にゅうこんだー！' },
      { id: 'pk_start_02', style: 'excited', text: '勝負はPK戦へ！ドキドキの瞬間です！', speak: 'しょうぶは、ピーケーせんへ！ドキドキの、しゅんかんです！' }
    ],
    pass: [
      { id: 'pass_01', style: 'normal', text: 'ナイスパス！', speak: 'ナイス、パス！' },
      { id: 'pass_02', style: 'normal', text: 'おっと、うまいパスがつながった！', speak: 'おっと、うまいパスが、つながった！' },
      { id: 'pass_03', style: 'normal', text: 'いいぞ、味方へパスだ！', speak: 'いいぞ！みかたへ、パスだ！' },
      { id: 'pass_04', style: 'normal', text: 'テンポよくつないでいく！', speak: 'テンポよく、つないでいく！' }
    ],
    lobPass: [
      { id: 'lob_pass_01', style: 'excited', text: 'フワッと浮き球パス！スペースへ出したー！', speak: 'フワッと、うきだまパス！スペースへ、だしたー！' }
    ],
    freeKick: [
      { id: 'free_kick_01', style: 'excited', text: 'さあ、フリーキックだ！パスかシュートを狙おう！', speak: 'さあ、フリーキックだ！パスか、シュートを、ねらおう！' }
    ],
    interceptHome: [
      { id: 'intercept_home_01', style: 'excited', text: 'ナイスカット！パスを奪ったー！', speak: 'ナイス、カット！パスを、うばったー！' },
      { id: 'intercept_home_02', style: 'excited', text: '見事なインターセプトだ！', speak: 'みごとな、インターセプトだ！' }
    ],
    interceptAway: [
      { id: 'intercept_away_01', style: 'pinch', text: 'あーっと！パスをカットされた！', speak: 'あーっと！パスを、カットされた！' },
      { id: 'intercept_away_02', style: 'pinch', text: 'おっと、ライバルに読まれたか！', speak: 'おっと！ライバルに、よまれたか！' }
    ],
    slideStealHome: [
      { id: 'slide_steal_home_01', style: 'excited', text: 'ズバッとスライディング！見事にボールを奪ったー！', speak: 'ズバッと、スライディング！みごとに、ボールを、うばったー！' },
      { id: 'slide_steal_home_02', style: 'excited', text: 'ナイススライディング！ナイスディフェンス！', speak: 'ナイス、スライディング！ナイス、ディフェンス！' }
    ],
    slideStealAway: [
      { id: 'slide_steal_away_01', style: 'pinch', text: 'あーっと！スライディングで奪われた！', speak: 'あーっと！スライディングで、うばわれた！' },
      { id: 'slide_steal_away_02', style: 'pinch', text: 'くぅー、ライバルのタックルが決まった！', speak: 'くぅー！ライバルのタックルが、きまった！' }
    ],
    slideMiss: [
      { id: 'slide_miss_01', style: 'normal', text: 'おっと、かわされたー！', speak: 'おっと！かわされたー！' },
      { id: 'slide_miss_02', style: 'normal', text: 'スライディング空振りだー！', speak: 'スライディング、からぶりだー！' }
    ],
    foul: [
      { id: 'foul_01', style: 'pinch', text: 'ピーッ！後ろからのスライディング！ファウルだー！', speak: 'ピーッ！うしろからの、スライディング！ファウルだー！' }
    ],
    foulPK: [
      { id: 'foul_pk_01', style: 'special', text: 'ピーッ！ペナルティエリア内のファウル！PKだーっ！', speak: 'ピーッ！ペナルティエリアないの、ファウル！ピーケーだーっ！' }
    ],
    yellowCard: [
      { id: 'yellow_card_01', style: 'pinch', text: 'あーっと！イエローカードが出たー！気をつけて！', speak: 'あーっと！イエローカードが、でたー！きをつけて！' }
    ],
    redCard: [
      { id: 'red_card_01', style: 'special', text: 'なんとレッドカード！一発退場だーっ！', speak: 'なんと、レッドカード！いっぱつ、たいじょうだーっ！' }
    ],
    secondYellow: [
      { id: 'second_yellow_01', style: 'special', text: 'イエローカード2枚目！退場になってしまったーっ！', speak: 'イエローカード、にまいめ！たいじょうに、なってしまったーっ！' }
    ],
    shootNormal: [
      { id: 'shoot_normal_01', style: 'excited', text: 'シュートだー！', speak: 'シュートだー！' },
      { id: 'shoot_normal_02', style: 'excited', text: '思い切って狙ったー！', speak: 'おもいきって、ねらったー！' },
      { id: 'shoot_normal_03', style: 'excited', text: 'ゴールへシュート！決まるかー！？', speak: 'ゴールへ、シュート！きまるかー！？' }
    ],
    shootLong: [
      { id: 'shoot_long_01', style: 'excited', text: 'おおっと！超ロングシュートだー！', speak: 'おおっと！ちょう、ロングシュートだー！' },
      { id: 'shoot_long_02', style: 'excited', text: 'ハーフウェイライン手前から狙ったー！', speak: 'ハーフウェイライン、てまえから、ねらったー！' }
    ],
    shootEnemy: [
      { id: 'shoot_enemy_01', style: 'pinch', text: 'あぶない！ライバルのシュートだ！キャッチしよう！', speak: 'あぶない！ライバルのシュートだ！キャッチしよう！' },
      { id: 'shoot_enemy_02', style: 'pinch', text: 'シュートが来るぞ！ボールをタップでキャッチだ！', speak: 'シュートが、くるぞ！ボールをタップで、キャッチだ！' }
    ],
    specialHome: [
      { id: 'special_home_01', style: 'special', text: 'きたーっ！ひっさつシュート発動だーっ！誰も止められない！', speak: 'きたーっ！ひっさつシュート、はつどうだーっ！だれも、とめられない！' },
      { id: 'special_home_02', style: 'special', text: 'テンション満タン！スーパーひっさつシュートだーっ！', speak: 'テンション、まんたん！スーパー、ひっさつシュートだーっ！' }
    ],
    specialAway: [
      { id: 'special_away_01', style: 'pinch', text: 'うわーっ！ライバルのひっさつシュートが来たーっ！', speak: 'うわーっ！ライバルの、ひっさつシュートが、きたーっ！' },
      { id: 'special_away_02', style: 'pinch', text: '大変だ！ライバルがスーパーシュートを放ったー！', speak: 'たいへんだ！ライバルが、スーパーシュートを、はなったー！' }
    ],
    gkCatchHome: [
      { id: 'gk_catch_home_01', style: 'excited', text: 'ナイスキャッチ！スーパーセーブだー！', speak: 'ナイス、キャッチ！スーパーセーブだー！' },
      { id: 'gk_catch_home_02', style: 'excited', text: 'やったー！キーパーがしっかり止めた！', speak: 'やったー！キーパーが、しっかり、とめた！' }
    ],
    gkCatchAway: [
      { id: 'gk_catch_away_01', style: 'normal', text: 'おしい！相手キーパーがナイスセーブ！', speak: 'おしい！あいてキーパーが、ナイスセーブ！' },
      { id: 'gk_catch_away_02', style: 'normal', text: 'うーん、キーパーに止められたー！', speak: 'うーん、キーパーに、とめられたー！' }
    ],
    gkThrow: [
      { id: 'gk_throw_01', style: 'normal', text: 'キーパー、すかさず味方へスロー！', speak: 'キーパー、すかさず、みかたへスロー！' },
      { id: 'gk_throw_02', style: 'normal', text: 'ナイススローで反撃開始だ！', speak: 'ナイススローで、はんげき、かいしだ！' }
    ],
    postHit: [
      { id: 'post_hit_01', style: 'excited', text: 'カーン！なんとポストにはじかれたー！', speak: 'カーン！なんと、ポストに、はじかれたー！' },
      { id: 'post_hit_02', style: 'normal', text: 'おしい！あとちょっとだったー！', speak: 'おしい！あと、ちょっとだったー！' }
    ],
    sideNet: [
      { id: 'side_net_01', style: 'normal', text: 'おっと、外側のネットに当たった！わくの外だ！', speak: 'おっと、そとがわのネットに、あたった！わくの、そとだ！' },
      { id: 'side_net_02', style: 'normal', text: 'おしい！ゴールの外だー！', speak: 'おしい！ゴールの、そとだー！' }
    ],
    goalHome: [
      { id: 'goal_home_01', style: 'special', text: 'ゴーーール！やったー！見事に決まったーっ！', speak: 'ゴール！やったー！みごとに、きまったーっ！' },
      { id: 'goal_home_02', style: 'special', text: '入ったーっ！スタジアムが大歓声だー！', speak: 'はいったーっ！スタジアムが、だいかんせいだー！' },
      { id: 'goal_home_03', style: 'special', text: 'スーパーゴーーール！すばらしいシュートだ！', speak: 'スーパーゴール！すばらしい、シュートだ！' }
    ],
    goalAway: [
      { id: 'goal_away_01', style: 'pinch', text: 'あーっと、決められた！でもまだまだこれからだ！', speak: 'あーっと、きめられた！でも、まだまだ、これからだ！' },
      { id: 'goal_away_02', style: 'pinch', text: 'ゴールを許した！反撃のチャンスを狙おう！', speak: 'ゴールを、ゆるした！はんげきのチャンスを、ねらおう！' }
    ],
    tensionFullHome: [
      { id: 'tension_full_home_01', style: 'excited', text: 'テンション満タン！ひっさつシュートが打てるぞ！', speak: 'テンション、まんたん！ひっさつシュートが、うてるぞ！' }
    ],
    halftime: [
      { id: 'halftime_01', style: 'calm', text: 'ここで前半終了！後半もがんばろう！', speak: 'ここで、ぜんはん、しゅうりょう！こうはんも、がんばろう！' }
    ],
    replay: [
      { id: 'replay_01', style: 'calm', text: 'もういちどスローリプレイで見てみよう！', speak: 'もういちど、スローリプレイで、みてみよう！' },
      { id: 'replay_02', style: 'calm', text: '別アングルからのリプレイです！', speak: 'べつアングルからの、リプレイです！' }
    ],
    pkGoalHome: [
      { id: 'pk_goal_home_01', style: 'special', text: '決まったー！ナイスPKゴール！', speak: 'きまったー！ナイス、ピーケーゴール！' }
    ],
    pkMissHome: [
      { id: 'pk_miss_home_01', style: 'normal', text: 'あーっと、止められた！次こそ決めるぞ！', speak: 'あーっと、とめられた！つぎこそ、きめるぞ！' }
    ],
    pkSaveHome: [
      { id: 'pk_save_home_01', style: 'special', text: '止めたーっ！ビッグセーブだーっ！', speak: 'とめたーっ！ビッグセーブだーっ！' }
    ],
    pkGoalAway: [
      { id: 'pk_goal_away_01', style: 'pinch', text: '決められた！でも落ち着いていこう！', speak: 'きめられた！でも、おちついて、いこう！' }
    ],
    win: [
      { id: 'win_01', style: 'special', text: '試合終了ーっ！やったー！キミのチームの優勝だー！', speak: 'しあい、しゅうりょうーっ！やったー！キミのチームの、ゆうしょうだー！' }
    ],
    lose: [
      { id: 'lose_01', style: 'calm', text: '試合終了！惜しかったー！次は絶対に勝とう！', speak: 'しあい、しゅうりょう！おしかったー！つぎは、ぜったいに、かとう！' }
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

  const VOICE_MODE_STORAGE_KEY = 'soccer3d_voice_mode';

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
   * 6シーン別の簡易プロシージャルBGM定義（すべて16分／8分ステップのループ構成）
   * 0 = 休符、正の数値 = MIDIノート番号
   */
  const BGM_TRACKS = {
    // 1. タイトル：明るくワクワクするスポーツアニメOP風（Cメジャー・軽快）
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
        72, 0, 76, 79, 84, 0, 79, 76,
        74, 0, 77, 81, 79, 0, 0, 0,
        76, 0, 79, 84, 86, 0, 84, 79,
        81, 79, 76, 74, 72, 0, 0, 0
      ],
      bass: [
        48, 0, 55, 0, 48, 0, 55, 0,
        50, 0, 57, 0, 55, 0, 50, 0,
        52, 0, 59, 0, 57, 0, 52, 0,
        53, 0, 55, 0, 48, 0, 55, 0
      ],
      arp: [
        64, 67, 72, 67, 64, 67, 72, 67,
        65, 69, 74, 69, 67, 71, 74, 71,
        64, 67, 72, 67, 69, 72, 76, 72,
        65, 69, 72, 67, 64, 67, 72, 0
      ]
    },

    // 2. 前半：青空スタジアムの爽やかで元気なアニメサッカー（Fメジャー）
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
        77, 0, 81, 77, 84, 0, 81, 0,
        79, 77, 76, 77, 79, 0, 0, 0,
        77, 0, 81, 84, 86, 0, 84, 81,
        82, 81, 79, 76, 77, 0, 0, 0
      ],
      bass: [
        53, 53, 60, 53, 53, 53, 60, 53,
        55, 55, 62, 55, 48, 48, 55, 48,
        50, 50, 57, 50, 58, 58, 65, 58,
        55, 55, 48, 55, 53, 53, 60, 0
      ],
      arp: [
        65, 69, 72, 69, 65, 69, 72, 69,
        67, 70, 74, 70, 64, 67, 72, 67,
        62, 65, 69, 65, 70, 74, 77, 74,
        67, 70, 72, 67, 65, 69, 72, 69
      ]
    },

    // 3. ハーフタイム：ほのぼのストレッチ＆ベンチ休憩のやさしい曲（Gメジャー・スロー）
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
        79, 0, 76, 0, 74, 0, 71, 74,
        76, 0, 79, 0, 74, 0, 0, 0,
        72, 0, 74, 0, 76, 0, 79, 81,
        79, 0, 76, 74, 79, 0, 0, 0
      ],
      bass: [
        55, 0, 0, 50, 55, 0, 59, 0,
        52, 0, 0, 55, 50, 0, 57, 0,
        48, 0, 0, 52, 55, 0, 59, 0,
        50, 0, 57, 0, 55, 0, 0, 0
      ],
      arp: [
        67, 0, 71, 0, 74, 0, 71, 0,
        64, 0, 67, 0, 71, 0, 69, 0,
        60, 0, 64, 0, 67, 0, 71, 0,
        62, 0, 66, 0, 67, 0, 71, 0
      ]
    },

    // 4. 後半：ギアが一段上がる熱血クライマックス！（Gメジャー・疾走アップテンポ）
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
        79, 79, 83, 86, 88, 0, 86, 83,
        81, 0, 83, 81, 79, 78, 79, 0,
        84, 84, 83, 81, 79, 0, 83, 86,
        88, 86, 84, 81, 86, 0, 0, 0
      ],
      bass: [
        55, 55, 55, 62, 55, 55, 59, 62,
        57, 57, 57, 64, 50, 50, 54, 57,
        48, 48, 52, 55, 52, 52, 55, 59,
        57, 57, 50, 54, 55, 55, 50, 54
      ],
      arp: [
        67, 71, 74, 79, 67, 71, 74, 79,
        69, 72, 76, 81, 66, 69, 74, 78,
        64, 67, 72, 76, 67, 71, 76, 79,
        69, 72, 74, 78, 67, 71, 74, 79
      ]
    },

    // 5. 延長戦：白熱＆緊迫のラストバトル！（Dマイナー・ハイスピード）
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
        74, 0, 77, 81, 82, 0, 81, 77,
        79, 77, 76, 77, 76, 0, 73, 0,
        74, 77, 81, 86, 85, 0, 81, 79,
        77, 76, 74, 73, 74, 0, 0, 0
      ],
      bass: [
        50, 50, 50, 50, 46, 46, 46, 46,
        48, 48, 48, 48, 45, 45, 45, 49,
        50, 50, 50, 53, 46, 46, 48, 48,
        45, 45, 49, 52, 50, 50, 45, 50
      ],
      arp: [
        62, 65, 69, 74, 62, 65, 70, 74,
        64, 67, 72, 76, 61, 64, 69, 73,
        62, 65, 69, 74, 65, 70, 74, 77,
        61, 64, 69, 73, 62, 65, 69, 0
      ]
    },

    // 6. PK戦：心臓の鼓動＆ドキドキ一騎打ちサスペンス（Aマイナー）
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
        69, 0, 0, 72, 71, 0, 0, 0,
        69, 0, 72, 76, 75, 0, 0, 0,
        76, 0, 0, 79, 77, 0, 76, 0,
        72, 0, 71, 0, 69, 0, 0, 0
      ],
      bass: [
        45, 0, 45, 0, 45, 0, 0, 0,
        45, 0, 45, 0, 44, 0, 0, 0,
        45, 0, 45, 0, 41, 0, 0, 0,
        40, 0, 44, 0, 45, 0, 0, 0
      ],
      arp: [
        64, 0, 69, 0, 64, 0, 69, 0,
        64, 0, 69, 0, 63, 0, 68, 0,
        64, 0, 69, 0, 65, 0, 69, 0,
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
      this.lastSpeakTime = 0;
      this.lastPriority = 0;
      this.onCommentaryCallback = null;

      // 実況ボイス方式：'speech'（ブラウザ標準 Web Speech API）または 'file'（音声ファイル優先・玄野武宏）
      this.voiceMode = this._loadSavedVoiceMode();

      // 音声ファイル（MP3/WAV等）再生用キャッシュ＆ステート
      this.manifest = (typeof window !== 'undefined' && window.SOCCER_VOICE_MANIFEST)
        ? window.SOCCER_VOICE_MANIFEST
        : { basePath: './audio/voices/', autoProbe: false, autoProbeExt: 'mp3', files: {} };
      this.audioCache = Object.create(null);    // id -> HTMLAudioElement
      this.missingIds = Object.create(null);    // 読み込み失敗したIDを記憶（無駄な再試行を防止）
      this.currentAudio = null;
      this.isAudioPlaying = false;
      this.preloaded = false;
      this.VOICE_LINES = VOICE_LINES;

      this._initVoices();
      this._initVisibilityAutoMute();
    }

    /** 保存された実況ボイス方式を読み込み（未設定時は 'speech' を既定値にして新方式をお試し可能） */
    _loadSavedVoiceMode() {
      try {
        if (typeof localStorage !== 'undefined') {
          const saved = localStorage.getItem(VOICE_MODE_STORAGE_KEY);
          if (saved === 'file' || saved === 'speech') return saved;
        }
      } catch (e) {
        // ストレージ利用不可時は既定値を使用
      }
      return 'speech';
    }

    /** 実況ボイス方式を切り替え（'speech' ⇄ 'file'）し、設定を保存 */
    setVoiceMode(mode) {
      const next = mode === 'file' ? 'file' : 'speech';
      if (this.voiceMode === next) return;
      this.stopVoice();
      this.voiceMode = next;
      try {
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem(VOICE_MODE_STORAGE_KEY, next);
        }
      } catch (e) {
        // 無視
      }
      if (next === 'file') {
        this.preloadRegisteredVoices();
      }
    }

    getVoiceMode() {
      return this.voiceMode;
    }

    /** 実況方式を切り替えた際に聞き比べ用の短いサンプルセリフを即再生 */
    previewVoiceMode() {
      if (!this.voiceEnabled || this.tabMuted) return;
      this.unlock();
      this.stopVoice();
      this.lastSpeakTime = 0;
      this.say('kickoff', { priority: 3, id: 'kickoff_01' });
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

    /** 登録済み音声ファイルをプリロードして再生遅延をなくす */
    preloadRegisteredVoices() {
      if (this.preloaded) return;
      this.preloaded = true;
      const files = (this.manifest && this.manifest.files) || {};
      const ids = Object.keys(files);
      for (let i = 0; i < ids.length; i++) {
        this._getOrCreateAudio(ids[i]);
      }
    }

    /** 指定IDに紐づく音声ファイルURLを解決（未配置なら null） */
    _resolveAudioUrl(id) {
      if (!id || this.missingIds[id]) return null;
      const m = this.manifest || {};
      const base = m.basePath || './audio/voices/';
      if (m.files && m.files[id]) {
        const fileName = m.files[id];
        return /^(https?:|\/|\.\/|\.\.\/)/.test(fileName) ? fileName : (base + fileName);
      }
      if (m.autoProbe) {
        const ext = m.autoProbeExt || 'mp3';
        return `${base}${id}.${ext}`;
      }
      return null;
    }

    /** HTMLAudioElement をキャッシュ取得 */
    _getOrCreateAudio(id) {
      if (this.missingIds[id]) return null;
      if (this.audioCache[id]) return this.audioCache[id];

      const url = this._resolveAudioUrl(id);
      if (!url || typeof Audio === 'undefined') return null;

      try {
        const audio = new Audio();
        audio.preload = 'auto';
        audio.volume = 1.0;
        audio.src = url;
        audio.addEventListener('error', () => {
          this.missingIds[id] = true;
          delete this.audioCache[id];
          if (this.currentAudio === audio) {
            this.currentAudio = null;
            this.isAudioPlaying = false;
          }
        });
        audio.addEventListener('ended', () => {
          if (this.currentAudio === audio) {
            this.currentAudio = null;
            this.isAudioPlaying = false;
          }
        });
        this.audioCache[id] = audio;
        return audio;
      } catch (e) {
        this.missingIds[id] = true;
        return null;
      }
    }

    /** ユーザー操作時に Web Audio・SpeechSynthesis・音声プリロードを有効化 */
    unlock() {
      try {
        if (!this.ctx) {
          const AudioCtx = window.AudioContext || window.webkitAudioContext;
          if (AudioCtx) {
            this.ctx = new AudioCtx();
            this._createNoiseBuffer();
            this.bgmMasterGain = this.ctx.createGain();
            this.bgmMasterGain.gain.value = this.bgmEnabled ? 0.16 : 0.0001;
            this.bgmMasterGain.connect(this.ctx.destination);
          }
        }
        if (this.ctx && this.ctx.state === 'suspended') {
          this.ctx.resume().catch(() => {});
        }
        this._syncBgmScheduler();
      } catch (e) {
        // 無視
      }
      this._initVoices();
      this._unlockSpeech();
      if (this.voiceMode === 'file') {
        this.preloadRegisteredVoices();
      }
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
      this.bgmStep = 0;
      if (this.ctx) {
        this.bgmNextTime = this.ctx.currentTime + 0.06;
      }
      this._syncBgmScheduler();
    }

    getCurrentBgm() {
      return this.bgmTrack;
    }

    _syncBgmScheduler() {
      const shouldRun = Boolean(
        this.ctx &&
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

      const stepDur = (60 / track.bpm) / (track.stepSubdiv || 2);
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

      // シーン別パーカッション
      const ds = track.drumStyle;
      if (ds === 'light') {
        if (step % 4 === 0) this._bgmKick(t, 0.22);
        if (step % 2 === 1) this._bgmHat(t, 0.05);
      } else if (ds === 'pop') {
        if (step % 4 === 0) this._bgmKick(t, 0.28);
        if (step % 4 === 2) this._bgmSnare(t, 0.13);
        if (step % 2 === 1) this._bgmHat(t, 0.06);
      } else if (ds === 'soft') {
        if (step % 8 === 0) this._bgmKick(t, 0.14);
        if (step % 4 === 2) this._bgmHat(t, 0.035);
      } else if (ds === 'drive') {
        if (step % 4 === 0 || step % 8 === 5) this._bgmKick(t, 0.30);
        if (step % 4 === 2) this._bgmSnare(t, 0.16);
        this._bgmHat(t, step % 2 === 0 ? 0.05 : 0.08);
      } else if (ds === 'intense') {
        if (step % 2 === 0) this._bgmKick(t, 0.30);
        if (step % 4 === 2 || step === 15 || step === 31) this._bgmSnare(t, 0.18);
        this._bgmHat(t, 0.07);
      } else if (ds === 'heartbeat') {
        // PK戦：心臓の鼓動「ドクン…ドクン…」＋繊細な刻み
        if (step % 8 === 0) this._bgmKick(t, 0.38, 92, 40);
        if (step % 8 === 2) this._bgmKick(t, 0.24, 78, 36);
        if (step % 4 === 3) this._bgmHat(t, 0.05);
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

    /** 再生中の音声ファイルおよび読み上げを即停止 */
    stopVoice() {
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
      this.isSpeechPlaying = false;
      this.currentUtterance = null;

      try {
        if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
          window.speechSynthesis.cancel();
        }
      } catch (e) {
        // 無視
      }
      this._syncBgmScheduler();
    }

    /** 現在なにかの実況音声（ファイルまたはTTS）が再生中か */
    _isSpeakingNow() {
      if (this.isAudioPlaying || this.isSpeechPlaying) return true;
      try {
        if (typeof window !== 'undefined' && 'speechSynthesis' in window && window.speechSynthesis.speaking) {
          return true;
        }
      } catch (e) {
        // 無視
      }
      return false;
    }

    /** 登録済みファイル数などのステータスを返す（デバッグ・確認用） */
    getVoiceStatus() {
      let total = 0;
      let withFile = 0;
      const keys = Object.keys(VOICE_LINES);
      for (let i = 0; i < keys.length; i++) {
        const list = VOICE_LINES[keys[i]];
        for (let j = 0; j < list.length; j++) {
          total++;
          if (this._resolveAudioUrl(list[j].id)) withFile++;
        }
      }
      return {
        totalLines: total,
        audioFileCount: withFile,
        fallbackCount: total - withFile,
        autoProbe: Boolean(this.manifest && this.manifest.autoProbe),
        speechVoiceName: this.jaVoice ? this.jaVoice.name : null
      };
    }

    /**
     * 日本語実況を再生
     * - voiceMode === 'speech'：ブラウザ標準 Web Speech API で感情・抑揚付きリアルタイム実況
     * - voiceMode === 'file'：音声ファイル（WAV/MP3）優先再生＋未配置のみ Web Speech API フォールバック
     * @param {string} key VOICE_LINES のキーまたは直接テキスト
     * @param {object} opts { priority: 1|2|3, text?: string, id?: string, pitch?: number, rate?: number }
     */
    say(key, opts = {}) {
      const priority = opts.priority !== undefined ? opts.priority : 2;
      const now = performance.now();

      // 連続発声の間隔制御（ゴール・ひっさつ等の重要度3は即割り込み許可、通常パス等の重要度1は間隔を空ける）
      const cooldown = priority >= 3 ? 300 : (priority === 2 ? 1100 : 3200);
      if (now - this.lastSpeakTime < cooldown && priority <= this.lastPriority && priority < 3) {
        return;
      }

      const pool = VOICE_LINES[key];
      let chosen = null;

      if (pool && pool.length > 0) {
        if (opts.id) {
          chosen = pool.find(item => item.id === opts.id) || null;
        }
        if (!chosen) {
          if (this.voiceMode === 'file') {
            const withAudio = pool.filter(item => Boolean(this._resolveAudioUrl(item.id)));
            const candidates = withAudio.length > 0 ? withAudio : pool;
            chosen = candidates[Math.floor(Math.random() * candidates.length)];
          } else {
            chosen = pool[Math.floor(Math.random() * pool.length)];
          }
        }
      }

      const displayText = opts.text || (chosen ? chosen.text : key);
      if (!displayText) return;

      // ブラウザ音声合成は自然な日本語文（漢字交じり＋略語のみ読み補正）の方が抑揚・感情が豊かになる
      const speechText = toNaturalSpeechText(opts.text || (chosen ? chosen.text : displayText));
      const voiceId = opts.id || (chosen ? chosen.id : null);
      const styleName = (chosen && chosen.style) || (priority >= 3 ? 'excited' : 'normal');

      const prevSpeakTime = this.lastSpeakTime;
      const prevPriority = this.lastPriority;
      this.lastSpeakTime = now;
      this.lastPriority = priority;

      // 画面上の吹き出し実況テロップは常に表示（ミュート時でも楽しめる）
      if (this.onCommentaryCallback) {
        this.onCommentaryCallback(displayText);
      }

      if (!this.voiceEnabled || this.tabMuted) return;

      // 再生中の割り込み制御（大事な実況は前の発話を即キャンセルして再生、重要度1は再生中を邪魔しない）
      if (priority >= 3) {
        this.stopVoice();
      } else if (this._isSpeakingNow()) {
        if (priority <= 1) return;
        if (prevPriority >= 3 && now - prevSpeakTime < 1400) return;
        this.stopVoice();
      }

      // モードが 'file' のときだけ音声ファイル（玄野武宏WAV等）を優先再生
      if (this.voiceMode === 'file') {
        const audio = voiceId ? this._getOrCreateAudio(voiceId) : null;
        if (audio) {
          this._playAudioFile(audio, voiceId, speechText, styleName, opts);
          return;
        }
      }

      // ブラウザ標準 Web Speech API リアルタイム日本語実況
      this._speakWebSpeech(speechText, styleName, opts);
    }

    /** 音声ファイルを再生（失敗時は即座に Web Speech API へフォールバック） */
    _playAudioFile(audio, voiceId, fallbackSpeakText, styleName, opts) {
      try {
        this.currentAudio = audio;
        this.isAudioPlaying = true;
        this._syncBgmScheduler();
        audio.currentTime = 0;
        const playPromise = audio.play();
        if (playPromise && typeof playPromise.catch === 'function') {
          playPromise.catch(() => {
            // ファイル破損・404・自動再生制限などで失敗した場合は即フォールバック
            if (this.currentAudio === audio) {
              this.currentAudio = null;
              this.isAudioPlaying = false;
              this._syncBgmScheduler();
            }
            if (audio.error) {
              this.missingIds[voiceId] = true;
              delete this.audioCache[voiceId];
            }
            if (this.voiceEnabled && !this.tabMuted) {
              this._speakWebSpeech(fallbackSpeakText, styleName, opts);
            }
          });
        }
      } catch (e) {
        this.currentAudio = null;
        this.isAudioPlaying = false;
        this._syncBgmScheduler();
        this._speakWebSpeech(fallbackSpeakText, styleName, opts);
      }
    }

    /** ブラウザ標準 Web Speech API による感情・テンション調整済み日本語実況 */
    _speakWebSpeech(speakText, styleName, opts = {}) {
      if (!this.voiceEnabled || this.tabMuted) return;
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;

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

        // Chrome / Android Silk の途中切断バグ防止のため参照を保持し、BGMダッキングと連動
        this.currentUtterance = utter;
        utter.onstart = () => {
          if (this.currentUtterance === utter) {
            this.isSpeechPlaying = true;
            this._syncBgmScheduler();
          }
        };
        const finish = () => {
          if (this.currentUtterance === utter) {
            this.currentUtterance = null;
            this.isSpeechPlaying = false;
            this._syncBgmScheduler();
          }
        };
        utter.onend = finish;
        utter.onerror = finish;

        synth.speak(utter);
      } catch (e) {
        this.currentUtterance = null;
        this.isSpeechPlaying = false;
      }
    }

    /** 各種効果音をWeb Audioで合成再生 */
    sfx(name) {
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
          case 'card':
            // ファウル・カード提示時のインパクト音
            this._whistle(0.42, now);
            this._tone(440, 293, 0.26, 'sawtooth', 0.16, now + 0.18);
            this._tone(220, 146, 0.30, 'triangle', 0.22, now + 0.22);
            break;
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
