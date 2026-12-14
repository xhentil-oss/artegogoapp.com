import { lastDays, lastMonths } from "../../lib/time.js";

/**
 * Ndihmësit e përbashkët të dy kartelave të gjendjes.
 *
 * ⚠️  NJË LLOGARITJE, JO DY.
 *
 *     Te profili rrinë dy kartela: ajo me fytyra (`MoodFaces`) dhe ajo me
 *     emra (`MoodTracker`). Të dyja lexojnë të njëjtën hartë ditësh, ndaj
 *     grafikët e tyre duhet të dalin njësoj. Po t'i mbante secila kodin e
 *     vet, do të mjaftonte një ndryshim i vogël në njërën që ato të mos
 *     tregonin më të njëjtën gjë për të njëjtën ditë.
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
