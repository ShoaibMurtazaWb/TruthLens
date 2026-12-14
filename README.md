# TruthLens

TruthLens is a browser extension for verifying user-entered claims and
extracting checkable claims from webpages, linked articles, and images. It
compares claims with public evidence from Wikipedia, Google Fact Check Tools,
and GDELT, with an optional OpenAI-compatible provider for claim extraction
and evidence synthesis.

## Development

Requirements: Node.js and pnpm.

```sh
pnpm install
pnpm dev
pnpm compile
pnpm test
pnpm build
```

For local Chrome testing, open `chrome://extensions`, enable Developer mode,
choose **Load unpacked**, and select `.output/chrome-mv3` after building.
`pnpm dev:firefox` and `pnpm build:firefox` target Firefox.

## Provider setup

Open the extension’s Settings page to configure an OpenAI-compatible provider.
The built-in provider hosts are declared in the extension manifest. A custom
HTTPS host requests access to that specific origin when settings are saved or
the connection is tested. Local HTTP providers are supported only on
`localhost` or `127.0.0.1`.

Google Fact Check Tools requires its own API key. Wikipedia and GDELT do not
require keys.

## Data and privacy

API keys are stored in local extension storage. Claim text is sent as a search
query to the configured evidence sources. When AI verification is enabled, the
claim and retrieved evidence snippets are sent to the configured LLM provider.
Article text is not sent for extraction unless **Use AI to extract claims** is
explicitly selected in the page tab; that request includes at most 9,000
characters of article text. Provider and evidence-source privacy and retention
policies apply to data sent to those services.

Analyzing a pasted article link requests access to that HTTPS site, reads up to
5 MB of HTML, and extracts article text locally. The extracted text is not sent
to an AI provider unless **Use AI to extract claims** is selected. Image
analysis requires an explicit per-image confirmation and sends the selected
PNG, JPEG, or WebP (up to 5 MB) to the configured vision-capable provider for
text recognition and visual analysis. TruthLens does not persist the uploaded
image; extracted claim text and verdicts are saved to local history when
verified. This feature does not determine whether an image is authentic or
manipulated.

Verdicts are evidence assessments, not calibrated probabilities. Without
supporting or refuting source evidence, the result remains unverified; AI
pre-analysis is used only to classify claims and plan searches.

## Project layout

- `entrypoints/` contains the extension background, content script, options,
  and side-panel UI.
- `lib/pipeline/` extracts claims, retrieves evidence, judges sources, and
  aggregates verdicts.
- `lib/sources/` contains external evidence-source clients.
- `lib/providers/` contains the OpenAI-compatible client and host-permission
  handling.
- `lib/storage.ts` and `lib/types.ts` define persisted settings and shared data
  contracts.
