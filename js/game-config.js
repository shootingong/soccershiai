/**
 * ゲーム全体の設定・バランス定数・フォーメーション・確率計算
 * Fire HD 8（縦向き 1280×800）でのプレイ感と要件仕様に最適化
 */
(function (root) {
  'use strict';

  const SoccerGame = (root.SoccerGame = root.SoccerGame || {});

  /** ピッチ＆ゴール寸法（22人が十分に余裕を持って走れる広さの3Dスタジアム） */
  const PITCH = {
    width: 56,          // X: -28 〜 +28
    length: 88,         // Z: -44 〜 +44（-44 が相手ゴール、+44 が自陣ゴール）
    halfW: 28,
    halfL: 44,
    // ゴール寸法（2.2頭身ちびキャラGKがダイブして迫力が出るサイズ）
    goalWidth: 8.6,
    goalHeight: 3.6,
    goalDepth: 2.5,
    // ペナルティエリア＆ゴールエリア
    penaltyW: 30,       // X: -15 〜 +15
    penaltyD: 14.5,     // ゴールラインから 14.5
    goalAreaW: 15,      // X: -7.5 〜 +7.5
    goalAreaD: 5.5,     // ゴールラインから 5.5
    penaltySpotD: 10.5, // ペナルティスポットのゴールラインからの距離
    centerCircleR: 8.5
  };

  /** 試合時間プリセット（タイトル画面で5歳児・親子が選べる2択） */
  const MATCH_LENGTHS = {
    short:  { id: 'short',  label: 'みじかい', clock: '1:30', halfSec: 90,  extraSec: 60 },
    normal: { id: 'normal', label: 'ふつう',   clock: '3:00', halfSec: 180, extraSec: 90 }
  };

  /** 試合時間設定（秒） */
  const MATCH = {
    halfDurationSec: 180,     // 前半3分・後半3分（みじかい選択時は90秒）
    halftimeBreakSec: 10,     // 各ピリオド間（後半・延長前半・延長後半・PK前）の小休止アニメーション時間（10秒）
    extraHalfDurationSec: 90, // 同点時の延長戦（延長前半1.5分・延長後半1.5分）
    pkStandardRounds: 5       // PK戦は基本5本勝負＋同点時サドンデス
  };

  /** 移動・アクション速度（選手の走る速度を半分にしてさらに遊びやすく調整） */
  const SPEED = {
    dribble: 3.2,         // ボール保持時のドリブル速度（従来の半分）
    supportRun: 3.1,      // オフザボールの味方・敵の基本移動速度（従来の半分）
    chaseRun: 4.4,        // スライディング指令でボールへ走る速度（従来の半分）
    gkMove: 3.3,          // GKの横移動速度（従来の半分）
    slideBurst: 6.8,      // スライディング突進速度
    slideDuration: 0.48,  // スライディング継続時間（秒）
    passSpeed: 21.0,        // 通常パスボールの基準初速（1.0倍時）
    normalShotMinDur: 0.78, // 通常シュートの基準最短飛行時間（1.0倍時）
    normalShotMaxDur: 1.38, // 超ロングシュートの基準最長飛行時間（1.0倍時）
    randomSpeedMin: 0.68,   // 通常パス・通常シュートのランダム速度倍率（下限：緩急を残しつつモッサリ防止）
    randomSpeedMax: 1.0,    // 通常パス・通常シュートのランダム速度倍率（上限：標準速）
    specialShotDur: 1.05,   // ひっさつシュートの飛行時間（そのまま維持）
    gkThrowSpeed: 19.5      // GKキャッチ後のスロー速度
  };

  /** 守備・奪取・インターセプト・ファウル／カード判定設定 */
  const DEFENSE = {
    shadowDistMin: 4.8,     // 並走時に保つ最小距離
    shadowDistMax: 7.0,     // 並走時に保つ最大距離
    slideTriggerDist: 3.3,  // この距離まで近づくとスライディング開始
    slideStealChance: 0.50, // スライディング奪取率 50%
    rearFoulChance: 0.50,   // 後方からのスライディング奪取時にファウルになる確率 50%
    yellowCardChance: 0.20, // ファウルのうちイエローカードになる確率 20%
    redCardChance: 0.05,    // ファウルのうちレッドカードになる確率 5%
    specialCatchClashChance: 0.20, // ひっさつシュートをGKがいったん受け止めてブルブル対決になる確率（敵味方とも20%）
    specialClashBreakChance: 0.50, // ブルブル焦らし後にGKを吹っ飛ばしてゴールになる確率 50%（残り50%は完全キャッチ）
    interceptRadius: 2.15,  // パス軌道上のインターセプト判定半径
    trapMissChance: 0.05,   // パス／スロー受け取り時にトラップミスでボールがこぼれる確率（5%）
    enemyDirectShotChance: 0.45, // 敵のゴール前クロス時にヘディング／ボレーで直接合わせてくる確率（45%）
    enemySlideInterval: 3.3,// 敵がスライディングを仕掛ける目安間隔（秒）
    stunDurationSteal: 1.15,// ボールを奪われて転んだときの硬直（秒）
    stunDurationMiss: 0.85, // スライディング空振り時の硬直（秒）
    // 自陣滞留・鳥かご潰し用ハイプレス設定（標準バランス）
    highPress: {
      buildupGraceSec: 1.5,       // GKキャッチ・セットプレー・奪取直後のビルドアップ猶予（秒）
      ownHalfTriggerZ: 0.0,       // 自陣判定ライン（Z > 0）
      resetOppHalfZ: -2.0,        // 敵陣侵入でリセットするZライン（Z <= -2.0）
      stage1Sec: 3.0,             // ハイプレス開始秒数（3秒〜）
      stage2Sec: 6.0,             // 全力ゲーゲンプレス開始秒数（6秒〜）
      normalChaseCount: 2,        // 通常プレス人数（1人寄せ＋1人パスコース牽制）
      stage1ChaseCount: 3,        // ハイプレス人数（1人寄せ＋2人パスコース封鎖）
      stage2ChaseCount: 4,        // 全力プレス人数（1人寄せ＋3人パスコース封鎖）
      graceSpeedMult: 0.88,       // ビルドアップ猶予中の牽制速度倍率
      farApproachSpeedMult: 1.42, // 12m以上離れているときの間合い詰めスプリント倍率（約4.4 m/s）
      stage1SpeedMult: 1.48,      // ハイプレス速度倍率（約4.6 m/s：ドリブルを大きく上回る猛追）
      stage2SpeedMult: 1.72,      // 全力プレス速度倍率（約5.3 m/s：鳥かごを確実に包囲奪取）
      stage1SlideInterval: 2.2,   // ハイプレス時の敵スライディング間隔（秒）
      stage2SlideInterval: 1.35,  // 全力プレス時の敵スライディング間隔（秒）
      stage1InterceptBonus: 1.8,  // ハイプレス時のパス飛翔中インターセプト反応半径ボーナス（m）
      stage2InterceptBonus: 3.4   // 全力プレス時のパス飛翔中インターセプト反応半径ボーナス（m）
    }
  };

  /** 長押しダッシュ＆各選手スタミナゲージ設定 */
  const DASH = {
    speedMultiplier: 1.5,   // 長押しダッシュ時の移動速度倍率（1.5倍）
    drainSec: 5.0,          // ダッシュ5秒で空になる
    recoverSec: 10.0,       // 非ダッシュ時10秒で満タンに回復
    holdThresholdSec: 0.16  // タップしたままこの秒数以上長押しでダッシュ発動
  };

  /** ドリブルフェイント技（またぎステップ／くるりんターン）設定 */
  const FEINT = {
    duration: 0.54,         // フェイント動作＆スライディング回避有効時間（秒）
    cooldown: 2.2,          // 連打防止クールダウン（秒）
    speedMultiplier: 1.48,  // 切り返し加速倍率
    dodgeTensionBonus: 5,   // 敵スライディング／プレスを華麗にかわした時のテンションボーナス
    dodgeDetectRadius: 4.8  // 近接プレスをかわした判定半径（m）
  };

  /** 通常シュート＆フリーキック共通「空中あと曲げカーブ（SOC-04拡張）」設定 */
  const CURVE_SHOT = {
    swipeThresholdPx: 26,   // 水平スワイプ判定の移動距離しきい値（px）
    maxQToTrigger: 0.80,    // ゴール到達率 q がこの値未満の間は空中カーブ発動OK
    goalProbBonus: 0.04,    // カーブ成功時のゴール確率アップ幅（+4%）
    tensionBonus: 2,        // 通常シュートでカーブ成功時のテンションボーナス（+2%）
    fkWallDodgeBonus: 3,    // FKで壁をカーブ回避したときの追加テンションボーナス（+3%）
    fkExtraDurSec: 0.18,    // FK通常シュート時にスワイプしやすいよう与える飛行余裕時間（秒）
    bendMin: 2.4,           // 通常シュート最小カーブ膨らみ量（m）
    bendMax: 5.0,           // 通常シュート最大カーブ膨らみ量（m）
    fkBendMin: 3.4,         // FK壁回避時の最小カーブ膨らみ量（m）
    fkBendMax: 5.8          // FK壁回避時の最大カーブ膨らみ量（m）
  };

  /**
   * テンションゲージ上昇バランス
   * ・好プレー（シュート／ダイレクト／奪取／カット／GKキャッチ／パス成功）を主軸にして操作の気持ちよさを最大化
   * ・点差に応じた倍率補正により、負けている側ほど1回の好プレーで大きく溜まり逆転ドラマが生まれるバランス
   */
  const TENSION = {
    max: 100,
    perSecond: 0.08,        // 時間経過は控えめな下支え（6分で約29%）
    // 好プレーによる上昇
    onPassComplete: 3,      // パス／浮き球パスが味方に通ったとき
    onNormalShot: 10,       // 通常シュートを打ったとき
    onDirectShot: 16,       // 浮き球ダイレクト（ヘディング／ボレー）を打ったとき
    onStealSuccess: 8,      // スライディングでボールを奪ったとき
    onInterceptSuccess: 8,  // パスをインターセプト（カット）したとき
    onKeeperCatch: 12,      // GKキャッチ／ミラクルキャッチ成功時
    // 失点・被弾時のくやしさ上昇（控えめにして相手への必殺献上を防ぐ）
    onGoalConceded: 15,     // 失点時の闘志（「ぜったい取り返すぞ！」）
    onBallStolen: 5,        // ボールを奪われたときの悔しさ（控えめ）
    onPassIntercepted: 4,   // パスをカットされたときの悔しさ（控えめ）
    // 反則ペナルティ＆自陣パス稼ぎ防止ルール
    onFoulPenalty: 5,       // ファウルをした側のテンション減少（-5%）
    ownHalfDeepZ: 18.0,     // 自陣深いエリア（ゴール前〜PA周辺）の境界Z
    ownHalfMinForwardGain: 4.0, // 自陣内でテンション＆コンボ対象になる最低前進距離（m）
    ownHalfDeepMinForwardGain: 6.0, // 自陣深いエリアから前進と認める最低前進距離（m）
    maxOwnHalfPassGainsPerPossession: 2, // 1ポゼッション内で自陣パスからテンション獲得できる上限回数
    // 点差に応じた獲得倍率（時間経過以外のアクション上昇に適用）
    scoreDiffMult: {
      behind2Plus: 1.60,    // 2点以上負け：ぎゃくてんパワー大
      behind1: 1.30,        // 1点負け：ぎゃくてんパワー
      tied: 1.00,           // 同点
      ahead1Home: 0.85,     // 1点勝ち（キミ）
      ahead2PlusHome: 0.70, // 2点以上勝ち（キミ）
      ahead1Away: 0.78,     // 1点勝ち（ライバル）
      ahead2PlusAway: 0.55  // 2点以上勝ち（ライバル：理不尽な連発を抑制）
    }
  };

  /**
   * パスコンボ（連続パス成功ボーナス）設定
   * テンポよく味方へパスをつなぐほどテンションが大きく溜まり、連携プレーの気持ちよさが倍増する
   */
  const PASS_COMBO = {
    triggerCount: 3,       // 3回連続パス成功で「🔥 コンボパス!!」発動
    maxBonusCount: 5,      // 1回の攻撃で追加ボーナスが入るコンボ上限（荒稼ぎ防止）
    maxCyclesPerPossession: 1, // 1ポゼッション内でコンボ大型ボーナスを発動できる上限サイクル数
    timeoutSec: 7.5,       // ドリブル保持のままこの秒数パスしないとコンボ終了
    bonusAtTrigger: 8,     // 3コンボ達成時の追加テンション（通常パス+3と合わせて+11%）
    bonusPerExtra: 6,      // 4・5コンボ目の追加テンション（通常パス+3と合わせて+9%）
    comboShotBonus: 5      // 3コンボ以上つないだ直後の通常シュートに追加ボーナス
  };

  /**
   * GK＋4-3-3 フォーメーション定義（標準バランス）
   * ホーム側基準（自ゴール +44、相手ゴール -44 へ向かって攻める）
   * アウェイ側は x, z を反転して使用
   */
  const FORMATION_433 = [
    { role: 'GK',  num: '1',  variant: 0, x:   0, z: 41.2, name: 'キーパー' },
    { role: 'LB',  num: '2',  variant: 1, x: -19, z: 26.5, name: 'ひだりまもり' },
    { role: 'LCB', num: '4',  variant: 2, x:  -7, z: 28.5, name: 'まもり' },
    { role: 'RCB', num: '5',  variant: 3, x:   7, z: 28.5, name: 'まもり' },
    { role: 'RB',  num: '3',  variant: 0, x:  19, z: 26.5, name: 'みぎまもり' },
    { role: 'LCM', num: '6',  variant: 3, x: -14, z: 13.5, name: 'ひだりまんなか' },
    { role: 'CM',  num: '8',  variant: 2, x:   0, z: 16.0, name: 'まんなか' },
    { role: 'RCM', num: '7',  variant: 1, x:  14, z: 13.5, name: 'みぎまんなか' },
    { role: 'LW',  num: '11', variant: 1, x: -18, z:  2.8, name: 'ひだりせめ' },
    { role: 'ST',  num: '10', variant: 0, x:   0, z:  1.6, name: 'エース' },
    { role: 'RW',  num: '9',  variant: 2, x:  18, z:  2.8, name: 'みぎせめ' }
  ];

  /**
   * かんたん作戦（フォーメーション3種）
   * 既存の11人スロット（index 0〜10）に対応し、試合中・ハーフタイム中でも瞬時に陣形＆AI行動を切替可能
   */
  const FORMATIONS = {
    balance: {
      id: 'balance',
      label: 'バランス',
      code: '4-3-3',
      icon: '⚖️',
      desc: 'せめも まもりも バランスよく！',
      lineShiftZ: 0,
      supportFwdBonus: 0,
      defShadowCount: 3,
      slots: FORMATION_433.map(s => ({ role: s.role, x: s.x, z: s.z }))
    },
    attack: {
      id: 'attack',
      label: 'せめる',
      code: '3-3-4',
      icon: '⚔️',
      desc: '4にんで どんどん ゴールを ねらう！',
      lineShiftZ: -5.5,
      supportFwdBonus: 3.6,
      defShadowCount: 2,
      slots: [
        { role: 'GK',  x:   0, z: 41.2 }, // 0: #1 GK
        { role: 'LCB', x: -13, z: 26.5 }, // 1: #2 3バック左
        { role: 'LCB', x:   0, z: 28.0 }, // 2: #4 3バック中央
        { role: 'RCB', x:  13, z: 26.5 }, // 3: #5 3バック右
        { role: 'LCM', x: -16, z: 11.0 }, // 4: #3 中盤左（攻撃参加）
        { role: 'CM',  x:   0, z: 12.5 }, // 5: #6 中盤中央
        { role: 'RCM', x:  16, z: 11.0 }, // 6: #8 中盤右
        { role: 'ST',  x:  -6, z:  2.0 }, // 7: #7 前線ツートップ左
        { role: 'LW',  x: -19, z:  2.4 }, // 8: #11 左ウイング
        { role: 'ST',  x:   6, z:  1.6 }, // 9: #10 エース（ツートップ右）
        { role: 'RW',  x:  19, z:  2.4 }  // 10: #9 右ウイング
      ]
    },
    defense: {
      id: 'defense',
      label: 'まもる',
      code: '5-3-2',
      icon: '🛡️',
      desc: '5にんの かべで ゴールを がっちり まもる！',
      lineShiftZ: 6.5,
      supportFwdBonus: -2.6,
      defShadowCount: 4,
      slots: [
        { role: 'GK',  x:   0, z: 41.2 }, // 0: #1 GK
        { role: 'LB',  x: -20, z: 25.5 }, // 1: #2 左ウイングバック
        { role: 'LCB', x: -10, z: 30.5 }, // 2: #4 左ストッパー
        { role: 'RCB', x:  10, z: 30.5 }, // 3: #5 右ストッパー
        { role: 'RB',  x:  20, z: 25.5 }, // 4: #3 右ウイングバック
        { role: 'LCB', x:   0, z: 32.0 }, // 5: #6 センタースイーパー（5バック中央）
        { role: 'CM',  x:   0, z: 19.5 }, // 6: #8 ボランチ
        { role: 'RCM', x:  13, z: 17.0 }, // 7: #7 右中盤
        { role: 'LCM', x: -13, z: 17.0 }, // 8: #11 左中盤
        { role: 'ST',  x:  -7, z:  3.6 }, // 9: #10 ツートップ左
        { role: 'ST',  x:   7, z:  3.6 }  // 10: #9 ツートップ右
      ]
    }
  };

  /**
   * ひっさつシュート全14種マスターカタログ（各技ごとの専用エフェクト・専用軌道・カットイン色・キャッチ許容幅）
   * 現時点では全14種をキミ・ライバルの両チームで使用可能（将来のトーナメント振り分け用に defaultTeam を保持）
   */
  const SPECIAL_SHOT_CATALOG = [
    // --- 既存7種 ---
    {
      id: 'dragon_fire',
      name: 'ドラゴンファイヤーシュート!!',
      defaultTeam: 'home',
      dur: 1.24,
      pGoalLine: 0.68,
      catchWindow: 0.30,
      shockColor: '#f97316',
      cutinTheme: 'dragon'
    },
    {
      id: 'thunder_bolt',
      name: 'サンダーボルトシュート!!',
      defaultTeam: 'home',
      dur: 1.32,
      pGoalLine: 0.70,
      catchWindow: 0.28,
      shockColor: '#fde047',
      cutinTheme: 'thunder'
    },
    {
      id: 'miracle_rainbow',
      name: 'ミラクルレインボーほう!!',
      defaultTeam: 'home',
      dur: 1.38,
      pGoalLine: 0.72,
      catchWindow: 0.28,
      shockColor: '#38bdf8',
      cutinTheme: 'rainbow'
    },
    {
      id: 'galaxy_meteor',
      name: 'ギャラクシーメテオシュート!!',
      defaultTeam: 'home',
      dur: 1.56,
      pGoalLine: 0.76,
      catchWindow: 0.26,
      shockColor: '#c084fc',
      cutinTheme: 'meteor'
    },
    {
      id: 'blaze_tiger',
      name: 'ブレイズタイガーシュート!!',
      defaultTeam: 'away',
      dur: 1.26,
      pGoalLine: 0.68,
      catchWindow: 0.30,
      shockColor: '#fb923c',
      cutinTheme: 'tiger'
    },
    {
      id: 'dark_hurricane',
      name: 'ダークハリケーンほう!!',
      defaultTeam: 'away',
      dur: 1.62,
      pGoalLine: 0.72,
      catchWindow: 0.27,
      shockColor: '#6366f1',
      cutinTheme: 'hurricane'
    },
    {
      id: 'crimson_fang',
      name: 'クリムゾンファング!!',
      defaultTeam: 'away',
      dur: 1.32,
      pGoalLine: 0.69,
      catchWindow: 0.27,
      shockColor: '#ef4444',
      cutinTheme: 'crimson'
    },
    // --- 新規7種（キャッチの遊びを広げる多彩なタイミング＆ギミック） ---
    {
      id: 'ice_freeze',
      name: 'アイスフリーズシュート!!',
      defaultTeam: 'away',
      dur: 1.68,
      pGoalLine: 0.74,
      catchWindow: 0.27,
      shockColor: '#38bdf8',
      cutinTheme: 'ice'
    },
    {
      id: 'phantom_warp',
      name: 'ファントムワープシュート!!',
      defaultTeam: 'away',
      dur: 1.54,
      pGoalLine: 0.72,
      catchWindow: 0.27,
      shockColor: '#a855f7',
      cutinTheme: 'warp'
    },
    {
      id: 'jumping_bound',
      name: 'ジャンピングバウンドほう!!',
      defaultTeam: 'home',
      dur: 1.58,
      pGoalLine: 0.72,
      catchWindow: 0.28,
      shockColor: '#4ade80',
      cutinTheme: 'bound'
    },
    {
      id: 'phantom_bubble',
      name: 'ゆらゆらファントムバブル!!',
      defaultTeam: 'away',
      dur: 2.16,
      pGoalLine: 0.76,
      catchWindow: 0.30,
      shockColor: '#67e8f9',
      cutinTheme: 'bubble'
    },
    {
      id: 'mach_sonic',
      name: 'マッハソニックシュート!!',
      defaultTeam: 'home',
      dur: 0.92,
      pGoalLine: 0.66,
      catchWindow: 0.25,
      shockColor: '#22d3ee',
      cutinTheme: 'sonic'
    },
    {
      id: 'tornado_boomerang',
      name: 'トルネードブーメラン!!',
      defaultTeam: 'away',
      dur: 1.60,
      pGoalLine: 0.72,
      catchWindow: 0.27,
      shockColor: '#f59e0b',
      cutinTheme: 'boomerang'
    },
    {
      id: 'shadow_triple',
      name: 'シャドウトリプルシュート!!',
      defaultTeam: 'home',
      dur: 1.48,
      pGoalLine: 0.71,
      catchWindow: 0.28,
      shockColor: '#c084fc',
      cutinTheme: 'triple'
    }
  ];

  /** チーム別使用可能ひっさつ一覧（現仕様では両チームとも全14種を共通利用） */
  const SPECIAL_SHOTS = {
    home: SPECIAL_SHOT_CATALOG,
    away: SPECIAL_SHOT_CATALOG
  };

  /** IDからひっさつ定義を即時検索するマップ */
  const SPECIAL_SHOT_BY_ID = {};
  SPECIAL_SHOT_CATALOG.forEach((s) => {
    SPECIAL_SHOT_BY_ID[s.id] = s;
  });

  /** 後方互換用の技名リスト */
  const SPECIAL_SHOT_NAMES = {
    home: SPECIAL_SHOTS.home.map((s) => s.name),
    away: SPECIAL_SHOTS.away.map((s) => s.name)
  };

  /**
   * 位置から通常シュートの得点率（0〜1）とゾーン情報を算出する
   * 要件目安：
   *   - ハーフウェイラインより手前からの超ロングシュート: 2%
   *   - 敵陣（ペナルティエリア外）: 3%〜16%
   *   - ペナルティエリア内: 約25%
   *   - ゴールエリア内: 約75%
   *
   * @param {number} x シュート地点のX
   * @param {number} z シュート地点のZ
   * @param {number} targetGoalZ 相手ゴールのZ座標（ホーム攻撃時 -44 / アウェイ攻撃時 +44）
   */
  function computeNormalShotGoalChance(x, z, targetGoalZ) {
    const distZ = Math.abs(targetGoalZ - z);
    const absX = Math.abs(x);

    // ゴールエリア内（約75%：だいチャンス!!）
    if (distZ <= PITCH.goalAreaD && absX <= PITCH.goalAreaW / 2) {
      const centerBonus = (1 - Math.min(1, absX / (PITCH.goalAreaW / 2))) * 0.06;
      const prob = Math.min(0.82, 0.72 + centerBonus);
      return {
        prob,
        zone: 'goalArea',
        label: `ゴールエリア内！（大チャンス 約${Math.round(prob * 100)}%）`,
        isHot: true,
        isSuperHot: true
      };
    }

    // ペナルティエリア内（約25%：チャンス！）
    if (distZ <= PITCH.penaltyD && absX <= PITCH.penaltyW / 2) {
      const t = Math.max(0, Math.min(1, (distZ - PITCH.goalAreaD) / (PITCH.penaltyD - PITCH.goalAreaD)));
      const angleFactor = 1 - Math.min(1, absX / (PITCH.penaltyW / 2)) * 0.22;
      // エリア内平均が約25%になるよう分布（手前約20%〜ゴールエリア際約34%）
      const prob = (0.33 - t * 0.13) * angleFactor;
      return {
        prob,
        zone: 'penaltyArea',
        label: `ペナルティエリア内（チャンス 約${Math.round(prob * 100)}%）`,
        isHot: true,
        isSuperHot: false
      };
    }

    // 敵陣（ペナルティエリア外〜ハーフウェイライン：3%〜16%）
    if (distZ <= PITCH.halfL) {
      const t = Math.max(0, Math.min(1, (distZ - PITCH.penaltyD) / (PITCH.halfL - PITCH.penaltyD)));
      const prob = 0.16 - t * 0.13; // 16% → 3%
      return {
        prob,
        zone: 'attackHalf',
        label: `ミドルシュート圏（約${Math.round(prob * 100)}%）`,
        isHot: false,
        isSuperHot: false
      };
    }

    // ハーフウェイラインより手前（超ロングシュート：2%）
    return {
      prob: 0.02,
      zone: 'longRange',
      label: '超ロングシュート！（約2%）',
      isHot: false,
      isSuperHot: false
    };
  }

  /** 全エンジンモジュール共通の軽量数学ユーティリティ */
  const MathUtil = {
    clamp(v, lo, hi) {
      return v < lo ? lo : (v > hi ? hi : v);
    },
    dist2D(x1, z1, x2, z2) {
      return Math.hypot(x2 - x1, z2 - z1);
    },
    lerpAngle(current, target, factor) {
      let diff = target - current;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      return current + diff * factor;
    }
  };

  SoccerGame.MathUtil = MathUtil;

  SoccerGame.Config = {
    PITCH,
    MATCH,
    MATCH_LENGTHS,
    SPEED,
    DEFENSE,
    DASH,
    FEINT,
    CURVE_SHOT,
    TENSION,
    PASS_COMBO,
    FORMATION_433,
    FORMATIONS,
    SPECIAL_SHOTS,
    SPECIAL_SHOT_BY_ID,
    SPECIAL_SHOT_NAMES,
    computeNormalShotGoalChance
  };
})(window);
