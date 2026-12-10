아래 내용을 Gemini Canvas에 통째로 붙여넣으면 돼.

---

너한테 부탁할 건 딱 하나야. **단일 HTML 파일 하나**로 된 네온 트윈스틱 아레나 슈터 `NEOVOID`를 만들어줘. 파일 하나에 전부 들어가야 하고, 이미지·오디오·폰트·CDN·라이브러리를 **단 하나도** 쓰면 안 돼. 그래픽은 전부 Canvas 2D로 절차적으로 그리고, 사운드는 전부 Web Audio API로 그 자리에서 합성해. 외부 요청이 하나라도 나가면 실패한 거야.

내가 이미 이 게임을 만들어놨고, 지금 너한테 요구하는 건 "비슷한 걸 새로 디자인해줘"가 아니라 **내가 아래에 적어주는 스펙을 정확히 구현해줘**야. 숫자 하나하나가 다 튜닝된 값이야. 임의로 "이게 더 낫겠는데?" 하면서 바꾸지 마. 상수는 적힌 그대로 써. 내가 안 적은 부분만 네 판단으로 채워.

작업 방식 요청:
- 설명 없이 바로 완성된 `index.html` 코드 하나만 내놔. 중간에 "이런 식으로 만들 수 있습니다" 같은 요약은 필요 없어.
- 코드를 축약하거나 `// ... 나머지 생략` 같은 걸 절대 쓰지 마. 전부 다 써.
- 스펙이 길다고 뒤쪽을 대충 넘기지 마. 끝까지 다 구현해야 해.
- `'use strict'` 켜고, 모든 로직은 `<script>` 하나 안에 최상위 함수/변수로 둬. 모듈, 클래스 계층, 빌드 툴 전부 필요 없어. 순수 함수형 + 전역 배열 풀 스타일이야.

---

# 0. 파일 골격

```html
<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no">
<title>NEOVOID</title>
<style>
  * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
  html, body {
    margin: 0; height: 100%; background: #04060e;
    overflow: hidden; user-select: none; touch-action: none;
  }
  canvas { display: block; cursor: none; }
</style>
</head>
<body>
<canvas id="c"></canvas>
<script>'use strict'; /* 전부 여기 */</script>
</body>
</html>
```

`ctx = canvas.getContext('2d')`. `ctx.roundRect`이 없으면 `this.rect(x,y,w,h)`로 폴리필해. 전역 `W, H, DPR`.

유틸 (이 시그니처 그대로):
```js
const TAU = Math.PI * 2;
const rand  = (a,b) => a + Math.random()*(b-a);
const randI = (a,b) => Math.floor(rand(a,b+1));
const pick  = arr => arr[Math.floor(Math.random()*arr.length)];
const clamp = (v,a,b) => v<a?a:v>b?b:v;
const lerp  = (a,b,t) => a+(b-a)*t;
const dist2 = (ax,ay,bx,by) => { const dx=ax-bx, dy=ay-by; return dx*dx+dy*dy; };
const shuffle = a => { /* Fisher-Yates, 제자리, a 반환 */ };
```
`rgbaFromHex(hex)`: `'#rrggbb'` → `'rgba(r,g,b,1)'`, 객체 캐시에 메모이즈.

거리 비교는 전부 `dist2`로 제곱 비교해. `Math.hypot`은 정규화가 필요할 때만 써. 이거 성능 때문에 중요해.

---

# 1. 오디오 — 전부 합성

`initAudio()`는 첫 키다운/포인터다운/터치스타트에서 호출되고, 이미 있으면 `suspended`일 때만 `resume()`.

체인:
- `master` gain = 0.9 (음소거면 0) → `DynamicsCompressor(threshold -18, knee 20, ratio 8)` → destination
- `sfxBus` gain 0.85 → master
- `musicBus` gain 0.55 → master
- `delaySend` gain 1 → `Delay(1.0, delayTime 0.32)` → feedback gain 0.34 (딜레이로 되돌림) → wet gain 0.35 → musicBus
- `noiseBuf`: 1채널, 길이 = sampleRate 1초, `Math.random()*2-1`로 채움. 공용으로 재사용.
- 마지막에 `startMusic()`.

## 1-1. 톤 제너레이터 2개

```js
tone({type, f0, f1, dur, vol, bus, attack, filter})
```
오실레이터 만들고 `f0`에서 시작, `f1`이 있으면 `exponentialRampToValueAtTime(max(1,f1), t+dur)`. 게인은 0 → `vol`까지 `attack`(기본 0.004) 선형 램프 → `t+dur`에 0.0001까지 지수 감쇠. `filter`가 있으면 그 주파수의 lowpass를 오실레이터와 게인 사이에 끼워. `stop(t+dur+0.05)`.

```js
noise({dur, vol, f0, f1, hp, bus})
```
`noiseBuf` 루프 소스 → biquad(`hp`면 highpass, 아니면 lowpass, `f0`→`f1` 지수 램프) → 게인(`vol`→0.0001 지수) → 버스.

## 1-2. SFX 테이블 (이 값 그대로)

프레임당 폭발 사운드 예산으로 `sfxExpl` 카운터를 쓰고 매 프레임 0으로 리셋. 3개 넘으면 무시(클리핑 방지).

| 이름 | 내용 |
|---|---|
| `shoot` | tone square, f0 rand(860,940) → 300, dur .07, vol .055, filter 2600 |
| `hit` | tone triangle 220→140, dur .05, vol .10 |
| `explode(big)` | noise(dur big?.5:.25, vol big?.5:.28, f0 big?2600:1800, f1 120) + tone sine (big?130:180)→40, dur big?.4:.22, vol big?.55:.3 |
| `gem(streak)` | f = 420 * 2^(min(streak,24)/12); tone sine f→f*1.6, dur .11, vol .16 |
| `dash` | noise dur .22, vol .30, 500→5000, highpass |
| `death` | noise dur .9 vol .6 3200→60 + tone sawtooth 300→30 dur .9 vol .5 filter 1200 |
| `wave` | tone triangle 440 dur .12 vol .2, 110ms 뒤 660 dur .2 vol .2 |
| `boss` | sawtooth 190→150 dur .28 vol .3 filter 900 을 320ms 간격 3회 |
| `oneUp` | square [523,659,784,1046] 90ms 간격, dur .14 vol .14 filter 3000 |
| `eShoot` | sawtooth 520→200 dur .09 vol .05 filter 1400 |
| `levelup` | triangle [392,523,659,784] 80ms 간격, dur .16 vol .16 filter 4000 |
| `pick` | square 620→880 dur .09 vol .12 filter 2600 |
| `shieldBreak` | noise .35/.4/4000→300 + sawtooth 500→120 dur .3 vol .25 filter 1600 |
| `shieldOn` | sine 320→640 dur .18 vol .12 |
| `heart` | sine 523 dur .1 vol .15, 90ms 뒤 sine 784 dur .18 vol .15 |
| `zap` | square 1200→300 dur .08 vol .09 filter 3200 + noise .06/.07/6000 hp |
| `nova` | sawtooth 200→700 dur .18 vol .11 filter 2000 |
| `warp` | sine 700→120 dur .25 vol .16 |
| `charge` | sawtooth 80→230 dur .7 vol .16 filter 600 |
| `victory` | triangle [523,659,784,1046,1318] 130ms 간격 dur .3 vol .18 filter 5000 |
| `expand` | sine 70→240 dur 1.0 vol .25 + noise .8/.1/400→3000 hp |
| `odReady` | triangle 660→990 dur .14 vol .12 filter 4000 |
| `odOn` | sawtooth 160→520 dur .5 vol .22 filter 3000 + square [523,784,1046] 70ms 간격 dur .16 vol .12 filter 3600 + noise .6/.28/200→6000 hp |
| `odOff` | sine 520→160 dur .35 vol .14 |

## 1-3. 절차적 배경음 — 16스텝 시퀀서, A 마이너

```js
const BPM = 138, STEP = 60/BPM/2;           // 8분음표
const bassPat  = [0,0,null,0,0,null,3,null,0,0,null,0,5,null,3,2];
const bossBass = [0,0,0,0,-2,-2,6,6,0,0,0,0,5,5,6,6];   // 트라이톤 오스티나토
const arpScale = [0,3,5,7,10,12,15];
const bossArp  = [0,6,7,11,12,18];
```

