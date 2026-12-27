import { act, render } from "@testing-library/react";
import type { RenderOptions, RenderResult } from "@testing-library/react";
import type { ReactElement } from "react";

export const renderWithAct = (ui: ReactElement, options?: RenderOptions) =>
  act(async () => render(ui, options));

export async function rerenderWithAct(
  view: Pick<RenderResult, "rerender">,
  ui: ReactElement
) {
  await act(async () => {
    view.rerender(ui);
  });
}
