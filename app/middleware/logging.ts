import type { Route } from "../+types/root";

export const loggingMiddleware: Route.MiddlewareFunction = async (
  { request },
  next,
) => {
  const requestId = crypto.randomUUID();

  console.log(
    `[${requestId}] ${request.method} ${request.url} (${request.headers.get("User-Agent")})`,
  );

  const start = performance.now();
  const response = await next();
  const duration = performance.now() - start;

  console.log(`[${requestId}] Response ${response.status} (${duration}ms)`);

  return response;
};
