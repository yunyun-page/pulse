import assert from "node:assert/strict";
import { describe, test } from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ExternalSourceLink, OfficialCard, RumorCard } from "./FeedCards";
import { en } from "@/lib/i18n/dictionaries/en";
import { ko } from "@/lib/i18n/dictionaries/ko";
import type { UpdateItem } from "@/lib/types";

Object.assign(globalThis, { React });

function makeOfficialItem(overrides: Partial<UpdateItem> = {}): UpdateItem {
  return {
    id: "official-1",
    domain: "ai",
    track: "official",
    sourceId: "openai-news",
    sourceName: "OpenAI News",
    vendor: "OpenAI",
    title: "Introducing GPT-5",
    headline: "OpenAI releases GPT-5 with reasoning upgrades",
    summary: ["New flagship model available in API and ChatGPT."],
    importance: "major",
    audiences: ["developer", "general"],
    category: "new_model",
    url: "https://openai.com/index/gpt-5",
    publishedAt: "2026-04-01T12:00:00Z",
    collectedAt: "2026-04-01T12:05:00Z",
    evaluatedBy: "rule",
    ...overrides,
  };
}

function makeRumorItem(overrides: Partial<UpdateItem> = {}): UpdateItem {
  return {
    id: "rumor-1",
    domain: "ai",
    track: "rumor",
    sourceId: "the-decoder",
    sourceName: "The Decoder",
    vendor: "Anthropic",
    title: "Claude 4.5 spotted in API telemetry",
    headline: "Anthropic reportedly testing Claude 4.5 checkpoint",
    summary: ["Multiple developers observed a new model identifier."],
    importance: "minor",
    audiences: ["developer"],
    category: "new_model",
    url: "https://the-decoder.com/claude-4-5-rumor",
    publishedAt: "2026-04-02T09:00:00Z",
    collectedAt: "2026-04-02T09:10:00Z",
    evaluatedBy: "gemini",
    rumor: {
      credibility: "medium",
      credibilityScore: 68,
      evidenceBasis: "code_or_ui_artifact",
      rumorType: "unreleased_leak",
      claim: "A new Claude model identifier appeared in SDK logs.",
      impact: "Signals an upcoming model refresh.",
      evidenceSummary: "Screenshots shared across developer forums.",
      caveat: "Anthropic has not announced a release date.",
      evaluatedBy: "gemini",
      model: "gemini-3.8-flash",
    },
    ...overrides,
  };
}

interface ParsedAnchor {
  attrs: string;
  innerHtml: string;
  accessibleName: string;
}

function decodeHtmlEntities(text: string): string {
  return text
    .replaceAll("&amp;", "&")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&#x27;", "'")
    .replaceAll("&#39;", "'");
}

function extractAnchors(html: string): ParsedAnchor[] {
  const anchors: ParsedAnchor[] = [];
  const regex = /<a\b([^>]*)>([\s\S]*?)<\/a>/g;
  for (const match of html.matchAll(regex)) {
    const attrs = match[1] ?? "";
    const innerHtml = match[2] ?? "";
    const visibleAndSrText = decodeHtmlEntities(
      innerHtml
        .replace(/<svg\b[^>]*aria-hidden="true"[^>]*>[\s\S]*?<\/svg>/g, "")
        .replace(/<[^>]+>/g, "")
    );
    anchors.push({ attrs, innerHtml, accessibleName: visibleAndSrText });
  }
  return anchors;
}

