// 화면에 보이는 질문 목록입니다. 질문을 고치거나 더할 때는 이 파일만 고칩니다.
// only: 'software' | 'hardware' 가 있으면 그 종류에서만 보입니다.
// to: 답이 들어가는 곳(파일 · 제목)을 학생에게 알려 주는 표시입니다.
// kind: text · textarea · date · period(시작한 날과 끝난 날) · tags(하나씩 등록) · bullets(한 칸에 하나씩)
//       · choice(정해 둔 것 가운데 고르기) · select · check · image · list(여러 칸으로 된 항목 목록)
// 목록 안의 칸에 optional: '버튼 글자' 가 있으면, 그 버튼을 눌러야 칸이 열립니다.

// 「동작 원리」에서 고르는 구성 요소. value 가 README 에 들어가고, used · does 는 옆 칸의 예시로 보입니다.
const SOFTWARE_PARTS = [
  { value: 'Front-end', label: 'Front-end · 사용자가 보는 화면', used: 'HTML, CSS, JavaScript', does: 'Shows the pages and sends what the user types to the server.' },
  { value: 'Back-end', label: 'Back-end · 화면 뒤에서 요청을 처리하는 서버', used: 'Node.js, Express', does: 'Receives requests from the pages and sends back the results.' },
  { value: 'Database', label: 'Database · 데이터를 저장하는 곳', used: 'Supabase', does: 'Stores the book list and each user\'s reading records.' },
  { value: 'AI', label: 'AI · AI 모델을 부르는 부분', used: 'Gemini API', does: 'Reads what the user likes and suggests a book.' },
  { value: 'Login', label: 'Login · 로그인과 회원 관리', used: 'Supabase Auth', does: 'Lets users sign in and keeps their data separate.' },
  { value: 'External API', label: 'External API · 지도, 날씨처럼 밖에서 가져다 쓰는 서비스', used: 'Kakao Maps API', does: 'Shows nearby libraries on a map.' },
  { value: 'Hosting', label: 'Hosting · 인터넷에 올려 둔 곳', used: 'Vercel', does: 'Serves the site at a public address.' },
];
// 그때그때 만드는 글자(hint 함수)를 고른 언어로 바꿉니다. 나머지 글자는 화면에서 바꿉니다. 영어는 js/schema.en.js 에 있습니다.
const schemaSay = (text) => (window.PortfolioI18n ? window.PortfolioI18n.tr(text) : text);
const partOf = (item) => SOFTWARE_PARTS.find((p) => p.value === (item && item.part));

