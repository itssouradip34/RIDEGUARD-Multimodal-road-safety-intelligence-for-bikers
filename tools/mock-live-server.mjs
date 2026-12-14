// Stand-in for real sensors. Streams public/replay/sample.jsonl as live frames.
// Run: npm run mock:live      Then open the dashboard, pick "Live sensors", press Connect.
// Options: --port 8765  --speed 1  --drop-after 30   (go silent after 30 s to test the stale warning)
import { readFileSync } from 'node:fs';
import { WebSocketServer } from 'ws';

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? Number(args[i + 1]) : fallback;
};
const port = opt('port', 8765);
const speed = opt('speed', 1);
const dropAfter = opt('drop-after', Infinity);
const LOOP_S = 120;

const frames = readFileSync(new URL('../public/replay/sample.jsonl', import.meta.url), 'utf8')
  .split('\n')
  .filter(Boolean)
  .map((line) => JSON.parse(line));

const wss = new WebSocketServer({ host: '127.0.0.1', port });
console.log(`mock sensors on ws://127.0.0.1:${port}  (${frames.length} frames, speed x${speed})`);

wss.on('connection', (socket) => {
  console.log('dashboard connected');
  const startedAt = Date.now();
  let i = 0;
  let timer = null;

  const tick = () => {
    const silent = (Date.now() - startedAt) / 1000 > dropAfter;
    const frame = frames[i];
    if (!silent) socket.send(JSON.stringify(frame));
    const next = frames[(i + 1) % frames.length];
    const gapS = next.time >= frame.time ? next.time - frame.time : next.time + LOOP_S - frame.time;
    i = (i + 1) % frames.length;
    timer = setTimeout(tick, Math.max((gapS * 1000) / speed, 20));
  };
  tick();

  socket.on('close', () => {
    clearTimeout(timer);
    console.log('dashboard disconnected');
  });
});
