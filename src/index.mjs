const PASSIVE =
    /\b(?:am|is|are|was|were|be|been|being)\s+(?:\w+ed|shown|given|done|known|made|run|set|kept|left|built|written|read|passed|found|taken)\b/gi;

const WORD_PATTERN = /[A-Za-z0-9][A-Za-z0-9'’/-]*/g;

// A sentence can open with an inline code span, which reads as a lowercase
// start. lintMarkdown splits analysis text, where the span is the token
// "code". The backtick alternative covers callers that pass display text,
// where the span keeps its backticks, to splitSentences. Both join the
// sentence-case starts the boundary already accepts. A sentence can
// also open with an issue, pull request, or merge request reference: "#42" or
// "!42", optionally after a project or path such as "project!42",
// "owner/repo#42", or "group/subgroup/project!42". The pattern accepts any
// such path, including a file path with a numbered anchor, because each one
// starts a new sentence when it follows sentence-ending punctuation. A
// lowercase word without "#" or "!" and a digit does not start a sentence.
const REFERENCE_START = String.raw`(?:[\w.-]+(?:/[\w.-]+)*)?[#!]\d`;
const SENTENCE_START = String.raw`["'(]?(?:[A-Z0-9]|${REFERENCE_START}|\x60|code\b)`;

// "No." before a number or a reference, as in "no. 4", "No. #42", or
// "no. owner/repo#42", abbreviates "number". Before anything else it can end
// a sentence, as in "The answer is no."
const SENTENCE_BOUNDARY = new RegExp(
    String.raw`(?<=[.!?])(?<!\b(?:[eE]\.g|[iI]\.e|[vV]s|[cC]f)\.)(?!(?<=\b[nN]o\.)\s+(?:${REFERENCE_START}|\d))\s+(?=${SENTENCE_START})`,
    "g",
);

const TABLE_DELIMITER = /^\|?(?:\s*:?-+:?\s*\|)+\s*:?-+:?\s*\|?$/;

const FENCE_PATTERN = /^\s*(`{3,}|~{3,})(.*)$/;

// A closing fence uses the same character, is at least as long as the
// opening fence, and carries no info string.
function closesFence(fence, fenceMatch) {
    return (
        Boolean(fenceMatch) &&
        fenceMatch[1][0] === fence[0] &&
        fenceMatch[1].length >= fence.length &&
        !fenceMatch[2].trim()
    );
}

const HTML_BLOCK_TAGS =
    "address|article|aside|base|basefont|blockquote|body|caption|center|col|colgroup|dd|details|dialog|dir|div|dl|dt|fieldset|figcaption|figure|footer|form|frame|frameset|h[1-6]|head|header|hr|html|iframe|legend|li|link|main|menu|menuitem|nav|noframes|ol|optgroup|option|p|param|search|section|summary|table|tbody|td|tfoot|th|thead|title|tr|track|ul";

const HTML_ATTRIBUTE = String.raw`\s+[A-Za-z_:][\w.:-]*(?:\s*=\s*(?:[^\s"'=<>\x60]+|'[^']*'|"[^"]*"))?`;

// The CommonMark HTML block kinds, in spec order. A kind with an end pattern
// closes on the line that matches it, which can be the opening line; a kind
// without one runs to the next blank line. The last kind is a complete tag
// alone on its line, such as a Vue component, and cannot interrupt a paragraph.
const HTML_BLOCK_KINDS = [
    { start: /^<(?:pre|script|style|textarea)(?:\s|>|$)/i, end: /<\/(?:pre|script|style|textarea)>/i },
    { start: /^<!--/, end: /-->/ },
    { start: /^<\?/, end: /\?>/ },
    { start: /^<![A-Za-z]/, end: />/ },
    { start: /^<!\[CDATA\[/, end: /\]\]>/ },
    { start: new RegExp(String.raw`^</?(?:${HTML_BLOCK_TAGS})(?:\s|/?>|$)`, "i") },
    {
        start: new RegExp(
            String.raw`^(?:<(?!(?:pre|script|style|textarea)(?![\w-]))[A-Za-z][\w-]*(?:${HTML_ATTRIBUTE})*\s*/?>|</[A-Za-z][\w-]*\s*>)\s*$`,
            "i",
        ),
        continuesParagraph: true,
    },
];

// A directive is an HTML comment on its own line, optionally naming the
// finding categories it covers. No categories means every category.
const DIRECTIVE_PATTERN = /^\s{0,3}<!--\s*diction-md-(disable-next-line|disable|enable)((?:[\s,]+[\w-]+)*)\s*-->\s*$/;

// Building blocks for the contrast rule. APOSTROPHE accepts the straight and
// typographic forms. A reframe names its subject again with a pronoun and a
// form of "be", as in ", it's" or "; they were". NEGATION needs a subject
// pronoun before a contracted "be", so "Let's not" does not count, and it
// skips "there isn't", which states that something is absent.
const APOSTROPHE = "['’]";
const REFRAME = String.raw`[,;]\s*(?:it|this|that|they)(?:${APOSTROPHE}s|${APOSTROPHE}re|\s+(?:is|are|was|were))\b`;
const NOT_JUST = String.raw`(?:\bnot|n${APOSTROPHE}t)\s+just\b`;
const NEGATION = String.raw`(?:(?<!\bthere\s+)\b(?:is|are|was|were)(?:n${APOSTROPHE}t|\s+not)|\b(?:it|that|this|they|he|she|we|you)${APOSTROPHE}(?:s|re)\s+not)\b`;

// A negation in a clause that opens with a conditional or causal word states
// a condition, as in "If the value isn't set, it's read from the
// environment", so the contrast shapes that start with a negation skip it.
// The opener must start its clause, optionally after an opening quotation
// mark or a word such as "and", "so", or "even".
// The lookahead runs the lookbehind only where a negation starts, and the
// lookbehind reaches back at most 120 characters, so the check stays linear
// in the length of the text.
const QUOTE = "[\"\u201C'\u2018]";
const LEADING_CONJUNCTION = String.raw`(?:(?:and|but|or|so|even|only)\s+)?`;
const CLAUSE_START = String.raw`(?:^|[.!?,;:(]\s*)${QUOTE}?${LEADING_CONJUNCTION}`;
const OPENER = String.raw`(?:if|when|whenever|unless|because|since|although|though|while|whether|once|until|as long as)`;
const OUTSIDE_CONDITION = String.raw`(?=${NOT_JUST}|${NEGATION})(?<!${CLAUSE_START}${OPENER}\b[^.!?,;:]{0,120})`;

// Each alternative stays within one sentence. A reframe must follow the
// negation's first clause break, so a negation in one clause and a pronoun
// in a later, unrelated clause do not pair up. One pattern holds every
// contrast shape, so a span that fits two shapes, such as "isn't just fast,
// it's", produces one finding.
const FORMULAIC_CONTRAST = new RegExp(
    [
        String.raw`${OUTSIDE_CONDITION}${NOT_JUST}(?:[^.!?]{1,120}?\bbut\b|[^.!?,;:]{1,120}${REFRAME})`,
        String.raw`${OUTSIDE_CONDITION}${NEGATION}[^.!?,;:]{1,120}${REFRAME}`,
        String.raw`\bmore than just\b`,
        String.raw`\bless about\b[^.!?]{1,120}?\bmore about\b`,
    ].join("|"),
    "gi",
);

// A trailing clause follows a comma. Some commas end a sentence-opening phrase
// instead, and an -ing word after one is usually the subject of the main
// clause: "However, enabling the cache doubles memory use." The rule skips the
// first comma of a sentence after a phrase of one to three words, a longer
// transition such as "On the other hand", or a clause that opens with OPENER.
// The longer transitions are listed by name, because a general limit of four
// words would also skip a real trailing clause such as "The flag is set,
// enabling retries."
const SENTENCE_OPENING = String.raw`(?:^|[.!?]\s+)${QUOTE}?`;
const OPENING_PHRASE = [
    String.raw`[^\s,]+(?:\s+[^\s,]+){0,2}`,
    "on the other hand|at the same time|in other words|in the meantime",
    String.raw`${LEADING_CONJUNCTION}${OPENER}\b[^.!?,]{0,120}`,
].join("|");
const TRAILING_BENEFIT = new RegExp(
    String.raw`(?<=,\s*)(?<!${SENTENCE_OPENING}(?:${OPENING_PHRASE}),\s*)(?:making it|ensuring|allowing|enabling)\b`,
    "gi",
);

export const DEFAULT_WORDING_RULES = [
    {
        category: "marketing",
        pattern:
            /\b(?:seamless(?:ly)?|robust|powerful|cutting-edge|effortless(?:ly)?|world-class|next-generation|revolutionary|blazing|lightning-fast|elegant|delightful|turnkey|best-in-class|state-of-the-art|game-changing|first-class|battle-tested|enterprise-grade|supercharge|unlock|unleash|empower(?:s)?)\b/gi,
        message: "Check that this claim is specific and supported.",
    },
    {
        category: "inflated-wording",
        pattern: /\butiliz(?:e|es|ed|ing)\b/gi,
        message: 'Prefer a form of "use" when it has the same meaning.',
    },
    {
        category: "inflated-wording",
        pattern: /\bleverag(?:e|es|ed|ing)\b/gi,
        message: 'Prefer "use" or name the concrete action.',
    },
    {
        category: "inflated-wording",
        pattern: /\bfacilitat(?:e|es|ed|ing)\b/gi,
        message: 'Consider "help", "let", or the concrete action.',
    },
    {
        category: "inflated-wording",
        pattern: /\bprior to\b/gi,
        message: 'Prefer "before".',
    },
    {
        category: "inflated-wording",
        pattern: /\bsubsequent to\b/gi,
        message: 'Prefer "after".',
    },
    {
        category: "inflated-wording",
        pattern: /\bin order to\b/gi,
        message: 'Prefer "to".',
    },
    {
        category: "inflated-wording",
        pattern: /\bdue to the fact that\b/gi,
        message: 'Prefer "because".',
    },
    {
        category: "overused-wording",
        pattern:
            /\b(?:delv(?:e|es|ed|ing)|tapestr(?:y|ies)|testaments?|realms?|landscapes?|multifaceted|holistic(?:ally)?|pivotal(?:ly)?|foster(?:s|ed|ing)?)\b/gi,
        message: "Prefer plain, specific wording or remove it.",
    },
    {
        category: "overused-wording",
        pattern:
            /\bunderscor(?:e|es|ed|ing)\s+(?:(?:the\s+)?(?:importance|need|value|role|significance|fact)|that|how|why)\b/gi,
        message: "State the point directly instead of announcing its importance.",
    },
    {
        category: "empty-framing",
        pattern:
            /\b(?:it(?: is|'s|’s) important to (?:note|keep in mind)|it should be noted|it(?: is|'s|’s) worth noting|please note that|as mentioned|as noted above|in today(?:'|’)s fast-paced world)\b/gi,
        message: "State the information directly.",
    },
    {
        category: "empty-framing",
        pattern:
            /\b(?:here is (?:an?|the) (?:case|example|scenario)|here are the (?:cases|examples|scenarios)|the following (?:case|example|scenario)s?)\b/gi,
        message: "State the relevant conditions or result directly.",
    },
    {
        category: "idiom",
        pattern: /\b(?:reach for|dive into|kick off|circle back|drill down|by a beat)\b/gi,
        message: "Consider literal wording for readers who use English as an additional language.",
    },
    {
        category: "rhetorical-structure",
        pattern: /\bnot only\b(?=[^.!?\n]{0,120}\bbut\b)/gi,
        message: "State the relationship without the formulaic contrast.",
    },
    {
        category: "rhetorical-structure",
        pattern: /(?:^|(?<=[.!?]\s))the catch\?(?=\s|$)/gi,
        message: "State the limitation directly.",
    },
    {
        category: "rhetorical-structure",
        pattern: FORMULAIC_CONTRAST,
        message: "State what it is or does, without the contrast.",
    },
    {
        category: "rhetorical-structure",
        pattern: TRAILING_BENEFIT,
        message: "Cut the restated benefit, or state the result in its own sentence.",
    },
];

export const DEFAULT_OPTIONS = {
    hardSentenceWords: 25,
    veryHardSentenceWords: 35,
    gradeTarget: 10,
    longParagraphSentences: 6,
    wordingRules: DEFAULT_WORDING_RULES,
    prohibitDashes: true,
    honorDirectives: true,
};

const ASCII_PUNCTUATION = /[!-/:-@[-`{-~]/;

// Marks a line break that a code span swallowed, so the guarded text still
// splits into one piece per source line.
const SPAN_LINE_BREAK = "\u0002";

// Replaces each code span with a placeholder. Code spans hold out of every
// other inline pass. Their content is literal, so a `<tag>` or a trailing `*`
// inside one must not read as HTML or emphasis. NUL cannot appear in Markdown
// source, so it delimits the placeholders.
//
// The scan follows CommonMark. Outside a span, a backslash escapes the next
// punctuation character, so an escaped backtick opens nothing. A span opens
// with a run of backticks and closes with the next run of the same length,
// which can sit on a later line of the block. A run with no closer stays
// literal text. A line ending inside a span reads as a space.
function guardCodeSpans(text) {
    const source = text.replaceAll("\0", "").replaceAll(SPAN_LINE_BREAK, "");
    const codeSpans = [];
    const specials = /[`\\]/g;
    let guarded = "";
    let index = 0;
    while (index < source.length) {
        specials.lastIndex = index;
        const special = specials.exec(source);
        if (!special) {
            guarded += source.slice(index);
            break;
        }
        guarded += source.slice(index, special.index);
        index = special.index;
        if (source[index] === "\\") {
            // An escape consumes the next character only when it is punctuation.
            const escaped = ASCII_PUNCTUATION.test(source[index + 1] ?? "") ? 2 : 1;
            guarded += source.slice(index, index + escaped);
            index += escaped;
            continue;
        }
        const runEnd = backtickRunEnd(source, index);
        const closer = findCloser(source, runEnd, runEnd - index);
        if (closer === -1) {
            guarded += source.slice(index, runEnd);
            index = runEnd;
            continue;
        }
        const span = source.slice(index, closer + runEnd - index);
        const lineBreaks = span.split("\n").length - 1;
        guarded += `\0${codeSpans.push(span.replace(/\n/g, " ")) - 1}\0${SPAN_LINE_BREAK.repeat(lineBreaks)}`;
        index = closer + runEnd - index;
    }
    return { guarded, codeSpans };
}

function backtickRunEnd(text, start) {
    let end = start;
    while (text[end] === "`") {
        end += 1;
    }
    return end;
}

// Returns the start of the next backtick run of exactly the given length, or
// -1 when there is none.
function findCloser(text, from, length) {
    let start = text.indexOf("`", from);
    while (start !== -1) {
        const end = backtickRunEnd(text, start);
        if (end - start === length) {
            return start;
        }
        start = text.indexOf("`", end);
    }
    return -1;
}

// Returns the analysis text, where each code span reads as the word "code",
// and the display text, where each code span keeps its backticks. Each entry
// in codeSpanEnds records where one span ends in both texts, so an offset in the
// analysis text maps onto the display text.
function normalizeInlineMarkdown(text) {
    const { guarded, codeSpans } = guardCodeSpans(text);
    return { ...normalizeGuarded(guarded.replaceAll(SPAN_LINE_BREAK, ""), codeSpans), guarded, codeSpans };
}

// Runs the inline passes other than code spans over guarded text.
function normalizeGuarded(guarded, codeSpans) {
    const normalized = guarded
        .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
        .replace(/!\[[^\]]*\]\[[^\]]*\]/g, "")
        .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
        .replace(/\[([^\]]+)\]\[[^\]]*\]/g, "$1")
        .replace(/<[^>\n]+>/g, "")
        .replace(/\*{1,2}([^*\n]+)\*{1,2}/g, "$1")
        .replace(/(?<![A-Za-z0-9])_{1,2}([^_\n]+)_{1,2}(?![A-Za-z0-9])/g, "$1")
        .replace(/\s+/g, " ")
        .trim();

    let analysis = "";
    let display = "";
    const codeSpanEnds = [];
    for (const [index, piece] of normalized.split(/\0(\d+)\0/).entries()) {
        // split() puts each captured placeholder index at an odd position.
        if (index % 2) {
            analysis += "code";
            display += codeSpans[piece];
            codeSpanEnds.push({ analysis: analysis.length, display: display.length });
        } else {
            analysis += piece;
            display += piece;
        }
    }
    return { analysis, display, codeSpanEnds };
}

// A sentence starts after whitespace and ends at punctuation or at the end of
// the block. The word "code" holds neither whitespace nor punctuation, so a
// sentence offset falls before a code span, after it, or exactly at its end.
// The last case happens when a block ends on a code span, and the offset must
// take that span's shift, so the loop stops only at a span that ends past the
// offset.
function displayOffset(block, offset) {
    let shift = 0;
    for (const span of block.codeSpanEnds) {
        if (span.analysis > offset) {
            break;
        }
        shift = span.display - span.analysis;
    }
    return offset + shift;
}

// Normalizes the block's guarded text one source line at a time, so a code
// span that crosses lines stays one span and the line pieces still join into
// the block's analysis text.
function buildLineOffsets(parts, { guarded, codeSpans, analysis }) {
    const pieces = guarded.replaceAll(SPAN_LINE_BREAK, "\n").split("\n");
    const offsets = [];
    let joined = "";
    for (const [index, part] of parts.entries()) {
        const normalized = normalizeGuarded(pieces[index] ?? "", codeSpans).analysis;
        if (!normalized) {
            continue;
        }
        if (joined) {
            joined += " ";
        }
        offsets.push({ offset: joined.length, line: part.line });
        joined += normalized;
    }
    // Inline spans that cross source lines normalize differently per line;
    // attribute the whole block to its first contributing line in that case.
    if (joined !== analysis) {
        return [{ offset: 0, line: offsets[0]?.line ?? parts[0].line }];
    }
    return offsets;
}

function lineAt(block, offset) {
    let line = block.line;
    for (const entry of block.lineOffsets) {
        if (entry.offset > offset) {
            break;
        }
        line = entry.line;
    }
    return line;
}

// Blocks carry codeSpanEnds for lintMarkdown. extractProseBlocks leaves the
// field out, so the exported block shape does not include internal offsets.
export function extractProseBlocks(source) {
    return extractBlocks(source).map((block) => {
        const exported = { ...block };
        delete exported.codeSpanEnds;
        return exported;
    });
}

function extractBlocks(source) {
    const lines = source.split(/\r?\n/);
    const blocks = [];
    let block;
    let fence;
    let htmlBlock;
    let inTable = false;
    let previousKind;
    let inFrontmatter = lines[0]?.trim() === "---";

    function flush() {
        if (!block) {
            return;
        }
        previousKind = block.kind;
        const raw = block.parts.map((part) => part.text).join("\n");
        const normalized = normalizeInlineMarkdown(raw);
        const { analysis, display, codeSpanEnds } = normalized;
        if (analysis) {
            const lineOffsets = buildLineOffsets(block.parts, normalized);
            blocks.push({
                kind: block.kind,
                // A block can open with lines that normalize to nothing (an HTML
                // comment, an image); findings belong to the first prose line.
                line: lineOffsets[0].line,
                includeInMetrics: block.includeInMetrics,
                raw,
                analysis,
                display,
                codeSpanEnds,
                lineOffsets,
            });
        }
        block = undefined;
    }

    function start(kind, text, line, includeInMetrics = true) {
        flush();
        block = { kind, line, includeInMetrics, parts: [{ text, line }] };
    }

    for (const [index, originalLine] of lines.entries()) {
        const lineNumber = index + 1;
        const trimmed = originalLine.trim();

        if (inFrontmatter) {
            if (index > 0 && trimmed === "---") {
                inFrontmatter = false;
            }
            continue;
        }

        const fenceMatch = originalLine.match(FENCE_PATTERN);
        if (fence) {
            if (closesFence(fence, fenceMatch)) {
                fence = undefined;
            }
            continue;
        }
        if (fenceMatch) {
            flush();
            fence = fenceMatch[1];
            continue;
        }

        if (htmlBlock) {
            if (htmlBlock.end ? htmlBlock.end.test(originalLine) : !trimmed) {
                htmlBlock = undefined;
            }
            continue;
        }

        if (!trimmed) {
            inTable = false;
            flush();
            continue;
        }
        if (inTable) {
            continue;
        }

        const htmlKind = /^ {0,3}</.test(originalLine) && HTML_BLOCK_KINDS.find((kind) => kind.start.test(trimmed));
        if (htmlKind && !(htmlKind.continuesParagraph && block)) {
            flush();
            if (!htmlKind.end?.test(originalLine)) {
                htmlBlock = htmlKind;
            }
            continue;
        }
        if (/^:{3,}/.test(trimmed)) {
            flush();
            continue;
        }
        if (
            trimmed.startsWith("|") ||
            (trimmed.includes("|") && TABLE_DELIMITER.test((lines[index + 1] ?? "").trim()))
        ) {
            flush();
            inTable = true;
            continue;
        }

        if (/^\s{0,3}(=+|-+)\s*$/.test(originalLine)) {
            if (block?.kind === "paragraph") {
                block.kind = "heading";
                block.includeInMetrics = false;
            }
            flush();
            continue;
        }
        if (/^\s{0,3}([-*_])(\s*\1){2,}\s*$/.test(originalLine)) {
            flush();
            continue;
        }

        const heading = originalLine.match(/^\s*#{1,6}\s+(.*)$/);
        if (heading) {
            start("heading", heading[1], lineNumber, false);
            flush();
            continue;
        }

        const listItem = originalLine.match(/^\s*(?:[-*+]|\d+[.)])\s+(.*)$/);
        if (listItem) {
            start("list-item", listItem[1], lineNumber);
            continue;
        }

        if (!block) {
            // Indented code blocks, except that indentation directly after a list
            // item is a continuation paragraph, not code.
            if (/^(?: {4}|\t)/.test(originalLine) && previousKind !== "list-item") {
                continue;
            }
            if (/^\s{0,3}\[(?!\^)[^\]]+\]:\s*\S/.test(originalLine)) {
                continue;
            }
        }

        const text = originalLine.replace(/^\s*>\s?/, "");
        if (block?.kind === "list-item" && !/^\s+/.test(originalLine)) {
            start("paragraph", text, lineNumber);
        } else if (block) {
            block.parts.push({ text, line: lineNumber });
        } else {
            start("paragraph", text, lineNumber);
        }
    }
    flush();

    return blocks;
}