describe("ExternalSourceLink", () => {
  test("keeps visible label first, appends sr-only context and new-tab hint, and omits aria-label", () => {
    const html = renderToStaticMarkup(
      createElement(ExternalSourceLink, {
        href: "https://example.com/post",
        label: "Read Source",
        context: "Model launch details",
        opensInNewTab: en.cards.opensInNewTab,
        className: "link-class",
      })
    );
    const [anchor] = extractAnchors(html);
    assert.ok(anchor);
    assert.match(anchor.attrs, /target="_blank"/);
    assert.match(anchor.attrs, /rel="noopener noreferrer"/);
    assert.doesNotMatch(anchor.attrs, /\baria-label=/);
    assert.match(anchor.innerHtml, /<span class="sr-only">: Model launch details \(opens in a new tab\)<\/span>/);
    assert.match(anchor.innerHtml, /<svg[^>]*aria-hidden="true"/);
    assert.equal(
      anchor.accessibleName,
      "Read Source: Model launch details (opens in a new tab)"
    );
    assert.ok(anchor.accessibleName.startsWith("Read Source"));
  });

  test("omits dangling colon when context is empty or matches label", () => {
    const emptyHtml = renderToStaticMarkup(
      createElement(ExternalSourceLink, {
        href: "https://example.com/empty",
        label: "Read Source",
        context: "   ",
        opensInNewTab: en.cards.opensInNewTab,
        className: "link-class",
      })
    );
    const [emptyAnchor] = extractAnchors(emptyHtml);
    assert.equal(emptyAnchor.accessibleName, "Read Source (opens in a new tab)");

    const duplicateHtml = renderToStaticMarkup(
      createElement(ExternalSourceLink, {
        href: "https://example.com/dup",
        label: "TechCrunch",
        context: "TechCrunch",
        opensInNewTab: en.cards.opensInNewTab,
        className: "link-class",
      })
    );
    const [dupAnchor] = extractAnchors(duplicateHtml);
    assert.equal(dupAnchor.accessibleName, "TechCrunch (opens in a new tab)");
  });
});

describe("OfficialCard", () => {
  test("produces unique accessible source link names across distinct items in en and ko", () => {
    const itemA = makeOfficialItem({
      id: "official-a",
      headline: "OpenAI releases GPT-5",
      url: "https://openai.com/gpt-5",
    });
    const itemB = makeOfficialItem({
      id: "official-b",
      headline: "Google ships Gemini 3.8",
      url: "https://blog.google/gemini-3-8",
    });

    const [anchorAEn] = extractAnchors(
      renderToStaticMarkup(createElement(OfficialCard, { item: itemA, dict: en }))
    );
    const [anchorBEn] = extractAnchors(
      renderToStaticMarkup(createElement(OfficialCard, { item: itemB, dict: en }))
    );

    assert.equal(
      anchorAEn.accessibleName,
      "Read Source: OpenAI releases GPT-5 (opens in a new tab)"
    );
    assert.equal(
      anchorBEn.accessibleName,
      "Read Source: Google ships Gemini 3.8 (opens in a new tab)"
    );
    assert.notEqual(anchorAEn.accessibleName, anchorBEn.accessibleName);
    assert.ok(anchorAEn.accessibleName.startsWith(en.cards.readSource));

    const itemAKo = makeOfficialItem({
      id: "official-a-ko",
      headline: "오픈AI, GPT-5 출시",
      url: "https://openai.com/gpt-5",
    });
    const [anchorAKo] = extractAnchors(
      renderToStaticMarkup(createElement(OfficialCard, { item: itemAKo, dict: ko }))
    );
    assert.equal(
      anchorAKo.accessibleName,
      "원문 읽기: 오픈AI, GPT-5 출시 (새 탭에서 열림)"
    );
    assert.ok(anchorAKo.accessibleName.startsWith(ko.cards.readSource));
  });

  test("falls back from headline to title to sourceName without dangling punctuation", () => {
    const fromTitle = makeOfficialItem({
      headline: "   ",
      title: "Fallback Title",
      sourceName: "Fallback Source",
    });
    const [titleAnchor] = extractAnchors(
      renderToStaticMarkup(createElement(OfficialCard, { item: fromTitle, dict: en }))
    );
    assert.equal(
      titleAnchor.accessibleName,
      "Read Source: Fallback Title (opens in a new tab)"
    );

    const fromSource = makeOfficialItem({
      headline: "",
      title: "  ",
      sourceName: "Fallback Source",
    });
    const [sourceAnchor] = extractAnchors(
      renderToStaticMarkup(createElement(OfficialCard, { item: fromSource, dict: en }))
    );
    assert.equal(
      sourceAnchor.accessibleName,
      "Read Source: Fallback Source (opens in a new tab)"
    );

    const allEmpty = makeOfficialItem({
      headline: "",
      title: "",
      sourceName: "   ",
    });
    const [emptyAnchor] = extractAnchors(
      renderToStaticMarkup(createElement(OfficialCard, { item: allEmpty, dict: en }))
    );
    assert.equal(emptyAnchor.accessibleName, "Read Source (opens in a new tab)");
  });
});

