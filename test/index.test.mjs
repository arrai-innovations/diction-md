import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { DEFAULT_WORDING_RULES, extractProseBlocks, lintMarkdown, splitSentences } from "../src/index.mjs";

describe("diction-md", () => {
    it("keeps list items separate from surrounding paragraphs", () => {
        const source = `Introductory sentence:

- First item has no terminal punctuation
- Second item has no terminal punctuation

Closing sentence.`;

        const blocks = extractProseBlocks(source);

        assert.deepEqual(
            blocks.map(({ kind, analysis }) => ({ kind, analysis })),
            [
                { kind: "paragraph", analysis: "Introductory sentence:" },
                {
                    kind: "list-item",
                    analysis: "First item has no terminal punctuation",
                },
                {
                    kind: "list-item",
                    analysis: "Second item has no terminal punctuation",
                },
                { kind: "paragraph", analysis: "Closing sentence." },
            ],
        );
    });

    it("joins wrapped prose within the same Markdown block", () => {
        const source = `This sentence wraps across
two source lines.

- This list item also wraps
  across two source lines.`;

        assert.deepEqual(
            extractProseBlocks(source).map((block) => block.analysis),
            ["This sentence wraps across two source lines.", "This list item also wraps across two source lines."],
        );
    });

    it("excludes frontmatter, fenced code, tables, and container markers", () => {
        const source = `---
status: draft
---

# Heading

Visible prose.

\`\`\`javascript
const powerful = "not prose";
\`\`\`

::: warning
Important warning.
:::

| Name | Value |
| --- | --- |
`;

        assert.deepEqual(
            extractProseBlocks(source).map((block) => block.analysis),
            ["Heading", "Visible prose.", "Important warning."],
        );
    });

    it("skips a script block through its closing tag, across blank lines", () => {
        const source = `<script setup>
import Button from "./Button.vue";

const powerful = ref(true);
</script>

Visible prose.`;

        assert.deepEqual(
            extractProseBlocks(source).map((block) => block.analysis),
            ["Visible prose."],
        );
    });

    it("skips a component block through the next blank line", () => {
        const source = `<ClientOnly>
<Demo class="flex gap-3">
  <header>A powerful header that reads as markup</header>
  <Widget
    :view="() => import('./View.vue')"
  />
</Demo>
</ClientOnly>

Visible prose.`;

        assert.deepEqual(
            extractProseBlocks(source).map((block) => block.analysis),
            ["Visible prose."],
        );
    });

    it("keeps a lone component tag inside a paragraph as prose", () => {
        const source = "First line of prose.\n<Badge />\nSecond line of prose.";

        assert.deepEqual(
            extractProseBlocks(source).map((block) => block.analysis),
            ["First line of prose. Second line of prose."],
        );
    });

    it("ends a paragraph at a block-level HTML tag or a multi-line comment", () => {
        const source = `First paragraph.
<div>
Markup text.
</div>

Second paragraph.
<!--
An editor note.
-->
Third paragraph.`;

        assert.deepEqual(
            extractProseBlocks(source).map((block) => block.analysis),
            ["First paragraph.", "Second paragraph.", "Third paragraph."],
        );
    });

    it("keeps prose that opens with inline HTML", () => {
        const source = "<kbd>Ctrl</kbd> opens the menu.";

        assert.deepEqual(
            extractProseBlocks(source).map((block) => block.analysis),
            ["Ctrl opens the menu."],
        );
    });

    it("does not merge sentences at Markdown block boundaries", () => {
        const source = `A paragraph without punctuation

A separate paragraph without punctuation`;

        const result = lintMarkdown(source);

        assert.equal(result.metrics.sentences, 2);
        assert.deepEqual(result.findings, []);
    });

    it("reports long sentences and passive-voice candidates", () => {
        const sentence =
            "The existing rows are replaced after the handler receives and validates all twenty contact records from the remote service for this particular account during synchronization.";
        const categories = lintMarkdown(sentence).findings.map(({ category }) => category);

        assert.ok(categories.includes("long-sentence"));
        assert.ok(categories.includes("passive-voice"));
    });

    it("shows only the applicable sentence in a sentence finding", () => {
        const source =
            "This first sentence is short. The second sentence contains enough deliberately repetitive words to cross the configured readability threshold and produce one focused diagnostic for the reader during each documentation review cycle.";
        const result = lintMarkdown(source);

        assert.equal(result.findings.length, 1);
        assert.equal(result.findings[0].category, "long-sentence");
        assert.match(result.findings[0].text, /^The second sentence/);
        assert.doesNotMatch(result.findings[0].text, /first sentence/);
    });

    it("reports configured wording without inspecting inline code", () => {
        const source = "This powerful helper lets you `leveragePowerfully()` and leverage every available feature.";
        const findings = lintMarkdown(source).findings;

        assert.ok(findings.some(({ category }) => category === "marketing"));
        assert.equal(findings.filter(({ category }) => category === "inflated-wording").length, 1);
    });

    it("reports empty framing around cases, examples, and scenarios", () => {
        const sources = [
            "Here is the case that breaks.",
            "Here is an example that fails.",
            "Here are the scenarios to consider.",
            "The following cases reproduce the bug.",
        ];

        for (const source of sources) {
            const findings = lintMarkdown(source).findings;

            assert.equal(findings.length, 1, source);
            assert.equal(findings[0].category, "empty-framing", source);
            assert.equal(findings[0].message.endsWith("State the relevant conditions or result directly."), true);
        }
    });

    it("reports overused wording and common inflections", () => {
        const sources = [
            "Delve into the options.",
            "These parts form a tapestry.",
            "The result is a testament to the design.",
            "This belongs in another realm.",
            "The landscape keeps changing.",
            "Use a multifaceted approach.",
            "Review the system holistically.",
            "This was a pivotal decision.",
            "These meetings fostered collaboration.",
        ];

        for (const source of sources) {
            const findings = lintMarkdown(source).findings;

            assert.equal(findings.length, 1, source);
            assert.equal(findings[0].category, "overused-wording", source);
        }
    });

    it("reports formulaic contrast and trailing-benefit shapes once each", () => {
        const sources = [
            "The cache is not just fast but consistent.",
            "The cache is not just fast, it's consistent.",
            "The change isn't about speed, it's about correctness.",
            "It wasn't a cache; it was a queue.",
            "The CLI is more than just a wrapper.",
            "Review is less about style and more about contracts.",
            "The parser skips code blocks, ensuring that examples are never flagged.",
            "The flag turns on caching, making it faster.",
            "The cache is ready, allowing reads to start.",
            "The flag is set, enabling retries.",
            "The change isn\u2019t just faster, it\u2019s about correctness.",
            "The job runs once a day and isn't just fast, it's reliable.",
            "If the cache is warm, reads skip the disk, enabling faster starts.",
        ];

        for (const source of sources) {
            const findings = lintMarkdown(source).findings.filter(
                ({ category }) => category === "rhetorical-structure",
            );

            assert.equal(findings.length, 1, source);
            assert.equal(findings[0].severity, "warning", source);
        }

        const unreported = [
            "The job takes more than a minute.",
            "If the value isn't set, it's read from the environment.",
            "The parser reads each file, using the cache when it can.",
            "It isn't a cache. It's a queue.",
            "Let's not merge yet, it's unstable.",
            "There isn't one, this is why.",
            "It is not just a cache, and when the store is empty, it's rebuilt.",
            "However, enabling the cache doubles memory use.",
            "For example, allowing writes from any host is unsafe.",
            "In practice, making it optional broke two callers.",
            "So if the value isn't set, it's read from the environment.",
            `"If the value isn't set, it's read," the docs say.`,
            "As long as the value isn't set, it's read from the environment.",
            "If you need retries, enabling the cache helps.",
            "When the cache is cold, allowing writes is unsafe.",
            "On the other hand, enabling the cache doubles memory use.",
            "At the same time, allowing writes is unsafe.",
        ];

        for (const source of unreported) {
            assert.deepEqual(
                lintMarkdown(source).findings.filter(({ category }) => category === "rhetorical-structure"),
                [],
                source,
            );
        }
    });

    it("reports rhetorical uses of underscore without flagging the literal noun", () => {
        const findings = lintMarkdown("This underscores the importance of tests.").findings;

        assert.equal(findings.length, 1);
        assert.equal(findings[0].category, "overused-wording");
        assert.deepEqual(lintMarkdown("Separate the words with an underscore.").findings, []);
    });

    it("reports expanded empty preambles", () => {
        const sources = [
            "It's important to keep in mind that retries can fail.",
            "It’s worth noting that retries can fail.",
            "In today's fast-paced world, requirements change.",
        ];

        for (const source of sources) {
            const findings = lintMarkdown(source).findings;

            assert.equal(findings.length, 1, source);
            assert.equal(findings[0].category, "empty-framing", source);
        }
    });

    it("matches typographic and modifier-letter apostrophes against a straight one in wording rules", () => {
        const wordingRules = [{ category: "banned", pattern: /\bit's\b/gi, message: "Avoid it." }];

        for (const source of ["It's here.", "It’s here.", "Itʼs here."]) {
            assert.equal(lintMarkdown(source, { wordingRules }).findings.length, 1, source);
        }
        assert.deepEqual(lintMarkdown("It‘s here.", { wordingRules }).findings, []);
    });

    it("keeps typographic apostrophes in the exported default rules", () => {
        const emptyFraming = DEFAULT_WORDING_RULES.find(({ category }) => category === "empty-framing");

        assert.ok(new RegExp(emptyFraming.pattern.source, "i").test("It’s worth noting"));
        for (const source of ["It's worth noting that retries fail.", "It’s worth noting that retries fail."]) {
            const findings = lintMarkdown(source).findings;

            assert.equal(findings.length, 1, source);
            assert.equal(findings[0].category, "empty-framing", source);
        }
    });

    it("quotes the source apostrophe in wording-rule findings", () => {
        const wordingRules = [{ category: "banned", pattern: /\bit's\b/gi, message: "Avoid it." }];
        const findings = lintMarkdown("Read this. It’s here.", { wordingRules }).findings;

        assert.equal(findings.length, 1);
        assert.equal(findings[0].message, '"It’s": Avoid it.');
        assert.equal(findings[0].text, "It’s here.");
    });

    it("keeps the meaning of a typographic apostrophe written in a rule", () => {
        const count = (pattern, source) =>
            lintMarkdown(source, { wordingRules: [{ category: "banned", pattern, message: "Avoid it." }] }).findings
                .length;

        assert.equal(count(/’/g, "It’s here. Don't go."), 1);
        assert.equal(count(new RegExp("’", "g"), "It’s here. Don't go."), 1);
        assert.equal(count(/\bit’s\b/gi, "It’s here."), 1);
        assert.equal(count(/\bit\u{2019}s\b/giu, "It’s here."), 1);
        assert.equal(count(new RegExp("n[^’]t", "g"), "Don't go."), 1);
    });

    it("widens a straight apostrophe inside a character class", () => {
        const count = (pattern, source) =>
            lintMarkdown(source, { wordingRules: [{ category: "banned", pattern, message: "Avoid it." }] }).findings
                .length;

        assert.equal(count(/n[^']t/g, "Don't. Don’t. Donʼt."), 0);
        assert.equal(count(/n[']t/g, "Don’t."), 1);
        assert.equal(count(/n['-z]t/g, "Don’t."), 1);
        assert.equal(count(new RegExp("n\\'t", "g"), "Don’t."), 1);
        assert.equal(count(/[\]']s/g, "It’s here."), 1);
        assert.equal(count(/[-']s/g, "It\u2019s here."), 1);
        assert.equal(count(/[^]'s/g, "It\u2019s here."), 1);
        assert.equal(count(new RegExp("x[]'|it's", "gi"), "It\u2019s here."), 1);
        // The v flag allows nested classes, so a pattern with it stays as written.
        assert.equal(count(/n't/gv, "Don\u2019t."), 0);
    });

    it("keeps a range from forming when it widens a class that ends in a hyphen", () => {
        const matches = (source) =>
            lintMarkdown(source, {
                wordingRules: [{ category: "banned", pattern: /\b[\w'-]+\b/g, message: "Word." }],
                prohibitDashes: false,
            }).findings.map(({ message }) => message.slice(1, message.indexOf('"', 1)));

        assert.deepEqual(matches("Don\u2019t mix cache\u2014disk."), ["Don\u2019t", "mix", "cache", "disk"]);
        assert.deepEqual(matches("Caf\u00e9"), ["Caf"]);
    });

    it("reports formulaic contrasts and catch questions", () => {
        const sources = ["It is not only fast, but also reliable.", "The catch? It needs a token."];

        for (const source of sources) {
            const findings = lintMarkdown(source).findings;

            assert.equal(findings.length, 1, source);
            assert.equal(findings[0].category, "rhetorical-structure", source);
        }

        assert.deepEqual(lintMarkdown("What is the catch?").findings, []);
    });

    it("allows here-is wording that introduces a concrete object", () => {
        assert.deepEqual(lintMarkdown("Here is the generated configuration.").findings, []);
    });

    it("reports prohibited dash characters as errors", () => {
        const result = lintMarkdown("Replace this clause—then describe the 1–10 range.");

        assert.equal(result.findings.length, 1);
        assert.equal(result.findings[0].severity, "error");
        assert.equal(result.findings[0].category, "typography");
    });

    it("reports paragraphs with more than six sentences", () => {
        const result = lintMarkdown(
            "One thing. Two things. Three things. Four things. Five things. Six things. Seven things.",
        );

        assert.ok(result.findings.some(({ category }) => category === "long-paragraph"));
    });

    it("keeps longer fences open across shorter fence lines", () => {
        const source = [
            "````markdown",
            "```js",
            'const hidden = "powerful";',
            "```",
            "````",
            "",
            "Visible prose.",
        ].join("\n");

        assert.deepEqual(
            extractProseBlocks(source).map((block) => block.analysis),
            ["Visible prose."],
        );
    });

    it("does not close a fence on a marker with an info string", () => {
        const source = "```\n```js\nstill code\n```\n\nAfter.";

        assert.deepEqual(
            extractProseBlocks(source).map((block) => block.analysis),
            ["After."],
        );
    });

    it("keeps intraword underscores while stripping emphasis", () => {
        assert.equal(
            extractProseBlocks("Rename foo_bar and baz_qux now.")[0].analysis,
            "Rename foo_bar and baz_qux now.",
        );
        assert.equal(
            extractProseBlocks("Use _emphasis_ and __strong__ markers.")[0].analysis,
            "Use emphasis and strong markers.",
        );
    });

    it("keeps code span content out of the link, HTML, and emphasis passes", () => {
        const source = "Wrap **`<KeepAlive>`, `intendTo*`, and `[label](href)`** in one clause.";
        const block = extractProseBlocks(source)[0];

        assert.equal(block.display, "Wrap `<KeepAlive>`, `intendTo*`, and `[label](href)` in one clause.");
        assert.equal(block.analysis, "Wrap code, code, and code in one clause.");
    });

    it("reads a code span delimited by any run of backticks as one span", () => {
        for (const source of ["Run ``x`` now.", "Use ``a ` b`` and stop.", "Wrap ```a `` b``` here."]) {
            const block = extractProseBlocks(source)[0];

            assert.equal(block.display, source);
            assert.equal(block.analysis.split(" ").filter((word) => word === "code").length, 1);
            assert.doesNotMatch(block.analysis, /`/);
        }
    });

    it("splits before a sentence that opens with a double-backtick span", () => {
        const source = "Stop here. ``a ` b`` starts the next sentence.";

        assert.equal(lintMarkdown(source).metrics.sentences, 2);
        assert.equal(extractProseBlocks(source)[0].analysis, "Stop here. code starts the next sentence.");
    });

    it("reads a code span that wraps across lines as one span", () => {
        const source =
            "Line one is here.\nThe ``x\ny\nz`` spans lines. Wrap `a\nb` and `c` end.\nLast line has utilize.";
        const block = extractProseBlocks(source)[0];

        assert.equal(
            block.analysis,
            "Line one is here. The code spans lines. Wrap code and code end. Last line has utilize.",
        );
        assert.equal(
            block.display,
            "Line one is here. The ``x y z`` spans lines. Wrap `a b` and `c` end. Last line has utilize.",
        );
        assert.deepEqual(
            lintMarkdown(source).findings.map(({ category, line }) => ({ category, line })),
            [{ category: "inflated-wording", line: 6 }],
        );
    });

    it("does not open a code span with an escaped backtick", () => {
        for (const source of ["Use \\`` not code`` here.", "Use \\` not code` here."]) {
            assert.equal(extractProseBlocks(source)[0].analysis, source);
        }
        // A backslash inside a span is literal, and an escaped backslash
        // leaves the backtick after it free to open a span.
        assert.equal(extractProseBlocks("Keep `foo\\`bar` here.")[0].analysis, "Keep codebar` here.");
        assert.equal(extractProseBlocks("Keep \\\\`code` here.")[0].analysis, "Keep \\\\code here.");
    });

    it("prints a sentence finding with its multi-backtick spans as written", () => {
        const result = lintMarkdown("Stop here. The ``a ` b`` value was set by ```loader```.");

        assert.deepEqual(
            result.findings.map(({ category, text }) => ({ category, text })),
            [{ category: "passive-voice", text: "The ``a ` b`` value was set by ```loader```." }],
        );
    });

    it("keeps a backtick run without a matching closer as literal text", () => {
        for (const source of ["Odd ``a` stays.", "Lonely `` run here."]) {
            assert.equal(extractProseBlocks(source)[0].analysis, source);
        }
    });

    it("splits a sentence that opens with an inline code span", () => {
        const source = "Both inputs are required. `pkKey` names the primary key field.";
        const result = lintMarkdown(source);

        assert.equal(result.metrics.sentences, 2);
        assert.deepEqual(splitSentences(extractProseBlocks(source)[0].display), [
            "Both inputs are required.",
            "`pkKey` names the primary key field.",
        ]);
    });

    it("keeps a sentence whole when a code span inside it holds sentence punctuation", () => {
        const source = `Call \`render(). Then\` again ${"and again ".repeat(20)}and again.`;
        const result = lintMarkdown(source);

        assert.equal(result.findings.length, 1);
        assert.equal(result.findings[0].category, "very-long-sentence");
        assert.equal(result.findings[0].text, source);
    });

    it("prints only the flagged sentence when a code span holds sentence punctuation", () => {
        const long =
            "This second sentence keeps going with enough plain words to pass the warning threshold for sentence length, which the linter sets at twenty-five words today.";

        for (const span of ["`a. B`", "`a. #1`"]) {
            const result = lintMarkdown(`Set ${span} first. ${long} The \`x\` call ends it.`);

            assert.equal(result.metrics.sentences, 3);
            assert.deepEqual(
                result.findings.map(({ category, text }) => ({ category, text })),
                [{ category: "long-sentence", text: long }],
            );
        }
    });

    it("prints a flagged sentence with its code spans in display form", () => {
        const result = lintMarkdown("Stop here. The `a. B` value was set by the loader.");

        assert.deepEqual(
            result.findings.map(({ category, text }) => ({ category, text })),
            [{ category: "passive-voice", text: "The `a. B` value was set by the loader." }],
        );
    });

    it("prints a block-final sentence that ends on a code span in full", () => {
        // The last span renders longer than the word "code", so an end offset
        // that skipped its shift would cut the sentence short.
        const result = lintMarkdown("Stop here. The value was set by `x` and `loader`");

        assert.deepEqual(
            result.findings.map(({ category, text }) => ({ category, text })),
            [{ category: "passive-voice", text: "The value was set by `x` and `loader`" }],
        );
    });

    it("prints only the sentence that holds a dash or wording match", () => {
        const result = lintMarkdown(
            "The cache works well. This powerful runtime handles it — mostly. We utilize it daily.",
        );

        assert.deepEqual(
            result.findings.map(({ category, text }) => ({ category, text })),
            [
                { category: "typography", text: "This powerful runtime handles it — mostly." },
                { category: "marketing", text: "This powerful runtime handles it — mostly." },
                { category: "inflated-wording", text: "We utilize it daily." },
            ],
        );
    });

    it("prints a wording match's sentence with its code spans in display form", () => {
        const result = lintMarkdown("Set `a. B` first. The `c. D` helper is robust. Done.");

        assert.deepEqual(
            result.findings.map(({ category, text }) => ({ category, text })),
            [{ category: "marketing", text: "The `c. D` helper is robust." }],
        );
    });

    it("prints every sentence from the first dash to the last in one typography finding", () => {
        const result = lintMarkdown("Intro is fine. First — dash here. Middle is fine. Last – dash there. After it.");

        assert.deepEqual(
            result.findings.map(({ category, line, text }) => ({ category, line, text })),
            [{ category: "typography", line: 1, text: "First — dash here. Middle is fine. Last – dash there." }],
        );
    });

    it("prints the whole block when a dash sits outside every sentence", () => {
        // A block with no words has no sentences, so no sentence holds the dash.
        assert.deepEqual(
            lintMarkdown("Before.\n\n— –\n\nAfter.").findings.map(({ category, line, text }) => ({
                category,
                line,
                text,
            })),
            [{ category: "typography", line: 3, text: "— –" }],
        );
    });

    it("prints a one-sentence paragraph whole for dash and wording findings", () => {
        const source = "One sentence with a powerful claim — and a dash.";

        assert.deepEqual(
            lintMarkdown(source).findings.map(({ text }) => text),
            [source, source],
        );
    });

    it("treats setext headings as headings excluded from metrics", () => {
        const source = "Heading Text\n===\n\nSecond Heading\n---\n\nBody prose sentence.";
        const blocks = extractProseBlocks(source);

        assert.deepEqual(
            blocks.map(({ kind, analysis, includeInMetrics }) => ({
                kind,
                analysis,
                includeInMetrics,
            })),
            [
                { kind: "heading", analysis: "Heading Text", includeInMetrics: false },
                {
                    kind: "heading",
                    analysis: "Second Heading",
                    includeInMetrics: false,
                },
                {
                    kind: "paragraph",
                    analysis: "Body prose sentence.",
                    includeInMetrics: true,
                },
            ],
        );
        assert.equal(lintMarkdown(source).metrics.sentences, 1);
    });

    it("skips thematic breaks", () => {
        const source = "First paragraph.\n\n---\n\n* * *\n\n___\n\nSecond paragraph.";

        assert.deepEqual(
            extractProseBlocks(source).map((block) => block.analysis),
            ["First paragraph.", "Second paragraph."],
        );
    });

    it("skips indented code blocks after paragraphs", () => {
        const source = "Intro paragraph.\n\n    const powerful = 1;\n\nAfter paragraph.";

        assert.deepEqual(
            extractProseBlocks(source).map((block) => block.analysis),
            ["Intro paragraph.", "After paragraph."],
        );
    });

    it("keeps indented continuations after list items", () => {
        const source = "- List item text\n\n    Continuation prose for the item.";

        assert.deepEqual(
            extractProseBlocks(source).map(({ kind, analysis }) => ({
                kind,
                analysis,
            })),
            [
                { kind: "list-item", analysis: "List item text" },
                { kind: "paragraph", analysis: "Continuation prose for the item." },
            ],
        );
    });

    it("skips reference link definitions and collapses reference links", () => {
        const source = 'Read the [guide][g] first.\n\n[g]: https://example.com/a—b "Title—here"';
        const result = lintMarkdown(source);

        assert.deepEqual(
            extractProseBlocks(source).map((block) => block.analysis),
            ["Read the guide first."],
        );
        assert.deepEqual(result.findings, []);
    });

    it("skips tables without leading pipes", () => {
        const source = "Intro.\n\nName | Powerful Value\n--- | ---\nfoo | 1\n\nAfter.";

        assert.deepEqual(
            extractProseBlocks(source).map((block) => block.analysis),
            ["Intro.", "After."],
        );
    });

    it("does not split sentences after common abbreviations", () => {
        assert.deepEqual(splitSentences("Use a helper, e.g. React, when needed. Compare it vs. Vue next."), [
            "Use a helper, e.g. React, when needed.",
            "Compare it vs. Vue next.",
        ]);
    });

    it("splits before a sentence that opens with an issue reference", () => {
        assert.deepEqual(splitSentences("The fix landed. #42 tracks the follow-up. #hashtag stays."), [
            "The fix landed.",
            "#42 tracks the follow-up. #hashtag stays.",
        ]);
    });

    it("splits before a sentence that opens with a repository or merge request reference", () => {
        for (const reference of [
            "owner/repo#42",
            "!42",
            "group/project!42",
            "group/subgroup/project!42",
            "project!42",
            "project#42",
        ]) {
            assert.deepEqual(splitSentences(`The fix landed. ${reference} tracks it.`), [
                "The fix landed.",
                `${reference} tracks it.`,
            ]);
        }
    });

    it("does not split before a lowercase start without a reference number", () => {
        for (const start of ["owner/repo#tag", "owner/repo", "project#tag", "and/or", "! now", "# now"]) {
            const text = `The fix landed. ${start} stays.`;
            assert.deepEqual(splitSentences(text), [text]);
        }
    });

    it("does not split after no. when a number or reference follows", () => {
        assert.deepEqual(
            splitSentences(
                "See PR no. #42 for details. See MR no. !42 next. See PR no. owner/repo#42 too. See MR no. group/project!42 too. Use item No. 4 next. The answer is no. Then we left.",
            ),
            [
                "See PR no. #42 for details.",
                "See MR no. !42 next.",
                "See PR no. owner/repo#42 too.",
                "See MR no. group/project!42 too.",
                "Use item No. 4 next.",
                "The answer is no.",
                "Then we left.",
            ],
        );
    });

    it("does not join a linked issue reference to the sentence before it", () => {
        const opening = "The parser now keeps each of these short sentences apart from the next one.";
        const result = lintMarkdown(
            `${opening} [#42](https://example.com/42) tracks the remaining work on the parser and its boundary tests.`,
        );

        assert.equal(result.metrics.sentences, 2);
        assert.deepEqual(
            result.findings.filter((finding) => finding.category.endsWith("long-sentence")),
            [],
        );
    });

    it("counts words consistently between checks and metrics", () => {
        const result = lintMarkdown("A well-known helper ships 12 utilities.");

        assert.equal(result.metrics.words, 6);
        assert.equal(result.metrics.averageWordsPerSentence, 6);
    });

    it("attributes findings to the source line within a block", () => {
        const source = "First line stays fine here.\nThe cache was cleared by a powerful runtime.";
        const findings = lintMarkdown(source).findings;
        const passive = findings.find(({ category }) => category === "passive-voice");
        const marketing = findings.find(({ category }) => category === "marketing");

        assert.equal(passive.line, 2);
        assert.equal(marketing.line, 2);
    });

    it("attributes block findings to the first prose line", () => {
        const source =
            "<!-- an aside for editors -->\nOne thing. Two things. Three things. Four things. Five things. Six things. Seven things.";
        const finding = lintMarkdown(source).findings.find(({ category }) => category === "long-paragraph");

        assert.equal(finding.line, 2);
    });

    it("does not expose internal accumulator state on blocks", () => {
        const blocks = extractProseBlocks("One paragraph.\n\n- One item.");

        assert.ok(blocks.every((block) => !("parts" in block)));
    });

    it("honors wording rule severity", () => {
        const result = lintMarkdown("Do not say foobar here.", {
            wordingRules: [
                {
                    category: "banned",
                    pattern: /\bfoobar\b/g,
                    message: "Do not.",
                    severity: "error",
                },
            ],
        });

        assert.equal(result.findings.length, 1);
        assert.equal(result.findings[0].severity, "error");
    });

    it("suppresses findings on the line after disable-next-line", () => {
        const source = "<!-- diction-md-disable-next-line -->\nThe cache was cleared by a powerful runtime.";

        assert.deepEqual(lintMarkdown(source).findings, []);
    });

    it("scopes disable-next-line to the listed categories", () => {
        const source =
            "<!-- diction-md-disable-next-line passive-voice -->\nThe cache was cleared by a powerful runtime.";

        assert.deepEqual(
            lintMarkdown(source).findings.map(({ category }) => category),
            ["marketing"],
        );
    });

    it("accepts comma-separated directive categories", () => {
        const source =
            "<!-- diction-md-disable-next-line passive-voice, marketing -->\nThe cache was cleared by a powerful runtime.";

        assert.deepEqual(lintMarkdown(source).findings, []);
    });

    it("applies disable-next-line to a line inside a paragraph", () => {
        const source =
            "First line stays fine here.\n<!-- diction-md-disable-next-line -->\nThe cache was cleared by a powerful runtime.";

        assert.deepEqual(lintMarkdown(source).findings, []);
    });

    it("suppresses findings between disable and enable", () => {
        const source = [
            "<!-- diction-md-disable marketing -->",
            "",
            "The first powerful feature.",
            "",
            "<!-- diction-md-enable marketing -->",
            "",
            "The second powerful feature.",
        ].join("\n");
        const findings = lintMarkdown(source).findings;

        assert.equal(findings.length, 1);
        assert.equal(findings[0].line, 7);
    });

    it("closes every open disable on a bare enable", () => {
        const source = [
            "<!-- diction-md-disable marketing -->",
            "",
            "<!-- diction-md-enable -->",
            "",
            "A powerful feature.",
        ].join("\n");

        assert.equal(lintMarkdown(source).findings.length, 1);
    });

    it("runs an unmatched disable to the end of the file", () => {
        const source = "<!-- diction-md-disable -->\n\nA powerful feature.\n\nThe cache was cleared by the runtime.";

        assert.deepEqual(lintMarkdown(source).findings, []);
    });

    it("keeps suppressed prose in the readability metrics", () => {
        const source = "<!-- diction-md-disable -->\n\nA powerful feature.";
        const result = lintMarkdown(source);

        assert.deepEqual(result.findings, []);
        assert.equal(result.metrics.sentences, 1);
        assert.equal(result.metrics.words, 3);
    });

    it("ignores directives inside fenced code blocks", () => {
        const source = "```\n<!-- diction-md-disable -->\n```\n\nA powerful feature.";
        const findings = lintMarkdown(source).findings;

        assert.equal(findings.length, 1);
        assert.equal(findings[0].category, "marketing");
    });

    it("ignores unknown directive categories", () => {
        const source = "<!-- diction-md-disable-next-line no-such-check -->\nA powerful feature.";

        assert.equal(lintMarkdown(source).findings.length, 1);
    });

    it("splits ordinary prose sentences", () => {
        assert.deepEqual(splitSentences("First sentence. Second sentence? Third sentence!"), [
            "First sentence.",
            "Second sentence?",
            "Third sentence!",
        ]);
    });

    it("accepts threshold and rule overrides", () => {
        const result = lintMarkdown("This sentence has five simple words.", {
            hardSentenceWords: 5,
            veryHardSentenceWords: 6,
            wordingRules: [],
            prohibitDashes: false,
        });

        assert.equal(result.findings.length, 1);
        assert.equal(result.findings[0].category, "very-long-sentence");
    });

    it("ignores inline directives when honorDirectives is off", () => {
        const source = `<!-- diction-md-disable typography -->
This clause—wait for it—uses em dashes.`;

        assert.equal(lintMarkdown(source).findings.length, 0);

        const result = lintMarkdown(source, { honorDirectives: false });

        assert.equal(result.findings.length, 1);
        assert.equal(result.findings[0].category, "typography");
    });
});
