import type { RouteObject } from "react-router";
import { describe, expect, it } from "vitest";
import { routes } from "@/routes";

const flatten = (items: RouteObject[]): RouteObject[] =>
  items.flatMap(route => [route, ...flatten(route.children ?? [])]);

describe("routes", () => {
  it("gives every route its own lazy object, which React Router empties", () => {
    const lazy = flatten(routes).flatMap(route => route.lazy ?? []);

    expect(lazy.length).toBeGreaterThan(0);
    expect(new Set(lazy).size).toBe(lazy.length);
  });
});
