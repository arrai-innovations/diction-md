import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const bin = fileURLToPath(new URL("../bin/diction-md.mjs", import.meta.url));
const dashFixture = fileURLToPath(new URL("./fixtures/dash.md", import.meta.url));
const suppressedDashFixture = fileURLToPath(new URL("./fixtures/suppressed-dash.md", import.meta.url));
const bannedWordConfig = fileURLToPath(new URL("./fixtures/banned-word-config.json", import.meta.url));
const apostropheConfig = fileURLToPath(new URL("./fixtures/apostrophe-config.json", import.meta.url));

function run(...args) {
    return spawnSync(process.execPath, [bin, ...args], { encoding: "utf8" });
}

function pipe(input, ...args) {
    return spawnSync(process.execPath, [bin, ...args], { encoding: "utf8", input });
}

describe("diction-md CLI", () => {
    it("prints usage and fails without file arguments", () => {
        const { status, stderr } = run();

        assert.equal(status, 1);
        assert.match(stderr, /Usage:/);
    });

    it("explains warnings when the report contains one", () => {
        const { status, stdout } = pipe("We utilize the cache.\n");

        assert.equal(status, 0);
        assert.match(stdout, /warning inflated-wording/);
        assert.match(stdout, /Warnings are advisory\./);
    });

    it("omits the warning note when the report has only errors", () => {
        const { stdout } = pipe("A clause—here.\n");

        assert.doesNotMatch(stdout, /Warnings are advisory/);
    });

    it("keeps the warning note out of JSON output", () => {
        const { stdout } = pipe("We utilize the cache.\n", "--json");

        assert.doesNotMatch(stdout, /Warnings are advisory/);
        assert.doesNotThrow(() => JSON.parse(stdout));
    });

    it("rejects unknown options", () => {
        const { status, stderr } = run("--nope", dashFixture);

        assert.equal(status, 1);
        assert.match(stderr, /Unknown option: --nope/);
    });

    it("rejects --config without a path", () => {
        const { status, stderr } = run(dashFixture, "--config");

        assert.equal(status, 1);
        assert.match(stderr, /--config requires a path/);
    });

    it("reports unreadable files without a stack trace", () => {
        const { status, stderr } = run("does-not-exist.md");

        assert.equal(status, 1);
        assert.match(stderr, /does-not-exist\.md/);
        assert.ok(!stderr.includes("node:internal"));
    });

    it("stays advisory by default", () => {
        const { status, stdout } = run(dashFixture);

        assert.equal(status, 0);
        assert.match(stdout, /typography/);
    });

    it("fails on error findings with --strict", () => {
        const { status } = run("--strict", dashFixture);

        assert.equal(status, 1);
    });

    it("passes --strict when a directive suppresses the error", () => {
        const { status, stdout } = run("--strict", suppressedDashFixture);

        assert.equal(status, 0);
        assert.doesNotMatch(stdout, /typography/);
    });

    it("produces machine-readable output with --json", () => {
        const { status, stdout } = run("--json", dashFixture);
        const results = JSON.parse(stdout);

        assert.equal(status, 0);
        assert.equal(results.length, 1);
        assert.ok(results[0].result.findings.some(({ category }) => category === "typography"));
    });

    it("applies option overrides from --config", () => {
        const { status, stdout } = run("--strict", "--config", bannedWordConfig, dashFixture);

        assert.equal(status, 1);
        assert.match(stdout, /banned/);
        assert.doesNotMatch(stdout, /typography/);
    });

    it("matches a --config rule written with a straight apostrophe against a typographic one", () => {
        const { stdout } = pipe("It\u2019s here.\n", "--json", "--config", apostropheConfig);
        const [finding] = JSON.parse(stdout)[0].result.findings;

        assert.equal(finding.category, "banned");
        assert.equal(finding.message, '"It\u2019s": Name the subject.');
    });

    it("reads standard input when given no file arguments", () => {
        const { status, stdout } = pipe("A clause—here.\n");

        assert.equal(status, 0);
        assert.match(stdout, /<stdin>:1 error typography/);
    });

    it("applies options to standard input", () => {
        const { status, stdout } = pipe("A clause—here.\n", "--strict", "--json");
        const results = JSON.parse(stdout);

        assert.equal(status, 1);
        assert.equal(results[0].path, "<stdin>");
        assert.ok(results[0].result.findings.some(({ category }) => category === "typography"));
    });

    it("prints usage for empty standard input", () => {
        const { status, stderr } = pipe("   \n");

        assert.equal(status, 1);
        assert.match(stderr, /Usage:/);
    });

    it("prefers file arguments over standard input", () => {
        const { status, stdout } = pipe("A clause—here.\n", dashFixture);

        assert.equal(status, 0);
        assert.doesNotMatch(stdout, /<stdin>/);
        assert.match(stdout, /dash\.md/);
    });

    it("ignores inline directives with --no-directives", () => {
        const honored = run("--strict", suppressedDashFixture);

        assert.equal(honored.status, 0);
        assert.doesNotMatch(honored.stdout, /typography/);

        const { status, stdout } = run("--strict", "--no-directives", suppressedDashFixture);

        assert.equal(status, 1);
        assert.match(stdout, /typography/);
    });
});
