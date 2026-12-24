# Soccer3D アセットキット（Web再利用用）

「めざせ！サッカーせんしゅ」の3D要素を、別のWebプロジェクトでそのまま使えるように独立モジュール化したキットです。  
外部の `.glb` モデルや画像ファイルは一切不要で、**Three.js と `soccer3d-assets.js` だけ**ですべての3Dモデル・テクスチャ・エフェクトが動作します。

---

## 含まれるファイル

- `soccer3d-assets.js`：全3Dアセット生成・着せ替え・モーション・エフェクト・ユーティリティをまとめた独立ライブラリ
- `demo.html`：ブラウザで開くだけで全3D要素（着せ替え19種・モーション・スタジアムLv.1〜6・必殺オーラ・各種ギミック）を確認できるショーケース

---

## 収録している全3D要素

| カテゴリ | 関数 | 内容 |
| --- | --- | --- |
| シーン初期化 | `createSceneSetup(canvas, opts)` | レンダラー・青空背景・フォグ・トゥーン3点ライト・リサイズ処理を一括構築 |
| カメラプリセット | `getCameraPreset(name, aspect)` | `home` / `pass` / `dribble` / `shoot` / `lifting` / `heading` / `throwin` / `pk` / `stadium` の縦横対応カメラ座標 |
| 選手・キーパー | `createCharacter(opts)` | 2.2頭身トゥーンちびキャラ（髪型＆瞳4種、GKキャップ＆グローブ、背番号＆胸番号、関節ピボット、丸影、組み込みモーション13種） |
| キーパー接触逆算 | `computeKeeperDivePose(hitX, hitY)` / `snapKeeperDivePeak(ch)` | ボール着弾点に両手伸ばしグローブがぴったり接触するダイブ姿勢を逆算＆着弾時同期 |
| ボール＆オーラ | `createBall(opts)` | サッカーボール6種（ノーマル／スター／ファイア／レインボー／ゴールド／ギャラクシー）＋丸影＋必殺2重リング＆炎ハロー |
| スタジアム環境 | `createStadium(opts)` | 芝ピッチ・白線・フェンス看板・3段スタンド＆屋根・観客42人・照明タワー2基・太陽・入道雲（`InstancedMesh`軽量設計） |
| スタジアム装飾 | `createStadiumUpgrades(opts)` | Lv.2 応援フラッグ6本 / Lv.3 大型電光ボード（文字変更可） / Lv.4 気球4基 / Lv.5 巨大トロフィー2基 / Lv.6 金の王冠＆3D花火 |
| ゴール | `createGoal(opts)` | 白ポスト・クロスバー・サポートフレーム・揺れる立体ネット・四隅ターゲット座標 |
| 割れる3D数字パネル | `createShootTargets(opts)` | ゴール四隅の厚み付き3D数字パネル＋ボール衝突で14枚の3D破片がバウンド飛散＆衝撃波リングが広がる演出 |
| コーン | `createCone()` / `createCones()` | 反射帯付きトレーニングコーン＋丸影＋ヒット揺れアニメーション |
| 判定リング | `createLiftingRings(opts)` | リフティング／タイミング判定用の2重3Dリング |
| パーティクル | `createParticlePool(count)` | キラキラ星パーティクルの爆発（`spawnBurst`）＆軌跡（`spawnTrail`） |
| 3Dユーティリティ | `projectWorldToElement` / `pickObject` / `disposeObject` | 3D→2D座標変換、タップ判定（Raycaster）、安全なGPUメモリ解放 |

### プリセット定数
- `Soccer3D.UNIFORMS`（全7種：`u_blue`, `u_red`, `u_yellow`, `u_green`, `u_black`, `u_rainbow`, `u_japan`）
- `Soccer3D.BALLS`（全6種：`b_normal`, `b_star`, `b_fire`, `b_rainbow`, `b_gold`, `b_galaxy`）
- `Soccer3D.SPIKES`（全6種：`s_white`, `s_orange`, `s_neon`, `s_pink`, `s_sky`, `s_gold`）
- `Soccer3D.SPECIAL_PALETTES`（全6種：`pass`, `dribble`, `shoot`, `lifting`, `heading`, `throwin`）

---

## 別プロジェクトへの組み込み方法

