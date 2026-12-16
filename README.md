# 프로젝트 포트폴리오 에디터

한국어 질문에 답하면 포트폴리오 파일을 만들어 내 GitHub 저장소에 올려 주는 웹 페이지입니다. 포트폴리오 템플릿 저장소 두 벌(`project-portfolio-software-template`, `project-portfolio-hardware-template`)과 같은 구성의 파일을 만듭니다.

- GitHub 으로 로그인하면 저장소를 고르고, 「GitHub 에 저장」을 누를 때마다 커밋 하나가 올라갑니다.
- 로그인하지 않아도 ZIP 으로 내려받아 직접 올릴 수 있습니다.
- 쓴 내용과 그림은 브라우저에서 GitHub 으로 바로 갑니다. 서버는 로그인할 때 토큰을 받아 오는 일만 합니다.
- 빌드 과정과 외부 라이브러리가 없습니다.

## 쓰는 흐름

1. 템플릿 저장소에서 **Use this template** 로 내 저장소를 만듭니다.
2. 에디터에서 「GitHub 으로 로그인」을 누르고 GitHub 화면에서 승인합니다.
3. 저장소 고르기 창이 뜹니다. 처음에는 목록이 비어 있으므로 「저장소에 앱 설치하기」를 눌러, 설치 화면에서 방금 만든 저장소 하나만 고릅니다. 돌아오면 그 저장소가 목록에 나옵니다.
4. 저장소를 고릅니다. 저장해 둔 포트폴리오가 있으면 불러옵니다.
5. 질문에 답합니다. 오른쪽에 GitHub 화면과 비슷한 미리보기가 나옵니다. 쓰는 동안에는 이 브라우저에만 저장됩니다.
6. 「GitHub 에 저장」을 누르고 커밋 메시지를 씁니다.
7. 함께 쓰는 컴퓨터에서는 끝나고 「로그아웃」을 누릅니다. 이 브라우저에 남은 내용도 지워집니다.

## 저장할 때 일어나는 일

- 바뀐 파일만 모아 커밋 하나로 올립니다.
- 에디터가 다루는 곳은 `README.md`, `portfolio.json`, `docs/`, `hardware/`, `cad/README.md` 입니다. 코드와 설정 파일은 읽지도 고치지도 않습니다.
- `portfolio.json` 에 에디터가 만든 파일 목록(`managed`)을 적어 둡니다. 다음 저장 때, 목록에 있었는데 더는 만들지 않는 파일만 지웁니다. 학생이 직접 넣은 파일은 지우지 않습니다.
- 템플릿에 들어 있던 자리 표시 파일은 내용이 템플릿 그대로일 때만 지울지 묻습니다.
- 마지막으로 불러온 뒤에 GitHub 에서 직접 고친 파일이 있으면, 덮어쓰기 전에 알려 줍니다.

## 만드는 파일

| 파일 | 내용 |
|---|---|
| `README.md` | 포트폴리오 본문 |
| `docs/devlog.md`, `docs/troubleshooting.md` | 주차별 기록, 문제 해결 기록 |
| `docs/test-log.md`, `hardware/BOM.md`, `hardware/wiring.md`, `cad/README.md` | 하드웨어 프로젝트만 |
| `docs/images/*`, `hardware/circuit.*` | 넣은 그림 |
| `portfolio.json` | 쓴 내용 원본. 저장소에서 불러올 때와 ZIP 불러오기에 씁니다. |

- 답을 쓰지 않은 항목은 파일과 제목을 만들지 않습니다.
- 코드와 설정 파일(`src/`, `include/`, `platformio.ini`, `.gitignore`)은 만들지 않습니다.
- 그림은 긴 쪽 1600픽셀로 줄이고 다시 그려 저장합니다. 사진에 들어 있는 위치 정보가 빠집니다. GIF 는 그대로 넣습니다.

## 파일 구성

