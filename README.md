# 프로젝트 포트폴리오 에디터

질문에 답하면 포트폴리오 파일을 만들어 내 GitHub 저장소에 올려 주는 웹 페이지입니다. 포트폴리오 템플릿 저장소 두 벌(`project-portfolio-software-template`, `project-portfolio-hardware-template`)과 같은 구성의 파일을 만듭니다.

- GitHub 으로 로그인하고 내 저장소를 골라야 편집 화면이 열립니다.
- 쓰는 동안에는 이 컴퓨터(브라우저)에 자동저장됩니다. 「GitHub 에 저장」을 누를 때마다 저장소에 커밋 하나가 올라갑니다.
- 쓴 내용과 그림은 브라우저에서 GitHub 으로 바로 갑니다. 서버는 로그인할 때 토큰을 받아 오는 일만 합니다.
- 화면은 한국어와 영어로 볼 수 있습니다. 오른쪽 위 「한국어 · English」로 바꾸고, 고른 언어는 그 브라우저에 기억합니다. 고른 적이 없으면 브라우저의 언어 목록에 한국어가 있을 때 한국어로 엽니다.
- 저장소에 올라가는 파일(README, docs)은 화면 언어와 상관없이 영어 제목의 같은 파일입니다. 기본 커밋 메시지와 「AI 에게 영어 교정 부탁하는 글」만 화면 언어를 따릅니다.
- 빌드 과정과 외부 라이브러리가 없습니다.

## 쓰는 흐름

1. 「GitHub 으로 로그인」을 누르고 GitHub 화면에서 승인합니다.
2. 저장소를 고릅니다. 처음이면 화면의 순서대로 템플릿으로 저장소를 만들고, 그 저장소 하나에만 앱을 설치합니다. 설치 화면의 처음 값은 「All repositories」이므로 「Only select repositories」로 바꿉니다.
3. 질문에 답합니다. 오른쪽에 GitHub 화면과 비슷한 미리보기가 나옵니다.
4. 「GitHub 에 저장」을 누르고 커밋 메시지를 씁니다.
5. 다음에 열 때는 로그인 버튼만 누르면 마지막에 쓰던 저장소가 열립니다.

## 이 컴퓨터의 초안

학생이 자기 컴퓨터를 쓴다고 보고 만들었습니다.

- 글과 그림을 저장소마다 따로, 브라우저의 IndexedDB(`portfolio-editor-drafts`)에 함께 저장합니다. 서버에는 남지 않습니다.
- 같은 저장소는 한 탭에서만 고칠 수 있습니다.
- 쓰는 중에 로그인이 끝나도(8시간) 계속 쓸 수 있습니다. GitHub 에 저장할 때 다시 로그인합니다.
- 초안과 GitHub 의 포트폴리오가 둘 다 바뀌었으면(컴퓨터 두 대) 어느 쪽으로 이어 쓸지 묻습니다.
- 저장소나 앱이 지워져 열 수 없게 되면, 남은 초안을 다른 저장소로 옮길 수 있습니다.
- 고친 것을 버리고 싶으면 「저장하기」 화면의 「GitHub 의 내용으로 되돌리기」를 누릅니다.
- 로그아웃해도 초안은 남습니다. 학원이나 가족과 함께 쓰는 컴퓨터에서는 로그아웃 창에서 초안도 지우고, github.com 에서도 로그아웃합니다.
- 브라우저 기록을 지우거나 컴퓨터가 고장 나면 초안은 사라집니다. GitHub 에 저장한 내용만 남습니다. 오래 쓰지 않으면 브라우저가 스스로 지울 수도 있습니다.

## 저장할 때 일어나는 일

- 바뀐 파일만 모아 커밋 하나로 올립니다.
- 에디터가 다루는 곳은 `README.md`, `portfolio.json`, `docs/`, `hardware/`, `cad/README.md` 입니다. 코드와 설정 파일은 읽지도 고치지도 않습니다.
- `portfolio.json` 에 에디터가 만든 파일 목록(`managed`)을 적어 둡니다. 다음 저장 때, 목록에 있었는데 더는 만들지 않는 파일만 지웁니다. 에디터가 만들 수 없는 이름은 목록에 있어도 지우지 않습니다.
- 템플릿에 들어 있던 자리 표시 파일은 내용이 템플릿 그대로일 때만 지울지 묻습니다.
- 마지막으로 불러온 뒤에 GitHub 에서 직접 고친 파일이나, 에디터로 만들지 않은 파일(직접 쓴 README 등)이 있으면 덮어쓰기 전에 알려 줍니다.
- 이 컴퓨터에서 사라진 그림은 저장소에 있는 것을 그대로 씁니다. 순서를 바꿔 파일 이름이 달라지면 저장소 안에서 옮깁니다.
- 커밋에는 학생의 이메일 대신 GitHub 의 비공개용 주소(`번호+아이디@users.noreply.github.com`)가 남습니다.

