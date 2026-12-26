#!/usr/bin/env node
// Generate raw blessing card paintings with MiniMax image-01 (the second set of cards).
//   node tools/art/moments/generateMinimax.mjs [--only id,id] [--takes 3] [--from 1]
// Same prompts, raw folder and provenance files as generate.mjs, so treat.mjs curates both.
// The key comes from MINIMAX_API_KEY, or from a proxy that adds it. The service allows few
// requests a minute: calls go out two at a time and a rate-limited one waits and tries again.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { CARD, CARDS } from './prompts.mjs';

const run = promisify(execFile);
const MODEL = 'image-01';
const URL = 'https://api.minimax.io/v1/image_generation';
const PROMPT_MAX = 1500;
const RATE_LIMITED = 1002;
const OUT = 'References/items-art/moments/card';

const argv = process.argv.slice(2);
const arg = (k, d) => (argv.includes(`--${k}`) ? argv[argv.indexOf(`--${k}`) + 1] : d);
const only = arg('only', null)?.split(',');
const takes = Number(arg('takes', 3));
const from = Number(arg('from', 1));

/** The subject leads: this model weighs the start of a prompt most. */
export function minimaxPrompt(subject) {
  const text = `Subject: ${subject}. ${CARD}`;
  if (text.length >= PROMPT_MAX) throw new Error(`prompt too long (${text.length})`);
  return text;
}

async function request(body, attempt = 1) {
  const file = path.join(OUT, `.request-${process.pid}-${Math.floor(performance.now())}.json`);
  fs.writeFileSync(file, JSON.stringify(body));
  let reply;
  try {
    const { stdout } = await run(
      'curl',
      [
        '-s',
        '-m',
        '180',
        URL,
        '-H',
        `Authorization: Bearer ${process.env.MINIMAX_API_KEY || 'proxy'}`,
        '-H',
        'Content-Type: application/json',
        '--data-binary',
        `@${file}`,
      ],
      { maxBuffer: 1 << 28 },
    );
    reply = JSON.parse(stdout);
  } catch (error) {
    reply = { base_resp: { status_code: -1, status_msg: error.message.slice(0, 120) } };
  } finally {
    fs.rmSync(file, { force: true });
  }
  const code = reply.base_resp?.status_code;
  if ((code === RATE_LIMITED || code === -1) && attempt < 6) {
    await new Promise((done) => setTimeout(done, 15000 * attempt));
    return request(body, attempt + 1);
  }
  if (code) throw new Error(`${code} ${reply.base_resp.status_msg}`);
  return reply.data.image_base64;
}

fs.mkdirSync(OUT, { recursive: true });
const queue = Object.entries(CARDS).filter(
  ([id]) => only?.includes(id) && !fs.existsSync(path.join(OUT, `${id}-m${from}.jpg`)),
);
let failed = 0;
async function worker() {
  for (let job = queue.shift(); job; job = queue.shift()) {
    const [id, subject] = job;
    const prompt = minimaxPrompt(subject);
    try {
      const images = await request({
        model: MODEL,
        prompt,
        aspect_ratio: '3:4',
        n: takes,
        response_format: 'base64',
      });
      images.forEach((image, i) => {
        const out = path.join(OUT, `${id}-m${from + i}`);
        fs.writeFileSync(`${out}.jpg`, Buffer.from(image, 'base64'));
        fs.writeFileSync(`${out}.gen.json`, JSON.stringify({ model: MODEL, prompt }, null, 2));
      });
      console.log(`${id}: ${images.length}`);
    } catch (error) {
      failed += 1;
      console.log(`${id}: FAILED ${error.message}`);
    }
  }
}
if (!only) console.log('name the cards: --only id,id');
await Promise.all([worker(), worker()]);
if (failed) process.exitCode = 1;
