# Server configuration files

These are separate starting configurations, not layers merged at runtime. Studio reads the file passed with `-f`; without `-f`, it reads `etc/config.yaml` from its working directory.

| File                  | Used by                                                                                             | Paths                                                                |
| --------------------- | --------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| `config-dev.yaml`     | Local development (`pnpm dev:server` passes `-f etc/config-dev.yaml`)                               | Relative paths under the working directory                           |
| `config-release.yaml` | Docker image (copied to `/app/etc/config.yaml`) and Linux tar archive (copied to `etc/config.yaml`) | Relative SQLite path; file logs under the working directory          |
| `config-package.yaml` | DEB and RPM build; installed as `/etc/nebula-studio/config.yaml`                                    | SQLite in `/var/lib/nebula-studio`, logs in `/var/log/nebula-studio` |

Edit the installed or mounted configuration for each deployment.

## Authentication settings

Supply fixed authentication secrets through `STUDIO_TOKEN_SECRET` and `STUDIO_ENCRYPT_PASSPHRASE` when needed. The passphrase must be 16, 24, or 32 bytes. The environment takes precedence over the YAML values.

`Auth.TokenIssuer` sets the public JWT issuer and defaults to `studio`. `STUDIO_TOKEN_ISSUER` overrides the YAML value, including on upgraded deployments with an existing configuration file. Use the same issuer on every replica and keep it separate from the signing secret. Studio signs and verifies its session tokens with HS256.

When upgrading from a release affected by JWT signing secret disclosure, generate a fresh `STUDIO_TOKEN_SECRET` with `openssl rand -base64 48`. Replace the old value on every replica in the same rollout. Users must sign in again after the rotation. Keep the new secret if rolling back to a release that validates the issuer.