window.PORTFOLIO_SCHEMA = [
  {
    id: 'basics',
    title: '기본 정보',
    intro: '저장소 첫 화면 맨 위에 보이는 내용입니다.',
    fields: [
      { key: 'name', kind: 'text', label: '프로젝트 이름', hint: '예: Book Buddy, Smart Plant Pot', to: 'README 제목', required: true },
      { key: 'oneLine', kind: 'text', label: '한 줄 소개', hint: '무엇을 하는 물건(서비스)이고, 누구를 위한 것인지 한 문장으로 씁니다.', to: 'README 맨 위', required: true },
      { key: 'heroImage', kind: 'image', label: { software: '대표 스크린샷', hardware: '완성품 사진' }, hint: '가장 잘 보이는 한 장을 고릅니다.', to: 'README 맨 위' },
      { key: 'demoLink', kind: 'text', label: { software: '배포 주소 또는 시연 영상 주소', hardware: '동작 영상 주소' }, hint: 'https:// 로 시작하는 주소를 붙여 넣습니다. 영상은 유튜브 같은 곳에 올립니다.', to: 'README 정보 표' },
      { key: 'period', keys: ['periodStart', 'periodEnd', 'period'], kind: 'period', label: '만든 기간', hint: '시작한 날과 끝난 날을 고르면 영어로 바뀌어 들어갑니다. 아직 만드는 중이면 끝난 날을 비워 둡니다.', to: 'README 정보 표' },
      { key: 'board', kind: 'text', label: '보드', hint: '예: Arduino Nano', to: 'README 정보 표', only: 'hardware' },
      { key: 'builtWith', kind: 'tags', label: '사용 기술', hint: { software: '하나를 쓰고 Enter 를 누르면 등록됩니다. 예: HTML, CSS, JavaScript, Supabase, Gemini API', hardware: '하나를 쓰고 Enter 를 누르면 등록됩니다. 예: C++ (Arduino), PlatformIO, HC-SR04, SG90 servo, 3D-printed case' }, to: 'README 정보 표' },
      { key: 'madeBy', kind: 'text', label: '만든 사람', hint: '이름이나 GitHub 아이디. 공개하고 싶은 만큼만 적습니다.', to: 'README 정보 표' },
    ],
  },
  {
    id: 'why',
    title: '만든 이유',
    intro: '어떤 문제를 보고 이 프로젝트를 시작했는지 씁니다.',
    fields: [
      { key: 'why', kind: 'bullets', label: '만든 이유', hint: '어떤 문제를 보았는지, 누가 겪는 문제인지, 왜 풀고 싶었는지를 한 칸에 하나씩 씁니다. 한 칸만 쓰면 줄글로, 여러 칸을 쓰면 목록으로 들어갑니다.', to: 'README · Why' },
    ],
  },
  {
    id: 'features',
    title: '기능',
    intro: '핵심 기능 2~4개를 적습니다. 기능마다 사진이나 스크린샷을 붙이면 좋습니다.',
    fields: [
      {
        key: 'features',
        kind: 'list',
        label: '기능',
        itemName: '기능',
        to: { software: 'README · Features', hardware: 'README · What It Does' },
        cols: [
          { key: 'title', kind: 'text', label: '기능 이름', hint: '예: AI book recommendation' },
          { key: 'desc', kind: 'textarea', rows: 2, label: { software: '쓰는 사람이 무엇을 할 수 있나요?', hardware: '언제, 무엇이 일어나나요?' } },
          { key: 'image', kind: 'image', label: { software: '스크린샷', hardware: '동작하는 모습 사진' } },
        ],
      },
    ],
  },
  {
    id: 'how',
    title: '동작 원리',
    intro: { software: '화면, 서버, 데이터베이스, 외부 API 가 어떻게 이어지는지 보여 줍니다.', hardware: '입력(센서, 버튼) → 보드 → 출력(모터, LED) 과 전원이 어떻게 이어지는지 보여 줍니다.' },
    fields: [
      { key: 'archImage', kind: 'image', label: { software: '구조도 그림', hardware: '시스템 구조도 그림' }, hint: '전체 구조를 한 장으로 그린 그림입니다.', to: 'README · How It Works' },
      {
        key: 'parts',
        kind: 'list',
        only: 'software',
        label: '구성 요소',
        itemName: '구성 요소',
        hint: '프로젝트를 이루는 부분을 하나씩 더하고, 무엇으로 만들었고 무슨 일을 하는지 적습니다.',
        to: 'README · How It Works',
        cols: [
          { key: 'part', kind: 'choice', label: '구성 요소', hint: '내 프로젝트에 있는 것만 고릅니다.', options: SOFTWARE_PARTS, otherHint: '예: Payment, Notification' },
          { key: 'used', kind: 'text', label: '사용한 기술', hint: (item) => schemaSay('이 부분을 만드는 데 쓴 언어나 서비스 이름. 예: ') + (partOf(item) || SOFTWARE_PARTS[0]).used },
          { key: 'role', kind: 'text', label: '하는 일', hint: (item) => schemaSay('이 부분이 내 프로젝트에서 맡은 일을 한 문장으로 씁니다. 예: ') + (partOf(item) || SOFTWARE_PARTS[0]).does },
        ],
      },
      {
        key: 'steps',
        kind: 'list',
        only: 'hardware',
        label: '동작 순서',
        itemName: '단계',
        hint: '전원을 켠 뒤 어떤 순서로 움직이는지 3~6단계로 씁니다.',
        to: 'README · How It Works',
        cols: [{ key: 'text', kind: 'text', label: '단계', hint: '예: The ultrasonic sensor measures the distance every 100 ms.' }],
      },
    ],
  },
  {
    id: 'hardware',
    title: '부품과 회로',
    only: 'hardware',
    intro: '들어간 부품, 선을 이은 방법, 직접 만든 외형을 적습니다.',
    fields: [
      {
        key: 'bom',
        kind: 'list',
        label: '부품 목록',
        itemName: '부품',
        hint: '전선, 나사, 건전지 같은 작은 것도 적습니다. 「주요 부품」에 표시한 것만 README 표에 나옵니다.',
        to: 'hardware/BOM.md · README · Parts',
        cols: [
          { key: 'part', kind: 'text', label: '부품', hint: '예: Distance sensor' },
          { key: 'model', kind: 'text', label: '모델 · 사양', hint: '예: HC-SR04' },
          { key: 'qty', kind: 'text', label: '수량', short: true },
          { key: 'role', kind: 'text', label: '하는 일' },
          { key: 'why', kind: 'text', label: '고른 이유' },
          { key: 'link', kind: 'text', label: '구매처 주소' },
          { key: 'main', kind: 'check', label: '주요 부품' },
        ],
      },
      { key: 'tools', kind: 'list', label: '쓴 도구', itemName: '도구', to: 'hardware/BOM.md · Tools', cols: [{ key: 'text', kind: 'text', label: '도구', hint: '예: Soldering iron, Multimeter, 3D printer' }] },
      { key: 'circuitImage', kind: 'image', label: '회로도 그림', to: 'hardware/wiring.md · README · Circuit' },
      {
        key: 'wiring',
        kind: 'list',
        label: '핀 연결',
        itemName: '연결',
        hint: '선 하나에 한 줄씩 적습니다. 코드의 핀 번호(include/pins.h)와 같아야 합니다.',
        to: 'hardware/wiring.md · Pin Connections',
        cols: [
          { key: 'part', kind: 'text', label: '부품', hint: '예: HC-SR04' },
          { key: 'partPin', kind: 'text', label: '부품 핀', hint: '예: Trig', short: true },
          { key: 'boardPin', kind: 'text', label: '보드 핀', hint: '예: D9', short: true },
          { key: 'note', kind: 'text', label: '메모' },
        ],
      },
      {
        key: 'power',
        kind: 'list',
        label: '전원',
        itemName: '전원',
        to: 'hardware/wiring.md · Power',
        cols: [
          { key: 'source', kind: 'text', label: '전원', hint: '예: USB, 9 V battery' },
          { key: 'voltage', kind: 'text', label: '전압', hint: '예: 5 V', short: true },
          { key: 'powers', kind: 'text', label: '전원을 받는 부품' },
        ],
      },
      { key: 'powerCaution', kind: 'textarea', rows: 2, label: '전원에서 주의할 점', hint: '예: The motor uses a separate battery. All GNDs are connected together.', to: 'hardware/wiring.md · Power' },
      { key: 'enclosure', kind: 'textarea', rows: 4, label: '외형은 어떻게 설계하고 만들었나요?', hint: '케이스, 받침, 브래킷. 크기, 나사 구멍, 선이 지나는 길처럼 고려한 점을 씁니다. 없으면 비워 둡니다.', to: 'README · Enclosure' },
      {
        key: 'cad',
        kind: 'list',
        label: '3D 출력 파일',
        itemName: '파일',
        hint: 'STL 파일은 저장소의 cad 폴더에 직접 올립니다. 여기에는 파일 이름과 출력 조건만 적습니다.',
        to: 'cad/README.md',
        cols: [
          { key: 'file', kind: 'text', label: '파일 이름', hint: '예: case-bottom.stl' },
          { key: 'part', kind: 'text', label: '어떤 부품인가요?' },
          { key: 'qty', kind: 'text', label: '수량', short: true },
          { key: 'notes', kind: 'text', label: '출력 조건', hint: '예: PLA, 0.2 mm layer, no supports' },
        ],
      },
    ],
  },
  {
    id: 'firmware',
    title: '펌웨어',
    only: 'hardware',
    intro: '코드가 어떻게 나뉘어 있고, 핵심 동작이 무엇인지 설명합니다. 코드 전체를 붙이지 않습니다.',
    fields: [
      {
        key: 'firmwareFiles',
        kind: 'list',
        label: '코드 파일',
        itemName: '파일',
        to: 'README · Firmware',
        cols: [
          { key: 'file', kind: 'text', label: '파일', hint: '예: src/main.cpp' },
          { key: 'does', kind: 'text', label: '하는 일' },
        ],
      },
      { key: 'mainLogic', kind: 'textarea', rows: 3, label: '핵심 동작', hint: '예: A state machine with three states: idle, warning, alarm.', to: 'README · Firmware' },
      { key: 'libraries', kind: 'text', label: '쓴 라이브러리', hint: '예: Servo, NewPing', to: 'README · Firmware' },
    ],
  },
  {
    id: 'devlog',
    title: '작업 기록',
    intro: '수업이나 작업을 한 날마다 한 칸씩 적습니다. 길게 쓰지 않아도 됩니다.',
    fields: [
      {
        key: 'devlog',
        kind: 'list',
        label: '주차별 기록',
        itemName: '기록',
        numbered: 'Week',
        to: { software: 'docs/devlog.md · README · Process', hardware: 'docs/devlog.md' },
        cols: [
          { key: 'date', kind: 'date', label: '날짜', half: true },
          { key: 'goal', kind: 'text', label: '오늘 하려던 일' },
          { key: 'done', kind: 'textarea', rows: 2, label: '실제로 한 일' },
          { key: 'result', kind: 'text', label: '결과물', hint: { software: '예: Project plan, Working login page', hardware: '예: Working motor test. 잰 값이 있으면 핵심 숫자 한 줄만 씁니다. 예: 1 m is about 4,701 pulses. 측정 표는 아래 「+ 측정 기록」을 눌러 붙입니다.' } },
          { key: 'problem', kind: 'text', label: '막힌 점', hint: '자세한 내용은 「문제 해결」에 씁니다.' },
          { key: 'next', kind: 'text', label: '다음에 할 일' },
          { key: 'photo', kind: 'image', label: '그날의 사진' },
          { key: 'record', kind: 'textarea', rows: 10, mono: true, only: 'hardware', optional: '+ 측정 기록', label: '측정 기록', hint: '수업자료에서 복사한 글을 그대로 붙여 넣습니다. 이 날의 측정 파일이 따로 만들어지고, 작업 기록과 시험 기록에 링크가 붙습니다. 잰 값이 없는 날은 비워 둡니다.', to: 'docs/measurements' },
        ],
      },
      {
        key: 'buildLog',
        kind: 'list',
        only: 'hardware',
        label: '사진으로 보는 제작 과정',
        itemName: '단계',
        hint: '브레드보드 시제품 → 납땜 → 조립처럼, 실물이 만들어져 가는 모습을 3~6장으로 보여 줍니다.',
        to: 'README · Build Log',
        cols: [
          { key: 'title', kind: 'text', label: '단계 이름', hint: '예: Prototype, Wiring, Assembly' },
          { key: 'image', kind: 'image', label: '사진' },
          { key: 'caption', kind: 'text', label: '설명', hint: '예: Tested each part on a breadboard' },
        ],
      },
    ],
  },
  {
    id: 'tests',
    title: '시험 결과',
    only: 'hardware',
    intro: '목표를 숫자로 정하고 여러 번 잰 결과를 적습니다. 수업자료에서 복사한 측정 표는 「작업 기록」에서 그날의 「+ 측정 기록」에 붙여 넣습니다.',
    fields: [
      {
        key: 'tests',
        kind: 'list',
        label: '시험',
        itemName: '시험',
        hint: '「목표」와 「통과」를 모두 채운 시험만 README 표에 나옵니다. 보정이나 튜닝처럼 통과를 따지지 않는 측정은 여기 대신 「작업 기록」의 「+ 측정 기록」에 씁니다.',
        to: 'docs/test-log.md · README · Test Results',
        cols: [
          { key: 'what', kind: 'text', label: '무엇을 시험했나요?', hint: '예: Detection distance' },
          { key: 'goal', kind: 'text', label: '목표', hint: '예: 30 cm or less' },
          { key: 'setup', kind: 'textarea', rows: 2, label: '어떻게 시험했나요?', hint: '어디서, 무엇으로, 몇 번 쟀는지 씁니다.' },
          { key: 'measured', kind: 'textarea', rows: 6, label: '잰 값', hint: '한 번 잰 값을 한 줄에 하나씩 씁니다. 예: Box at 20 cm → 21 cm' },
          { key: 'result', kind: 'text', label: '결과', hint: '예: 28 cm (average of 10 tries)' },
          { key: 'pass', kind: 'select', label: '통과', options: ['', 'Yes', 'No'], short: true },
          { key: 'changed', kind: 'text', label: '이 시험 뒤에 바꾼 것' },
        ],
      },
    ],
  },
  {
    id: 'issues',
    title: '문제 해결',
    intro: '가장 기억에 남는 문제 2~3개를 적습니다. 문제 → 원인 → 해결 순서로 씁니다.',
    fields: [
      {
        key: 'issues',
        kind: 'list',
        label: '문제',
        itemName: '문제',
        to: 'docs/troubleshooting.md · README · Challenges',
        cols: [
          { key: 'title', kind: 'text', label: '문제 제목', hint: '예: Search did not find Korean book titles' },
          { key: 'summary', kind: 'textarea', rows: 3, label: '요약 (README 에 들어가는 2~3문장)', hint: '무엇이 잘못됐고, 원인이 무엇이었고, 어떻게 고쳤는지 씁니다.' },
          { key: 'symptom', kind: 'textarea', rows: 2, label: '증상: 무엇을 보았나요?', hint: { software: '오류 메시지, 잘못된 결과, 예상과 다른 동작', hardware: '예: 모터가 돌지 않음, 센서 값이 튐, 보드가 계속 재시작됨' } },
          { key: 'checks', kind: 'textarea', rows: 2, only: 'hardware', label: '확인: 무엇을 재고 바꿔 보았나요?', hint: '예: 멀티미터로 센서 VCC 를 재니 3.1 V 였다, 시리얼 모니터로 값을 찍어 보았다, 다른 센서로 바꿔 보았다' },
          { key: 'cause', kind: 'textarea', rows: 2, label: '원인: 실제로 무엇이 문제였나요?' },
          { key: 'solution', kind: 'textarea', rows: 2, label: { software: '해결: 무엇을 바꿨나요?', hardware: '해결: 배선, 부품, 코드 중 무엇을 바꿨나요?' } },
          { key: 'beforeAfter', kind: 'textarea', rows: 2, only: 'software', label: '전과 후: 동작이 어떻게 달라졌나요?' },
          { key: 'verification', kind: 'textarea', rows: 2, label: '확인: 정말 고쳐졌는지 어떻게 확인했나요?' },
        ],
      },
    ],
  },
  {
    id: 'retro',
    title: '돌아보기',
    intro: '프로젝트를 마치고 돌아본 내용입니다.',
    fields: [
      { key: 'keep', kind: 'bullets', label: 'Keep: 잘됐고 다음에도 할 것', hint: '한 칸에 하나씩 씁니다.', to: 'README · Retrospective' },
      { key: 'regret', kind: 'bullets', label: 'Regret: 아쉽거나 다르게 하고 싶은 것', hint: '한 칸에 하나씩 씁니다.', to: 'README · Retrospective' },
      { key: 'try', kind: 'bullets', label: 'Try: 다음에 더하거나 고치고 싶은 것', hint: '한 칸에 하나씩 씁니다.', to: 'README · Retrospective' },
      { key: 'learned', kind: 'textarea', rows: 5, label: '배운 것', hint: '기술뿐 아니라 문제를 푸는 방법, 계획하는 방법에서 배운 것도 씁니다.', to: 'README · What I Learned' },
    ],
  },
  {
    id: 'run',
    title: { software: '실행 방법', hardware: '따라 만드는 방법' },
    intro: { software: '다른 사람이 이 프로젝트를 실행해 보는 방법을 순서대로 적습니다.', hardware: '다른 사람이 똑같이 만들어 보는 방법을 순서대로 적습니다. 부품 목록과 핀 연결을 적었다면 그 두 단계는 저절로 들어갑니다.' },
    fields: [
      {
        key: 'runSteps',
        kind: 'list',
        label: '단계',
        itemName: '단계',
        to: { software: 'README · How to Run', hardware: 'README · Build It Yourself' },
        cols: [
          { key: 'text', kind: 'text', label: '할 일', hint: { software: '예: Install the packages.', hardware: '예: Open this folder in VS Code with the PlatformIO extension, then build and upload.' } },
          { key: 'code', kind: 'textarea', rows: 3, mono: true, optional: '+ 코드 블록', label: '코드 블록', hint: { software: '이 단계에서 입력할 명령어나 코드. 예: npm install', hardware: '이 단계에서 입력할 명령어나 코드. 예: pio run --target upload' } },
          { key: 'image', kind: 'image', optional: '+ 그림', label: '그림', hint: '이 단계의 화면이나 사진' },
        ],
      },
    ],
  },
];