function splitSentencesWithOffsets(text) {
    const spans = [];
    let start = 0;
    for (const boundary of text.matchAll(SENTENCE_BOUNDARY)) {
        spans.push({ start, end: boundary.index });
        start = boundary.index + boundary[0].length;
    }
    spans.push({ start, end: text.length });

    const sentences = [];
    for (const span of spans) {
        const raw = text.slice(span.start, span.end);
        const sentence = raw.trim();
        if (wordCount(sentence)) {
            sentences.push({
                text: sentence,
                offset: span.start + (raw.length - raw.trimStart().length),
            });
        }
    }
    return sentences;
}

export function splitSentences(text) {
    return splitSentencesWithOffsets(text).map((sentence) => sentence.text);
}

export function wordCount(text) {
    return (text.match(WORD_PATTERN) || []).length;
}

function syllables(word) {
    const normalized = word.toLowerCase().replace(/[^a-z]/g, "");
    if (!normalized) {
        // Tokens without letters (numbers) still read as at least one syllable.
        return 1;
    }
    const groups = normalized.match(/[aeiouy]+/g) || [];
    let count = groups.length;
    if (normalized.endsWith("e") && !normalized.endsWith("le") && count > 1) {
        count -= 1;
    }
    return Math.max(1, count);
}

// The characters that a straight apostrophe in a wording rule also matches:
// the right single quotation mark (U+2019), which editors substitute for an
// apostrophe, and the modifier letter apostrophe (U+02BC).
const APOSTROPHE_VARIANTS = "\u2019\u02BC";

