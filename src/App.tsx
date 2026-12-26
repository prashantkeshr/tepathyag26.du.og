import { RouterProvider } from "react-router-dom";
import { ThemeProvider } from "@/services/theme/ThemeProvider";
import { ToastProvider } from "@/components/ui/Toast";
import { ErrorBoundary, UpdateNotice } from "@/components/AppHealth";
import { router } from "@/app/router";

export function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <ToastProvider>
          <RouterProvider router={router} />
        </ToastProvider>
        <UpdateNotice />
      </ThemeProvider>
    </ErrorBoundary>
  );
}
