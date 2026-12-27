import { fromAny } from "@total-typescript/shoehorn";
import type { AuthInstance } from "@/app/types";

/** Better Auth endpoints are functions with extra fields; tests need neither. */
type EndpointStub = (...args: Array<never>) => Promise<object | null | void>;

export type AuthApiStub = Partial<
  Record<keyof AuthInstance["api"], EndpointStub>
>;

type AuthStub = {
  api?: AuthApiStub;
  handler?: AuthInstance["handler"];
};

/** An auth instance that offers only the given endpoints. */
export const stubAuth = ({ api = {}, handler }: AuthStub) =>
  fromAny<AuthInstance, AuthStub>({ api, handler });