// Widens each straight apostrophe in a wording rule's pattern so it also
// matches APOSTROPHE_VARIANTS. Outside a character class, ' becomes a class of
// all three characters. Inside a class, the variants join it at the start,
// after [ or [^ and any leading -, so [^'] also rejects them and no variant
// becomes a range endpoint, as it would in [\w'-]. Without the v flag, a ]
// right after [ or [^ closes the class, so [] matches nothing and [^]
// matches any character. Other characters keep their meaning, including a
// typographic apostrophe in the pattern and an escape such as ’ or \x27.
// A pattern with the v flag can nest classes, so it stays as written.
function widenApostrophes(pattern) {
    if (pattern.flags.includes("v")) {
        return pattern;
    }
    const source = pattern.source;
    let widened = "";
    // While inside a class, its opener and body wait here until the class
    // closes, because the variants go in at the start of the body.
    let classOpener;
    let classBody = "";
    let classHasApostrophe = false;
    const emit = (text) => {
        if (classOpener === undefined) {
            widened += text;
        } else {
            classBody += text;
        }
    };
    for (let index = 0; index < source.length; index += 1) {
        let character = source[index];
        if (character === "\\") {
            index += 1;
            if (source[index] !== "'") {
                emit(character + (source[index] ?? ""));
                continue;
            }
            character = "'";
        }
        if (classOpener === undefined && character === "[") {
            classOpener = source[index + 1] === "^" ? "[^" : "[";
            classBody = "";
            classHasApostrophe = false;
            index += classOpener.length - 1;
        } else if (classOpener !== undefined && character === "]") {
            const leadingDash = classBody.startsWith("-") ? "-" : "";
            const variants = classHasApostrophe ? APOSTROPHE_VARIANTS : "";
            widened += `${classOpener}${leadingDash}${variants}${classBody.slice(leadingDash.length)}]`;
            classOpener = undefined;
        } else if (character !== "'") {
            emit(character);
        } else if (classOpener === undefined) {
            widened += `['${APOSTROPHE_VARIANTS}]`;
        } else {
            classHasApostrophe = true;
            classBody += "'";
        }
    }
    // An unclosed class is a syntax error, which RegExp reports.
    if (classOpener !== undefined) {
        widened += classOpener + classBody;
    }
    return new RegExp(widened, pattern.flags);
}