`setInterval(scheduleMusic, 25)`로 룩어헤드 스케줄링. `musicNext`가 `AC.currentTime - 0.2`보다 뒤처졌으면 현재 시각으로 리셋(탭 스로틀 복구). `musicNext < currentTime + 0.12`인 동안 while 루프로 스텝을 채워넣어.

- `bossMix += ((bossActive?1:0) - bossMix) * 0.08` — 보스 테마로 부드럽게 크로스페이드. 이걸 `bm`이라 부름.
- `base = state===S_PLAY ? clamp(mult/25, 0.12, 1) : 0.1`, `intensity = Math.max(base, bm)`.
- **베이스**: `bm>0.5`면 `bossBass`, 아니면 `bassPat`. null이면 스킵. sawtooth, 주파수 `(bm>0.5?41.2:55) * 2^(semi/12)`. lowpass `220 + intensity*1400 + bm*700`, Q `1 + bm*6`. 게인 `0.22+bm*0.08` → 0.001, 길이 `STEP*(bm>0.5?0.7:0.95)`.
- **킥**: `s%4===0` 또는 (`bm>0.5` && `s%4===2`). sine 110 → 38 (0.12초), 게인 0.5→0.001 (0.14초).
- **하이햇**: 보스면 `s%2===1`, 아니면 `s%4===2`. 노이즈 → highpass 8000, 게인 `0.06+intensity*0.05` → 0.001 (0.05초).
- **스네어(보스 전용)**: `s%8===4`. 노이즈 → bandpass 1900 Q 0.8, 게인 `0.24*bm` → 0.001 (0.16초).
- **경보 스탭(보스 전용)**: `s===0`일 때 반음 [0, 6] 두 개. square `220*2^(iv/12)`, lowpass 1400, 게인 `0.07*bm`, 길이 `STEP*3`, musicBus + delaySend 둘 다로.
- **아르페지오**: `s%2===1` && `Math.random() < 0.35 + intensity*0.5`. 파형은 보스면 sawtooth 아니면 triangle, 스케일은 보스면 `bossArp` 아니면 `arpScale`, 주파수 `220*2^((pick(scale)+12)/12)`. 게인 `(0.05+intensity*0.06)*(bm>0.5?0.7:1)` → 0.001, 길이 `STEP*1.8`. musicBus + delaySend.

`M` 키로 뮤트 토글 (`master.gain = muted?0:0.9`).

---

# 2. 글로우 스프라이트 캐시

`glowSprite(rgbaColor)`: 64×64 오프스크린 캔버스에 중심 방사형 그라디언트를 굽는다. stop 0 = 색, 0.35 = 알파 0.35로 교체(`color.replace('1)','0.35)')`), 1 = 알파 0. 색상 문자열을 키로 캐시.

`drawGlow(x,y,r,rgba,alpha)`: `globalAlpha` 설정 후 캐시된 캔버스를 `(x-r, y-r, 2r, 2r)`로 `drawImage`, 알파 복구. **이게 이 게임 발광의 전부야.** `shadowBlur`를 발광용으로 남발하지 마 — 특정 텍스트/UI에서만 쓴다.

---

# 3. 스프링 그리드 (배경 격자)

```js
const grid = { pts: [], cols: 0, rows: 0, sp: 46 };
```
`initGrid()`: `cols = ceil(W/46)+1`, `rows = ceil(H/46)+1`, 각 점은 `{x,y,ox,oy,vx,vy}`.

`updateGrid(dt)`: 스프링 상수 `k=42`, 감쇠 `damp = Math.exp(-4.2*dt)`.
```js
p.vx += (p.ox - p.x) * k * dt;  p.vy += (p.oy - p.y) * k * dt;
p.vx *= damp; p.vy *= damp;
p.x += p.vx*dt; p.y += p.vy*dt;
```

`shockGrid(x,y,radius,str)`: 반경 안의 점들을 원점 기준으로 밀어냄. `f = (1 - d/radius) * str`, `vx += dx/d*f`. AABB로 먼저 걸러내. `str`이 음수면 빨아들이는 임플로전(리스폰에서 씀).

`drawGrid(alpha)`: `rgba(64,96,255,alpha)`, lineWidth 1, **단 하나의 path**로 모든 가로줄 + 세로줄을 `moveTo/lineTo` 해서 마지막에 `stroke()` 한 번. 인게임 alpha 0.17, 메뉴류 0.06.

---

# 4. 우주 배경

## 4-1. 별 / 성운 / 먼지 / 유성

`STAR_TINTS = ['255,255,255','180,205,255','255,225,190','200,235,255','235,200,255']`

`initStars()` (리사이즈마다 재생성):
- 별 개수 `floor(W*H/5200)`. 레이어: `Math.random()<0.6 ? 0 : Math.random()<0.7 ? 1 : 2`.
  - 크기: layer0 `rand(.4,1)`, layer1 `rand(.9,1.7)`, layer2 `rand(1.4,2.6)`
  - 기본 밝기: 0.18 / 0.34 / 0.55
  - `tw: rand(.4,1.6)`, `ph: rand(0,TAU)`, tint는 78% 확률로 흰색 아니면 랜덤
- 성운 5개. 색 팔레트 `[[90,60,190],[40,90,200],[180,50,140],[40,140,160],[120,70,200]]`. 위치 `rand(W*.05, W*.95)` 식, 반지름 `rand(min(W,H)*.22, min(W,H)*.5)`, 알파 `rand(.05,.11)`, `drift rand(0,TAU)`.
- 먼지 `floor(W*H/42000)`개, 속도 `vx rand(-4,4)`, `vy rand(-6,-2)`.
- 비네트: `createRadialGradient(W/2,H/2, min(W,H)*.34, W/2,H/2, max(W,H)*.75)`, 중심 투명 → 바깥 `rgba(2,2,14,0.62)`.

`updateSpace(dt, ambient)`: 먼지는 화면 밖으로 나가면 반대편으로 랩. 유성은 `ambient`일 때 `Math.random() < dt*0.35`로 생성 — 각도 `rand(PI*.15, PI*.42)`, 속도 `rand(520,820)`, 수명 `rand(.5,.9)`, 꼬리 길이 `rand(60,130)`.

`drawSpace(now, focusX, focusY)`:
1. `globalCompositeOperation='lighter'`로 성운. 각 성운은 `cos(now*0.0001+drift)*18`, `sin(now*0.00013+drift)*14`만큼 표류하고, 알파는 `a*(0.8+0.2*sin(now*0.0004+drift))`로 맥동. 방사형 그라디언트(0 / 0.5는 알파 40% / 1은 0)를 사각형에 채움. 끝나면 `source-over` 복구.
2. 시차: `ox = focusX - W/2`, `oy = focusY - H/2`. 별은 `x - ox*(layer*0.012)`만큼 밀린다. 반짝임 `base*(0.55+0.45*sin(now*0.001*tw+ph))`. layer2만 `arc`로 동그랗게, 나머지는 `fillRect`(픽셀 별).
3. 먼지는 알파 0.22 사각형.
4. 유성은 `lighter`로, 진행 반대 방향으로 `len`만큼 뻗은 선형 그라디언트 선(투명 → 밝음), lineWidth 2.

## 4-2. `drawPlanet(cx, cy, r, now, hex, opts)` — 절차적 행성

이게 이 게임의 "예술 자산"이야. 순서 지켜:
1. **대기 헤일로**: `radialGradient(cx,cy, r*.85 → r*1.35)`, 안쪽 `rgba(rgb,0.28)` → 바깥 0. `fillRect`로 `r*2.8` 정사각.
2. **고리 뒷면** (`opts.ring`일 때): `translate` 후 `rotate(opts.ringTilt || -0.5)`, `ellipse(0,0, r*1.7, r*0.5, 0, PI, TAU)`, `rgba(rgb,0.5)`, lineWidth `r*0.09`.
3. **구체 본체**: `arc(cx,cy,r)`로 클립하고
   - 라이팅: `radialGradient(cx-r*.4, cy-r*.45, r*.1 → cx,cy, r*1.35)`, stop0 = 각 채널 +90, stop0.5 = 원색, stop1 = 각 채널 ×0.18
   - 띠 텍스처: `globalAlpha=0.14`, `i=-3..3`에 대해 짝수는 검정 홀수는 흰색, `ellipse(cx + sin(now*.0003+i)*r*.2, cy + i*r*.32 + sin(now*.0002+i)*4, r*1.1, r*0.13)`
   - 터미네이터(밤면): `radialGradient(cx+r*.55, cy+r*.5, r*.1 → cx+r*.2, cy+r*.2, r*1.5)`, `rgba(2,3,12,0)` → `rgba(2,3,12,0.82)`