## 만드는 파일

| 파일 | 내용 |
|---|---|
| `README.md` | 포트폴리오 본문 |
| `docs/devlog.md`, `docs/troubleshooting.md` | 주차별 기록, 문제 해결 기록 |
| `docs/measurements/week-NN.md` | 하드웨어 프로젝트만. 측정 기록을 쓴 날마다 하나 |
| `docs/test-log.md`, `hardware/BOM.md`, `hardware/wiring.md`, `cad/README.md` | 하드웨어 프로젝트만 |
| `docs/images/*`, `hardware/circuit.*` | 넣은 그림 |
| `portfolio.json` | 쓴 내용 원본. 저장소에서 불러올 때 씁니다. |

- 답을 쓰지 않은 항목은 파일과 제목을 만들지 않습니다.
- 측정 기록은 측정한 날마다 파일 하나로 나눕니다. 「작업 기록」에서 그날의 「+ 측정 기록」에 수업자료에서 복사한 글을 붙이면 `docs/measurements/week-NN.md` 가 생기고, devlog 의 그 주와 `docs/test-log.md` 끝의 목록에 링크가 붙습니다. 번호는 devlog 의 Week 번호와 같아서, 중간에 기록을 끼우거나 순서를 바꾸면 파일 이름도 바뀝니다.
- `docs/test-log.md` 에는 「시험 결과」를 씁니다. 「잰 값」에 붙인 마크다운 표도 원래 모양대로 들어갑니다(예전에 이렇게 쓴 기록을 위해 남겨 둡니다). README 의 Test Results 에는 목표와 통과 여부를 모두 채운 시험만 나옵니다.
- 코드와 설정 파일(`src/`, `include/`, `platformio.ini`, `.gitignore`)은 만들지 않습니다.
- 그림은 긴 쪽 1600픽셀로 줄이고 다시 그려 저장합니다. 사진에 들어 있는 위치 정보가 빠집니다. GIF 는 그대로 넣고, 10MB 까지 받습니다.

## 파일 구성

| 파일 | 맡은 일 |
|---|---|
| `index.html`, `css/style.css` | 화면 |
| `js/i18n.js` | 화면 언어(한국어 · 영어). 다른 파일보다 먼저 읽힙니다. |
| `js/schema.js` | 질문 목록. 질문을 고치거나 더할 때 이 파일을 고칩니다. |
| `js/schema.en.js` | 질문 목록 글자의 영어. `schema.js` 의 글자를 고치면 여기도 고칩니다. |
| `js/generate.js` | 쓴 내용 → 파일 글자. 브라우저와 node 에서 함께 씁니다. |
| `js/markdown.js` | 미리보기에 쓰는 마크다운 → HTML |
| `js/clean.js` | 저장소와 초안에서 읽은 내용과 그림 검사. 정해진 칸, 형식, 길이만 남깁니다. |
| `js/app.js` | 편집 화면: 입력, 그림, 미리보기 |
| `js/github.js` | GitHub API 호출 |
| `js/sync.js` | 저장소에서 불러오기, 올릴 것과 지울 것 계산, 커밋. 화면을 모르는 코드입니다. |
| `js/drafts.js` | 이 컴퓨터의 초안: 보관, 자동저장, 초안과 저장소 가운데 고르기. 화면을 모르는 코드입니다. |
| `js/auth.js` | 로그인. 토큰은 탭의 sessionStorage 에만 둡니다. |
| `js/cloud.js` | 로그인 · 저장소 고르기 · 저장 화면 |
| `api/auth.js` | Vercel 함수. 승인 코드를 토큰으로 바꿉니다. |
| `vercel.json`, `.vercelignore` | 보안 헤더, 배포에서 뺄 파일 |
| `tools/dev-server.js` | 내 컴퓨터에서 여는 개발 서버 |
| `test/` | 시험. `test/flow` 는 브라우저에서 여는 화면 흐름 시험입니다. |