### 1. 素の HTML / JavaScript で使う場合
`soccer3d-assets.js` を新しいプロジェクトにコピーし、Three.js のあとに読み込みます。

```html
<canvas id="game-canvas" style="width:100vw; height:100dvh; display:block;"></canvas>
<script src="https://cdn.jsdelivr.net/npm/three@0.147.0/build/three.min.js"></script>
<script src="./soccer3d-assets.js"></script>
<script>
  const canvas = document.getElementById('game-canvas');
  const { scene, camera, renderer, resize } = Soccer3D.createSceneSetup(canvas);

  // スタジアム（Lv.6・電光ボードの文字をカスタム）
  const stadium = Soccer3D.createStadium({
    level: 6,
    scoreboardTitle: 'MY SOCCER GAME',
    scoreboardSub: 'KICK OFF!'
  });
  scene.add(stadium.root);

  // ゴール・選手・キーパー・ボールを追加
  const goal = Soccer3D.createGoal();
  goal.root.position.set(0, 0, -4.6);
  scene.add(goal.root);

  const hero = Soccer3D.createCharacter({ uniform: 'u_japan', spike: 's_gold', number: '10', variant: 0 });
  hero.root.position.set(0, 0, 1.5);
  scene.add(hero.root);

  const ball = Soccer3D.createBall({ ball: 'b_fire' });
  ball.setPosition(0.8, 0.36, 1.8);
  scene.add(ball.root);

  const particles = Soccer3D.createParticlePool(48);
  scene.add(particles.root);

  window.addEventListener('resize', () => resize());

  let last = performance.now(), time = 0;
  function loop(now) {
    requestAnimationFrame(loop);
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
    last = now;
    time += dt;

    stadium.update(dt, time);
    goal.update(dt);
    hero.update(dt, time);
    ball.update(dt, time, particles);
    particles.update(dt);
    renderer.render(scene, camera);
  }
  requestAnimationFrame(loop);
</script>
```

### 2. Vite / React / Next.js などのモジュール環境で使う場合
`npm install three` のうえ、以下のように `THREE` を明示登録してから呼び出します（Three.js r147 以降の最新版にも対応しています）。

```js
import * as THREE from 'three';
import Soccer3D from './soccer3d-assets.js';

Soccer3D.init(THREE);

const hero = Soccer3D.createCharacter({
  uniform: { main: '#ec4899', sub: '#ffffff', shorts: '#831843' }, // 独自カラーも指定可能
  spike: 's_neon',
  number: '9',
  variant: 2 // ヘアバンド付き
});
```

---

## よく使う操作スニペット

```js
// 着せ替え（リアルタイム更新）
hero.setEquipment({ uniform: 'u_rainbow', spike: 's_sky', number: '7' });
ball.setAppearance('b_galaxy');

// キャラクターのモーション再生
// idle / wave / run / kick / happy / liftKick / headJump / throwReady / throwMotion / keeperIdle / keeperDive / shake / bump
hero.playAction('kick', { loop: false, dur: 0.65 });

// ボールの必殺オーラ（第2引数に Infinity を渡すと常時点灯）
ball.setSpecialAura('shoot', 1.65);
ball.clearSpecialAura();

// ゴールネット揺れ・キラキラ爆発
goal.triggerShake(0.8);
particles.spawnBurst(0, 1.8, -4.6, 28);

// ゴール四隅の割れる3D数字パネル
const shootTargets = Soccer3D.createShootTargets({ values: [7, 12, 5, 10] });
scene.add(shootTargets.root);
shootTargets.shatter(0, particles);    // 0番パネルを14枚の3D破片＋衝撃波リングで粉砕！
shootTargets.setValues([3, 8, 11, 6]); // 新しい数字で4枚すべて復活
// 毎フレーム: shootTargets.update(dt, time);

// キーパーが指定座標 (hitX, hitY) に両手グローブをぴったり合わせてダイブ！
keeper.playAction('keeperDive', { hitX: -2.28, hitY: 2.38, loop: false, dur: 0.45 });

// 画面タップで3Dオブジェクトを判定（3D数字パネルもそのまま判定可能）
canvas.addEventListener('pointerup', (e) => {
  const idx = Soccer3D.pickObject(camera, e.clientX, e.clientY, shootTargets.getGroups(), canvas);
  if (idx >= 0) shootTargets.shatter(idx, particles);
});
```
