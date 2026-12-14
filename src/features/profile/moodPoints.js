import { lastDays, lastMonths } from "../../lib/time.js";

/**
 * Llogaritja e pikave të grafikut të gjendjes.
 *
 * E përdor `MoodFaces`. Rri jashtë komponentës me qëllim: deri më 14 dhjetor
 * 2026 te profili kishte dy kartela me të njëjtin grafik, dhe secila e mbante
 * kodin e vet — pra një ndryshim në njërën i ndante në heshtje.
 */

/** Ngjyra e pikës — tingulli më i afërt i shkallës (mesataret janë dhjetore). */
export const ngjyraSipas = (scale) => (value) =>
  scale.reduce(
    (closest, mood) => (Math.abs(mood.v - value) < Math.abs(closest.v - value) ? mood : closest),
    scale[0]
  ).c;

export function buildPoints(period, moods) {
  if (period === "year") {
    return lastMonths(12).map((month) => {
      const values = Object.entries(moods)
        .filter(([key]) => key.startsWith(month.key))
        .map(([, value]) => value);
      return {
        label: month.initial,
        value: values.length ? values.reduce((a, b) => a + b, 0) / values.length : null,
      };
    });
  }

  const days = period === "week" ? 7 : 30;
  return lastDays(days).map((day) => ({
    label: period === "week" ? day.weekday : day.dayOfMonth,
    value: moods[day.key] ?? null,
  }));
}
