import { expect, it } from "vitest";
import { callerAddress } from "../../src/backend/rateLimit.ts";

it.each([
  ["203.0.113.7:46532", "203.0.113.7"],
  ["2001:db8:1:2:3:4:5:6:46532", "2001:db8:1:2:3:4:5:6"],
])("reads the visitor from %s", (header, expected) => {
  expect(callerAddress(new Headers({ "CloudFront-Viewer-Address": header, "X-Forwarded-For": "1.2.3.4" }))).toBe(expected);
});
