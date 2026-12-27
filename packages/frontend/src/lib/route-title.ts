import type { DataRouteMatch, UIMatch } from "react-router";
import { z } from "zod";

const routeHandleSchema = z.object({
  title: z.string().optional(),
  managesDocumentTitle: z.boolean().optional(),
});

export type RouteHandle = z.infer<typeof routeHandleSchema>;

type MatchWithHandle = Pick<UIMatch, "handle"> | Pick<DataRouteMatch, "route">;

const getHandle = (match: MatchWithHandle) =>
  routeHandleSchema.safeParse(
    "route" in match ? match.route.handle : match.handle
  ).data;

export const resolveRouteTitle = (matches: Array<MatchWithHandle>) => {
  for (const match of [...matches].reverse()) {
    const handle = getHandle(match);
    if (handle?.title) {
      return handle.title;
    }
  }

  return "Workspace";
};

export const matchesManageDocumentTitle = (matches: Array<MatchWithHandle>) =>
  matches.some(match => getHandle(match)?.managesDocumentTitle);

export const resolveDocumentTitle = (
  matches: Array<MatchWithHandle>,
  appName: string
) => {
  for (const match of [...matches].reverse()) {
    const handle = getHandle(match);
    if (handle?.title) {
      return `${handle.title} | ${appName}`;
    }
  }

  return appName;
};
