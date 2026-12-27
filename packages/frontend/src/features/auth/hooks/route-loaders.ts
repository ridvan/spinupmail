import { redirect } from "react-router";
import type { LoaderFunctionArgs } from "react-router";
import { isPlatformAdminRole } from "@spinupmail/contracts";
import {
  getLastActiveOrganizationId,
  setLastActiveOrganizationId,
} from "@/features/organization/utils/active-organization-storage";
import { authClient } from "@/lib/auth";
import type { AuthSession } from "@/lib/auth";

const safeNextPath = (value: string | null) => {
  if (!value) {
    return "/";
  }
  if (!value.startsWith("/")) {
    return "/";
  }
  if (value.startsWith("//")) {
    return "/";
  }
  return value;
};

const readRequestPath = (request: Request) => {
  const url = new URL(request.url);
  return `${url.pathname}${url.search}${url.hash}`;
};

const getSignedInSession = async () => {
  const { data, error } = await authClient.getSession();
  return !error && data?.user && data.session ? data : null;
};

const redirectToSignIn = (request: Request) =>
  redirect(`/sign-in?next=${encodeURIComponent(readRequestPath(request))}`);

const getActiveOrganizationId = (data: AuthSession) => {
  return (
    (data.session as { activeOrganizationId?: string | null })
      .activeOrganizationId ?? null
  );
};

const tryRestoreActiveOrganization = async (userId: string) => {
  const organizations = await authClient.organization.list();
  const orgList = organizations.error ? [] : (organizations.data ?? []);
  if (orgList.length === 0) {
    return false;
  }

  const lastActiveOrganizationId = getLastActiveOrganizationId(userId);
  const fallbackOrganizationId =
    (lastActiveOrganizationId &&
    orgList.some(org => org.id === lastActiveOrganizationId)
      ? lastActiveOrganizationId
      : null) ?? orgList[0]?.id;

  if (!fallbackOrganizationId) {
    return false;
  }

  const setActive = await authClient.organization.setActive({
    organizationId: fallbackOrganizationId,
  });
  if (setActive.error) {
    return false;
  }

  setLastActiveOrganizationId(userId, fallbackOrganizationId);
  await authClient.getSession({
    query: {
      disableCookieCache: true,
    },
  });
  return true;
};

export const requireAuthLoader = async ({ request }: LoaderFunctionArgs) =>
  (await getSignedInSession()) ? null : redirectToSignIn(request);

export const requirePlatformAdminLoader = async ({
  request,
}: LoaderFunctionArgs) => {
  const session = await getSignedInSession();
  if (!session) {
    return redirectToSignIn(request);
  }
  const freshSession = await authClient.getSession({
    query: {
      disableCookieCache: true,
    },
  });
  const { role } = freshSession.data?.user ?? session.user;

  return isPlatformAdminRole(role) ? null : redirect("/");
};

export const requireActiveOrganizationLoader = async ({
  request,
}: LoaderFunctionArgs) => {
  const session = await getSignedInSession();
  if (!session) {
    return redirectToSignIn(request);
  }
  if (
    getActiveOrganizationId(session) ||
    (await tryRestoreActiveOrganization(session.user.id))
  ) {
    return null;
  }

  const next = encodeURIComponent(readRequestPath(request));
  return redirect(`/onboarding/organization?next=${next}`);
};

export const requireNoActiveOrganizationLoader = async ({
  request,
}: LoaderFunctionArgs) => {
  const session = await getSignedInSession();
  if (!session) {
    return redirectToSignIn(request);
  }

  const { searchParams } = new URL(request.url);
  if (searchParams.get("invitationId")) {
    return null;
  }

  if (
    !getActiveOrganizationId(session) &&
    !(await tryRestoreActiveOrganization(session.user.id))
  ) {
    return null;
  }

  return searchParams.has("next")
    ? redirect(safeNextPath(searchParams.get("next")))
    : null;
};

export const redirectIfAuthenticatedLoader = async ({
  request,
}: LoaderFunctionArgs) => {
  if (!(await getSignedInSession())) {
    return null;
  }
  const { searchParams } = new URL(request.url);
  return redirect(safeNextPath(searchParams.get("next")));
};
