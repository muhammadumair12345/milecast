import { DateTime } from "luxon";
import { z } from "zod";
import { city, localTimes, type Trip } from "./model";

export const tripForm = z
  .object({
    from: city.nullable(),
    to: city.nullable(),
    departure: z.string(),
    offset: z.number().int().min(0).max(1),
    pounds: z
      .string()
      .trim()
      .min(1, "Enter the cargo weight.")
      .regex(/^\d*$/, "Enter a whole number of pounds.")
      .transform(Number)
      .pipe(
        z
          .number()
          .int("Enter a whole number of pounds.")
          .min(1, "Cargo must weigh at least 1 lb.")
          .max(45000, "Cargo cannot exceed 45,000 lb."),
      ),
    spacing: z.union([z.literal(10), z.literal(25), z.literal(50)], {
      error: "Choose 10, 25 or 50 miles.",
    }),
  })
  .superRefine(({ from, to, departure, offset }, ctx) => {
    const issue = (field: string, message: string) =>
      ctx.addIssue({ code: "custom", path: [field], message });
    if (!from) issue("from", "Select a starting city from the list.");
    if (!to) issue("to", "Select a destination from the list.");
    if (from && to && from.point.every((v, i) => v === to.point[i]))
      issue("to", "Choose a destination different from the starting city.");
    if (!departure) issue("departure", "Choose a departure date and time.");
    else if (from) {
      const instant = localTimes(departure, from.zone)[offset];
      if (!instant) issue("departure", "Enter a valid local date and time.");
      else {
        const now = DateTime.utc();
        const when = DateTime.fromISO(instant.iso);
        if (when < now.startOf("minute"))
          issue(
            "departure",
            "Choose a departure that hasn’t passed in the starting city.",
          );
        if (when > now.plus({ hours: 168 }))
          issue("departure", "Choose a departure within the next seven days.");
      }
    }
  })
  .transform(({ from, to, departure, offset, pounds, spacing }): Trip => ({
    from: from!,
    to: to!,
    leave: localTimes(departure, from!.zone)[offset].iso,
    pounds,
    spacing,
  }));
export type TripFields = z.input<typeof tripForm>;