## 고칠 때

고친 뒤에는 시험을 모두 돌립니다.

```bash
for t in generate markdown clean drafts sync; do node test/$t.test.js || break; done
```

| 시험 | 확인하는 것 |
|---|---|
| `generate` | 만든 파일이 템플릿과 같은 구성인지 |
| `markdown` | 미리보기에 글이 태그나 속성으로 끼어들지 않는지 |
| `clean` | 망가지거나 꾸민 `portfolio.json` 을 읽어도 안전한지 |
| `drafts` | 초안 보관, 자동저장, 컴퓨터 두 대, 옮기기 |
| `sync` | 저장소에서 불러오기와 저장, 서버 함수 |

`generate` 와 `sync` 는 템플릿 저장소 두 벌이 이 폴더 옆에 내려받아져 있다고 보고 읽습니다. 다른 곳에 있으면 그 위치를 인자로 줍니다.

- `js/schema.js` 의 질문 글자를 고치거나 더하면 `js/schema.en.js` 에 영어를 넣습니다. 빠뜨리면 `generate` 가 알려 줍니다. 화면 코드(`app.js`, `cloud.js`)의 글자는 `say(한국어, 영어)` 로 씁니다.
- 템플릿 저장소의 README 제목을 바꾸면 `js/generate.js` 도 함께 고칩니다. `generate` 가 두 곳의 제목 순서를 비교합니다.
- 템플릿 저장소의 README 나 자리 표시 파일(그림, docs 예시)을 바꾸면 `js/sync.js` 의 `TEMPLATE_FILES` 에 새 해시를 더합니다. 빠뜨리면 `sync` 가 알려 줍니다.

로그인부터 저장까지의 화면 흐름은 가짜 GitHub 에 붙여 브라우저에서 시험합니다. 서버를 띄우고 `http://localhost:3099/flow.html` 을 열면 저절로 시험하고 결과를 보여 줍니다.

```bash
node test/flow/server.js
```

화면은 개발 서버로 엽니다.

```bash
node tools/dev-server.js
```

`.env.local` 이 없으면 로그인 버튼 자리에 「개발용 토큰 넣기」가 나옵니다. 시험용 저장소 하나에 Contents 읽기·쓰기 권한을 준 fine-grained 토큰을 넣어 시험합니다.

## GitHub App 등록

앱은 두 개입니다. 만든 계정의 Settings → Developer settings → GitHub Apps 에서 관리합니다.

| 앱 | 쓰는 곳 | 만든 계정 |
|---|---|---|
| Pickle Portfolio Editor (`pickle-portfolio-editor`) | 운영(`https://project-portfolio-editor.vercel.app/`) | jay-pickle |
| Pickle Portfolio Editor Dev (`pickle-portfolio-editor-dev`) | 내 컴퓨터(`http://localhost:3000/`) | Pickle-Inc 조직 |

새로 만들 때는 아래 값으로 설정합니다.

| 항목 | 값 |
|---|---|
| Callback URL | 운영용은 배포 주소(`https://project-portfolio-editor.vercel.app/`), 개발용은 `http://localhost:3000/` |
| Request user authorization (OAuth) during installation | 켬 |
| Expire user authorization tokens | 켬 |
| Webhook | 끔 |
| Repository permissions | Contents: Read and write |
| Where can this GitHub App be installed? | Any account |

만든 뒤 Credentials 메뉴에서 Client secret 을 만들고, Private key 도 하나 만들어 둡니다. Private key 가 없으면 앱을 설치할 수 없습니다. 에디터는 Private key 를 쓰지 않습니다.

Client ID, Client secret, 앱 주소의 이름(`github.com/apps/` 뒤의 글자)을 환경 변수로 넣습니다.

| 환경 변수 | 값 |
|---|---|
| `GITHUB_CLIENT_ID` | Client ID |
| `GITHUB_CLIENT_SECRET` | Client secret |
| `GITHUB_APP_SLUG` | 앱 주소의 이름 |

- 내 컴퓨터: `env.example` 을 `.env.local` 로 복사해 개발용 앱의 값을 넣습니다.
- Vercel: 프로젝트의 Environment Variables 에 운영용 앱의 값을 Production 으로 넣습니다. 미리보기 배포는 주소가 매번 달라 로그인할 수 없습니다.