4. **림 라이트**: `arc(cx,cy, r-1, -2.5, -0.4)`, 각 채널 +120, 알파 0.5, lineWidth 1.5.
5. **고리 앞면**: 각 채널 +60, 알파 0.75, `ellipse(..., 0, PI)`.

## 4-3. `drawSpiralGalaxy(cx, cy, R, now, tint)`

`lighter` 합성. 회전 `rot = now*0.00006`. 팔 2개, 팔당 190개 점. 점 `i`에서 `t=i/190`, 각도 `rot + arm*PI + t*5.2`, 반경 `t*R`, y는 `*0.62`로 눌러서 타원. 알파 `(1-t)*0.16`, 반지름 `(1-t)*1.8+0.4`. 마지막에 중심 코어: `radialGradient(0 → R*0.28)`, `rgba(255,250,235,0.5)` → `rgba(tint,0.22)` → 투명.

---

# 5. FX 풀

전역 배열 `parts, floaters, shockwaves, ghosts, bolts, decoys`.

- `addPart(x,y,vx,vy,life,color,size)` — `parts.length > 900`이면 그냥 리턴(하드 캡).
- `addExplosion(x,y,color,n,speed)` — n개, 각도 랜덤, 속도 `rand(speed*0.2, speed)`, 수명 `rand(.3,.9)`, 크기 `rand(1.5,3)`.
- `addFloater(x,y,txt,color,size=15)` — 수명 0.9.
- `addShockwave(x,y,maxR,color)` — 시작 r 8, 수명 0.45.

파티클 업데이트: `vx *= Math.exp(-2.5*dt)`. 쇼크웨이브 반경: `r = lerp(maxR, 8, life/max)` (즉 바깥으로 팽창). 플로터는 초당 34px 위로 뜬다.

---

# 6. 상태 / 전역

```js
const S_MENU=0, S_PLAY=1, S_OVER=2, S_GALAXY=3, S_END=4, S_STORY=5;
let state = S_MENU, paused = false;
let mode = 'endless';   // 'campaign' | 'endless' | 'tutorial'
```

localStorage 키 3개: `neovoid_best`(최고점), `neovoid_conquered`(정복한 행성 불리언 배열 JSON), `neovoid_intro`(첫 방문 여부). 파싱은 전부 try/catch.

주요 전역: `score, best, mult, multPulse, gemStreak, gemStreakT, lives(3), nextLifeAt(20000), wave, waveT, spawnT, gameT, shake, hitStop, flashT, overT, overScore, newBest, banner, level(1), xp, xpNeed(10), pendingLevels, xpShown, xpFlash, choice, choiceHover`.

오버드라이브: `odCharge, odActive, odFlash, odReadyPulse, odCool`, 상수 `OD_MAX=100, OD_DUR=2.6, OD_IFRAMES=0.8, OD_COOL=4.5, OD_COOL_RATE=0.25`.

플레이어:
```js
const player = { x:0,y:0,vx:0,vy:0,ang:0,r:10, alive:true, invuln:0, respawnT:0,
                 fireCd:0, side:1, dashT:0, dashCd:0, dashX:0, dashY:0,
                 up:{}, shieldUp:false, shieldT:0 };
```

업그레이드 파생 스탯 — **정확히 이 공식**:
```js
fireInt        : 0.105 * 0.88^rapid * (od ? 0.8 : 1)
streams        : 1 + multi + (od ? 1 : 0)
dmg            : (1 + power) * (od ? 1.3 : 1)
pierce         : pierce
accel          : 2600 * 1.12^speed
dashCdMax      : 1.4 * 0.72^dash
dashDur        : 0.2 * (1 + 0.18*dash)
magnetR        : 170 * 1.5^magnet
homing         : homing * 3.2
orbs           : orbital
shieldRecharge : shield >= 2 ? 10 : 18
stasis         : 0.22 * stasis
```

---

# 7. 아레나

플레이 가능 영역은 화면보다 작을 수 있고, 확장한다.
```js
const arena = {x0,y0,x1,y1, tx0,ty0,tx1,ty1, frac};
setArena(frac, instant)   // 안쪽 여백 = W*(1-frac)/2, H*(1-frac)/2
updateArena(dt)           // k = min(1, 2.5*dt) 로 목표값에 이징
arenaCX(), arenaCY()
```

---

# 8. 캠페인 — 행성 8개

```js
const PLANETS = [
  { name:'VESPER',   color:'#58ff9b', waves:3,  size:0.7,  boss:['sentinel'], desc:'outer-rim scout world' },
  { name:'KORVAX',   color:'#ff9f43', waves:4,  size:0.75, boss:['warden'],   desc:'fractured mining colony' },
  { name:'NYX-7',    color:'#a06bff', waves:5,  size:0.8,  boss:['hive'],     desc:'infested breeding ground' },
  { name:'SOLARIS',  color:'#ffe86b', waves:6,  size:0.85, boss:['lancer'],   desc:'blazing fortress orbit' },
  { name:'UMBRA',    color:'#ff5ce1', waves:7,  size:0.85, boss:['phantom'],  desc:'realm of the unseen' },
  { name:'KRAKEN',   color:'#3ff0ff', waves:8,  size:0.9,  boss:['warden','hive'], desc:'twin-guarded abyss' },
  { name:'INFERNO',  color:'#ff6b6b', waves:9,  size:0.95, boss:['lancer','phantom'], desc:'elite legion stronghold' },
  { name:'THE CORE', color:'#ffffff', waves:10, size:1,    boss:['sentinel','warden','hive','lancer','phantom'], desc:'heart of the void galaxy' },
];
```

난이도 곡선 함수들 — 이거 그대로 써. 오래 튜닝한 거야:
```js
dwave()        = campaign ? round(planetIdx*2.2 + wave*0.8) : wave
mobHpMul()     = campaign ? 1.05^planetIdx * 1.06^max(0, wave-1)
                          : 1.05^max(0, wave-5)
bossHp(w,hpMul,packScale) = round((60 + w*11) * 1.062^w * hpMul * packScale * campaignBossMul())
campaignBossMul() = campaign ? 1 + planetIdx*0.22 : 1
bossEvery(w)   = w>=38 ? 2 : w>=26 ? 3 : w>=15 ? 4 : 5
bossCount(w)   = min(5, 1 + floor(max(0,w-11)/8))
BOSS_PACK_SCALE = [1, 0.86, 0.74, 0.64, 0.56]
ambientGap(w)  = max(0.26, 2.25 * 0.952^w)
ambientBatch(w)= 1 + floor(max(0, w-24)/12)
WANDER_SPD     = 74
```
캠페인 몹 HP가 `dwave`를 안 쓰는 건 의도야 — 늦은 행성 1웨이브에 2배 HP 몹이 나오면 업그레이드도 없는 상태로 막히거든. 각 행성은 다시 순하게 시작해서 안에서 가파르게 오른다.

## 8-1. 보스 인카운터를 "단계"로 쪼개기

동시에 보스 2마리 넘게 안 나오게 한다. `BOSS_STAGE_MAX = 2`.

`bossStages(defs)` — 첫 단계는 **항상 보스 1마리**, 그 뒤로 2마리씩 묶음.

`startBossEncounter(defs, delay)`:
```js
bossEncounterScale = BOSS_PACK_SCALE[min(defs.length,5)-1] / (1 + (stages-1)*0.55);
```
단계전은 동시전보다 포인트당 훨씬 느려(관통·궤도날·연쇄가 무리에 퍼지질 않으니까) 다단계면 할인해줘. 안 그러면 THE CORE가 20분짜리 노가다가 돼.

`spawnBossStage(subFor)`: 큐에서 한 단계 꺼내서 각 보스를 `edgeSpawnPos()`에 스폰. 배너 텍스트 = `이름 + (여러 마리면 ' AWAKEN' 아니면 ' AWAKENS')`, 서브텍스트는 단계가 여럿이면 `'wave N of M — ' + subFor`. `SFX.boss()`. 다음 단계 대기시간 `bossStageT = 1.8` (현 단계가 전멸한 뒤부터 셈).

