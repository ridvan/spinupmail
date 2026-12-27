import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter } from "react-router";
import type { DataRouteMatch } from "react-router";
import { RouterProvider } from "react-router/dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ReactQueryDevtools } from "@tanstack/react-query-devtools";
import { ThemeProvider } from "@/components/theme-provider";
import { Toaster } from "@/components/ui/sonner";
import { AuthProvider } from "@/features/auth/hooks/use-auth";
import { TimezoneProvider } from "@/features/timezone/hooks/use-timezone";
import { APP_NAME } from "@/lib/app";
import {
  matchesManageDocumentTitle,
  resolveDocumentTitle,
} from "@/lib/route-title";
import { reloadOnStaleChunk } from "@/lib/stale-chunk";
import { routes } from "@/routes";
import "./index.css";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

const syncDocumentTitle = (matches: Array<DataRouteMatch>) => {
  if (matchesManageDocumentTitle(matches)) {
    return;
  }

  document.title = resolveDocumentTitle(matches, APP_NAME);
};

reloadOnStaleChunk();

const router = createBrowserRouter(routes);
syncDocumentTitle(router.state.matches);
const unsubscribeRouter = router.subscribe(state => {
  syncDocumentTitle(state.matches);
});

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    unsubscribeRouter();
  });
}

const rootElement = document.getElementById("root");
if (!rootElement) {
  throw new Error("The page has no #root element.");
}

createRoot(rootElement).render(
  <StrictMode>
    <ThemeProvider defaultTheme="dark" storageKey="ui-theme">
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <TimezoneProvider>
            <RouterProvider router={router} />
          </TimezoneProvider>
        </AuthProvider>
        <Toaster position="top-center" />
        <ReactQueryDevtools initialIsOpen={false} />
      </QueryClientProvider>
    </ThemeProvider>
  </StrictMode>
);
