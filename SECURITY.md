# Security policy

## Report a vulnerability

Please do not open a public issue for a security problem.

Use GitHub's private reporting: open the repository's **Security** tab and choose **Report a vulnerability**. Include the plugin version, the agent and its version, and the steps to reproduce. Remove keys and server addresses from logs before you send them.

You will get a reply within 7 days. A fix and a release note follow once the problem is confirmed.

Problems in OmniRoute itself belong to the [OmniRoute project](https://github.com/cheaper-inference/OmniRoute).

## Supported versions

This is alpha software. Only the latest release gets security fixes; there are no fixes for older alpha versions.

## How the plugin handles keys

- Keys come from the agent's settings dialog, `OZ_*` environment variables, or the config file written by `setup`. The bridge never accepts a key as a command-line argument.
- `setup` saves the config file with mode 0600 on macOS and Linux. On Windows it is saved in your user profile (`%APPDATA%`).
- Keys are masked in logs, `doctor` output (text and JSON) and tool results.
- The bridge warns when it would send keys over plain http to another machine. Use https, a VPN or a private network for remote servers.
- The management key is optional. It is used only for six read tools (see [API keys](docs/API-KEYS.md)) and for `limits apply`, which you run yourself in a terminal to write rate limits to the server. The agent's write tools never get it.
- The default tool profile is read-only. Tools that change or delete data are hidden until you raise the profile.
- Text from web results, skills, files and other models' replies is marked off with a random id so it cannot pose as bridge output. The mark lowers the risk of prompt injection; it does not remove it. Review what your agent does with such text.
- `oz_chat` refuses to save a reply to a file that a build, a test run or an agent loads by name, such as `package.json` or `AGENTS.md`.

## Recommended setup

- Create a dedicated API key for each agent, with `mcp:connect` and read scopes only.
- Do not give an agent a manage key. `doctor` warns when the key has management rights.
- Rotate a key in the OmniRoute dashboard if it may have leaked.
