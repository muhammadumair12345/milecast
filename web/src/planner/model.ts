import { DateTime } from "luxon";
import { z } from "zod";

const point = z.tuple([z.number(), z.number()]);
const band = z.int().min(0).max(4);
export const city = z.object({ label: z.string(), zone: z.string(), point });
const stop = z.object({
  position: point,
  index: z.int().nonnegative(),
  mile: z.number(),
  eta: z.iso.datetime({ offset: true }),
  level: band,
  temperature: z.number().nullable(),
  wind: z.number(),
  rain: z.number(),
  snow: z.number(),
  causes: z.array(z.string()),
});
const road = z.object({
  path: z.array(point).min(2),
  marks: z.array(stop).min(2),
  minutes: z.number(),
  miles: z.number(),
  average: z.number(),
  exposure: z.array(z.number()).length(5),
  blocked: z.boolean(),
});
export const comparison = z.object({
  reason: z.string(),
  routes: z.array(road).min(1).max(3),
});
export const forecast = z.object({
  size: z.number(),
  cells: z
    .array(
      z.object({
        center: point,
        temperatures: z.array(z.number().nullable()).length(49),
        bands: z.array(band).length(49),
      }),
    )
    .min(1),
});
export const matches = z.object({ cities: z.array(city) });
export type City = z.infer<typeof city>;
export type Road = z.infer<typeof road>;
export type Stop = z.infer<typeof stop>;
export type Trip = {
  from: City;
  to: City;
  leave: string;
  pounds: number;
  spacing: number;
};
export type Result = { trip: Trip; report: z.infer<typeof comparison> };
export type Grid = z.infer<typeof forecast>;
export const levels = ["Low", "Moderate", "High", "Severe", "No Travel"];
export const colors = ["#138665", "#dda000", "#ed7019", "#d62940", "#70218c"];
export const fahrenheit = (v: number | null) =>
  v === null ? "Unavailable" : v + "°F";
export function corridorTemperature(grid: Grid | null, frame: number) {
  const values =
    grid?.cells.map((c) => c.temperatures[frame]).filter((v) => v != null) ??
    [];
  if (!values.length) return "";
  const min = Math.min(...values),
    max = Math.max(...values);
  return min === max
    ? fahrenheit(min)
    : fahrenheit(min) + " to " + fahrenheit(max);
}
export const time = (iso: string, zone: string) =>
  DateTime.fromMillis(Math.round(Date.parse(iso) / 60000) * 60000)
    .setZone(zone)
    .toFormat("ccc h:mm a ZZZZ");
export const duration = (mins: number) =>
  mins < 60 ? mins + " min" : Math.floor(mins / 60) + "h " + (mins % 60) + "m";
export const localTimes = (stamp: string, zone: string) => {
  const date = DateTime.fromISO(stamp, { zone });
  if (!date.isValid || date.toFormat("yyyy-MM-dd'T'HH:mm") !== stamp) return [];
  return date
    .getPossibleOffsets()
    .map((t) => ({ iso: t.toUTC().toISO()!, label: t.toFormat("ZZZZ") }));
};
const recent = new Map<string, { until: number; data: unknown }>();
export async function request<T>(
  url: string,
  schema: z.ZodType<T>,
  signal: AbortSignal,
  trip?: Trip,
) {
  const body = trip
    ? JSON.stringify({
        origin: trip.from.point,
        destination: trip.to.point,
        leave: trip.leave,
        pounds: trip.pounds,
        spacing: trip.spacing,
      })
    : undefined;
  const key = url + "|" + (body ?? "");
  const prior = recent.get(key);
  if (prior && prior.until > Date.now()) return schema.parse(prior.data);
  const r = await fetch("/api/" + url, {
    signal,
    ...(body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body,
        }
      : {}),
  }).catch((err: unknown) => {
    if (signal.aborted) throw err;
    throw new Error(
      "Couldn’t connect to the trip service. Check your connection and try again.",
    );
  });
  const data: unknown = await r.json().catch(() => {
    throw new Error(
      "The trip service returned an unreadable response. Please try again.",
    );
  });
  if (!r.ok) {
    const failure = z.object({ message: z.string() }).safeParse(data);
    throw new Error(
      failure.success
        ? failure.data.message
        : "Could not load data. Try again.",
    );
  }
  const parsed = schema.safeParse(data);
  if (!parsed.success)
    throw new Error("The response was incomplete. Please retry.");
  if (!signal.aborted && trip) {
    if (recent.size >= 6) recent.delete(recent.keys().next().value!);
    recent.set(key, { data: parsed.data, until: Date.now() + 60000 });
  }
  return parsed.data;
}
