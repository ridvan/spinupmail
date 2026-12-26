/** Asserts a service result's status and narrows its body to match. */
export function expectStatus<
  TResult extends { status: number },
  TStatus extends TResult["status"],
>(
  result: TResult,
  status: TStatus
): asserts result is Extract<TResult, { status: TStatus }> {
  expect(result.status).toBe(status);
}