## 8-2. 은하 지도 좌표

```js
galaxyPos(i):
  i === 마지막 → { x: W/2, y: H*0.54 }           // THE CORE는 한가운데
  t = i/(n-1); ang = 4.1*(1-t) + 0.6; rad = (1-t)*min(W,H)*0.34 + 60
  → { x: W/2 + cos(ang)*rad*1.35, y: H*0.54 + sin(ang)*rad*0.85 }
```

---

# 9. 스토리 컷신

```js
const STORY = [
  { scene:'peace', color:'#8ff0ff', lines:['For a thousand years, the Neon Reach','knew nothing but light.','Eight living worlds. One quiet galaxy.'] },
  { scene:'void',  color:'#ff3fa4', lines:['Then the VOID awoke in the dark between stars.','World by world, the lights went out.','It left only geometry and silence.'] },
  { scene:'ship',  color:'#8ffbff', lines:['One prototype survived the collapse —','a needle of neon and nerve.','One pilot remained to fly it. You.'] },
  { scene:'map',   color:'#a06bff', lines:['Reclaim every fallen world.','Outfly its guardian. Break its core.','Then carve a path to THE CORE itself.'] },
  { scene:'call',  color:'#ffe86b', lines:['The void is already watching.','It will send everything it has.','Launch when ready, pilot.'] },
];
const ENDING = [
  { scene:'corefall', color:'#ffffff', lines:['The last core came apart in your sights.','For one long breath, the galaxy held still —','and the geometry forgot how to hold its shape.'] },
  { scene:'map',      color:'#a06bff', lines:['The dark between the stars thinned.','Eight worlds, one after another,','remembered what light was for.'] },
  { scene:'peace',    color:'#58ff9b', lines:['The Neon Reach came back on.','Not as it was — brighter, and harder-won.','Every colour on that map is yours.'] },
  { scene:'ship',     color:'#8ffbff', lines:['The prototype still flies. So do you.','Somewhere past the rim, something is still counting.','Until then, pilot: the reach is quiet.'] },
];
const STORY_CPS = 34;   // 초당 글자 수
```

타자기 효과: `storyT * STORY_CPS` 글자만큼 노출. 클릭/스페이스는 아직 타이핑 중이면 **즉시 전부 노출**(`SFX.pick`), 이미 다 나왔으면 다음 장(`SFX.wave`). ESC는 전체 스킵.

첫 방문(`neovoid_intro` 없음)이면 프롤로그를 재생하고 `storyChain=true`로 끝나자마자 튜토리얼로 넘어가. 엔딩은 THE CORE 정복 + 전 행성 정복 시 자동 재생되고, 은하 지도에서 `E`/버튼으로 다시 볼 수 있어(그 경우 끝나면 지도로 복귀, 아니면 `S_END`로).

## 9-1. 씬별 아트 (`drawStoryScene`) — `cx = W/2, cy = H*0.33`

- **peace**: 행성 6개. `[색, dx, dy, r]` = `['#58ff9b',-270,-30,26] ['#ff9f43',-130,55,20] ['#a06bff',20,-75,32] ['#ffe86b',175,35,22] ['#3ff0ff',285,-35,24] ['#ff5ce1',120,115,16]`. `drawPlanet(cx+dx, cy+dy, r, now + dx*5, 색)`.
- **void**: 행성 2개가 왼쪽에 남아있고 오른쪽(`cx+210`)에 보이드 구멍 — 반경 `190 + sin(now*.002)*12`, 방사형 `rgba(24,0,30,.96)` → `rgba(50,6,60,.55)` @0.65 → 투명. 그 주위에 적 실루엣 8개(chaser/wanderer/dodger 순환)를 반원 호로 배치.
- **ship**: 오른쪽에 고리 행성(`cx+210, cy+40, r 62, '#5b6bff', {ring:true, ringTilt:-0.5}`), 중앙에 아래로 분사 파티클 뿌리는 함선을 `drawShip(cx, cy, -PI/2 + sin(now*.001)*0.06, 1, 2.6)`, 뒤에 `drawGlow(cx,cy,64,RGBA.player,0.4)`.
- **map**: `drawSpiralGalaxy(cx, cy, min(W,H)*0.42, now, '150,120,235')` 위에 행성 8개. 좌표는 `i===7`이면 중앙, 아니면 `a = 5.2*(1-i/6)+0.9, rr = (1-i/6)*80+110` → `(cx+cos(a)*rr*1.4, cy+sin(a)*rr*0.68)`. 점선(`[4,7]`) 경로로 잇고, 중앙 CORE만 반지름 20 + 고리, 나머지는 11. **행성끼리 최소 40px 떨어져야 해** — 예전에 한 곡선에 8개를 다 태웠더니 마지막 둘이 25px 간격으로 겹쳤었어.
- **corefall**: `cx+120`에 무너지는 흰 코어. 반경 `74+sin(now*.003)*5`. 방사형 흰빛 → `rgba(200,150,255,.35)` → 투명. 거기서 뻗는 균열선 11개(`(i/11)*TAU + now*.0004`, 길이 `br*(1.15 + ((i*37)%60)/100)`), 회전하는 정사각형 파편 14개. 왼쪽 `cx-250`에 `PI` 방향으로 이탈하는 함선.
- **call**: 왼쪽 `cx-240`에 함선, 오른쪽에 적 12마리를 4열 그리드로(`cx+40+(i%4)*58`, `cy-78+floor(i/4)*66 + sin(now*.002+i)*6`).

## 9-2. 내레이션 패널

`boxY = H*0.66`. 세로 그라디언트(투명 → `rgba(2,4,12,.86)` @0.4 → `rgba(2,4,12,.96)`)로 아래쪽을 덮어. 중앙에 장식 구분선(양쪽 짧은 선 + 가운데 점, 씬 색상 알파 0.65). 본문은 `600 21px Consolas, monospace`, 색 `rgba(234,246,255,0.94)`, 행간 32px, `boxY+40`부터. 타이핑 중인 줄 끝에 `sin(now*0.012)>0`일 때 `▌` 커서.

하단: 진행 점, 안내문(`'CLICK  or  SPACE  —  CONTINUE  ▶'` / `'click to reveal the rest'`, 터치면 `'TAP TO CONTINUE  ▶'`), 우상단 `'ESC — SKIP ▶▶'`, 좌상단 `letterSpacing 4px`로 `'PROLOGUE'` 또는 `'EPILOGUE'`.

---

# 10. 튜토리얼

라이브 엔진 위에서 돌아가되 위협은 없어(튜토리얼에서 `playerDie()`는 즉시 리턴).

```js
const TUT_STEPS = [
  { key:'move',  title:'MOVEMENT',      hint: 터치면 '왼쪽 스틱' / 아니면 'W A S D  (or arrow-move on some layouts) — fly your ship' },
  { key:'aim',   title:'AIM & FIRE',    hint: 터치/키보드조준/마우스에 따라 분기 },
  { key:'gem',   title:'GEMS & LEVELS', hint: 'gather the gems — fill the bar, then choose an upgrade' },
  { key:'dash',  title:'PHASE DASH',    hint: 'SPACE — dash through danger (brief invulnerability)' },
  { key:'od',    title:'OVERDRIVE',     hint: 'meter is FULL — press Q (or RIGHT-CLICK) to unleash overdrive' },
  { key:'done',  title:'READY',         hint: 'you are ready, pilot. good hunting.' },
];
```
진행 조건: move는 누적 이동거리 > 300, aim은 chaser 4마리 처치(`tutSpawnTargets()`가 반경 150~230에 4마리 원형 배치), gem은 젬 10개 뿌린 뒤 업그레이드를 하나 고르면, dash는 대시 후 쿨다운 < 1.0, od는 게이지를 꽉 채워주고(계속 리필) 실제로 써서 끝날 때까지, done은 폭죽 3발 + `SFX.victory()` 후 클릭/스페이스로 종료.

하단 안내 박스: `580×66`, `H-104`, 라운드 12, 배경 `rgba(6,10,22,0.82)`, 테두리 시안 + `shadowBlur 14`. 상단에 `'TUTORIAL   n / 6'`, letterSpacing 2px.

