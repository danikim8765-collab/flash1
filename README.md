# FLASH ONE

브라우저에서 바로 달리는 3D 오픈휠 레이싱 게임. 설치 없이 링크 하나로 시작합니다.

- **스무 대 동시 출발**: 다섯 개의 신호등, 반응 속도에 따라 달라지는 출발
- **모는 맛이 먼저**: 타이어 슬립, 다운포스, 하중 이동을 계산하는 차량 물리. 키보드로도 똑바로 달리고, 과감할수록 빨라집니다
- **성격이 다른 AI 19명**: 문을 닫는 드라이버, 브레이크를 늦게 밟는 드라이버, 실수하는 드라이버
- **비와 타이어**: 레이스 도중 내리는 비, 마르는 라인, 다섯 가지 타이어와 피트스톱
- **서킷 네 곳**: 해안 푼타 마레아, 밤의 한빛 시티, 산악 아이젠탈, 사막 사라브
- **모드**: 그랑프리, 시즌, 타임 어택(고스트), 한 화면 2인 대결
- 팀, 드라이버, 로고, 서킷, 소리는 전부 이 게임을 위해 새로 만든 가상의 것입니다

## 조작

| | 혼자 | 2인: 1P | 2인: 2P |
|---|---|---|---|
| 가속 / 브레이크 | `W` `S` 또는 `↑` `↓` | `W` `S` | `↑` `↓` |
| 조향 | `A` `D` 또는 `←` `→` | `A` `D` | `←` `→` |
| 배터리 | `Shift` 또는 `F` | 왼쪽 `Shift` 또는 `F` | 오른쪽 `Shift` 또는 `/` |
| 뒷날개 열기(DRS) | 자동, 끄면 `Space` | 자동 | 자동 |
| 기어 올림 / 내림 | 자동, 끄면 `E` `Q` | 자동 | 자동 |
| 피트 요청 | `P` | `Q` | `Enter` |
| 다음 타이어 고르기 | `1`~`5` | `Z` | `.` |
| 카메라 | `C` | `C` | `M` |
| 뒤 보기 | `V` | `V` | `,` |
| 트랙 복귀 | `R` | `R` | `Backspace` |

`Esc` 일시정지, `H` 화면 정보. 게임패드도 됩니다.

## 개발

```bash
npm install
```

```bash
npm run dev
```

`npm test`는 화면 없이 물리와 AI를 돌려 봅니다. `npm run build`는 `dist/`에 정적 파일을 만듭니다.
구조는 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)에 있습니다.

주소 뒤에 `?q=low|medium|high|ultra`를 붙이면 화질을 고정할 수 있습니다.

## 배포

`main`에 올라가면 GitHub Actions가 테스트와 빌드를 거쳐 GitHub Pages에 올립니다(`.github/workflows/pages.yml`).

## 라이선스 표기

글꼴: [Archivo](https://github.com/Omnibus-Type/Archivo)(SIL OFL 1.1), [Pretendard](https://github.com/orioncactus/pretendard)(SIL OFL 1.1). 렌더링: [three.js](https://threejs.org)(MIT).
