# 저장

게임이 기억하는 것은 모두 이름이 붙은 JSON 문서다. `src/game/docs.ts` 하나만 저장소를 만진다. 읽기와 쓰기는 항상 이 기기에서 바로 끝나고, 게임은 서버를 기다리지 않는다.

| 문서 | 내용 | 다른 기기로 |
| --- | --- | --- |
| `career` | 크레딧, 부품, 업그레이드, 외관, 라이센스, 미션 | O |
| `story` | 시즌: 올해 성적, 팀 실력, 라이벌, 제안, 역대 기록 | O |
| `race/gp`, `race/season` | 달리다 멈춘 그랑프리와 시즌 경기. 약 200KB, 끝나면 지워진다 (`src/game/keep.ts`, `src/sim/snapshot.ts`) | O |
| `player` `ui` | 마지막으로 고른 팀과 메뉴 값 | O |
| `tt/<서킷>[/날씨]` | 타임 어택 기록과 고스트 | O |
| `settings` `camera` `keys` `loading` | 화질, 카메라, 키, 지난 로딩이 걸린 시간 | X (기기마다 다르다) |
| `season` `school` | 예전 버전의 문서. 읽어서 옮긴 뒤에도 지우지 않는다 | X |
| `index` | 문서마다 수정 번호와 시각 | 문서에 붙어서 간다 |

## 갑자기 꺼져도

브라우저는 localStorage에 쓴 것을 한동안 메모리에만 들고 있다. 자주, 크게 쓸수록 디스크에 늦게 닿아서, 몇 초마다 저장하는 긴 경기는 정전이나 강제 종료 때 몇 분씩 되돌아갔다. 그래서 같은 문서의 사본을 IndexedDB에도 둔다(`src/game/vault.ts`). 여기 쓴 것은 바로 디스크에 남는다.

- `save`는 두 곳에 모두 쓴다. 달리는 중의 정기 저장(`saveOften`)은 IndexedDB에만 쓰고, 멈추거나 창을 닫을 때 localStorage에도 쓴다.
- 게임을 열 때 `recover`가 한 번 두 곳을 비교해 더 새 사본을 쓴다. IndexedDB가 없거나 1.5초 안에 답하지 않으면 localStorage만으로 돌아간다.

## 서버 사본

서버는 같은 문서의 두 번째 사본이다(`src/game/account.ts`, `server/worker.ts`, [ACCOUNTS.md](ACCOUNTS.md)). 저장소를 만지는 것은 여전히 `docs.ts`뿐이고, 끝의 세 함수를 쓴다.

- `onWrite((key, stamp) => …)`: 문서가 바뀔 때마다 불린다. `race/…`는 달리는 동안 20초마다 바뀌니 30초씩 모아 보낸다.
- `pack(since?)`: 보낼 문서들. `{ key, rev, at, data }`이고 지워진 문서는 `data: null`이다.
- `unpack(docs)`: 받은 문서 가운데 더 새것만 덮어쓰고, 바뀐 이름을 돌려준다. 서버 쪽을 쓰기로 한 문서는 새 시각을 찍어 넘긴다.

`account` 문서(코드와 마지막으로 맞춘 버전)는 기기를 따라가지 않는다.