---

# 11. 색상 & 적

```js
const COL = {
  player:'#8ffbff', bullet:'#ffe86b', chaser:'#ff3fa4', wanderer:'#a06bff',
  splitter:'#ff9f43', shard:'#ff6b6b', dodger:'#58ff9b', boss:'#ff2e63',
  gem:'#3ff0ff', ebullet:'#ff5ce1',
};
const EDEF = {
  chaser:   { r:13, hp:1,  score:10,  gems:1,  color:COL.chaser },
  wanderer: { r:14, hp:1,  score:15,  gems:1,  color:COL.wanderer },
  splitter: { r:17, hp:2,  score:25,  gems:2,  color:COL.splitter },
  shard:    { r:8,  hp:1,  score:5,   gems:1,  color:COL.shard },
  dodger:   { r:12, hp:1,  score:30,  gems:2,  color:COL.dodger },
  sniper:   { r:12, hp:2,  score:40,  gems:2,  color:'#ffd166' },
  hunter:   { r:11, hp:2,  score:45,  gems:2,  color:'#d94aff' },
  boss:     { r:42, hp:50, score:500, gems:12, color:COL.boss },
};
```

`makeElite(e)`: `r *= 1.35`, `hp *= 4`, `score *= 3`, `gems += 2`, `spdMul = 1.15`.

`spawnEnemy(type,x,y,opts)`: 스폰 딜레이는 shard만 0.15, 나머지 0.75. 보스가 아니면 HP는 **순수 곱셈**으로만 `max(1, round(hp * mobHpMul()))`. (예전에 `+floor((dwave-8)/5)` 같은 상수 가산이 있었는데 기본 HP가 1~2라 chaser가 4배가 되고 거기 또 곱해져서 망했었어. 잡몹은 잡몹으로 남아야 해.) sniper는 `fireT = rand(1.4, 2.8)`.

## 적 AI (매 프레임)

타깃은 기본적으로 플레이어지만, **홀로 디코이가 있으면 가장 가까운 디코이**가 타깃이 된다.

- **chaser / shard**: 목표속도 shard 230, chaser `min(110 + dwave()*5, 235)`, `* spdMul`. 가속 계수 shard 5 / chaser 3 → `vx += ((dx/d)*sp - vx) * min(1, acc*dt)`.
- **sniper**: 목표 거리 340 유지(±40 데드존), 속도 130. 2.8초마다 조준 탄 1발(속도 270, r 4) + 머즐 파티클.
- **hunter**: 속도 90으로 접근하다 2.2초마다 순간이동 홉 — `min(140, d-50)`만큼 플레이어 쪽으로 텔레포트, 반경 42 쇼크웨이브.
- **wanderer**: 등속 표류. 벽에 닿으면 반사하되 **`<=` 로 비교하고 위치를 한 픽셀 밀어내야** 해 — 이동에서 위치를 클램프하니까 엄격한 `<`는 절대 안 걸려서 예전에 구석에 영원히 박혔었어. 그리고 축 정렬 반사는 같은 선을 되짚으니 `bounceT` 0.35 쿨다운으로 `rand(-0.5,0.5)` 헤딩 지터를 줘. 또 다른 타입과 달리 목표속도로 수렴하지 않아서 넉백이 누적되니, 속도가 `WANDER_SPD*spdMul`을 넘으면 `exp(-2.5*dt)`로 순항속도까지 빼줘.
- **splitter**: 속도 72로 추격. 죽으면 shard 2마리(속도 180)로 분열.
- **dodger**: 기본 접근 속도 165. 거기에 **탄막 회피** — 반경 130 안의 아군 탄 중 자기 쪽으로 오는 것(내적 > 0)에 대해 탄 진행방향의 수직으로 620만큼 가속 벡터를 더해. 수렴 계수 4.5.
- **boss**: 아래 별도 섹션.

`makeElite` 확률은 `clamp((dwave-6)*0.035, 0, 0.6)`.

속도 적용:
```js
let sf = odActive > 0 ? 0.72 : 1;                                   // 오버드라이브는 전부 슬로우
if (stasis > 0 && dist2(e, player) < 170*170) sf = min(sf, 1-stasis); // 스테이시스 필드
e.x = clamp(e.x + e.vx*dt*sf, arena.x0+e.r, arena.x1-e.r);
```

---

# 12. 업그레이드 카드

```js
const UPGRADES = [
  { id:'rapid',   name:'RAPID FIRE',    desc:['fire rate +18%'],                            max:5,  color:'#ffe86b' },
  { id:'multi',   name:'MULTISHOT',     desc:['+1 bullet stream'],                          max:3,  color:'#ff9f43' },
  { id:'power',   name:'HEAVY ROUNDS',  desc:['bullet damage +1'],                          max:3,  color:'#ff6b6b' },
  { id:'pierce',  name:'PIERCING',      desc:['bullets pierce +1 enemy'],                   max:3,  color:'#c792ff' },
  { id:'homing',  name:'SEEKER ROUNDS', desc:['bullets curve','toward enemies'],            max:2,  color:'#58ff9b' },
  { id:'speed',   name:'THRUSTERS',     desc:['move speed +12%'],                           max:4,  color:'#8ffbff' },
  { id:'dash',    name:'PHASE DRIVE',   desc:['dash cooldown -28%','dash lasts longer'],    max:3,  color:'#7df9ff' },
  { id:'magnet',  name:'TRACTOR FIELD', desc:['gem pickup radius +50%'],                    max:3,  color:'#3ff0ff' },
  { id:'orbital', name:'ORBITAL BLADE', desc:['+1 blade circles','your ship'],              max:3,  color:'#a06bff' },
  { id:'shock',   name:'RAM FIELD',     desc:['dashing damages','everything nearby'],       max:1,  color:'#ff3fa4' },
  { id:'shield',  name:'AEGIS SHELL',   desc:['blocks one hit','recharges over time'],      max:2,  color:'#7db8ff' },
  { id:'life',    name:'SPARE CORE',    desc:['+1 life'],                                   max:99, color:'#ff5c8a', weight:0.55 },
  { id:'ricochet',name:'RICOCHET',      desc:['bullets bounce','off walls +1'],             max:2,  color:'#ffd166' },
  { id:'nova',    name:'NOVA REACTOR',  desc:['gems may detonate','into a bullet ring'],    max:2,  color:'#ff9f43' },
  { id:'stasis',  name:'STASIS FIELD',  desc:['nearby enemies and','bullets move slower'],  max:2,  color:'#7db8ff' },
  { id:'decoy',   name:'HOLO DECOY',    desc:['dash drops a decoy','that lures, then explodes'], max:2, color:'#8ffbff' },
  { id:'chain',   name:'ARC CONDUIT',   desc:['kills arc lightning','to nearby enemies'],   max:2,  color:'#c792ff' },
];
const PLUNDER_CARD = { id:'plunder', name:'PLUNDER', desc:['+1000 × multiplier','as instant score'], max:99, color:'#ffe86b' };
```

`rollChoices()`: 아직 max에 안 닿았고(`life`는 `lives < 6`일 때만) 남은 것 중 **가중치 룰렛**으로 3장 뽑기, 중복 없이. 풀이 3장 미만이면 `PLUNDER_CARD`를 밀어넣어.

레벨업 경험치: 젬 하나당 `xp++`, `while (xp >= xpNeed)` 로 레벨업하며 `xpNeed = round(10 + (level-1)*9 + (level-1)²*0.6)`.

카드 레이아웃: `cw 240, ch 168, gap 26`, 가로 중앙, `y = H/2 - ch/2`. 호버 시 `1.05` 스케일 + 테두리 두께 3. 카드 안: 이름(`900 17px`, `y+42`), max ≤ 5면 레벨 점(`y+60`, 간격 14, 반지름 3), 설명(`600 13px`, `y+94`부터 19px 행간), 하단에 `[1] [2] [3]`.

---

# 13. 보스 5종

```js
const BOSSES = [
  { v:'sentinel', name:'SENTINEL', color:'#ff2e63', hpMul:1.0  },
  { v:'warden',   name:'WARDEN',   color:'#ff9f43', hpMul:1.25 },
  { v:'hive',     name:'HIVE',     color:'#a06bff', hpMul:0.95 },
  { v:'lancer',   name:'LANCER',   color:'#58ff9b', hpMul:1.0  },
  { v:'phantom',  name:'PHANTOM',  color:'#ff5ce1', hpMul:0.8  },
];
```

