export function isVercelDeployment() {
  return process.env.VERCEL === "1" || Boolean(process.env.VERCEL_ENV);
}

export function neonConnection(raw: string, pooled: boolean) {
  const url = URL.parse(raw);
  if (!url || url.protocol !== "postgresql:" || !url.username || !url.password || url.hash ||
    url.pathname !== "/neondb" || (url.port && url.port !== "5432")) return null;

  const [endpoint] = url.hostname.split(".");
  if (!/^ep-[a-z0-9-]+\.(?:c-[1-9][0-9]*\.)?us-east-1\.aws\.neon\.tech$/.test(url.hostname) ||
    endpoint.endsWith("-pooler") !== pooled) return null;

  const options = [...url.searchParams.keys()];
  if (new Set(options).size !== options.length || options.some(key => !["sslmode", "channel_binding"].includes(key)) ||
    !["require", "verify-full"].includes(url.searchParams.get("sslmode") ?? "") ||
    (url.searchParams.has("channel_binding") && url.searchParams.get("channel_binding") !== "require")) return null;
  return url;
}
