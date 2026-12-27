export const toFieldErrors = (errors: Array<unknown> | undefined) => {
  if (!errors) {
    return [];
  }

  return errors
    .map(error => {
      if (typeof error === "string") {
        return { message: error };
      }

      if (error instanceof Error) {
        return { message: error.message };
      }

      if (
        typeof error === "object" &&
        error !== null &&
        "message" in error &&
        typeof error.message === "string"
      ) {
        return { message: error.message };
      }

      return undefined;
    })
    .filter((item): item is { message: string } => Boolean(item?.message));
};
