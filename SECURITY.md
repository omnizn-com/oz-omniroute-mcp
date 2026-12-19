# Security policy

## Report a vulnerability

Please do not open a public issue for a security problem.

Use GitHub's private reporting: open the repository's **Security** tab and choose **Report a vulnerability**. Include the plugin version, the agent and its version, and the steps to reproduce. Remove keys and server addresses from logs before you send them.

You will get a reply within 7 days. A fix and a release note follow once the problem is confirmed.

Problems in OmniRoute itself belong to the [OmniRoute project](https://github.com/cheaper-inference/OmniRoute).

## Supported versions

Only the latest release gets security fixes.

## How the plugin handles keys

- Keys come from the agent's settings dialog, `OZ_*` environment variables, or the config file written by `setup`. The bridge never accepts a key as a command-line argument.
- `setup` saves the config file with mode 0600 on macOS and Linux. On Windows it is saved in your user profile (`%APPDATA%`).
- Keys are masked in logs, `doctor` output (text and JSON) and tool results.
- The bridge warns when it would send keys over plain http to another machine. Use https, a VPN or a private network for remote servers.
- The management key is optional. It is used only for five management-only read tools and `limits apply`, never for tools that change the server.
- The default tool profile is read-only. Tools that change or delete data are hidden until you raise the profile.
- Text from web results, skills and files is marked off with a random id so it cannot pose as bridge output.

## Recommended setup

- Create a dedicated API key for each agent, with `mcp:connect` and read scopes only.
- Do not give an agent a manage key. `doctor` warns when the key has management rights.
- Rotate a key in the OmniRoute dashboard if it may have leaked.