**SENTINEL** — 속도 42로 느리게 추격. `fireT` 리셋 `max(1.0, 2.0 - dwave*0.05)`. 발사를 번갈아:
- 짝수 번째: **역회전 이중 링**. 16발을 `off + (j/16)*TAU` 방향 속도 175로, 동시에 16발을 `off - (j/16)*TAU + PI/16` 방향 속도 110으로. 서 있으면 죽고 틈으로 움직여야 하게.
- 홀수 번째: 조준 5연발 부채(`aim + j*0.15`, `j = -2..2`), 속도 265.

**WARDEN** — 4단계 사이클. `roam`(속도 55, 2.2초) → `aim`(0.6초, 감속 `exp(-8dt)`, 돌진각 고정, `SFX.charge`) → `charge`(1.6초, 속도 **610** 직진) → 벽 충돌 또는 시간 만료 시 `stun`. 스턴 길이는 3회마다 1.25초, 아니면 0.5초. 충돌 시: `shake += 8`, `shockGrid(260, 380)`, 반경 140 쇼크웨이브, **파편탄 8발(속도 205)**을 사방으로. 돌진 중엔 `Math.random() < dt*40`로 파티클 흘림. `aim` 단계에는 점선(`[10,8]`) 조준선 420px를 그려서 예고해줘.

**HIVE** — 아레나 중심으로 속도 30 수렴. `spawnCd`마다(리셋 `max(1.5, 2.6 - dwave*0.05)`, 적 45마리 미만일 때만) shard 3마리를 자기 반경에서 속도 160으로 뱉어내고 쇼크웨이브. 별개로 2.8초마다 13발 원형 탄막(속도 135).

**LANCER** — 아레나 중심 기준 반경 `min(폭,높이)*0.33` 궤도를 각속도 0.3으로 선회(추적속도 110). `burstT`로 발사/휴식 토글(발사 3.6초 / 휴식 1.1초). 발사 중엔 0.13초마다 `spA += 0.38` 하며 **3개 팔**(`0, TAU/3, 2TAU/3`)로 속도 160 탄을 뿌려 — 안전한 쐐기가 훨씬 좁아져. `spin = 3.5`.

**PHANTOM** — `active`(2.6초, 속도 30 추격, 0.72초마다 3연발 부채 `±0.22`, 속도 250) → `fade`(0.4초, 정지·반투명) → `tele`(0.55초, 플레이어 반경 240 지점에 목표 원 예고) → 등장 시 반경 160 쇼크웨이브 + 13발 원형탄(속도 200). 시작 상태는 `active`.

보스 HP 링: `arc(e.x, e.y, e.r+10, -PI/2, -PI/2 + TAU*(hp/maxHp))`, 흰색 알파 0.85, lineWidth 3.

---

# 14. 디렉터 (스폰 관리)

**캠페인**: `waveT`가 0이 되면 `wave++`. `wave > planet.waves`면 보스 페이즈 진입. 아니면 `waveT = 24`, 배너 `'WAVE n / m'`, `burstSpawn()`. 보스 페이즈 중엔 살아있는 보스가 있으면 `mopUpT = 3.2`로 계속 갱신, 큐가 남았으면 `bossStageT` 카운트다운, 다 끝났으면 `mopUpT`를 소진시키고 적이 0이 되는 순간 `planetWin()`.

앰비언트 스폰은 `spawnT <= 0`마다. 간격 `ambientGap(w) * (보스페이즈 ? 1.8 : 1)`, 상한 `보스페이즈 ? 7 + planetIdx*1.5 : min(9 + w*2.6, 72)`, 배치 크기 `ambientBatch(w)`.

**엔들리스**: `waveT = max(16, 26 - wave*0.25)`. `wave % bossEvery(wave) === 0` 이고 진행 중인 인카운터가 없으면 보스 인카운터 시작 — 셔플된 `bossOrder`를 순회해서 **항상 서로 다른 보스**가 나오게. 아니면 `'WAVE n'` 배너. 그리고 wave 4/8/12에 **섹터 확장**: `setArena([0.72,0.82,0.91,1][expandStep])`, 배너 `'SECTOR EXPANDED' / 'the void grows wider'`, `shockGrid(중심, max(W,H)*0.6, 500)`, `SFX.expand()`. 상한 `min(9 + wave*2.4, 68)`.

`ambientSpawn()` 풀 구성 — 웨이브가 오를수록 종류가 추가돼:
```
기본: ['chaser','chaser']
wandererRoom() > 0 이면 + 'wanderer'
w>=3  + 'splitter'
w>=4  + 'dodger','chaser'
w>=6  + 'splitter','dodger'
w>=7  + 'sniper'
w>=9  + 'hunter','sniper'
w>=12 + 'hunter'
```
`wandererRoom()` = `max(0, round(6 + enemies.length*0.15) - 현재 wanderer 수)`. 워너러는 추격을 안 해서 안 죽고 계속 쌓여 필드를 잠식해 — 인구 비율로 상한을 걸어야 해.

`burstSpawn()` — 웨이브 시작 시 한 방. `wave===1`이면 kind 0, 아니면 `randI(0,2)`. 총원 상한은 `max(0, 95 - enemies.length)`.
- kind 0: 플레이어 주위 반경 330 링에 `min(3 + round(w*0.85), 18, room)`마리. `w>=4`면 3마리 중 1은 dodger.
- kind 1: 위 또는 아래 변에서 전진하는 벽, `min(3 + round(w*0.7), 14, room)`마리. wanderer는 남는 자리만큼만, 나머지는 chaser(w>=6이면 일부 dodger).
- kind 2: 네 모서리에 splitter 하나씩.

`edgeSpawnPos()`: 네 변 중 랜덤, 플레이어와 240px 이상 떨어질 때까지 8번 재시도.

---

# 15. 전투

**발사** (`fireBullet`): 총구가 좌우로 번갈아(`player.side *= -1`, 수직 오프셋 5px). 스트림 `n`개를 `(i-(n-1)/2)*0.085` 부채 + `rand(-0.024, 0.024)` 산포로. 탄속 **760**, 수명 1.4, `hits: []`(관통 추적용), `bounce = ricochet`. 반동으로 플레이어 속도 14 감소, 머즐 파티클, `shockGrid(총구, 60, 26)`.

**호밍**: 반경 240 안 최근접 적으로 초당 `homing*3.2` 라디안까지 선회. 속력은 유지.

**리코셰**: 벽에 닿으면 `bounce--`, 해당 축 속도 부호 반전 + 위치 스냅, 금색 파티클.

**노바** (`fireNova`): 8발을 속도 620, 수명 0.7로 방사 + 반경 90 쇼크웨이브.

**아크 컨듀잇** (연쇄 번개): 처치 시 `chain+1`번 점프. 반경 190 안 최근접 미타격 적으로, 데미지 2, `addBolt`로 5분절 지그재그(수직 오프셋 `rand(-14,14)`, 수명 0.16). `inChain` 플래그로 재귀 방지 필수.

**킬 처리** (`killEnemy`): 폭발 파티클 `보스? 90 : floor(r*1.6)`개, 쇼크웨이브 `보스? 220 : r*4.5`, `shockGrid(보스? 420 : r*10, 보스? 620 : r*12)`, `shake += 보스? 22 : 3.5` (상한 26). 점수 `score * mult`, 젬 `gems`개 산포. splitter면 shard 2마리. 보스면 `hitStop = 0.1` + **하트(목숨 픽업) 드롭**. 그리고 `score >= nextLifeAt`이면 1UP, `nextLifeAt = floor(nextLifeAt * 2.2)`.

**피격/사망** (`playerDie`): 튜토리얼이면 무시. 무적/대시 중이면 무시.
- 실드가 있으면 실드만 깨짐: `shieldT = shieldRecharge()`, `invuln = 1.2`, 반경 180 쇼크웨이브, 반경 200 안 적들을 속도 500으로 밀어냄, `SFX.shieldBreak()`, 리턴.
- 아니면 `lives--`, `respawnT = 1.3`, `mult = 1`, `hitStop = 0.22`, `shake = 26`, `flashT = 0.18`, 폭발 2겹, `shockGrid(500, 800)`. **적 탄 전부 삭제** + 반경 280 안의 비보스 적 제거. `lives <= 0`이면 `S_OVER`(엔들리스 & 신기록이면 저장).
- 리스폰: 중앙, `invuln = 2.5`, `shockGrid(260, -320)` 임플로전.