describe("RumorCard", () => {
  test("renders descriptive source link with localized new-tab hint for en and ko", () => {
    const item = makeRumorItem();
    const [enAnchor] = extractAnchors(
      renderToStaticMarkup(
        createElement(RumorCard, {
          item,
          evaluatorModel: "gemini-3.8-flash",
          dict: en,
        })
      )
    );
    assert.equal(
      enAnchor.accessibleName,
      "Read Source: Anthropic reportedly testing Claude 4.5 checkpoint (opens in a new tab)"
    );
    assert.ok(enAnchor.accessibleName.startsWith(en.cards.readSource));

    const koItem = makeRumorItem({
      headline: "앤트로픽, Claude 4.5 체크포인트 테스트 정황",
    });
    const [koAnchor] = extractAnchors(
      renderToStaticMarkup(
        createElement(RumorCard, {
          item: koItem,
          evaluatorModel: "gemini-3.8-flash",
          dict: ko,
        })
      )
    );
    assert.equal(
      koAnchor.accessibleName,
      "원문 읽기: 앤트로픽, Claude 4.5 체크포인트 테스트 정황 (새 탭에서 열림)"
    );
    assert.ok(koAnchor.accessibleName.startsWith(ko.cards.readSource));
  });

  test("renders corroboration links with translate='no' on visible source span, fallback context, and new-tab hint", () => {
    const item = makeRumorItem({
      headline: "Next-gen HBM4 tape-out reported",
      corroboratingSources: [
        {
          sourceId: "src-1",
          sourceName: "SemiAnalysis",
          title: "HBM4 supply chain update",
          url: "https://semianalysis.com/hbm4",
          publishedAt: "2026-04-02T08:00:00Z",
        },
        {
          sourceId: "src-2",
          sourceName: "The Verge AI",
          title: "   ",
          url: "https://theverge.com/hbm4",
          publishedAt: "2026-04-02T08:30:00Z",
        },
      ],
    });

    const html = renderToStaticMarkup(
      createElement(RumorCard, {
        item,
        evaluatorModel: "gemini-3.8-flash",
        dict: en,
      })
    );
    const anchors = extractAnchors(html);
    assert.equal(anchors.length, 2);

    assert.equal(
      anchors[0].accessibleName,
      "SemiAnalysis: HBM4 supply chain update (opens in a new tab)"
    );
    assert.doesNotMatch(anchors[0].attrs, /\btranslate="no"/);
    assert.match(anchors[0].innerHtml, /<span translate="no">SemiAnalysis<\/span>/);
    assert.match(anchors[0].attrs, /title="HBM4 supply chain update"/);

    // Falls back from empty src.title to item.headline so duplicate sourceName labels stay distinct.
    assert.equal(
      anchors[1].accessibleName,
      "The Verge AI: Next-gen HBM4 tape-out reported (opens in a new tab)"
    );
    assert.match(anchors[1].innerHtml, /<span translate="no">The Verge AI<\/span>/);
    assert.doesNotMatch(anchors[1].attrs, /\btitle=/);

    const koAnchors = extractAnchors(
      renderToStaticMarkup(
        createElement(RumorCard, {
          item,
          evaluatorModel: "gemini-3.8-flash",
          dict: ko,
        })
      )
    );
    assert.equal(
      koAnchors[0].accessibleName,
      "SemiAnalysis: HBM4 supply chain update (새 탭에서 열림)"
    );
    assert.equal(
      koAnchors[1].accessibleName,
      "The Verge AI: Next-gen HBM4 tape-out reported (새 탭에서 열림)"
    );
  });

  test("sets data-update-id and tabindex=-1 on OfficialCard and RumorCard root articles for focus handoff", () => {
    const officialHtml = renderToStaticMarkup(
      createElement(OfficialCard, {
        item: makeOfficialItem({ id: "official-focus-target" }),
        dict: en,
      })
    );
    assert.match(
      officialHtml,
      /^<article[^>]*data-update-id="official-focus-target"[^>]*tabindex="-1"/
    );

    const rumorHtml = renderToStaticMarkup(
      createElement(RumorCard, {
        item: makeRumorItem({ id: "rumor-focus-target" }),
        evaluatorModel: "gemini-3.8-flash",
        dict: en,
      })
    );
    assert.match(
      rumorHtml,
      /^<article[^>]*data-update-id="rumor-focus-target"[^>]*tabindex="-1"/
    );
  });
});