| 파일 | 맡은 일 |
|---|---|
| `index.html`, `css/style.css` | 화면 |
| `js/schema.js` | 질문 목록. 질문을 고치거나 더할 때 이 파일을 고칩니다. |
| `js/generate.js` | 쓴 내용 → 파일 글자. 브라우저와 node 에서 함께 씁니다. |
| `js/markdown.js` | 미리보기에 쓰는 마크다운 → HTML |
| `js/zip.js` | ZIP 만들기와 읽기 |
| `js/app.js` | 입력, 자동 저장(localStorage · IndexedDB), 미리보기, ZIP 내려받기와 불러오기 |
| `js/github.js` | GitHub API 호출 |
| `js/sync.js` | 저장소에서 불러오기, 올릴 것과 지울 것 계산, 커밋. 화면을 모르는 코드입니다. |
| `js/auth.js` | 로그인. 토큰은 탭의 sessionStorage 에만 둡니다. |
| `js/cloud.js` | 로그인 · 저장소 고르기 · 저장 화면 |
| `api/auth.js` | Vercel 함수. 승인 코드를 토큰으로 바꿉니다. |
| `vercel.json`, `.vercelignore` | 보안 헤더, 배포에서 뺄 파일 |
| `tools/dev-server.js` | 내 컴퓨터에서 여는 개발 서버 |
| `test/` | 생성 결과 시험, 저장 · 불러오기 시험, 미리보기 시험 |

## 고칠 때

템플릿 저장소의 README 제목을 바꾸면 `js/generate.js` 도 함께 고칩니다. 시험이 두 곳의 제목 순서가 같은지 확인합니다.

```bash
node test/generate.test.js
```

시험은 템플릿 저장소 두 벌이 이 폴더 옆에 내려받아져 있다고 보고 읽습니다. 다른 곳에 있으면 그 위치를 인자로 줍니다.

```bash
node test/sync.test.js
```

템플릿 저장소의 자리 표시 파일(그림, docs 예시)을 바꾸면 `js/sync.js` 의 `TEMPLATE_FILES` 에 새 해시를 더합니다. 빠뜨리면 이 시험이 알려 줍니다.

```bash
node test/markdown.test.js
```

미리보기에 글이 태그나 속성으로 끼어들지 않는지 확인합니다.

화면은 개발 서버로 엽니다.

```bash
node tools/dev-server.js
```

`.env.local` 이 없으면 로그인 버튼 자리에 「개발용 토큰 넣기」가 나옵니다. 시험용 저장소 하나에 Contents 읽기·쓰기 권한을 준 fine-grained 토큰을 넣어 시험합니다.

## GitHub App 등록

Pickle-Inc 조직의 Settings → Developer settings → GitHub Apps 에서 앱을 두 개 만듭니다(개발용, 운영용).

| 항목 | 값 |
|---|---|
| Callback URL | 운영용은 배포 주소(예: `https://example.vercel.app/`), 개발용은 `http://localhost:3000/` |
| Request user authorization (OAuth) during installation | 켬 |
| Expire user authorization tokens | 켬 |
| Webhook | 끔 |
| Repository permissions | Contents: Read and write |
| Where can this GitHub App be installed? | Any account |

만든 뒤 Client ID, Client secret, 앱 주소의 이름(`github.com/apps/` 뒤의 글자)을 환경 변수로 넣습니다.

| 환경 변수 | 값 |
|---|---|
| `GITHUB_CLIENT_ID` | Client ID |
| `GITHUB_CLIENT_SECRET` | Client secret |
| `GITHUB_APP_SLUG` | 앱 주소의 이름 |

- 내 컴퓨터: `env.example` 을 `.env.local` 로 복사해 개발용 앱의 값을 넣습니다.
- Vercel: 프로젝트의 Environment Variables 에 운영용 앱의 값을 Production 으로 넣습니다. 미리보기 배포는 주소가 매번 달라 로그인할 수 없습니다.
