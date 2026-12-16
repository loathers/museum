import { ChakraProvider } from "@chakra-ui/react";
import { ThemeProvider } from "next-themes";
import {
  Links,
  Meta,
  Outlet,
  Scripts,
  ScrollRestoration,
  data,
} from "react-router";

import type { Route } from "./+types/root";
import ErrorPage from "./components/ErrorPage";
import { getMaxAge } from "./db.server";
import { loggingMiddleware } from "./middleware/logging";
import { theme } from "./theme";

export const meta: Route.MetaFunction = ({ error }) => [
  { title: error ? "Museum :: Error" : "Museum" },
];

export const links: Route.LinksFunction = () => [
  {
    rel: "stylesheet",
    href: "/style.css",
  },
];

export const loader = async () => {
  return data(
    {},
    {
      headers: {
        "Cache-Control": `public, max-age=${await getMaxAge()}`,
      },
    },
  );
};

export const middleware: Route.MiddlewareFunction[] = [loggingMiddleware];

export const headers: Route.HeadersFunction = ({ loaderHeaders }) => {
  return loaderHeaders;
};

export function Layout({ children }: React.PropsWithChildren) {
  return (
    <html suppressHydrationWarning lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width,initial-scale=1" />
        <Meta />
        <Links />
      </head>
      <body>
        <ChakraProvider value={theme}>
          <ThemeProvider attribute="class" disableTransitionOnChange>
            {children}
          </ThemeProvider>
        </ChakraProvider>
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

export default function App() {
  return <Outlet />;
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  return <ErrorPage error={error} />;
}
