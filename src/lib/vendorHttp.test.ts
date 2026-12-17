import assert from "node:assert/strict";
import test from "node:test";
import { getUnknownVendorResponse } from "./vendorHttp";

test("unknown AI vendor paths return an actual 404, including Korean routes", () => {
  assert.equal(getUnknownVendorResponse("/ai/vendor-does-not-exist")?.status, 404);
  assert.equal(getUnknownVendorResponse("/ko/ai/vendor-does-not-exist")?.status, 404);
});

test("known vendor paths and non-vendor routes pass through", () => {
  assert.equal(getUnknownVendorResponse("/ai/google"), null);
  assert.equal(getUnknownVendorResponse("/ko/ai/google"), null);
  assert.equal(getUnknownVendorResponse("/ai"), null);
});
