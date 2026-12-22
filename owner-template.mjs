export const ownerNetwork = "my_document_copy";

export const ownerManifest = {
  brand: "My document copy",
  networks: [{
    name: ownerNetwork,
    front_man: ownerNetwork,
    hocon: `./${ownerNetwork}.network.json`,
    description: "Read sections from my published document copy.",
  }],
  llm_router: {
    base_url: "https://api.otari.ai/api/v1",
    mock: false,
    byok_router: "https://api.otari.ai/api/v1",
  },
  allowed_peers: [],
  peer_policy: { mode: "closed", deny_origins: [] },
  linking: {
    protocol: "nsdeploy-link/v1",
    exports: [{ network: ownerNetwork, front_man: ownerNetwork, aliases: [ownerNetwork], url: ownerNetwork }],
    imports: [],
  },
  agent_mcp: {
    protocol: "nsdeploy-agent-mcp/v1", network: ownerNetwork, front_man: ownerNetwork, available: false,
    reason: "This is a static excerpt copy.",
  },
  deployment: { mode: "static", self_contained_runtime: true, direct_byok: true },
  actions: {
    version: 1, module: "./site-actions.js", bridge: "./bridge/action-bridge.html",
    agentTools: ["search_sections", "read_section"],
  },
};
