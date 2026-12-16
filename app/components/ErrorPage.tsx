import { Button, Heading, Stack, Text } from "@chakra-ui/react";
import { LuHouse } from "react-icons/lu";
import { isRouteErrorResponse, Link as RRLink } from "react-router";

import Layout from "~/components/Layout";

type Props = { error: unknown };

function getMessage(error: unknown) {
  if (!isRouteErrorResponse(error)) return "Something went wrong";
  return error.data?.message;
}

export default function ErrorPage({ error }: Props) {
  const message = getMessage(error);
  const notFound = isRouteErrorResponse(error) && error.status === 404;

  return (
    <Layout>
      <Stack alignItems="center" gap={6}>
        <Heading as="h2" size="4xl">
          {notFound ? "Not found" : "Error"}
        </Heading>
        {message && <Text>{message}</Text>}
        <Button asChild>
          <RRLink to="/">
            <LuHouse />
            home
          </RRLink>
        </Button>
      </Stack>
    </Layout>
  );
}
