export const toErrorMessage = (
  error: unknown,
  fallback = "Something went wrong"
) => (error instanceof Error && error.message ? error.message : fallback);
