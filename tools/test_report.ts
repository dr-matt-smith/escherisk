// Runs the project's tests (the files in tests/ whose names end in .test.ts) and the type checker, and writes
// an easy-to-read report:
//
//   test_output/index.html   the report as a web page (open it in Celbridge, or any browser)
//   test_output/summary.md   the same report as Markdown
//   test_output/tap.txt      the test results in TAP format (as printed in the console)
//   test_output/results.json the raw results, for other tools
//
// build.ts calls runTests() after every build. On its own:  npm test
//
// You never need to edit this file.

import { execFile } from "node:child_process";
import { mkdir, readdir, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { basename, dirname, join, sep } from "node:path";
import { run } from "node:test";
import { fileURLToPath } from "node:url";

export type Status = "pass" | "fail" | "skip";

export interface TestResult {
  name: string;
  file: string;
  status: Status;
  line?: number;
  message?: string;
  steps: TestResult[];
}

export interface Problem {
  file: string;
  line: number;
  col: number;
  code: string;
  message: string;
}

export interface CheckResult {
  ok: boolean;
  errors: Problem[];
  text: string;
}

export interface Report {
  when: string;
  project: string;
  tests: TestResult[];
  runError?: string;
  typeErrors: Problem[];
  counts: { passed: number; failed: number; skipped: number };
}

// ---------------------------------------------------------------------------------------------
// Running the tools
// ---------------------------------------------------------------------------------------------

/** Runs a Node script (such as the TypeScript compiler) in the project folder, and collects its output. */
function nodeOutput(root: string, script: string, args: string[]): Promise<{ ok: boolean; out: string; err: string }> {
  return new Promise((resolve) => {
    execFile(
      process.execPath,
      [script, ...args],
      { cwd: root, env: { ...process.env, NO_COLOR: "1" }, maxBuffer: 16 * 1024 * 1024 },
      (error, out, err) => resolve({ ok: !error, out, err }),
    );
  });
}

/** Makes /full/path/to/project/src/x.ts read as src/x.ts, with forward slashes on every system. */
function relative(root: string, text: string): string {
  return text.replaceAll(root + sep, "").replaceAll(root, ".").replaceAll("\\", "/");
}

/** Type checks src/ and tests/ with the TypeScript compiler, using the settings in tsconfig.json. */
export async function typeCheck(root: string): Promise<CheckResult> {
  const tsc = createRequire(join(root, "package.json")).resolve("typescript/bin/tsc");
  const { ok, out } = await nodeOutput(root, tsc, ["--pretty", "false"]);
  const raw = out.trim();
  const errors: Problem[] = [];
  // Each error looks like:  src/x.ts(1,5): error TS2322: message   - and may go on over indented lines.
  const pattern = /^(.+?)\((\d+),(\d+)\): error (TS\d+): (.*(?:\n {2,}.*)*)/gm;
  for (const m of raw.matchAll(pattern)) {
    errors.push({ file: m[1], line: Number(m[2]), col: Number(m[3]), code: m[4], message: m[5].trim() });
  }
  return { ok, errors, text: raw };
}

// ---------------------------------------------------------------------------------------------
// Running the tests
// ---------------------------------------------------------------------------------------------

/** Every *.test.ts file in tests/ (and its folders), in alphabetical order. */
async function testFiles(root: string): Promise<string[]> {
  try {
    const entries = await readdir(join(root, "tests"), { recursive: true });
    return entries.filter((f) => f.endsWith(".test.ts")).sort().map((f) => join(root, "tests", f));
  } catch {
    return []; // no tests/ folder (yet)
  }
}

/**
 * Keeps the useful part of a failure message: drops stack lines from inside Node and the tools in
 * node_modules, and makes paths relative to the project.
 */
function cleanMessage(root: string, message: string): string {
  return relative(root, message)
    .split("\n")
    .filter((line) => !/^\s*at .*(node:|node_modules)/.test(line) && !/^Node\.js v/.test(line))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trimEnd();
}

/** The parts of a test:pass or test:fail event from Node's test runner that the report uses. */
interface TestEventData {
  name: string;
  nesting: number;
  file?: string;
  line?: number;
  skip?: boolean | string;
  todo?: boolean | string;
  details: { error?: Error & { cause?: unknown } };
}

/** The line of `file` that an error happened on, from its stack trace, or undefined if it isn't there. */
function lineIn(file: string, error: (Error & { cause?: unknown }) | undefined): number | undefined {
  const cause = error?.cause instanceof Error ? error.cause : error;
  const escaped = file.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = cause?.stack?.match(new RegExp(`${escaped}:(\\d+)`));
  return match ? Number(match[1]) : undefined;
}

/** The message for a failed test: the assertion's own message, or for a crash, the error and its stack. */
function failureMessage(error: (Error & { cause?: unknown }) | undefined): string {
  if (!error) return "failed";
  const cause = error.cause instanceof Error ? error.cause : error;
  if (cause.name === "AssertionError") return cause.message;
  return cause.stack ?? cause.message;
}

/**
 * Runs the tests with Node's test runner, and turns what it reports into a tree of results (tests, and
 * their steps). Each test file runs in a process of its own, started with tsx so it can be TypeScript.
 */
async function runTestFiles(root: string, files: string[]): Promise<TestResult[]> {
  const top: TestResult[] = [];
  const pending: TestResult[][] = [[]]; // steps waiting for their parent test, by depth
  const errorOutput = new Map<string, string>(); // what each test file printed to stderr
  for await (const event of run({ files, cwd: root, execArgv: ["--import", "tsx"] })) {
    if (event.type === "test:stderr") {
      const { file, message } = event.data as { file?: string; message: string };
      if (file) errorOutput.set(file, (errorOutput.get(file) ?? "") + message);
    }
    if (event.type !== "test:pass" && event.type !== "test:fail") continue;
    const data = event.data as unknown as TestEventData;
    const depth = data.nesting;
    const file = data.file ?? "";
    // A test file that could not even load (for example, it imports a file that doesn't exist) is
    // reported as a failed test named after the file, with the reason in what it printed.
    const fileFailed = data.name === file;
    const result: TestResult = {
      name: fileFailed ? "(this test file could not run)" : data.name,
      file: relative(root, file),
      status: data.skip || data.todo ? "skip" : event.type === "test:pass" ? "pass" : "fail",
      // A step reports before the test it belongs to, so it waits in `pending` until that test reports.
      steps: pending[depth + 1] ?? [],
    };
    pending[depth + 1] = [];
    if (result.status === "fail") {
      const error = data.details.error;
      result.line = lineIn(file, error);
      const why = fileFailed ? errorOutput.get(file)?.trim() : undefined;
      result.message = cleanMessage(root, why || failureMessage(error));
    }
    (pending[depth] ??= []).push(result);
    if (depth === 0) top.push(result);
  }
  return top;
}

function count(results: TestResult[], status: Status): number {
  return results.reduce((n, r) => n + (r.status === status ? 1 : 0) + count(r.steps, status), 0);
}

// ---------------------------------------------------------------------------------------------
// Writing the report
// ---------------------------------------------------------------------------------------------

const useColour = process.stdout.isTTY === true && !process.env.NO_COLOR;
const green = (s: string) => useColour ? `\x1b[32m${s}\x1b[0m` : s;
const red = (s: string) => useColour ? `\x1b[31m${s}\x1b[0m` : s;
const yellow = (s: string) => useColour ? `\x1b[33m${s}\x1b[0m` : s;
const grey = (s: string) => useColour ? `\x1b[90m${s}\x1b[0m` : s;

/** The results in TAP 14 format, with the failure details as readable YAML. */
export function toTap(results: TestResult[], colour = false): string {
  const out: string[] = ["TAP version 14"];
  const paint = (f: (s: string) => string, s: string) => colour ? f(s) : s;
  let file = "";

  function write(list: TestResult[], depth: number): void {
    const pad = "    ".repeat(depth);
    list.forEach((r, i) => {
      if (depth === 0 && r.file !== file) {
        file = r.file;
        out.push(paint(grey, `# ${file}`));
      }
      if (r.steps.length > 0) {
        out.push(`${pad}# Subtest: ${r.name}`);
        write(r.steps, depth + 1);
        out.push(`${pad}    1..${r.steps.length}`);
      }
      const n = i + 1;
      if (r.status === "pass") out.push(paint(green, `${pad}ok ${n} - ${r.name}`));
      if (r.status === "skip") out.push(paint(yellow, `${pad}ok ${n} - ${r.name} # SKIP`));
      if (r.status === "fail") {
        out.push(paint(red, `${pad}not ok ${n} - ${r.name}`));
        out.push(`${pad}  ---`);
        out.push(`${pad}  message: |-`);
        for (const m of (r.message ?? "failed").split("\n")) out.push(`${pad}    ${m}`);
        if (r.line) out.push(`${pad}  at: ${r.file}:${r.line}`);
        out.push(`${pad}  ...`);
      }
    });
  }
  write(results, 0);
  out.push(`1..${results.length}`);
  return out.join("\n");
}

function escapeHtml(s: string): string {
  return s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

function headline(r: Report): string {
  if (r.runError) return "The tests could not run";
  if (r.counts.failed > 0) return `${r.counts.failed} test${r.counts.failed === 1 ? "" : "s"} failing`;
  if (r.counts.passed === 0) return "No tests yet";
  return "All tests passing";
}

function failures(results: TestResult[], path: string[] = []): { path: string[]; result: TestResult }[] {
  return results.flatMap((r) => {
    const here = [...path, r.name];
    const inner = failures(r.steps, here);
    // A test whose only failure is a failed step is reported through that step.
    return r.status === "fail" && inner.length === 0 ? [{ path: here, result: r }] : inner;
  });
}

export function toMarkdown(r: Report): string {
  const md: string[] = [];
  md.push(`# Test report - ${r.project}`, "");
  md.push(`**${headline(r)}** - ${r.when}`, "");
  md.push("| Passed | Failed | Skipped | Type errors |");
  md.push("|---:|---:|---:|---:|");
  md.push(`| ${r.counts.passed} | ${r.counts.failed} | ${r.counts.skipped} | ${r.typeErrors.length} |`);
  md.push("");

  if (r.runError) md.push("## The tests could not run", "", "```text", r.runError, "```", "");

  const failed = failures(r.tests);
  if (failed.length > 0) {
    md.push("## Failing tests", "");
    for (const f of failed) {
      md.push(`### ✗ ${f.path.join(" › ")}`, "", `\`${f.result.file}${f.result.line ? ":" + f.result.line : ""}\``, "");
      md.push("```text", f.result.message ?? "failed", "```", "");
    }
  }

  if (r.typeErrors.length > 0) {
    md.push("## Type errors", "");
    for (const e of r.typeErrors) {
      md.push(`- \`${e.file}:${e.line}:${e.col}\` **${e.code}** ${e.message.replaceAll("\n", " ")}`);
    }
    md.push("");
  }

  md.push("## All tests", "");
  let file = "";
  const icon = { pass: "✓", fail: "✗", skip: "○" };
  function list(results: TestResult[], depth: number): void {
    for (const t of results) {
      if (depth === 0 && t.file !== file) {
        file = t.file;
        md.push("", `**${file}**`, "");
      }
      md.push(`${"  ".repeat(depth)}- ${icon[t.status]} ${t.name}${t.status === "skip" ? " _(skipped)_" : ""}`);
      list(t.steps, depth + 1);
    }
  }
  list(r.tests, 0);
  if (r.tests.length === 0) md.push("_No tests found in tests/._");
  md.push("");
  return md.join("\n");
}

// In a node:assert diff, "+" lines are what the code actually gave and "-" lines what the test expected.
function diffColours(html: string): string {
  return html.split("\n").map((line) =>
    /^\+\s/.test(line)
      ? `<span class="actual">${line}</span>`
      : /^-\s/.test(line)
      ? `<span class="expected">${line}</span>`
      : line
  ).join("\n").replace(
    "+ actual - expected",
    '<span class="actual">+ actual</span> <span class="expected">- expected</span>',
  );
}

export function toHtml(r: Report): string {
  const state = r.runError || r.counts.failed > 0 ? "bad" : r.counts.passed === 0 ? "none" : "good";
  const icon = { pass: "✓", fail: "✗", skip: "○" };

  const tile = (n: number, label: string, kind: string) =>
    `<div class="tile ${n > 0 ? kind : ""}"><b>${n}</b><span>${label}</span></div>`;

  const failed = failures(r.tests).map((f) => `
    <article class="failure">
      <h3><span class="icon fail">✗</span> ${escapeHtml(f.path.join(" › "))}</h3>
      <code class="where">${escapeHtml(f.result.file)}${f.result.line ? ":" + f.result.line : ""}</code>
      <pre>${diffColours(escapeHtml(f.result.message ?? "failed"))}</pre>
    </article>`).join("");

  const problems = (list: Problem[]) =>
    list.map((p) => `
    <li><code class="where">${escapeHtml(`${p.file}:${p.line}:${p.col}`)}</code>
      <span class="code">${escapeHtml(p.code)}</span> ${escapeHtml(p.message)}</li>`).join("");

  const groups = new Map<string, TestResult[]>();
  for (const t of r.tests) groups.set(t.file, [...(groups.get(t.file) ?? []), t]);
  const tree = (list: TestResult[]): string =>
    `<ul class="tree">${
      list.map((t) =>
        `<li><span class="icon ${t.status}">${icon[t.status]}</span> ${escapeHtml(t.name)}${
          t.status === "skip" ? " <em>(skipped)</em>" : ""
        }${t.steps.length ? tree(t.steps) : ""}</li>`
      ).join("")
    }</ul>`;
  const all = [...groups].map(([file, list]) => `<h3 class="file">${escapeHtml(file)}</h3>${tree(list)}`).join("");

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Test report - ${escapeHtml(r.project)}</title>
<style>
  :root { --bg:#f6f7f9; --card:#fff; --text:#1b1f2a; --muted:#5b6472; --line:#dde1e7;
          --good:#2a9d8f; --bad:#e63946; --warn:#f4a261; --none:#457b9d; --pre:#f1f3f6; }
  @media (prefers-color-scheme: dark) {
    :root { --bg:#16191f; --card:#1f232b; --text:#e8eaed; --muted:#9aa3ad; --line:#333a45; --pre:#14171c; }
  }
  * { box-sizing: border-box; }
  body { margin:0; background:var(--bg); color:var(--text); font:15px/1.5 system-ui, -apple-system, "Segoe UI", sans-serif; }
  main { max-width: 900px; margin: 0 auto; padding: 16px; }
  header.banner { border-radius: 10px; padding: 16px 20px; color: #fff; margin-bottom: 16px; }
  header.good { background: var(--good); } header.bad { background: var(--bad); } header.none { background: var(--none); }
  header h1 { margin: 0; font-size: 24px; } header p { margin: 4px 0 0; opacity: .9; }
  .tiles { display:grid; grid-template-columns: repeat(auto-fit, minmax(110px, 1fr)); gap: 8px; margin-bottom: 16px; }
  .tile { background:var(--card); border:1px solid var(--line); border-radius:8px; padding:10px; text-align:center; }
  .tile b { display:block; font-size: 26px; } .tile span { color: var(--muted); font-size: 13px; }
  .tile.good b { color: var(--good); } .tile.bad b { color: var(--bad); } .tile.warn b { color: var(--warn); }
  section { background:var(--card); border:1px solid var(--line); border-radius:10px; padding: 4px 16px 12px; margin-bottom: 16px; }
  h2 { font-size: 18px; } h3 { font-size: 15px; margin: 12px 0 4px; }
  pre { background:var(--pre); border:1px solid var(--line); border-radius:6px; padding:10px; overflow-x:auto; font-size:13px; }
  code { font-family: ui-monospace, Menlo, Consolas, monospace; font-size: 13px; }
  .where { color: var(--muted); }
  .actual { color: var(--bad); } .expected { color: var(--good); }
  .icon { display:inline-block; width: 1.2em; font-weight: bold; }
  .icon.pass { color: var(--good); } .icon.fail { color: var(--bad); } .icon.skip { color: var(--warn); }
  .code { font: 12px ui-monospace, Menlo, monospace; padding: 1px 6px; border-radius: 4px; color: #fff; background: var(--bad); }
  ul.problems { padding-left: 1.2em; } ul.problems li { margin-bottom: 6px; }
  ul.tree { list-style: none; padding-left: 1.2em; margin: 2px 0; }
  h3.file { font-family: ui-monospace, Menlo, monospace; color: var(--muted); font-weight: normal; }
  details summary { cursor: pointer; color: var(--muted); }
  footer { color: var(--muted); font-size: 13px; text-align: center; }
</style>
</head>
<body>
<main>
  <header class="banner ${state}">
    <h1>${escapeHtml(headline(r))}</h1>
    <p>${escapeHtml(r.project)} &middot; ${escapeHtml(r.when)}</p>
  </header>
  <div class="tiles">
    ${tile(r.counts.passed, "passed", "good")}
    ${tile(r.counts.failed, "failed", "bad")}
    ${tile(r.counts.skipped, "skipped", "warn")}
    ${tile(r.typeErrors.length, "type errors", "bad")}
  </div>
  ${r.runError ? `<section><h2>The tests could not run</h2><pre>${escapeHtml(r.runError)}</pre></section>` : ""}
  ${failed ? `<section><h2>Failing tests</h2>${failed}</section>` : ""}
  ${
    r.typeErrors.length
      ? `<section><h2>Type errors</h2><ul class="problems">${problems(r.typeErrors)}</ul></section>`
      : ""
  }
  <section><h2>All tests</h2>${all || "<p><em>No tests found in tests/.</em></p>"}</section>
  <section><details><summary>TAP output</summary><pre>${escapeHtml(toTap(r.tests))}</pre></details></section>
  <footer>Made by tools/test_report.ts &middot; Markdown version: summary.md</footer>
</main>
</body>
</html>
`;
}

// ---------------------------------------------------------------------------------------------
// The whole thing
// ---------------------------------------------------------------------------------------------

/** Runs everything, prints the TAP and a one-line summary, and writes test_output/. */
export async function runTests(root: string, check?: CheckResult): Promise<Report> {
  const outDir = join(root, "test_output");
  await mkdir(outDir, { recursive: true });

  // The tests run without type checking (tsx only strips the types): a test that refers to something not
  // written yet still runs (and fails), instead of stopping every test. Type errors are reported
  // separately, by typeCheck().
  const [files, checked] = await Promise.all([testFiles(root), check ? Promise.resolve(check) : typeCheck(root)]);
  let tests: TestResult[] = [];
  let runError: string | undefined;
  try {
    tests = await runTestFiles(root, files);
  } catch (error) {
    runError = relative(root, error instanceof Error ? error.stack ?? error.message : String(error));
  }

  const report: Report = {
    when: new Date().toLocaleString(),
    project: basename(root),
    tests,
    runError,
    typeErrors: checked.errors,
    counts: { passed: count(tests, "pass"), failed: count(tests, "fail"), skipped: count(tests, "skip") },
  };

  await Promise.all([
    writeFile(join(outDir, "tap.txt"), toTap(tests) + "\n"),
    writeFile(join(outDir, "summary.md"), toMarkdown(report)),
    writeFile(join(outDir, "index.html"), toHtml(report)),
    writeFile(join(outDir, "results.json"), JSON.stringify(report, null, 2)),
  ]);

  // The console: TAP, then one line that says how things stand.
  console.log("");
  if (runError) console.log(red(runError));
  else if (tests.length > 0) console.log(toTap(tests, useColour));
  const { passed, failed, skipped } = report.counts;
  const parts = [
    failed > 0 || runError ? red(`${failed} failed`) : green(`${failed} failed`),
    green(`${passed} passed`),
    skipped > 0 ? yellow(`${skipped} skipped`) : `${skipped} skipped`,
    checked.errors.length > 0 ? red(`${checked.errors.length} type errors`) : "0 type errors",
  ];
  const summary = runError ? red("the tests could not run (see above)") : parts.join(", ");
  console.log(`\nTests: ${summary}  ->  test_output/index.html`);
  return report;
}

// "npm test" runs this file on its own.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = dirname(dirname(fileURLToPath(import.meta.url)));
  const check = await typeCheck(root);
  if (check.text) console.log(check.text);
  const report = await runTests(root, check);
  process.exitCode = report.counts.failed > 0 || report.runError ? 1 : 0;
}
