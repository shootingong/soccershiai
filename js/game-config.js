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

  /** 試合時間設定（秒） */
  const MATCH = {
    halfDurationSec: 180,     // 前半3分・後半3分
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
    randomSpeedMin: 0.5,    // 通常パス・通常シュートのランダム速度倍率（下限：半速）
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
    stunDurationMiss: 0.85  // スライディング空振り時の硬直（秒）
  };

  /** 長押しダッシュ＆各選手スタミナゲージ設定 */
  const DASH = {
    speedMultiplier: 1.5,   // 長押しダッシュ時の移動速度倍率（1.5倍）
    drainSec: 5.0,          // ダッシュ5秒で空になる
    recoverSec: 10.0,       // 非ダッシュ時10秒で満タンに回復
    holdThresholdSec: 0.16  // タップしたままこの秒数以上長押しでダッシュ発動
  };

  /**
   * テンションゲージ上昇バランス
   * 1試合（前後半合計6分＝360秒）で両チーム合計4本前後のひっさつシュートが出るバランス
   */
  const TENSION = {
    max: 100,
    perSecond: 0.11,      // 時間経過は控えめ（6分で約40%）
    onNormalShot: 11,     // 通常シュートを打ったときに大きく上昇
    onDirectShot: 15,     // 浮き球ダイレクト（ヘディング／ボレー）時はさらに少し多めに上昇
    onBallStolen: 16,     // ボールを奪われたときに特に大きく上昇
    onPassIntercepted: 14,// パスをインターセプトされたときも大きく上昇
    onGoalConceded: 8     // 失点時も少し闘志が燃える
  };

  /**
   * GK＋4-3-3 フォーメーション定義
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
   * ひっさつシュート詳細定義（各技ごとの専用エフェクト・専用軌道・カットイン色）
   * ホーム4種・アウェイ3種の計7バリエーション
   */
  const SPECIAL_SHOTS = {
    home: [
      {
        id: 'dragon_fire',
        name: 'ドラゴンファイヤーシュート!!',
        team: 'home',
        dur: 1.08,
        pGoalLine: 0.68,
        shockColor: '#f97316',
        cutinTheme: 'dragon'
      },
      {
        id: 'thunder_bolt',
        name: 'サンダーボルトシュート!!',
        team: 'home',
        dur: 1.18,
        pGoalLine: 0.70,
        shockColor: '#fde047',
        cutinTheme: 'thunder'
      },
      {
        id: 'miracle_rainbow',
        name: 'ミラクルレインボー砲!!',
        team: 'home',
        dur: 1.26,
        pGoalLine: 0.72,
        shockColor: '#38bdf8',
        cutinTheme: 'rainbow'
      },
      {
        id: 'galaxy_meteor',
        name: 'ギャラクシーメテオシュート!!',
        team: 'home',
        dur: 1.48,
        pGoalLine: 0.76,
        shockColor: '#c084fc',
        cutinTheme: 'meteor'
      }
    ],
    away: [
      {
        id: 'blaze_tiger',
        name: 'ブレイズタイガーシュート!!',
        team: 'away',
        dur: 1.08,
        pGoalLine: 0.68,
        shockColor: '#fb923c',
        cutinTheme: 'tiger'
      },
      {
        id: 'dark_hurricane',
        name: 'ダークハリケーン砲!!',
        team: 'away',
        dur: 1.30,
        pGoalLine: 0.72,
        shockColor: '#6366f1',
        cutinTheme: 'hurricane'
      },
      {
        id: 'crimson_fang',
        name: 'クリムゾンファング!!',
        team: 'away',
        dur: 1.12,
        pGoalLine: 0.69,
        shockColor: '#ef4444',
        cutinTheme: 'crimson'
      }
    ]
  };

  /** IDからひっさつ定義を即時検索するマップ */
  const SPECIAL_SHOT_BY_ID = {};
  SPECIAL_SHOTS.home.concat(SPECIAL_SHOTS.away).forEach((s) => {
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

    // ゴールエリア内（約75%）
    if (distZ <= PITCH.goalAreaD && absX <= PITCH.goalAreaW / 2) {
      const centerBonus = (1 - Math.min(1, absX / (PITCH.goalAreaW / 2))) * 0.06;
      const prob = Math.min(0.82, 0.72 + centerBonus);
      return {
        prob,
        zone: 'goalArea',
        label: `ゴールエリア内！（大チャンス 約${Math.round(prob * 100)}%）`,
        isHot: true
      };
    }

    // ペナルティエリア内（約25%）
    if (distZ <= PITCH.penaltyD && absX <= PITCH.penaltyW / 2) {
      const t = Math.max(0, Math.min(1, (distZ - PITCH.goalAreaD) / (PITCH.penaltyD - PITCH.goalAreaD)));
      const angleFactor = 1 - Math.min(1, absX / (PITCH.penaltyW / 2)) * 0.22;
      // エリア内平均が約25%になるよう分布（手前約20%〜ゴールエリア際約34%）
      const prob = (0.33 - t * 0.13) * angleFactor;
      return {
        prob,
        zone: 'penaltyArea',
        label: `ペナルティエリア内（チャンス 約${Math.round(prob * 100)}%）`,
        isHot: true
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
        isHot: false
      };
    }

    // ハーフウェイラインより手前（超ロングシュート：2%）
    return {
      prob: 0.02,
      zone: 'longRange',
      label: '超ロングシュート！（約2%）',
      isHot: false
    };
  }

  SoccerGame.Config = {
    PITCH,
    MATCH,
    SPEED,
    DEFENSE,
    DASH,
    TENSION,
    FORMATION_433,
    SPECIAL_SHOTS,
    SPECIAL_SHOT_BY_ID,
    SPECIAL_SHOT_NAMES,
    computeNormalShotGoalChance
  };
})(window);
