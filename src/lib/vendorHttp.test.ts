import assert from "node:assert/strict";
import test from "node:test";
import { getUnknownVendorResponse } from "./vendorHttp";

test("unknown AI vendor paths return an actual 404, including Korean routes", () => {
  assert.equal(getUnknownVendorResponse("/ai/vendor-does-not-exist")?.status, 404);
  assert.equal(getUnknownVendorResponse("/ko/ai/vendor-does-not-exist")?.status, 404);
});

test("known vendor paths, reserved subpaths, and non-vendor routes pass through", () => {
  assert.equal(getUnknownVendorResponse("/ai/google"), null);
  assert.equal(getUnknownVendorResponse("/ko/ai/google"), null);
  assert.equal(getUnknownVendorResponse("/ai"), null);
  assert.equal(getUnknownVendorResponse("/ai/digest"), null);
  assert.equal(getUnknownVendorResponse("/ko/ai/digest"), null);
  assert.equal(getUnknownVendorResponse("/compute/digest"), null);
  assert.equal(getUnknownVendorResponse("/ai/rss.xml"), null);
  assert.equal(getUnknownVendorResponse("/compute/rss.xml"), null);
});
