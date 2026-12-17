// 모든 칸을 채운 예시 상태. 시험에만 씁니다. 지어낸 프로젝트이며, 실제 학생의 작품을 옮겨 적지 않습니다.
const images = {};
const img = (id, ext = 'jpg') => ((images[id] = { ext }), id);

const common = {
  version: 1,
  name: 'Book Buddy',
  oneLine: 'Find your next book | 다음에 읽을 책 찾기',
  periodStart: '2026-03-07',
  periodEnd: '2026-05-23',
  madeBy: 'student-id',
  why: ['책을 읽고 싶어도 무엇을 읽을지 고르지 못하는 친구가 많습니다.', 'This project helps them choose.'],
  features: [
    { title: 'AI pick', desc: 'Type what you like\nand get a book', image: img('f1', 'png') },
    { title: 'Map | search', desc: 'Find a library nearby', image: img('f2') },
    { title: 'Reading list', desc: 'Save books for later', image: '' },
    { title: 'History', desc: 'See finished books', image: img('f4') },
  ],
  devlog: [
    { date: '2026-03-07', goal: 'Plan', done: 'Chose the topic', result: 'Project plan', problem: '', next: 'Setup', photo: img('w1') },
    { date: '2026-03-14', goal: 'Setup', done: 'Installed tools | made repo', result: '', problem: 'Deploy failed', next: 'Fix deploy', photo: '' },
  ],
  issues: [
    { title: 'Search found nothing', summary: 'The search compared spaces too. I removed them and it worked.', symptom: 'Empty list for Korean titles', checks: 'Measured 3.1 V at VCC', cause: 'Spaces in the titles', solution: 'Removed spaces before comparing', beforeAfter: 'Empty → 12 books', verification: 'Tried 10 times' },
    { title: 'Covers loaded slowly', summary: '', symptom: 'Blank boxes for 5 seconds', checks: '', cause: 'The images were too large', solution: 'Made small copies', beforeAfter: '', verification: 'Timed it with a stopwatch' },
  ],
  keep: ['Tested with five friends.', 'Kept a weekly log.'],
  regret: ['Started testing too late.'],
  try: ['Add book reviews.', ''],
  learned: 'How to split a big problem into small ones.',
  runSteps: [
    { text: 'Install the packages.', code: 'npm install\n\n\nnpm run dev', image: '' },
    { text: 'Open the site.', code: '', image: img('r2', 'png') },
    { text: 'Type a book you like.' },
  ],
};

const software = {
  ...common,
  type: 'software',
  heroImage: img('hero', 'png'),
  demoLink: 'https://example.com/demo',
  builtWith: ['HTML', 'CSS', 'JavaScript'],
  archImage: img('arch', 'png'),
  parts: [
    { part: 'Front-end', used: 'HTML, CSS, JavaScript', role: 'Pages' },
    { part: 'Database', used: 'Supabase', role: 'Stores books' },
  ],
};

const hardware = {
  ...common,
  type: 'hardware',
  devlog: [...common.devlog, { date: '2026-03-21', done: 'Measured the pump', record: '## Pump flow (2026-03-21)\n\n### 5 tries\n\n| Try | ml |\n|---|---|\n| 1 | 46 |' }],
  name: 'Smart Plant Pot',
  heroImage: img('hero'),
  demoLink: 'https://example.com/video',
  board: 'Arduino Nano',
  builtWith: ['C++ (Arduino)', 'PlatformIO', 'Soil moisture sensor'],
  archImage: img('arch', 'png'),
  steps: [{ text: 'The sensor measures the soil every 10 minutes.' }, { text: 'The pump turns on when the soil is dry.' }],
  bom: [
    { part: 'Controller board', model: 'Arduino Nano', qty: '1', role: 'Main controller', why: 'Small', link: 'https://example.com/nano', main: true },
    { part: 'Soil sensor', model: 'Capacitive v1.2', qty: '1', role: 'Measures moisture', why: '', link: 'school kit', main: true },
    { part: 'Jumper wires', model: '', qty: '10', role: 'Connections', why: '', link: '', main: false },
  ],
  tools: [{ text: 'Soldering iron' }, { text: 'Multimeter' }],
  circuitImage: img('circuit', 'png'),
  wiring: [
    { part: 'Soil sensor', partPin: 'AOUT', boardPin: 'A0', note: '' },
    { part: 'Pump driver', partPin: 'IN', boardPin: 'D5', note: '5 V | logic' },
  ],
  power: [{ source: 'USB', voltage: '5 V', powers: 'Board, sensor' }],
  powerCaution: 'All GNDs are connected together.',
  enclosure: 'A two-part case with a hole for the sensor.',
  cad: [{ file: 'case-bottom.stl', part: 'Bottom of the case', qty: '1', notes: 'PLA, 0.2 mm' }],
  firmwareFiles: [
    { file: 'src/main.cpp', does: 'Setup and the main loop' },
    { file: 'include/pins.h', does: 'Pin numbers' },
  ],
  mainLogic: 'A state machine with three states.',
  libraries: 'LowPower',
  buildLog: [
    { title: 'Prototype', image: img('b1'), caption: 'Breadboard test' },
    { title: 'Wiring', image: img('b2'), caption: 'Soldered' },
    { title: 'Assembly', image: img('b3'), caption: 'In the case' },
    { title: 'Mounting', image: '', caption: 'In the pot' },
  ],
  tests: [
    { what: 'Watering amount', goal: '50 ml or less', setup: 'A cup on a scale, 10 tries', measured: 'Try 1 → 46 ml\nTry 2 → 48 ml', result: '47 ml average', pass: 'Yes', changed: 'Averaged 5 readings' },
    { what: 'Battery life', goal: '2 hours', setup: '', measured: '', result: '1 h 40 min', pass: 'No', changed: '' },
  ],
};

module.exports = { software: { ...software, images }, hardware: { ...hardware, images } };
