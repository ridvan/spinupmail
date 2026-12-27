import { z } from "zod";

/** Where Cloudflare says a request came from; absent in local development. */
export const requestGeolocationSchema = z.object({
  timezone: z.string().optional(),
  city: z.string().optional(),
  country: z.string().optional(),
  region: z.string().optional(),
  regionCode: z.string().optional(),
  colo: z.string().optional(),
  latitude: z.string().optional(),
  longitude: z.string().optional(),
});

export type RequestGeolocation = z.infer<typeof requestGeolocationSchema>;
