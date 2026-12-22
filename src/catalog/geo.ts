// Delivery time = food preparation + travel. Travel uses straight-line distance at 20 km/h.
export const SPEED_KMPH = 20;

// Used when a profile has no coordinates. These are city-centre estimates, not a real address.
export const CITY_POINTS = {
  Bengaluru: { lat: 12.9716, lng: 77.5946 },
  Mumbai: { lat: 19.076, lng: 72.8777 },
  Delhi: { lat: 28.6139, lng: 77.209 },
  Hyderabad: { lat: 17.385, lng: 78.4867 },
  Chennai: { lat: 13.0827, lng: 80.2707 },
  Pune: { lat: 18.5204, lng: 73.8567 },
} as const;
export type City = keyof typeof CITY_POINTS;
export const CITIES = Object.keys(CITY_POINTS) as [City, ...City[]];

type Point = { lat: number; lng: number };

export function distanceKm(a: Point, b: Point): number {
  const rad = (degrees: number) => (degrees * Math.PI) / 180;
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2
    + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}

export const travelMinutes = (from: Point, to: Point) => Math.ceil((distanceKm(from, to) / SPEED_KMPH) * 60);

// The kitchen cooks lines in parallel, so the slowest dish decides, and we travel once.
export const etaMinutes = (prepMinutes: number[], travel: number) => Math.max(...prepMinutes) + travel;
