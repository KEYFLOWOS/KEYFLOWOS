export interface TodaySeedFixtures {
  timeZone: string;
  bookingStart: Date;
  bookingEnd: Date;
  privateBookingStart: Date;
  privateBookingEnd: Date;
  dueToday: Date;
  yesterday: Date;
}

export declare function resolveSeedTimeZone(raw: string | null | undefined): string;
export declare function localTimeTodayUtc(
  timeZone: string | null | undefined,
  hour: number,
  minute?: number,
  now?: Date,
): Date;
export declare function todaySeedFixtures(
  now?: Date,
  timeZone?: string | null | undefined,
): TodaySeedFixtures;
