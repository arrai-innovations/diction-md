# Changelog

This project adheres to [semantic versioning](https://semver.org).

## Unreleased

## 1.6.0

_2026-12-02_

### Added

- The `rhetorical-structure` rules report these sentence shapes as warnings:
    - `not just X but Y` and `not just X, it's Y`
    - a negation followed by a reframe in the same sentence, as in `it isn't X, it's Y`
    - `more than just`
    - `less about X and more about Y`
    - a trailing clause that starts with `, making it`, `, ensuring`, `, allowing`, or `, enabling`

    A span that fits more than one contrast shape produces one finding. A negation after a conditional or causal opener
    stays unreported, as in `If the value isn't set, it's read from the environment`.

### Changed

- A straight apostrophe (`'`) in a wording rule also matches a typographic apostrophe (`’`, U+2019) and a modifier
  letter apostrophe (`ʼ`, U+02BC). A `--config` rule for `\bit's\b` now reports `It’s`. A `’` written in a pattern
  still matches only itself.

## 1.5.0

_2026-11-10_

### Added

- The text report ends with a note when it contains a warning: warnings are advisory, and a rewrite should not delete
  connecting words to meet a target. JSON output is unchanged.

### Fixed

- A sentence that opens with an issue, pull request, or merge request reference counts as a new sentence. The reference
  can be `#42` or `!42`, alone or after a project or repository path, as in `project!42` or `owner/repo#42`. Before, the
  sentence joined the one before it, so the pair could report a long sentence that neither one is.
- A sentence finding prints only the flagged sentence when an inline code span in the paragraph contains sentence
  punctuation, as in `` `a. B` ``. Before, the finding printed the whole paragraph.
- Typography and wording-rule findings print the sentence that holds the match instead of the whole paragraph. A
  typography finding covers every dash in its paragraph, so it prints the sentences from the first dash to the last.
- Code spans follow CommonMark. A span delimited by two or more backticks, as in ``` ``a ` b`` ```, counts as one span,
  and so does a span that wraps onto the next line. An escaped backtick does not open a span. Before, these cases read
  prose as code or code as prose, which miscounted words and could join a sentence to the one before it.

## 1.4.0

_2026-09-24_

### Fixed

- The parser skips HTML blocks as CommonMark defines them. A `<script>` element or a Vue component in a VitePress page no
  longer counts as prose in the readability metrics or the checks.

## 1.3.0

_2026-09-08_

### Added

- The empty-framing check reports introductions such as "Here is the case" and "The following example" so writers can
  state the relevant conditions or result directly.
- The default wording rules report more overused vocabulary, empty preambles, formulaic `not only` contrasts, and
  standalone "The catch?" questions.

## 1.2.0

_2026-08-11_

### Added

- The CLI reads standard input when given no file arguments, and reports findings against `<stdin>`. This checks text
  that is not a file yet, such as a commit message or a pull request body. File arguments take precedence, and running
  the command with neither prints the usage message.

- The `@arrai-innovations/diction-md/commitlint` entry point exports commitlint rules that check a commit subject and
  body. Four rules report separately so severity matches intent. `diction-subject-error` and `diction-body-error`
  default to level 2 and fail the commit. `diction-subject-warning` and `diction-body-warning` default to level 1 and
  print without blocking. A project opts in through its own commitlint config.
- The `honorDirectives` option, and the matching `--no-directives` flag, ignore inline suppression comments and report
  every finding. The commitlint rules set it, so the directive syntax carries no meaning in a commit message.

## 1.1.0

_2026-08-06_

### Added

- Directive comments suppress findings for prose a reviewer has decided to keep. `<!-- diction-md-disable-next-line -->`
  covers the findings reported on the following source line, and `<!-- diction-md-disable -->` opens a range that
  `<!-- diction-md-enable -->` closes, running to the end of the file when unmatched. A directive optionally names the
  finding categories it covers, and covers every category when it names none.
- Suppressed prose still counts toward the readability metrics, so silencing a finding does not change the document's
  score. Directives inside frontmatter and code fences have no effect.

### Fixed

- Findings that attach to a block, such as `long-paragraph`, now report the first line that contributes prose. A block
  opening with a line that normalizes to nothing, such as an HTML comment or an image-only line, previously reported
  that stripped line.

## 1.0.0

_2026-07-31_

Initial release.
