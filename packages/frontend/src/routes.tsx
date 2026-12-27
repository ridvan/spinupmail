import { redirect } from "react-router";
import type { RouteObject } from "react-router";
import { Spinner } from "@/components/ui/spinner";
import {
  redirectIfAuthenticatedLoader,
  requireActiveOrganizationLoader,
  requireNoActiveOrganizationLoader,
  requirePlatformAdminLoader,
} from "@/features/auth/hooks/route-loaders";
import { RouteErrorPage } from "@/pages/route-error-page";

const hydrationFallbackElement = (
  <div className="flex min-h-screen items-center justify-center">
    <div className="flex items-center gap-2 rounded-md border border-border/70 bg-card/60 px-3 py-2 text-sm text-muted-foreground">
      <Spinner className="size-4" />
      <span>Loading inbox...</span>
    </div>
  </div>
);

/**
 * Each page is its own chunk, loaded when its route is first visited. The error
 * page is not: it has to show when a chunk fails to load.
 *
 * Do not share a `lazy` object between routes. React Router empties it once
 * loaded, which leaves the other routes without a page.
 */
export const routes: Array<RouteObject> = [
  {
    path: "/sign-in",
    loader: redirectIfAuthenticatedLoader,
    hydrateFallbackElement: hydrationFallbackElement,
    lazy: {
      Component: async () => (await import("@/pages/sign-in-page")).SignInPage,
    },
    errorElement: <RouteErrorPage />,
    handle: { title: "Sign In" },
  },
  {
    path: "/signup",
    loader: redirectIfAuthenticatedLoader,
    hydrateFallbackElement: hydrationFallbackElement,
    lazy: {
      Component: async () => (await import("@/pages/signup-page")).SignupPage,
    },
    errorElement: <RouteErrorPage />,
    handle: { title: "Sign Up" },
  },
  {
    path: "/sign-in/2fa",
    loader: redirectIfAuthenticatedLoader,
    hydrateFallbackElement: hydrationFallbackElement,
    lazy: {
      Component: async () =>
        (await import("@/pages/sign-in-two-factor-page")).SignInTwoFactorPage,
    },
    errorElement: <RouteErrorPage />,
    handle: { title: "Two-factor Verification" },
  },
  {
    path: "/reset-password",
    hydrateFallbackElement: hydrationFallbackElement,
    lazy: {
      Component: async () =>
        (await import("@/pages/reset-password-page")).ResetPasswordPage,
    },
    errorElement: <RouteErrorPage />,
    handle: { title: "Reset Password" },
  },
  {
    path: "/verify-email",
    hydrateFallbackElement: hydrationFallbackElement,
    lazy: {
      Component: async () =>
        (await import("@/pages/verify-email-page")).VerifyEmailPage,
    },
    errorElement: <RouteErrorPage />,
    handle: { title: "Verify Email" },
  },
  {
    path: "/terms",
    hydrateFallbackElement: hydrationFallbackElement,
    lazy: {
      Component: async () =>
        (await import("@/pages/terms-of-service-page")).TermsOfServicePage,
    },
    errorElement: <RouteErrorPage />,
    handle: { title: "Terms of Service" },
  },
  {
    path: "/privacy",
    hydrateFallbackElement: hydrationFallbackElement,
    lazy: {
      Component: async () =>
        (await import("@/pages/privacy-policy-page")).PrivacyPolicyPage,
    },
    errorElement: <RouteErrorPage />,
    handle: { title: "Privacy Policy" },
  },
  {
    path: "/onboarding/organization",
    loader: requireNoActiveOrganizationLoader,
    hydrateFallbackElement: hydrationFallbackElement,
    lazy: {
      Component: async () =>
        (await import("@/pages/organization-onboarding-page"))
          .OrganizationOnboardingPage,
    },
    errorElement: <RouteErrorPage />,
    handle: { title: "Organization Onboarding" },
  },
  {
    path: "/admin",
    loader: requirePlatformAdminLoader,
    hydrateFallbackElement: hydrationFallbackElement,
    lazy: {
      Component: async () =>
        (await import("@/pages/protected-layout-page")).ProtectedLayoutPage,
    },
    errorElement: <RouteErrorPage />,
    children: [
      {
        index: true,
        lazy: {
          Component: async () => (await import("@/pages/admin-page")).AdminPage,
        },
        handle: { title: "Admin" },
      },
    ],
  },
  {
    path: "/",
    loader: requireActiveOrganizationLoader,
    hydrateFallbackElement: hydrationFallbackElement,
    lazy: {
      Component: async () =>
        (await import("@/pages/protected-layout-page")).ProtectedLayoutPage,
    },
    errorElement: <RouteErrorPage />,
    children: [
      {
        index: true,
        lazy: {
          Component: async () => (await import("@/pages/home-page")).HomePage,
        },
        handle: { title: "Overview" },
      },
      {
        path: "inbox",
        lazy: {
          Component: async () => (await import("@/pages/inbox-page")).InboxPage,
        },
        handle: { title: "Inbox", managesDocumentTitle: true },
      },
      {
        path: "inbox/:addressId",
        lazy: {
          Component: async () => (await import("@/pages/inbox-page")).InboxPage,
        },
        handle: { title: "Address List", managesDocumentTitle: true },
      },
      {
        path: "inbox/:addressId/:mailId",
        lazy: {
          Component: async () => (await import("@/pages/inbox-page")).InboxPage,
        },
        handle: { title: "View Email", managesDocumentTitle: true },
      },
      {
        path: "addresses",
        lazy: {
          Component: async () =>
            (await import("@/pages/address-management-page"))
              .AddressManagementPage,
        },
        handle: { title: "Address Management" },
        children: [
          {
            path: "edit/:addressId",
            element: null,
            handle: { title: "Address Management" },
          },
        ],
      },
      {
        path: "settings",
        lazy: {
          Component: async () =>
            (await import("@/pages/settings-page")).SettingsPage,
        },
        handle: { title: "Account Settings" },
      },
      {
        path: "organization/settings",
        lazy: {
          Component: async () =>
            (await import("@/pages/organization-settings-page"))
              .OrganizationSettingsPage,
        },
        handle: { title: "Organization Settings" },
      },
      {
        path: "*",
        lazy: {
          Component: async () =>
            (await import("@/pages/not-found-page")).NotFoundPage,
        },
        handle: { title: "Not Found" },
      },
    ],
  },
  {
    path: "*",
    loader: () => redirect("/"),
  },
];