function allMatches(text, pattern) {
    const flags = pattern.flags.includes("g") ? pattern.flags : `${pattern.flags}g`;
    return [...text.matchAll(new RegExp(pattern.source, flags))];
}

// Suppression ranges hold one category each; "*" covers every category.
// disable-next-line covers the following line. disable opens a range that a
// matching enable closes; an unmatched disable runs to the end of the file.
function buildSuppressions(source) {
    const lines = source.split(/\r?\n/);
    const ranges = [];
    const open = new Map();
    let fence;
    let inFrontmatter = lines[0]?.trim() === "---";

    for (const [index, line] of lines.entries()) {
        if (inFrontmatter) {
            if (index > 0 && line.trim() === "---") {
                inFrontmatter = false;
            }
            continue;
        }
        const fenceMatch = line.match(FENCE_PATTERN);
        if (fence) {
            if (closesFence(fence, fenceMatch)) {
                fence = undefined;
            }
            continue;
        }
        if (fenceMatch) {
            fence = fenceMatch[1];
            continue;
        }

        const directive = line.match(DIRECTIVE_PATTERN);
        if (!directive) {
            continue;
        }
        const lineNumber = index + 1;
        const categories = directive[2].split(/[\s,]+/).filter(Boolean);
        const keys = categories.length ? categories : ["*"];
        if (directive[1] === "disable-next-line") {
            ranges.push(...keys.map((category) => ({ category, start: lineNumber + 1, end: lineNumber + 1 })));
        } else if (directive[1] === "disable") {
            for (const key of keys) {
                if (!open.has(key)) {
                    open.set(key, lineNumber);
                }
            }
        } else {
            for (const key of categories.length ? categories : [...open.keys()]) {
                if (open.has(key)) {
                    ranges.push({ category: key, start: open.get(key), end: lineNumber });
                    open.delete(key);
                }
            }
        }
    }
    ranges.push(...[...open].map(([category, start]) => ({ category, start, end: Infinity })));
    return ranges;
}

