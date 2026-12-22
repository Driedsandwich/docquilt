export const workerPolicy = "default-src 'none'; script-src blob:; connect-src 'none'; worker-src 'none'";
export const publicHeaders = { "Access-Control-Allow-Origin": "*" };

export function hostingPaths(base, network, copy = false) {
  const publicFiles = [
    "agent-manifest.json", network + ".network.json", "links.json", "agent-mcp.json",
    ".well-known/nsdeploy.json", ".well-known/nsdeploy-agent.json",
    ...(copy ? ["sections.json"] : []),
  ];
  return [
    ...publicFiles.map(file => [base + file, publicHeaders]),
    [base + "runtime/sandbox-worker.js", { "Content-Security-Policy": workerPolicy }],
  ];
}