**대시** (`tryDash`): 입력 방향(없으면 조준 방향)으로 `dashT = dashDur()`, 속도 **1250** 고정. 잔상 고스트를 매 프레임 push(수명 0.25). `decoy` 있으면 수명 `1.8 + 0.9*decoy`짜리 디코이 투하 — 적들이 그쪽으로 몰리고, 만료되면 폭발해서 반경 130 안에 데미지 3. `shock`(RAM FIELD) 있으면 대시 즉시 반경 140 안 데미지 3 + 넉백 420, 그리고 대시 중 접촉하는 적에게도 같은 효과(`orbCd` 0.3으로 연타 방지).

**오버드라이브**:
- 충전: 탄 명중 시 `0.38 * dmg`(보스는 ×0.45 — 보스가 자기 죽일 궁을 채워주면 안 되니까), 젬 획득 시 0.9. `odCool > 0`이면 `× 0.25` (OD가 남긴 젬 더미로 즉시 재충전되는 걸 막는 감쇠).
- 발동(`Q` / 우클릭 / 터치 다이얼): `odCharge = 0`, `odActive = 2.6`, `invuln = max(invuln, 0.8)`, `shake += 14`, 쇼크웨이브 2겹, `shockGrid(460, 620)`, **반경 330 안의 적 탄만 제거**(멀리 있는 벽은 그대로 몰려와 — OD는 공간을 사는 거지 리셋이 아니야), 파티클 40개 방사.
- 지속 중: 발사간격 ×0.8, 스트림 +1, 데미지 ×1.3, 모든 적·적탄 속도 ×0.72, 화면 금색 워시.
- 종료 시 `odCool = 4.5`, `SFX.odOff()`.

**궤도 날** (ORBITAL BLADE): 반경 64, 각도 `gameT*2.9 + (k/n)*TAU`. 적 반경+9 이내면 데미지 2, `orbCd = 0.4`, 넉백 240.

**젬**: 자석 반경 `magnetR()` 안에서 `(1 - d/mr) * 2400` 세기로 끌려오고, 마찰 `exp(-1.8*dt)`. 18px 안에서 획득 → `mult++`, `multPulse = 1`, `gemStreak++`, `gemStreakT = 0.9`, `xp++`, OD 0.9 충전, `nova`가 있으면 `0.10*nova` 확률로 노바 발사. 수명 8초, 마지막 2초는 깜빡임.

**하트**: 자석 2200, 20px에서 획득. `lives < 6`이면 +1, 아니면 `1000 * mult` 점수. 수명 20초.

---

# 16. 그리기 — 순서가 곧 결과야

`draw(now)` 순서를 정확히 지켜:

1. `setTransform(DPR,0,0,DPR,0,0)`, `#04060e`로 전체 채우기
2. `ctx.save()` + 카메라 셰이크 (`shake > 0.2`면 `translate(rand(-shake,shake)*0.5, ...)`)
3. `drawSpace(now, fx, fy)` — 포커스는 플레이 중이면 플레이어, 아니면 마우스
4. `S_GALAXY`면 `drawSpiralGalaxy(W/2, H*0.54, min(W,H)*0.62, now, '150,120,235')`
5. `drawGrid(플레이중 ? 0.17 : 0.06)`
6. 아레나 테두리 + 바깥 데드존 베일(`rgba(2,3,10,0.55)`). 캠페인이면 행성 색 테두리, 아니면 `rgba(110,150,255,0.4)`. 메뉴 상태면 화면 전체에 6px 안쪽 사각 테두리.
7. **`globalCompositeOperation = 'lighter'` 진입**
8. 쇼크웨이브 (알파 `life/max*0.8`, lineWidth `3*(life/max)+1`)
9. 플레이 중이면: 젬 → 하트 → 대시 고스트 → 디코이 → **적(글로우 먼저 `r*3.2`, 그 다음 도형)** → 연쇄 번개(보라 2.5px 위에 흰 1px 겹쳐서 코어) → 플레이어 → 탄(단일 path로 `b - b.v*0.014` 트레일 선을 전부 그린 뒤 stroke 한 번, 그 위에 글로우) → 적 탄(글로우 + 반지름 3.4 원)
10. 파티클 (속도 방향으로 `p.v*0.02`만큼 늘린 선분)
11. `source-over` 복귀, 플로터 텍스트
12. `ctx.restore()` (셰이크 종료)
13. 비네트 → OD 금색 워시 → OD 플래시 → 사망 백플래시
14. HUD → 튜토리얼 오버레이 → 배너 → 레벨업 카드 → 상태별 오버레이 → 터치 스틱 → 크로스헤어

## 16-1. 함선

```js
moveTo(15,0); lineTo(-10,8.5); lineTo(-5.5,0); lineTo(-10,-8.5); closePath();
fill = 'rgba(120,240,255,0.16)';  stroke = COL.player;  lineWidth = 2;
```
이 화살촉 하나가 플레이어·고스트·디코이·목숨 아이콘·컷신 함선에 전부 재사용돼.

## 16-2. 적 도형 (전부 선 도형, 채움은 색상 알파 0.14)

- chaser / shard: `moveTo(r,0) → (-r*.7, r*.75) → (-r*.3, 0) → (-r*.7, -r*.75)`
- wanderer: 정사각형 `rect(-r*.72, -r*.72, r*1.44, r*1.44)`
- splitter: 정오각형 (`-PI/2` 시작)
- dodger: 다이아몬드 `(r,0) (0,r*.72) (-r,0) (0,-r*.72)`
- sniper: 납작한 다이아몬드 `(r*1.25,0) (0,r*.45) (-r*1.25,0) (0,-r*.45)`
- hunter: 8각 별 (`r`과 `r*0.25`를 교대)
- boss: sentinel 육각형 / warden 정사각 / hive 오각형 / lancer 삼각 별 / phantom 다이아몬드. 그 위에 `rotate(-ang*2)`한 **역회전 내부 코어** (hive는 원 3개, warden은 작은 사각, 나머지는 삼각형).

엘리트는 흰색 1px 테두리를 한 겹 더. 스폰 중에는 `r + (1-prog)*34` 반경의 수축하는 링 + 알파 페이드인. `phased`면 알파 0.15.

## 16-3. 플레이어 상태 링 (반경이 겹치면 안 돼)

- r 19: 실드 링(있으면 실선 + 맥동, 충전 중이면 진행 호)
- r 25: 대시 쿨다운(시안)
- r 30: 오버드라이브 충전(골드, 준비되면 `shadowBlur` 맥동 + 외곽 글로우)
- r 170: 스테이시스 필드(점선 `[6,10]`, `lineDashOffset = -now*0.02`로 흐름)
- OD 발동 중엔 25/30 링을 감추고 회전하는 3조각 금색 헤일로(`arc(0,0,26,-0.5,0.5)` ×3, `rotate(now*0.006)`)

## 16-4. HUD

- 최상단 XP 바: 높이 6, 트랙 `rgba(63,240,255,0.12)`, 채움 `COL.gem`(`xpShown` 이징). 채운 영역 안에서 폭 90짜리 흰 그라디언트 시머가 `(now*0.12) % (fw+sw) - sw`로 흐르고, 선두에 2px 흰 캡. 레벨업 시 바 전체 흰 플래시.
- `'LV n'` 중앙 상단 y=24 (레벨업 시 `1 + xpFlash*0.5` 확대)
- 점수 `700 30px` 좌상단 (22, 44), 배율 `x{mult}` `700 18px` (22, 70), `multPulse`로 확대
- 목숨: 우상단에서 왼쪽으로 30px 간격, `drawShip(W-30-i*30, 34, -PI/2, 0.9, 0.8)`
- 웨이브 라벨 우측 y=66
- 대시 게이지: 좌하단 `(22, H-26)`, 90×5
- **OD 다이얼**: `{x: W-74, y: H-74, r: 40}`. 트랙 6px, 채움 호는 준비되면 시안 → 발동 중 `#fff2a8` → 쿨다운 중 `rgba(255,120,90,0.7)`. 중앙에 `'OD'` / 남은 초, 아래에 `'Q / RMB'` / `'ACTIVE'` / `'VENTING'` / `'{n}%'`.
- `'P PAUSE · M MUTE'` 좌하단 (130, H-20)