function isSuppressed(ranges, finding) {
    return ranges.some(
        (range) =>
            finding.line >= range.start &&
            finding.line <= range.end &&
            (range.category === "*" || range.category === finding.category),
    );
}

// Returns the display text of the sentences that hold the analysis range from
// start to end. A match can sit outside every sentence, for example in a span
// with no words, so the whole block is the fallback.
function displaySentencesAt(block, sentences, start, end) {
    const first = sentences.find((sentence) => start >= sentence.offset && start < sentenceEnd(sentence));
    const last = sentences.find((sentence) => end > sentence.offset && end <= sentenceEnd(sentence));
    if (!first || !last) {
        return block.display;
    }
    return block.display.slice(displayOffset(block, first.offset), displayOffset(block, sentenceEnd(last)));
}

function sentenceEnd(sentence) {
    return sentence.offset + sentence.text.length;
}

export function lintMarkdown(source, optionOverrides = {}) {
    const options = { ...DEFAULT_OPTIONS, ...optionOverrides };
    const blocks = extractBlocks(source);
    const wordingRules = options.wordingRules.map((rule) => ({ rule, pattern: widenApostrophes(rule.pattern) }));
    const findings = [];
    const sentences = [];

    for (const block of blocks) {
        const blockSentences = splitSentencesWithOffsets(block.analysis);

        if (block.includeInMetrics) {
            for (const sentence of blockSentences) {
                const words = wordCount(sentence.text);
                // The display sentence comes from the analysis split, because
                // punctuation inside a code span could split the display text
                // where the analysis text does not.
                const displaySentence = block.display.slice(
                    displayOffset(block, sentence.offset),
                    displayOffset(block, sentence.offset + sentence.text.length),
                );
                const line = lineAt(block, sentence.offset);
                sentences.push(sentence.text);
                if (words >= options.hardSentenceWords) {
                    findings.push({
                        severity: "warning",
                        category: words >= options.veryHardSentenceWords ? "very-long-sentence" : "long-sentence",
                        line,
                        message: `${words} words. Target fewer than ${options.hardSentenceWords}.`,
                        text: displaySentence,
                    });
                }

                const passiveMatches = allMatches(sentence.text, PASSIVE);
                if (passiveMatches.length) {
                    findings.push({
                        severity: "warning",
                        category: "passive-voice",
                        line,
                        message: `Check passive-voice candidate: ${[
                            ...new Set(passiveMatches.map((match) => `"${match[0]}"`)),
                        ].join(", ")}.`,
                        text: displaySentence,
                    });
                }
            }

            if (block.kind === "paragraph" && blockSentences.length > options.longParagraphSentences) {
                findings.push({
                    severity: "warning",
                    category: "long-paragraph",
                    line: block.line,
                    message: `${blockSentences.length} sentences. Target ${options.longParagraphSentences} or fewer.`,
                    text: block.display,
                });
            }
        }

        if (options.prohibitDashes) {
            const dashes = allMatches(block.analysis, /[—–]/g);
            if (dashes.length) {
                const lastDash = dashes.at(-1);
                findings.push({
                    severity: "error",
                    category: "typography",
                    line: lineAt(block, dashes[0].index),
                    message: "Replace em dashes and en dashes with other punctuation or wording.",
                    // One finding covers every dash in the block, so its text
                    // runs from the first dash's sentence to the last one's.
                    text: displaySentencesAt(block, blockSentences, dashes[0].index, lastDash.index + 1),
                });
            }
        }

        for (const { rule, pattern } of wordingRules) {
            for (const match of allMatches(block.analysis, pattern)) {
                findings.push({
                    severity: rule.severity || "warning",
                    category: rule.category,
                    line: lineAt(block, match.index),
                    message: `"${match[0]}": ${rule.message}`,
                    text: displaySentencesAt(block, blockSentences, match.index, match.index + match[0].length),
                });
            }
        }
    }

    const words = sentences.flatMap((sentence) => sentence.match(WORD_PATTERN) || []);
    const syllableCount = words.reduce((total, word) => total + syllables(word), 0);
    const grade =
        sentences.length && words.length
            ? 0.39 * (words.length / sentences.length) + 11.8 * (syllableCount / words.length) - 15.59
            : 0;

    // Callers that lint text where a directive would be out of place, such as a
    // commit message, turn suppression off so the comment syntax carries no
    // meaning and nobody has a reason to write one.
    const suppressions = options.honorDirectives ? buildSuppressions(source) : [];

    return {
        metrics: {
            sentences: sentences.length,
            words: words.length,
            averageWordsPerSentence: words.length / (sentences.length || 1),
            fleschKincaidGrade: grade,
            gradeTarget: options.gradeTarget,
        },
        findings: findings.filter((finding) => !isSuppressed(suppressions, finding)),
    };
}
