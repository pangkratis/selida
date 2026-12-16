# Third-party skills (vendored, reviewed 2026-12-11)

Copied, not linked, so the content stays the reviewed version. Re-review before updating.

| Skills | Source | Commit | License |
| --- | --- | --- | --- |
| mobile-taste, mobile-design-system, mobile-design-review, mobile-nav-plan, mobile-redesign-screen, mobile-redesign-app, _shared | github.com/draftbit/mobile-taste-skill | eb58d98 | MIT |
| expo-design-system, expo-native-ui, expo-animation, expo-router | github.com/expo/skills (plugins/expo/skills) | 6ec5639 | MIT |
| hig-foundations, hig-patterns, hig-inputs, hig-project-context, hig-components-* (8) | github.com/raintree-technology/hig-doctor | 59cfd01 | MIT (HIG text (c) Apple) |
| mobbin-redesign-screen, mobbin-search, mobbin-best-practices, mobbin-plain-writing (renamed with a `mobbin-` prefix) | github.com/mobbin/skills | 29833bd | MIT |

Left out on purpose: the other Expo skills (EAS, modules, brownfield, upgrades; not UI work), expo-ui (pushes @expo/ui, which
Selida does not use), hig-technologies and hig-platforms (Siri, ARKit, watchOS, visionOS).

Notes from review:
- No hooks, MCP servers or install scripts are included. The copied skills are markdown only.
- The HIG skills suggest running `npx hig-doctor .`, which downloads and runs an unpinned npm package. Don't run it without the owner's OK.
- Expo skills mention an optional "feedback" report to Expo; they say to ask the user first. Keep it that way.
- Mobbin skills (added 2026-12-11) do nothing without the **Mobbin MCP server** (`https://api.mobbin.com/mcp`,
  OAuth sign-in, needs a paid Mobbin Pro/Team/Enterprise plan). It is connected as a claude.ai connector by the
  owner, not added here. The plugin manifests (plugin.json, mcp.json) were not copied. The board templates load
  nothing external; `scripts/embed-images.py` only inlines local images into a board HTML file.