## 16-5. 배너

폭이 `W*0.9`를 넘으면 폰트를 44부터 2씩 줄여가며 16까지 맞춰(5보스 팩 제목이 길어서 필요해). `shadowBlur 24`, `H*0.3` 위치, 서브텍스트는 그 30px 아래.

## 16-6. 메인 메뉴

- 배경 히어로 행성 2개: `drawPlanet(W*.82, H*.82, min(W,H)*.26, now, '#5b6bff', {ring:true, ringTilt:-0.42})` + `drawPlanet(W*.09, H*.14, min(W,H)*.045, now, '#ff8f6b')`
- 네 모서리 장식 프레임(마진 26, 길이 34, `rgba(143,200,255,0.28)`)
- `tx = W/2, ty = H*0.27`
  - 키커: `'◈  SECTOR ZERO  ◈'`, `700 13px`, letterSpacing **7px**, `ty-78`
  - 타이틀 `'NEOVOID'`: `900 92px Consolas`, letterSpacing **12px**, 흰색, `fill` + `strokeText`(lineWidth 5, lineJoin round)로 굵기를 더하고 `shadowBlur 40 rgba(150,200,255,0.55)`
  - 구분선 + 중앙 점 (`ty+26`)
  - 태그라인: `italic 600 16px`, `'one ship against a dying galaxy'`, `ty+52`
- 버튼 사각형: `menuRects()` = 폭 470 높이 62를 `H*0.46`부터 16 간격 2개, 그 아래 `(470-14)/2 × 44` 두 개(STORY / TUTORIAL)
  - CONQUEST(핑크 `COL.chaser`, 고리행성 글리프, 우측에 `'n/8 WORLDS'` 또는 `'NEW GAME'`)
  - ENDLESS(시안 `COL.gem`, 무한대 글리프, `'BEST {점수}'`)
  - 호버 시 좌우로 4px 넓어지고 `shadowBlur 20`, 좌측에 5px 액센트 바
- 푸터: `'WASD move · aim mouse/arrows · SPACE dash · Q overdrive · ↑↓ + ENTER select'`

## 16-7. 은하 지도

제목 `'VOID GALAXY'` `900 34px` (`shadowColor = COL.wanderer`, blur 22), 부제에 `'n/8 LIBERATED'`. 행성 사이 점선 경로(`[4,8]`). 각 행성: 정복 완료면 초록 링 + 체크 마크, 다음 목표면 회전하는 점선 링(`lineDashOffset = now*0.015`), 잠김이면 `?`가 적힌 어두운 원 + 알파 0.32. 라벨은 짝수/CORE는 아래, 홀수는 위에 배치하고 뒤에 라운드 5짜리 배경 알약. 호버 시 하단 `H*0.87`에 이름 + `'{desc} · {waves} waves · threat ◆◆◆'`(정복 수만큼 다이아). 전 행성 정복 시 좌하단에 `216×40` `'▶  WATCH EPILOGUE'` 버튼(`E` 키도).

## 16-8. 게임오버 / 일시정지 / 엔딩

- 게임오버: `'GAME OVER'` `900 56px` 핑크 + 글로우, 점수는 `1.2초` 동안 카운트업(`overScore`), 캠페인이면 `'{행성} HOLDS — FOR NOW'`, 신기록이면 맥동하는 `'★ NEW BEST ★'`. 0.8초 뒤 버튼 2개(`210×46`, `H*0.66`): 캠페인이면 `GALAXY MAP`/`HOME`, 아니면 `RETRY`/`HOME`.
- 일시정지: 반투명 덮개 + `'PAUSED'` `900 40px`, 버튼 `RESUME`/`HOME` (`H*0.52`). ESC는 여기서 "재개"고, 홈은 `H` 키 — 런을 버리는 행동이니 키를 따로 줘야 해.
- 엔딩: `'GALAXY CONQUERED'` `900 64px` 금색 + blur 36, 그 아래 정복 문구와 최종 점수.

## 16-9. 크로스헤어

마우스가 있으면 항상 그려. 반경 10(발사 중이면 8), 원 + 네 방향 눈금. 발사 중엔 금색.

---

# 17. 입력

- **WASD** 이동. **마우스** 조준 + 좌클릭 홀드 발사. **방향키** 조준 시 자동 발사 + **소프트 에임 어시스트**(`assistAim`: ±0.36 rad 안, 700px 안 최근접 적 각도로 스냅). 마지막으로 쓴 조준 장치를 `aimDevice`로 기억해서 서로 안 싸우게 해.
- **SPACE / Shift** 대시. **Q / E / 우클릭** 오버드라이브. **P / ESC** 일시정지. **M** 뮤트.
- 레벨업 모달: `1/2/3` 또는 좌우 + Enter, 마우스 호버/클릭.
- 메뉴/지도/게임오버/일시정지 전부 **키보드 완전 조작 가능**해야 해(방향키 + Enter, 숫자키 단축).
- **터치 트윈스틱**: 첫 터치가 화면 왼쪽 절반이면 왼쪽 스틱(이동), 오른쪽 절반이면 오른쪽 스틱(조준+발사). 스틱 원점은 손가락이 닿은 곳, 반경 40px로 정규화. 세 번째 손가락은 어디든 대시. OD 다이얼을 직접 탭하면 오버드라이브. 그려줄 땐 반경 46 링 + 반경 16 노브.
- `blur` 이벤트에 플레이 중이면 자동 일시정지.
- `contextmenu` 차단, 방향키/스페이스 기본동작 차단.

---

# 18. 메인 루프

```js
function resize() {
  DPR = Math.min(devicePixelRatio || 1, 2);
  W = innerWidth; H = innerHeight;
  canvas.width = W*DPR; canvas.height = H*DPR;
  canvas.style.width = W+'px'; canvas.style.height = H+'px';
  initGrid(); initStars(); setArena(arena.frac, true);
  player.x = clamp(player.x, 14, W-14);  player.y = clamp(player.y, 14, H-14);
}

function frame(now) {
  requestAnimationFrame(frame);
  if (innerWidth !== W || innerHeight !== H) resize();   // itch.io 아이프레임/프리뷰창은 resize 이벤트를 놓쳐서 감시가 필요해
  let raw = Math.min((now - last)/1000, 1/30);
  last = now;
  const ts = hitStop > 0 ? 0.1 : 1;
  hitStop = Math.max(0, hitStop - raw);
  update(raw * ts, raw);
  draw(now);
}
```

`update(dt, raw)`에서 `dt`는 히트스톱이 적용된 게임플레이 시간, `raw`는 UI/이징/파티클 페이드용 실시간이야. **둘을 헷갈리지 마** — 배너 타이머, 셰이크 감쇠, XP 바 이징, 플로터는 `raw`를 쓰고 물리·AI는 `dt`를 써.

---

# 19. 마지막 체크리스트

돌려보기 전에 이것들 확인해줘:
1. 외부 리소스 요청 0건. `<img>`, `fetch`, `@import`, 웹폰트 전부 없음. 폰트는 전부 `Consolas, monospace`.
2. `parts` 900개 하드 캡, 적 상한(엔들리스 68 / 캠페인 72), `glowSprite` 캐시 — 없으면 프레임 무너져.
3. `killEnemy`가 배열을 splice 하니까 적 루프는 **역방향**으로 돌고, 연쇄 킬 후 인덱스가 무효화될 수 있으니 `if (!e) continue`와 `enemies.includes(e)` 가드를 넣어.
4. `playerDie()`가 `ebullets`를 루프 도중에 비울 수 있어 — 적탄 루프에도 널 가드 필요.
5. 워너러가 구석에 박히지 않는지(`<=` 비교 + 위치 밀어내기 + 헤딩 지터).
6. 지도에서 행성 라벨/원이 겹치지 않는지.
7. 1280×720, 1920×1080, 세로 모바일에서 전부 레이아웃이 깨지지 않고 60fps 유지되는지.

자, 이제 전부 구현해서 완성된 단일 `index.html`을 내놔. 코드만.
