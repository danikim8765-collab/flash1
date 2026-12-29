# 계정과 관리자

이메일 없이 닉네임과 비밀번호로 계정을 만든다. 다른 기기에서 로그인하면 기록이 이어진다. 계정 없이도 게임은 전과 같고, 서버에 닿지 않아도 멈추지 않는다.

## 합치기 전에 할 일

1. Cloudflare 대시보드 → Storage & Databases → D1 → 데이터베이스 `flash1` 만들기. Database ID를 복사한다.
2. 이 브랜치의 `wrangler.jsonc`에서 `PUT-YOUR-D1-DATABASE-ID-HERE`를 그 ID로 바꿔 커밋한다. 바꾸지 않고 합치면 배포가 실패하고 지금 게임이 그대로 남는다. 표는 첫 요청 때 저절로 만들어진다.
3. `main`에 합치고 배포가 끝나기를 기다린다.
4. Workers & Pages → `flash1` → Settings → Variables and Secrets → `ADMIN_PASSWORD`를 **Secret**으로 추가한다. 길고 다른 곳에 안 쓰는 값으로. (지금은 정적 파일뿐인 Worker라 배포 전에는 추가할 수 없을 수 있다.)
5. https://flash1.lexioative.workers.dev/admin 에서 로그인해 본다. 비밀 값이 없으면 404다.

## 동작

- 닉네임은 겹칠 수 없다(대소문자 구분 없음). 비밀번호는 8자 이상이고, 브라우저에서 느리게 변환한 뒤(PBKDF2 30만 번, `src/game/secret.ts`) 보낸다. 서버에는 그 해시만 남는다. 무료 Worker의 CPU 한도(10ms) 때문에 서버에서는 하지 않는다.
- 기기에는 비밀번호 대신 로그인할 때 받은 토큰이 남는다. 관리자가 비밀번호를 바꾸면 모든 기기가 다시 로그인한다.
- 주소 하나에서, 또는 닉네임 하나에 10분에 10번 틀리면 잠시 막힌다. 이미 로그인한 기기는 그대로다. 새 계정은 주소마다 10분에 5개까지다(`server/limits.ts`).
- 문서마다 서버 버전을 두고, 지금 버전을 본 기기만 덮어쓴다. 양쪽이 다 바뀌었으면 기록(`career` `story` `race/…`)은 물어보고, 랩 기록은 빠른 쪽, 메뉴 선택값은 이 기기 쪽을 쓴다.
- 서버 기록을 받아오는 것은 메뉴에서만 하고, 받은 뒤 화면을 새로 연다.
- 준 돈은 `grants`에 남고, 받은 번호가 `career.grants`에 함께 저장된다. 어느 기록이 살아남아도 한 번씩만 들어간다.

## 되살리기

덮어쓴 문서는 D1의 `history`에 남는다(문서마다 최근 20개, 고르지 않은 쪽 `kept = 1`은 지우지 않음. 달리던 경기 `race/…`는 고르지 않은 것만). 화면은 없고 D1 콘솔에서 본다.

```sql
SELECT h.n, h.key, datetime(h.at/1000, 'unixepoch'), h.kept, h.data FROM history h JOIN accounts a ON a.id = h.account WHERE a.name = '닉네임' ORDER BY h.n DESC;
```

## 로컬에서 돌리기

`.dev.vars`에 `ADMIN_PASSWORD=아무값`을 적고 `npm run build && npx wrangler dev`. `npm run dev`(Vite)에는 서버가 없다.
