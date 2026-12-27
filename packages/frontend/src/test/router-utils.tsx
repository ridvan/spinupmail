import { render } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import type { RouteObject } from "react-router";

export const renderWithRouter = ({
  routes,
  initialEntries = ["/"],
}: {
  routes: Array<RouteObject>;
  initialEntries?: Array<string>;
}) => {
  const router = createMemoryRouter(routes, { initialEntries });

  return {
    router,
    ...render(<RouterProvider router={router} />),
  };
};
