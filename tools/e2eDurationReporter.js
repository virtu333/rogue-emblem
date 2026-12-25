// Playwright reporter: how long each spec file and test took (tests/e2e/lanes.json
// shards are balanced from these numbers; see tools/e2eLanes.js).
//
// At the end of a run it writes e2e-durations/<lane>[-<shard>].json and, in CI, adds
// a table of the slowest files to the job summary. A file's time is the sum of its
// tests' times (every attempt, retries included): the work it gives the shard, whatever
// the number of workers. The default reporter still prints progress.
//
// It also lists the tests that ran close to their timeout (NEAR_TIMEOUT_SHARE of it, or
// timed out): CI's runners are about twice as slow as a laptop and vary from run to run,
// so a test that passes with little to spare is the next flaky timeout.
//
// And how busy the machine's CPUs were over the run: the browsers, the dev server and
// Playwright share them, so whether a job can take another worker is read from here.

import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { join, relative, sep } from 'node:path';
import { LANE_ENV, SHARD_ENV, REPO_ROOT, E2E_DIR } from './e2eLanes.js';

export const DURATIONS_DIR = 'e2e-durations';

/** Seconds, rounded to tenths. */
const seconds = (ms) => Math.round(ms / 100) / 10;

/** A test attempt that took at least this share of its timeout is reported as near it. */
export const NEAR_TIMEOUT_SHARE = 0.6;

/**
 * The report a run leaves: per spec file, its tests' summed time and count, and per
 * test (title path) its time, and the attempts that came near their timeout (slowest
 * share first). Pure, for tests.
 * @param {{ file: string, title: string, durationMs: number, status: string, retry: number, timeoutMs?: number }[]} results
 */
export function summarizeDurations(
  results,
  { lane = '', shard = '', wallMs = 0, cpu = null } = {},
) {
  const files = {};
  for (const r of results) {
    const entry = (files[r.file] ??= { seconds: 0, tests: 0, retried: 0, ms: 0, titles: {} });
    entry.ms += r.durationMs;
    entry.titles[r.title] = (entry.titles[r.title] ?? 0) + r.durationMs;
    if (r.retry > 0) entry.retried += 1;
    else entry.tests += 1;
  }
  const out = {};
  for (const [file, entry] of Object.entries(files).sort((a, b) => b[1].ms - a[1].ms)) {
    out[file] = {
      seconds: seconds(entry.ms),
      tests: entry.tests,
      retried: entry.retried,
      slowest: Object.entries(entry.titles)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5)
        .map(([title, ms]) => ({ title, seconds: seconds(ms) })),
    };
  }
  const workMs = results.reduce((n, r) => n + r.durationMs, 0);
  const nearTimeout = results
    .filter(
      (r) =>
        r.timeoutMs > 0 &&
        (r.status === 'timedOut' || r.durationMs >= r.timeoutMs * NEAR_TIMEOUT_SHARE),
    )
    .map((r) => ({
      file: r.file,
      title: r.title,
      seconds: seconds(r.durationMs),
      timeoutSeconds: seconds(r.timeoutMs),
      share: Math.round((r.durationMs / r.timeoutMs) * 100) / 100,
      status: r.status,
      retry: r.retry,
    }))
    .sort((a, b) => b.share - a.share);
  return {
    lane,
    shard,
    wallSeconds: seconds(wallMs),
    workSeconds: seconds(workMs),
    cpu,
    files: out,
    nearTimeout,
  };
}

/** A snapshot of the CPUs' cumulative times (os.cpus()), for cpuBusy. */
export function cpuTimes(list = cpus()) {
  let busy = 0;
  let total = 0;
  for (const { times } of list) {
    const all = times.user + times.nice + times.sys + times.idle + times.irq;
    total += all;
    busy += all - times.idle;
  }
  return { cores: list.length, busy, total };
}

/**
 * How busy the CPUs were between two snapshots: the share of all cores' time not idle,
 * 0 to 1 (null when no time passed). Pure.
 */
export function cpuBusy(before, after) {
  const total = after.total - before.total;
  if (!(total > 0)) return null;
  return { cores: after.cores, busy: Math.round(((after.busy - before.busy) / total) * 100) / 100 };
}

