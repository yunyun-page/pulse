import test from "node:test";
import assert from "node:assert/strict";
import { SOURCES } from "./sources";
import {
  buildVendorHubs,
  findVendorHub,
  getVendorHomepage,
  slugifyVendor,
} from "./vendors";
import type { SourceConfig } from "./types";

function source(overrides: Partial<SourceConfig>): SourceConfig {
  return {
    id: "s1",
    name: "Source",
    vendor: "OpenAI",
    url: "https://example.com/feed.xml",
    type: "rss",
    track: "official",
    defaultAudiences: ["developer"],
    defaultCategory: "new_feature",
    enabled: true,
    ...overrides,
  };
}

test("buildVendorHubs groups official sources by vendor and slugs the route", () => {
  const hubs = buildVendorHubs(
    [
      source({ id: "a", vendor: "OpenAI", name: "OpenAI News" }),
      source({ id: "b", vendor: "OpenAI", name: "OpenAI Research" }),
      source({ id: "c", vendor: "Google", name: "Google AI Blog" }),
      source({ id: "d", vendor: "Meta", name: "Meta AI", track: "rumor" }),
      source({ id: "e", vendor: "AMD", name: "AMD", enabled: false }),
    ],
    "ai"
  );

  assert.deepEqual(
    hubs.map((h) => h.vendor),
    ["OpenAI", "Google"]
  );
  assert.deepEqual(hubs[0].sourceNames, ["OpenAI News", "OpenAI Research"]);
  assert.equal(hubs[0].path, "/ai/openai");
  assert.match(hubs[0].description, /OpenAI/);
});

test("buildVendorHubs uses the compute route prefix for hardware", () => {
  const hubs = buildVendorHubs([source({ vendor: "NVIDIA", name: "NVIDIA Blog" })], "hardware");
  assert.equal(hubs[0].routePrefix, "/compute");
  assert.equal(hubs[0].path, "/compute/nvidia");
});

test("findVendorHub resolves a slug case-insensitively", () => {
  const sources = [source({ vendor: "Hugging Face", name: "HF Blog" })];
  assert.equal(findVendorHub(sources, "ai", "hugging-face")?.vendor, "Hugging Face");
  assert.equal(findVendorHub(sources, "ai", "HUGGING-FACE")?.vendor, "Hugging Face");
  assert.equal(findVendorHub(sources, "ai", "missing"), null);
});

test("slugifyVendor strips punctuation", () => {
  assert.equal(slugifyVendor("Hewlett Packard Enterprise"), "hewlett-packard-enterprise");
});

test("getVendorHomepage resolves official vendor sites and ignores unknown vendors", () => {
  assert.equal(getVendorHomepage("OpenAI"), "https://openai.com");
  assert.equal(getVendorHomepage(" hugging face "), "https://huggingface.co");
  assert.equal(getVendorHomepage("llama.cpp"), "https://github.com/ggml-org/llama.cpp");
  assert.equal(getVendorHomepage("Unknown Vendor"), null);
});

test("every enabled official vendor in SOURCES has a mapped homepage", () => {
  const officialVendors = new Set(
    SOURCES.filter((s) => s.enabled && s.track === "official").map((s) => s.vendor)
  );
  for (const vendor of officialVendors) {
    const homepage = getVendorHomepage(vendor);
    assert.ok(homepage, `Missing VENDOR_HOMEPAGES entry for official vendor: ${vendor}`);
    assert.match(homepage, /^https:\/\//);
  }
});