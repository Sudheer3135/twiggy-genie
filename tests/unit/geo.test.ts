import { expect, it } from "vitest";
import { distanceKm, etaMinutes, travelMinutes } from "../../src/backend/catalog/geo.ts";

const origin = { lat: 0, lng: 0 };
const kmEast = (km: number) => ({ lat: 0, lng: (km / 6371) * (180 / Math.PI) });

it("measures one degree at the equator as about 111.19 km", () => {
  expect(distanceKm(origin, { lat: 0, lng: 1 })).toBeCloseTo(111.19, 1);
});
it("rounds travel up at 20 km/h", () => {
  expect(travelMinutes(origin, origin)).toBe(0);
  expect(travelMinutes(origin, kmEast(4.99))).toBe(15);
  expect(travelMinutes(origin, kmEast(5.01))).toBe(16);
});
it("uses the slowest dish and travels once", () => {
  expect(etaMinutes([10, 30, 20], 12)).toBe(42);
});