/** Log lines for the attempts that came near their timeout (none: no lines). */
export function nearTimeoutLines(report) {
  if (!report.nearTimeout?.length) return [];
  return [
    `[e2e near timeout] ${report.nearTimeout.length} attempt(s) used ${NEAR_TIMEOUT_SHARE * 100}%+ of their timeout:`,
    ...report.nearTimeout.map(
      (t) =>
        `  ${String(Math.round(t.share * 100)).padStart(4)}%  ${t.seconds} s of ${t.timeoutSeconds} s  ${t.file} › ${t.title}${t.status === 'passed' ? '' : ` (${t.status})`}${t.retry ? ' (retry)' : ''}`,
    ),
  ];
}

/** ", CPUs 72% busy (4 cores)" for a report that measured them, else "". */
function cpuText(report) {
  if (!report.cpu) return '';
  return `, CPUs ${Math.round(report.cpu.busy * 100)}% busy (${report.cpu.cores} cores)`;
}

/** Markdown for the job summary. */
export function summaryMarkdown(report, limit = 15) {
  const name = report.lane ? `${report.lane}${report.shard ? ` ${report.shard}` : ''}` : 'e2e';
  const lines = [
    `### e2e durations: ${name}`,
    '',
    `Wall ${(report.wallSeconds / 60).toFixed(1)} min, test work ${(report.workSeconds / 60).toFixed(1)} min${cpuText(report)}.`,
    '',
    '| Spec | Minutes | Tests | Retried |',
    '| --- | ---: | ---: | ---: |',
  ];
  for (const [file, entry] of Object.entries(report.files).slice(0, limit)) {
    lines.push(
      `| ${file} | ${(entry.seconds / 60).toFixed(1)} | ${entry.tests} | ${entry.retried} |`,
    );
  }
  if (report.nearTimeout?.length) {
    lines.push('', `Near their timeout (${NEAR_TIMEOUT_SHARE * 100}%+):`, '');
    lines.push('| Test | Seconds | Timeout | Status |', '| --- | ---: | ---: | --- |');
    for (const t of report.nearTimeout) {
      lines.push(`| ${t.file} › ${t.title} | ${t.seconds} | ${t.timeoutSeconds} | ${t.status} |`);
    }
  }
  return `${lines.join('\n')}\n`;
}

export default class E2eDurationReporter {
  constructor() {
    this.results = [];
    this.start = Date.now();
    this.cpuStart = cpuTimes();
  }

  printsToStdio() {
    return false;
  }

  onBegin() {
    this.start = Date.now();
    this.cpuStart = cpuTimes();
  }

  onTestEnd(test, result) {
    const base = join(REPO_ROOT, E2E_DIR);
    this.results.push({
      file: relative(base, test.location.file).split(sep).join('/'),
      title: test.titlePath().slice(3).join(' › '),
      durationMs: result.duration,
      status: result.status,
      retry: result.retry,
      timeoutMs: test.timeout,
    });
  }

  onEnd() {
    const lane = process.env[LANE_ENV] || '';
    const shard = process.env[SHARD_ENV] || '';
    const report = summarizeDurations(this.results, {
      lane,
      shard,
      wallMs: Date.now() - this.start,
      cpu: cpuBusy(this.cpuStart, cpuTimes()),
    });
    const dir = join(REPO_ROOT, DURATIONS_DIR);
    mkdirSync(dir, { recursive: true });
    const name = `${lane || 'all'}${shard ? `-${shard.replace('/', 'of')}` : ''}.json`;
    writeFileSync(join(dir, name), `${JSON.stringify(report, null, 2)}\n`);
    // Every spec, so the log alone can refresh tests/e2e/durations.json.
    const lines = Object.entries(report.files).map(
      ([file, entry]) => `  ${String(entry.seconds).padStart(6)} s  ${file}`,
    );
    console.log(
      `\n[e2e durations] work ${(report.workSeconds / 60).toFixed(1)} min${cpuText(report)}:\n${lines.join('\n')}`,
    );
    const near = nearTimeoutLines(report);
    if (near.length) console.log(`\n${near.join('\n')}`);
    if (process.env.GITHUB_STEP_SUMMARY) {
      appendFileSync(process.env.GITHUB_STEP_SUMMARY, summaryMarkdown(report));
    }
  }
}
