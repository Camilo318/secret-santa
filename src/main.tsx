import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { createBrowserRouter, RouterProvider } from "react-router"

import "./index.css"
import { ThemeProvider } from "@/components/theme-provider.tsx"
import { Toaster } from "@/components/ui/sonner"
import { AdminEventPage } from "@/pages/admin-event"
import { HomePage } from "@/pages/home"
import { JoinPage } from "@/pages/join"
import { NewEventPage } from "@/pages/new-event"
import { ParticipantPage } from "@/pages/participant"

const router = createBrowserRouter([
  { path: "/", element: <HomePage /> },
  { path: "/nuevo", element: <NewEventPage /> },
  { path: "/admin/:eventId", element: <AdminEventPage /> },
  { path: "/p/:eventId?", element: <ParticipantPage /> },
  { path: "/e/:eventId/unirse", element: <JoinPage /> },
])

const queryClient = new QueryClient()

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
        <Toaster />
      </QueryClientProvider>
    </ThemeProvider>
  </StrictMode>
)
