type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

/**
 * Whether the studio's token can read the content repository at all. A wrong repository in a
 * fine-grained token's selection, or an expired token, shows up here instead of as a failed
 * publish later. (Write access cannot be read off a fine-grained token without writing.)
 */
export async function tokenReaches(
  token: string,
  repository: string,
  fetcher: Fetch = (input, init) => fetch(input, init),
): Promise<boolean> {
  const response = await fetcher(`https://api.github.com/repos/${repository}`, {
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      "User-Agent": "blog-deploy",
      "X-GitHub-Api-Version": "2022-11-28",
    },
  });
  return response.ok;
}
